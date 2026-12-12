/**
 * sync domain — extracted from src/context/AppContext.tsx
 * (refactor 2026-12-11, candidate 1). Sync / backup domain: P2P sync state, backup import/export, settings-record sync, storage updaters and the sync data source.
 *
 * Each function takes the shared `ctx` store as its first argument;
 * `ctx.<name>` is exactly what the original code read as `<name>`.
 * Behaviour-preserving: bodies are the original bodies, only renamed.
 */

import type { AppCtx } from './ctx';
import { syncQueues } from './shared';
import { DEFAULT_BOTTOM_NAV_ORDER } from './core';
import { AICertificateBackground, AccentColor, ActiveLessonSession, AppLanguage, AttendanceStatus, BackupData, BackupIntegrityReport, CertificateRecord, Complaint, DEFAULT_AUTO_BACKUP_PREFS, DevicePresenceState, FinanceAccount, FinanceCategory, FinanceInstallment, FinanceNotification, FinanceRecurring, FinanceTransaction, GrainRecordingMatch, Group, GroupWeeklySession, HodGermanStudent, HomeworkStatus, InspirationDisplayMethod, InspirationFrequency, InspirationMessage, InspirationSettings, InspirationSource, Lesson, LessonReport, LessonStatus, NotificationItem, NotificationSettings, P2pHostStartResult, PairedPeer, PaymentPlanType, PaymentRecord, PaymentStatus, PendingOutboxSummary, PresenceRoomState, PurgedRecordTombstone, RecentlyDeletedData, ScheduledNotificationItem, SchoolNote, Student, StudentActionPlan, StudentDocument, StudentPaymentDetail, SyncConnectionState, SyncCycleReport, SyncHistoryEntry, SyncStateMetadata, SyncStatus, TeacherProfile, TeacherSettingsRecord, TodoItem, VisitRecord, ZoomMeetingHistory, ZoomMeetingRecord, type AutoBackupPrefs } from '../../types';
import { Capacitor } from '@capacitor/core';
import { DEFAULT_LERNSTUDIO_SETS } from '../../data/defaultLernstudioSets';
import { DEFAULT_NOTIFICATION_SETTINGS, INITIAL_CERTIFICATES, INITIAL_FINANCE_ACCOUNTS, INITIAL_FINANCE_INSTALLMENTS, INITIAL_FINANCE_NOTIFICATIONS, INITIAL_FINANCE_RECURRING, INITIAL_FINANCE_TRANSACTIONS, INITIAL_GROUPS, INITIAL_HOD_ACTION_PLANS, INITIAL_HOD_COMPLAINTS, INITIAL_HOD_STUDENTS, INITIAL_HOD_VISITS, INITIAL_INSPIRATION_MESSAGES, INITIAL_INSPIRATION_SETTINGS, INITIAL_LESSONS, INITIAL_NOTIFICATIONS, INITIAL_PAYMENT_RECORDS, INITIAL_SCHOOL_NOTES, INITIAL_STUDENTS, INITIAL_TEACHER_PROFILE, INITIAL_TODOS } from '../../data/initialData';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { GRAIN_LIBRARY_CHANGED_EVENT, addRemovedGrainLibraryIds, loadGrainGroupLearningRecords, loadGrainIntegrationMeta, loadRemovedGrainLibraryIds, sanitizeGrainGroupLearningRecord, saveGrainGroupLearningRecords, syncGrainRecordingsIncrementally } from '../../services/grainService';
import { LERNSTUDIO_GAME_RESULTS_STORAGE_KEY, loadLernstudioGameResults, mergeLernstudioGameResults } from '../../shared/lernstudioGameResults';
import { LernstudioGameResult, LernstudioSet } from '../../types/lernstudio';
import { MAX_BACKUP_FILE_SIZE_BYTES, hasBackupSection, isBackupFileSizeValid, sweepPurgedIdsFromReplace, validateAndSanitizeBackupPayload } from '../../utils/backupEngine';
import { MIRROR_PROVIDER_CHANGED_EVENT, cacheMirrorProviderLocally, getCachedMirrorProviderLocally } from '../../shared/mirrorSettings';
import type { MirrorProvider } from '../../shared/mirrorSettings';
import { LAST_CLEANUP_DATE_KEY, PRUNED_LESSONS_BACKUP_KEY, PRUNED_LESSON_IDS_CHANGED_EVENT, addPrunedLessonIds, analyzeLessonCleanup, executeLessonCleanup, formatLocalDateStr, getPrunedLessonIds, isTombstonedLessonStillPrunable, recordLastAutoCleanupSummary, repairFutureAutoLessonTombstones, repairFutureAutoLessonTombstonesFromStorage } from '../../services/lessonCleanupService';
import { SyncDataSource } from '../../services/sync/syncOrchestrator';
import { applyRestoreSyncSafeguards } from '../../services/sync/backupSafetyService';
import { autoSyncEngine } from '../../services/sync/autoSyncEngine';
import { calculatePendingOutbox } from '../../services/sync/deltaBuilder';
import { canAccountClaimLegacyHomework, getAssignmentsStorageKey, getCurrentHomeworkOwnerEmail, getCurrentHomeworkOwnerUid, getDeletedAssignmentIds, getLocalAssignments, getLocalSubmissions, getManualDeletedAssignmentIds, getRevokedShortIdsLocally, getSubmissionsStorageKey, isAssignmentDeletedLocally, markAssignmentDeletedLocally, markShortIdRevokedLocally, preserveLocalHomeworkRecordsOnSyncSave, sanitizeDocId, writeLocalAssignmentsForScope, writeLocalSubmissionsForScope } from '../../shared/homeworkStorageSync';
import { captureWipePreservedBackups, restoreWipePreservedBackups } from '../../services/dataSanitizer';
import { cancelAllScheduledNotifications, cancelDeliveredLessonNotifications, cancelScheduledNotification, clearActiveLessonNotification, getPendingScheduledNotifications, rebuildAllNotificationSchedules, scheduleSnoozedLessonAlarm, sendSystemNotification } from '../../services/notificationService';
import { clearAllWidgetData, syncAllWidgetsToNative } from '../../services/widgetService';
import { collectDispatchedSentState, pruneStaleDispatchedSentState, restoreDispatchedSentState } from '../../utils/whatsappQueueUtils';
import { connectivityEngine } from '../../services/sync/connectivityEngine';
import { areDuplicateLessons, assignSessionNumberForNewLesson, buildBlockedLessonSlotSet, buildGroupCycleAnchorFields, buildLessonSlotSet, buildPreservedAnchorFieldsForBareStartingChange, calculateSequentialSessionNumber, checkOverlap, compareLessonsChronologically, deduplicateLessonList, deduplicateLessonsById, deduplicatePaymentsList, detectLostLessonSave, findInvalidBiweeklyAutoLessons, getGroupCycleInfo, isEffectivelyOfflineLesson, isGroupPerLesson, isPendingStatus, makeLessonSlotKey, normalizeTime, resequenceScheduledLessonsAfterChange, resolveDefaultGrade, resolveLessonCycleNumber, shouldRetainLessonInActiveWindow, stripAbsentStudentGradesFromReport } from '../../utils/lessonUtils';
import { detectLocalOriginPlatform, getActiveRecords, trackLocalDeletion, trackLocalMutation } from '../../services/sync/mutationTracker';
import { diagFlipLog, diagFlipMergeDecisions, diagFlipRefAssign, diagFlipScanDuplicates, diagFlipShortId, diagFlipStorageOp } from '../../utils/diagFlipLog';
import { formatLocalDate, formatLocalTimeCompact, normalizeDateToISO, parseLocalDate } from '../../utils/timeUtils';
import { getActiveCloudUser, subscribeTeacherAuth } from '../../shared/firebaseCloudSync';
import { getAllAIBackgroundsIncludingDeleted } from '../../utils/aiBackgroundUtils';
import { getDownloadedFilesRegistry, mergeDownloadedFilesMetadata, saveDownloadedFilesRegistry, saveToPhoneSubfolderAndRegister, shareFileNative, toDownloadedFileSyncMeta } from '../../services/downloadedFilesService';
import { hydrateVerbGroupSet } from '../../shared/verbGroupSync';
import { enforcePurgedTombstonesOnWorkspace, mergeDismissedDashboardLessons, mergeEntities, mergePurgedTombstones, mergeRecentlyDeleted, stampFieldTimestamps } from '../../services/sync/mergeEngine';
import { filterActiveLessonsList, mergeLessonListsMonotonically, normalizeStudentPaymentsForLesson } from '../../services/lessonPersistenceEngine';
import { normalizeLernstudioSet, stripHeavyGrammarMediaForSync } from '../../shared/grammarEngine';
import { presenceRoom } from '../../services/sync/presenceRoom';
import { presenceService } from '../../services/sync/presenceService';
import { readMergedPickerNames, writeSyncedPickerNames } from '../../utils/pickerNamesUtils';
import { computeAccountBalance, recalculateAllAccountBalances, recomputeInstallmentRemainingAmount, resolveFinanceAccountId, shouldSettlePendingCycleRecord, splitPaymentAcrossLessons } from '../../services/financeService';
import { rediscoverPairedPeers, startRediscoveryLoop } from '../../services/sync/discoveryService';
import { regeneratePairingPin, startLocalServer } from '../../services/sync/localServer';
import { replaceRestoreCollection } from '../../utils/restorePointUtils';
import { runSyncMigration, sanitizeSyncStateForStorage } from '../../services/sync/syncMigration';
import { ZoomPersistenceVerificationResult, autoSyncPendingZoomSessions, loadZoomUiMeta, persistZoomWorkspaceDurably, sanitizeZoomRecordForStorage } from '../../services/zoomService';
import { recordStoragePersistenceFailure, storage } from '../../services/storageService';
import { syncHistoryService } from '../../services/sync/syncHistoryService';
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
}

/**
 * F-P1-5: walk the income transactions linked to a payment record, newest
 * first, and consume the reversed amount: a transaction fully covered by
 * the reversal is deleted, a partly-covered one is shrunk by the rest.
 * Any amount with no linked transaction has no money to reverse.
 */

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

export function effectL994Impl(ctx: AppCtx) {ctx.syncStateRef.current = ctx.syncState;
}


export function setAutoSyncEnabledImpl(ctx: AppCtx, enabled: boolean) {ctx.setAutoSyncEnabledState(enabled);
    autoSyncEngine.setEnabled(enabled);
}


export function effectL1011Impl(ctx: AppCtx) {let cleanupFns: Array<() => void> = [];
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
          ctx.setSyncState(state);
          ctx.syncRevisionRef.current = state.localRevisionCounter;
          startLocalServer(state.localDeviceName, state.localDeviceId, state, ctx.syncDataSource).catch(err => {
            console.warn('[AppContext] Initial P2P host start notice:', err);
          });
        }

        connectivityEngine.init();
        const unsubscribeConn = connectivityEngine.subscribe((newConnState) => {
          ctx.setConnectionState(newConnState);
        });
        cleanupFns.push(unsubscribeConn);

        presenceService.start(() => ctx.syncStateRef.current?.pairedPeers || []);
        const unsubscribePresence = presenceService.subscribe((newPresences) => {
          ctx.setDevicePresences(newPresences);
          const anyOnline = Array.from(newPresences.values()).some(p => p.isOnline);
          connectivityEngine.setPeersReady(anyOnline);
        });
        cleanupFns.push(unsubscribePresence);

        const unsubscribeRoom = presenceRoom.subscribe((nextRoomState) => {
          ctx.setRoomState(nextRoomState);
        });
        cleanupFns.push(unsubscribeRoom);

        const syncRoomForUser = (user: { uid?: string | null } | null) => {
          const st = ctx.syncStateRef.current;
          if (!st?.localDeviceId) return;
          const platform = Capacitor.isNativePlatform() ? 'android' : 'web';
          void presenceRoom.start({
            uid: user?.uid || null,
            deviceId: st.localDeviceId,
            deviceName: st.localDeviceName,
            platform
          });
        };

        syncRoomForUser(getActiveCloudUser());
        const unsubAuth = subscribeTeacherAuth((u) => {
          syncRoomForUser(u);
          // Finance snapshot trigger (N15 fix): mirror the auth uid
          // into state; the snapshot effect below depends on it, so
          // the publish is scheduled once the session restores — and
          // skipped on sign-out (uid -> null).
          ctx.setHomeworkOwnerUid(u?.uid ?? null);
        });
        cleanupFns.push(unsubAuth);

        const stopRediscovery = startRediscoveryLoop(() => ctx.syncStateRef.current?.pairedPeers || []);
        cleanupFns.push(stopRediscovery);
        initSucceeded = true;
      } catch (err) {
        console.error('Failed to initialize sync:', err);
      } finally {
        if (initSucceeded) ctx.setIsSyncReady(true);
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
}


export function bumpExternalDataVersionImpl(ctx: AppCtx) {ctx.setExternalDataVersion(v => v + 1);
}


export function wrapMutationImpl<T extends any>(ctx: AppCtx, item: T) {const currentState = ctx.syncStateRef.current;
    const deviceId = currentState?.localDeviceId || 'local';
    const nextRev = ctx.syncRevisionRef.current + 1;
    ctx.syncRevisionRef.current = nextRev;
    
    ctx.setSyncState(prev => prev ? { ...prev, localRevisionCounter: nextRev } : prev);
    if (currentState) {
      storage.setItem('dl_sync_state', { ...currentState, localRevisionCounter: nextRev });
    }
    
    const tracked = trackLocalMutation(item as any, deviceId, nextRev) as T;
    autoSyncEngine.notifyLocalMutation();
    return tracked;
}


export function wrapDeletionImpl<T extends any>(ctx: AppCtx, item: T) {const currentState = ctx.syncStateRef.current;
    const deviceId = currentState?.localDeviceId || 'local';
    const nextRev = ctx.syncRevisionRef.current + 1;
    ctx.syncRevisionRef.current = nextRev;
    
    ctx.setSyncState(prev => prev ? { ...prev, localRevisionCounter: nextRev } : prev);
    if (currentState) {
      storage.setItem('dl_sync_state', { ...currentState, localRevisionCounter: nextRev });
    }
    
    const tracked = trackLocalDeletion(item as any, deviceId, nextRev) as T;
    autoSyncEngine.notifyLocalMutation();
    return tracked;
}


export function bumpSyncRevisionImpl(ctx: AppCtx) {const currentState = ctx.syncStateRef.current;
    if (currentState) {
      const nextRev = ctx.syncRevisionRef.current + 1;
      ctx.syncRevisionRef.current = nextRev;
      ctx.setSyncState(prev => prev ? { ...prev, localRevisionCounter: nextRev } : prev);
      storage.setItem('dl_sync_state', { ...currentState, localRevisionCounter: nextRev });
      autoSyncEngine.notifyLocalMutation();
    }
}


export function effectL1152Impl(ctx: AppCtx) {const timer = setTimeout(() => {
      ctx.isInitializedRef.current = true;
      ctx.setBootSettled(true);
    }, 150);
    return () => clearTimeout(timer);
}


export function effectL1161Impl(ctx: AppCtx) {if (typeof window === 'undefined') return;
    const { names, needsMirrorSync } = readMergedPickerNames();
    if (names !== null && needsMirrorSync) {
      writeSyncedPickerNames(names, false);
    }

    getAllAIBackgroundsIncludingDeleted()
      .then((bgs) => {
        if (Array.isArray(bgs) && bgs.length > 0) {
          ctx.setCustomAiBackgrounds((prev) => (prev.length > 0 ? prev : bgs));
        }
      })
      .catch(() => {});

    const handleSidebarUpdated = (evt: Event) => {
      const order = (evt as CustomEvent)?.detail?.order;
      if (Array.isArray(order)) {
        ctx.setSidebarNavOrderState(order.filter((id: any) => typeof id === 'string'));
        ctx.bumpSettingsTimestamp();
        ctx.bumpSyncRevision();
      }
    };

    const handleAiBgMutated = () => {
      getAllAIBackgroundsIncludingDeleted()
        .then((latest) => {
          ctx.setCustomAiBackgrounds(latest);
          storage.setItem('dl_custom_ai_backgrounds', latest);
          ctx.bumpSyncRevision();
        })
        .catch(() => {});
    };

    const handleLocalDataMutated = (evt: Event) => {
      const source = (evt as CustomEvent)?.detail?.source;
      if (source === 'pickerNames') {
        ctx.setPickerNamesVersion(v => v + 1);
        ctx.bumpSettingsTimestamp();
        ctx.bumpSyncRevision();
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
      ctx.bumpSettingsTimestamp();
      ctx.bumpSyncRevision();
    };
    const handlePrunedLessonsChanged = () => {
      bumpSettingsRecordForLocalChange(() => ctx.setPrunedLessonIdsVersion(v => v + 1));
    };
    const handleDispatchedSentChanged = () => {
      bumpSettingsRecordForLocalChange(() => ctx.setDispatchedSentVersion(v => v + 1));
    };
    const handleGrainLibraryChanged = () => {
      bumpSettingsRecordForLocalChange(() => ctx.setGrainLibraryVersion(v => v + 1));
    };
    const handleMirrorProviderChanged = (evt: Event) => {
      const next = (evt as CustomEvent)?.detail?.provider;
      if (ctx.applyIncomingMirrorProvider(next, false)) {
        ctx.bumpSettingsTimestamp();
        ctx.bumpSyncRevision();
      }
    };

    const handleRecordPurged = (evt: Event) => {
      const detail = (evt as CustomEvent)?.detail;
      if (!detail || !detail.id || !detail.type) return;
      ctx.applyCascadePurgeTombstonesToAppState([
        {
          id: String(detail.id),
          type: detail.type,
          purgedAt: new Date().toISOString(),
          updatedAt: Date.now(),
          originRevision: (ctx.syncRevisionRef.current || 1) + 1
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
      window.removeEventListener(MIRROR_PROVIDER_CHANGED_EVENT, handleMirrorProviderChanged);
    };
}


export function effectL1272Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_quick_todos', ctx.todos);
}


export function effectL2334Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_school_notes', ctx.schoolNotes);
}


export function effectL3122Impl(ctx: AppCtx) {ctx.recentlyDeletedRef.current = ctx.recentlyDeleted;
    if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_recently_deleted', ctx.recentlyDeleted);
}


export function effectL3345Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_theme', ctx.theme);
}


export function effectL3350Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_profile', ctx.profile);
}


export function effectL3360Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_students', ctx.students);
}


export function effectL3435Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_notifications', ctx.notifications);
}


export function applyCascadePurgeTombstonesToAppStateImpl(ctx: AppCtx, newTombstones: PurgedRecordTombstone[]) {const currentRec = ctx.recentlyDeletedRef.current || ctx.recentlyDeleted;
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
    ctx.recentlyDeletedRef.current = nextRecentlyDeleted;
    ctx.setRecentlyDeleted(nextRecentlyDeleted);
    storage.setItem('dl_recently_deleted', nextRecentlyDeleted);

    // Sweep active/soft-deleted groups
    ctx.setGroups(prev => {
      const filtered = prev.filter(g => g && g.id && !allPurgedIds.has(g.id.trim()) && !purgedGroupIds.has(g.id.trim()));
      if (filtered.length !== prev.length) {
        storage.setItem('dl_groups', filtered);
      }
      return filtered;
    });

    // Sweep active/soft-deleted students
    ctx.setStudents(prev => {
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
    ctx.setLernstudioSets(prev => {
      const filtered = (prev || []).filter(s => s && s.id && !purgedLernstudioSetIds.has(s.id.trim()));
      if (filtered.length !== (prev || []).length) {
        storage.setItem('dl_lernstudio_sets', filtered);
      }
      return filtered;
    });

    // Sweep active/historical/soft-deleted lessons
    ctx.updateFullLessonsStorage(allLessons => {
      return allLessons.filter(l => {
        if (!l || !l.id) return false;
        const lid = l.id.trim();
        const grpId = (l.groupId || '').trim();
        const stId = (l.studentId || '').trim();
        return (
          !allPurgedIds.has(lid) &&
          !purgedLessonIds.has(lid) &&
          (!grpId || !purgedGroupIds.has(grpId)) &&
          (!stId || !purgedStudentIds.has(stId))
        );
      });
    });

    // H12 (2026-12-06): sweep permanently-purged payments — a trashed
    // payment deleted permanently is removed from storage, and purging a
    // group/student removes its payments too (same cascade as lessons).
    ctx.updateFullPaymentsStorage(allPayments => {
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
    ctx.setSchoolNotes(prev => {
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

    ctx.setNotifications(prev => {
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
    ctx.setCertificates(prev => {
      const filtered = (prev || []).filter(c => c && c.id && !allPurgedIds.has(String(c.id).trim()));
      if (filtered.length !== (prev || []).length) {
        storage.setItem('dl_certificates', filtered);
      }
      return filtered;
    });

    ctx.setHodStudents(prev => {
      const filtered = (prev || []).filter(s => s && s.id && !allPurgedIds.has(String(s.id).trim()));
      if (filtered.length !== (prev || []).length) {
        storage.setItem('hod_german_students', filtered);
      }
      return filtered;
    });

    ctx.setHodComplaints(prev => {
      const filtered = (prev || []).filter(c => c && c.id && !allPurgedIds.has(String(c.id).trim()));
      if (filtered.length !== (prev || []).length) {
        storage.setItem('hod_complaints', filtered);
      }
      return filtered;
    });

    ctx.setHodActionPlans(prev => {
      const filtered = (prev || []).filter(p => p && p.id && !allPurgedIds.has(String(p.id).trim()));
      if (filtered.length !== (prev || []).length) {
        storage.setItem('hod_student_action_plans', filtered);
      }
      return filtered;
    });

    ctx.setHodVisits(prev => {
      const filtered = (prev || []).filter(v => v && v.id && !allPurgedIds.has(String(v.id).trim()));
      if (filtered.length !== (prev || []).length) {
        storage.setItem('hod_visit_records', filtered);
      }
      return filtered;
    });

    ctx.setProfile(prev => {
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

    ctx.setCustomAiBackgrounds(prev => {
      const filtered = (prev || []).filter(b => b && b.id && !allPurgedIds.has(String(b.id).trim()));
      if (filtered.length !== (prev || []).length) {
        storage.setItem('dl_custom_ai_backgrounds', filtered);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('gluck-ai-backgrounds-updated'));
        }
      }
      return filtered;
    });

    ctx.setGroupWeeklySessions(prev => {
      const filtered = (prev || []).filter(s => s && s.id && !allPurgedIds.has(String(s.id).trim()) && (!s.groupId || !purgedGroupIds.has(s.groupId.trim())));
      if (filtered.length !== (prev || []).length) {
        ctx.groupWeeklySessionsRef.current = filtered;
        storage.setItem('glueck_group_weekly_sessions_v1', filtered);
      }
      return filtered;
    });

    ctx.setZoomMeetingRecords(prev => {
      const filtered = (prev || []).filter(r => r && r.id && !allPurgedIds.has(String(r.id).trim()) && (!r.groupId || !purgedGroupIds.has(r.groupId.trim())));
      if (filtered.length !== (prev || []).length) {
        ctx.zoomMeetingRecordsRef.current = filtered;
        storage.setItem('glueck_zoom_meeting_records_v1', filtered);
      }
      return filtered;
    });

    ctx.setGrainRecordingMatches(prev => {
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

    ctx.bumpSyncRevision();
    autoSyncEngine.notifyMutation('settings', 'singleton_teacher_settings');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('gluck-local-data-mutated'));
    }
}


export async function performBackupImpl(ctx: AppCtx) {const hwAssignments = getLocalAssignments();
    const hwSubmissions = getLocalSubmissions();

    const pickerNames = readMergedPickerNames().names || [];

    const aiBackgroundsFromStorage = await storage.getItem<AICertificateBackground[]>('dl_custom_ai_backgrounds');
    const aiBackgrounds =
      Array.isArray(aiBackgroundsFromStorage) && aiBackgroundsFromStorage.length > 0
        ? aiBackgroundsFromStorage
        : (ctx.customAiBackgrounds.length > 0 ? ctx.customAiBackgrounds : await getAllAIBackgroundsIncludingDeleted());
    const prunedIds = (await storage.getItem<string[]>('dl_pruned_lesson_ids')) || [];
    const financeNotifs = (await storage.getItem<FinanceNotification[]>('dl_finance_notifications')) || [];
    const notes = (await storage.getItem<SchoolNote[]>('dl_school_notes')) || [];
    const recDeleted = ctx.recentlyDeletedRef.current || (await storage.getItem<any>('dl_recently_deleted')) || ctx.recentlyDeleted || { students: [], groups: [], lessons: [], purgedRecords: [] };
    const dismissedLessons = (await storage.getItem<string[]>('dl_dismissed_dashboard_lessons')) || ctx.dismissedDashboardLessonIds || [];

    const backupObj: BackupData & { prunedLessonIds?: string[] } = {
      timestamp: new Date().toISOString(),
      version: '2.0.0',
      profile: ctx.profile,
      schoolSettings: ctx.profile.schoolSettings,
      groups: ctx.groups,
      students: ctx.students,
      lessons: ctx.fullLessonsRef.current.length > 0 ? ctx.fullLessonsRef.current : ctx.lessons,
      payments: ctx.fullPaymentsRef.current.length > 0 ? ctx.fullPaymentsRef.current : ctx.payments,
      prunedLessonIds: prunedIds.length > 0 ? prunedIds : Array.from(getPrunedLessonIds()),
      notifications: ctx.notifications,
      certificates: ctx.certificates,
      customAiBackgrounds: aiBackgrounds,
      todos: ctx.todos,
      theme: ctx.theme,
      accentColor: ctx.accentColor,
      reportLanguage: ctx.reportLanguage,
      mobileBottomNavOrder: ctx.bottomNavOrder,
      sidebarNavOrder: ctx.sidebarNavOrder,
      notificationSettings: ctx.notificationSettings,
      inspirationSettings: ctx.inspirationSettings,
      inspirationMessages: ctx.inspirationMessages,
      hodStudents: ctx.hodStudents,
      hodComplaints: ctx.hodComplaints,
      hodActionPlans: ctx.hodActionPlans,
      hodVisits: ctx.hodVisits,
      schoolNotes: notes.length > 0 ? notes : ctx.schoolNotes,
      financeAccounts: ctx.financeAccounts,
      financeCategories: ctx.financeCategories,
      financeTransactions: ctx.financeTransactions,
      financeRecurring: ctx.financeRecurring,
      financeInstallments: ctx.financeInstallments,
      financeNotifications: financeNotifs.length > 0 ? financeNotifs : (ctx.financeNotifications || []),
      lernstudioSets: ctx.lernstudioSets,
      homeworkAssignments: hwAssignments,
      homeworkSubmissions: hwSubmissions,
      grainGroupLearningRecords: await loadGrainGroupLearningRecords(),
      groupWeeklySessions: ctx.groupWeeklySessions.map((x) => sanitizeZoomRecordForStorage(x)),
      zoomMeetingRecords: ctx.zoomMeetingRecords.map((x) => sanitizeZoomRecordForStorage(x)),
      zoomMeetingHistory: ctx.zoomMeetingHistory.map((x) => sanitizeZoomRecordForStorage(x)),
      grainRecordingMatches: ctx.grainRecordingMatches.map((x) => sanitizeZoomRecordForStorage(x)),
      pickerNames,
      recentlyDeleted: recDeleted,
      dismissedDashboardLessons: dismissedLessons,
      // P17 (fifth-pass 2026-12-07): the dispatch-queue / morning /
      // payment-reminder "sent" markers — without them a restore (or a
      // new device) re-offers every already-sent report as unsent.
      dispatchedSentState: collectDispatchedSentState(),
      activeLessonSessionState: {
        session: ctx.activeLessonSession || null,
        updatedAt: ctx.activeLessonSessionUpdatedAtRef.current || ctx.activeLessonSession?.updatedAt || 0
      },
      syncQueue: []
    };

    const jsonStr = JSON.stringify(backupObj);
    await storage.setItem('dl_local_backup_data', jsonStr);
    const now = new Date().toISOString();
    await storage.setItem('dl_last_backup_time', now);
    ctx.setLastBackupTime(now);
    return jsonStr;
}


export async function clearAllDataImpl(ctx: AppCtx) {// Best-effort fresh safety backup. A failure here must NOT block the
    // wipe outright (corrupt data can make a backup fail while the user
    // still needs the wipe) — the preserved on-device backups below are
    // the recovery net in that case.
    try {
      await ctx.performBackup();
    } catch (backupErr) {
      console.error('Pre-wipe safety backup failed (wipe continues; previously saved on-device backups are preserved):', backupErr);
    }

    // S8-4: stop every save effect and clear the authoritative refs
    // BEFORE wiping — the state resets below used to trigger the lessons
    // save effect, which merged the empty state with the still-full
    // fullLessonsRef and wrote the old lessons back before reload.
    ctx.isInitializedRef.current = false;
    ctx.fullLessonsRef.current = [];
    ctx.fullPaymentsRef.current = [];
    ctx.fullStudentsRef.current = [];
    ctx.groupWeeklySessionsRef.current = [];
    ctx.zoomMeetingRecordsRef.current = [];
    ctx.zoomMeetingHistoryRef.current = [];
    ctx.recentlyDeletedRef.current = { students: [], groups: [], lessons: [], sets: [] } as any;
    ctx.lernstudioGameResultsRef.current = [];

    // Preserve every on-device backup across the wipe, then restore it.
    const preserved = await captureWipePreservedBackups();
    // Clear all storage engines completely
    await storage.clear();
    await restoreWipePreservedBackups(preserved);
    await storage.flushPendingWrites();
    localStorage.removeItem('dl_setup_completed');

    // M16: Capacitor Preferences is a separate store (Android
    // SharedPreferences) — storage.clear() does not touch it, so the
    // home-screen widgets' copies of children's names and parent phone
    // numbers would survive the wipe. Remove every widget key.
    try {
      await clearAllWidgetData();
    } catch {
      // Best-effort: the widget keys are re-synced from empty data below.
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
      currency: 'USD',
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
    ctx.setGroups([]);
    ctx.setStudents([]);
    ctx.setLessons([]);
    ctx.setPayments([]);
    ctx.setNotifications([]);
    ctx.setCertificates([]);
    ctx.setTodos([]);
    ctx.setHodStudents([]);
    ctx.setHodComplaints([]);
    ctx.setHodActionPlans([]);
    ctx.setHodVisits([]);
    ctx.setSchoolNotes([]);
    ctx.setFinanceAccounts([]);
    ctx.setFinanceCategories([]);
    ctx.setFinanceTransactions([]);
    ctx.setFinanceRecurring([]);
    ctx.setFinanceInstallments([]);
    ctx.setFinanceNotifications([]);
    ctx.setRecentlyDeleted({ students: [], groups: [], lessons: [], sets: [] });
    ctx.setDismissedDashboardLessonIds([]);
    ctx.setProfile({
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
      weeklyWorkingHours: {} as any
    } as TeacherProfile);
    ctx.setNotificationSettings(DEFAULT_NOTIFICATION_SETTINGS);
    ctx.setInspirationSettings(INITIAL_INSPIRATION_SETTINGS);
    ctx.setInspirationMessages(INITIAL_INSPIRATION_MESSAGES);
    ctx.setLanguageState(INITIAL_TEACHER_PROFILE.language || 'ar');

    // Fire celebration confetti
    /* confetti removed */

    // Reload the window to reinitialize all context states with default values
    setTimeout(() => {
      window.location.reload();
    }, 1000);
}


export async function importBackupFileImpl(ctx: AppCtx, customJson?: string, options?: ImportBackupOptions) {// N7: auto-snapshot restores pass replaceLessonsAndPayments so a
    // snapshot can actually revert a bad edit (see ImportBackupOptions).
    const replaceLessonsAndPayments = options?.replaceLessonsAndPayments === true;
    // S8-106: prior value of every storage key this import overwrites,
    // captured on first write — a partial failure rolls the tracked
    // writes back instead of leaving a half-restored mix.
    const importRollback = new Map<string, unknown>();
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
            ...(ctx.fullLessonsRef.current || []),
            ...(Array.isArray(data?.lessons) ? data.lessons : [])
          ],
          recentlyDeletedLessons: [
            ...(ctx.recentlyDeletedRef.current?.lessons || []),
            ...(Array.isArray(data?.recentlyDeleted?.lessons) ? data.recentlyDeleted.lessons : [])
          ],
          purgedRecords: [
            ...(ctx.recentlyDeletedRef.current?.purgedRecords || []),
            ...(Array.isArray(data?.recentlyDeleted?.purgedRecords) ? data.recentlyDeleted.purgedRecords : [])
          ],
          dismissedLessonIds: [
            ...(ctx.dismissedDashboardLessonIds || []),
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
      const localTimestamp = new Date(ctx.lastBackupTime || 0).getTime();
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

      let mergedRecentlyDeleted = ctx.recentlyDeletedRef.current || ctx.recentlyDeleted || { students: [], groups: [], lessons: [], purgedRecords: [] };
      if (hasBackupSection(parsed, 'recentlyDeleted') && data.recentlyDeleted) {
        mergedRecentlyDeleted = mergeRecentlyDeleted(mergedRecentlyDeleted, data.recentlyDeleted);
        ctx.recentlyDeletedRef.current = mergedRecentlyDeleted;
        ctx.setRecentlyDeleted(mergedRecentlyDeleted);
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

      if ((hasProfile && data.profile) || (hasSchoolSettings && data.schoolSettings)) {
        if (applySettings) {
          const baseProfile = (hasProfile && data.profile) ? data.profile : ctx.profile;
          const mergedSchoolSettings = (hasSchoolSettings && data.schoolSettings) ? data.schoolSettings : baseProfile.schoolSettings;
          const mergedProfile = { ...baseProfile, schoolSettings: mergedSchoolSettings };
          ctx.setProfile(mergedProfile);
          await writeAndTrack('dl_profile', mergedProfile);
        }
      }
      let finalGroupsForTrashReconcile = ctx.groups;
      if (hasGroups && data.groups) {
        const mergedGroups = mergeEntities(ctx.groups, data.groups, { entityTypeName: 'group', purgedRecords: activePurged }).merged;
        finalGroupsForTrashReconcile = mergedGroups;
        ctx.setGroups(mergedGroups);
        await writeAndTrack('dl_groups', mergedGroups);
      } else if (activePurged.length > 0 && ctx.groups.length > 0) {
        const sweptGroups = mergeEntities(ctx.groups, [], { entityTypeName: 'group', purgedRecords: activePurged }).merged;
        finalGroupsForTrashReconcile = sweptGroups;
        if (sweptGroups.length !== ctx.groups.length) {
          ctx.setGroups(sweptGroups);
          await writeAndTrack('dl_groups', sweptGroups);
        }
      }
      let finalStudentsForTrashReconcile = ctx.students;
      if (hasStudents && data.students) {
        const mergedStudents = mergeEntities(ctx.students, data.students, { entityTypeName: 'student', purgedRecords: activePurged }).merged;
        finalStudentsForTrashReconcile = mergedStudents;
        ctx.setStudents(mergedStudents);
        await writeAndTrack('dl_students', mergedStudents);
      } else if (activePurged.length > 0 && ctx.students.length > 0) {
        const sweptStudents = mergeEntities(ctx.students, [], { entityTypeName: 'student', purgedRecords: activePurged }).merged;
        finalStudentsForTrashReconcile = sweptStudents;
        if (sweptStudents.length !== ctx.students.length) {
          ctx.setStudents(sweptStudents);
          await writeAndTrack('dl_students', sweptStudents);
        }
      }
      let finalLessonsForTrashReconcile = ctx.fullLessonsRef.current || [];
      if (hasLessons && data.lessons) {
        const allLocalLessons = ctx.fullLessonsRef.current || [];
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
        ctx.fullLessonsRef.current = dedupedLessons;
        // DIAG-FLIP (temporary): restore ref assignment.
        diagFlipRefAssign('restore', dedupedLessons);
        await writeAndTrack('dl_lessons', dedupedLessons);
        ctx.setLessons(ctx.filterActiveLessons(dedupedLessons));

        if (ctx.selectedLessonRef.current) {
          const refreshedSelected = dedupedLessons.find((l: any) => l && l.id === ctx.selectedLessonRef.current?.id);
          if (refreshedSelected && !refreshedSelected.deleted) {
            ctx.setSelectedLesson(refreshedSelected);
          }
        }
        if (ctx.activeLessonSession) {
          const activeTarget = dedupedLessons.find((l: any) => l && l.id === ctx.activeLessonSession.lessonId);
          if (!activeTarget || activeTarget.deleted || activeTarget.status === 'completed' || activeTarget.status === 'cancelled') {
            const clearedAt = Date.now();
            ctx.activeLessonSessionUpdatedAtRef.current = clearedAt;
            await writeAndTrack('dl_active_lesson_session_updated_at', clearedAt);
            ctx.setActiveLessonSession(null);
            storage.removeItem('dl_active_lesson_session');
          }
        }
      } else if (activePurged.length > 0 && (ctx.fullLessonsRef.current?.length || 0) > 0) {
        const allLocalLessons = ctx.fullLessonsRef.current || [];
        const sweptLessons = mergeEntities(allLocalLessons, [], { entityTypeName: 'lesson', purgedRecords: activePurged }).merged;
        finalLessonsForTrashReconcile = sweptLessons;
        if (sweptLessons.length !== allLocalLessons.length) {
          ctx.fullLessonsRef.current = sweptLessons;
          // DIAG-FLIP (temporary): restore-sweep ref assignment.
          diagFlipRefAssign('restore-sweep', sweptLessons);
          await writeAndTrack('dl_lessons', sweptLessons);
          ctx.setLessons(ctx.filterActiveLessons(sweptLessons));
        }
      }

      if (hasBackupSection(parsed, 'activeLessonSessionState') && (data as any).activeLessonSessionState) {
        const incomingSessionState = (data as any).activeLessonSessionState;
        const incomingSessionUpdatedAt = typeof incomingSessionState.updatedAt === 'number' ? incomingSessionState.updatedAt : 0;
        if (incomingSessionUpdatedAt > ctx.activeLessonSessionUpdatedAtRef.current) {
          const nextSession = incomingSessionState.session && typeof incomingSessionState.session.lessonId === 'string'
            ? incomingSessionState.session
            : null;
          const matchingLesson = nextSession
            ? finalLessonsForTrashReconcile.find((l: any) => l && l.id === nextSession.lessonId)
            : null;
          const isTargetActive =
            nextSession &&
            (!matchingLesson || (!matchingLesson.deleted && matchingLesson.status !== 'completed' && matchingLesson.status !== 'cancelled'));
          ctx.activeLessonSessionUpdatedAtRef.current = incomingSessionUpdatedAt;
          await writeAndTrack('dl_active_lesson_session_updated_at', incomingSessionUpdatedAt);
          if (isTargetActive && nextSession) {
            ctx.setActiveLessonSession(nextSession);
            await writeAndTrack('dl_active_lesson_session', nextSession);
          } else {
            ctx.setActiveLessonSession(null);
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
          ctx.recentlyDeletedRef.current = reconciledRecDeleted;
          ctx.setRecentlyDeleted(reconciledRecDeleted);
          await writeAndTrack('dl_recently_deleted', reconciledRecDeleted);
        }
      }

      if (hasPayments && data.payments) {
        const allLocalPayments = ctx.fullPaymentsRef.current || [];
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
        ctx.fullPaymentsRef.current = dedupedPayments;
        await writeAndTrack('dl_payments', dedupedPayments);
        ctx.setPayments(ctx.filterActivePayments(dedupedPayments));
      }
      if (hasBackupSection(parsed, 'notifications') && data.notifications) {
        // S8-106: merge by id like every other collection — a plain
        // replace dropped local notifications the backup predated.
        const mergedNotifications = ctx.notifications.length > 0
          ? mergeEntities(ctx.notifications, data.notifications, 'notifications').merged
          : data.notifications;
        ctx.setNotifications(mergedNotifications);
        await writeAndTrack('dl_notifications', mergedNotifications);
      }
      if (hasBackupSection(parsed, 'certificates') && data.certificates) {
        const mergedCerts = ctx.certificates.length > 0
          ? mergeEntities(ctx.certificates, data.certificates, 'certificates').merged
          : data.certificates;
        ctx.setCertificates(mergedCerts);
        await writeAndTrack('dl_certificates', mergedCerts);
      }
      if (hasBackupSection(parsed, 'todos') && data.todos) {
        const mergedTodos = ctx.todos.length > 0
          ? mergeEntities(ctx.todos, data.todos, 'todos').merged
          : data.todos;
        ctx.setTodos(mergedTodos);
        await writeAndTrack('dl_quick_todos', mergedTodos);
      }
      if (hasBackupSection(parsed, 'theme') && data.theme && applySettings) {
        ctx.setThemeState(data.theme);
        await writeAndTrack('dl_theme', data.theme);
      }
      if (hasBackupSection(parsed, 'accentColor') && data.accentColor && applySettings) {
        ctx.setAccentColorState(data.accentColor);
        await writeAndTrack('dl_accent_color', data.accentColor);
      }
      if (hasBackupSection(parsed, 'reportLanguage') && data.reportLanguage && applySettings) {
        ctx.setReportLanguageState(data.reportLanguage);
        await writeAndTrack('dl_report_language', data.reportLanguage);
      }
      if (hasBackupSection(parsed, 'mobileBottomNavOrder') && Array.isArray(data.mobileBottomNavOrder) && applySettings) {
        const filtered = data.mobileBottomNavOrder.filter((id: string) => DEFAULT_BOTTOM_NAV_ORDER.includes(id));
        const missing = DEFAULT_BOTTOM_NAV_ORDER.filter(id => !filtered.includes(id));
        const nextOrder = [...filtered, ...missing];
        ctx.setBottomNavOrderState(nextOrder);
        try {
          localStorage.setItem('dl_mobile_bottom_nav_order', JSON.stringify(nextOrder));
        } catch {}
        try {
          void storage.setItem('dl_mobile_bottom_nav_order', nextOrder);
        } catch {}
      }
      if (hasBackupSection(parsed, 'sidebarNavOrder') && Array.isArray(data.sidebarNavOrder) && applySettings) {
        ctx.setSidebarNavOrderState(data.sidebarNavOrder);
        try {
          localStorage.setItem('dl_sidebar_nav_order', JSON.stringify(data.sidebarNavOrder));
          window.dispatchEvent(new CustomEvent('gluck-sidebar-nav-synced', { detail: { order: data.sidebarNavOrder } }));
        } catch {}
        try {
          void storage.setItem('dl_sidebar_nav_order', data.sidebarNavOrder);
        } catch {}
      }
      if (hasBackupSection(parsed, 'notificationSettings') && data.notificationSettings && applySettings) {
        ctx.setNotificationSettings(data.notificationSettings);
        await writeAndTrack('dl_notification_settings', data.notificationSettings);
      }
      if (hasBackupSection(parsed, 'inspirationSettings') && data.inspirationSettings && applySettings) {
        ctx.setInspirationSettings(data.inspirationSettings);
        await writeAndTrack('dl_inspiration_settings', data.inspirationSettings);
      }
      if (hasBackupSection(parsed, 'inspirationMessages') && data.inspirationMessages && applySettings) {
        ctx.setInspirationMessages(data.inspirationMessages);
        await writeAndTrack('dl_inspiration_messages', data.inspirationMessages);
      }
      if (hasBackupSection(parsed, 'hodStudents') && data.hodStudents) {
        const mergedHodSt = ctx.hodStudents.length > 0
          ? mergeEntities(ctx.hodStudents, data.hodStudents, 'hodStudents').merged
          : data.hodStudents;
        ctx.setHodStudents(mergedHodSt);
        await writeAndTrack('hod_german_students', mergedHodSt);
      }
      if (hasBackupSection(parsed, 'hodComplaints') && data.hodComplaints) {
        const mergedHodComp = ctx.hodComplaints.length > 0
          ? mergeEntities(ctx.hodComplaints, data.hodComplaints, 'hodComplaints').merged
          : data.hodComplaints;
        ctx.setHodComplaints(mergedHodComp);
        await writeAndTrack('hod_complaints', mergedHodComp);
      }
      if (hasBackupSection(parsed, 'hodActionPlans') && data.hodActionPlans) {
        const mergedHodPlans = ctx.hodActionPlans.length > 0
          ? mergeEntities(ctx.hodActionPlans, data.hodActionPlans, 'hodActionPlans').merged
          : data.hodActionPlans;
        ctx.setHodActionPlans(mergedHodPlans);
        await writeAndTrack('hod_student_action_plans', mergedHodPlans);
      }
      if (hasBackupSection(parsed, 'hodVisits') && data.hodVisits) {
        const mergedHodVisits = ctx.hodVisits.length > 0
          ? mergeEntities(ctx.hodVisits, data.hodVisits, 'hodVisits').merged
          : data.hodVisits;
        ctx.setHodVisits(mergedHodVisits);
        await writeAndTrack('hod_visit_records', mergedHodVisits);
      }
      if (hasBackupSection(parsed, 'schoolNotes') && data.schoolNotes) {
        const localNotes = (await storage.getItem<SchoolNote[]>('dl_school_notes')) || [];
        const mergedNotes = localNotes.length > 0
          ? mergeEntities(localNotes, data.schoolNotes, 'schoolNotes').merged
          : data.schoolNotes;
        ctx.setSchoolNotes(mergedNotes);
        await writeAndTrack('dl_school_notes', mergedNotes);
      }
      if (hasBackupSection(parsed, 'financeAccounts') && data.financeAccounts) {
        const mergedAcc = ctx.financeAccounts.length > 0
          ? mergeEntities(ctx.financeAccounts, data.financeAccounts, 'financeAccounts').merged
          : data.financeAccounts;
        ctx.setFinanceAccounts(mergedAcc);
        await writeAndTrack('dl_finance_accounts', mergedAcc);
      }
      if (hasBackupSection(parsed, 'financeCategories') && data.financeCategories) {
        const mergedCats = ctx.financeCategories.length > 0
          ? mergeEntities(ctx.financeCategories, data.financeCategories, 'financeCategories').merged
          : data.financeCategories;
        ctx.setFinanceCategories(mergedCats);
        await writeAndTrack('dl_finance_categories', mergedCats);
      }
      if (hasBackupSection(parsed, 'financeTransactions') && data.financeTransactions) {
        const mergedTx = ctx.financeTransactions.length > 0
          ? mergeEntities(ctx.financeTransactions, data.financeTransactions, 'financeTransactions').merged
          : data.financeTransactions;
        ctx.setFinanceTransactions(mergedTx);
        await writeAndTrack('dl_finance_transactions', mergedTx);
      }
      if (hasBackupSection(parsed, 'financeRecurring') && data.financeRecurring) {
        const mergedRec = ctx.financeRecurring.length > 0
          ? mergeEntities(ctx.financeRecurring, data.financeRecurring, 'financeRecurring').merged
          : data.financeRecurring;
        ctx.setFinanceRecurring(mergedRec);
        await writeAndTrack('dl_finance_recurring', mergedRec);
      }
      if (hasBackupSection(parsed, 'financeInstallments') && data.financeInstallments) {
        const mergedInst = ctx.financeInstallments.length > 0
          ? mergeEntities(ctx.financeInstallments, data.financeInstallments, 'financeInstallments').merged
          : data.financeInstallments;
        ctx.setFinanceInstallments(mergedInst);
        await writeAndTrack('dl_finance_installments', mergedInst);
      }
      if (hasBackupSection(parsed, 'customAiBackgrounds') && data.customAiBackgrounds) {
        const localAi = ctx.customAiBackgrounds.length > 0
          ? ctx.customAiBackgrounds
          : ((await storage.getItem<AICertificateBackground[]>('dl_custom_ai_backgrounds')) || (await getAllAIBackgroundsIncludingDeleted()));
        const mergedAi = localAi.length > 0
          ? mergeEntities(localAi, data.customAiBackgrounds, { entityTypeName: 'customAiBackgrounds', purgedRecords: activePurged }).merged
          : data.customAiBackgrounds;
        ctx.setCustomAiBackgrounds(mergedAi);
        await writeAndTrack('dl_custom_ai_backgrounds', mergedAi);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('gluck-ai-backgrounds-updated'));
        }
      }
      if (hasBackupSection(parsed, 'prunedLessonIds') && Array.isArray((parsed as any).prunedLessonIds)) {
        const incomingIds = (parsed as any).prunedLessonIds as string[];
        if (incomingIds.length > 0) {
          addPrunedLessonIds(incomingIds);
          await repairFutureAutoLessonTombstonesFromStorage({
            storedLessons: ctx.fullLessonsRef.current || [],
            recentlyDeletedLessons: ctx.recentlyDeletedRef.current?.lessons || [],
            purgedRecords: ctx.recentlyDeletedRef.current?.purgedRecords || [],
            dismissedLessonIds: ctx.dismissedDashboardLessonIds || [],
            forceRun: true
          });
          await writeAndTrack('dl_pruned_lesson_ids', Array.from(getPrunedLessonIds()));
        }
      }
      if (hasBackupSection(parsed, 'dismissedDashboardLessons') && Array.isArray(data.dismissedDashboardLessons)) {
        const currentDismissed = ctx.dismissedDashboardLessonIds || [];
        const mergedDismissed = mergeDismissedDashboardLessons(currentDismissed, data.dismissedDashboardLessons, isCloudDelta);
        ctx.setDismissedDashboardLessonIds(mergedDismissed);
        await writeAndTrack('dl_dismissed_dashboard_lessons', mergedDismissed);
      }
      if (hasBackupSection(parsed, 'financeNotifications') && data.financeNotifications) {
        const localFinNotif = (await storage.getItem<FinanceNotification[]>('dl_finance_notifications')) || [];
        const mergedFinNotif = localFinNotif.length > 0
          ? mergeEntities(localFinNotif, data.financeNotifications, 'financeNotifications').merged
          : data.financeNotifications;
        ctx.setFinanceNotifications(mergedFinNotif);
        await writeAndTrack('dl_finance_notifications', mergedFinNotif);
      }
      if (hasBackupSection(parsed, 'lernstudioSets') && data.lernstudioSets) {
        // Enforce protection: built-in sets must never be wiped or overwritten.
        // Merge incoming sets (custom + updates) with the bundled DEFAULT_LERNSTUDIO_SETS.
        const incomingCustomOnly = (data.lernstudioSets as any[]).filter(
          (s: any) => s && s.id && !DEFAULT_LERNSTUDIO_SETS.some((d) => d.id === s.id)
        );
        const localCustomOnly = (ctx.lernstudioSets as any[]).filter(
          (s: any) => s && s.id && !DEFAULT_LERNSTUDIO_SETS.some((d) => d.id === s.id)
        );
        const mergedCustom = localCustomOnly.length > 0
          ? mergeEntities(localCustomOnly, incomingCustomOnly, 'lernstudioSets').merged
          : incomingCustomOnly;

        // Combine active custom sets with the bundled DEFAULT_LERNSTUDIO_SETS
        const customActive = mergedCustom.filter((s: any) => s && !s.deleted);
        const finalSets = [...customActive, ...DEFAULT_LERNSTUDIO_SETS];

        ctx.setLernstudioSets(finalSets as LernstudioSet[]);
        await writeAndTrack('dl_lernstudio_sets', finalSets);
      }
      if (hasBackupSection(parsed, 'homeworkAssignments') && data.homeworkAssignments) {
        const activeUid = getCurrentHomeworkOwnerUid();
        const activeEmail = getCurrentHomeworkOwnerEmail();
        const localHw = getLocalAssignments();
        const ownedGroupIds = new Set<string>(
          (hasGroups ? (data.groups || []) : ctx.groups)
            .map((g: any) => String(g?.id || '').trim())
            .filter(Boolean)
        );
        const ownedSetIds = new Set<string>(
          (hasBackupSection(parsed, 'lernstudioSets') && Array.isArray(data.lernstudioSets)
            ? data.lernstudioSets
            : ctx.lernstudioSets
          )
            .map((s: any) => String(s?.id || '').trim())
            .filter(Boolean)
        );
        const ownedStudentIds = new Set<string>(
          (hasStudents ? (data.students || []) : ctx.students)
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
        const localPicker = readMergedPickerNames().names || [];
        const combined = Array.from(new Set([...localPicker, ...data.pickerNames]));
        writeSyncedPickerNames(combined, true);
        ctx.setPickerNamesVersion(v => v + 1);
      }
      if (hasBackupSection(parsed, 'grainGroupLearningRecords') && Array.isArray((data as any).grainGroupLearningRecords)) {
        const localLearning = await loadGrainGroupLearningRecords();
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
        const mergedSessions = ctx.groupWeeklySessionsRef.current.length > 0
          ? mergeEntities(ctx.groupWeeklySessionsRef.current as any[], incomingSessions, { entityTypeName: 'groupWeeklySessions', purgedRecords: activePurged }).merged
          : incomingSessions;
        const cleaned = mergedSessions.map((x) => sanitizeZoomRecordForStorage(x as GroupWeeklySession));
        ctx.groupWeeklySessionsRef.current = cleaned;
        ctx.setGroupWeeklySessions(cleaned);
        await writeAndTrack('glueck_group_weekly_sessions_v1', cleaned);
      }
      if (hasBackupSection(parsed, 'zoomMeetingRecords') && Array.isArray((data as any).zoomMeetingRecords)) {
        const incomingRecords = ((data as any).zoomMeetingRecords as any[]).map((x) => sanitizeZoomRecordForStorage(x));
        const mergedRecords = ctx.zoomMeetingRecordsRef.current.length > 0
          ? mergeEntities(ctx.zoomMeetingRecordsRef.current as any[], incomingRecords, { entityTypeName: 'zoomMeetingRecords', purgedRecords: activePurged }).merged
          : incomingRecords;
        const cleaned = mergedRecords.map((x) => sanitizeZoomRecordForStorage(x as ZoomMeetingRecord));
        ctx.zoomMeetingRecordsRef.current = cleaned;
        ctx.setZoomMeetingRecords(cleaned);
        await writeAndTrack('glueck_zoom_meeting_records_v1', cleaned);
      }
      if (hasBackupSection(parsed, 'zoomMeetingHistory') && Array.isArray((data as any).zoomMeetingHistory)) {
        const incomingHistory = ((data as any).zoomMeetingHistory as any[]).map((x) => sanitizeZoomRecordForStorage(x));
        const mergedHistory = ctx.zoomMeetingHistoryRef.current.length > 0
          ? mergeEntities(ctx.zoomMeetingHistoryRef.current as any[], incomingHistory, { entityTypeName: 'zoomMeetingHistory', purgedRecords: activePurged }).merged
          : incomingHistory;
        const cleaned = mergedHistory.map((x) => sanitizeZoomRecordForStorage(x as ZoomMeetingHistory));
        ctx.zoomMeetingHistoryRef.current = cleaned;
        ctx.setZoomMeetingHistory(cleaned);
        await writeAndTrack('glueck_zoom_meeting_history_v1', cleaned);
      }
      if (hasBackupSection(parsed, 'grainRecordingMatches') && Array.isArray((data as any).grainRecordingMatches)) {
        const incomingMatches = ((data as any).grainRecordingMatches as any[]).map((x) => sanitizeZoomRecordForStorage(x));
        const mergedMatches = ctx.grainRecordingMatches.length > 0
          ? mergeEntities(ctx.grainRecordingMatches as any[], incomingMatches, { entityTypeName: 'grainRecordingMatches', purgedRecords: activePurged }).merged
          : incomingMatches;
        const cleaned = mergedMatches.map((x) => sanitizeZoomRecordForStorage(x as GrainRecordingMatch));
        ctx.setGrainRecordingMatches(cleaned);
        await writeAndTrack('glueck_grain_recording_matches_v1', cleaned);
      }

      // Reconcile and safeguard synchronization metadata
      const reconciledState = await applyRestoreSyncSafeguards(
        {
          groups: hasGroups ? (data.groups || []) : ctx.groups,
          students: hasStudents ? (data.students || []) : ctx.students,
          lessons: hasLessons ? (data.lessons || []) : ctx.fullLessonsRef.current,
          payments: hasPayments ? (data.payments || []) : ctx.fullPaymentsRef.current,
          notifications: hasBackupSection(parsed, 'notifications') ? (data.notifications || []) : ctx.notifications,
          certificates: hasBackupSection(parsed, 'certificates') ? (data.certificates || []) : ctx.certificates,
          lernstudioSets: hasBackupSection(parsed, 'lernstudioSets') ? (data.lernstudioSets || []) : ctx.lernstudioSets,
          hodStudents: hasBackupSection(parsed, 'hodStudents') ? (data.hodStudents || []) : ctx.hodStudents,
          hodComplaints: hasBackupSection(parsed, 'hodComplaints') ? (data.hodComplaints || []) : ctx.hodComplaints,
          hodActionPlans: hasBackupSection(parsed, 'hodActionPlans') ? (data.hodActionPlans || []) : ctx.hodActionPlans,
          hodVisits: hasBackupSection(parsed, 'hodVisits') ? (data.hodVisits || []) : ctx.hodVisits,
          schoolNotes: hasBackupSection(parsed, 'schoolNotes') ? (data.schoolNotes || []) : ctx.schoolNotes,
          financeAccounts: hasBackupSection(parsed, 'financeAccounts') ? (data.financeAccounts || []) : ctx.financeAccounts,
          financeCategories: hasBackupSection(parsed, 'financeCategories') ? (data.financeCategories || []) : ctx.financeCategories,
          financeTransactions: hasBackupSection(parsed, 'financeTransactions') ? (data.financeTransactions || []) : ctx.financeTransactions,
          financeRecurring: hasBackupSection(parsed, 'financeRecurring') ? (data.financeRecurring || []) : ctx.financeRecurring,
          financeInstallments: hasBackupSection(parsed, 'financeInstallments') ? (data.financeInstallments || []) : ctx.financeInstallments,
          financeNotifications: hasBackupSection(parsed, 'financeNotifications') ? (data.financeNotifications || []) : []
        },
        ctx.syncStateRef.current
      );

      if (reconciledState) {
        ctx.setSyncState(reconciledState);
        ctx.syncStateRef.current = reconciledState;
        ctx.syncRevisionRef.current = reconciledState.localRevisionCounter;
        writtenStorageKeys.add('dl_sync_state');
      }

      const importedAtIso = new Date().toISOString();
      await writeAndTrack('dl_last_backup_time', importedAtIso);
      ctx.setLastBackupTime(importedAtIso);

      await storage.flushPendingWrites();
      const verifiedDurable = await storage.verifyDurableReadBack(Array.from(writtenStorageKeys));
      if (!verifiedDurable) {
        console.error('importBackupFile failed durable read-back verification');
        // S8-106: same rollback as the catch path — a failed verify must
        // not leave the half-restored mix in place.
        for (const [key, prior] of importRollback.entries()) {
          try {
            if (prior === null || prior === undefined) {
              await storage.removeItem(key);
            } else {
              await storage.setItem(key, prior as any);
            }
          } catch {}
        }
        return false;
      }

      // Rebuild notification schedules immediately using restored data to prevent duplicates or orphaned timers
      try {
        await rebuildAllNotificationSchedules(
          (hasBackupSection(parsed, 'notificationSettings') && data.notificationSettings) ? data.notificationSettings : ctx.notificationSettings,
          hasLessons ? (data.lessons || []) : ctx.lessons,
          hasGroups ? (data.groups || []) : ctx.groups,
          hasStudents ? (data.students || []) : ctx.students,
          hasPayments ? (data.payments || []) : ctx.payments,
          (hasProfile && data.profile) ? data.profile : ctx.profile,
          ctx.language
        );
      } catch (err) {
        console.error('Failed to rebuild notification schedules after restore:', err);
      }

      ctx.setExternalDataVersion(v => v + 1);

      /* confetti removed */
      return true;
    } catch (e) {
      console.error('Failed to restore backup', e);
      // S8-106: roll back tracked storage writes (best effort).
      for (const [key, prior] of importRollback.entries()) {
        try {
          if (prior === null || prior === undefined) {
            await storage.removeItem(key);
          } else {
            await storage.setItem(key, prior as any);
          }
        } catch {
          // Best effort — the original failure is already reported.
        }
      }
      return false;
    }
    // OLD-17: memoized so the provider value holds its identity across
    // renders that do not touch this function's inputs.
}


export function effectL11223Impl(ctx: AppCtx) {if (typeof window === 'undefined') return;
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
        ctx.setRecentlyDeleted((prev) => {
          const current = prev || { students: [], groups: [], lessons: [], purgedRecords: [] };
          const mergedPurged = mergePurgedTombstones(current.purgedRecords || [], [newTombstone]);
          const next = { ...current, purgedRecords: mergedPurged };
          ctx.recentlyDeletedRef.current = next;
          storage.setItem('dl_recently_deleted', next).catch(() => {});
          return next;
        });
      }

      ctx.bumpSyncRevision();
      ctx.performBackup().catch(() => {});
    };

    const handleHomeworkRestored = (evt: Event) => {
      const detail = (evt as CustomEvent)?.detail;
      const assignmentId = detail?.assignmentId;
      const safeId = detail?.safeId;
      if (!assignmentId) return;

      const currentList = getLocalAssignments();
      storage.setItem(getAssignmentsStorageKey(), currentList).catch(() => {});

      ctx.setRecentlyDeleted((prev) => {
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
        ctx.recentlyDeletedRef.current = next;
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
}


export async function exportBackupFileImpl(ctx: AppCtx) {const allLessonsToExport = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0)
      ? ctx.fullLessonsRef.current
      : ((await storage.getItem<Lesson[]>('dl_lessons')) || ctx.lessons);
    const allPaymentsToExport = (ctx.fullPaymentsRef.current && ctx.fullPaymentsRef.current.length > 0)
      ? ctx.fullPaymentsRef.current
      : ((await storage.getItem<PaymentRecord[]>('dl_payments')) || ctx.payments);

    const backupObj: BackupData & { prunedLessonIds?: string[] } = {
      timestamp: new Date().toISOString(),
      version: '2.0.0',
      profile: ctx.profile,
      schoolSettings: ctx.profile.schoolSettings,
      groups: ctx.groups,
      students: ctx.students.map(s => {
        if (s.avatarUrl && s.avatarUrl.startsWith('data:image')) {
          return { ...s, avatarUrl: '' };
        }
        return s;
      }),
      lessons: allLessonsToExport,
      payments: allPaymentsToExport,
      notifications: ctx.notifications,
      certificates: ctx.certificates,
      // S8-105: fields performBackup includes that the file export used
      // to omit (import already knows them) — the off-device copy must
      // not be poorer than the internal one.
      customAiBackgrounds: ctx.customAiBackgrounds,
      todos: ctx.todos,
      theme: ctx.theme,
      accentColor: ctx.accentColor,
      reportLanguage: ctx.reportLanguage,
      mobileBottomNavOrder: ctx.bottomNavOrder,
      sidebarNavOrder: ctx.sidebarNavOrder,
      pickerNames: readMergedPickerNames().names || [],
      prunedLessonIds: Array.from(getPrunedLessonIds()),
      activeLessonSessionState: {
        session: ctx.activeLessonSession || null,
        updatedAt: ctx.activeLessonSessionUpdatedAtRef.current || ctx.activeLessonSession?.updatedAt || 0
      },
      notificationSettings: ctx.notificationSettings,
      inspirationSettings: ctx.inspirationSettings,
      inspirationMessages: ctx.inspirationMessages,
      hodStudents: ctx.hodStudents,
      hodComplaints: ctx.hodComplaints,
      hodActionPlans: ctx.hodActionPlans,
      hodVisits: ctx.hodVisits,
      schoolNotes: ctx.schoolNotes,
      financeAccounts: ctx.financeAccounts,
      financeCategories: ctx.financeCategories,
      financeTransactions: ctx.financeTransactions,
      financeRecurring: ctx.financeRecurring,
      financeInstallments: ctx.financeInstallments,
      financeNotifications: ctx.financeNotifications,
      lernstudioSets: ctx.lernstudioSets,
      // F1 (fourth-pass review 2026-12-07): the file export omitted ALL
      // homework data while performBackup (auto-snapshots) includes it —
      // the off-device copy is the one that matters on device loss. Same
      // sources performBackup uses.
      homeworkAssignments: getLocalAssignments(),
      homeworkSubmissions: getLocalSubmissions(),
      grainGroupLearningRecords: await loadGrainGroupLearningRecords(),
      groupWeeklySessions: ctx.groupWeeklySessions.map((x) => sanitizeZoomRecordForStorage(x)),
      zoomMeetingRecords: ctx.zoomMeetingRecords.map((x) => sanitizeZoomRecordForStorage(x)),
      zoomMeetingHistory: ctx.zoomMeetingHistory.map((x) => sanitizeZoomRecordForStorage(x)),
      grainRecordingMatches: ctx.grainRecordingMatches.map((x) => sanitizeZoomRecordForStorage(x)),
      recentlyDeleted: ctx.recentlyDeletedRef.current || ctx.recentlyDeleted,
      dismissedDashboardLessons: ctx.dismissedDashboardLessonIds,
      // P17 (fifth-pass 2026-12-07): the dispatch-queue / morning /
      // payment-reminder "sent" markers — without them a file export
      // restored on a new device re-offers every sent report as unsent.
      dispatchedSentState: collectDispatchedSentState(),
      syncQueue: [],
    };
    const jsonStr = JSON.stringify(backupObj, null, 2);
    // F9 (fourth-pass review 2026-12-07): date-only names collide when two
    // backups are saved the same day — the second overwrites the first on
    // disk while both registry entries still point at the same path.
    const fileName = `znd_backup_${formatLocalDate()}_${formatLocalTimeCompact()}.json`;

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
}


export function verifyBackupIntegrityImpl(ctx: AppCtx) {const quickLessonsCount = ctx.lessons.filter(l => l.isQuickLesson || l.groupId === 'quick_group').length;
    const messages: string[] = [];

    // Check student IDs uniqueness
    const studentIds = ctx.students.map(s => s.id);
    const uniqueStudentIds = new Set(studentIds);
    if (studentIds.length !== uniqueStudentIds.size) {
      messages.push('⚠️ Doppelte Schüler-IDs entdeckt');
    }

    // Check lesson IDs uniqueness
    const lessonIds = ctx.lessons.map(l => l.id);
    const uniqueLessonIds = new Set(lessonIds);
    if (lessonIds.length !== uniqueLessonIds.size) {
      messages.push('⚠️ Doppelte Lektions-IDs entdeckt');
    }

    if (messages.length === 0) {
      messages.push('✓ Alle Datensätze sind lokal und in Google Backup verifiziert.');
      messages.push('✓ Keine Duplikate, keine fehlenden Referenzen.');
      messages.push('✓ Quick Lessons, Berichte und Zahlungen synchronisiert.');
    }

    return {
      timestamp: new Date().toISOString(),
      isValid: !messages.some(m => m.includes('⚠️')),
      totalRecords: ctx.groups.length + ctx.students.length + ctx.lessons.length + ctx.payments.length + ctx.notifications.length,
      details: {
        groupsCount: ctx.groups.length,
        studentsCount: ctx.students.length,
        lessonsCount: ctx.lessons.length,
        paymentsCount: ctx.payments.length,
        quickLessonsCount
      },
      messages
    };
}


export function teacherSettingsRecordImpl(ctx: AppCtx): TeacherSettingsRecord {const pickerNamesList = readMergedPickerNames().names ?? undefined;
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
    const grainLearning = loadGrainGroupLearningRecords();
    const grainGroupLearningRecords = grainLearning.length > 0 ? grainLearning : undefined;

    return {
      id: 'singleton_teacher_settings',
      profile: ctx.profile,
      schedulingPreferences: {
        defaultLessonDuration: 60,
        bufferBetweenLessonsMins: 15,
        autoAlertMinutes: 30
      },
      notificationSettings: ctx.notificationSettings,
      inspirationSettings: ctx.inspirationSettings,
      inspirationMessages: ctx.inspirationMessages,
      pickerNames: pickerNamesList,
      prunedLessonIds,
      deletedHomeworkIds,
      revokedShortIds,
      // S4: the teacher's chosen mirror provider (Firestore stays
      // authoritative when reachable; this is the offline P2P fallback).
      mirrorProvider: ctx.mirrorProvider ?? undefined,
      dispatchedSentState,
      grainRemovedLibraryIds,
      grainGroupLearningRecords,
      theme: ctx.theme,
      accentColor: ctx.accentColor,
      reportLanguage: ctx.reportLanguage,
      mobileBottomNavOrder: ctx.bottomNavOrder,
      sidebarNavOrder: ctx.sidebarNavOrder,
      activeLessonSessionState: {
        session: ctx.activeLessonSession || null,
        updatedAt: ctx.activeLessonSessionUpdatedAtRef.current || ctx.activeLessonSession?.updatedAt || 0
      },
      // S8: union-merged by mergeTeacherSettings — both devices firing
      // the same 30-min alert is the bug this closes.
      notifiedLessonAlerts: Object.keys(ctx.notifiedLessonAlerts).length > 0 ? ctx.notifiedLessonAlerts : undefined,
      // S12: report content, not a device preference.
      showAbsentNamesInGroupReport: ctx.showAbsentNamesInGroupReport,
      // S11: schedule prefs only — backup blobs stay per-device by design.
      autoBackupDaily: ctx.autoBackupPrefs.daily,
      autoBackupWeekly: ctx.autoBackupPrefs.weekly,
      autoBackupMonthly: ctx.autoBackupPrefs.monthly,
      autoBackupRetention: ctx.autoBackupPrefs.retention,
      recentlyDeleted: ctx.recentlyDeleted,
      dismissedDashboardLessons: ctx.dismissedDashboardLessonIds,
      updatedAt: ctx.settingsUpdatedAtRef.current,
      originDeviceId: ctx.syncState?.localDeviceId || 'local',
      originPlatform: detectLocalOriginPlatform(),
      originRevision: ctx.syncRevisionRef.current,
      deleted: false
    };
}


export function syncDataSourceImpl(ctx: AppCtx): SyncDataSource {
  return (({
    getLocalData: () => {
      const data: Record<string, any[]> = { ...ctx.localDataRef.current };
      const localDeviceId = ctx.syncStateRef.current?.localDeviceId || 'local';
      const localPlatform = detectLocalOriginPlatform();
      
      if (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) {
        // Guarantee latest active lessons are merged synchronously regardless of async storage queue
        const activeMap = new Map(data.lessons.map((l: any) => [l.id, l]));
        const fullMerged = ctx.fullLessonsRef.current.map(l => activeMap.has(l.id) ? activeMap.get(l.id) : l);
        const fullIds = new Set(fullMerged.map(l => l.id));
        data.lessons.forEach((l: any) => {
          if (!fullIds.has(l.id)) fullMerged.unshift(l);
        });
        
        // Strict deduplication
        const seen = new Set<string>();
        data.lessons = fullMerged.filter((l: any) => {
          if (!l || !l.id || seen.has(l.id)) return false;
          seen.add(l.id);
          return true;
        });
      }
      
      if (ctx.fullPaymentsRef.current && ctx.fullPaymentsRef.current.length > 0) {
        // Guarantee latest active payments are merged synchronously regardless of async storage queue
        const activeMap = new Map(data.payments.map((p: any) => [p.id, p]));
        const fullMerged = ctx.fullPaymentsRef.current.map(p => activeMap.has(p.id) ? activeMap.get(p.id) : p);
        const fullIds = new Set(fullMerged.map(p => p.id));
        data.payments.forEach((p: any) => {
          if (!fullIds.has(p.id)) fullMerged.unshift(p);
        });
        
        // Strict deduplication
        const seen = new Set<string>();
        data.payments = fullMerged.filter((p: any) => {
          if (!p || !p.id || seen.has(p.id)) return false;
          seen.add(p.id);
          return true;
        });
      }

      // C8: sets that reached state without wrapMutation (backup restore,
      // direct setters) still need origin metadata, or the sync engine
      // re-sends them on every cycle forever. C17: de-duplicate by id so a
      // duplicated id is never sent twice in one delta.
      if (Array.isArray(data.lernstudioSets)) {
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
            originRevision: st.originRevision || ctx.syncRevisionRef.current || 1
          }));
      }

      // Include local homework assignments & submissions in P2P sync so Computer and Android stay 100% consistent via P2P
      try {
        const rawHwAssignments = getLocalAssignments();
        data.homeworkAssignments = (Array.isArray(rawHwAssignments) ? rawHwAssignments : []).map((a: any) => {
          const ts = typeof a.updatedAt === 'number'
            ? a.updatedAt
            : Date.parse(a.updatedAt || a.createdAt || '') || Date.now();
          return {
            ...a,
            updatedAt: ts,
            originDeviceId: a.originDeviceId || localDeviceId,
            originPlatform: a.originPlatform || localPlatform,
            originRevision: a.originRevision || ctx.syncRevisionRef.current || 1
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
            : Date.parse(s.updatedAt || s.completedAt || s.startedAt || '') || Date.now();
          return {
            ...s,
            updatedAt: ts,
            originDeviceId: s.originDeviceId || localDeviceId,
            originPlatform: s.originPlatform || localPlatform,
            originRevision: s.originRevision || ctx.syncRevisionRef.current || 1
          };
        });
      } catch {
        data.homeworkSubmissions = [];
      }

      // Ensure customAiBackgrounds have normalized numeric updatedAt and origin metadata for P2P
      const rawAiBgs = Array.isArray(data.customAiBackgrounds)
        ? data.customAiBackgrounds
        : [];
      data.customAiBackgrounds = rawAiBgs.map((b: any) => {
        const ts = typeof b.updatedAt === 'number'
          ? b.updatedAt
          : Date.parse(String(b.updatedAt || b.createdAt || '')) || Date.now();
        return {
          ...b,
          updatedAt: ts,
          originDeviceId: b.originDeviceId || localDeviceId,
          originPlatform: b.originPlatform || localPlatform,
          originRevision: b.originRevision || 1
        };
      });

      // S7 (sixth pass): Lernstudio game results travel as their own
      // collection — append-only by id, capped at 200 per device.
      // playedAt is the record's timestamp (no separate updatedAt).
      const localGameResults = ctx.lernstudioGameResultsRef.current || [];
      data.lernstudioGameResults = localGameResults.map((r: any) => ({
        ...r,
        updatedAt: typeof r.playedAt === 'number' ? r.playedAt : Date.now(),
        originDeviceId: r.originDeviceId || localDeviceId,
        originPlatform: r.originPlatform || localPlatform,
        originRevision: r.originRevision || ctx.syncRevisionRef.current || 1
      }));

      // S10 (sixth pass): downloaded-files registry METADATA only — the
      // peer lists what exists, it cannot open the file (the device-local
      // URI / path / preview are stripped by toDownloadedFileSyncMeta).
      const localDownloaded = getDownloadedFilesRegistry();
      data.downloadedFiles = localDownloaded
        .map((rec: any) => {
          const meta = toDownloadedFileSyncMeta(rec);
          if (!meta) return null;
          return {
            ...meta,
            originDeviceId: localDeviceId,
            originRevision: ctx.syncRevisionRef.current || 1
          };
        })
        .filter(Boolean);

      return data;
    },
    getSyncState: () => ctx.syncStateRef.current as SyncStateMetadata,
    saveMergedData: async (key: string, data: any[]) => {
      switch (key) {
        case 'groups': {
          ctx.setGroups(data);
          await storage.setItem('dl_groups', data);
          break;
        }
        case 'students': {
          ctx.setStudents(data);
          await storage.setItem('dl_students', data);
          break;
        }
        case 'lessons': {
          await new Promise<void>((resolve) => {
            const nextOp = syncQueues.lesson.then(async () => {
              const existingFull = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0)
                ? ctx.fullLessonsRef.current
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
              const { deduplicated: deduped } = deduplicateLessonList(dedupedById, ctx.students);
              ctx.fullLessonsRef.current = deduped;
              // DIAG-FLIP (temporary): every ref assignment, with today's lessons.
              diagFlipRefAssign('saveMergedData', deduped);
              await storage.setItem('dl_lessons', deduped);
              ctx.setLessons(ctx.filterActiveLessons(deduped));
              resolve();
            });
            syncQueues.lesson = nextOp.catch((err) => {
              console.error('Cloud lessons merge error:', err);
              resolve();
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
          ctx.fullPaymentsRef.current = deduped;
          await storage.setItem('dl_payments', deduped);
          ctx.setPayments(ctx.filterActivePayments(deduped));
          break;
        }
        case 'notifications': {
          ctx.setNotifications(data);
          await storage.setItem('dl_notifications', data);
          break;
        }
        case 'todos': {
          ctx.setTodos(data);
          await storage.setItem('dl_quick_todos', data);
          break;
        }
        case 'certificates': {
          ctx.setCertificates(data);
          await storage.setItem('dl_certificates', data);
          break;
        }
        case 'schoolNotes': {
          ctx.setSchoolNotes(data);
          await storage.setItem('dl_school_notes', data);
          break;
        }
        case 'hodStudents': {
          ctx.setHodStudents(data);
          await storage.setItem('hod_german_students', data);
          break;
        }
        case 'hodComplaints': {
          ctx.setHodComplaints(data);
          await storage.setItem('hod_complaints', data);
          break;
        }
        case 'hodActionPlans': {
          ctx.setHodActionPlans(data);
          await storage.setItem('hod_student_action_plans', data);
          break;
        }
        case 'hodVisits': {
          ctx.setHodVisits(data);
          await storage.setItem('hod_visit_records', data);
          break;
        }
        case 'financeAccounts': {
          const currentTxs = (ctx.financeTransactions && Array.isArray(ctx.financeTransactions)) ? ctx.financeTransactions : [];
          const recalculated = recalculateAllAccountBalances(data, currentTxs);
          await storage.setItem('dl_finance_accounts', recalculated);
          const verified = await storage.verifyDurableReadBack(['dl_finance_accounts']);
          if (!verified) {
            throw new Error('Failed durable read-back verification for dl_finance_accounts');
          }
          ctx.setFinanceAccounts(recalculated);
          break;
        }
        case 'financeCategories': {
          await storage.setItem('dl_finance_categories', data);
          ctx.setFinanceCategories(data);
          break;
        }
        case 'financeTransactions': {
          await storage.setItem('dl_finance_transactions', data);
          ctx.setFinanceTransactions(data);
          const currentAccs = (ctx.localDataRef.current?.financeAccounts && ctx.localDataRef.current.financeAccounts.length > 0)
            ? ctx.localDataRef.current.financeAccounts
            : (ctx.financeAccounts || []);
          const recalculated = recalculateAllAccountBalances(currentAccs, data);
          await storage.setItem('dl_finance_accounts', recalculated);
          const verified = await storage.verifyDurableReadBack(['dl_finance_transactions', 'dl_finance_accounts']);
          if (!verified) {
            throw new Error('Failed durable read-back verification for financeTransactions');
          }
          ctx.setFinanceAccounts(recalculated);
          break;
        }
        case 'financeRecurring': {
          await storage.setItem('dl_finance_recurring', data);
          ctx.setFinanceRecurring(data);
          break;
        }
        case 'financeInstallments': {
          await storage.setItem('dl_finance_installments', data);
          ctx.setFinanceInstallments(data);
          break;
        }
        case 'financeNotifications': {
          await storage.setItem('dl_finance_notifications', data);
          ctx.setFinanceNotifications(data);
          break;
        }
        case 'customAiBackgrounds': {
          const normalizedBgs = (Array.isArray(data) ? data : []).filter((b: any) => b && b.id);
          await storage.setItem('dl_custom_ai_backgrounds', normalizedBgs);
          ctx.setCustomAiBackgrounds(normalizedBgs);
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
          ctx.setExternalDataVersion(v => v + 1);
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
          ctx.setExternalDataVersion(v => v + 1);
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
            if (ls && ls.id) existingMap.set(ls.id, ls);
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
          ctx.setLernstudioSets(finalSets);
          break;
        }
        case 'groupWeeklySessions': {
          const cleaned = (Array.isArray(data) ? data : []).map((x) => sanitizeZoomRecordForStorage(x as GroupWeeklySession));
          ctx.groupWeeklySessionsRef.current = cleaned;
          ctx.setGroupWeeklySessions(cleaned);
          await storage.setItem('glueck_group_weekly_sessions_v1', cleaned);
          break;
        }
        case 'zoomMeetingRecords': {
          const cleaned = (Array.isArray(data) ? data : []).map((x) => sanitizeZoomRecordForStorage(x as ZoomMeetingRecord));
          ctx.zoomMeetingRecordsRef.current = cleaned;
          ctx.setZoomMeetingRecords(cleaned);
          await storage.setItem('glueck_zoom_meeting_records_v1', cleaned);
          break;
        }
        case 'zoomMeetingHistory': {
          const cleaned = (Array.isArray(data) ? data : []).map((x) => sanitizeZoomRecordForStorage(x as ZoomMeetingHistory));
          ctx.zoomMeetingHistoryRef.current = cleaned;
          ctx.setZoomMeetingHistory(cleaned);
          await storage.setItem('glueck_zoom_meeting_history_v1', cleaned);
          break;
        }
        case 'grainRecordingMatches': {
          const cleaned = (Array.isArray(data) ? data : []).map((x) => sanitizeZoomRecordForStorage(x as GrainRecordingMatch));
          ctx.setGrainRecordingMatches(cleaned);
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
          ctx.lernstudioGameResultsRef.current = mergedResults;
          ctx.setLernstudioGameResults(mergedResults);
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
              ctx.setProfile(incomingProfile);
              if (incomingProfile.language && ['ar', 'en', 'de'].includes(incomingProfile.language)) {
                ctx.setLanguageState(incomingProfile.language);
                await storage.setItem('dl_language', incomingProfile.language);
              }
              ctx.setExternalDataVersion(v => v + 1);
            }
            if (incoming?.notificationSettings) {
              const nextNotifSettings = { ...DEFAULT_NOTIFICATION_SETTINGS, ...incoming.notificationSettings };
              await storage.setItem('dl_notification_settings', nextNotifSettings);
              ctx.setNotificationSettings(nextNotifSettings);
            }
            if (incoming?.inspirationSettings) {
              await storage.setItem('dl_inspiration_settings', incoming.inspirationSettings);
              ctx.setInspirationSettings(incoming.inspirationSettings);
            }
            if (Array.isArray(incoming?.inspirationMessages) && incoming.inspirationMessages.length > 0) {
              await storage.setItem('dl_inspiration_messages', incoming.inspirationMessages);
              ctx.setInspirationMessages(incoming.inspirationMessages);
            }
            if (incoming?.theme && ['light', 'dark', 'amoled', 'tinted'].includes(incoming.theme)) {
              ctx.setThemeState(incoming.theme);
              await storage.setItem('dl_theme', incoming.theme);
              settingsKeys.push('dl_theme');
            }
            if (incoming?.accentColor) {
              ctx.setAccentColorState(incoming.accentColor);
              await storage.setItem('dl_accent_color', incoming.accentColor);
              settingsKeys.push('dl_accent_color');
            }
            if (incoming?.reportLanguage && ['ar', 'en', 'de'].includes(incoming.reportLanguage)) {
              ctx.setReportLanguageState(incoming.reportLanguage);
              await storage.setItem('dl_report_language', incoming.reportLanguage);
              settingsKeys.push('dl_report_language');
            }
            if (incoming?.notifiedLessonAlerts && typeof incoming.notifiedLessonAlerts === 'object') {
              // S8: union-merge by lesson key — an alert fired on the peer
              // suppresses the duplicate here. Applied without a settings
              // bump: this is receipt, not a local change.
              const mergedAlerts = {
                ...ctx.notifiedLessonAlertsRef.current,
                ...incoming.notifiedLessonAlerts
              };
              ctx.notifiedLessonAlertsRef.current = mergedAlerts;
              ctx.setNotifiedLessonAlerts(mergedAlerts);
              await storage.setItem('dl_notified_lesson_alerts', mergedAlerts);
              settingsKeys.push('dl_notified_lesson_alerts');
            }
            if (typeof incoming?.showAbsentNamesInGroupReport === 'boolean') {
              // S12: report content — the peer's newer choice wins.
              ctx.setShowAbsentNamesInGroupReportState(incoming.showAbsentNamesInGroupReport);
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
              ctx.setAutoBackupPrefsState(nextPrefs);
              writeAutoBackupPrefsToStorage(nextPrefs);
            }
            if (Array.isArray(incoming?.mobileBottomNavOrder) && incoming.mobileBottomNavOrder.length > 0) {
              const filtered = incoming.mobileBottomNavOrder.filter(id => DEFAULT_BOTTOM_NAV_ORDER.includes(id));
              const missing = DEFAULT_BOTTOM_NAV_ORDER.filter(id => !filtered.includes(id));
              const nextOrder = [...filtered, ...missing];
              ctx.setBottomNavOrderState(nextOrder);
              try {
                localStorage.setItem('dl_mobile_bottom_nav_order', JSON.stringify(nextOrder));
              } catch {}
              try {
                void storage.setItem('dl_mobile_bottom_nav_order', nextOrder);
              } catch {}
            }
            if (Array.isArray(incoming?.sidebarNavOrder) && incoming.sidebarNavOrder.length > 0) {
              ctx.setSidebarNavOrderState(incoming.sidebarNavOrder);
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
              ctx.setPickerNamesVersion(v => v + 1);
            }
            if (incoming?.activeLessonSessionState) {
              const incomingSessState = incoming.activeLessonSessionState;
              const incomingSessTs = typeof incomingSessState.updatedAt === 'number' ? incomingSessState.updatedAt : 0;
              if (incomingSessTs >= ctx.activeLessonSessionUpdatedAtRef.current) {
                const candidate = incomingSessState.session && typeof incomingSessState.session.lessonId === 'string'
                  ? incomingSessState.session
                  : null;
                const currentLessons = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) ? ctx.fullLessonsRef.current : ctx.lessons;
                const matchingLesson = candidate ? currentLessons.find((l: any) => l && l.id === candidate.lessonId) : null;
                const isTargetActive = candidate && (!matchingLesson || (!matchingLesson.deleted && matchingLesson.status !== 'completed' && matchingLesson.status !== 'cancelled'));
                ctx.activeLessonSessionUpdatedAtRef.current = incomingSessTs;
                await storage.setItem('dl_active_lesson_session_updated_at', incomingSessTs);
                if (isTargetActive && candidate) {
                  ctx.setActiveLessonSession(candidate);
                  await storage.setItem('dl_active_lesson_session', candidate);
                } else {
                  ctx.setActiveLessonSession(null);
                  clearActiveLessonNotification();
                  storage.removeItem('dl_active_lesson_session');
                }
              }
            }
            if (incoming?.recentlyDeleted) {
              const mergedRec = mergeRecentlyDeleted(ctx.recentlyDeletedRef.current, incoming.recentlyDeleted);
              await storage.setItem('dl_recently_deleted', mergedRec);
              settingsKeys.push('dl_recently_deleted');
              ctx.recentlyDeletedRef.current = mergedRec;
              ctx.setRecentlyDeleted(mergedRec);
              const incomingPurged = mergedRec.purgedRecords || [];
              if (incomingPurged.length > 0) {
                ctx.applyCascadePurgeTombstonesToAppState(incomingPurged);
              }
            }
            if (Array.isArray(incoming?.prunedLessonIds) && incoming.prunedLessonIds.length > 0) {
              addPrunedLessonIds(incoming.prunedLessonIds);
              await repairFutureAutoLessonTombstonesFromStorage({
                storedLessons: ctx.fullLessonsRef.current || ctx.lessons || [],
                recentlyDeletedLessons: ctx.recentlyDeletedRef.current?.lessons || [],
                purgedRecords: ctx.recentlyDeletedRef.current?.purgedRecords || [],
                dismissedLessonIds: ctx.dismissedDashboardLessonIds || [],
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
                ctx.setHomeworkDeletedVersion(v => v + 1);
                ctx.setExternalDataVersion(v => v + 1);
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
              if (revokedAny) ctx.setHomeworkDeletedVersion(v => v + 1);
            }
            // S4: the peer's chosen mirror provider — cache it locally
            // so this device resolves recordings to the chosen provider
            // when Firestore is unreachable. Firestore stays
            // authoritative when readable (loadMirrorProvider).
            ctx.applyIncomingMirrorProvider(incoming?.mirrorProvider, true);
            // S5: dispatch / morning / payment-reminder "sent" markers.
            // restoreDispatchedSentState merges (never clobbers a newer
            // local marker) and returns the keys it actually wrote.
            if (incoming?.dispatchedSentState && typeof incoming.dispatchedSentState === 'object') {
              const written = restoreDispatchedSentState(incoming.dispatchedSentState as Record<string, string>);
              if (written.length > 0) ctx.setDispatchedSentVersion(v => v + 1);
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
            if (Array.isArray(incoming?.grainRemovedLibraryIds) && incoming.grainRemovedLibraryIds.length > 0) {
              addRemovedGrainLibraryIds(
                incoming.grainRemovedLibraryIds.filter((id: any) => typeof id === 'string' && id)
              );
            }
            if (Array.isArray(incoming?.grainGroupLearningRecords) && incoming.grainGroupLearningRecords.length > 0) {
              saveGrainGroupLearningRecords(incoming.grainGroupLearningRecords as any);
            }
            if (incoming?.dismissedDashboardLessons) {
              await storage.setItem('dl_dismissed_dashboard_lessons', incoming.dismissedDashboardLessons);
              settingsKeys.push('dl_dismissed_dashboard_lessons');
              ctx.setDismissedDashboardLessonIds(incoming.dismissedDashboardLessons);
            }
            if (typeof incoming?.updatedAt === 'number' && incoming.updatedAt > ctx.settingsUpdatedAtRef.current) {
              ctx.settingsUpdatedAtRef.current = incoming.updatedAt;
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
      }
      await storage.flushPendingWrites();
    },
    updateSyncState: async (newState: SyncStateMetadata) => {
      const sanitized = sanitizeSyncStateForStorage(newState);
      ctx.setSyncState(sanitized);
      ctx.syncStateRef.current = sanitized;
      ctx.syncRevisionRef.current = sanitized.localRevisionCounter;
      await storage.setItem('dl_sync_state', sanitized);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('dl_sync_state_changed', { detail: sanitized }));
      }
    }
  }));
}


export function effectL12612Impl(ctx: AppCtx) {if (ctx.syncState && ctx.isSyncReady) {
      autoSyncEngine.init(ctx.syncDataSource);
    }
}


export async function triggerSyncImpl(ctx: AppCtx, peerId: string) {if (!ctx.syncState) return false;
    const res = await autoSyncEngine.executeSync(peerId, 'Manual Sync', false);
    return res.success;
}


export async function syncAllPeersImpl(ctx: AppCtx) {if (!ctx.syncState) return { success: false, syncedCount: 0 };
    const onlinePeers = (ctx.syncState.pairedPeers || []).filter(p => {
      const presence = ctx.devicePresences?.get(p.deviceId);
      return presence ? presence.isOnline : false;
    });

    const peersToSync = onlinePeers.length > 0 ? onlinePeers : (ctx.syncState.pairedPeers || []);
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
}


export async function forceSyncPeerImpl(ctx: AppCtx, peerId: string) {if (!ctx.syncState) throw new Error('Sync not initialized');
    return await autoSyncEngine.executeSync(peerId, 'Force Full Sync', true);
}


export function getPendingOutboxImpl(ctx: AppCtx) {if (!ctx.syncState) return { totalCount: 0, byEntity: {}, items: [], oldestPendingTimestamp: null };
    return calculatePendingOutbox(
      ctx.syncState.peerWatermarkTable || {},
      ctx.syncDataSource.getLocalData(),
      ctx.syncState.pairedPeers || []
    );
}


export async function getSyncHistoryImpl(ctx: AppCtx) {return await syncHistoryService.getHistory();
}


export async function clearSyncHistoryImpl(ctx: AppCtx) {await syncHistoryService.clearHistory();
}


export async function startHostingImpl(ctx: AppCtx) {const current = ctx.syncStateRef.current || ctx.syncState;
    if (!current) throw new Error('Sync not initialized');
    return await startLocalServer(current.localDeviceName, current.localDeviceId, current, ctx.syncDataSource);
}


export async function regeneratePinImpl(ctx: AppCtx) {return await regeneratePairingPin(undefined, ctx.syncDataSource);
}


export async function rediscoverPeersImpl(ctx: AppCtx) {const peers = ctx.syncStateRef.current?.pairedPeers || [];
    return await rediscoverPairedPeers(peers);
}


export async function unpairPeerImpl(ctx: AppCtx, peerId: string) {const current = ctx.syncStateRef.current;
    if (!current) return;
    const updatedPeers = (current.pairedPeers || []).filter((p) => p.deviceId !== peerId);
    presenceService.updatePresenceManually(peerId, false);
    await ctx.syncDataSource.updateSyncState({ ...current, pairedPeers: updatedPeers });
}
