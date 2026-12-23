import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { isRedundantScreenHidden } from '../utils/boodyFeatureRegistry';
import { englishizeGroupNames } from '../utils/nameUtils';
import { 
  Student, Group, Lesson, PaymentRecord, CertificateRecord, NotificationItem,
  FinanceAccount, FinanceCategory, FinanceTransaction, FinanceRecurring, FinanceInstallment,
  SchoolNote
} from '../types';
import { formatLocalDate, formatLocalTimeCompact, fmtDate, fmtDateTime } from '../utils/timeUtils';
import { storage } from '../services/storageService';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { shareFileNative } from '../services/downloadedFilesService';
import { inAppConfirm } from '../shared/inAppDialog';
import {
  AUTO_BACKUP_LAST_EXTERNAL_EXPORT_KEY,
  AUTO_BACKUP_EXPORT_REMINDER_DUE_KEY,
  listAutoBackupSnapshots,
  readAutoBackupSnapshotData,
  deleteAutoBackupSnapshot,
  AutoBackupSnapshotMeta
} from '../hooks/useAutomatedDailyBackup';
import {
  listEmergencyBackups,
  restoreEmergencyBackup,
  EmergencyBackupInfo
} from '../services/dataSanitizer';
import {
  loadRestorePointSnapshot,
  buildRestorePointSnapshot,
  replaceRestoreCollection,
  createRollbackFailureTracker,
  formatPartialRollbackMessage,
  RestorePointSnapshot
} from '../utils/restorePointUtils';
import {
  ALL_BACKUP_CATEGORIES, BackupCategory, calculateBackupStats,
  generateBackupFilename, encryptBackupData, decryptBackupData,
  analyzeBackupPayload, validateAndSanitizeBackupPayload, hasBackupSection,
  MAX_BACKUP_FILE_SIZE_BYTES, isBackupFileSizeValid, checkBackupPayloadSize,
  sweepPurgedIdsFromReplace, isBackupPayloadCompleteForCategories,
  listSkippedBackupSections, normalizeArchivedState,
  RestoreAnalysisResult, RestoreHistoryEntry
} from '../utils/backupEngine';
// P0-2: smart/merge restores must merge like importBackupFile does —
// mergeEntities (updatedAt LWW + terminal-status guard + tombstone sweep)
// instead of a blind {...existing, ...imported} spread — and re-stamp sync
// state afterwards so restored records are actually re-sent to peers.
import { mergeEntities, mergeRecentlyDeleted, mergeDismissedDashboardLessons, isExplicitlyRestoredAfterPurge, parseTimestampMs } from '../services/sync/mergeEngine';
import { applyRestoreSyncSafeguards } from '../services/sync/backupSafetyService';
import { recalculateAllAccountBalances } from '../services/financeService';
// R13-20: restores/undo run inside the sync merge lock — an inbound
// sync merging mid-restore mixed the two states and advanced its
// watermarks as if the mixed result were clean.
import { runSyncMergeExclusive } from '../services/sync/syncOrchestrator';
// F1/F7: homework lives outside the context state (per-owner local
// storage) — the export/restore paths read it with the same helpers
// performBackup / importBackupFile use.
import {
  getLocalAssignments, getLocalSubmissions,
  writeLocalAssignmentsForScope, writeLocalSubmissionsForScope,
  getAssignmentsStorageKey, getSubmissionsStorageKey
} from '../shared/homeworkStorageSync';
// F7: Zoom/Grain record collections + pruned-lesson tombstones, for the
// full-field restore point and the advanced restore's meeting_links /
// schedule categories.
import { loadGrainGroupLearningRecords, saveGrainGroupLearningRecords } from '../services/grainService';
import { getPrunedLessonIds, setPrunedLessonIds, addPrunedLessonIds } from '../services/lessonCleanupService';
import { readMergedPickerNames, writeSyncedPickerNames } from '../utils/pickerNamesUtils';
import { collectDispatchedSentState, restoreDispatchedSentState, isDispatchedSentKey } from '../utils/whatsappQueueUtils';
import {
  collectBackupLocalState, restoreBackupLocalState,
  captureBackupLocalStateExact, restoreBackupLocalStateExact
} from '../services/backupLocalState';
import { 
  Download, Upload, ShieldCheck, Database, Lock, Unlock, 
  RefreshCw, RotateCcw, CheckSquare, Square, Users, User, 
  BookOpen, Award, DollarSign, Calendar, Clock, Settings, 
  MessageSquare, Video, FileText, Layout, Bell, AlertTriangle, 
  CheckCircle2, Share2, Save, HardDrive, Sparkles, History, 
  Eye, Sliders, ArrowRight, ShieldAlert, FileCode, Check, Building, School,
  GraduationCap, Trophy, Trash2, X
} from 'lucide-react';
import { GoogleCloudSyncCard } from './GoogleCloudSyncCard';
import { useLocalToast } from '../shared/useLocalToast';
import { SmartDataCleanupCard } from './SmartDataCleanupCard';
import {
  exportPageImagesBundle,
  importPageImagesBundle,
  serializePageImagesBundle,
  PageImagesBundleExportError,
  MAX_PAGE_IMAGES_PER_BUNDLE,
  MAX_PAGE_IMAGES_BUNDLE_CHARS,
  isPageImagesBundleFileSizeValid,
} from '../shared/lernstudioPageImageStore';

interface SmartBackupCenterProps {
  onBack?: () => void;
}

/**
 * R13-50: one honest export-save path. The old duplicated blocks set
 * nativeSaved=true for a Cache write (not Documents), treated a share
 * timeout as success, and then claimed "saved to Documents/Downloads"
 * even when the Documents write had failed and the web download threw.
 * Success now means the file really landed in Documents or a browser
 * download really started; anything else throws.
 */
export async function saveBackupFileHonestly(
  fileName: string,
  jsonString: string,
  shareTitle: string
): Promise<{ documents: boolean; downloaded: boolean }> {
  let documents = false;
  let downloaded = false;
  if (Capacitor.isNativePlatform()) {
    try {
      await Filesystem.writeFile({
        path: fileName,
        data: jsonString,
        directory: Directory.Documents,
        encoding: Encoding.UTF8
      });
      documents = true;
    } catch (docErr) {
      console.warn('Could not save directly to Documents, continuing with Cache:', docErr);
    }
    try {
      const savedFile = await Filesystem.writeFile({
        path: fileName,
        data: jsonString,
        directory: Directory.Cache,
        encoding: Encoding.UTF8
      });
      // Share is a convenience copy; its dismissal/timeout neither
      // proves nor negates the Documents/download save above/below.
      await Promise.race([
        shareFileNative(savedFile.uri, fileName, shareTitle),
        new Promise((resolve) => setTimeout(resolve, 2500))
      ]).catch((shareErr) => console.warn('Native share dismissed or failed:', shareErr));
    } catch (cacheErr) {
      console.warn('Native cache export failed:', cacheErr);
    }
  }
  try {
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    downloaded = true;
  } catch (webDownloadErr) {
    console.error('Web download failed:', webDownloadErr);
    if (!documents) throw webDownloadErr;
  }
  if (!documents && !downloaded) {
    throw new Error('Backup file could not be saved to Documents or Downloads');
  }
  return { documents, downloaded };
}

/**
 * R12-10: the restore-history entry is a LOG, written after the restore
 * itself already applied. It used to be a bare localStorage.setItem
 * inside the commit try — on a full localStorage (the user's phone) the
 * quota throw rolled back a SUCCESSFUL advanced restore, told the
 * simple-restore user it failed, and told the undo user "nothing was
 * changed" when everything had. Best-effort only, never throws: evict
 * dead legacy Firestore multi-tab keys and retry (same pattern as the
 * OTA ready record in shared/otaUpdate.ts), then shrink the log
 * newest-first until it fits. Returns false only when even the single
 * newest entry cannot be stored.
 */
export function persistRestoreHistoryBestEffort(logs: RestoreHistoryEntry[]): boolean {
  // Team7: silent-drop store returned true with no log stored;
  // verify read-back so the shrink/evict ladder actually runs.
  const writeVerified = (entries: RestoreHistoryEntry[]): boolean => {
    const text = JSON.stringify(entries);
    localStorage.setItem('dl_restore_history', text);
    return localStorage.getItem('dl_restore_history') === text;
  };
  const attempts = [logs, logs.slice(0, 5), logs.slice(0, 1)];
  for (let i = 0; i < attempts.length; i++) {
    try {
      if (writeVerified(attempts[i])) return true;
      throw new Error('restore history silently dropped');
    } catch {
      if (i === 0 && Capacitor.isNativePlatform()) {
        // Free dead keys once (native only, like the OTA ready
        // record), then the same-size retry may fit.
        try {
          for (let k = localStorage.length - 1; k >= 0; k--) {
            const key = localStorage.key(k);
            if (key && /^(firestore_clients_|firestore_targets_|firestore_mutations_|firestore_online_state_|firestore_sequence_number_|firestore_zombie_)/.test(key)) {
              localStorage.removeItem(key);
            }
          }
          if (writeVerified(logs)) return true;
          throw new Error('restore history silently dropped');
        } catch { /* fall through to the shrunk attempts */ }
      }
    }
  }
  try {
    // Last resort: the old log itself is what does not fit alongside
    // everything else — drop it and keep only the newest entry.
    localStorage.removeItem('dl_restore_history');
    return writeVerified(logs.slice(0, 1));
  } catch {
    return false;
  }
}

export const SmartBackupCenter: React.FC<SmartBackupCenterProps> = ({ onBack }) => {
  const { 
    students, groups, lessons, payments, notifications, 
    profile, notificationSettings, inspirationSettings, 
    inspirationMessages, todos, certificates,
    hodStudents, hodComplaints, hodActionPlans, hodVisits,
    schoolNotes, lernstudioSets,
    financeAccounts, financeCategories, financeTransactions, financeRecurring, financeInstallments,
    setStudents, setGroups, setLessons, setPayments, setNotifications, setProfile, 
    setNotificationSettings, setInspirationSettings, setInspirationMessages,
    setTodos, setCertificates,
    setHodStudents, setHodComplaints, setHodActionPlans, setHodVisits,
    setSchoolNotes, setLernstudioSets,
    setFinanceAccounts, setFinanceCategories, setFinanceTransactions, setFinanceRecurring, setFinanceInstallments,
    updateFullLessonsStorage, updateFullPaymentsStorage,
    bumpExternalDataVersion,
    recentlyDeleted, setRecentlyDeleted, syncState, updateSyncState,
    lastBackupTime, performBackup, exportBackupFile, importBackupFile,
    // F7: the sections the Center restore paths used to skip — needed for
    // the full-field restore point, the advanced restore, and Undo.
    theme, accentColor, reportLanguage, bottomNavOrder,
    financeNotifications, setFinanceNotifications,
    dismissedDashboardLessonIds, setDismissedDashboardLessonIds,
    customAiBackgrounds, setCustomAiBackgrounds,
    groupWeeklySessions, setGroupWeeklySessions,
    zoomMeetingRecords, setZoomMeetingRecords,
    zoomMeetingHistory, setZoomMeetingHistory,
    grainRecordingMatches, setGrainRecordingMatches,
    activeLessonSession, setActiveLessonSession,
    setTheme, setAccentColor, setReportLanguage, setBottomNavOrder, setSidebarNavOrder,
    autoBackupPrefs, setAutoBackupPrefs,
    t, _t
  } = useApp();

  // Active Tab: 'simple' | 'backup' | 'restore' | 'auto_settings' | 'history'
  const [activeTab, setActiveTab] = useState<'simple' | 'backup' | 'restore' | 'auto_settings' | 'history'>('simple');

  // Pass10 P3-4: per-banner announcement toasts behind persistent
  // sr-only regions at the root. Visible banner state is unchanged
  // (focus on a banner close never unmounts mid-repeat); the
  // sequenced toast clear-firsts the region so a repeat identical
  // message re-announces. Errors assertive, success/progress polite.
  const { toastMsg: simpleSuccessAnnounce, showToast: announceSimpleSuccess, clearToast: clearSimpleSuccessAnnounce } = useLocalToast(0);
  const { toastMsg: simpleErrorAnnounce, showToast: announceSimpleError, clearToast: clearSimpleErrorAnnounce } = useLocalToast(0);
  const { toastMsg: exportAnnounce, showToast: announceExport, clearToast: clearExportAnnounce } = useLocalToast(0);
  const { toastMsg: exportErrorAnnounce, showToast: announceExportError, clearToast: clearExportErrorAnnounce } = useLocalToast(0);
  const { toastMsg: restoreAnnounce, showToast: announceRestore, clearToast: clearRestoreAnnounce } = useLocalToast(0);
  const { toastMsg: restoreErrorAnnounce, showToast: announceRestoreError, clearToast: clearRestoreErrorAnnounce } = useLocalToast(0);
  const { toastMsg: autoAnnounce, showToast: announceAuto, clearToast: clearAutoAnnounce } = useLocalToast(0);
  const { toastMsg: autoErrorAnnounce, showToast: announceAutoError, clearToast: clearAutoErrorAnnounce } = useLocalToast(0);
  // Pass10 P3-5: synchronous guards for the aria-disabled
  // destructive/processing buttons (state lags a same-tick tap;
  // restore/rollback/delete must never run twice).
  const rollbackBusyRef = useRef(false);
  const simpleExportBusyRef = useRef(false);
  const simpleRestoreBusyRef = useRef(false);
  const pageBundleBusyRef = useRef(false);
  const categoryExportBusyRef = useRef(false);
  const selectiveRestoreBusyRef = useRef(false);
  const autoSnapshotBusyRef = useRef(false);
  const emergencyBusyRef = useRef(false);
  const autoSnapshotsHeadingRef = useRef<HTMLHeadingElement | null>(null);

  // Simple Tab states
  const [isSimpleExporting, setIsSimpleExporting] = useState<boolean>(false);
  const [isSimpleRestoring, setIsSimpleRestoring] = useState<boolean>(false);
  const [simpleRestoreFileName, setSimpleRestoreFileName] = useState<string>('');
  const [simpleSuccessMsg, setSimpleSuccessMsgState] = useState<string | null>(null);
  const simpleSuccessValueRef = useRef<string | null>(null);
  const setSimpleSuccessMsg = (value: React.SetStateAction<string | null>) => {
    const msg = typeof value === 'function'
      ? (value as (prev: string | null) => string | null)(simpleSuccessValueRef.current)
      : value;
    simpleSuccessValueRef.current = msg;
    setSimpleSuccessMsgState(msg);
    if (msg) announceSimpleSuccess(msg, 0); else clearSimpleSuccessAnnounce();
  };
  const [simpleErrorMsg, setSimpleErrorMsgState] = useState<string | null>(null);
  const setSimpleErrorMsg = (msg: string | null) => {
    setSimpleErrorMsgState(msg);
    if (msg) announceSimpleError(msg, 0); else clearSimpleErrorAnnounce();
  };
  const simpleFileInputRef = useRef<HTMLInputElement>(null);
  const pageImagesInputRef = useRef<HTMLInputElement>(null);
  const [isPageBundleBusy, setIsPageBundleBusy] = useState<boolean>(false);

  // Backup Category Selection
  const [selectedCategories, setSelectedCategories] = useState<BackupCategory[]>(
    ALL_BACKUP_CATEGORIES.map(c => c.id)
  );

  // Encryption Password
  const [enablePassword, setEnablePassword] = useState<boolean>(false);
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);

  // Export State & Progress
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportStatusMsg, setExportStatusMsgState] = useState<string | null>(null);
  const setExportStatusMsg = (msg: string | null) => {
    setExportStatusMsgState(msg);
    if (!msg) { clearExportAnnounce(); clearExportErrorAnnounce(); }
    else if (msg.includes('❌') || msg.startsWith('⚠️')) {
      clearExportAnnounce(); announceExportError(msg, 0);
    } else { clearExportErrorAnnounce(); announceExport(msg, 0); }
  };

  // Restore State
  const [restoreFileContent, setRestoreFileContent] = useState<string | null>(null);
  const [restoreFileName, setRestoreFileName] = useState<string>('');
  const [decryptPasswordInput, setDecryptPasswordInput] = useState<string>('');
  const [analysis, setAnalysis] = useState<RestoreAnalysisResult | null>(null);
  const [selectedRestoreCategories, setSelectedRestoreCategories] = useState<BackupCategory[]>([]);
  const [restoreMode, setRestoreMode] = useState<'smart' | 'merge' | 'replace'>('smart');
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [restoreProgress, setRestoreProgress] = useState<number>(0);
  const [restoreSuccessMsg, setRestoreSuccessMsgState] = useState<string | null>(null);
  const restoreValueRef = useRef<string | null>(null);
  const setRestoreSuccessMsg = (value: React.SetStateAction<string | null>) => {
    const msg = typeof value === 'function'
      ? (value as (prev: string | null) => string | null)(restoreValueRef.current)
      : value;
    restoreValueRef.current = msg;
    setRestoreSuccessMsgState(msg);
    if (!msg) { clearRestoreAnnounce(); clearRestoreErrorAnnounce(); }
    else if (msg.includes('❌') || msg.startsWith('Restore failed')) {
      clearRestoreAnnounce(); announceRestoreError(msg, 0);
    } else { clearRestoreErrorAnnounce(); announceRestore(msg, 0); }
  };
  const [showReplaceWarning, setShowReplaceWarning] = useState<boolean>(false);

  // Restore Point / Rollback State
  const [hasRestorePoint, setHasRestorePoint] = useState<boolean>(false);
  const [isRollingBack, setIsRollingBack] = useState<boolean>(false);

  // Auto Backups State — S11 (sixth pass): the schedule prefs (daily /
  // weekly / monthly / retention) are owned by AppContext and synced in
  // the settings record, so both paired devices run the same schedule.
  // The backup BLOBS stay per-device by design (see the note below) —
  // only these four values travel.
  const autoDaily = autoBackupPrefs.daily;
  const autoWeekly = autoBackupPrefs.weekly;
  const autoMonthly = autoBackupPrefs.monthly;
  const retentionCount = autoBackupPrefs.retention;

  // P2-21 (review 2026-12-02): auto backups live on this device only —
  // the hook flags when no off-device export happened in 30 days.
  const [exportReminderDue, setExportReminderDue] = useState<boolean>(() => {
    try {
      return localStorage.getItem(AUTO_BACKUP_EXPORT_REMINDER_DUE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  // History Log
  const [historyLogs, setHistoryLogs] = useState<RestoreHistoryEntry[]>([]);

  // R12-10: record a restore/undo in the history log without ever
  // failing (or rolling back) the operation that already succeeded.
  // If even the shrunk log cannot be stored, say so honestly as an
  // addendum to the success message — never as a failure.
  const logRestoreHistory = (
    logs: RestoreHistoryEntry[],
    setMsg: React.Dispatch<React.SetStateAction<string | null>>
  ) => {
    setHistoryLogs(logs);
    if (!persistRestoreHistoryBestEffort(logs)) {
      const note = _t(
        '⚠️ تمت العملية بنجاح، لكن تعذّر حفظ سجلّها في السجل (مساحة التخزين ممتلئة).',
        '⚠️ The operation succeeded, but its history entry could not be saved (storage is full).',
        '⚠️ Der Vorgang war erfolgreich, aber der Verlaufseintrag konnte nicht gespeichert werden (Speicher voll).'
      );
      setMsg((prev) => (prev ? `${prev}\n${note}` : note));
    }
  };

  // H1/H5: on-device snapshots restorable from this tab (automatic daily
  // snapshots + emergency backups). Loaded when the auto tab opens.
  const [autoSnapshots, setAutoSnapshots] = useState<AutoBackupSnapshotMeta[]>([]);
  const [isLoadingAutoSnapshots, setIsLoadingAutoSnapshots] = useState(false);
  const [restoringAutoSnapshot, setRestoringAutoSnapshot] = useState<string | null>(null);
  const [emergencyBackups, setEmergencyBackups] = useState<EmergencyBackupInfo[]>([]);
  const [restoringEmergency, setRestoringEmergency] = useState<string | null>(null);
  const [autoTabMsg, setAutoTabMsgState] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const setAutoTabMsg = (msg: { kind: 'ok' | 'err'; text: string } | null) => {
    setAutoTabMsgState(msg);
    if (!msg) { clearAutoAnnounce(); clearAutoErrorAnnounce(); }
    else if (msg.kind === 'err') { clearAutoAnnounce(); announceAutoError(msg.text, 0); }
    else { clearAutoErrorAnnounce(); announceAuto(msg.text, 0); }
  };
  const [deletingAutoSnapshot, setDeletingAutoSnapshot] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Check for existing restore point & load history on mount
  useEffect(() => {
    // Team24: bare getItem — a blocked localStorage (SecurityError)
    // crashed this mount effect before the IndexedDB check ran.
    let rp: string | null = null;
    try { rp = localStorage.getItem('dl_restore_point_snapshot'); } catch { rp = null; }
    if (rp) {
      setHasRestorePoint(true);
    } else {
      storage.getItem('dl_restore_point_snapshot').then(val => {
        if (val) setHasRestorePoint(true);
      }).catch(() => {});
    }

    try {
      const histStr = localStorage.getItem('dl_restore_history');
      if (histStr) {
        // A corrupt-but-parseable value (object/number/string) used to
        // land in state and crash the history render (.map) and every
        // later log write (...historyLogs spread). Keep only real
        // entry objects; anything else reads as an empty history.
        const parsedHist = JSON.parse(histStr);
        // Team25: entry FIELDS were still trusted — an object
        // status/backupName/mode crashed the history render.
        // Normalize every entry to the typed shape on load.
        setHistoryLogs(
          Array.isArray(parsedHist)
            ? parsedHist
                .filter((log: any) => log && typeof log === 'object' && !Array.isArray(log))
                .map((log: any, i: number): RestoreHistoryEntry => ({
                  id: typeof log.id === 'string' && log.id ? log.id : `hist_${i}`,
                  timestamp: typeof log.timestamp === 'string' ? log.timestamp : '',
                  backupName: typeof log.backupName === 'string' ? log.backupName : 'Backup',
                  mode: ['smart', 'merge', 'replace'].includes(log.mode) ? log.mode : 'smart',
                  categories: Array.isArray(log.categories)
                    ? log.categories.filter((c: any) => typeof c === 'string')
                    : [],
                  status: ['success', 'rolled_back', 'failed'].includes(log.status) ? log.status : 'failed',
                  totalRecordsAdded: typeof log.totalRecordsAdded === 'number' && Number.isFinite(log.totalRecordsAdded)
                    ? Math.max(0, Math.floor(log.totalRecordsAdded)) : 0,
                  totalRecordsUpdated: typeof log.totalRecordsUpdated === 'number' && Number.isFinite(log.totalRecordsUpdated)
                    ? Math.max(0, Math.floor(log.totalRecordsUpdated)) : 0,
                  ...(typeof log.notes === 'string' ? { notes: log.notes } : {})
                }))
            : []
        );
      }
    } catch (e) {
      console.error('Failed to parse restore history', e);
    }
  }, []);

  // Save Auto Backup Settings — S11: the single writer is the AppContext
  // setter, which persists locally AND re-stamps the synced settings
  // record so the paired device adopts the same schedule.
  const saveAutoBackupConfig = (daily: boolean, weekly: boolean, monthly: boolean, retention: number) => {
    setAutoBackupPrefs({ daily, weekly, monthly, retention });
  };

  // H1/H5: load the restorable on-device snapshots when the auto tab opens.
  useEffect(() => {
    if (activeTab !== 'auto_settings') return;
    let cancelled = false;
    setIsLoadingAutoSnapshots(true);
    setAutoTabMsg(null);
    Promise.all([listAutoBackupSnapshots(), listEmergencyBackups()])
      .then(([snaps, emerg]) => {
        if (cancelled) return;
        setAutoSnapshots(snaps);
        setEmergencyBackups(emerg);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to list on-device backups:', err);
        setAutoTabMsg({
          kind: 'err',
          text: _t(
            'تعذّر تحميل النسخ المحفوظة على الجهاز.',
            'Failed to load on-device backups.',
            'Sicherungen konnten nicht geladen werden.'
          )
        });
      })
      .finally(() => {
        if (!cancelled) setIsLoadingAutoSnapshots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  // F7 (fourth-pass review 2026-12-07): ONE builder for every restore
  // point the Center takes (simple, advanced, auto-snapshot). The old code
  // built the point inline in three places with exactly the 23 builder
  // sections — homework, finance notifications, Zoom/Grain records,
  // dismissed lessons, pruned-lesson ids, backgrounds, theme/accent, nav
  // orders and the active session were never snapshotted, so Undo could
  // not revert them after a restore applied them.
  const buildFullRestorePointSnapshot = async (): Promise<RestorePointSnapshot> => {
    const fullLessonsSnapshot = (await storage.getItem<Lesson[]>('dl_lessons')) || lessons;
    const fullPaymentsSnapshot = (await storage.getItem<PaymentRecord[]>('dl_payments')) || payments;
    // sidebarNavOrder is not exposed as a context value — read the same
    // localStorage key the AppProvider state is initialised from.
    let sidebarOrder: string[] = [];
    try {
      const rawSidebar = localStorage.getItem('dl_sidebar_nav_order');
      if (rawSidebar) {
        const parsedSidebar = JSON.parse(rawSidebar);
        if (Array.isArray(parsedSidebar)) sidebarOrder = parsedSidebar.filter((id: any) => typeof id === 'string');
      }
    } catch {}
    const activeSessionUpdatedAt = (await storage.getItem<number>('dl_active_lesson_session_updated_at')) || 0;
    return buildRestorePointSnapshot({
      students,
      groups,
      lessons: fullLessonsSnapshot,
      payments: fullPaymentsSnapshot,
      notifications,
      certificates,
      profile,
      notificationSettings,
      inspirationSettings,
      inspirationMessages,
      todos,
      hodStudents,
      hodComplaints,
      hodActionPlans,
      hodVisits,
      schoolNotes,
      lernstudioSets,
      financeAccounts,
      financeCategories,
      financeTransactions,
      financeRecurring,
      financeInstallments,
      recentlyDeleted,
      homeworkAssignments: getLocalAssignments(),
      homeworkSubmissions: getLocalSubmissions(),
      financeNotifications,
      zoomMeetingRecords,
      zoomMeetingHistory,
      grainRecordingMatches,
      groupWeeklySessions,
      grainGroupLearningRecords: loadGrainGroupLearningRecords(),
      dismissedDashboardLessons: dismissedDashboardLessonIds,
      prunedLessonIds: Array.from(getPrunedLessonIds()),
      customAiBackgrounds,
      theme,
      accentColor,
      reportLanguage,
      mobileBottomNavOrder: bottomNavOrder,
      sidebarNavOrder: sidebarOrder,
      activeLessonSessionState: {
        session: activeLessonSession || null,
        updatedAt: activeSessionUpdatedAt
      },
      // R20-sync10: so Undo/rollback can revert picker names and
      // dispatched-sent markers a restore applied.
      pickerNames: readMergedPickerNames().names,
      dispatchedSentState: collectDispatchedSentState(),
      // Team25: worship + Boody state, exact (null = absent).
      localState: captureBackupLocalStateExact()
    });
  };

  // R20-sync10: exact (not merge) restore of picker names + dispatched
  // markers from a snapshot — keys the restore added are removed, values
  // it changed go back. Used by advanced-restore rollback and Undo.
  const restorePickerAndDispatchedExact = (snap: RestorePointSnapshot) => {
    // null in a fresh snapshot means "no picker names existed before
    // the restore" -> exact restore writes [] so names the restore
    // added are removed. undefined = legacy snapshot without the
    // field -> leave current names untouched.
    if (snap.pickerNames !== undefined) {
      writeSyncedPickerNames(snap.pickerNames ?? [], true);
    }
    if (snap.dispatchedSentState) {
      // R21-sync: localStorage is near-full — a swallowed quota failure
      // here left dispatched-sent markers unrestored while rollback /
      // Undo reported success, so already-sent messages re-sent.
      // Fail loudly; the tracker records it as a failed step.
      const failures: string[] = [];
      const current = collectDispatchedSentState();
      for (const k of Object.keys(current)) {
        if (!(k in snap.dispatchedSentState)) {
          // Team7: silent-drop store — verify removal/write landed,
          // else Undo claims success and sent messages re-send.
          try {
            localStorage.removeItem(k);
            if (localStorage.getItem(k) !== null) failures.push(k);
          } catch { failures.push(k); }
        }
      }
      for (const [k, v] of Object.entries(snap.dispatchedSentState)) {
        if (!isDispatchedSentKey(k)) continue;
        try {
          localStorage.setItem(k, v);
          if (localStorage.getItem(k) !== v) failures.push(k);
        } catch { failures.push(k); }
      }
      if (failures.length > 0) {
        throw new Error(`تعذّرت استعادة علامات الإرسال (${failures.length}) — مساحة التخزين ممتلئة. / Could not restore ${failures.length} dispatched-sent marker(s) — storage is full.`);
      }
    }
  };

  // F7: IndexedDB restore point (P1-4: no localStorage mirror), with
  // the same N8 meaning: false = the restore must not run.
  const saveRestorePointSnapshot = async (snapshot: RestorePointSnapshot): Promise<boolean> => {
    // P1-4 (2026-12-15): IndexedDB only. The old direct localStorage
    // mirror wrote the full dataset into the ~5 MB quota (bypassing the
    // heavy-key guard), refilling it and crashing Firestore/OTA writes.
    let snapshotSaved = false;
    try {
      await storage.setItem('dl_restore_point_snapshot', snapshot);
      snapshotSaved = true;
      // Drop any legacy full-dataset localStorage copy so its quota
      // is actually freed on devices that already have one.
      try { localStorage.removeItem('dl_restore_point_snapshot'); } catch {}
    } catch (storageErr) {
      console.warn('Storage snapshot notice:', storageErr);
    }
    setHasRestorePoint(snapshotSaved);
    return snapshotSaved;
  };

  // N9: auto-snapshot restores used to take no restore point — a
  // mid-import failure left half-merged live data with no undo. Takes
  // the same restore point the file-restore paths take (same builder,
  // IndexedDB + localStorage mirrors). Returns false when the safety net
  // itself could not be saved, in which case the caller must not restore.
  const saveRestorePointBeforeAutoRestore = async (): Promise<boolean> => {
    const currentSnapshot = await buildFullRestorePointSnapshot();
    return saveRestorePointSnapshot(currentSnapshot);
  };

  // H1: restore one automatic daily snapshot.
  // N7: importBackupFile merges (newer local records win), so restoring
  // yesterday's snapshot after today's bad edit could never revert the
  // edit — the H6 defect, on the auto path. Auto snapshots restore with
  // the simple restore's replace semantics for lessons/payments.
  const handleRestoreAutoSnapshot = async (date: string) => {
    if (autoSnapshotBusyRef.current) return;
    autoSnapshotBusyRef.current = true;
    try {
      await runSyncMergeExclusive(() => handleRestoreAutoSnapshotLocked(date));
    } finally {
      autoSnapshotBusyRef.current = false;
    }
  };
  const handleRestoreAutoSnapshotLocked = async (date: string) => {
    setRestoringAutoSnapshot(date);
    setAutoTabMsg(null);
    try {
      const data = await readAutoBackupSnapshotData(date);
      if (!data) {
        setAutoTabMsg({
          kind: 'err',
          text: _t(
            `تعذّر العثور على نسخة ${date} على الجهاز.`,
            `Could not find the ${date} snapshot on this device.`,
            `Sicherung vom ${date} nicht gefunden.`
          )
        });
        return;
      }
      // N9: no restore point, no restore — without it a mid-import
      // failure would leave half-merged live data with no undo.
      const restorePointSaved = await saveRestorePointBeforeAutoRestore();
      if (!restorePointSaved) {
        setAutoTabMsg({
          kind: 'err',
          text: _t(
            'تعذّر حفظ نقطة الاستعادة — أُلغيت الاستعادة لحماية بياناتك الحالية. حرّر مساحة ثم أعد المحاولة.',
            'Could not save a restore point — the restore was cancelled to protect your current data. Free up space and try again.',
            'Wiederherstellungspunkt konnte nicht gespeichert werden — die Wiederherstellung wurde abgebrochen, um Ihre Daten zu schützen.'
          )
        });
        return;
      }
      const ok = await importBackupFile(data, { replaceLessonsAndPayments: true, alreadyLocked: true });
      if (ok) {
        setAutoTabMsg({
          kind: 'ok',
          text: _t(
            `تمت استعادة النسخة التلقائية بتاريخ ${date} بنجاح.`,
            `Restored the ${date} automatic backup.`,
            `Automatische Sicherung vom ${date} wiederhergestellt.`
          )
        });
      } else {
        // N9: importBackupFile writes section by section, so a failure
        // can leave earlier sections already applied — say so honestly
        // instead of the old generic "invalid data" message, and point
        // at the Undo that the restore point above makes possible.
        setAutoTabMsg({
          kind: 'err',
          text: _t(
            'تعذّرت استعادة النسخة — قد تكون بعض البيانات قد طُبّقت جزئياً. استخدم زر «تراجع» للعودة إلى بياناتك السابقة.',
            'Could not restore the snapshot — some data may have been partially applied. Use Undo to go back to your previous data.',
            'Sicherung konnte nicht wiederhergestellt werden — einige Daten wurden möglicherweise teilweise übernommen. Nutzen Sie „Rückgängig“, um zu Ihren vorherigen Daten zurückzukehren.'
          )
        });
      }
    } catch (err: any) {
      setAutoTabMsg({ kind: 'err', text: err?.message || 'Restore failed' });
    } finally {
      setRestoringAutoSnapshot(null);
    }
  };

  const handleDeleteAutoSnapshot = async (date: string) => {
    if (autoSnapshotBusyRef.current) return;
    autoSnapshotBusyRef.current = true;
    setDeletingAutoSnapshot(date);
    setAutoTabMsg(null);
    try {
      await deleteAutoBackupSnapshot(date);
      setAutoSnapshots((prev) => prev.filter((s) => s.date !== date));
      // The deleted row unmounts with focus inside it — land focus
      // on the snapshots heading instead of <body>.
      if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame(() => autoSnapshotsHeadingRef.current?.focus({ preventScroll: true }));
      }
    } catch (err: any) {
      console.error('Failed to delete auto snapshot:', err);
      // F19 (fourth-pass review 2026-12-07): the delete is REFUSED when
      // the index is corrupt (or the write fails) — say so instead of
      // failing silently, and keep the snapshot listed so the teacher
      // can retry.
      setAutoTabMsg({
        kind: 'err',
        text: _t(
          `تعذّر حذف النسخة الاحتياطية التلقائية — لم يتم حذف شيء. حاول مرة أخرى.${err?.message ? ` (${err.message})` : ''}`,
          `Failed to delete the automatic snapshot — nothing was deleted. Please try again.${err?.message ? ` (${err.message})` : ''}`,
          `Automatisches Backup konnte nicht gelöscht werden — es wurde nichts gelöscht. Bitte erneut versuchen.${err?.message ? ` (${err.message})` : ''}`
        )
      });
    } finally {
      autoSnapshotBusyRef.current = false;
      setDeletingAutoSnapshot(null);
    }
  };

  // H5: restore an emergency backup — writes the snapshotted collections
  // back, then reloads so the app rehydrates from them.
  const handleRestoreEmergencyBackup = async (timestamp: string) => {
    if (emergencyBusyRef.current) return;
    emergencyBusyRef.current = true;
    try {
      await runSyncMergeExclusive(() => handleRestoreEmergencyBackupLocked(timestamp));
    } finally {
      emergencyBusyRef.current = false;
    }
  };
  const handleRestoreEmergencyBackupLocked = async (timestamp: string) => {
    setRestoringEmergency(timestamp);
    setAutoTabMsg(null);
    try {
      // R13-17: emergency restore overwrote live collections with no
      // restore point — a partial/wrong restore had no undo. Same rule
      // as every other restore path: no restore point, no restore.
      const restorePointSaved = await saveRestorePointBeforeAutoRestore();
      if (!restorePointSaved) {
        setAutoTabMsg({
          kind: 'err',
          text: _t(
            'تعذّر حفظ نقطة الاستعادة — أُلغيت الاستعادة لحماية بياناتك الحالية. حرّر مساحة ثم أعد المحاولة.',
            'Could not save a restore point — the restore was cancelled to protect your current data. Free up space and try again.',
            'Wiederherstellungspunkt konnte nicht gespeichert werden — die Wiederherstellung wurde abgebrochen, um Ihre Daten zu schützen.'
          )
        });
        return;
      }
      const res = await restoreEmergencyBackup(timestamp);
      // Team40: restored===complete now; a partial restore (some keys
      // back, some missing) falls through to the partial message below.
      if (!res.restored && res.restoredKeys.length === 0 && res.clearedKeys.length === 0) {
        setAutoTabMsg({
          kind: 'err',
          text: _t(
            'تعذّرت استعادة نسخة الطوارئ — لا توجد بيانات محفوظة لها.',
            'Could not restore the emergency backup — no data saved for it.',
            'Notfallsicherung enthält keine Daten.'
          )
        });
        return;
      }
      if (res.missingKeys.length > 0) {
        setAutoTabMsg({
          kind: 'err',
          text: _t(
            `تمت استعادة نسخة الطوارئ جزئياً — الأقسام المفقودة: ${res.missingKeys.join('، ')}`,
            `Emergency backup partially restored — missing sections: ${res.missingKeys.join(', ')}`,
            `Notfallsicherung teilweise wiederhergestellt — fehlt: ${res.missingKeys.join(', ')}`
          )
        });
        // N10: some collections DID come back — reload so the app shows
        // the restored state instead of the pre-restore state. The
        // message above is shown briefly first so the user sees which
        // sections are missing.
        setTimeout(() => window.location.reload(), 2500);
        return;
      }
      window.location.reload();
    } catch (err: any) {
      setAutoTabMsg({ kind: 'err', text: err?.message || 'Restore failed' });
    } finally {
      setRestoringEmergency(null);
    }
  };

  // Helper for Category Icons
  const renderCategoryIcon = (iconName: string) => {
    switch (iconName) {
      case 'User': return <User className="w-4 h-4 text-primary" />;
      case 'Users': return <Users className="w-4 h-4 text-primary" />;
      case 'BookOpen': return <BookOpen className="w-4 h-4 text-primary" />;
      case 'Award': return <Award className="w-4 h-4 text-primary" />;
      case 'DollarSign': return <DollarSign className="w-4 h-4 text-primary" />;
      case 'Calendar': return <Calendar className="w-4 h-4 text-primary" />;
      case 'Clock': return <Clock className="w-4 h-4 text-primary" />;
      case 'Settings': return <Settings className="w-4 h-4 text-primary" />;
      case 'Building': return <Building className="w-4 h-4 text-primary" />;
      case 'School': return <School className="w-4 h-4 text-primary" />;
      case 'MessageSquare': return <MessageSquare className="w-4 h-4 text-primary" />;
      case 'Video': return <Video className="w-4 h-4 text-primary" />;
      case 'FileText': return <FileText className="w-4 h-4 text-primary" />;
      case 'Layout': return <Layout className="w-4 h-4 text-primary" />;
      case 'Bell': return <Bell className="w-4 h-4 text-primary" />;
      case 'GraduationCap': return <GraduationCap className="w-4 h-4 text-primary" />;
      case 'Trophy': return <Trophy className="w-4 h-4 text-primary" />;
      default: return <CheckSquare className="w-4 h-4 text-primary" />;
    }
  };

  // Selection Toggles
  const handleSelectAll = () => {
    setSelectedCategories(ALL_BACKUP_CATEGORIES.map(c => c.id));
  };

  const handleDeselectAll = () => {
    setSelectedCategories([]);
  };

  const toggleCategory = (id: BackupCategory) => {
    if (selectedCategories.includes(id)) {
      setSelectedCategories(selectedCategories.filter(c => c !== id));
    } else {
      setSelectedCategories([...selectedCategories, id]);
    }
  };

  const stats = calculateBackupStats(selectedCategories, {
    students, groups, lessons, payments, notifications, profile,
    notificationSettings, inspirationSettings, inspirationMessages, todos,
    certificates, hodStudents, hodComplaints, hodActionPlans, hodVisits,
    schoolNotes,
    financeAccounts, financeCategories, financeTransactions, financeRecurring, financeInstallments
  });

  const isFullBackup = selectedCategories.length === ALL_BACKUP_CATEGORIES.length;

  // S8-39: ONE full-export source — performBackup's payload (full
  // lessons/payments, tombstones, pruned ids, session, dispatched
  // state, …) plus the three profile-derived sections it nests inside
  // `profile`. The hand-built payloads omitted whole sections while
  // still labelling the file Full.
  const buildFullExportPayload = async (): Promise<any> => {
    const parsed = JSON.parse(await performBackup());
    return {
      ...parsed,
      workingHours: profile.workingHours,
      parentMessageTemplates: profile.parentMessageTemplates,
      meetingLinks: { defaultZoomLink: profile.defaultZoomLink, defaultMeetLink: profile.defaultMeetLink }
    };
  };

  // Execute Backup Export
  const handleCreateAndDownloadBackup = async () => {
    if (categoryExportBusyRef.current) return;
    if (selectedCategories.length === 0) {
      setExportStatusMsg(t('auto_please_select_at_least_one_cat'));
      return;
    }
    categoryExportBusyRef.current = true;
    setIsExporting(true);
    setExportProgress(10);
    setExportStatusMsg(t('auto_gathering_and_preparing_backup'));

    setTimeout(async () => {
      try {
        setExportProgress(40);
        
        // Assemble payload (S8-39: all categories = performBackup source)
        const payloadData: any = isFullBackup ? await buildFullExportPayload() : {};
        if (!isFullBackup) {
        if (selectedCategories.includes('students')) payloadData.students = students;
        if (selectedCategories.includes('groups')) payloadData.groups = groups;
        if (selectedCategories.includes('schedule')) payloadData.lessons = lessons;
        if (selectedCategories.includes('financial')) {
          payloadData.payments = payments;
          payloadData.financeAccounts = financeAccounts;
          payloadData.financeCategories = financeCategories;
          payloadData.financeTransactions = financeTransactions;
          payloadData.financeRecurring = financeRecurring;
          payloadData.financeInstallments = financeInstallments;
        }
        if (selectedCategories.includes('notifications')) {
          payloadData.notifications = notifications;
          payloadData.notificationSettings = notificationSettings;
        }
        if (selectedCategories.includes('certificates')) payloadData.certificates = certificates;
        if (selectedCategories.includes('school_notes')) payloadData.schoolNotes = schoolNotes;
        if (selectedCategories.includes('lernstudio')) payloadData.lernstudioSets = lernstudioSets;
        if (selectedCategories.includes('settings')) {
          payloadData.profile = profile;
          payloadData.schoolSettings = profile.schoolSettings;
          payloadData.notificationSettings = notificationSettings;
          payloadData.inspirationSettings = inspirationSettings;
          payloadData.inspirationMessages = inspirationMessages;
          payloadData.todos = todos;
          payloadData.lernstudioSets = lernstudioSets;
        }
        if (selectedCategories.includes('availability')) payloadData.workingHours = profile.workingHours;
        if (selectedCategories.includes('templates')) payloadData.parentMessageTemplates = profile.parentMessageTemplates;
        if (selectedCategories.includes('meeting_links')) payloadData.meetingLinks = { defaultZoomLink: profile.defaultZoomLink, defaultMeetLink: profile.defaultMeetLink };
        if (selectedCategories.includes('school_hod')) {
          payloadData.schoolSettings = profile.schoolSettings;
          payloadData.hodStudents = hodStudents;
          payloadData.hodComplaints = hodComplaints;
          payloadData.hodActionPlans = hodActionPlans;
          payloadData.hodVisits = hodVisits;
        }
        if (selectedCategories.includes('homework')) {
          // F1 (fourth-pass review 2026-12-07): the Homework category
          // used to add NOTHING to the file — it was selectable and
          // counted, but the export never carried the assignments or the
          // submissions. Same sources performBackup uses.
          payloadData.homeworkAssignments = getLocalAssignments();
          payloadData.homeworkSubmissions = getLocalSubmissions();
        }

        }
        if (!isFullBackup) {
          // S8-39: sections the partial assembly omitted.
          if (selectedCategories.includes('schedule')) {
            payloadData.lessons = (await storage.getItem<Lesson[]>('dl_lessons')) || lessons;
            payloadData.prunedLessonIds = Array.from(getPrunedLessonIds());
            payloadData.activeLessonSessionState = {
              session: activeLessonSession || null,
              updatedAt: (await storage.getItem<number>('dl_active_lesson_session_updated_at')) || 0
            };
            payloadData.recentlyDeleted = recentlyDeleted;
          }
          if (selectedCategories.includes('financial')) {
            payloadData.payments = (await storage.getItem<PaymentRecord[]>('dl_payments')) || payments;
            payloadData.financeNotifications = financeNotifications;
          }
          if (selectedCategories.includes('settings')) {
            let sidebarOrder: string[] = [];
            try {
              const rawSidebar = localStorage.getItem('dl_sidebar_nav_order');
              if (rawSidebar) sidebarOrder = JSON.parse(rawSidebar);
            } catch {}
            payloadData.theme = theme;
            payloadData.accentColor = accentColor;
            payloadData.reportLanguage = reportLanguage;
            payloadData.mobileBottomNavOrder = bottomNavOrder;
            payloadData.sidebarNavOrder = sidebarOrder;
            payloadData.customAiBackgrounds = customAiBackgrounds;
            payloadData.pickerNames = readMergedPickerNames().names || [];
            payloadData.dispatchedSentState = collectDispatchedSentState();
            // Team25: partial settings export omitted worship/Boody
            // state while claiming the settings category.
            payloadData.localState = collectBackupLocalState();
          }
          if (selectedCategories.includes('meeting_links')) {
            payloadData.zoomMeetingRecords = zoomMeetingRecords;
            payloadData.zoomMeetingHistory = zoomMeetingHistory;
            payloadData.grainRecordingMatches = grainRecordingMatches;
            payloadData.groupWeeklySessions = groupWeeklySessions;
            payloadData.grainGroupLearningRecords = await loadGrainGroupLearningRecords();
          }
          if (selectedCategories.includes('dashboard')) {
            payloadData.dismissedDashboardLessons = dismissedDashboardLessonIds;
          }
        }

        setExportProgress(70);

        let encryptedDataStr: string | undefined = undefined;
        let isEncrypted = false;

        // Team25: password-protect ON with a blank password used to
        // export a PLAIN file behind a success message.
        if (enablePassword && password.trim().length === 0) {
          setExportStatusMsg(_t(
            '❌ أدخل كلمة مرور للتشفير أو أوقف حماية كلمة المرور — لم يتم إنشاء النسخة.',
            '❌ Enter an encryption password or turn password protection off — no backup was created.',
            '❌ Bitte Verschlüsselungspasswort eingeben oder Passwortschutz deaktivieren — kein Backup erstellt.'
          ));
          return;
        }
        if (enablePassword && password.trim().length > 0) {
          isEncrypted = true;
          setExportStatusMsg(t('auto_encrypting_payload_with_passwo'));
          encryptedDataStr = await encryptBackupData(payloadData, password);
        }

        // F1: 'Full' only when every selected category actually
        // contributed its payload keys — a selected-but-unwritten
        // category must never be labelled Full.
        const isTrulyFullBackup = isFullBackup && isBackupPayloadCompleteForCategories(payloadData, selectedCategories);
        const backupPayload = {
          app: 'TeacherAssistant' as const,
          version: '2.5.0',
          timestamp: new Date().toISOString(),
          backupType: isTrulyFullBackup ? ('Full' as const) : ('Partial' as const),
          encrypted: isEncrypted,
          categories: selectedCategories,
          counts: {
            students: payloadData.students?.length || 0,
            groups: payloadData.groups?.length || 0,
            lessons: payloadData.lessons?.length || 0,
            // Team25: counts describe the file — attendance/exams/
            // todos/school_hod used live-state stats even when the
            // category (and its sections) were not in the file.
            attendance: Array.isArray(payloadData.lessons)
              ? payloadData.lessons.filter((l: any) => l?.report?.attendanceStatus || l?.report?.studentAttendance).length
              : 0,
            homework: payloadData.homeworkAssignments?.length || 0,
            homeworkSubmissions: payloadData.homeworkSubmissions?.length || 0,
            exams: Array.isArray(payloadData.lessons)
              ? payloadData.lessons.filter((l: any) => l?.report?.quizScore !== undefined || l?.report?.examScore !== undefined || l?.report?.dictationScore || l?.report?.arabicExamScore).length
              : 0,
            payments: payloadData.payments?.length || 0,
            notifications: payloadData.notifications?.length || 0,
            certificates: payloadData.certificates?.length || 0,
            school_notes: payloadData.schoolNotes?.length || 0,
            todos: payloadData.todos?.length || 0,
            school_hod: (payloadData.hodStudents?.length || 0) + (payloadData.hodComplaints?.length || 0) +
              (payloadData.hodActionPlans?.length || 0) + (payloadData.hodVisits?.length || 0)
          },
          metadata: {
            teacherName: profile.displayName || 'Teacher',
            totalRecords: stats.totalRecords,
            estimatedSizeKb: stats.estimatedSizeKb
          },
          encryptedData: encryptedDataStr,
          data: isEncrypted ? undefined : payloadData
        };

        // X-P2-7: compact serialization + size check BEFORE writing anything —
        // a payload over 25MB would be refused on import, so refuse it here
        // instead of exporting a file that can never be restored.
        const { jsonString, sizeBytes, exportable } = checkBackupPayloadSize(backupPayload);
        if (!exportable) {
          const sizeMb = (sizeBytes / (1024 * 1024)).toFixed(1);
          setExportStatusMsg(
            _t(
              `❌ حجم النسخة الاحتياطية (${sizeMb} ميجابايت) يتجاوز الحد الأقصى المسموح به (25 ميجابايت) ولن تُقبل عند الاستيراد. قلّل الفئات المحددة ثم أعد المحاولة.`,
              `❌ Backup size (${sizeMb} MB) exceeds the maximum allowed (25 MB) and would be refused on import. Select fewer categories and try again.`,
              `❌ Die Backup-Größe (${sizeMb} MB) überschreitet das Limit (25 MB) und würde beim Import abgelehnt. Bitte weniger Kategorien wählen.`
            )
          );
          return;
        }
        const fileName = generateBackupFilename(isTrulyFullBackup);

        setExportProgress(90);

        await saveBackupFileHonestly(fileName, jsonString, 'Export Backup JSON');

        // Update last backup time — R13-50: the file already saved; a
        // failure here must not re-report the export as failed.
        try { await performBackup(); } catch (e) { console.warn('performBackup after export failed:', e); }

        setExportProgress(100);
        setExportStatusMsg(t('auto_backup_file_created_and_down'));
        // P2-21: an off-device export just happened — record it and clear
        // the reminder flag.
        try {
          localStorage.setItem(AUTO_BACKUP_LAST_EXTERNAL_EXPORT_KEY, new Date().toISOString());
          localStorage.removeItem(AUTO_BACKUP_EXPORT_REMINDER_DUE_KEY);
        } catch {}
        setExportReminderDue(false);
      } catch (e: any) {
        console.error('Backup creation error', e);
        setExportStatusMsg(`❌ Error: ${e.message || 'Failed to create backup'}`);
      } finally {
        categoryExportBusyRef.current = false;
        setIsExporting(false);
      }
    }, 300);
  };

  // Simple 1-Click Backup All
  const handleSimpleBackup = async () => {
    if (simpleExportBusyRef.current) return;
    simpleExportBusyRef.current = true;
    setIsSimpleExporting(true);
    setSimpleSuccessMsg(null);
    setSimpleErrorMsg(null);
    
    setTimeout(async () => {
      try {
        const payloadData: any = await buildFullExportPayload();
        // Team25: same F1 completeness rule as the category export —
        // the simple path labelled every file Full unconditionally,
        // and its counts read windowed React state (lessons/payments)
        // instead of the full payload actually written.
        const simpleCategories = ALL_BACKUP_CATEGORIES.map(c => c.id);
        const simpleIsFull = isBackupPayloadCompleteForCategories(payloadData, simpleCategories);

        const backupPayload = {
          app: 'TeacherAssistant' as const,
          version: '2.5.0',
          timestamp: new Date().toISOString(),
          backupType: simpleIsFull ? ('Full' as const) : ('Partial' as const),
          encrypted: false,
          categories: simpleCategories,
          counts: {
            students: payloadData.students?.length || 0,
            groups: payloadData.groups?.length || 0,
            lessons: payloadData.lessons?.length || 0,
            payments: payloadData.payments?.length || 0,
            notifications: payloadData.notifications?.length || 0,
            certificates: payloadData.certificates?.length || 0,
            school_notes: payloadData.schoolNotes?.length || 0,
            todos: payloadData.todos?.length || 0,
            hodStudents: payloadData.hodStudents?.length || 0,
            hodComplaints: payloadData.hodComplaints?.length || 0,
            hodActionPlans: payloadData.hodActionPlans?.length || 0,
            hodVisits: payloadData.hodVisits?.length || 0,
            financeAccounts: payloadData.financeAccounts?.length || 0,
            financeCategories: payloadData.financeCategories?.length || 0,
            financeTransactions: payloadData.financeTransactions?.length || 0,
            financeRecurring: payloadData.financeRecurring?.length || 0,
            financeInstallments: payloadData.financeInstallments?.length || 0,
            homeworkAssignments: payloadData.homeworkAssignments?.length || 0,
            homeworkSubmissions: payloadData.homeworkSubmissions?.length || 0
          },
          metadata: {
            teacherName: profile.displayName || 'Teacher',
            totalRecords: (payloadData.students?.length || 0) + (payloadData.groups?.length || 0) + (payloadData.lessons?.length || 0) + (payloadData.payments?.length || 0) + (payloadData.certificates?.length || 0) + (payloadData.schoolNotes?.length || 0) + (payloadData.hodStudents?.length || 0) + (payloadData.hodComplaints?.length || 0) + (payloadData.hodActionPlans?.length || 0) + (payloadData.hodVisits?.length || 0) + (payloadData.financeAccounts?.length || 0) + (payloadData.financeCategories?.length || 0) + (payloadData.financeTransactions?.length || 0) + (payloadData.financeRecurring?.length || 0) + (payloadData.financeInstallments?.length || 0) + (payloadData.homeworkAssignments?.length || 0) + (payloadData.homeworkSubmissions?.length || 0),
            estimatedSizeKb: Math.round(JSON.stringify(payloadData).length / 1024)
          },
          data: payloadData
        };

        // X-P2-7: compact serialization + size check BEFORE writing anything —
        // a payload over 25MB would be refused on import, so refuse it here
        // instead of exporting a file that can never be restored.
        const { jsonString, sizeBytes, exportable } = checkBackupPayloadSize(backupPayload);
        if (!exportable) {
          const sizeMb = (sizeBytes / (1024 * 1024)).toFixed(1);
          setSimpleErrorMsg(
            _t(
              `حجم النسخة الاحتياطية (${sizeMb} ميجابايت) يتجاوز الحد الأقصى المسموح به (25 ميجابايت) ولن تُقبل عند الاستيراد.`,
              `Backup size (${sizeMb} MB) exceeds the maximum allowed (25 MB) and would be refused on import.`,
              `Die Backup-Größe (${sizeMb} MB) überschreitet das Limit (25 MB) und würde beim Import abgelehnt.`
            )
          );
          return;
        }
        // F9 (fourth-pass review 2026-12-07): date-only names collide
        // when two quick backups are saved the same day — the second
        // overwrites the first on disk.
        // R13-50: seconds+millis — same-second exports overwrote.
        const fileName = `Glueck_Quick_Backup_${formatLocalDate()}_${formatLocalTimeCompact()}-${String(new Date().getMilliseconds()).padStart(3, '0')}.json`;

        await saveBackupFileHonestly(fileName, jsonString, 'Save Backup File');

        try { await performBackup(); } catch (e) { console.warn('performBackup after export failed:', e); } // update last backup time
        setSimpleSuccessMsg(
          _t(
            'تم حفظ النسخة الاحتياطية بنجاح في مجلد المستندات / التنزيلات على جهازك!',
            'Backup file saved successfully to your Documents / Downloads!',
            'Backup-Datei erfolgreich in Dokumente/Downloads gespeichert!'
          )
        );
      } catch (e: any) {
        console.error('Simple backup failed:', e);
        setSimpleErrorMsg(t('auto_backup_failed') + (e.message || 'Error'));
      } finally {
        simpleExportBusyRef.current = false;
        setIsSimpleExporting(false);
      }
    }, 400);
  };

  // Simple 1-Click Restore All
  const handleSimpleRestoreUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || simpleRestoreBusyRef.current) return;

    if (!isBackupFileSizeValid(file.size)) {
      setSimpleErrorMsg(
        _t(
          'حجم ملف النسخة الاحتياطية يتجاوز الحد الأقصى المسموح به (25 ميجابايت).',
          'Backup file size exceeds the maximum allowed limit (25 MB).',
          'Die Backup-Datei überschreitet das zulässige Limit (25 MB).'
        )
      );
      if (simpleFileInputRef.current) simpleFileInputRef.current.value = '';
      return;
    }

    simpleRestoreBusyRef.current = true;
    setSimpleRestoreFileName(file.name);
    setSimpleSuccessMsg(null);
    setSimpleErrorMsg(null);

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const content = evt.target?.result as string;
      if (!content) {
        simpleRestoreBusyRef.current = false;
        return;
      }
      // R13-20: snapshot + import inside the sync merge lock.
      await runSyncMergeExclusive(async () => {
      setIsSimpleRestoring(true);

      // Safety step: create the automatic restore point first (full
      // field set — F7) so Undo can revert everything the restore
      // applies, not just the old 23 sections.
      const currentSnapshot = await buildFullRestorePointSnapshot();
      const snapshotSaved = await saveRestorePointSnapshot(currentSnapshot);

      // N8 (review 2026-12-07): the old code proceeded with NO restore
      // point and NO warning when the snapshot save failed — the
      // destructive restore then ran with no undo possible, at exactly
      // the quota-pressure moment a restore is attempted. Abort instead
      // and say so.
      if (!snapshotSaved) {
        setIsSimpleRestoring(false);
        setSimpleErrorMsg(
          _t(
            'تعذّر حفظ نقطة الاستعادة — أُلغيت الاستعادة لحماية بياناتك الحالية. حرّر مساحة ثم أعد المحاولة.',
            'Could not save a restore point — the restore was cancelled to protect your current data. Free up space and try again.',
            'Wiederherstellungspunkt konnte nicht gespeichert werden — die Wiederherstellung wurde abgebrochen, um Ihre Daten zu schützen.'
          )
        );
        if (simpleFileInputRef.current) simpleFileInputRef.current.value = '';
        return;
      }

      await (async () => {
        try {
          // F7 (fourth-pass review 2026-12-07): the simple restore used
          // to rebuild/apply exactly 23 sections inline — homework,
          // finance notifications, Zoom/Grain records, dismissed
          // lessons, pruned-lesson ids, backgrounds, theme/accent, nav
          // orders and the active session were never restored even when
          // the file carried them. It now goes through
          // importBackupFile, the one path that handles the full
          // BackupData field set (the same path auto-snapshot and
          // emergency restores use), with the simple restore's replace
          // semantics for lessons/payments and forceSettings so the
          // file's profile/theme/settings apply even when the file
          // predates the last auto-backup.
          // NOTE: importBackupFile MERGES students/groups/... (newer
          // wins) where the old inline path REPLACED them — only
          // lessons/payments keep replace semantics (H6/N7). For a
          // disaster-recovery restore over empty local data the two are
          // identical; over existing data the merge is the safer,
          // non-destructive choice.
          const ok = await importBackupFile(content, { replaceLessonsAndPayments: true, forceSettings: true, alreadyLocked: true });

          if (ok) {
            setSimpleSuccessMsg(t('auto_all_data_restored_successful'));

            // Log to history (record counts from a best-effort parse —
            // the import itself already validated the payload).
            let totalRecs = 0;
            try {
              const loggedData = JSON.parse(content);
              const d = loggedData.data || loggedData;
              totalRecs = (d.students?.length || 0) + (d.groups?.length || 0) + (d.lessons?.length || 0) + (d.payments?.length || 0) + (d.certificates?.length || 0) + (d.schoolNotes?.length || 0) + (d.hodStudents?.length || 0);
            } catch {}
            const newLog: RestoreHistoryEntry = {
              id: 'hist_' + Date.now(),
              timestamp: new Date().toISOString(),
              backupName: file.name,
              mode: 'replace',
              categories: ['students', 'groups', 'schedule', 'financial', 'notifications', 'settings'],
              status: 'success',
              totalRecordsAdded: totalRecs,
              totalRecordsUpdated: 0,
              notes: 'Simple 1-Tap Complete Restore'
            };
            const updatedLogs = [newLog, ...historyLogs].slice(0, retentionCount);
            logRestoreHistory(updatedLogs, setSimpleSuccessMsg);
          } else {
            // N9: importBackupFile writes section by section, so a
            // failure can leave earlier sections already applied — say
            // so honestly and point at the Undo the restore point above
            // makes possible (same wording as the auto-snapshot path).
            setSimpleErrorMsg(
              _t(
                'تعذّرت استعادة النسخة — قد تكون بعض البيانات قد طُبّقت جزئياً. استخدم زر «تراجع» للعودة إلى بياناتك السابقة.',
                'Could not restore the backup — some data may have been partially applied. Use Undo to go back to your previous data.',
                'Wiederherstellung konnte nicht abgeschlossen werden — einige Daten wurden möglicherweise teilweise übernommen. Nutzen Sie „Rückgängig“, um zu Ihren vorherigen Daten zurückzukehren.'
              )
            );
          }
        } catch (err: any) {
          console.error('Simple restore failed:', err);
          setSimpleErrorMsg(t('auto_failed_to_restore_data_plea'));
        } finally {
          simpleRestoreBusyRef.current = false;
          setIsSimpleRestoring(false);
          // Reset file input
          if (simpleFileInputRef.current) {
            simpleFileInputRef.current.value = '';
          }
        }
      })();
      });
    };
    reader.onerror = () => {
      simpleRestoreBusyRef.current = false;
      setSimpleErrorMsg(t('auto_failed_to_restore_data_plea'));
      if (simpleFileInputRef.current) simpleFileInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  // Analyze File for Restore
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!isBackupFileSizeValid(file.size)) {
      setRestoreFileName(file.name);
      setAnalysis({
        isValid: false,
        isEncrypted: false,
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        backupType: 'Partial',
        categories: [],
        counts: { students: 0, groups: 0, lessons: 0, attendance: 0, homework: 0, exams: 0, payments: 0, notifications: 0, settingsIncluded: false },
        impact: { addStudents: 0, updateStudents: 0, addGroups: 0, updateGroups: 0, addLessons: 0, updateLessons: 0, addPayments: 0, updatePayments: 0, duplicateEntries: 0, conflicts: 0 },
        errorMessage: _t(
          'حجم ملف النسخة الاحتياطية يتجاوز الحد الأقصى المسموح به (25 ميجابايت).',
          'Backup file size exceeds the maximum allowed limit (25 MB).',
          'Die Backup-Datei überschreitet das zulässige Limit (25 MB).'
        )
      });
      e.target.value = '';
      return;
    }

    setRestoreFileName(file.name);
    const input = e.target;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = evt.target?.result as string;
      if (content) {
        setRestoreFileContent(content);
        tryParseAndAnalyze(content, '');
      }
    };
    // R23R3: this reader had no onerror (the other two restore
    // readers do) — a failed read left the file name shown with no
    // analysis and no error, looking like a hang.
    reader.onerror = () => {
      setRestoreFileContent('');
      setAnalysis({
        isValid: false,
        isEncrypted: false,
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        backupType: 'Partial',
        categories: [],
        counts: { students: 0, groups: 0, lessons: 0, attendance: 0, homework: 0, exams: 0, payments: 0, notifications: 0, settingsIncluded: false },
        impact: { addStudents: 0, updateStudents: 0, addGroups: 0, updateGroups: 0, addLessons: 0, updateLessons: 0, addPayments: 0, updatePayments: 0, duplicateEntries: 0, conflicts: 0 },
        errorMessage: t('auto_failed_to_restore_data_plea')
      });
      input.value = '';
    };
    reader.onabort = reader.onerror;
    reader.readAsText(file);
  };

  const analyzeSeqRef = useRef(0);
  const tryParseAndAnalyze = async (contentStr: string, passStr: string) => {
    // Team25: a slow decrypt of file A could land after file B was
    // picked, leaving B's content paired with A's analysis and
    // category selection. Only the latest attempt may publish.
    const seq = ++analyzeSeqRef.current;
    const isCurrent = () => seq === analyzeSeqRef.current;
    try {
      let parsed = JSON.parse(contentStr);
      if (parsed.encrypted && parsed.encryptedData) {
        if (!passStr) {
          // Encrypted file requires password
          const result = analyzeBackupPayload(parsed, { students, groups, lessons, payments, notifications, profile });
          if (isCurrent()) setAnalysis(result);
          return;
        }
        // Attempt decryption
        const decryptedData = await decryptBackupData(parsed.encryptedData, passStr);
        parsed.data = decryptedData;
      }

      const result = analyzeBackupPayload(parsed, { students, groups, lessons, payments, notifications, profile });
      if (isCurrent()) setAnalysis(result);
      if (result.isValid && result.categories.length > 0) {
        if (isCurrent()) setSelectedRestoreCategories(result.categories);
      }
    } catch (err: any) {
      if (!isCurrent()) return;
      setAnalysis({
        isValid: false,
        isEncrypted: false,
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        backupType: 'Partial',
        categories: [],
        counts: { students: 0, groups: 0, lessons: 0, attendance: 0, homework: 0, exams: 0, payments: 0, notifications: 0, settingsIncluded: false },
        impact: { addStudents: 0, updateStudents: 0, addGroups: 0, updateGroups: 0, addLessons: 0, updateLessons: 0, addPayments: 0, updatePayments: 0, duplicateEntries: 0, conflicts: 0 },
        errorMessage: t('auto_incorrect_password_or_corrupte')
      });
    }
  };

  // Execute Selective Restore
  const triggerExecuteRestore = () => {
    if (selectiveRestoreBusyRef.current) return;
    // aria-disabled with zero categories selected: never execute
    // an empty restore (the old disabled attribute blocked this).
    if (selectedRestoreCategories.length === 0) return;
    // The replace-warning first tap only arms the warning; the
    // executing tap takes the synchronous guard so a same-tick
    // double tap can't queue two destructive restores.
    const armingWarning = restoreMode === 'replace' && !showReplaceWarning;
    if (!armingWarning) selectiveRestoreBusyRef.current = true;
    void runSyncMergeExclusive(async () => {
      try {
        await triggerExecuteRestoreLocked();
      } finally {
        selectiveRestoreBusyRef.current = false;
      }
    });
  };
  const triggerExecuteRestoreLocked = async () => {
    if (!analysis || !analysis.isValid || !restoreFileContent) return;
    // Team25: still-locked encrypted file + blank password field
    // ran the whole restore-point dance before failing decrypt.
    if (analysis.isEncrypted && !analysis.payload?.data && !decryptPasswordInput) {
      setRestoreSuccessMsg(_t(
        '❌ أدخل كلمة مرور فك التشفير أولاً.',
        '❌ Enter the decryption password first.',
        '❌ Bitte zuerst das Entschlüsselungspasswort eingeben.'
      ));
      return;
    }

    if (restoreMode === 'replace' && !showReplaceWarning) {
      setShowReplaceWarning(true);
      return;
    }

    setShowReplaceWarning(false);
    setIsRestoring(true);
    setRestoreProgress(10);

    // Step 1: Create Automatic Restore Point
    console.log('students before', students.length);
    console.log('groups before', groups.length);
    console.log('lessons before', lessons.length);
    console.log('payments before', payments.length);

    // Step 1: create the automatic restore point (full field set — F7,
    // via the shared builder, so Undo can revert everything applied).
    // Kept in a variable: the commit-failure rollback below restores
    // from it.
    const currentSnapshot = await buildFullRestorePointSnapshot();
    const snapshotSaved = await saveRestorePointSnapshot(currentSnapshot);

    // N8 (review 2026-12-07): same as the simple path — abort when the
    // restore point could not be saved instead of running a destructive
    // restore with no undo.
    if (!snapshotSaved) {
      setIsRestoring(false);
      setRestoreProgress(0);
      setRestoreSuccessMsg(
        _t(
          '❌ تعذّر حفظ نقطة الاستعادة — أُلغيت الاستعادة لحماية بياناتك الحالية. حرّر مساحة ثم أعد المحاولة.',
          '❌ Could not save a restore point — the restore was cancelled to protect your current data. Free up space and try again.',
          '❌ Wiederherstellungspunkt konnte nicht gespeichert werden — die Wiederherstellung wurde abgebrochen, um Ihre Daten zu schützen.'
        )
      );
      return;
    }
    setRestoreProgress(30);

    await (async () => {
      try {
        let parsed = JSON.parse(restoreFileContent);
        if (parsed.encrypted && parsed.encryptedData) {
          parsed.data = await decryptBackupData(parsed.encryptedData, decryptPasswordInput);
        }

        const validation = validateAndSanitizeBackupPayload(parsed);
        if (!validation.isValid) {
          throw new Error(validation.errorMessage || 'Validation failed');
        }
        const data = validation.data;
        // Team25: the validator fills absent collections with []
        // (always truthy), so gating on data.<section> alone made
        // a replace restore WIPE every collection the file never
        // carried whenever its category was claimed/selected.
        // Every collection below is gated on actual presence.
        const hasSection = (key: string) => hasBackupSection(parsed, key);
        setRestoreProgress(60);

        // F7: sections present in the file that the selected categories
        // will NOT restore — surfaced in the success message below so
        // the restore never silently drops them.
        const skippedRestoreSections = listSkippedBackupSections(parsed, selectedRestoreCategories);

        // P0-2: merge local + backup purge tombstones FIRST so the merges below
        // never resurrect a permanently deleted record. The merged list is
        // adopted into local state after a successful smart/merge restore
        // (see below, after bumpExternalDataVersion) so a purged record
        // dropped during the restore cannot be re-introduced by a later P2P
        // sync from the peer.
        const mergedRestoreRecentlyDeleted =
          hasBackupSection(parsed, 'recentlyDeleted') && (data as any).recentlyDeleted
            ? mergeRecentlyDeleted(
                recentlyDeleted || { students: [], groups: [], lessons: [], purgedRecords: [] },
                (data as any).recentlyDeleted
              )
            : (recentlyDeleted || { students: [], groups: [], lessons: [], purgedRecords: [] });
        const activeRestorePurged = mergedRestoreRecentlyDeleted.purgedRecords || [];
        // P0-2: smart/merge restores merge through mergeEntities — the same
        // merge importBackupFile / mergeBackupPayloadIntoWorkspace use — so an
        // old backup can no longer overwrite newer local records: newer
        // updatedAt wins, a completed/cancelled lesson never reverts to
        // scheduled, and purged records are swept out. 'replace' mode below
        // is intentionally left as an explicit full replace.
        const mergeRestoreCollection = <T extends { id: string }>(
          local: T[],
          incoming: T[] | undefined,
          entityTypeName: string
        ): T[] => {
          if (!incoming) return [...local];
          // R20-sync3: soft-delete tombstones must take part in the merge.
          // A locally soft-deleted student/group/lesson absent from the
          // local base would otherwise be resurrected by an older backup
          // copy. Synthesize a deleted record stamped at deletedAt so LWW
          // keeps the deletion (a genuinely newer incoming copy still
          // wins), then drop synthesized tombstones that won — except
          // lessons, whose deleted records are stored in the full list.
          const kind = entityTypeName.toLowerCase().replace(/s$/, '');
          const tombEntries: any[] =
            kind === 'student' ? (mergedRestoreRecentlyDeleted.students || [])
            : kind === 'group' ? (mergedRestoreRecentlyDeleted.groups || [])
            : kind === 'lesson' ? (mergedRestoreRecentlyDeleted.lessons || [])
            : [];
          const localIds = new Set(local.map((x) => x.id));
          const synthesized = new Map<string, any>();
          for (const entry of tombEntries) {
            const item = entry?.item || entry;
            if (!item?.id || localIds.has(item.id) || synthesized.has(item.id)) continue;
            const deletedMs = Math.max(
              entry?.deletedAt ? new Date(entry.deletedAt).getTime() || 0 : 0,
              typeof item.deletedAt === 'number' ? item.deletedAt : 0,
              typeof item.updatedAt === 'number' ? item.updatedAt : 0
            );
            synthesized.set(item.id, { ...item, deleted: true, deletedAt: deletedMs, updatedAt: deletedMs });
          }
          const merged = mergeEntities(
            [...local, ...synthesized.values()] as any,
            incoming as any,
            {
              entityTypeName,
              purgedRecords: activeRestorePurged,
              recentlyDeleted: mergedRestoreRecentlyDeleted
            }
          ).merged as T[];
          if (kind === 'lesson' || synthesized.size === 0) return merged;
          // R23R34: raw flag — deleted:'false' dropped a live record,
          // isDeleted/deletedAt/status spellings kept a tombstone.
          return merged.filter((x: any) => !(synthesized.has(x.id) && normalizeArchivedState(x).deleted));
        };

        // P1-12: 'replace' mode is an explicit full replace — but it must
        // still never resurrect a record the teacher permanently deleted.
        // Sweep the merged tombstones out of the incoming collection
        // (type-aware, mirroring mergePurgedTombstones: a tombstone with no
        // usable type counts as 'student', and it only sweeps its own
        // entity type, so a student id can never sweep a lesson).
        // OLD-P1-12p: that type filter cannot cover payments/finance —
        // they have no tombstone type, and the sanitizer coerces an
        // unknown type to 'student' — but merge mode honours them anyway
        // because mergeEntities sweeps by tombstone *id*, not type
        // (backupEngine.ts:1827, entityTypeName 'payment'). So payments
        // and the finance collections use the id-based
        // sweepPurgedIdsFromReplace below instead — same mechanism,
        // same merged tombstones.
        const sweepPurgedFromReplace = <T extends { id: string }>(
          incoming: T[] | undefined,
          ...types: string[]
        ): T[] => {
          if (!incoming) return [];
          if (activeRestorePurged.length === 0) return [...incoming];
          // CROSS A: honour restoredAt here too (the backupEngine
          // id-sweep learned it in team08; this typed twin did not,
          // so a replace restore swept explicitly-restored records).
          const purgedTimeById = new Map<string, number>();
          for (const p of activeRestorePurged) {
            if (!p?.id || !types.includes(String(p?.type || 'student'))) continue;
            const pid = String(p.id).trim();
            const t = Math.max(parseTimestampMs(p.purgedAt), parseTimestampMs(p.updatedAt), 1);
            purgedTimeById.set(pid, Math.max(purgedTimeById.get(pid) || 0, t));
          }
          if (purgedTimeById.size === 0) return [...incoming];
          return incoming.filter((it) => {
            const t = purgedTimeById.get(String(it.id).trim());
            return t === undefined || isExplicitlyRestoredAfterPurge(it, t);
          });
        };

        console.log('parsed students', data.students?.length);
        console.log('parsed groups', data.groups?.length);
        console.log('parsed lessons', data.lessons?.length);
        console.log('parsed payments', data.payments?.length);
        console.log('selectedRestoreCategories', selectedRestoreCategories);

        // Prepare final state variables in-memory
        let finalStudents = [...students];
        let finalGroups = [...groups];
        // R20-sync3: merge base = FULL collections from the restore-point
        // snapshot (storage), not the windowed React state — the window
        // excludes deleted/old-settled lessons and deleted payments, so
        // merging against it resurrected soft-deletes and reverted edits
        // outside the window.
        const fullLocalLessons = currentSnapshot.lessons?.length ? currentSnapshot.lessons : lessons;
        const fullLocalPayments = currentSnapshot.payments?.length ? currentSnapshot.payments : payments;
        let finalLessons = [...fullLocalLessons];
        let finalPayments = [...fullLocalPayments];
        let finalProfile = profile ? { ...profile } : undefined;
        let finalCertificates = [...certificates];
        let finalSchoolNotes = [...schoolNotes];
        let finalNotifications = [...notifications];
        let finalNotificationSettings = notificationSettings ? { ...notificationSettings } : undefined;
        let finalInspirationSettings = inspirationSettings ? { ...inspirationSettings } : undefined;
        let finalInspirationMessages = inspirationMessages ? [...inspirationMessages] : undefined;
        let finalTodos = todos ? [...todos] : undefined;
        let finalHodStudents = [...hodStudents];
        let finalHodComplaints = [...hodComplaints];
        let finalHodActionPlans = [...hodActionPlans];
        let finalHodVisits = [...hodVisits];
        let finalFinanceAccounts = [...financeAccounts];
        let finalFinanceCategories = [...financeCategories];
        let finalFinanceTransactions = [...financeTransactions];
        let finalFinanceRecurring = [...financeRecurring];
        let finalFinanceInstallments = [...financeInstallments];
        let finalLernstudioSets = [...lernstudioSets];
        // F7 (fourth-pass review 2026-12-07): the sections the advanced
        // restore never touched — same merge/replace + tombstone-sweep
        // rules as the sections above.
        let finalHomeworkAssignments = [...getLocalAssignments()];
        let finalHomeworkSubmissions = [...getLocalSubmissions()];
        let finalFinanceNotifications = [...financeNotifications];
        let finalZoomMeetingRecords = [...zoomMeetingRecords];
        let finalZoomMeetingHistory = [...zoomMeetingHistory];
        let finalGrainRecordingMatches = [...grainRecordingMatches];
        let finalGroupWeeklySessions = [...groupWeeklySessions];
        let finalGrainGroupLearningRecords = [...loadGrainGroupLearningRecords()];
        let finalDismissedDashboardLessons = [...dismissedDashboardLessonIds];
        let finalCustomAiBackgrounds = [...customAiBackgrounds];
        let finalTheme: typeof theme | undefined;
        let finalAccentColor: typeof accentColor | undefined;
        let finalReportLanguage: typeof reportLanguage | undefined;
        let finalBottomNavOrder: string[] | undefined;
        let finalSidebarNavOrder: string[] | undefined;
        let finalPickerNames: string[] | undefined;
        let finalDispatchedSentState: Record<string, string> | undefined;
        let finalLocalState: Record<string, string> | undefined;
        let finalPrunedLessonIds: string[] | undefined;
        let finalActiveLessonSessionState: { session: any; updatedAt: number } | undefined;

        // Process Students
        if (selectedRestoreCategories.includes('students') && hasSection('students') && data.students) {
          if (restoreMode === 'smart' || restoreMode === 'merge') {
            finalStudents = mergeRestoreCollection(students, data.students, 'student');
          } else if (restoreMode === 'replace') {
            // P1-12: full replace — except records the teacher permanently
            // deleted, which the merged tombstones sweep out so a stale
            // backup can never resurrect them.
            finalStudents = sweepPurgedFromReplace(data.students, 'student');
          }
        }

        // Process Groups
        if (selectedRestoreCategories.includes('groups') && hasSection('groups') && data.groups) {
          if (restoreMode === 'smart' || restoreMode === 'merge') {
            finalGroups = mergeRestoreCollection(groups, data.groups, 'group');
          } else if (restoreMode === 'replace') {
            // P1-12: full replace, minus permanently deleted groups.
            finalGroups = sweepPurgedFromReplace(data.groups, 'group');
          }
        }

        // Process Schedule (Lessons)
        if (selectedRestoreCategories.includes('schedule') && hasSection('lessons') && data.lessons) {
          if (restoreMode === 'smart' || restoreMode === 'merge') {
            finalLessons = mergeRestoreCollection(fullLocalLessons, data.lessons, 'lesson');
          } else if (restoreMode === 'replace') {
            // P1-12: full replace, minus permanently deleted lessons.
            finalLessons = sweepPurgedFromReplace(data.lessons, 'lesson');
          }
        }

        // F7: pruned-lesson tombstones + active lesson session (schedule).
        if (selectedRestoreCategories.includes('schedule')) {
          // R13-19: wrapped backups carry prunedLessonIds under .data —
          // reading parsed.prunedLessonIds dropped the trimmed-lesson
          // markers, so pruned lessons resurrected after the restore.
          if (hasBackupSection(parsed, 'prunedLessonIds') && Array.isArray((data as any).prunedLessonIds)) {
            const incomingPruned = (data as any).prunedLessonIds.filter((id: any) => typeof id === 'string');
            // Merge keeps local tombstones (a pruned lesson never comes
            // back); replace takes the file's list as the whole set.
            finalPrunedLessonIds = restoreMode === 'replace'
              ? [...incomingPruned]
              : [...new Set([...getPrunedLessonIds(), ...incomingPruned])];
          }
          if (hasBackupSection(parsed, 'activeLessonSessionState') && (data as any).activeLessonSessionState) {
            // The recency check happens at commit (same rule
            // importBackupFile uses); just carry the incoming state.
            finalActiveLessonSessionState = {
              session: (data as any).activeLessonSessionState.session ?? null,
              updatedAt: (data as any).activeLessonSessionState.updatedAt || 0
            };
          }
        }

        // Process Financial (Payments)
        if (selectedRestoreCategories.includes('financial')) {
          if (hasSection('payments') && hasSection('payments') && data.payments) {
            if (restoreMode === 'smart' || restoreMode === 'merge') {
              finalPayments = mergeRestoreCollection(fullLocalPayments, data.payments, 'payment');
            } else if (restoreMode === 'replace') {
              // OLD-P1-12p: full replace, minus permanently deleted
              // payments — id-based sweep, mirroring merge mode
              // (mergeEntities sweeps a payment by tombstone id).
              finalPayments = sweepPurgedIdsFromReplace(data.payments, activeRestorePurged);
            }
          }

          if (hasSection('financeAccounts') && hasSection('financeAccounts') && data.financeAccounts) {
            if (restoreMode === 'replace') finalFinanceAccounts = sweepPurgedIdsFromReplace(data.financeAccounts, activeRestorePurged);
            else {
              finalFinanceAccounts = mergeRestoreCollection(financeAccounts, data.financeAccounts, 'financeAccounts');
            }
          }

          if (hasSection('financeCategories') && hasSection('financeCategories') && data.financeCategories) {
            if (restoreMode === 'replace') finalFinanceCategories = sweepPurgedIdsFromReplace(data.financeCategories, activeRestorePurged);
            else {
              finalFinanceCategories = mergeRestoreCollection(financeCategories, data.financeCategories, 'financeCategories');
            }
          }

          if (hasSection('financeTransactions') && hasSection('financeTransactions') && data.financeTransactions) {
            if (restoreMode === 'replace') finalFinanceTransactions = sweepPurgedIdsFromReplace(data.financeTransactions, activeRestorePurged);
            else {
              finalFinanceTransactions = mergeRestoreCollection(financeTransactions, data.financeTransactions, 'financeTransactions');
            }
          }

          if (hasSection('financeRecurring') && hasSection('financeRecurring') && data.financeRecurring) {
            if (restoreMode === 'replace') finalFinanceRecurring = sweepPurgedIdsFromReplace(data.financeRecurring, activeRestorePurged);
            else {
              finalFinanceRecurring = mergeRestoreCollection(financeRecurring, data.financeRecurring, 'financeRecurring');
            }
          }

          if (hasSection('financeInstallments') && hasSection('financeInstallments') && data.financeInstallments) {
            if (restoreMode === 'replace') finalFinanceInstallments = sweepPurgedIdsFromReplace(data.financeInstallments, activeRestorePurged);
            else {
              finalFinanceInstallments = mergeRestoreCollection(financeInstallments, data.financeInstallments, 'financeInstallments');
            }
          }

          // FIX165 (team04 P2): accounts and transactions merge
          // independently — a mixed-age merge (newer tx, older
          // account record winning) left currentBalance disagreeing
          // with the ledger until an unrelated mutation recalculated.
          // Recalculate once, after both sections are final.
          if (hasSection('financeAccounts') || hasSection('financeTransactions')) {
            finalFinanceAccounts = recalculateAllAccountBalances(finalFinanceAccounts, finalFinanceTransactions);
          }

          // F7: finance notifications.
          if (hasSection('financeNotifications') && hasSection('financeNotifications') && data.financeNotifications) {
            if (restoreMode === 'replace') finalFinanceNotifications = sweepPurgedIdsFromReplace(data.financeNotifications, activeRestorePurged);
            else {
              finalFinanceNotifications = mergeRestoreCollection(financeNotifications, data.financeNotifications, 'financeNotifications');
            }
          }
        }

        // Process Certificates
        if (selectedRestoreCategories.includes('certificates') && hasSection('certificates') && data.certificates) {
          if (restoreMode === 'smart' || restoreMode === 'merge') {
            finalCertificates = mergeRestoreCollection(certificates, data.certificates, 'certificates');
          } else if (restoreMode === 'replace') {
            // P1-12: full replace, minus permanently deleted certificates.
            finalCertificates = sweepPurgedFromReplace(data.certificates, 'certificates', 'certificate');
          }
        }

        // Process School Notes
        if (selectedRestoreCategories.includes('school_notes') && hasSection('schoolNotes') && data.schoolNotes) {
          if (restoreMode === 'smart' || restoreMode === 'merge') {
            finalSchoolNotes = mergeRestoreCollection(schoolNotes, data.schoolNotes, 'schoolNotes');
          } else if (restoreMode === 'replace') {
            // P1-12: full replace, minus permanently deleted school notes.
            finalSchoolNotes = sweepPurgedFromReplace(data.schoolNotes, 'schoolNotes');
          }
        }

        // Process Notifications
        if (selectedRestoreCategories.includes('notifications')) {
          if (hasSection('notifications') && hasSection('notifications') && data.notifications) {
            if (restoreMode === 'smart' || restoreMode === 'merge') {
              finalNotifications = mergeRestoreCollection(notifications, data.notifications, 'notifications');
            } else {
              // P1-12: full replace, minus permanently deleted notifications.
              finalNotifications = sweepPurgedFromReplace(data.notifications, 'notifications');
            }
          }
          if (data.notificationSettings) {
            finalNotificationSettings = data.notificationSettings;
          }
        }

        // Process Settings (Profile, working hours, templates, inspiration, todos)
        if (selectedRestoreCategories.includes('settings')) {
          if (data.profile) finalProfile = { ...(finalProfile || profile), ...data.profile };
          if (data.inspirationSettings) finalInspirationSettings = data.inspirationSettings;
          if (data.inspirationMessages) finalInspirationMessages = data.inspirationMessages;
          if (data.todos) finalTodos = data.todos;
          if (data.notificationSettings) finalNotificationSettings = data.notificationSettings;
          // F7: theme/accent/language/nav orders/backgrounds — settings
          // are taken as-is from the file (like notificationSettings
          // above), in every mode.
          if (data.theme && ['light', 'dark', 'amoled', 'tinted'].includes(data.theme)) finalTheme = data.theme;
          if (data.accentColor) finalAccentColor = data.accentColor;
          if (data.reportLanguage && ['ar', 'en', 'de'].includes(data.reportLanguage)) finalReportLanguage = data.reportLanguage;
          if (Array.isArray(data.mobileBottomNavOrder)) finalBottomNavOrder = data.mobileBottomNavOrder;
          if (Array.isArray(data.sidebarNavOrder)) finalSidebarNavOrder = data.sidebarNavOrder;
          // R20-sync10: picker names + dispatched markers are settings
          // sections — advanced restore never applied them at all.
          if (hasBackupSection(parsed, 'pickerNames') && Array.isArray((data as any).pickerNames)) {
            // R20-fix3 (army16 P3-4): winner-takes-all in EVERY mode,
            // matching importBackupFile/peer sync (R20P2-5) — the
            // smart/merge union resurrected picker names the teacher
            // had deliberately deleted, depending on which restore
            // button was used for the same backup.
            finalPickerNames = [...(data as any).pickerNames];
          }
          if (hasBackupSection(parsed, 'dispatchedSentState') && (data as any).dispatchedSentState) {
            finalDispatchedSentState = (data as any).dispatchedSentState;
          }
          // Team25: worship/Boody state is a settings section —
          // advanced restore never applied it (and never listed it
          // as skipped when settings WAS selected).
          if (hasSection('localState') && (data as any).localState) {
            finalLocalState = (data as any).localState;
          }
          if (hasSection('customAiBackgrounds') && hasSection('customAiBackgrounds') && data.customAiBackgrounds) {
            if (restoreMode === 'replace') finalCustomAiBackgrounds = sweepPurgedIdsFromReplace(data.customAiBackgrounds, activeRestorePurged);
            else {
              finalCustomAiBackgrounds = mergeRestoreCollection(customAiBackgrounds, data.customAiBackgrounds, 'customAiBackgrounds');
            }
          }
        }

        // Process School / HOD Settings & Models
        if (selectedRestoreCategories.includes('school_hod') || selectedRestoreCategories.includes('settings')) {
          if (data.schoolSettings || data.profile?.schoolSettings) {
            const incomingSchool = data.schoolSettings || data.profile?.schoolSettings;
            finalProfile = { ...(finalProfile || profile), schoolSettings: incomingSchool };
          }
        }
        // FIX165-E (07-2): Availability / Templates / Meeting-links
        // partial backups carry these TOP-LEVEL only — fold into the
        // profile when their category is selected, or they restored
        // nothing behind a success message.
        if (selectedRestoreCategories.includes('availability') && (data as any).workingHours) {
          finalProfile = { ...(finalProfile || profile), workingHours: (data as any).workingHours };
        }
        if (selectedRestoreCategories.includes('templates') && (data as any).parentMessageTemplates) {
          finalProfile = { ...(finalProfile || profile), parentMessageTemplates: (data as any).parentMessageTemplates };
        }
        if (selectedRestoreCategories.includes('meeting_links') && (data as any).meetingLinks) {
          finalProfile = {
            ...(finalProfile || profile),
            ...(typeof (data as any).meetingLinks.defaultZoomLink === 'string'
              ? { defaultZoomLink: (data as any).meetingLinks.defaultZoomLink } : {}),
            ...(typeof (data as any).meetingLinks.defaultMeetLink === 'string'
              ? { defaultMeetLink: (data as any).meetingLinks.defaultMeetLink } : {}),
          };
        }
        if (selectedRestoreCategories.includes('school_hod')) {
          if (hasSection('hodStudents') && hasSection('hodStudents') && data.hodStudents) {
            if (restoreMode === 'replace') finalHodStudents = sweepPurgedFromReplace(data.hodStudents, 'hodStudents');
            else {
              finalHodStudents = mergeRestoreCollection(hodStudents, data.hodStudents, 'hodStudents');
            }
          }
          if (hasSection('hodComplaints') && hasSection('hodComplaints') && data.hodComplaints) {
            if (restoreMode === 'replace') finalHodComplaints = sweepPurgedFromReplace(data.hodComplaints, 'hodComplaints');
            else {
              finalHodComplaints = mergeRestoreCollection(hodComplaints, data.hodComplaints, 'hodComplaints');
            }
          }
          if (hasSection('hodActionPlans') && hasSection('hodActionPlans') && data.hodActionPlans) {
            if (restoreMode === 'replace') finalHodActionPlans = sweepPurgedFromReplace(data.hodActionPlans, 'hodActionPlans');
            else {
              finalHodActionPlans = mergeRestoreCollection(hodActionPlans, data.hodActionPlans, 'hodActionPlans');
            }
          }
          if (hasSection('hodVisits') && hasSection('hodVisits') && data.hodVisits) {
            if (restoreMode === 'replace') finalHodVisits = sweepPurgedFromReplace(data.hodVisits, 'hodVisits');
            else {
              finalHodVisits = mergeRestoreCollection(hodVisits, data.hodVisits, 'hodVisits');
            }
          }
        }

        // F7: Homework (assignments + submissions). Merge goes through
        // mergeEntities with the purge sweep, like importBackupFile's
        // homework branches (minus the cloud-claim filter — a file
        // restore is same-teacher by definition, and the scope write
        // below drops any record owned by another account anyway).
        if (selectedRestoreCategories.includes('homework')) {
          if (hasSection('homeworkAssignments') && hasSection('homeworkAssignments') && data.homeworkAssignments) {
            if (restoreMode === 'replace') finalHomeworkAssignments = sweepPurgedIdsFromReplace(data.homeworkAssignments, activeRestorePurged);
            else {
              // <any>: mergeEntities<T extends SyncableRecord> rejects
              // homework records (updatedAt: string | number); the same
              // merge runs untyped in importBackupFile.
              finalHomeworkAssignments = mergeEntities<any>(getLocalAssignments(), data.homeworkAssignments, {
                entityTypeName: 'homeworkAssignments',
                purgedRecords: activeRestorePurged
              }).merged;
            }
          }
          if (hasSection('homeworkSubmissions') && hasSection('homeworkSubmissions') && data.homeworkSubmissions) {
            if (restoreMode === 'replace') finalHomeworkSubmissions = sweepPurgedIdsFromReplace(data.homeworkSubmissions, activeRestorePurged);
            else {
              finalHomeworkSubmissions = mergeEntities<any>(getLocalSubmissions(), data.homeworkSubmissions, {
                entityTypeName: 'homeworkSubmissions',
                purgedRecords: activeRestorePurged
              }).merged;
            }
          }
        }

        // F7: Zoom/Grain records (meeting_links).
        if (selectedRestoreCategories.includes('meeting_links')) {
          if (hasSection('zoomMeetingRecords') && (data as any).zoomMeetingRecords) {
            if (restoreMode === 'replace') finalZoomMeetingRecords = sweepPurgedIdsFromReplace((data as any).zoomMeetingRecords, activeRestorePurged);
            else {
              finalZoomMeetingRecords = mergeRestoreCollection(zoomMeetingRecords, (data as any).zoomMeetingRecords, 'zoomMeetingRecords');
            }
          }
          if (hasSection('zoomMeetingHistory') && (data as any).zoomMeetingHistory) {
            if (restoreMode === 'replace') finalZoomMeetingHistory = sweepPurgedIdsFromReplace((data as any).zoomMeetingHistory, activeRestorePurged);
            else {
              finalZoomMeetingHistory = mergeRestoreCollection(zoomMeetingHistory, (data as any).zoomMeetingHistory, 'zoomMeetingHistory');
            }
          }
          if (hasSection('grainRecordingMatches') && (data as any).grainRecordingMatches) {
            if (restoreMode === 'replace') finalGrainRecordingMatches = sweepPurgedIdsFromReplace((data as any).grainRecordingMatches, activeRestorePurged);
            else {
              finalGrainRecordingMatches = mergeRestoreCollection(grainRecordingMatches, (data as any).grainRecordingMatches, 'grainRecordingMatches');
            }
          }
          if (hasSection('groupWeeklySessions') && (data as any).groupWeeklySessions) {
            if (restoreMode === 'replace') finalGroupWeeklySessions = sweepPurgedIdsFromReplace((data as any).groupWeeklySessions, activeRestorePurged);
            else {
              finalGroupWeeklySessions = mergeRestoreCollection(groupWeeklySessions, (data as any).groupWeeklySessions, 'groupWeeklySessions');
            }
          }
          if (hasSection('grainGroupLearningRecords') && (data as any).grainGroupLearningRecords) {
            if (restoreMode === 'replace') finalGrainGroupLearningRecords = sweepPurgedIdsFromReplace((data as any).grainGroupLearningRecords, activeRestorePurged);
            else {
              finalGrainGroupLearningRecords = mergeRestoreCollection(finalGrainGroupLearningRecords, (data as any).grainGroupLearningRecords, 'grainGroupLearningRecords');
            }
          }
        }

        // F7: dismissed dashboard lessons (dashboard).
        if (selectedRestoreCategories.includes('dashboard') && hasSection('dismissedDashboardLessons') && data.dismissedDashboardLessons) {
          if (restoreMode === 'replace') finalDismissedDashboardLessons = [...data.dismissedDashboardLessons];
          else {
            finalDismissedDashboardLessons = mergeDismissedDashboardLessons(dismissedDashboardLessonIds, data.dismissedDashboardLessons, false);
          }
        }

        // ATOMIC STATE AND STORAGE COMMIT
        let startedAdvancedCommit = false;
        try {
          startedAdvancedCommit = true;
          if (selectedRestoreCategories.includes('students') && hasSection('students') && data.students) {
            setStudents(finalStudents);
            await storage.setItem('dl_students', finalStudents);
          }
        if (selectedRestoreCategories.includes('groups') && hasSection('groups') && data.groups) {
          const englishFinalGroups = englishizeGroupNames(finalGroups, finalStudents || []).groups;
          setGroups(englishFinalGroups);
          await storage.setItem('dl_groups', englishFinalGroups);
        }
        if (selectedRestoreCategories.includes('schedule') && hasSection('lessons') && data.lessons) {
          if (restoreMode === 'replace') {
            await updateFullLessonsStorage(() => finalLessons);
          } else {
            await updateFullLessonsStorage(allLessons => {
              const activeMap = new Map<string, Lesson>(finalLessons.map(l => [l.id, l]));
              const fullIds = new Set(allLessons.map(l => l.id));
              // FIX165-E (07-1): authoritative for merge-base ids — a
              // base lesson absent from finalLessons was swept by a
              // purge tombstone/cascade and must NOT be re-added
              // verbatim; only post-base arrivals are preserved.
              const baseIds = new Set(fullLocalLessons.map(l => l.id));
              const merged = allLessons
                .filter(l => activeMap.has(l.id) || !baseIds.has(l.id))
                .map(l => activeMap.get(l.id) || l);
              finalLessons.forEach(l => {
                if (!fullIds.has(l.id)) merged.push(l);
              });
              return merged;
            });
          }
        }
        if (selectedRestoreCategories.includes('financial')) {
          if (hasSection('payments') && hasSection('payments') && data.payments) {
            if (restoreMode === 'replace') {
              await updateFullPaymentsStorage(() => finalPayments);
            } else {
              await updateFullPaymentsStorage(allPayments => {
                const activeMap = new Map<string, PaymentRecord>(finalPayments.map(p => [p.id, p]));
                const fullIds = new Set(allPayments.map(p => p.id));
                // FIX165-E (07-1): same base-authoritative rule as
                // lessons — a purged payment must stay purged.
                const baseIds = new Set(fullLocalPayments.map(p => p.id));
                const merged = allPayments
                  .filter(p => activeMap.has(p.id) || !baseIds.has(p.id))
                  .map(p => activeMap.get(p.id) || p);
                finalPayments.forEach(p => {
                  if (!fullIds.has(p.id)) merged.push(p);
                });
                return merged;
              });
            }
          }
          // FIX165: also write accounts when only transactions were
          // restored — their recalculated balances changed.
          if (hasSection('financeAccounts') || hasSection('financeTransactions')) {
            setFinanceAccounts(finalFinanceAccounts);
            await storage.setItem('dl_finance_accounts', finalFinanceAccounts);
          }
          if (hasSection('financeCategories') && hasSection('financeCategories') && data.financeCategories) {
            setFinanceCategories(finalFinanceCategories);
            await storage.setItem('dl_finance_categories', finalFinanceCategories);
          }
          if (hasSection('financeTransactions') && hasSection('financeTransactions') && data.financeTransactions) {
            setFinanceTransactions(finalFinanceTransactions);
            await storage.setItem('dl_finance_transactions', finalFinanceTransactions);
          }
          if (hasSection('financeRecurring') && hasSection('financeRecurring') && data.financeRecurring) {
            setFinanceRecurring(finalFinanceRecurring);
            await storage.setItem('dl_finance_recurring', finalFinanceRecurring);
          }
          if (hasSection('financeInstallments') && hasSection('financeInstallments') && data.financeInstallments) {
            setFinanceInstallments(finalFinanceInstallments);
            await storage.setItem('dl_finance_installments', finalFinanceInstallments);
          }
          if (hasSection('financeNotifications') && hasSection('financeNotifications') && data.financeNotifications) {
            setFinanceNotifications(finalFinanceNotifications);
            await storage.setItem('dl_finance_notifications', finalFinanceNotifications);
          }
        }
        if (selectedRestoreCategories.includes('certificates') && hasSection('certificates') && data.certificates) {
          setCertificates(finalCertificates);
          await storage.setItem('dl_certificates', finalCertificates);
        }
        if (selectedRestoreCategories.includes('school_notes') && hasSection('schoolNotes') && data.schoolNotes) {
          setSchoolNotes(finalSchoolNotes);
          await storage.setItem('dl_school_notes', finalSchoolNotes);
        }
        if (selectedRestoreCategories.includes('notifications')) {
          if (hasSection('notifications') && hasSection('notifications') && data.notifications) {
            setNotifications(finalNotifications);
            await storage.setItem('dl_notifications', finalNotifications);
          }
          if (finalNotificationSettings) {
            setNotificationSettings(finalNotificationSettings);
            await storage.setItem('dl_notification_settings', finalNotificationSettings);
          }
        }
        if (selectedRestoreCategories.includes('settings')) {
          if (finalInspirationSettings) {
            setInspirationSettings(finalInspirationSettings);
            await storage.setItem('dl_inspiration_settings', finalInspirationSettings);
          }
          if (finalInspirationMessages) {
            setInspirationMessages(finalInspirationMessages);
            await storage.setItem('dl_inspiration_messages', finalInspirationMessages);
          }
          if (finalTodos) {
            setTodos(finalTodos);
            await storage.setItem('dl_quick_todos', finalTodos);
          }
          // F7: theme/accent/language/nav orders/backgrounds. The
          // wrappers persist via storage (theme/accent/language/bottom
          // nav) or localStorage + sync event (sidebar nav).
          if (finalTheme !== undefined) setTheme(finalTheme);
          if (finalAccentColor !== undefined) setAccentColor(finalAccentColor);
          if (finalReportLanguage !== undefined) setReportLanguage(finalReportLanguage);
          if (finalBottomNavOrder !== undefined) setBottomNavOrder(finalBottomNavOrder);
          if (finalSidebarNavOrder !== undefined) setSidebarNavOrder(finalSidebarNavOrder);
          if (hasSection('customAiBackgrounds') && hasSection('customAiBackgrounds') && data.customAiBackgrounds) {
            setCustomAiBackgrounds(finalCustomAiBackgrounds);
            await storage.setItem('dl_custom_ai_backgrounds', finalCustomAiBackgrounds);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('gluck-ai-backgrounds-updated'));
            }
          }
          if (finalPickerNames !== undefined) writeSyncedPickerNames(finalPickerNames, true);
          if (finalDispatchedSentState !== undefined) restoreDispatchedSentState(finalDispatchedSentState);
          if (finalLocalState !== undefined) {
            const writtenLocal = restoreBackupLocalState(finalLocalState);
            if (writtenLocal.length < Object.keys(finalLocalState).length) {
              throw new Error(_t(
                'تعذّرت استعادة حالة العبادة وبودي بالكامل — مساحة التخزين ممتلئة.',
                'Could not fully restore worship/Boody state — storage is full.',
                'Gebets-/Boody-Status konnte nicht vollständig wiederhergestellt werden — Speicher voll.'
              ));
            }
          }
        }
        if ((selectedRestoreCategories.includes('lernstudio') || selectedRestoreCategories.includes('settings')) && hasSection('lernstudioSets') && data.lernstudioSets) {
          // P0-2: smart/merge must merge sets through mergeEntities (newer wins,
          // purged sets stay deleted) instead of wholesale replacing them with
          // the backup's copy; 'replace' keeps its explicit full-replace meaning.
          finalLernstudioSets = (restoreMode === 'smart' || restoreMode === 'merge')
            ? mergeRestoreCollection(lernstudioSets, data.lernstudioSets, 'lernstudioSets')
            // P1-12: full replace, minus permanently deleted sets.
            : sweepPurgedFromReplace(data.lernstudioSets, 'lernstudioSet', 'lernstudioSets');
          setLernstudioSets(finalLernstudioSets);
          await storage.setItem('dl_lernstudio_sets', finalLernstudioSets);
        }
        if (selectedRestoreCategories.includes('school_hod')) {
          if (hasSection('hodStudents') && hasSection('hodStudents') && data.hodStudents) {
            setHodStudents(finalHodStudents);
            await storage.setItem('hod_german_students', finalHodStudents);
          }
          if (hasSection('hodComplaints') && hasSection('hodComplaints') && data.hodComplaints) {
            setHodComplaints(finalHodComplaints);
            await storage.setItem('hod_complaints', finalHodComplaints);
          }
          if (hasSection('hodActionPlans') && hasSection('hodActionPlans') && data.hodActionPlans) {
            setHodActionPlans(finalHodActionPlans);
            await storage.setItem('hod_student_action_plans', finalHodActionPlans);
          }
          if (hasSection('hodVisits') && hasSection('hodVisits') && data.hodVisits) {
            setHodVisits(finalHodVisits);
            await storage.setItem('hod_visit_records', finalHodVisits);
          }
        }
        if (((selectedRestoreCategories.includes('settings') || selectedRestoreCategories.includes('school_hod'))
          || (selectedRestoreCategories.includes('availability') && (data as any).workingHours)
          || (selectedRestoreCategories.includes('templates') && (data as any).parentMessageTemplates)
          || (selectedRestoreCategories.includes('meeting_links') && (data as any).meetingLinks)) && finalProfile) {
          setProfile(finalProfile);
          await storage.setItem('dl_profile', finalProfile);
        }

        // F7: homework — the scope writes filter by owner (like
        // importBackupFile) and the storage write mirrors its durable copy.
        if (selectedRestoreCategories.includes('homework')) {
          if (hasSection('homeworkAssignments') && hasSection('homeworkAssignments') && data.homeworkAssignments) {
            writeLocalAssignmentsForScope(finalHomeworkAssignments);
            await storage.setItem(getAssignmentsStorageKey(), finalHomeworkAssignments);
          }
          if (hasSection('homeworkSubmissions') && hasSection('homeworkSubmissions') && data.homeworkSubmissions) {
            writeLocalSubmissionsForScope(finalHomeworkSubmissions);
            await storage.setItem(getSubmissionsStorageKey(), finalHomeworkSubmissions);
          }
        }
        // F7: Zoom/Grain records.
        if (selectedRestoreCategories.includes('meeting_links')) {
          if (hasSection('zoomMeetingRecords') && (data as any).zoomMeetingRecords) {
            setZoomMeetingRecords(finalZoomMeetingRecords);
            await storage.setItem('glueck_zoom_meeting_records_v1', finalZoomMeetingRecords);
          }
          if (hasSection('zoomMeetingHistory') && (data as any).zoomMeetingHistory) {
            setZoomMeetingHistory(finalZoomMeetingHistory);
            await storage.setItem('glueck_zoom_meeting_history_v1', finalZoomMeetingHistory);
          }
          if (hasSection('grainRecordingMatches') && (data as any).grainRecordingMatches) {
            setGrainRecordingMatches(finalGrainRecordingMatches);
            await storage.setItem('glueck_grain_recording_matches_v1', finalGrainRecordingMatches);
          }
          if (hasSection('groupWeeklySessions') && (data as any).groupWeeklySessions) {
            setGroupWeeklySessions(finalGroupWeeklySessions);
            await storage.setItem('glueck_group_weekly_sessions_v1', finalGroupWeeklySessions);
          }
          if (hasSection('grainGroupLearningRecords') && (data as any).grainGroupLearningRecords) {
            saveGrainGroupLearningRecords(finalGrainGroupLearningRecords);
          }
        }
        // F7: dismissed dashboard lessons.
        if (selectedRestoreCategories.includes('dashboard') && hasSection('dismissedDashboardLessons') && data.dismissedDashboardLessons) {
          setDismissedDashboardLessonIds(finalDismissedDashboardLessons);
          await storage.setItem('dl_dismissed_dashboard_lessons', finalDismissedDashboardLessons);
        }
        // F7: pruned-lesson tombstones + active lesson session (schedule).
        if (selectedRestoreCategories.includes('schedule')) {
          if (finalPrunedLessonIds) {
            if (restoreMode === 'replace') {
              setPrunedLessonIds(finalPrunedLessonIds);
            } else {
              addPrunedLessonIds(finalPrunedLessonIds);
            }
            await storage.setItem('dl_pruned_lesson_ids', Array.from(getPrunedLessonIds()));
          }
          if (finalActiveLessonSessionState) {
            // Same recency rule importBackupFile uses: only a NEWER
            // session state may replace the live one.
            const currentSessionUpdatedAt = (await storage.getItem<number>('dl_active_lesson_session_updated_at')) || 0;
            if (finalActiveLessonSessionState.updatedAt > currentSessionUpdatedAt) {
              const nextSession = finalActiveLessonSessionState.session;
              const matchingLesson = nextSession
                ? finalLessons.find((l: any) => l && l.id === nextSession.lessonId)
                : null;
              const isTargetActive =
                nextSession &&
                (!matchingLesson || (!normalizeArchivedState(matchingLesson).deleted && matchingLesson.status !== 'completed' && matchingLesson.status !== 'cancelled')); // R23R34 raw flag
              await storage.setItem('dl_active_lesson_session_updated_at', finalActiveLessonSessionState.updatedAt);
              if (isTargetActive && nextSession) {
                setActiveLessonSession(nextSession);
                await storage.setItem('dl_active_lesson_session', nextSession);
              } else {
                setActiveLessonSession(null);
                await storage.removeItem('dl_active_lesson_session');
              }
            }
          }
        }

        bumpExternalDataVersion();
        console.log('restore finished');

        // Adopt the merged purge tombstones into local state: the sweep
        // above already used them, but without adopting them a record
        // purged during this restore could be re-introduced by a later
        // P2P sync from the peer. A failure here must not fail the
        // restore itself. FIX165-E (07-4): replace mode adopts the
        // tombstone union too (trash buckets keep local/replace
        // semantics, swept of anything the union purged).
        try {
          setRecentlyDeleted(
            restoreMode === 'replace'
              ? mergeRecentlyDeleted(
                  recentlyDeleted || { students: [], groups: [], lessons: [], purgedRecords: [] },
                  { students: [], groups: [], lessons: [], purgedRecords: mergedRestoreRecentlyDeleted.purgedRecords || [] }
                )
              : mergedRestoreRecentlyDeleted
          );
        } catch (adoptErr) {
          console.warn('[SmartBackupCenter] Failed to adopt merged restore tombstones (restore itself succeeded):', adoptErr);
        }

        // P0-2: re-stamp sync state like importBackupFile does
        // (applyRestoreSyncSafeguards): advance the local revision counter past
        // any restored revision and reset peer watermarks, so restored records
        // are actually re-sent to peers instead of being hidden behind stale
        // watermarks. A safeguards failure must not fail the restore itself.
        try {
          const restoredForSync: Record<string, any[]> = {};
          if (selectedRestoreCategories.includes('students')) restoredForSync.students = finalStudents;
          if (selectedRestoreCategories.includes('groups')) restoredForSync.groups = finalGroups;
          if (selectedRestoreCategories.includes('schedule')) restoredForSync.lessons = finalLessons;
          if (selectedRestoreCategories.includes('financial')) restoredForSync.payments = finalPayments;
          if (selectedRestoreCategories.includes('lernstudio') || selectedRestoreCategories.includes('settings')) restoredForSync.lernstudioSets = finalLernstudioSets;
          const reconciledSyncState = await applyRestoreSyncSafeguards(restoredForSync, syncState);
          if (reconciledSyncState) await updateSyncState(reconciledSyncState);
        } catch (safeguardErr) {
          console.warn('[SmartBackupCenter] Restore sync safeguards failed (restore itself succeeded):', safeguardErr);
        }

        setRestoreProgress(100);
        const restoredMsg = t('auto_selected_categories_restored');
        // R20-fix3 (army16 P3-6): dropped oversized student photos
        // are surfaced, never silent.
        const droppedAvatars = selectedRestoreCategories.includes('students')
          ? (validation.droppedAvatarCount || 0)
          : 0;
        const avatarWarning = droppedAvatars > 0
          ? _t(
              `\n⚠️ ${droppedAvatars} صورة طالب كانت كبيرة جداً ولم تتم استعادتها.`,
              `\n⚠️ ${droppedAvatars} student photo(s) were too large to restore and were dropped.`,
              `\n⚠️ ${droppedAvatars} Schülerfoto(s) waren zu groß und wurden nicht wiederhergestellt.`
            )
          : '';
        setRestoreSuccessMsg(
          (skippedRestoreSections.length > 0
            ? _t(
                `${restoredMsg}\n⚠️ لم تتم استعادة الأقسام التالية لأن فئتها غير محددة: ${skippedRestoreSections.join('، ')}.`,
                `${restoredMsg}\n⚠️ The following sections were not restored because their category was not selected: ${skippedRestoreSections.join(', ')}.`,
                `${restoredMsg}\n⚠️ Folgende Abschnitte wurden nicht wiederhergestellt, weil ihre Kategorie nicht ausgewählt war: ${skippedRestoreSections.join(', ')}.`
              )
            : restoredMsg) + avatarWarning
        );

        // Log into history
        const newLog: RestoreHistoryEntry = {
          id: 'hist_' + Date.now(),
          timestamp: new Date().toISOString(),
          backupName: restoreFileName || 'Imported_Backup.json',
          mode: restoreMode,
          categories: selectedRestoreCategories,
          status: 'success',
          totalRecordsAdded: analysis.impact.addStudents + analysis.impact.addGroups + analysis.impact.addLessons + analysis.impact.addPayments,
          totalRecordsUpdated: analysis.impact.updateStudents + analysis.impact.updateGroups + analysis.impact.updateLessons + analysis.impact.updatePayments
        };

          const updatedLogs = [newLog, ...historyLogs];
          logRestoreHistory(updatedLogs, setRestoreSuccessMsg);
        } catch (commitErr: any) {
          if (startedAdvancedCommit) {
            // M10: every failed rollback write used to be swallowed
            // (.catch(() => {})) and the original error rethrown, so the
            // user saw "restore failed" while the data was a mix of
            // restored + half-rolled-back. Record each failed section and
            // surface it in the error instead.
            const tracker = createRollbackFailureTracker();
            if (currentSnapshot.students) { setStudents(currentSnapshot.students); await tracker.attempt('students', () => storage.setItem('dl_students', currentSnapshot.students)); }
            if (currentSnapshot.groups) { const eg = englishizeGroupNames(currentSnapshot.groups, currentSnapshot.students || []).groups; setGroups(eg); await tracker.attempt('groups', () => storage.setItem('dl_groups', eg)); }
            if (currentSnapshot.lessons) { await tracker.attempt('lessons', () => updateFullLessonsStorage(() => currentSnapshot.lessons)); }
            if (currentSnapshot.payments) { await tracker.attempt('payments', () => updateFullPaymentsStorage(() => currentSnapshot.payments)); }
            if (currentSnapshot.profile) { setProfile(currentSnapshot.profile); await tracker.attempt('profile', () => storage.setItem('dl_profile', currentSnapshot.profile)); }
            if (currentSnapshot.todos) { setTodos(currentSnapshot.todos); await tracker.attempt('todos', () => storage.setItem('dl_quick_todos', currentSnapshot.todos)); }
            if (currentSnapshot.certificates) { setCertificates(currentSnapshot.certificates); await tracker.attempt('certificates', () => storage.setItem('dl_certificates', currentSnapshot.certificates)); }
            if (currentSnapshot.schoolNotes) { setSchoolNotes(currentSnapshot.schoolNotes); await tracker.attempt('schoolNotes', () => storage.setItem('dl_school_notes', currentSnapshot.schoolNotes)); }
            if (currentSnapshot.notifications) { setNotifications(currentSnapshot.notifications); await tracker.attempt('notifications', () => storage.setItem('dl_notifications', currentSnapshot.notifications)); }
            if (currentSnapshot.notificationSettings) { setNotificationSettings(currentSnapshot.notificationSettings); await tracker.attempt('notificationSettings', () => storage.setItem('dl_notification_settings', currentSnapshot.notificationSettings)); }
            if (currentSnapshot.inspirationSettings) { setInspirationSettings(currentSnapshot.inspirationSettings); await tracker.attempt('inspirationSettings', () => storage.setItem('dl_inspiration_settings', currentSnapshot.inspirationSettings)); }
            if (currentSnapshot.inspirationMessages) { setInspirationMessages(currentSnapshot.inspirationMessages); await tracker.attempt('inspirationMessages', () => storage.setItem('dl_inspiration_messages', currentSnapshot.inspirationMessages)); }
            if (currentSnapshot.hodStudents) { setHodStudents(currentSnapshot.hodStudents); await tracker.attempt('hodStudents', () => storage.setItem('hod_german_students', currentSnapshot.hodStudents)); }
            if (currentSnapshot.hodComplaints) { setHodComplaints(currentSnapshot.hodComplaints); await tracker.attempt('hodComplaints', () => storage.setItem('hod_complaints', currentSnapshot.hodComplaints)); }
            if (currentSnapshot.hodActionPlans) { setHodActionPlans(currentSnapshot.hodActionPlans); await tracker.attempt('hodActionPlans', () => storage.setItem('hod_student_action_plans', currentSnapshot.hodActionPlans)); }
            if (currentSnapshot.hodVisits) { setHodVisits(currentSnapshot.hodVisits); await tracker.attempt('hodVisits', () => storage.setItem('hod_visit_records', currentSnapshot.hodVisits)); }
            if (currentSnapshot.financeAccounts) { const rbAcc = recalculateAllAccountBalances(currentSnapshot.financeAccounts, currentSnapshot.financeTransactions || financeTransactions); setFinanceAccounts(rbAcc); await tracker.attempt('financeAccounts', () => storage.setItem('dl_finance_accounts', rbAcc)); }
            if (currentSnapshot.financeCategories) { setFinanceCategories(currentSnapshot.financeCategories); await tracker.attempt('financeCategories', () => storage.setItem('dl_finance_categories', currentSnapshot.financeCategories)); }
            if (currentSnapshot.financeTransactions) { setFinanceTransactions(currentSnapshot.financeTransactions); await tracker.attempt('financeTransactions', () => storage.setItem('dl_finance_transactions', currentSnapshot.financeTransactions)); }
            if (currentSnapshot.financeRecurring) { setFinanceRecurring(currentSnapshot.financeRecurring); await tracker.attempt('financeRecurring', () => storage.setItem('dl_finance_recurring', currentSnapshot.financeRecurring)); }
            if (currentSnapshot.financeInstallments) { setFinanceInstallments(currentSnapshot.financeInstallments); await tracker.attempt('financeInstallments', () => storage.setItem('dl_finance_installments', currentSnapshot.financeInstallments)); }
            if (currentSnapshot.lernstudioSets) { setLernstudioSets(currentSnapshot.lernstudioSets); await tracker.attempt('lernstudioSets', () => storage.setItem('dl_lernstudio_sets', currentSnapshot.lernstudioSets)); }
            // P1-12: restore the delete tombstones too, or the failed restore
            // leaves the teacher's deletes forgotten and the records come
            // back via P2P.
            if (currentSnapshot.recentlyDeleted) { setRecentlyDeleted(currentSnapshot.recentlyDeleted); await tracker.attempt('recentlyDeleted', () => storage.setItem('dl_recently_deleted', currentSnapshot.recentlyDeleted)); }
            // R20-sync10: rollback must also revert every F7 section the
            // commit writes (homework, finance notifications, Zoom/Grain,
            // dismissed, pruned, backgrounds, theme/nav, session) plus
            // picker names + dispatched markers — the old list left the
            // restored mix in place after a "rolled back" restore.
            if (currentSnapshot.homeworkAssignments) { writeLocalAssignmentsForScope(currentSnapshot.homeworkAssignments); await tracker.attempt('homeworkAssignments', () => storage.setItem(getAssignmentsStorageKey(), currentSnapshot.homeworkAssignments)); }
            if (currentSnapshot.homeworkSubmissions) { writeLocalSubmissionsForScope(currentSnapshot.homeworkSubmissions); await tracker.attempt('homeworkSubmissions', () => storage.setItem(getSubmissionsStorageKey(), currentSnapshot.homeworkSubmissions)); }
            if (currentSnapshot.financeNotifications) { setFinanceNotifications(currentSnapshot.financeNotifications); await tracker.attempt('financeNotifications', () => storage.setItem('dl_finance_notifications', currentSnapshot.financeNotifications)); }
            if (currentSnapshot.zoomMeetingRecords) { setZoomMeetingRecords(currentSnapshot.zoomMeetingRecords); await tracker.attempt('zoomMeetingRecords', () => storage.setItem('glueck_zoom_meeting_records_v1', currentSnapshot.zoomMeetingRecords)); }
            if (currentSnapshot.zoomMeetingHistory) { setZoomMeetingHistory(currentSnapshot.zoomMeetingHistory); await tracker.attempt('zoomMeetingHistory', () => storage.setItem('glueck_zoom_meeting_history_v1', currentSnapshot.zoomMeetingHistory)); }
            if (currentSnapshot.grainRecordingMatches) { setGrainRecordingMatches(currentSnapshot.grainRecordingMatches); await tracker.attempt('grainRecordingMatches', () => storage.setItem('glueck_grain_recording_matches_v1', currentSnapshot.grainRecordingMatches)); }
            if (currentSnapshot.groupWeeklySessions) { setGroupWeeklySessions(currentSnapshot.groupWeeklySessions); await tracker.attempt('groupWeeklySessions', () => storage.setItem('glueck_group_weekly_sessions_v1', currentSnapshot.groupWeeklySessions)); }
            if (currentSnapshot.grainGroupLearningRecords) { await tracker.attempt('grainGroupLearningRecords', async () => { saveGrainGroupLearningRecords(currentSnapshot.grainGroupLearningRecords!); }); }
            if (currentSnapshot.dismissedDashboardLessons) { setDismissedDashboardLessonIds(currentSnapshot.dismissedDashboardLessons); await tracker.attempt('dismissedDashboardLessons', () => storage.setItem('dl_dismissed_dashboard_lessons', currentSnapshot.dismissedDashboardLessons)); }
            if (currentSnapshot.prunedLessonIds) { setPrunedLessonIds(currentSnapshot.prunedLessonIds); await tracker.attempt('prunedLessonIds', () => storage.setItem('dl_pruned_lesson_ids', currentSnapshot.prunedLessonIds)); }
            if (currentSnapshot.customAiBackgrounds) { setCustomAiBackgrounds(currentSnapshot.customAiBackgrounds); await tracker.attempt('customAiBackgrounds', () => storage.setItem('dl_custom_ai_backgrounds', currentSnapshot.customAiBackgrounds)); }
            if (currentSnapshot.theme) setTheme(currentSnapshot.theme);
            if (currentSnapshot.accentColor) setAccentColor(currentSnapshot.accentColor);
            if (currentSnapshot.reportLanguage) setReportLanguage(currentSnapshot.reportLanguage);
            if (currentSnapshot.mobileBottomNavOrder) setBottomNavOrder(currentSnapshot.mobileBottomNavOrder);
            if (currentSnapshot.sidebarNavOrder) setSidebarNavOrder(currentSnapshot.sidebarNavOrder);
            if (currentSnapshot.activeLessonSessionState) {
              const snapSession = currentSnapshot.activeLessonSessionState;
              await tracker.attempt('activeLessonSession', async () => {
                if (snapSession.session) {
                  setActiveLessonSession(snapSession.session);
                  await storage.setItem('dl_active_lesson_session', snapSession.session);
                } else {
                  setActiveLessonSession(null);
                  await storage.removeItem('dl_active_lesson_session');
                }
                await storage.setItem('dl_active_lesson_session_updated_at', snapSession.updatedAt);
              });
            }
            await tracker.attempt('pickerNames/dispatchedSentState', async () => { restorePickerAndDispatchedExact(currentSnapshot); });
            await tracker.attempt('localState', async () => {
              const failed = restoreBackupLocalStateExact(currentSnapshot.localState);
              if (failed.length > 0) throw new Error(`localState rollback failed: ${failed.join(', ')}`);
            });
            bumpExternalDataVersion();
            if (tracker.failedSections.length > 0) {
              throw new Error(formatPartialRollbackMessage(tracker.failedSections));
            }
          }
          throw commitErr;
        }
      } catch (err: any) {
        console.error('Restore error', err);
        setRestoreSuccessMsg(`❌ Restore failed: ${err.message}`);
      } finally {
        setIsRestoring(false);
      }
    })();
  };

  // Rollback Action
  const handleUndoLastRestore = async () => {
    if (rollbackBusyRef.current) return;
    rollbackBusyRef.current = true;
    // R13-49: undo stayed armed after use — a second tap re-applied
    // the same snapshot and wiped every edit made since the undo, with
    // no confirmation. Confirm first; a successful undo disarms below.
    let confirmed = false;
    try {
      confirmed = await inAppConfirm(_t(
        'التراجع هيستبدل بياناتك الحالية بالنسخة اللي قبل آخر استعادة. متأكد؟',
        'Undo will replace your current data with the snapshot from before the last restore. Continue?',
        'Rückgängig ersetzt Ihre aktuellen Daten durch den Stand vor der letzten Wiederherstellung. Fortfahren?'
      ));
    } catch {
      confirmed = false;
    }
    if (!confirmed) {
      rollbackBusyRef.current = false;
      return;
    }
    try {
      await runSyncMergeExclusive(() => handleUndoLastRestoreLocked());
    } finally {
      rollbackBusyRef.current = false;
    }
  };
  const handleUndoLastRestoreLocked = async () => {
    setIsRollingBack(true);
    await (async () => {
      try {
        // H3: read the authoritative IndexedDB copy FIRST — the old code
        // read the localStorage copy first, and that write routinely throws
        // quota for a full dataset, so undo could restore an OLDER dataset
        // while claiming success.
        const rp = await loadRestorePointSnapshot();
        if (!rp) {
          console.error('Rollback failed: no valid restore point snapshot found.');
          const errMsg = _t(
            '❌ تعذر استرجاع نقطة الاستعادة السابقة (البيانات غير موجودة أو تالفة).',
            '❌ Failed to load previous restore point snapshot.',
            '❌ Wiederherstellungspunkt konnte nicht geladen werden.'
          );
          setSimpleErrorMsg(errMsg);
          setRestoreSuccessMsg(errMsg);
          setIsRollingBack(false);
          return;
        }
        // M10: record every section whose rollback write fails instead of
        // letting one failure abort the undo silently — and tell the user
        // which sections are mixed instead of claiming success.
        const tracker = createRollbackFailureTracker();
        if (rp.students) {
          setStudents(rp.students);
          await tracker.attempt('students', () => storage.setItem('dl_students', rp.students));
        }
        if (rp.groups) {
          const eg = englishizeGroupNames(rp.groups, rp.students || []).groups;
          setGroups(eg);
          await tracker.attempt('groups', () => storage.setItem('dl_groups', eg));
        }
        if (rp.lessons) {
          await tracker.attempt('lessons', () => updateFullLessonsStorage(() => rp.lessons));
        }
        if (rp.payments) {
          await tracker.attempt('payments', () => updateFullPaymentsStorage(() => rp.payments));
        }
        if (rp.notifications) {
          setNotifications(rp.notifications);
          await tracker.attempt('notifications', () => storage.setItem('dl_notifications', rp.notifications));
        }
        if (rp.certificates) {
          setCertificates(rp.certificates);
          await tracker.attempt('certificates', () => storage.setItem('dl_certificates', rp.certificates));
        }
        if (rp.schoolNotes) {
          setSchoolNotes(rp.schoolNotes);
          await tracker.attempt('schoolNotes', () => storage.setItem('dl_school_notes', rp.schoolNotes));
        }
        if (rp.profile) {
          setProfile(rp.profile);
          await tracker.attempt('profile', () => storage.setItem('dl_profile', rp.profile));
        }
        if (rp.todos) {
          setTodos(rp.todos);
          await tracker.attempt('todos', () => storage.setItem('dl_quick_todos', rp.todos));
        }
        if (rp.notificationSettings) {
          setNotificationSettings(rp.notificationSettings);
          await tracker.attempt('notificationSettings', () => storage.setItem('dl_notification_settings', rp.notificationSettings));
        }
        if (rp.inspirationSettings) {
          setInspirationSettings(rp.inspirationSettings);
          await tracker.attempt('inspirationSettings', () => storage.setItem('dl_inspiration_settings', rp.inspirationSettings));
        }
        if (rp.inspirationMessages) {
          setInspirationMessages(rp.inspirationMessages);
          await tracker.attempt('inspirationMessages', () => storage.setItem('dl_inspiration_messages', rp.inspirationMessages));
        }
        if (rp.hodStudents) {
          setHodStudents(rp.hodStudents);
          await tracker.attempt('hodStudents', () => storage.setItem('hod_german_students', rp.hodStudents));
        }
        if (rp.hodComplaints) {
          setHodComplaints(rp.hodComplaints);
          await tracker.attempt('hodComplaints', () => storage.setItem('hod_complaints', rp.hodComplaints));
        }
        if (rp.hodActionPlans) {
          setHodActionPlans(rp.hodActionPlans);
          await tracker.attempt('hodActionPlans', () => storage.setItem('hod_student_action_plans', rp.hodActionPlans));
        }
        if (rp.hodVisits) {
          setHodVisits(rp.hodVisits);
          await tracker.attempt('hodVisits', () => storage.setItem('hod_visit_records', rp.hodVisits));
        }
        if (rp.financeAccounts) {
          const rpAcc = recalculateAllAccountBalances(rp.financeAccounts, rp.financeTransactions || financeTransactions);
          setFinanceAccounts(rpAcc);
          await tracker.attempt('financeAccounts', () => storage.setItem('dl_finance_accounts', rpAcc));
        }
        if (rp.financeCategories) {
          setFinanceCategories(rp.financeCategories);
          await tracker.attempt('financeCategories', () => storage.setItem('dl_finance_categories', rp.financeCategories));
        }
        if (rp.financeTransactions) {
          setFinanceTransactions(rp.financeTransactions);
          await tracker.attempt('financeTransactions', () => storage.setItem('dl_finance_transactions', rp.financeTransactions));
        }
        if (rp.financeRecurring) {
          setFinanceRecurring(rp.financeRecurring);
          await tracker.attempt('financeRecurring', () => storage.setItem('dl_finance_recurring', rp.financeRecurring));
        }
        if (rp.financeInstallments) {
          setFinanceInstallments(rp.financeInstallments);
          await tracker.attempt('financeInstallments', () => storage.setItem('dl_finance_installments', rp.financeInstallments));
        }
        if (rp.lernstudioSets) {
          setLernstudioSets(rp.lernstudioSets);
          await tracker.attempt('lernstudioSets', () => storage.setItem('dl_lernstudio_sets', rp.lernstudioSets));
        }
        // P1-12: the restore point remembers the delete tombstones — restore
        // them too, or a deleted record comes back via P2P after the undo.
        if (rp.recentlyDeleted) {
          setRecentlyDeleted(rp.recentlyDeleted);
          await tracker.attempt('recentlyDeleted', () => storage.setItem('dl_recently_deleted', rp.recentlyDeleted));
        }
        // F7 (fourth-pass review 2026-12-07): the advanced restore now
        // changes these sections too, so the undo must put them back.
        if (rp.homeworkAssignments) {
          writeLocalAssignmentsForScope(rp.homeworkAssignments);
          await tracker.attempt('homeworkAssignments', () => storage.setItem(getAssignmentsStorageKey(), rp.homeworkAssignments));
        }
        if (rp.homeworkSubmissions) {
          writeLocalSubmissionsForScope(rp.homeworkSubmissions);
          await tracker.attempt('homeworkSubmissions', () => storage.setItem(getSubmissionsStorageKey(), rp.homeworkSubmissions));
        }
        if (rp.financeNotifications) {
          setFinanceNotifications(rp.financeNotifications);
          await tracker.attempt('financeNotifications', () => storage.setItem('dl_finance_notifications', rp.financeNotifications));
        }
        if (rp.zoomMeetingRecords) {
          setZoomMeetingRecords(rp.zoomMeetingRecords);
          await tracker.attempt('zoomMeetingRecords', () => storage.setItem('glueck_zoom_meeting_records_v1', rp.zoomMeetingRecords));
        }
        if (rp.zoomMeetingHistory) {
          setZoomMeetingHistory(rp.zoomMeetingHistory);
          await tracker.attempt('zoomMeetingHistory', () => storage.setItem('glueck_zoom_meeting_history_v1', rp.zoomMeetingHistory));
        }
        if (rp.grainRecordingMatches) {
          setGrainRecordingMatches(rp.grainRecordingMatches);
          await tracker.attempt('grainRecordingMatches', () => storage.setItem('glueck_grain_recording_matches_v1', rp.grainRecordingMatches));
        }
        if (rp.groupWeeklySessions) {
          setGroupWeeklySessions(rp.groupWeeklySessions);
          await tracker.attempt('groupWeeklySessions', () => storage.setItem('glueck_group_weekly_sessions_v1', rp.groupWeeklySessions));
        }
        if (rp.grainGroupLearningRecords) {
          await tracker.attempt('grainGroupLearningRecords', async () => {
            saveGrainGroupLearningRecords(rp.grainGroupLearningRecords!);
          });
        }
        if (rp.dismissedDashboardLessons) {
          setDismissedDashboardLessonIds(rp.dismissedDashboardLessons);
          await tracker.attempt('dismissedDashboardLessons', () => storage.setItem('dl_dismissed_dashboard_lessons', rp.dismissedDashboardLessons));
        }
        if (rp.prunedLessonIds) {
          setPrunedLessonIds(rp.prunedLessonIds);
          await tracker.attempt('prunedLessonIds', () => storage.setItem('dl_pruned_lesson_ids', rp.prunedLessonIds));
        }
        if (rp.customAiBackgrounds) {
          setCustomAiBackgrounds(rp.customAiBackgrounds);
          await tracker.attempt('customAiBackgrounds', () => storage.setItem('dl_custom_ai_backgrounds', rp.customAiBackgrounds));
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('gluck-ai-backgrounds-updated'));
          }
        }
        // R20-sync10: picker names + dispatched markers revert too.
        await tracker.attempt('pickerNames/dispatchedSentState', async () => { restorePickerAndDispatchedExact(rp); });
        // Team25: worship/Boody state reverts exactly too.
        await tracker.attempt('localState', async () => {
          const failed = restoreBackupLocalStateExact(rp.localState);
          if (failed.length > 0) throw new Error(`localState undo failed: ${failed.join(', ')}`);
        });
        if (rp.theme) setTheme(rp.theme);
        if (rp.accentColor) setAccentColor(rp.accentColor);
        if (rp.reportLanguage) setReportLanguage(rp.reportLanguage);
        if (rp.mobileBottomNavOrder) setBottomNavOrder(rp.mobileBottomNavOrder);
        if (rp.sidebarNavOrder) setSidebarNavOrder(rp.sidebarNavOrder);
        if (rp.activeLessonSessionState) {
          if (rp.activeLessonSessionState.session) {
            setActiveLessonSession(rp.activeLessonSessionState.session);
            await tracker.attempt('activeLessonSession', () => storage.setItem('dl_active_lesson_session', rp.activeLessonSessionState!.session));
          } else {
            setActiveLessonSession(null);
            await tracker.attempt('activeLessonSession', () => storage.removeItem('dl_active_lesson_session'));
          }
          await tracker.attempt('activeLessonSessionUpdatedAt', () => storage.setItem('dl_active_lesson_session_updated_at', rp.activeLessonSessionState!.updatedAt));
        }

        bumpExternalDataVersion();

        if (tracker.failedSections.length > 0) {
          // Partial undo: do NOT claim success and do NOT log a rollback —
          // the user must know which sections are mixed.
          const partialMsg = formatPartialRollbackMessage(tracker.failedSections);
          setSimpleErrorMsg(partialMsg);
          setRestoreSuccessMsg(partialMsg);
          return;
        }

        // R13-49: disarm — the restore point is consumed. (Partial
        // undo above returns earlier and stays armed for a retry.)
        try { await storage.removeItem('dl_restore_point_snapshot'); } catch {}
        try { localStorage.removeItem('dl_restore_point_snapshot'); } catch {}
        setHasRestorePoint(false);
        setRestoreSuccessMsg(t('auto_rollback_successful_restore'));

        // Log rollback
        const newLog: RestoreHistoryEntry = {
          id: 'roll_' + Date.now(),
          timestamp: new Date().toISOString(),
          backupName: 'Undo Last Restore (Rollback)',
          mode: 'smart',
          categories: ALL_BACKUP_CATEGORIES.map(c => c.id),
          status: 'rolled_back',
          totalRecordsAdded: 0,
          totalRecordsUpdated: 0,
          notes: 'User performed 1-click rollback to restore point'
        };

        const updatedLogs = [newLog, ...historyLogs];
        logRestoreHistory(updatedLogs, setRestoreSuccessMsg);

      } catch (e) {
        // M10: the old catch only did console.error — the spinner stopped
        // with no user-facing message at all.
        console.error('Rollback error', e);
        const errMsg = _t(
          '❌ تعذّر التراجع عن آخر استعادة — لم يتغيّر شيء، أعد المحاولة.',
          '❌ Failed to undo the last restore — nothing was changed, please retry.',
          '❌ Rückgängig fehlgeschlagen — nichts wurde geändert.'
        );
        setSimpleErrorMsg(errMsg);
        setRestoreSuccessMsg(errMsg);
      } finally {
        setIsRollingBack(false);
      }
    })();
  };

  return (
    <div className="space-y-3.5" id="smart-backup-center-root">
      {/* Pass10 P3-4: persistent banner live regions */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{simpleSuccessAnnounce ?? ''}</div>
      <div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only">{simpleErrorAnnounce ?? ''}</div>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{exportAnnounce ?? ''}</div>
      <div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only">{exportErrorAnnounce ?? ''}</div>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{restoreAnnounce ?? ''}</div>
      <div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only">{restoreErrorAnnounce ?? ''}</div>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{autoAnnounce ?? ''}</div>
      <div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only">{autoErrorAnnounce ?? ''}</div>
      {/* Google Account Full Cloud Sync Panel */}
      <GoogleCloudSyncCard />

      {/* Smart Data Cleanup — hidden behind Boody, collapsed fallback */}
      {isRedundantScreenHidden('smart_data_cleanup') ? (
        <details className="rounded-xl border border-surface-border bg-surface/60 px-3 py-2">
          <summary className="cursor-pointer text-xs font-bold text-text-muted min-h-[44px] flex items-center">{_t('تنضيف البيانات (احتياطي)', 'Data cleanup (fallback)', 'Datenbereinigung (Fallback)')}</summary>
          <SmartDataCleanupCard />
        </details>
      ) : (
        <SmartDataCleanupCard />
      )}

      {/* Action / Tab Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
        {/* Tab Switcher */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 p-1 gap-1.5 bg-surface-hover border border-surface-border/80 rounded-xl w-full">
          <button
            type="button"
            onClick={() => setActiveTab('simple')}
            className={`py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 text-center cursor-pointer ${
              activeTab === 'simple'
                ? 'bg-primary text-white shadow-2xs'
                : 'text-text-muted hover:text-text-main hover:bg-surface'
            }`}
          >
            <Sparkles className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'simple' ? 'text-amber-300' : 'text-amber-500'}`} />
            <span className="truncate">{t('auto_1_tap_backup')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('backup')}
            className={`py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 text-center cursor-pointer ${
              activeTab === 'backup'
                ? 'bg-primary text-white shadow-2xs'
                : 'text-text-muted hover:text-text-main hover:bg-surface'
            }`}
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t('auto_custom_export')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('restore')}
            className={`py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 text-center cursor-pointer ${
              activeTab === 'restore'
                ? 'bg-primary text-white shadow-2xs'
                : 'text-text-muted hover:text-text-main hover:bg-surface'
            }`}
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t('auto_custom_restore')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('auto_settings')}
            className={`py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 text-center cursor-pointer ${
              activeTab === 'auto_settings'
                ? 'bg-primary text-white shadow-2xs'
                : 'text-text-muted hover:text-text-main hover:bg-surface'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t('auto_auto_backups')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`col-span-2 sm:col-span-1 py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 text-center cursor-pointer ${
              activeTab === 'history'
                ? 'bg-primary text-white shadow-2xs'
                : 'text-text-muted hover:text-text-main hover:bg-surface'
            }`}
          >
            <History className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t('auto_restore_history')}</span>
          </button>
        </div>

        {/* Rollback button if restore point exists */}
        {hasRestorePoint && (
          <button
            type="button"
            onClick={handleUndoLastRestore}
            aria-disabled={isRollingBack}
            className={`min-h-[44px] px-3 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-2xs shrink-0 active:scale-95 ${isRollingBack ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            title={t('auto_undo_last_restore')}
          >
            <RotateCcw className={`w-3.5 h-3.5 ${isRollingBack ? 'animate-spin' : ''}`} />
            <span>{t('auto_undo_last_restore_18')}</span>
          </button>
        )}
      </div>

      {/* Feedback Banner */}
      {exportStatusMsg && (
        <div className={`p-3 rounded-xl text-xs font-bold border flex items-center justify-between gap-2 animate-scale-up ${
          exportStatusMsg.includes('✓') 
            ? 'bg-primary-soft text-primary border-primary-border dark:bg-primary-soft dark:text-primary'
            : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
        }`}>
          <span>{exportStatusMsg}</span>
          <button type="button" data-toast-close onClick={() => setExportStatusMsg(null)} aria-label={_t('إغلاق', 'Close', 'Schließen')} className="text-text-muted hover:text-text-main cursor-pointer min-w-[44px] min-h-[44px] inline-flex items-center justify-center shrink-0"><X className="w-4 h-4" /></button>
        </div>
      )}

      {restoreSuccessMsg && (
        <div className={`p-3 rounded-xl text-xs font-bold border flex items-center justify-between gap-2 animate-scale-up ${
          restoreSuccessMsg.includes('✓') 
            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
            : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
        }`}>
          <span>{restoreSuccessMsg}</span>
          <button type="button" data-toast-close onClick={() => setRestoreSuccessMsg(null)} aria-label={_t('إغلاق', 'Close', 'Schließen')} className="text-text-muted hover:text-text-main cursor-pointer min-w-[44px] min-h-[44px] inline-flex items-center justify-center shrink-0"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* ==========================================
          TAB 0: SIMPLE 1-TAP BACKUP & RESTORE
      ========================================== */}
      {activeTab === 'simple' && (
        <div className="space-y-3 animate-fade-in">
          {/* Simple Tab Feedbacks */}
          {simpleSuccessMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-xs font-bold flex items-center justify-between gap-2 animate-scale-up">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{simpleSuccessMsg}</span>
              </span>
              <button type="button" data-toast-close onClick={() => setSimpleSuccessMsg(null)} aria-label={_t('إغلاق', 'Close', 'Schließen')} className="text-text-muted hover:text-text-main cursor-pointer min-w-[44px] min-h-[44px] inline-flex items-center justify-center shrink-0"><X className="w-4 h-4" /></button>
            </div>
          )}

          {simpleErrorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-xs font-bold flex items-center justify-between gap-2 animate-scale-up">
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                <span>{simpleErrorMsg}</span>
              </span>
              <button type="button" data-toast-close onClick={() => setSimpleErrorMsg(null)} aria-label={_t('إغلاق', 'Close', 'Schließen')} className="text-text-muted hover:text-text-main cursor-pointer min-w-[44px] min-h-[44px] inline-flex items-center justify-center shrink-0"><X className="w-4 h-4" /></button>
            </div>
          )}

          <input
            type="file"
            accept=".json"
            ref={simpleFileInputRef}
            onChange={handleSimpleRestoreUpload}
            className="hidden"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {/* Backup Button */}
            <button
              type="button"
              onClick={handleSimpleBackup}
              aria-disabled={isSimpleExporting}
              className={`py-3 px-4 rounded-xl text-white text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-2xs active:scale-98 ${isSimpleExporting ? 'bg-slate-300 dark:bg-slate-800 opacity-50 cursor-not-allowed' : 'bg-primary hover:bg-primary-hover cursor-pointer'}`}
            >
              {isSimpleExporting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{t('auto_saving_and_sharing')}</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>{_t('حفظ نسخة احتياطية', 'Backup Data', 'Datensicherung')}</span>
                </>
              )}
            </button>

            {/* Restore Button */}
            <button
              type="button"
              onClick={() => { if (!isSimpleRestoring) simpleFileInputRef.current?.click(); }}
              aria-disabled={isSimpleRestoring}
              className={`py-3 px-4 rounded-xl bg-surface hover:bg-surface-hover border border-surface-border text-text-main text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-2xs active:scale-98 ${isSimpleRestoring ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              {isSimpleRestoring ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{t('auto_restoring_all_data')}</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4 text-primary" />
                  <span>{_t('استعادة نسخة احتياطية', 'Restore Data', 'Wiederherstellen')}</span>
                </>
              )}
            </button>
          </div>

          {/* Textbook Page Images Bundle Transfer (.glueck-pages.json) */}
          <div className="p-3 rounded-xl bg-surface-hover/70 border border-surface-border space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-text-main">
                  {_t(
                    'صور صفحات الكتب (ملفات القواعد المستخرجة)',
                    'Textbook Page Images (.glueck-pages.json)',
                    'Lehrbuch-Seitenbilder (.glueck-pages.json)'
                  )}
                </p>
                <p className="text-[11px] text-text-muted leading-relaxed">
                  {_t(
                    'النسخة الاحتياطية JSON تبقى خفيفة وتحتوي على مراجع الصور فقط. تُنقل الصور تلقائياً عبر مزامنة P2P، أو يمكنك تصديرها/استيرادها يدوياً هنا.',
                    'JSON backups remain lightweight (image references only). Textbook images sync via P2P or can be exported/imported manually here.',
                    'JSON-Backups bleiben schlank. Seitenbilder werden per P2P übertragen oder können hier manuell exportiert/importiert werden.'
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  aria-disabled={isPageBundleBusy}
                  onClick={async () => {
                    if (pageBundleBusyRef.current) return;
                    pageBundleBusyRef.current = true;
                    setIsPageBundleBusy(true);
                    setSimpleSuccessMsg(null);
                    setSimpleErrorMsg(null);
                    try {
                      const bundle = await exportPageImagesBundle();
                      if (bundle.images.length === 0) {
                        setSimpleErrorMsg(
                          _t(
                            'لا توجد صور صفحات مخزّنة محلياً على هذا الجهاز للتصدير.',
                            'No locally stored textbook page images to export.',
                            'Keine lokalen Seitenbilder vorhanden.'
                          )
                        );
                        return;
                      }
                      // Compact only: pretty-printing can push the file past the
                      // import char cap and make it unrestorable (pass5 core #2).
                      const jsonStr = serializePageImagesBundle(bundle);
                      const fileName = `Glueck_Page_Images_${formatLocalDate()}.glueck-pages.json`;
                      const blob = new Blob([jsonStr], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = fileName;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      URL.revokeObjectURL(url);
                      setSimpleSuccessMsg(
                        _t(
                          `تم تصدير ${bundle.images.length} صورة صفحة كتاب بنجاح.`,
                          `Exported ${bundle.images.length} textbook page image(s).`,
                          `${bundle.images.length} Lehrbuch-Seitenbilder exportiert.`
                        )
                      );
                    } catch (err: any) {
                      // Pass5 core #2: honest, localized refusal — never
                      // write a bundle import would reject wholesale.
                      if (err instanceof PageImagesBundleExportError && err.code === 'too_many_images') {
                        setSimpleErrorMsg(_t(
                          `لم يتم التصدير: لديك ${err.imageCount} صورة صفحة، والملف الواحد يستوعب ${MAX_PAGE_IMAGES_PER_BUNDLE} صورة كحد أقصى عند الاستيراد. انقل الصور عبر مزامنة P2P بدلاً من ذلك.`,
                          `Export refused: you have ${err.imageCount} page images, but one file can hold at most ${MAX_PAGE_IMAGES_PER_BUNDLE} on import. Transfer them via P2P sync instead.`,
                          `Export abgelehnt: ${err.imageCount} Seitenbilder vorhanden, eine Datei fasst beim Import höchstens ${MAX_PAGE_IMAGES_PER_BUNDLE}. Bitte stattdessen per P2P-Sync übertragen.`
                        ));
                      } else if (err instanceof PageImagesBundleExportError) {
                        setSimpleErrorMsg(_t(
                          'لم يتم التصدير: حجم صور الصفحات أكبر مما يستوعبه ملف واحد قابل للاستيراد. انقل الصور عبر مزامنة P2P بدلاً من ذلك.',
                          'Export refused: the page images are larger than one importable file can hold. Transfer them via P2P sync instead.',
                          'Export abgelehnt: Die Seitenbilder sind größer, als eine importierbare Datei fassen kann. Bitte stattdessen per P2P-Sync übertragen.'
                        ));
                      } else {
                        setSimpleErrorMsg(err?.message || _t('فشل تصدير حزمة صور الصفحات.', 'Failed to export page images bundle.', 'Export der Seitenbilder fehlgeschlagen.'));
                      }
                    } finally {
                      pageBundleBusyRef.current = false;
                      setIsPageBundleBusy(false);
                    }
                  }}
                  className={`min-h-[44px] px-3 py-1.5 rounded-lg bg-surface border border-surface-border text-text-main hover:border-primary/40 text-[11px] font-bold inline-flex items-center gap-1 ${isPageBundleBusy ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <Download className="w-3.5 h-3.5 text-primary" />
                  <span>{_t('تصدير صور الصفحات', 'Export Pages', 'Seiten exportieren')}</span>
                </button>

                <input
                  type="file"
                  accept=".json,.glueck-pages.json"
                  ref={pageImagesInputRef}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    // Pass6 core #3: size gate BEFORE readAsText — the
                    // import char cap runs only after the whole file is
                    // in memory, so an oversized/wrong file must refuse
                    // here instead of hanging/OOM-ing the WebView.
                    if (!isPageImagesBundleFileSizeValid(file.size)) {
                      setSimpleSuccessMsg(null);
                      setSimpleErrorMsg(_t(
                        `لم يتم الاستيراد: حجم الملف أكبر من الحد الأقصى لحزمة صور الصفحات (${Math.round(MAX_PAGE_IMAGES_BUNDLE_CHARS / (1024 * 1024))} ميجابايت). اختر ملف .glueck-pages.json الصحيح، أو انقل الصور عبر مزامنة P2P.`,
                        `Import refused: the file is larger than the page-images bundle limit (${Math.round(MAX_PAGE_IMAGES_BUNDLE_CHARS / (1024 * 1024))} MB). Pick the correct .glueck-pages.json file, or transfer the images via P2P sync.`,
                        `Import abgelehnt: Die Datei ist größer als das Limit für Seitenbilder-Bundles (${Math.round(MAX_PAGE_IMAGES_BUNDLE_CHARS / (1024 * 1024))} MB). Bitte die richtige .glueck-pages.json-Datei wählen oder die Bilder per P2P-Sync übertragen.`
                      ));
                      return;
                    }
                    if (pageBundleBusyRef.current) return;
                    pageBundleBusyRef.current = true;
                    setIsPageBundleBusy(true);
                    setSimpleSuccessMsg(null);
                    setSimpleErrorMsg(null);
                    const reader = new FileReader();
                    reader.onload = async (evt) => {
                      try {
                        const res = await importPageImagesBundle(String(evt.target?.result || ''));
                        setSimpleSuccessMsg(
                          _t(
                            `تم استيراد ${res.importedCount} صورة (تم تخطي ${res.skippedDuplicates} مكررة)`,
                            `Imported ${res.importedCount} page image(s) (${res.skippedDuplicates} duplicates skipped)`
                          , `${res.importedCount} Seitenbild(er) importiert (${res.skippedDuplicates} Duplikate übersprungen)`)
                        );
                      } catch (err: any) {
                        setSimpleErrorMsg(
                          err?.message || _t('ملف حزمة الصور غير صالح.', 'Invalid page images bundle file.', 'Ungültige Seitenbilder-Datei.')
                        );
                      } finally {
                        pageBundleBusyRef.current = false;
                        setIsPageBundleBusy(false);
                      }
                    };
                    reader.onerror = () => {
                      pageBundleBusyRef.current = false;
                      setIsPageBundleBusy(false);
                      setSimpleErrorMsg(_t(
                        'تعذّرت قراءة ملف حزمة الصور.',
                        'Could not read the page images bundle file.',
                        'Die Seitenbilder-Datei konnte nicht gelesen werden.'
                      ));
                    };
                    reader.readAsText(file);
                  }}
                  className="hidden"
                />

                <button
                  type="button"
                  aria-disabled={isPageBundleBusy}
                  onClick={() => { if (!pageBundleBusyRef.current) pageImagesInputRef.current?.click(); }}
                  className={`min-h-[44px] px-3 py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 text-[11px] font-bold inline-flex items-center gap-1 ${isPageBundleBusy ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{_t('استيراد صور الصفحات', 'Import Pages', 'Seiten importieren')}</span>
                </button>
              </div>
            </div>
          </div>

        </div>
      )}

      {/* ==========================================
          TAB 1: CREATE BACKUP
      ========================================== */}
      {activeTab === 'backup' && (
        <div className="space-y-3 animate-fade-in">
          {/* Quick Actions & State Badge */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-surface border border-surface-border/90 dark:border-surface-border p-2.5 rounded-xl shadow-2xs">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleSelectAll}
                className="min-h-[44px] px-2.5 py-1 rounded-lg bg-primary-soft hover:bg-primary/20 text-primary dark:text-primary text-xs font-bold transition-all flex items-center gap-1 cursor-pointer border border-primary-border/60"
              >
                <CheckSquare className="w-3 h-3" />
                <span>{t('auto_select_all')}</span>
              </button>

              <button
                type="button"
                onClick={handleDeselectAll}
                className="min-h-[44px] px-2.5 py-1 rounded-lg bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-700 text-text-muted text-xs font-bold transition-all flex items-center gap-1 cursor-pointer border border-surface-border/60"
              >
                <Square className="w-3 h-3" />
                <span>{t('auto_deselect_all')}</span>
              </button>
            </div>

            {/* Selection Status Badge */}
            <div className="flex items-center gap-1.5">
              {isFullBackup ? (
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[11px] font-bold flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  <span>{t('auto_full_backup_selected_100')}</span>
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 text-[11px] font-bold flex items-center gap-1">
                  <Sliders className="w-3 h-3" />
                  <span>
                    {t('auto_partial_selection_selectedc', { selected: selectedCategories.length, total: ALL_BACKUP_CATEGORIES.length })}
                  </span>
                </span>
              )}
            </div>
          </div>

          {/* Backup Categories Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {ALL_BACKUP_CATEGORIES.map(category => {
              const isChecked = selectedCategories.includes(category.id);
              return (
                <div
                  key={category.id}
                  role="checkbox"
                  aria-checked={isChecked}
                  aria-label={_t(category.labelAr, category.labelEn, category.labelDe)}
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleCategory(category.id); } }}
                  onClick={() => toggleCategory(category.id)}
                  className={`p-2.5 rounded-xl border transition-all cursor-pointer select-none flex items-start gap-2.5 ${
                    isChecked
                      ? 'bg-primary-soft/40 dark:bg-primary-soft/20 border-primary dark:border-primary shadow-2xs'
                      : 'bg-surface hover:bg-surface-hover border-surface-border opacity-70 hover:opacity-100'
                  }`}
                >
                  <div className={`min-h-[44px] mt-0.5 p-1.5 rounded-lg border shrink-0 transition-colors ${
                    isChecked
                      ? 'bg-primary text-white border-primary'
                      : 'bg-surface-hover text-text-muted border-surface-border'
                  }`}>
                    {renderCategoryIcon(category.icon)}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <h4 className="text-xs font-bold text-text-main truncate">
                        {_t(category.labelAr, category.labelEn, category.labelDe)}
                      </h4>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {}}
                        aria-label={_t(category.labelAr, category.labelEn, category.labelDe)}
                        className="w-5 h-5 rounded text-primary focus:ring-primary cursor-pointer shrink-0"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Backup Information Preview & Summary Card */}
          <div className="bg-surface border border-surface-border/90 dark:border-surface-border p-3.5 rounded-xl shadow-2xs space-y-3">
            <div className="flex items-center justify-between border-b border-surface-border/80 pb-2">
              <div className="flex items-center gap-2">
                <div className={`min-h-[44px] p-1.5 rounded-lg ${isFullBackup ? 'bg-emerald-500 text-white' : 'bg-primary text-white'}`}>
                  <Database className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-text-main">
                    {isFullBackup ? t('auto_full_backup_preview') : t('auto_partial_backup_preview')}
                  </h3>
                </div>
              </div>

              <div className="text-right">
                <span className="text-xs font-bold text-primary font-mono bg-primary-soft px-2.5 py-0.5 rounded-lg border border-primary-border/60">
                  {stats.totalRecords} {t('auto_total_records')}
                </span>
              </div>
            </div>

            {/* Metrics Breakdown */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 text-center text-xs font-bold">
              <div className="p-2 bg-surface-hover rounded-lg border border-surface-border">
                <span className="text-[9px] text-text-muted block uppercase">{t('auto_students')}</span>
                <span className="font-mono text-xs text-text-main font-black">{stats.studentCount}</span>
              </div>
              <div className="p-2 bg-surface-hover rounded-lg border border-surface-border">
                <span className="text-[9px] text-text-muted block uppercase">{t('auto_groups')}</span>
                <span className="font-mono text-xs text-text-main font-black">{stats.groupCount}</span>
              </div>
              <div className="p-2 bg-surface-hover rounded-lg border border-surface-border">
                <span className="text-[9px] text-text-muted block uppercase">{t('auto_attendance')}</span>
                <span className="font-mono text-xs text-text-main font-black">{stats.attendanceCount}</span>
              </div>
              <div className="p-2 bg-surface-hover rounded-lg border border-surface-border">
                <span className="text-[9px] text-text-muted block uppercase">{t('auto_payments')}</span>
                <span className="font-mono text-xs text-text-main font-black">{stats.paymentCount}</span>
              </div>
              <div className="p-2 bg-surface-hover rounded-lg border border-surface-border">
                <span className="text-[9px] text-text-muted block uppercase">{t('auto_homework')}</span>
                <span className="font-mono text-xs text-text-main font-black">{stats.homeworkCount}</span>
              </div>
              <div className="p-2 bg-surface-hover rounded-lg border border-surface-border">
                <span className="text-[9px] text-text-muted block uppercase">{t('auto_estimated_size')}</span>
                <span className="font-mono text-xs text-primary font-black">{stats.estimatedSizeKb} KB</span>
              </div>
              <div className="p-2 bg-surface-hover rounded-lg border border-surface-border col-span-2 sm:col-span-1">
                <span className="text-[9px] text-text-muted block uppercase">{t('auto_estimated_time')}</span>
                <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400 font-black">&lt; 1 sec</span>
              </div>
            </div>

            {/* Security Options Card */}
            <div className="bg-surface-hover border border-surface-border p-2.5 rounded-lg space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-primary" />
                  <span className="text-xs font-bold text-text-main">
                    {t('auto_password_protect_encrypt_bac')}
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enablePassword}
                    onChange={(e) => setEnablePassword(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-8 h-4.5 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all dark:border-slate-600 peer-checked:bg-primary"></div>
                </label>
              </div>

              {enablePassword && (
                <div className="pt-1.5 border-t border-surface-border flex flex-col sm:flex-row items-center gap-2 animate-fade-in">
                  <div className="relative w-full">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t('auto_enter_encryption_password')}
                      className="w-full bg-surface border border-surface-border rounded-lg px-3 py-1.5 min-h-[44px] text-xs text-text-main placeholder-text-muted/60 focus:outline-none focus:ring-1 focus:ring-primary font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? _t('إخفاء كلمة المرور', 'Hide password', 'Passwort verbergen') : _t('إظهار كلمة المرور', 'Show password', 'Passwort anzeigen')}
                      aria-pressed={showPassword}
                      className="absolute left-0 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-text-muted hover:text-text-main text-xs cursor-pointer"
                    >
                      <span aria-hidden="true">{showPassword ? '🙈' : '👁️'}</span>
                    </button>
                  </div>
                  <span className="text-[10px] text-text-muted shrink-0 leading-tight">
                    {t('auto_this_password_will_be_required')}
                  </span>
                </div>
              )}
            </div>

            {/* Export Progress Bar if exporting */}
            {isExporting && (
              <div className="space-y-1 pt-1 animate-fade-in">
                <div className="flex items-center justify-between text-xs font-bold text-text-main">
                  <span>{t('auto_creating_backup_file')}</span>
                  <span>{exportProgress}%</span>
                </div>
                <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                  <div 
                    className="bg-primary h-full transition-all duration-300" 
                    style={{ width: `${exportProgress}%` }} 
                  />
                </div>
              </div>
            )}

            {/* Final Download Trigger Button */}
            <button
              type="button"
              onClick={handleCreateAndDownloadBackup}
              aria-disabled={isExporting || selectedCategories.length === 0}
              className={`w-full bg-primary hover:bg-primary-hover active:scale-[0.99] text-white font-bold py-2.5 px-4 rounded-lg shadow-2xs transition-all flex items-center justify-center gap-1.5 text-xs ${isExporting || selectedCategories.length === 0 ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <Download className="w-4 h-4" />
              <span>
                {isFullBackup 
                  ? t('auto_download_full_backup_json')
                  : t('auto_download_partial_backup_sel', { selected: selectedCategories.length })}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* ==========================================
          TAB 2: RESTORE CENTER
      ========================================== */}
      {activeTab === 'restore' && (
        <div className="space-y-3 animate-fade-in">
          {/* Upload Drop Zone */}
          <div className="bg-surface border-2 border-dashed border-primary/40 hover:border-primary p-4 rounded-xl text-center space-y-2.5 transition-all">
            <div className="p-2 bg-primary-soft rounded-xl w-10 h-10 mx-auto flex items-center justify-center text-primary">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-text-main">
                {t('auto_select_or_drop_backup_file_js')}
              </h3>
            </div>

            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".json"
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="bg-primary hover:bg-primary-hover text-white font-bold text-xs py-2 px-4 rounded-lg shadow-2xs transition-all inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileCode className="w-3.5 h-3.5" />
              <span>{t('auto_browse_json_file')}</span>
            </button>

            {restoreFileName && (
              <div className="pt-1 text-xs font-mono font-bold text-primary flex items-center justify-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                <span>{restoreFileName}</span>
              </div>
            )}
          </div>

          {/* Analysis & Selective Restore Area */}
          {analysis && (
            <div className="bg-surface border border-surface-border/90 dark:border-surface-border p-3.5 rounded-xl shadow-2xs space-y-3 animate-scale-up">
              {/* Encrypted Password Prompt if needed */}
              {analysis.isEncrypted && !analysis.payload?.data && (
                <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg space-y-2">
                  <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-bold text-xs">
                    <Lock className="w-3.5 h-3.5" />
                    <span>{t('auto_this_backup_file_is_password_p')}</span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={decryptPasswordInput}
                      onChange={(e) => setDecryptPasswordInput(e.target.value)}
                      placeholder={t('auto_enter_password_to_unlock')}
                      className="w-full bg-surface border border-surface-border rounded-lg px-2.5 py-1.5 min-h-[44px] text-xs text-text-main font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => tryParseAndAnalyze(restoreFileContent!, decryptPasswordInput)}
                      className="min-h-[44px] px-3 py-1.5 bg-primary text-white font-bold text-xs rounded-lg shrink-0 cursor-pointer"
                    >
                      {t('auto_unlock')}
                    </button>
                  </div>
                </div>
              )}

              {/* Backup Info Header */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-2 border-b border-surface-border">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded bg-primary-soft text-primary font-mono text-[10px] font-bold">
                      v{analysis.version}
                    </span>
                    <span className="text-xs font-bold text-text-main">
                      {fmtDateTime(analysis.timestamp)}
                    </span>
                  </div>
                  <p className="text-[10px] text-text-muted mt-0.5">
                    {t('auto_backup_type_analysis_backup', { type: analysis.backupType })}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 rounded-lg">
                    {t('auto_verified_structure')}
                  </span>
                </div>
              </div>

              {/* Restore Modes Options */}
              <div className="space-y-1.5">
                <h4 className="text-[11px] font-bold uppercase text-text-muted tracking-wider">
                  {t('auto_restore_mode')}
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {/* Smart Restore Mode */}
                  <button
                    type="button"
                    aria-pressed={restoreMode === 'smart'}
                    onClick={() => setRestoreMode('smart')}
                    className={`p-2.5 rounded-lg border transition-all cursor-pointer select-none flex items-center justify-between ${
                      restoreMode === 'smart'
                        ? 'bg-primary-soft/60 border-primary text-text-main shadow-2xs'
                        : 'bg-surface hover:bg-surface-hover border-surface-border opacity-80'
                    }`}
                  >
                    <span className="text-xs font-bold text-primary flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      {t('auto_smart_restore_default')}
                    </span>
                    {restoreMode === 'smart' && <Check className="w-3.5 h-3.5 text-primary" />}
                  </button>

                  {/* Merge Mode */}
                  <button
                    type="button"
                    aria-pressed={restoreMode === 'merge'}
                    onClick={() => setRestoreMode('merge')}
                    className={`p-2.5 rounded-lg border transition-all cursor-pointer select-none flex items-center justify-between ${
                      restoreMode === 'merge'
                        ? 'bg-primary-soft/60 border-primary text-text-main shadow-2xs'
                        : 'bg-surface hover:bg-surface-hover border-surface-border opacity-80'
                    }`}
                  >
                    <span className="text-xs font-bold text-text-main flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-primary" />
                      {t('auto_merge_mode')}
                    </span>
                    {restoreMode === 'merge' && <Check className="w-3.5 h-3.5 text-primary" />}
                  </button>

                  {/* Replace Mode */}
                  <button
                    type="button"
                    aria-pressed={restoreMode === 'replace'}
                    onClick={() => setRestoreMode('replace')}
                    className={`p-2.5 rounded-lg border transition-all cursor-pointer select-none flex items-center justify-between ${
                      restoreMode === 'replace'
                        ? 'bg-rose-500/10 border-rose-500 text-rose-600 dark:text-rose-400 shadow-2xs'
                        : 'bg-surface hover:bg-surface-hover border-surface-border opacity-80'
                    }`}
                  >
                    <span className="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {t('auto_replace_mode')}
                    </span>
                    {restoreMode === 'replace' && <Check className="w-3.5 h-3.5 text-rose-500" />}
                  </button>
                </div>
              </div>

              {/* Selective Categories to Restore */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-bold uppercase text-text-muted tracking-wider">
                    {t('auto_categories_to_restore')}
                  </h4>
                  <button
                    type="button"
                    onClick={() => setSelectedRestoreCategories(analysis.categories)}
                    className="text-[10px] text-primary font-bold hover:underline cursor-pointer"
                  >
                    {t('auto_select_all_available')}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {analysis.categories.map(catId => {
                    const isSel = selectedRestoreCategories.includes(catId);
                    const catObj = ALL_BACKUP_CATEGORIES.find(c => c.id === catId);
                    return (
                      <button
                        key={catId}
                        type="button"
                        onClick={() => {
                          if (isSel) setSelectedRestoreCategories(selectedRestoreCategories.filter(c => c !== catId));
                          else setSelectedRestoreCategories([...selectedRestoreCategories, catId]);
                        }}
                        className={`p-2 rounded-lg border text-xs font-bold transition-all flex items-center justify-between cursor-pointer ${
                          isSel 
                            ? 'bg-primary-soft text-primary border-primary-border' 
                            : 'bg-surface text-text-muted border-surface-border'
                        }`}
                      >
                        <span className="truncate">{catObj ? _t(catObj.labelAr, catObj.labelEn, catObj.labelDe) : catId}</span>
                        {isSel ? <CheckSquare className="w-3.5 h-3.5 shrink-0" /> : <Square className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Restore Impact Report Preview */}
              <div className="bg-surface-hover border border-surface-border p-2.5 rounded-lg space-y-1.5">
                <h4 className="text-xs font-bold text-text-main flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-primary" />
                  <span>{t('auto_restore_impact_report')}</span>
                </h4>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center text-xs">
                  <div className="p-1.5 bg-surface rounded-lg border border-surface-border">
                    <span className="text-[9px] text-text-muted block">{t('auto_records_to_add')}</span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                      +{analysis.impact.addStudents + analysis.impact.addGroups + analysis.impact.addLessons + analysis.impact.addPayments}
                    </span>
                  </div>

                  <div className="p-1.5 bg-surface rounded-lg border border-surface-border">
                    <span className="text-[9px] text-text-muted block">{t('auto_records_to_update')}</span>
                    <span className="font-mono text-primary font-bold">
                      {analysis.impact.updateStudents + analysis.impact.updateGroups + analysis.impact.updateLessons + analysis.impact.updatePayments}
                    </span>
                  </div>

                  <div className="p-1.5 bg-surface rounded-lg border border-surface-border">
                    <span className="text-[9px] text-text-muted block">{t('auto_duplicates_detected')}</span>
                    <span className="font-mono text-amber-600 dark:text-amber-400 font-bold">
                      {analysis.impact.duplicateEntries}
                    </span>
                  </div>

                  <div className="p-1.5 bg-surface rounded-lg border border-surface-border">
                    <span className="text-[9px] text-text-muted block">{t('auto_potential_conflicts')}</span>
                    <span className="font-mono text-slate-500 font-bold">0</span>
                  </div>
                </div>
              </div>

              {/* Progress bar if restoring */}
              {isRestoring && (
                <div className="space-y-1 animate-fade-in">
                  <div className="flex items-center justify-between text-xs font-bold text-text-main">
                    <span>{t('auto_creating_restore_point_apply')}</span>
                    <span>{restoreProgress}%</span>
                  </div>
                  <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                    <div className="bg-primary h-full transition-all duration-300" style={{ width: `${restoreProgress}%` }} />
                  </div>
                </div>
              )}

              {/* Replace Warning Modal Alert */}
              {showReplaceWarning && (
                <div className="bg-rose-500/10 border-2 border-rose-500/40 p-3 rounded-lg space-y-2 animate-scale-up">
                  <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-bold text-xs">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{t('auto_warning_replace_mode_will_ove')}</span>
                  </div>
                  <p className="text-xs text-rose-600 dark:text-rose-300 leading-relaxed">
                    {t('auto_an_automatic_restore_point_sna')}
                  </p>
                  <div className="flex gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={triggerExecuteRestore}
                      aria-disabled={isRestoring}
                      className={`min-h-[44px] px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-lg ${isRestoring ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      {t('auto_confirm_replace_restore')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowReplaceWarning(false)}
                      className="min-h-[44px] px-3 py-1.5 bg-surface border border-surface-border text-text-main font-bold text-xs rounded-lg cursor-pointer"
                    >
                      {t('auto_cancel')}
                    </button>
                  </div>
                </div>
              )}

              {/* Confirm Restore Button */}
              {!showReplaceWarning && (
                <button
                  type="button"
                  onClick={triggerExecuteRestore}
                  aria-disabled={isRestoring || selectedRestoreCategories.length === 0}
                  className={`w-full bg-primary hover:bg-primary-hover active:scale-[0.99] text-white font-bold py-2.5 px-4 rounded-lg shadow-2xs transition-all flex items-center justify-center gap-1.5 text-xs ${isRestoring || selectedRestoreCategories.length === 0 ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>
                    {selectedRestoreCategories.length === ALL_BACKUP_CATEGORIES.length
                      ? t('auto_restore_everything')
                      : t('auto_restore_selected_categories', { selected: selectedRestoreCategories.length })}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==========================================
          TAB 3: AUTO BACKUPS SETTINGS
      ========================================== */}
      {activeTab === 'auto_settings' && (
        <div className="bg-surface border border-surface-border/90 dark:border-surface-border p-3.5 rounded-xl shadow-2xs space-y-3 animate-fade-in">
          <div className="flex items-center gap-2 border-b border-surface-border pb-2.5">
            <div className="p-1.5 rounded-lg bg-primary-soft text-primary">
              <Clock className="w-4 h-4" />
            </div>
            <h3 className="text-xs font-bold text-text-main">
              {t('auto_automatic_backup_retention_s')}
            </h3>
          </div>

          {/* S11 (sixth pass): the schedule above is the same on both
              paired devices (synced), but the backup files themselves stay
              on the device that made them — a restore point created on the
              phone cannot restore the laptop, and vice versa. Export a
              copy outside the device for a real off-device restore point. */}
          <div className="p-2.5 bg-surface-hover border border-surface-border rounded-lg">
            <span className="text-[11px] font-bold text-text-muted">
              {_t(
                'جدول النسخ التلقائي متزامن بين جهازيك، لكن ملفات النسخ نفسها تبقى على الجهاز اللي عملها — لا يمكن استعادة جهاز من نسخة الجهاز الآخر.',
                'The auto-backup schedule is synced between your devices, but the backup files themselves stay on the device that made them — one device cannot restore from the other device’s backups.',
                'Der Zeitplan für automatische Sicherungen ist zwischen deinen Geräten synchronisiert, aber die Sicherungsdateien selbst bleiben auf dem Gerät, das sie erstellt hat — ein Gerät kann nicht aus den Sicherungen des anderen wiederhergestellt werden.'
              )}
            </span>
          </div>

          {/* P2-21: auto backups live on this device only — remind the
              teacher to export a copy outside the device. */}
          {exportReminderDue && (            <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-700 dark:text-amber-400">
                {_t(
                  'النسخ التلقائية على جهازك بس — صدّر نسخة برّه الجهاز',
                  'Automatic backups stay on this device — export a copy outside the device',
                  'Automatische Sicherungen bleiben auf diesem Gerät — exportiere eine Kopie nach außen'
                )}
              </span>
              <button
                type="button"
                aria-disabled={isExporting}
                onClick={() => void handleCreateAndDownloadBackup()}
                className={`min-h-[44px] px-3 py-1.5 bg-amber-500 text-white rounded-lg text-xs font-bold hover:bg-amber-600 transition-colors shrink-0 ${isExporting ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
              >
                {_t('تصدير', 'Export', 'Exportieren')}
              </button>
            </div>
          )}

          <div className="space-y-2">
            {/* Daily */}
            <div className="flex items-center justify-between p-2.5 bg-surface-hover rounded-lg border border-surface-border">
              <h4 className="text-xs font-bold text-text-main">{t('auto_daily_automatic_backup')}</h4>
              <input
                type="checkbox"
                checked={autoDaily}
                onChange={(e) => saveAutoBackupConfig(e.target.checked, autoWeekly, autoMonthly, retentionCount)}
                className="w-4 h-4 rounded text-primary focus:ring-primary cursor-pointer"
              />
            </div>

            {/* Weekly */}
            <div className="flex items-center justify-between p-2.5 bg-surface-hover rounded-lg border border-surface-border">
              <h4 className="text-xs font-bold text-text-main">{t('auto_weekly_automatic_backup')}</h4>
              <input
                type="checkbox"
                checked={autoWeekly}
                onChange={(e) => saveAutoBackupConfig(autoDaily, e.target.checked, autoMonthly, retentionCount)}
                className="w-4 h-4 rounded text-primary focus:ring-primary cursor-pointer"
              />
            </div>

            {/* Monthly */}
            <div className="flex items-center justify-between p-2.5 bg-surface-hover rounded-lg border border-surface-border">
              <h4 className="text-xs font-bold text-text-main">{t('auto_monthly_automatic_backup')}</h4>
              <input
                type="checkbox"
                checked={autoMonthly}
                onChange={(e) => saveAutoBackupConfig(autoDaily, autoWeekly, e.target.checked, retentionCount)}
                className="w-4 h-4 rounded text-primary focus:ring-primary cursor-pointer"
              />
            </div>
          </div>

          {/* Retention Policy Selection */}
          <div className="pt-1.5 space-y-1.5 border-t border-surface-border">
            <h4 className="text-xs font-bold text-text-main">
              {t('auto_backup_retention_policy')}
            </h4>
            <div className="grid grid-cols-3 gap-2">
              {[5, 10, 20].map(cnt => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => saveAutoBackupConfig(autoDaily, autoWeekly, autoMonthly, cnt)}
                  className={`min-h-[44px] py-1.5 px-2.5 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                    retentionCount === cnt
                      ? 'bg-primary text-white border-primary shadow-2xs'
                      : 'bg-surface hover:bg-surface-hover border-surface-border text-text-muted'
                  }`}
                >
                  {t('auto_keep_last_cnt', { count: cnt })}
                </button>
              ))}
            </div>
          </div>

          {/* H1: the automatic snapshots, restorable at last. Before this
              fix the snapshots were write-only — up to 10 of them with no
              screen, button or code path that could ever read them back. */}
          <div className="pt-1.5 space-y-1.5 border-t border-surface-border">
            <h4 ref={autoSnapshotsHeadingRef} tabIndex={-1} className="text-xs font-bold text-text-main outline-none">
              {_t('النسخ التلقائية المحفوظة على الجهاز', 'Automatic backups on this device', 'Automatische Sicherungen auf diesem Gerät')}
            </h4>
            {autoTabMsg && (
              <div
                className={`p-2.5 rounded-lg text-xs font-bold border ${
                  autoTabMsg.kind === 'ok'
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                    : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                }`}
              >
                {autoTabMsg.text}
              </div>
            )}
            {isLoadingAutoSnapshots ? (
              <p className="text-[11px] text-text-muted">
                {_t('جارٍ تحميل النسخ…', 'Loading backups…', 'Sicherungen werden geladen…')}
              </p>
            ) : autoSnapshots.length === 0 && emergencyBackups.length === 0 ? (
              <p className="text-[11px] text-text-muted">
                {_t(
                  'لا توجد نسخ تلقائية بعد — تُحفظ أول نسخة تلقائياً بعد تفعيل النسخ اليومي.',
                  'No automatic backups yet — the first one is saved automatically once daily backup is on.',
                  'Noch keine automatischen Sicherungen — die erste wird automatisch gespeichert, sobald die tägliche Sicherung aktiv ist.'
                )}
              </p>
            ) : (
              <div className="space-y-1.5">
                {autoSnapshots.map((snap) => (
                  <div
                    key={snap.date}
                    className="flex items-center justify-between gap-2 p-2.5 bg-surface-hover rounded-lg border border-surface-border"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-text-main" dir="ltr">{snap.date}</p>
                      <p className="text-[10px] text-text-muted">
                        {snap.timestamp ? fmtDateTime(snap.timestamp) : ''}
                        {snap.byteSize > 0
                          ? ` • ${snap.byteSize >= 1024 * 1024 ? `${(snap.byteSize / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(snap.byteSize / 1024))} KB`}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-disabled={restoringAutoSnapshot !== null || deletingAutoSnapshot !== null}
                        onClick={() => void handleRestoreAutoSnapshot(snap.date)}
                        className={`min-h-[44px] px-2.5 py-1.5 rounded-lg bg-primary text-white text-[11px] font-bold hover:bg-primary-hover inline-flex items-center gap-1 ${restoringAutoSnapshot !== null || deletingAutoSnapshot !== null ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{restoringAutoSnapshot === snap.date ? _t('جارٍ الاستعادة…', 'Restoring…', 'Wird wiederhergestellt…') : _t('استعادة', 'Restore', 'Wiederherstellen')}</span>
                      </button>
                      <button
                        type="button"
                        aria-disabled={restoringAutoSnapshot !== null || deletingAutoSnapshot !== null}
                        onClick={() => void handleDeleteAutoSnapshot(snap.date)}
                        aria-label={_t('حذف النسخة', 'Delete snapshot', 'Sicherung löschen')}
                        className={`p-1.5 rounded-lg bg-surface border border-surface-border text-text-muted hover:text-rose-600 hover:border-rose-500/40 min-w-[44px] min-h-[44px] inline-flex items-center justify-center ${restoringAutoSnapshot !== null || deletingAutoSnapshot !== null ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {/* H5: emergency backups — restorable here instead of nowhere. */}
                {emergencyBackups.map((backup) => (
                  <div
                    key={backup.timestamp}
                    className="flex items-center justify-between gap-2 p-2.5 bg-amber-500/5 rounded-lg border border-amber-500/20"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-text-main">
                        {_t('نسخة طوارئ', 'Emergency backup', 'Notfallsicherung')}
                        {backup.legacy ? ` (${_t('قديمة', 'legacy', 'alt')})` : ''}
                      </p>
                      <p className="text-[10px] text-text-muted">
                        {new Date(Number(backup.timestamp)).toLocaleString()}
                        {backup.keys.length > 0 ? ` • ${backup.keys.length} ${_t('أقسام', 'sections', 'Bereiche')}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-disabled={restoringEmergency !== null}
                      onClick={() => void handleRestoreEmergencyBackup(backup.timestamp)}
                      className={`min-h-[44px] px-2.5 py-1.5 rounded-lg bg-amber-500 text-white text-[11px] font-bold hover:bg-amber-600 inline-flex items-center gap-1 shrink-0 ${restoringEmergency !== null ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{restoringEmergency === backup.timestamp ? _t('جارٍ الاستعادة…', 'Restoring…', 'Wird wiederhergestellt…') : _t('استعادة', 'Restore', 'Wiederherstellen')}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==========================================
          TAB 4: RESTORE HISTORY
      ========================================== */}
      {activeTab === 'history' && (
        <div className="bg-surface border border-surface-border/90 dark:border-surface-border p-3.5 rounded-xl shadow-2xs space-y-3 animate-fade-in">
          <div className="flex items-center justify-between border-b border-surface-border pb-2.5">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-primary-soft text-primary">
                <History className="w-4 h-4" />
              </div>
              <h3 className="text-xs font-bold text-text-main">
                {t('auto_restore_operation_history')}
              </h3>
            </div>
          </div>

          {historyLogs.length === 0 ? (
            <div className="text-center py-6 text-xs text-text-muted space-y-1">
              <p>{t('auto_no_restore_history_logged_yet')}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {historyLogs.map(log => (
                <div key={log.id} className="p-2.5 bg-surface-hover rounded-lg border border-surface-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                        log.status === 'success' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/10 text-amber-600'
                      }`}>
                        {log.status}
                      </span>
                      <span className="font-bold text-text-main">{log.backupName}</span>
                    </div>
                    <p className="text-[10px] text-text-muted mt-0.5">
                      {fmtDateTime(log.timestamp)} • Mode: <span className="font-mono font-bold">{log.mode}</span>
                    </p>
                  </div>

                  <div className="text-right sm:text-end text-[10px] font-mono text-text-muted">
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">+{log.totalRecordsAdded} Added</span>
                    <span className="mx-1">•</span>
                    <span className="text-primary font-bold">{log.totalRecordsUpdated} Updated</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
