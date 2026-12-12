/**
 * lessons domain — extracted from src/context/AppContext.tsx
 * (refactor 2026-12-11, candidate 1). Lessons domain: groups, students, lessons, reports, schedules, Lernstudio sets and the recently-deleted bin.
 *
 * Each function takes the shared `ctx` store as its first argument;
 * `ctx.<name>` is exactly what the original code read as `<name>`.
 * Behaviour-preserving: bodies are the original bodies, only renamed.
 */

import type { AppCtx } from './ctx';
import { syncQueues } from './shared';
import { applyLessonPaymentToRecord, computePaymentRemainingBalance, derivePaymentRecordStatus, findAlreadyBilledPaymentRecord, removeLessonPaymentFromRecord, resolveGroupUpdatePrice, round2 } from './financeMath';
import { AICertificateBackground, AccentColor, ActiveLessonSession, AppLanguage, AttendanceStatus, BackupData, BackupIntegrityReport, CertificateRecord, Complaint, FinanceAccount, FinanceCategory, FinanceInstallment, FinanceNotification, FinanceRecurring, FinanceTransaction, GrainRecordingMatch, Group, GroupWeeklySession, HodGermanStudent, HomeworkStatus, InspirationDisplayMethod, InspirationFrequency, InspirationMessage, InspirationSettings, InspirationSource, Lesson, LessonReport, LessonStatus, NotificationItem, NotificationSettings, P2pHostStartResult, PaymentPlanType, PaymentRecord, PaymentStatus, PendingOutboxSummary, PresenceRoomState, PurgedRecordTombstone, RecentlyDeletedData, ScheduledNotificationItem, SchoolNote, Student, StudentActionPlan, StudentDocument, StudentPaymentDetail, SyncCycleReport, SyncHistoryEntry, SyncStatus, TeacherProfile, TeacherSettingsRecord, TodoItem, VisitRecord, ZoomMeetingHistory, ZoomMeetingRecord } from '../../types';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { DEFAULT_LERNSTUDIO_SETS } from '../../data/defaultLernstudioSets';
import { LAST_CLEANUP_DATE_KEY, PRUNED_LESSONS_BACKUP_KEY, PRUNED_LESSON_IDS_CHANGED_EVENT, addPrunedLessonIds, analyzeLessonCleanup, executeLessonCleanup, formatLocalDateStr, getPrunedLessonIds, isTombstonedLessonStillPrunable, recordLastAutoCleanupSummary, repairFutureAutoLessonTombstones, repairFutureAutoLessonTombstonesFromStorage } from '../../services/lessonCleanupService';
import { LernstudioGameResult, LernstudioSet } from '../../types/lernstudio';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { areDuplicateLessons, assignSessionNumberForNewLesson, buildBlockedLessonSlotSet, buildGroupCycleAnchorFields, buildLessonSlotSet, buildPreservedAnchorFieldsForBareStartingChange, calculateSequentialSessionNumber, checkOverlap, compareLessonsChronologically, deduplicateLessonList, deduplicateLessonsById, deduplicatePaymentsList, detectLostLessonSave, findInvalidBiweeklyAutoLessons, getGroupCycleInfo, isEffectivelyOfflineLesson, isGroupPerLesson, isPendingStatus, makeLessonSlotKey, normalizeTime, resequenceScheduledLessonsAfterChange, resolveDefaultGrade, resolveLessonCycleNumber, shouldRetainLessonInActiveWindow, stripAbsentStudentGradesFromReport } from '../../utils/lessonUtils';
import { autoSyncEngine } from '../../services/sync/autoSyncEngine';
import { allocateAdvancePaymentFifo, buildCyclePaymentId, buildMovedStudentRecord, calculateDuePaymentCycles, calculateEstimatedPastDate, cleanInvented200FeesForLesson, convertPaidOnZeroEntriesToPending, formatPaymentLessonDateLabel, getStudentCyclePricing, linkPaidLessonsToAdvanceCredit, recalculatePendingPaymentsForGroupPriceChange, removeStudentPaymentFromLessons, sanitizePaymentLessonDates, selectDueCycleForQuickPay, shouldSkipFallbackPaymentMatch } from '../../utils/paymentUtils';
import { buildProjectedSlotTombstones, getAlternatingWeek, getDayNumber, getGroupScheduleSlots, isDateMatchingGroupRecurrence } from '../../utils/scheduleUtils';
import { cancelAllScheduledNotifications, cancelDeliveredLessonNotifications, cancelScheduledNotification, clearActiveLessonNotification, getPendingScheduledNotifications, rebuildAllNotificationSchedules, scheduleSnoozedLessonAlarm, sendSystemNotification } from '../../services/notificationService';
import { compressPageImageFile } from '../../shared/lernstudioPageImageStore';
import { diagFlipLog, diagFlipMergeDecisions, diagFlipRefAssign, diagFlipScanDuplicates, diagFlipShortId, diagFlipStorageOp } from '../../utils/diagFlipLog';
import { filterActiveLessonsList, mergeLessonListsMonotonically, normalizeStudentPaymentsForLesson } from '../../services/lessonPersistenceEngine';
import { formatLocalDate, formatLocalTimeCompact, normalizeDateToISO, parseLocalDate } from '../../utils/timeUtils';
import { detectLocalOriginPlatform, getActiveRecords, trackLocalDeletion, trackLocalMutation } from '../../services/sync/mutationTracker';
import { canAccountClaimLegacyHomework, getAssignmentsStorageKey, getCurrentHomeworkOwnerEmail, getCurrentHomeworkOwnerUid, getDeletedAssignmentIds, getLocalAssignments, getLocalSubmissions, getManualDeletedAssignmentIds, getRevokedShortIdsLocally, getSubmissionsStorageKey, isAssignmentDeletedLocally, markAssignmentDeletedLocally, markShortIdRevokedLocally, preserveLocalHomeworkRecordsOnSyncSave, sanitizeDocId, writeLocalAssignmentsForScope, writeLocalSubmissionsForScope } from '../../shared/homeworkStorageSync';
import { GRAIN_LIBRARY_CHANGED_EVENT, addRemovedGrainLibraryIds, loadGrainGroupLearningRecords, loadGrainIntegrationMeta, loadRemovedGrainLibraryIds, sanitizeGrainGroupLearningRecord, saveGrainGroupLearningRecords, syncGrainRecordingsIncrementally } from '../../services/grainService';
import { normalizeLernstudioSet, stripHeavyGrammarMediaForSync } from '../../shared/grammarEngine';
import { requestPortalRepublish } from '../../shared/portalPublishEvents';
import { DEFAULT_ZOOM_TIMEZONE, reconcileGroupWeeklySessions, resolveActiveMeetingLinkForLesson } from '../../services/zoomSessionStandardizer';
import { computeAccountBalance, recalculateAllAccountBalances, recomputeInstallmentRemainingAmount, resolveFinanceAccountId, shouldSettlePendingCycleRecord, splitPaymentAcrossLessons } from '../../services/financeService';
import { revokePortalAccessForArchivedStudent } from '../../shared/parentPortalService';
import { ZoomPersistenceVerificationResult, autoSyncPendingZoomSessions, loadZoomUiMeta, persistZoomWorkspaceDurably, sanitizeZoomRecordForStorage } from '../../services/zoomService';
import { enforcePurgedTombstonesOnWorkspace, mergeDismissedDashboardLessons, mergeEntities, mergePurgedTombstones, mergeRecentlyDeleted, stampFieldTimestamps } from '../../services/sync/mergeEngine';
import { recordStoragePersistenceFailure, storage } from '../../services/storageService';
import { clearAllWidgetData, syncAllWidgetsToNative } from '../../services/widgetService';
import { syncEventQueue } from '../../services/sync/syncEventQueue';
export const CANCELLED_LESSON_REPORT_STRIP: Partial<LessonReport> = {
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

export const MAX_STUDENT_DOCUMENT_BYTES = 2 * 1024 * 1024;

export function filterActiveLessonsImpl(ctx: AppCtx, raw: Lesson[]) {return filterActiveLessonsList(raw, ctx.students, ctx.groups);
}


export function initialLessonDeduplicationImpl(ctx: AppCtx) {const saved = ctx.initialData['dl_lessons'];
    const raw: Lesson[] = Array.isArray(saved) ? saved : [];
    const savedRecentlyDeleted = ctx.initialData['dl_recently_deleted'];
    const savedArchive = ctx.initialData[PRUNED_LESSONS_BACKUP_KEY];
    const savedDismissed = ctx.initialData['dl_dismissed_dashboard_lessons'];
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
    return deduplicateLessonList(filteredRaw, ctx.students);
}


export function effectL1554Impl(ctx: AppCtx) {repairFutureAutoLessonTombstonesFromStorage({
      storedLessons: ctx.fullLessonsRef.current || [],
      recentlyDeletedLessons: ctx.recentlyDeletedRef.current?.lessons || [],
      purgedRecords: ctx.recentlyDeletedRef.current?.purgedRecords || []
    }).catch(() => {});
}


export function saveLernstudioSetImpl(ctx: AppCtx, newSet: LernstudioSet, opts?: { silent?: boolean }) {const profileTeacherName = (
      ctx.profile?.displayNameAr?.trim() ||
      ctx.profile?.nameAr?.trim() ||
      ctx.profile?.displayName?.trim() ||
      ctx.profile?.displayNameEn?.trim() ||
      ctx.profile?.nameEn?.trim() ||
      ''
    );
    const isBuiltin =
      Boolean(newSet?.id) &&
      (newSet.id.startsWith('curric_') ||
        newSet.id.startsWith('set_def_') ||
        DEFAULT_LERNSTUDIO_SETS.some((ds) => ds.id === newSet.id));

    ctx.setLernstudioSets(prev => {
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
      if (ctx.recentlyDeletedRef.current?.purgedRecords?.some(p => p.id === newSet.id)) {
        const nextPurged = (ctx.recentlyDeletedRef.current.purgedRecords || []).filter(p => p.id !== newSet.id);
        const nextRec = { ...ctx.recentlyDeletedRef.current, purgedRecords: nextPurged };
        ctx.recentlyDeletedRef.current = nextRec;
        ctx.setRecentlyDeleted(nextRec);
        storage.setItem('dl_recently_deleted', nextRec);
      }

      // C2: stamp per-field modification times (mergeEngine) so a set edited
      // on two devices can merge field-by-field instead of last-write-wins
      // for the whole set.
      const fieldStampedSet = stampFieldTimestamps(existing, cleanedNewSet);
      const mutated = ctx.wrapMutation(fieldStampedSet);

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
      ctx.triggerToast(ctx._t(`تم حفظ السيت "${newSet.title || ''}" ✓ — هتلاقيه في Lernstudio`, `Saved set "${newSet.title || ''}" ✓ — find it in Lernstudio`));
    }
}


export function effectL1733Impl(ctx: AppCtx) {// DIAG-FLIP (temporary): one-time scan of the RAW stored list, before
    // any dedup — settles the duplicate question on the live device.
    diagFlipScanDuplicates(ctx.initialData['dl_lessons']);
    if (ctx.initialLessonDeduplication.hasChanges) {
      storage.setItem('dl_lessons', ctx.initialLessonDeduplication.deduplicated);
    }
    if (ctx.initialPaymentDeduplication.hasChanges) {
      storage.setItem('dl_payments', ctx.initialPaymentDeduplication.deduplicated);
    }
}


export function effectL1746Impl(ctx: AppCtx) {let groupChanges = false;
    const healedGroups = ctx.groups.map(g => {
      // If group is set to per_lesson / per_session or identified as per-lesson, strictly preserve per_lesson and normalize sessionCount = 1
      if (isGroupPerLesson(g)) {
        if (g.sessionCount !== 1 || g.paymentCycle !== 'per_lesson' || g.paymentModel !== 'per_session' || g.startingSessionNumber !== 1) {
          groupChanges = true;
          return ctx.wrapMutation({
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
      ctx.setGroups(healedGroups);
      storage.setItem('dl_groups', healedGroups);
    }

    // Synchronize all lessons for cycle groups so totalSessionsInPackage and sessionNumber are strictly consistent
    ctx.updateFullLessonsStorage(allLessons => {
      let lessonChanges = false;
      const updated = allLessons.map(l => {
        if (!l.groupId || l.deleted) return l;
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
          students: ctx.students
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
        const { lesson: next, cleanedEntries } = cleanInvented200FeesForLesson(l, ctx.students, healedGroups);
        if (cleanedEntries > 0) lessonChanges = true;
        return next;
      });

      return lessonChanges ? cleaned : allLessons;
    });
}


export function getFullLessonsSnapshotImpl(ctx: AppCtx) {return (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) ? ctx.fullLessonsRef.current : ctx.lessons;
}


export async function getHistoricalLessonsImpl(ctx: AppCtx) {const full = await storage.getItem<Lesson[]>('dl_lessons');
    const source = full && Array.isArray(full) ? full : ctx.lessons;
    return source.filter(l => !l.deleted);
}


export async function updateFullLessonsStorageImpl(ctx: AppCtx, updater: (allLessons: Lesson[]) => Lesson[], debugLabel?: string) {return new Promise<Lesson[]>((resolve, reject) => {
      const nextOp = syncQueues.lesson.then(async () => {
        const full = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0)
          ? ctx.fullLessonsRef.current
          : ((await storage.getItem<Lesson[]>('dl_lessons')) || ctx.lessons);
        const rawUpdated = updater(full || []);
        
        // L-D2 (2026-12-08, lesson flip-back): same-id repeats keep the
        // AUTHORITATIVE copy (pickAuthoritativeLesson: completed > report >
        // paid), not the last occurrence — a stale scheduled copy appended
        // after a save must not wipe the save.
        const dedupedById = deduplicateLessonsById(rawUpdated);
        
        // Comprehensive lesson deduplication
        const { deduplicated: deduped } = deduplicateLessonList(dedupedById, ctx.students);

        // DIAG-FLIP (temporary): input->output drop check for this op.
        diagFlipStorageOp(debugLabel || 'update', full || [], deduped);
        ctx.fullLessonsRef.current = deduped;
        // DIAG-FLIP (temporary): every ref assignment, with today's lessons.
        diagFlipRefAssign(`storage:${debugLabel || 'update'}`, deduped);
        ctx.setLessons(ctx.filterActiveLessons(deduped));
        await storage.setItem('dl_lessons', deduped);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('gluck-local-data-mutated'));
        }
        resolve(deduped);
      });
      syncQueues.lesson = nextOp.catch(err => {
        console.error('updateFullLessonsStorage error:', err);
        reject(err);
      });
    });
}


export function effectL1967Impl(ctx: AppCtx) {ctx.fullStudentsRef.current = ctx.students;
}


export async function updateFullStudentsStorageImpl(ctx: AppCtx, updater: (allStudents: Student[]) => Student[]) {return new Promise<Student[]>((resolve, reject) => {
      syncQueues.student = syncQueues.student.then(async () => {
        try {
          const updated = updater(ctx.fullStudentsRef.current || []);
          ctx.fullStudentsRef.current = updated;
          ctx.setStudents(updated);
          await storage.setItem('dl_students', updated);
          resolve(updated);
        } catch (e) {
          reject(e);
        }
      }).catch(err => {
        console.error('updateFullStudentsStorage error:', err);
        reject(err);
      });
    });
}


export function effectL1990Impl(ctx: AppCtx) {const allPayments = (ctx.fullPaymentsRef.current && ctx.fullPaymentsRef.current.length > 0)
      ? ctx.fullPaymentsRef.current
      : ctx.payments;

    const allCurrentLessons = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0)
      ? ctx.fullLessonsRef.current
      : ctx.lessons;
      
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
      ctx.updateFullLessonsStorage(allLessons => {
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
              return ctx.wrapMutation({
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
      });
    }

    // Settle any lingering pending payment records whose lessons or dates are already paid FOR THAT SPECIFIC STUDENT
    ctx.updateFullPaymentsStorage(allP => {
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
          const hasMatchingPaidRecord = allP.some(paid => {
            if (paid.id === p.id || paid.deleted || paid.status !== 'paid') return false;
            if (paid.studentId !== p.studentId) return false;
            if (realIds.length === 0) return false;
            const paidIds = new Set([...(paid.lessonIds || []), ...(paid.lessonId ? [paid.lessonId] : [])]);
            return realIds.every(id => paidIds.has(id));
          });

          if ((p.amountDue || 0) > 0 && (hasCoveredPaidIds || hasMatchingPaidRecord)) {
            paymentsChanged = true;
            return ctx.wrapMutation({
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
    }, { skipPortalRepublish: true });
}


export function effectL2773Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;

    ctx.groups.filter(g => !g.deleted).forEach(grp => {
      const isPerLesson = isGroupPerLesson(grp);
      const targetSessionCount = isPerLesson ? 1 : Math.max(2, grp.sessionCount || 4);
      const targetPrice = isPerLesson
        ? (grp.pricePerSession || grp.monthlyPackagePrice || 0)
        : (grp.monthlyPackagePrice || (grp.pricePerSession ? grp.pricePerSession * targetSessionCount : 0));

      const targetPaymentPlan: PaymentPlanType = isPerLesson
        ? 'per_lesson'
        : (targetSessionCount === 4 ? '4_lessons' : targetSessionCount === 8 ? '8_lessons' : targetSessionCount === 12 ? '12_lessons' : 'custom_bundle');

      // Check students in this group
      const mismatchedStudents = ctx.students.filter(s => 
        !s.deleted && 
        (s.groupId === grp.id || (grp.name && s.groupId && grp.name.trim().toLowerCase() === s.groupId.trim().toLowerCase())) && 
        (s.paymentPlan !== targetPaymentPlan || s.bundleSize !== targetSessionCount)
      );

      if (mismatchedStudents.length > 0) {
        // S8-2: repair ONLY the mismatched students (one mismatch used to
        // reprice every student in the group), and never overwrite a
        // custom price — a fee that differs from the group target, or an
        // explicit custom bundle price, is the teacher's own pricing.
        const mismatchedIds = new Set(mismatchedStudents.map(s => s.id));
        ctx.setStudents(prev => {
          const next = prev.map(s => {
            if (!mismatchedIds.has(s.id) || s.deleted) return s;
            const hasCustomPrice =
              (s.customBundlePrice !== undefined && s.customBundlePrice > 0) ||
              (s.monthlyFee !== undefined && s.monthlyFee !== targetPrice);
            return ctx.wrapMutation({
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

      // Check pending payments for this group
      const mismatchedPayments = ctx.payments.filter(p =>
        !p.deleted &&
        ((p.status as string) === 'pending' || (p.status as string) === 'not_yet') &&
        (p.groupId === grp.id || ctx.students.some(st => (st.groupId === grp.id || (grp.name && st.groupId && grp.name.trim().toLowerCase() === st.groupId.trim().toLowerCase())) && st.id === p.studentId)) &&
        (p.bundleSize !== targetSessionCount || (isPerLesson && p.lessonDates && p.lessonDates.some(d => !d.includes('Session 1/1'))))
      );

      if (mismatchedPayments.length > 0) {
        // S8-2: repair ONLY the mismatched records — one mismatch used to
        // rewrite every pending record in the group at the group price,
        // wiping custom prices, discounts and partial collections.
        const mismatchedPaymentIds = new Set(mismatchedPayments.map(p => p.id));
        ctx.setPayments(prev => {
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
            return ctx.wrapMutation({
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
}


export function effectL3025Impl(ctx: AppCtx) {const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        rebuildAllNotificationSchedules(ctx.notificationSettings, ctx.lessons, ctx.groups, ctx.students, ctx.payments, ctx.profile, ctx.language)
          .then(() => getPendingScheduledNotifications().then(ctx.setPendingScheduledNotifications))
          .catch(() => {});
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }
    let appListenerPromise: Promise<{ remove: () => Promise<void> }> | null = null;
    if (Capacitor.isNativePlatform()) {
      appListenerPromise = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          rebuildAllNotificationSchedules(ctx.notificationSettings, ctx.lessons, ctx.groups, ctx.students, ctx.payments, ctx.profile, ctx.language)
            .then(() => getPendingScheduledNotifications().then(ctx.setPendingScheduledNotifications))
            .catch(() => {});
        }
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
}


export function setRecentlyDeletedStateImpl(ctx: AppCtx, next: React.SetStateAction<RecentlyDeletedData>) {ctx.setRecentlyDeleted(next);
}


export function effectL3355Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_groups', ctx.groups);
}


export function effectL3365Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    function syncLessons() {
      if (!ctx.lessons) return;
      const currentLessons = ctx.lessons;
      syncQueues.lesson = syncQueues.lesson.then(async () => {
        if (!ctx.isInitializedRef.current) return; // S8-4: wipe in progress
        // Always anchor against the freshest in-memory authoritative list first (falling back to storage)
        // and merge monotonically so a stale React render snapshot can NEVER revert a newer completion!
        const full = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0)
          ? ctx.fullLessonsRef.current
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
        const { deduplicated: deduped } = deduplicateLessonList(dedupedById, ctx.students);

        ctx.fullLessonsRef.current = deduped;
        // DIAG-FLIP (temporary): every ref assignment, with today's lessons.
        diagFlipRefAssign('lessons-effect', deduped);
        await storage.setItem('dl_lessons', deduped);
      }).catch(err => console.error('Lesson sync error:', err));
    }
    syncLessons();
}


export function effectL3670Impl(ctx: AppCtx) {if (!ctx.groups || ctx.groups.length === 0) return;

    const sourceLessons = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0)
      ? ctx.fullLessonsRef.current
      : ctx.lessons;
    const newAutoLessons: Lesson[] = [];
    const today = new Date();
    const recDeletedLessons = ctx.recentlyDeletedRef.current?.lessons || [];
    const purgedLessonIds = new Set<string>(
      (ctx.recentlyDeletedRef.current?.purgedRecords || [])
        .filter(p => p && p.id && p.type === 'lesson')
        .map(p => p.id)
    );
    const existingSlotSet = buildBlockedLessonSlotSet(sourceLessons, recDeletedLessons);

    ctx.groups.forEach(group => {
      if (group.deleted || group.status === 'archived') return;
      const slots = getGroupScheduleSlots(group);
      if (slots.length === 0) return;

      const isPerLesson = isGroupPerLesson(group);
      const perSessionPrice = isPerLesson && group.pricePerSession
        ? group.pricePerSession
        : Math.round((group.monthlyPackagePrice || 0) / (group.sessionCount || 4));

      // Maintain a rolling window of exactly 14 days of auto-generated future lessons
      const ROLLING_FUTURE_WINDOW_DAYS = 14;
      const prunedIds = getPrunedLessonIds();

      for (let dayOffset = 0; dayOffset <= ROLLING_FUTURE_WINDOW_DAYS; dayOffset++) {
        const d = new Date();
        d.setDate(today.getDate() + dayOffset);
        if (!isDateMatchingGroupRecurrence(group.scheduleRecurrence, d)) continue;
        const dayNum = d.getDay();

        const matchingSlots = slots.filter(s => getDayNumber(s.day) === dayNum);
        for (const matchingSlot of matchingSlots) {
          const dateStr = formatLocalDate(d);
          const sessionTime = matchingSlot.time || '17:00';
          const slotKey = makeLessonSlotKey(group.id, dateStr, sessionTime);
          const autoLessonId = `l_auto_${group.id}_${dateStr}_${sessionTime.replace(':', '')}`;

          // If this slot was explicitly pruned, purged, deleted, cancelled, or already exists, do not auto-generate
          if (prunedIds.has(autoLessonId) || purgedLessonIds.has(autoLessonId)) continue;
          if (sourceLessons.some(l => l && l.id === autoLessonId)) continue;

          // If group already has a completed, cancelled, or in-progress session on this date, do not auto-generate another scheduled session
          const existingForGroupOnDate = sourceLessons.filter(l => l.groupId === group.id && normalizeDateToISO(l.date) === dateStr && !l.deleted);
          const hasHandledOnDate = existingForGroupOnDate.some(
            l => l.status === 'completed' || l.status === 'cancelled' || l.status === 'in_progress' || (l.report && l.report.attendanceStatus)
          );
          const daySlotsCount = matchingSlots.length || 1;
          if (hasHandledOnDate && existingForGroupOnDate.length >= daySlotsCount) {
            continue;
          }

          if (!existingSlotSet.has(slotKey)) {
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
                students: ctx.students
              });

            newAutoLessons.push(ctx.wrapMutation({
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
                    groupWeeklySessions: ctx.groupWeeklySessionsRef.current,
                    defaultZoomLink: ctx.profile.defaultZoomLink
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

    if (newAutoLessons.length > 0) {
      ctx.updateFullLessonsStorage(prev => {
        const prevSlotSet = buildBlockedLessonSlotSet(prev, ctx.recentlyDeletedRef.current?.lessons);
        const prevIdSet = new Set(prev.map(l => l?.id).filter(Boolean));
        const deduplicated = newAutoLessons.filter(
          nl => !prevIdSet.has(nl.id) && !prevSlotSet.has(makeLessonSlotKey(nl.groupId || '', nl.date, nl.time))
        );
        if (deduplicated.length === 0) return prev;
        let combined = [...prev, ...deduplicated];
        const affectedGroupIds = new Set(deduplicated.map(l => l.groupId).filter(Boolean) as string[]);
        affectedGroupIds.forEach(gid => {
          const grp = ctx.groups.find(g => g.id === gid);
          if (grp) {
            combined = resequenceScheduledLessonsAfterChange(combined, { groupId: grp.id, groupName: grp.name }, {
              group: grp,
              students: ctx.students
            });
          }
        });
        return combined;
      });
    }
}


export function refreshCalendarAndDashboardImpl(ctx: AppCtx) {// Get current valid group and student IDs & maps
    const currentGroupsMap = new Map<string, Group>(ctx.groups.filter(g => !g.deleted).map(g => [g.id, g]));
    const currentGroupIds = new Set(currentGroupsMap.keys());
    const currentStudentIds = new Set(ctx.students.filter(s => !s.deleted).map(s => s.id));
    const currentStudentsMap = new Map<string, Student>(ctx.students.filter(s => !s.deleted).map(s => [s.id, s]));
    const currentStudentNames = new Set(ctx.students.filter(s => !s.deleted && Boolean(s.name)).map(s => s.name.toLowerCase()));
    const todayStr = formatLocalDate();
    const tomorrowDate = new Date();
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrowStr = formatLocalDate(tomorrowDate);

    const staleLessonIds = new Set<string>();
    const staleLessons: Lesson[] = [];

    // Clean up orphaned, duplicate, and stale lessons, and synchronize denormalized names
    ctx.setLessons(prev => {
      const filteredAndDeduplicated = ctx.filterActiveLessons(prev);

      return filteredAndDeduplicated
        .filter(lesson => {
          // If group lesson and group no longer exists
          if (lesson.groupId && lesson.groupId !== 'quick_group' && !currentGroupIds.has(lesson.groupId)) {
            staleLessonIds.add(lesson.id);
            staleLessons.push(lesson);
            return false;
          }
          // If student lesson and student no longer exists
          if (lesson.studentId && !currentStudentIds.has(lesson.studentId)) {
            staleLessonIds.add(lesson.id);
            staleLessons.push(lesson);
            return false;
          }
          // H13 (2026-12-06): the name-mismatch purge fires ONLY when the
          // lesson has no resolvable studentId. If studentId resolves to a
          // live student, the lesson is kept and the stale name is synced
          // in the map step below instead of deleting the lesson.
          if (lesson.studentName && !lesson.isQuickLesson && !currentStudentNames.has(lesson.studentName.toLowerCase()) && !lesson.groupId && !(lesson.studentId && currentStudentIds.has(lesson.studentId))) {
            staleLessonIds.add(lesson.id);
            staleLessons.push(lesson);
            return false;
          }

          const normalizedLessonDate = normalizeDateToISO(lesson.date);

          // Clean up stale future scheduled lessons (strictly after tomorrow; never purge today's or tomorrow's lessons here)
          if (
            lesson.groupId &&
            lesson.groupId !== 'quick_group' &&
            !lesson.deleted &&
            lesson.isAutoGenerated &&
            lesson.status === 'scheduled' &&
            normalizedLessonDate > tomorrowStr &&
            (!lesson.report || (!lesson.report.attendanceStatus && !lesson.report.teacherNotes && !lesson.report.homeworkTitle && lesson.report.quizScore === undefined)) &&
            (!lesson.studentPayments || Object.keys(lesson.studentPayments).length === 0) &&
            (!lesson.amountPaid || lesson.amountPaid === 0)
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
                if (!matchesAnySlot) {
                  staleLessonIds.add(lesson.id);
                  staleLessons.push(lesson);
                  return false; // Safely purge stale future session from older schedule
                }

                // Also purge unstarted scheduled session if group ALREADY completed its session(s) on this date
                const daySlotsCount = activeSlots.filter(s => getDayNumber(s.day) === lDayNum).length || 1;
                const completedCountOnDate = filteredAndDeduplicated.filter(
                  l => l.groupId === lesson.groupId &&
                       normalizeDateToISO(l.date) === normalizedLessonDate &&
                       !l.deleted &&
                       (l.status === 'completed' || (l.report && l.report.attendanceStatus))
                ).length;

                if (completedCountOnDate >= daySlotsCount) {
                  staleLessonIds.add(lesson.id);
                  staleLessons.push(lesson);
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
              updated = ctx.wrapMutation({ ...updated, studentName: st.name } as Lesson);
            }
          }
          // Synchronize group metadata to fix any stale group names on lessons
          if (updated.groupId && currentGroupsMap.has(updated.groupId)) {
            const grp = currentGroupsMap.get(updated.groupId)!;
            const isNameStale = updated.groupName !== grp.name;
            const isDefaultTitle = !updated.title || updated.title.includes('Lektion') || updated.title.includes('Lesson') || updated.title === updated.groupName;

            if (isNameStale || (isDefaultTitle && !updated.title.startsWith(grp.name))) {
              return ctx.wrapMutation({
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
    });

    // Clean up orphaned payments — persisted in STORAGE (H13, 2026-12-06):
    // the old RAM-only setPayments(...) never persisted, so the orphans
    // came back on every reload. "Orphaned" now means a TRUE orphan: the
    // student/group id is absent from the FULL arrays (including
    // soft-deleted records), so paid history of deleted/archived students
    // is not wiped. The temp_ exemption keeps its carve-out.
    const fullGroupIds = new Set(ctx.groups.map(g => g.id));
    const fullStudentIds = new Set(ctx.students.map(s => s.id));
    ctx.updateFullPaymentsStorage(all => all.map(payment => {
      const isOrphanedGroup = payment.groupId && payment.groupId !== 'quick_group' && !fullGroupIds.has(payment.groupId);
      const isOrphanedStudent = payment.studentId && !payment.studentId.startsWith('temp_') && !fullStudentIds.has(payment.studentId);
      if (isOrphanedGroup || isOrphanedStudent) {
        return ctx.wrapDeletion(payment);
      }
      return payment;
    }));

    if (staleLessonIds.size > 0) {
      ctx.updateFullLessonsStorage(all => all.map(l => staleLessonIds.has(l.id) ? ctx.wrapDeletion(l) : l));
      // H13: purged lessons go to the trash (restorable) instead of
      // vanishing, and the teacher is told how many were removed.
      ctx.setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          lessons: [...staleLessons.map(item => ({ item, deletedAt: new Date().toISOString() })), ...prev.lessons]
        };
        ctx.recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
      ctx.triggerToast(ctx._t(`تم حذف ${staleLessonIds.size} حصة قديمة غير صالحة.`, `Removed ${staleLessonIds.size} stale lesson(s).`, `${staleLessonIds.size} veraltete Lektion(en) entfernt.`));
    }

    // Trigger visual sync completion feedback
    setTimeout(() => {
    }, 600);
}


export async function purgeOrphanedRecordsImpl(ctx: AppCtx, params: {
    studentIds?: string[];
    sessionIds?: string[];
    calendarSessionIds?: string[];
    paymentIds?: string[];
    purgeAttendanceOrphans?: boolean;
    purgeHomeworkOrphans?: boolean;
    purgeExamOrphans?: boolean;
  }) {const activeGroupIds = new Set(ctx.groups.filter(g => !g.deleted).map(g => g.id));
    const isOrphanGroup = (groupId?: string) => !groupId || (groupId !== 'quick_group' && !activeGroupIds.has(groupId));

    let deletedStCount = 0;
    if (params.studentIds && params.studentIds.length > 0) {
      const toRemove = new Set(params.studentIds);
      deletedStCount = toRemove.size;
      await ctx.updateFullStudentsStorage(all => all.filter(s => !toRemove.has(s.id)));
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
      await ctx.updateFullLessonsStorage(all => {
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
      await ctx.updateFullPaymentsStorage(all => all.filter(p => !toRemove.has(p.id)));
    }

    ctx.refreshCalendarAndDashboard();

    return {
      deletedStudents: deletedStCount,
      deletedLessons: deletedLessonsCount,
      deletedPayments: deletedPayCount,
    };
}


export async function previewInvalidBiweeklyAutoLessonsImpl(ctx: AppCtx) {const allLessons = await ctx.getHistoricalLessons();
    return findInvalidBiweeklyAutoLessons(allLessons, ctx.groups);
}


export async function cleanupInvalidBiweeklyAutoLessonsImpl(ctx: AppCtx, lessonIds?: string[]) {const allLessons = await ctx.getHistoricalLessons();
    const candidates = findInvalidBiweeklyAutoLessons(allLessons, ctx.groups);
    const targetIds = new Set(
      lessonIds && lessonIds.length > 0 ? lessonIds : candidates.map(c => c.id)
    );
    if (targetIds.size === 0) return 0;

    let deletedCount = 0;
    const deletedItemsForTrash: Array<{ item: Lesson; deletedAt: string }> = [];
    const nowIso = new Date().toISOString();

    await ctx.updateFullLessonsStorage(prev =>
      prev.map(l => {
        if (!l.deleted && targetIds.has(l.id)) {
          deletedCount += 1;
          deletedItemsForTrash.push({ item: l, deletedAt: nowIso });
          return ctx.wrapDeletion(l);
        }
        return l;
      })
    );

    if (deletedItemsForTrash.length > 0) {
      ctx.setRecentlyDeleted(prev => ({
        ...prev,
        lessons: [...deletedItemsForTrash, ...prev.lessons].slice(0, 200)
      }));
      ctx.refreshCalendarAndDashboard();
      autoSyncEngine.notifyMutation('lessons', 'biweekly_cleanup');
    }

    return deletedCount;
}


export function addGroupImpl(ctx: AppCtx, groupData: Omit<Group, 'id'>, opts?: { silent?: boolean }) {const isPerLesson = groupData.paymentCycle === 'per_lesson' || groupData.paymentModel === 'per_session';
    const effectivePrice = isPerLesson
      ? (groupData.pricePerSession ?? groupData.monthlyPackagePrice ?? 0)
      : groupData.monthlyPackagePrice;

    const sanitizedGroupData = {
      ...groupData,
      paymentCycle: isPerLesson ? 'per_lesson' : (groupData.paymentCycle || 'monthly'),
      paymentModel: isPerLesson ? 'per_session' : (groupData.paymentModel || 'package'),
      sessionCount: isPerLesson ? 1 : (groupData.sessionCount || 4),
      startingSessionNumber: isPerLesson ? 1 : (groupData.startingSessionNumber || 1),
      pricePerSession: isPerLesson ? effectivePrice : groupData.pricePerSession,
      monthlyPackagePrice: isPerLesson ? effectivePrice : (groupData.monthlyPackagePrice || 0),
    };

    const newGroup: Group = ctx.wrapMutation({
      ...sanitizedGroupData,
      id: `g_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
    } as Group);
    ctx.setGroups(prev => [...prev, newGroup]);
    if (newGroup.type === 'online') {
      ctx.reconcileGroupSessionsState(newGroup);
      void ctx.triggerAutoZoomSync([newGroup]);
    }
    autoSyncEngine.notifyMutation('groups', newGroup.id);
    if (!opts?.silent) {
      ctx.triggerToast(ctx._t(`تم إنشاء مجموعة "${newGroup.name}" ✓ — هتلاقيها في الطلاب والجدول`, `Created group "${newGroup.name}" ✓ — find it under Students & Schedule`));
    }
    return newGroup;
}


export function duplicateGroupImpl(ctx: AppCtx, groupId: string) {const targetGroup = ctx.groups.find(g => g.id === groupId);
    if (!targetGroup) throw new Error('Group not found');

    const duplicatedGroup: Group = ctx.wrapMutation({
      ...targetGroup,
      id: `g_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      name: `${targetGroup.name} (Kopie)`,
    } as Group);
    ctx.setGroups(prev => [...prev, duplicatedGroup]);
    autoSyncEngine.notifyMutation('groups', duplicatedGroup.id);
    /* confetti removed */
    return duplicatedGroup;
}


export function updateGroupImpl(ctx: AppCtx, id: string, updates: Partial<Group>) {const existingGroup = ctx.groups.find(g => g.id === id);
    if (!existingGroup) return;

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
      (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) ? ctx.fullLessonsRef.current : ctx.lessons;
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
          students: ctx.students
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

    const mergedGroup: Group = {
      ...existingGroup,
      ...updates,
      id,
      paymentCycle: isPerLesson ? 'per_lesson' : 'monthly',
      paymentModel: isPerLesson ? 'per_session' : 'package',
      sessionCount: mergedSessionCount,
      startingSessionNumber: effectiveStartingNumber,
      ...effectiveAnchorFields,
      pricePerSession: isPerLesson ? effectivePrice : (updates.pricePerSession ?? existingGroup.pricePerSession),
      monthlyPackagePrice: effectivePrice,
    };

    const updatedGroup: Group = stampFieldTimestamps(existingGroup, ctx.wrapMutation(mergedGroup as Group));

    const oldSlots = getGroupScheduleSlots(existingGroup);
    const newSlots = getGroupScheduleSlots(updatedGroup);

    // Strict slot comparison by day number and time
    const normalizeSlotKey = (s: { day: string; time: string }) => `${getDayNumber(s.day)}_${s.time}`;
    const oldSlotKeys = new Set(oldSlots.map(normalizeSlotKey));
    const newSlotKeys = new Set(newSlots.map(normalizeSlotKey));

    const recurrenceChanged = (existingGroup.scheduleRecurrence || 'weekly') !== (updatedGroup.scheduleRecurrence || 'weekly');
    const scheduleChanged = (
      oldSlotKeys.size !== newSlotKeys.size ||
      [...oldSlotKeys].some(k => !newSlotKeys.has(k)) ||
      recurrenceChanged
    );

    const todayStr = formatLocalDate();

    // Locked / historical / active lessons that MUST NEVER BE MODIFIED OR DELETED:
    const isHistoricalOrLocked = (l: Lesson) => {
      if (l.groupId !== id) return true;
      if (l.deleted) return true;
      if (l.date < todayStr) return true;
      if (l.status !== 'scheduled') return true;
      if (l.report && (l.report.attendanceStatus || l.report.teacherNotes || l.report.homeworkTitle || l.report.quizScore !== undefined)) return true;
      if (l.studentPayments && Object.keys(l.studentPayments).length > 0) return true;
      if (l.amountPaid && l.amountPaid > 0) return true;
      return false;
    };

    // Pre-calculate new generated lessons using authoritative full lessons snapshot so RAM & Storage stay 100% consistent
    const fullSourceLessons = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) ? ctx.fullLessonsRef.current : ctx.lessons;
    const newGeneratedLessons: Lesson[] = [];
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

      const existingSlotSet = buildLessonSlotSet(fullSourceLessons);
      const today = new Date();
      const ROLLING_FUTURE_WINDOW_DAYS = 14;
      const prunedIds = getPrunedLessonIds();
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
          const sessionTime = matchingSlot.time || '17:00';
          const slotKey = makeLessonSlotKey(id, dateStr, sessionTime);
          const autoLessonId = `l_auto_${updatedGroup.id}_${dateStr}_${sessionTime.replace(':', '')}`;
          if (prunedIds.has(autoLessonId)) continue;

          // If group already has a completed session on this date, do not generate duplicate/extra slots
          const existingForGroupOnDate = fullSourceLessons.filter(l => l.groupId === id && l.date === dateStr && !l.deleted);
          const hasCompletedOnDate = existingForGroupOnDate.some(
            l => l.status === 'completed' || (l.report && l.report.attendanceStatus)
          );
          const daySlotsCount = matchingSlots.length || 1;
          if (hasCompletedOnDate && existingForGroupOnDate.length >= daySlotsCount) {
            continue;
          }

          if (!existingSlotSet.has(slotKey)) {
            existingSlotSet.add(slotKey);
            // UNIFIED numbering (2026-12-11): continue from the previous
            // lesson's STORED number (anchor-aware), not the old count
            // formula that ignored manual anchors.
            const sessionNumber = isPerLessonBool
              ? 1
              : assignSessionNumberForNewLesson(
                { id: autoLessonId, groupId: updatedGroup.id, groupName: updatedGroup.name, date: dateStr, time: sessionTime, status: 'scheduled' as const },
                [...fullSourceLessons, ...newGeneratedLessons],
                { group: updatedGroup, students: ctx.students }
              );

            newGeneratedLessons.push(ctx.wrapMutation({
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
                    groupWeeklySessions: ctx.groupWeeklySessionsRef.current,
                    defaultZoomLink: ctx.profile.defaultZoomLink
                  })
                : undefined,
              locationAddress: updatedGroup.type === 'offline' ? (updatedGroup.address || 'Cairo Center') : undefined,
              scheduleRecurrence: updatedGroup.scheduleRecurrence || 'weekly',
              biweeklyWeek: getAlternatingWeek(d)
            } as Lesson));
          }
        }
      }
    }

    // 1. Update groups state
    ctx.setGroups(prev => prev.map(g => (g.id === id ? updatedGroup : g)));

    // 2. Synchronize lessons atomically against full storage (eliminates RAM-window vs storage split-brain)
    const updatedPerSessionPrice = isPerLesson
      ? effectivePrice
      : Math.round(effectivePrice / Math.max(1, mergedSessionCount));
    const todayIsoForPricing = formatLocalDate();

    const lessonStoragePromise = ctx.updateFullLessonsStorage(all => {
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

        return ctx.wrapMutation({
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
                groupWeeklySessions: ctx.groupWeeklySessionsRef.current,
                defaultZoomLink: ctx.profile.defaultZoomLink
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
        updated = updated.map(l => {
          if (l.groupId !== id || l.deleted) return l;
          if (isHistoricalOrLocked(l)) return l;
          if (updatedGroup.scheduleRecurrence && updatedGroup.scheduleRecurrence !== 'weekly') {
            if (!isDateMatchingGroupRecurrence(updatedGroup.scheduleRecurrence, l.date)) {
              return ctx.wrapDeletion(l);
            }
          }
          const dayNum = parseLocalDate(l.date).getDay();
          const normLTime = normalizeTime(l.time);
          const matchesSlot = newSlots.some(s => getDayNumber(s.day) === dayNum && normalizeTime(s.time) === normLTime);
          if (!matchesSlot) return ctx.wrapDeletion(l);
          return l;
        });

        // Add newly generated lessons
        if (newGeneratedLessons.length > 0) {
          const existingKeys = new Set(
            updated.filter(l => !l.deleted).map(l => makeLessonSlotKey(l.groupId || '', l.date, l.time))
          );
          const toAdd = newGeneratedLessons.filter(nl => !existingKeys.has(makeLessonSlotKey(nl.groupId || '', nl.date, nl.time)));
          updated = [...updated, ...toAdd];
        }
      }

      if (!isPerLesson) {
        updated = resequenceScheduledLessonsAfterChange(updated, { groupId: id, groupName: updatedGroup.name }, {
          group: updatedGroup,
          students: ctx.students,
          wrapMutation: ctx.wrapMutation
        });
      } else {
        // For per-lesson groups: strictly enforce totalSessionsInPackage = 1 and sessionNumber = 1
        updated.forEach((l, idx) => {
          if (l.groupId === id && !l.deleted && l.status !== 'completed' && l.status !== 'cancelled' && normalizeDateToISO(l.date) >= todayIsoForPricing && (l.totalSessionsInPackage !== 1 || l.sessionNumber !== 1)) {
            updated[idx] = ctx.wrapMutation({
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

    const groupStudentIds = new Set<string>();
    ctx.setStudents(prev => {
      let studentsChanged = false;
      const updatedStudents = prev.map(s => {
        if (s.groupId !== id) return s;

        const hasCustomPaymentPlan =
          s.paymentPlan === 'custom_bundle' ||
          (s.customBundlePrice !== undefined && s.customBundlePrice > 0) ||
          (s.paymentPlan !== undefined && s.paymentPlan !== oldDefaultPlan) ||
          (s.bundleSize !== undefined && s.bundleSize !== oldDefaultBundleSize) ||
          (s.monthlyFee !== undefined && s.monthlyFee !== oldEffectivePrice) ||
          (s.pricePerLesson !== undefined && s.pricePerLesson !== oldDefaultPricePerLesson);

        if (hasCustomPaymentPlan) {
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
          s.pricePerLesson !== newPricePerLesson
        ) {
          studentsChanged = true;
          return ctx.wrapMutation({
            ...s,
            paymentPlan: newPaymentPlan,
            bundleSize: newBundleSize,
            monthlyFee: newMonthlyFee,
            pricePerLesson: newPricePerLesson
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
    ctx.setPayments(prev => {
      const targetBundle = isPerLesson ? 1 : mergedSessionCount;
      const { updatedPayments, changed } = recalculatePendingPaymentsForGroupPriceChange(
        prev,
        id,
        groupStudentIds,
        effectivePrice,
        targetBundle,
        ctx.wrapMutation
      );

      if (changed) {
        storage.setItem('dl_payments', updatedPayments);
        return updatedPayments;
      }
      return prev;
    });

    if (updatedGroup.type === 'online' || ctx.groupWeeklySessionsRef.current.some((s) => s.groupId === id && !s.deleted)) {
      ctx.reconcileGroupSessionsState(updatedGroup);
      void ctx.triggerAutoZoomSync([updatedGroup]);
    }

    autoSyncEngine.notifyMutation('groups', id);
    autoSyncEngine.notifyMutation('students', id);
    autoSyncEngine.notifyMutation('payments', id);
    setTimeout(() => {
      ctx.refreshCalendarAndDashboard();
    }, 50);

    // Portal auto-update (2026-12-04): a group edit (price / schedule /
    // sessionCount / cycle anchor) changes the snapshot's payment block
    // and next-lesson slot for every student in the group.
    requestPortalRepublish();
    return lessonStoragePromise;
}


export async function deleteGroupImpl(ctx: AppCtx, id: string) {const targetGroup = ctx.groups.find(g => g.id === id);
    // H12 (2026-12-06): the future lessons soft-deleted below are also
    // trashed (they were wiped silently), and the students unlinked below
    // are recorded on the group trash entry so restore re-links them.
    const todayStr0 = formatLocalDate();
    const futureLessonsToTrash = (ctx.fullLessonsRef.current || []).filter(
      l => !l.deleted && l.groupId === id && (l.date >= todayStr0 || l.status === 'scheduled' || l.status === 'in_progress' || l.status === 'pending_action') && l.status !== 'completed'
    );
    const unlinkedIds = ctx.students.filter(s => !s.deleted && s.groupId === id).map(s => s.id);
    if (targetGroup) {
      ctx.setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          groups: [{ item: targetGroup, deletedAt: new Date().toISOString(), ...(unlinkedIds.length > 0 ? { unlinkedStudentIds: unlinkedIds } : {}) }, ...prev.groups],
          lessons: [
            ...futureLessonsToTrash.map(l => ({ item: l, deletedAt: new Date().toISOString() })),
            ...prev.lessons
          ]
        };
        ctx.recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
    }
    ctx.setGroups(prev => prev.map(g => g.id === id ? ctx.wrapDeletion(g) : g));

    // Soft-delete weekly Zoom sessions belonging to deleted group while preserving ZoomMeetingHistory for historical Grain lookup
    if (ctx.groupWeeklySessionsRef.current.some((s) => s.groupId === id && !s.deleted)) {
      const nextSessions = ctx.groupWeeklySessionsRef.current.map((s) =>
        s.groupId === id ? sanitizeZoomRecordForStorage(ctx.wrapDeletion(s as any) as GroupWeeklySession) : s
      );
      ctx.groupWeeklySessionsRef.current = nextSessions;
      ctx.setGroupWeeklySessions(nextSessions);
      storage.setItem('glueck_group_weekly_sessions_v1', nextSessions);
      autoSyncEngine.notifyMutation('groupWeeklySessions', id);
    }

    // Remove group association safely for linked students while preserving student records
    ctx.setStudents(prev => prev.map(s => s.groupId === id ? ctx.wrapMutation({ ...s, groupId: '' } as Student) : s));

    // Cancel / delete future scheduled lessons belonging to the deleted group from both storage and RAM
    const todayStr = formatLocalDate();
    await ctx.updateFullLessonsStorage(all => all.map(l => {
      if (l.groupId === id && (l.date >= todayStr || l.status === 'scheduled' || l.status === 'in_progress' || l.status === 'pending_action') && l.status !== 'completed') {
        return ctx.wrapDeletion(l);
      }
      return l;
    }));
    // Mark any Grain group learning records for this group as obsolete without reassigning
    try {
      const records = loadGrainGroupLearningRecords();
      if (records.some((r) => r.groupId === id && !r.obsoleteGroup)) {
        saveGrainGroupLearningRecords(
          records.map((r) => (r.groupId === id ? { ...r, obsoleteGroup: true } : r))
        );
      }
    } catch {}

    ctx.refreshCalendarAndDashboard();
}


export function archiveGroupImpl(ctx: AppCtx, id: string) {// S8-13: archiving the group archives its students — revoke each
    // portal link immediately (same rule as archiveStudent), instead of
    // leaving live links until the publisher sweep happens to run.
    const archivedStudentIds = ctx.students.filter(s => s.groupId === id && !s.deleted).map(s => s.id);
    // F12 (fourth pass): stamp _fieldUpdatedAt.status on the archive so
    // the sync merge can tell the archive apart from a stale active
    // snapshot — without the stamp a concurrent peer edit resurrects
    // the archived group/students (see mergeEngine archived guard).
    ctx.setGroups(prev => prev.map(g => g.id === id ? stampFieldTimestamps(g, ctx.wrapMutation({ ...g, status: 'archived' } as Group)) : g));
    ctx.setStudents(prev => {
      const next = prev.map(s => {
        if (s.groupId === id) {
          return stampFieldTimestamps(s, ctx.wrapMutation({
            ...s,
            status: 'archived',
            archivedGroupId: id,
            groupId: '',
            updatedAt: Date.now()
          } as Student));
        }
        return s;
      });
      storage.setItem('dl_students', next);
      return next;
    });
    ctx.updateFullLessonsStorage(all => all.map(l => {
      if (l.groupId === id && l.status === 'scheduled' && !l.deleted) {
        return ctx.wrapDeletion(l);
      }
      return l;
    }));
    archivedStudentIds.forEach(studentId => {
      void revokePortalAccessForArchivedStudent(studentId);
    });
    if (archivedStudentIds.length > 0) requestPortalRepublish();
    ctx.refreshCalendarAndDashboard();
}


export async function cascadeDeleteGroupImpl(ctx: AppCtx, id: string) {const targetGroup = ctx.groups.find(g => g.id === id);
    const groupStudents = ctx.students.filter(s => s.groupId === id);
    const groupStudentIds = new Set(groupStudents.map(s => s.id));
    const groupLessons = ctx.lessons.filter(l => l.groupId === id);
    const groupLessonIds = new Set(groupLessons.map(l => l.id));

    if (targetGroup) {
      ctx.setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          groups: [{ item: targetGroup, deletedAt: new Date().toISOString() }, ...prev.groups],
          students: [
            ...groupStudents.map(s => ({ item: s, deletedAt: new Date().toISOString() })),
            ...prev.students
          ],
          lessons: [
            ...groupLessons.map(l => ({ item: l, deletedAt: new Date().toISOString() })),
            ...prev.lessons
          ]
        };
        ctx.recentlyDeletedRef.current = next;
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
    const wipedPayments = (ctx.fullPaymentsRef.current || []).filter(p =>
      !p.deleted && ((p.studentId && groupStudentIds.has(p.studentId)) || (p.groupId === id && !p.studentId))
    );
    if (targetGroup && wipedPayments.length > 0) {
      ctx.setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          payments: [
            ...wipedPayments.map(p => ({ item: p, deletedAt: new Date().toISOString() })),
            ...(prev.payments || [])
          ]
        };
        ctx.recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
    }

    ctx.setGroups(prev => prev.map(g => g.id === id ? ctx.wrapDeletion(g) : g));
    if (ctx.groupWeeklySessionsRef.current.some((s) => s.groupId === id && !s.deleted)) {
      const nextSessions = ctx.groupWeeklySessionsRef.current.map((s) =>
        s.groupId === id ? sanitizeZoomRecordForStorage(ctx.wrapDeletion(s as any) as GroupWeeklySession) : s
      );
      ctx.groupWeeklySessionsRef.current = nextSessions;
      ctx.setGroupWeeklySessions(nextSessions);
      storage.setItem('glueck_group_weekly_sessions_v1', nextSessions);
      autoSyncEngine.notifyMutation('groupWeeklySessions', id);
    }
    try {
      const records = loadGrainGroupLearningRecords();
      if (records.some((r) => r.groupId === id && !r.obsoleteGroup)) {
        saveGrainGroupLearningRecords(
          records.map((r) => (r.groupId === id ? { ...r, obsoleteGroup: true } : r))
        );
      }
    } catch {}
    await ctx.updateFullStudentsStorage(all => all.map(s => s.groupId === id ? ctx.wrapDeletion(s) : s));
    await ctx.updateFullLessonsStorage(all => all.map(l => l.groupId === id ? ctx.wrapDeletion(l) : l));
    // H12 (2026-12-06): see the narrowed predicate above — archived
    // ex-members' payment history is NOT wiped.
    await ctx.updateFullPaymentsStorage(all => all.map(p => ((p.studentId && groupStudentIds.has(p.studentId)) || (p.groupId === id && !p.studentId)) ? ctx.wrapDeletion(p) : p));
    ctx.setNotifications(prev => prev.map(n => (n.lessonId && groupLessonIds.has(n.lessonId)) ? ctx.wrapDeletion(n) : n));
    ctx.refreshCalendarAndDashboard();
}


export function addStudentImpl(ctx: AppCtx, studentData: Omit<Student, 'id' | 'documents' | 'joinedDate'>, opts?: { silent?: boolean }) {const normalizedInputName = (studentData.name || '').trim().toLowerCase();
    // H14 (2026-12-06): the duplicate-name guard is scoped to the TARGET
    // GROUP. The old global match returned a same-name student from
    // another group, so adding "Omar" to group B silently enrolled group
    // A's Omar and billed the wrong child. Same name in a different group
    // is a different student.
    const assignedGroup = studentData.groupId
      ? (ctx.groups.find(g => g.id === studentData.groupId || (g.name && g.name.trim().toLowerCase() === studentData.groupId!.trim().toLowerCase())))
      : undefined;
    const assignedGroupId = assignedGroup?.id || '';
    const existingDuplicate = normalizedInputName
      ? ctx.students.find(s => !s.deleted && (s.name || '').trim().toLowerCase() === normalizedInputName && (s.groupId || '') === assignedGroupId)
      : undefined;
    if (existingDuplicate) {
      return existingDuplicate;
    }

    const isGrpPerLesson = assignedGroup ? isGroupPerLesson(assignedGroup) : false;
    const paymentPlan = isGrpPerLesson 
      ? 'per_lesson' 
      : (studentData.paymentPlan || (assignedGroup?.sessionCount === 8 ? '8_lessons' : assignedGroup?.sessionCount === 12 ? '12_lessons' : (assignedGroup?.sessionCount === 4 ? '4_lessons' : undefined)));
    const bundleSize = isGrpPerLesson ? 1 : (studentData.bundleSize || assignedGroup?.sessionCount);
    const pricePerLesson = studentData.pricePerLesson || (assignedGroup ? (isGrpPerLesson ? (assignedGroup.pricePerSession || assignedGroup.monthlyPackagePrice) : Math.round((assignedGroup.monthlyPackagePrice || 0) / (assignedGroup.sessionCount || 4))) : undefined);
    const monthlyFee = studentData.monthlyFee || assignedGroup?.monthlyPackagePrice;

    const newStudent: Student = ctx.wrapMutation({
      ...studentData,
      // S8-12: store the resolved group ID, not the group NAME the caller
      // may have passed in studentData.groupId.
      groupId: assignedGroupId,
      paymentPlan,
      bundleSize,
      pricePerLesson,
      monthlyFee,
      id: `s_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      documents: [],
      joinedDate: formatLocalDate()
    } as Student);
    ctx.setStudents(prev => {
      // H14: the in-store guard matches the scoped check above — same name
      // in a different group must not block the add (and must not silently
      // drop the new student while the caller keeps the returned id).
      if (normalizedInputName && prev.some(s => !s.deleted && (s.name || '').trim().toLowerCase() === normalizedInputName && (s.groupId || '') === (newStudent.groupId || ''))) {
        return prev;
      }
      return [...prev, newStudent];
    });
    autoSyncEngine.notifyMutation('students', newStudent.id);
    if (!opts?.silent) {
      ctx.triggerToast(ctx._t(`تمت إضافة الطالب "${newStudent.name}" ✓ — هتلاقيه في مجموعته`, `Added student "${newStudent.name}" ✓ — find them in their group`));
    }
    return newStudent;
}


export function updateStudentImpl(ctx: AppCtx, id: string, updates: Partial<Student>) {const existingStudent = ctx.students.find(s => s.id === id);
    const oldName = existingStudent?.name;

    if (updates.name !== undefined) {
      const normalizedNextName = updates.name.trim().toLowerCase();
      if (normalizedNextName) {
        // H14: the rename guard is scoped to the student's own group — a
        // same name in ANOTHER group must not silently veto the rename.
        const ownGroupId = existingStudent?.groupId || '';
        const hasDuplicateName = ctx.students.some(
          s => s.id !== id && !s.deleted && (s.name || '').trim().toLowerCase() === normalizedNextName && (s.groupId || '') === ownGroupId
        );
        if (hasDuplicateName) {
          return;
        }
      }
    }

    ctx.setStudents(prev => {
      if (updates.name !== undefined) {
        const normalizedNextName = updates.name.trim().toLowerCase();
        const ownGroupId = existingStudent?.groupId || '';
        if (normalizedNextName && prev.some(s => s.id !== id && !s.deleted && (s.name || '').trim().toLowerCase() === normalizedNextName && (s.groupId || '') === ownGroupId)) {
          return prev;
        }
      }
      const next = prev.map(s => {
        if (s.id === id) {
          const nextUpdates = { ...updates };
          if (nextUpdates.status === 'archived') {
            if (!nextUpdates.archivedGroupId && (s.groupId || (s as any).archivedGroupId)) {
              nextUpdates.archivedGroupId = s.groupId || (s as any).archivedGroupId;
            }
            nextUpdates.groupId = '';
          }
          // F12 (fourth pass): stamp per-field timestamps on every
          // student write — a status change (archive / restore) must
          // carry _fieldUpdatedAt.status so the sync merge never lets a
          // concurrent peer edit silently un-archive the student.
          return stampFieldTimestamps(s, ctx.wrapMutation({ ...s, ...nextUpdates } as Student));
        }
        return s;
      });
      storage.setItem('dl_students', next);
      return next;
    });
    autoSyncEngine.notifyMutation('students', id);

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
          return ctx.wrapMutation({
            ...l,
            studentName: newName,
            title: updatedTitle
          } as Lesson);
        }
        return l;
      });

      ctx.updateFullLessonsStorage(lessonUpdater);

      const paymentUpdater = (allPayments: PaymentRecord[]) => allPayments.map(p => {
        if (p.studentId === id) {
          let updatedNote = (p as any).note || (p as any).title;
          if (updatedNote && updatedNote.includes(oldName)) {
            updatedNote = updatedNote.replace(oldName, newName);
          }
          return ctx.wrapMutation({
            ...p,
            studentName: newName,
            note: updatedNote
          } as PaymentRecord);
        }
        return p;
      });

      if (ctx.fullPaymentsRef.current) {
        ctx.fullPaymentsRef.current = paymentUpdater(ctx.fullPaymentsRef.current);
      }
      ctx.updateFullPaymentsStorage(paymentUpdater);

      autoSyncEngine.notifyMutation('lessons', id);
      autoSyncEngine.notifyMutation('payments', id);
    }

    // Portal auto-update (2026-12-04): student data (grade / price /
    // payment timing / group / name) feeds the snapshot's payment, level
    // and cycle blocks. Covers promote_students too (it calls
    // updateStudent per student — the hook's ~5s debounce collapses the
    // batch into one pass, hash-dedupe writes only changed students).
    requestPortalRepublish();
}


export function cleanupDeletedStudentDataImpl(ctx: AppCtx, ids: string[]) {if (ids.length === 0) return;
    const idSet = new Set(ids);
    const today = formatLocalDate();
    const lessonsToCancel = (ctx.fullLessonsRef.current || []).filter(
      l => !l.deleted && idSet.has(l.studentId || '') && !l.groupId && (l.status === 'scheduled' || l.status === 'in_progress' || l.status === 'pending_action') && (l.date || '') >= today
    );
    const openRecordIds = new Set(
      (ctx.fullPaymentsRef.current || []).filter(p => {
        if (p.deleted || !idSet.has(p.studentId || '')) return false;
        if (p.paymentType === 'exemption' || p.paymentType === 'advance_payment' || p.status === 'exempted') return false;
        return p.status === 'pending' || p.status === 'partial' || p.status === 'due' || p.status === 'not_paid';
      }).map(p => p.id)
    );
    if (lessonsToCancel.length > 0) {
      const lessonIdsToCancel = new Set(lessonsToCancel.map(l => l.id));
      ctx.setRecentlyDeleted(prev => {
        const next = { ...prev, lessons: [...lessonsToCancel.map(item => ({ item, deletedAt: new Date().toISOString() })), ...prev.lessons] };
        ctx.recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
      ctx.updateFullLessonsStorage(prev => prev.map(l => lessonIdsToCancel.has(l.id) ? ctx.wrapDeletion({ ...l, status: 'cancelled' as const }) : l));
    }
    if (openRecordIds.size > 0) {
      ctx.updateFullPaymentsStorage(prev => prev.map(p => openRecordIds.has(p.id) ? ctx.wrapDeletion(p) : p));
    }
}


export function deleteStudentImpl(ctx: AppCtx, id: string) {const targetStudent = ctx.students.find(s => s.id === id);
    if (targetStudent) {
      ctx.setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          students: [{ item: targetStudent, deletedAt: new Date().toISOString() }, ...prev.students]
        };
        ctx.recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
    }
    ctx.setStudents(prev => {
      const next = prev.map(s => {
        if (s.id === id) {
          // F12: stamp the archive status (the record is tombstoned too,
          // but the status stamp keeps the merge's archived guard honest).
          return stampFieldTimestamps(s, ctx.wrapDeletion({
            ...s,
            status: 'archived' as const,
            archivedGroupId: s.groupId || (s as any).archivedGroupId || '',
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
    ctx.cleanupDeletedStudentData([id]);

    // Review #26 (2026-12-06): deleting archives the student, and an
    // archived student does not exist right now — revoke the portal link.
    void revokePortalAccessForArchivedStudent(id);
}


export function deleteStudentsBulkImpl(ctx: AppCtx, ids: string[]) {const idSet = new Set(ids);
    const studentsToDelete = ctx.students.filter(s => idSet.has(s.id) && !s.deleted);
    if (studentsToDelete.length > 0) {
      ctx.setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          students: [
            ...studentsToDelete.map(item => ({ item, deletedAt: new Date().toISOString() })),
            ...prev.students
          ]
        };
        ctx.recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
      ctx.setStudents(prev => {
        const next = prev.map(s => {
          if (idSet.has(s.id)) {
            // F12: stamp the archive status (see deleteStudent).
            return stampFieldTimestamps(s, ctx.wrapDeletion({
              ...s,
              status: 'archived' as const,
              archivedGroupId: s.groupId || (s as any).archivedGroupId || '',
              groupId: '',
              updatedAt: Date.now()
            }));
          }
          return s;
        });
        storage.setItem('dl_students', next);
        return next;
      });
      ids.forEach(id => {
        autoSyncEngine.notifyMutation('students', id);
      });
      // M20 (2026-12-06): cancel future 1:1 lessons + soft-delete open
      // payment records so no phantom debt or phantom lesson survives.
      ctx.cleanupDeletedStudentData(ids);
      // Review #26 (2026-12-06): bulk delete archives these students —
      // revoke each portal link (see deleteStudent).
      ids.forEach((studentId) => {
        void revokePortalAccessForArchivedStudent(studentId);
      });
    }
}


export function deleteStudentsByGroupImpl(ctx: AppCtx, groupId: string) {const studentsToDelete = ctx.students.filter(s => s.groupId === groupId && !s.deleted);
    if (studentsToDelete.length > 0) {
      ctx.setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          students: [
            ...studentsToDelete.map(item => ({ item, deletedAt: new Date().toISOString() })),
            ...prev.students
          ]
        };
        ctx.recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
      ctx.setStudents(prev => {
        const next = prev.map(s => {
          if (s.groupId === groupId) {
            // F12: stamp the archive status (see deleteStudent).
            return stampFieldTimestamps(s, ctx.wrapDeletion({
              ...s,
              status: 'archived' as const,
              archivedGroupId: groupId,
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
      ctx.cleanupDeletedStudentData(studentsToDelete.map(s => s.id));
      // Review #26 (2026-12-06): deleting a group archives its students —
      // revoke each portal link (see deleteStudent).
      studentsToDelete.forEach((s) => {
        void revokePortalAccessForArchivedStudent(s.id);
      });
    }
}


export function moveStudentImpl(ctx: AppCtx, studentId: string, newGroupId: string) {const targetGroup = ctx.groups.find(g => g.id === newGroupId);
    const todayStr = formatLocalDate();
    ctx.setStudents(prev => {
      const next = prev.map(s => {
        if (s.id === studentId) {
          const oldGroup = ctx.groups.find(g => g.id === s.groupId);
          return ctx.wrapMutation(buildMovedStudentRecord(s, oldGroup, targetGroup, todayStr));
        }
        return s;
      });
      storage.setItem('dl_students', next);
      return next;
    });
    autoSyncEngine.notifyMutation('students', studentId);

    // Portal auto-update (2026-12-04): a move changes the student's
    // group, cycle and pricing — the snapshot must follow.
    requestPortalRepublish();
}


export function moveStudentsBulkImpl(ctx: AppCtx, studentIds: string[], newGroupId: string) {const targetGroup = ctx.groups.find(g => g.id === newGroupId);
    const todayStr = formatLocalDate();
    const idSet = new Set(studentIds);
    ctx.setStudents(prev => {
      const next = prev.map(s => {
        if (idSet.has(s.id)) {
          const oldGroup = ctx.groups.find(g => g.id === s.groupId);
          return ctx.wrapMutation(buildMovedStudentRecord(s, oldGroup, targetGroup, todayStr));
        }
        return s;
      });
      storage.setItem('dl_students', next);
      return next;
    });
    studentIds.forEach(id => {
      autoSyncEngine.notifyMutation('students', id);
    });

    // Portal auto-update (2026-12-04): same as moveStudent, for the bulk move.
    requestPortalRepublish();
}


export function archiveStudentImpl(ctx: AppCtx, id: string) {ctx.setStudents(prev => {
      const next = prev.map(s => {
        if (s.id === id) {
          // F12 (fourth pass): stamp _fieldUpdatedAt.status on the
          // archive (see archiveGroup) — a concurrent peer edit must
          // not resurrect the archived student on merge.
          return stampFieldTimestamps(s, ctx.wrapMutation({
            ...s,
            status: 'archived',
            archivedGroupId: s.groupId || (s as any).archivedGroupId || '',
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
    void revokePortalAccessForArchivedStudent(id);
}


export function uploadStudentDocumentImpl(ctx: AppCtx, studentId: string, file: File, category: 'homework' | 'exam' | 'doc') {const docId = `doc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const mimeType = file.type || 'application/octet-stream';
    const fileType: 'pdf' | 'image' | 'doc' = mimeType.includes('pdf')
      ? 'pdf'
      : mimeType.includes('image')
      ? 'image'
      : 'doc';
    const uploadedAt = formatLocalDate();

    const rejectOversize = (sizeBytes: number) => {
      ctx.triggerToast(ctx._t(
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
      ctx.setStudents(prev => {
        const next = prev.map(s => {
          if (s.id !== studentId) return s;
          const existingDocs = (s.documents || []).filter(d => d.id !== docId);
          return ctx.wrapMutation({ ...s, documents: [newDoc, ...existingDocs] } as Student);
        });
        storage.setItem('dl_students', next);
        return next;
      });
      autoSyncEngine.notifyMutation('students', studentId);
    };

    // Non-image documents: hard reject before reading anything.
    if (fileType !== 'image' && file.size > ctx.MAX_STUDENT_DOCUMENT_BYTES) {
      rejectOversize(file.size);
      return;
    }

    // Images: downscale/compress first, then enforce the cap on the result.
    if (fileType === 'image') {
      compressPageImageFile(file, 1600, 0.82).then(({ base64Data, mimeType: outMime, sizeBytes }) => {
        if (sizeBytes > ctx.MAX_STUDENT_DOCUMENT_BYTES) {
          rejectOversize(sizeBytes);
          return;
        }
        applyDocumentUrl(`data:${outMime};base64,${base64Data}`, sizeBytes);
      }).catch(() => {
        // Compression failed (e.g. no canvas): fall back to the direct read,
        // still capped by the raw file size.
        if (file.size > ctx.MAX_STUDENT_DOCUMENT_BYTES) {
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
}


export function deleteStudentDocumentImpl(ctx: AppCtx, studentId: string, docId: string) {ctx.setStudents(prev => prev.map(s => s.id === studentId ? ctx.wrapMutation({
      ...s,
      documents: (s.documents || []).filter(d => d.id !== docId)
    } as Student) : s));
}


export function restoreItemImpl(ctx: AppCtx, type: 'student' | 'group' | 'lesson' | 'payment' | 'set', id: string) {const targetId = (id || '').trim();
    const currentPurged = ctx.recentlyDeletedRef.current?.purgedRecords || ctx.recentlyDeleted.purgedRecords || [];
    const purgedIds = new Set(currentPurged.filter(p => p && p.id).map(p => p.id.trim()));
    const purgedGroupIds = new Set(currentPurged.filter(p => p && p.id && p.type === 'group').map(p => p.id.trim()));
    const purgedStudentIds = new Set(currentPurged.filter(p => p && p.id && p.type === 'student').map(p => p.id.trim()));

    // Terminal Purge Rule: once an ID is permanently purged, it can NEVER be restored
    if (purgedIds.has(targetId)) {
      return;
    }

    if (type === 'student') {
      const target = ctx.recentlyDeleted.students.find(d => d.item.id === targetId);
      if (target) {
        const parentGroupId = (target.item.groupId || target.item.archivedGroupId || '').trim();
        if (parentGroupId && purgedGroupIds.has(parentGroupId)) {
          return;
        }
        ctx.setStudents(prev => {
          const exists = prev.some(s => s.id === targetId);
          if (exists) {
            return prev.map(s => s.id === targetId ? ctx.wrapMutation({ ...target.item, deleted: false } as any) : s);
          }
          return [...prev, ctx.wrapMutation({ ...target.item, deleted: false } as any)];
        });
        ctx.setRecentlyDeleted(prev => {
          const next = {
            ...prev,
            students: prev.students.filter(d => d.item.id !== targetId),
            purgedRecords: prev.purgedRecords || [] // NEVER remove tombstones on restore
          };
          ctx.recentlyDeletedRef.current = next;
          storage.setItem('dl_recently_deleted', next);
          return next;
        });
        autoSyncEngine.notifyMutation('students', targetId);
      }
    } else if (type === 'group') {
      const target = ctx.recentlyDeleted.groups.find(d => d.item.id === targetId);
      if (target) {
        ctx.setGroups(prev => {
          const exists = prev.some(g => g.id === targetId);
          if (exists) {
            return prev.map(g => g.id === targetId ? ctx.wrapMutation({ ...target.item, deleted: false } as any) : g);
          }
          return [...prev, ctx.wrapMutation({ ...target.item, deleted: false } as any)];
        });

        // Also restore associated non-purged students and lessons belonging to this group
        const linkedStudents = ctx.recentlyDeleted.students.filter(
          d => (d.item.groupId === targetId || d.item.archivedGroupId === targetId) && !purgedIds.has(d.item.id.trim())
        );
        const linkedStudentIds = new Set(linkedStudents.map(d => d.item.id));
        if (linkedStudents.length > 0) {
          ctx.setStudents(prev => {
            const existingIds = new Set(prev.map(s => s.id));
            const restored = linkedStudents
              .filter(d => !existingIds.has(d.item.id))
              .map(d => ctx.wrapMutation({ ...d.item, groupId: targetId, deleted: false } as any));
            return [
              ...prev.map(s => linkedStudentIds.has(s.id) ? ctx.wrapMutation({ ...s, groupId: targetId, deleted: false } as any) : s),
              ...restored
            ];
          });
          autoSyncEngine.notifyMutation('students', targetId);
        }

        // H12 (2026-12-06): plain deleteGroup unlinks live students without
        // trashing them — re-link the ones recorded on the group trash entry
        // whose groupId is currently empty. A student moved to another group
        // in the meantime (groupId non-empty) is left alone.
        const relinkIds = new Set((target.unlinkedStudentIds || []).filter(Boolean));
        if (relinkIds.size > 0) {
          ctx.setStudents(prev => prev.map(s => relinkIds.has(s.id) && !s.deleted && (s.groupId || '') === '' ? ctx.wrapMutation({ ...s, groupId: targetId } as Student) : s));
          autoSyncEngine.notifyMutation('students', targetId);
        }

        const linkedLessons = ctx.recentlyDeleted.lessons.filter(
          d =>
            d.item.groupId === targetId &&
            !purgedIds.has(d.item.id.trim()) &&
            (!d.item.studentId || !purgedStudentIds.has(d.item.studentId.trim()))
        );
        const linkedLessonIds = new Set(linkedLessons.map(d => d.item.id));
        if (linkedLessons.length > 0) {
          const restoredGroupObj = { ...target.item, deleted: false } as Group;
          ctx.updateFullLessonsStorage(all => {
            const existingIds = new Set(all.map(l => l.id));
            const restored = linkedLessons
              .filter(d => !existingIds.has(d.item.id))
              .map(d => ctx.wrapMutation({ ...d.item, deleted: false } as any));
            const combined = [...all.map(l => linkedLessonIds.has(l.id) ? ctx.wrapMutation({ ...l, deleted: false } as any) : l), ...restored];
            return resequenceScheduledLessonsAfterChange(combined, { groupId: targetId }, {
              group: restoredGroupObj,
              students: ctx.students,
              wrapMutation: ctx.wrapMutation
            });
          });
          autoSyncEngine.notifyMutation('lessons', targetId);
        }

        // H12 (2026-12-06): also restore the payments the cascade wiped
        // (trashed with the group) — current members' payments +
        // unattributed group payments. Archived ex-members' payments were
        // never wiped, so they are not here.
        const linkedPayments = (ctx.recentlyDeleted.payments || []).filter(
          d => (d.item.groupId === targetId || linkedStudentIds.has(d.item.studentId || '')) && !purgedIds.has(d.item.id.trim())
        );
        const linkedPaymentIds = new Set(linkedPayments.map(d => d.item.id));
        if (linkedPayments.length > 0) {
          ctx.updateFullPaymentsStorage(all => {
            const existingIds = new Set(all.map(p => p.id));
            const restored = linkedPayments
              .filter(d => !existingIds.has(d.item.id))
              .map(d => ctx.wrapMutation({ ...d.item, deleted: false } as PaymentRecord));
            return [...all.map(p => linkedPaymentIds.has(p.id) ? ctx.wrapMutation({ ...p, deleted: false } as PaymentRecord) : p), ...restored];
          });
          autoSyncEngine.notifyMutation('payments', targetId);
        }

        ctx.setRecentlyDeleted(prev => {
          const next = {
            ...prev,
            groups: prev.groups.filter(d => d.item.id !== targetId),
            students: prev.students.filter(d => !linkedStudentIds.has(d.item.id)),
            lessons: prev.lessons.filter(d => !linkedLessonIds.has(d.item.id)),
            payments: (prev.payments || []).filter(d => !linkedPaymentIds.has(d.item.id)),
            purgedRecords: prev.purgedRecords || [] // NEVER remove tombstones on restore
          };
          ctx.recentlyDeletedRef.current = next;
          storage.setItem('dl_recently_deleted', next);
          return next;
        });
        autoSyncEngine.notifyMutation('groups', targetId);
      }
    } else if (type === 'payment') {
      // H12 (2026-12-06): restore a single trashed payment record.
      const target = (ctx.recentlyDeleted.payments || []).find(d => d.item.id === targetId);
      if (target) {
        const parentGroupId = (target.item.groupId || '').trim();
        const parentStudentId = (target.item.studentId || '').trim();
        if ((parentGroupId && purgedGroupIds.has(parentGroupId)) || (parentStudentId && purgedStudentIds.has(parentStudentId))) {
          return;
        }
        ctx.updateFullPaymentsStorage(all => {
          const exists = all.some(p => p.id === targetId);
          return exists
            ? all.map(p => p.id === targetId ? ctx.wrapMutation({ ...target.item, deleted: false } as PaymentRecord) : p)
            : [...all, ctx.wrapMutation({ ...target.item, deleted: false } as PaymentRecord)];
        });
        ctx.setRecentlyDeleted(prev => {
          const next = {
            ...prev,
            payments: (prev.payments || []).filter(d => d.item.id !== targetId),
            purgedRecords: prev.purgedRecords || [] // NEVER remove tombstones on restore
          };
          ctx.recentlyDeletedRef.current = next;
          storage.setItem('dl_recently_deleted', next);
          return next;
        });
        autoSyncEngine.notifyMutation('payments', targetId);
      }
    } else if (type === 'lesson') {
      const target = ctx.recentlyDeleted.lessons.find(d => d.item.id === targetId);
      if (target) {
        const parentGroupId = (target.item.groupId || '').trim();
        const parentStudentId = (target.item.studentId || '').trim();
        if ((parentGroupId && purgedGroupIds.has(parentGroupId)) || (parentStudentId && purgedStudentIds.has(parentStudentId))) {
          return;
        }
        const restoredLessonItem = { ...target.item, deleted: false } as Lesson;
        const grp = ctx.groups.find(g => (parentGroupId && g.id === parentGroupId) || (restoredLessonItem.groupName && g.name === restoredLessonItem.groupName));
        const st = ctx.students.find(s => (parentStudentId && s.id === parentStudentId) || (restoredLessonItem.studentName && s.name === restoredLessonItem.studentName));

        const lessonRestorer = (allLessons: Lesson[]) => {
          const exists = allLessons.some(l => l.id === targetId);
          const merged = exists
            ? allLessons.map(l => l.id === targetId ? ctx.wrapMutation(restoredLessonItem) : l)
            : [...allLessons, ctx.wrapMutation(restoredLessonItem)];
          return resequenceScheduledLessonsAfterChange(merged, restoredLessonItem, {
            group: grp,
            student: st,
            students: ctx.students,
            wrapMutation: ctx.wrapMutation
          });
        };

        ctx.updateFullLessonsStorage(lessonRestorer);

        ctx.setRecentlyDeleted(prev => {
          const next = {
            ...prev,
            lessons: prev.lessons.filter(d => d.item.id !== targetId),
            purgedRecords: prev.purgedRecords || [] // NEVER remove tombstones on restore
          };
          ctx.recentlyDeletedRef.current = next;
          storage.setItem('dl_recently_deleted', next);
          return next;
        });
        autoSyncEngine.notifyMutation('lessons', targetId);
      }
    } else if (type === 'set') {
      // M42 (2026-12-06): restore a soft-deleted learning set from the trash.
      const target = (ctx.recentlyDeleted.sets || []).find(d => d.item.id === targetId);
      if (target) {
        ctx.setLernstudioSets(prev => {
          const exists = prev.some(s => s.id === targetId);
          const restored = ctx.wrapMutation({ ...target.item, deleted: false } as any);
          const updated = exists
            ? prev.map(s => s.id === targetId ? restored : s)
            : [...prev, restored];
          storage.setItem('dl_lernstudio_sets', updated);
          return updated;
        });
        ctx.setRecentlyDeleted(prev => {
          const next = {
            ...prev,
            sets: (prev.sets || []).filter(d => d.item.id !== targetId),
            purgedRecords: prev.purgedRecords || [] // NEVER remove tombstones on restore
          };
          ctx.recentlyDeletedRef.current = next;
          storage.setItem('dl_recently_deleted', next);
          return next;
        });
        autoSyncEngine.notifyMutation('lernstudioSets', targetId);
      }
    }
}


export function deleteLernstudioSetImpl(ctx: AppCtx, setId: string) {const target = ctx.lernstudioSets.find(s => s.id === setId);
    if (target) {
      ctx.setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          sets: [{ item: target, deletedAt: new Date().toISOString() }, ...(prev.sets || [])]
        };
        ctx.recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
    }
    ctx.setLernstudioSets(prev => {
      const updated = prev.map(s => s.id === setId ? ctx.wrapDeletion(s) : s);
      storage.setItem('dl_lernstudio_sets', updated);
      return updated;
    });
    autoSyncEngine.notifyMutation('lernstudioSets', setId);
}


export function permanentlyDeleteItemImpl(ctx: AppCtx, type: 'student' | 'group' | 'lesson' | 'payment' | 'set', id: string) {const targetId = (id || '').trim();
    const nowStr = new Date().toISOString();
    const nowMs = Date.now();
    const rev = (ctx.syncRevisionRef.current || 1) + 1;

    const currentRec = ctx.recentlyDeletedRef.current || ctx.recentlyDeleted;
    const allKnownStudents: Student[] = [
      ...ctx.students,
      ...(currentRec.students || []).map(d => d.item)
    ];
    const allKnownLessons: Lesson[] = [
      ...((ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) ? ctx.fullLessonsRef.current : ctx.lessons),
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

    ctx.applyCascadePurgeTombstonesToAppState(newTombstones);
}


export function clearRecentlyDeletedImpl(ctx: AppCtx) {const nowStr = new Date().toISOString();
    const nowMs = Date.now();
    const rev = (ctx.syncRevisionRef.current || 1) + 1;
    const currentRec = ctx.recentlyDeletedRef.current || ctx.recentlyDeleted;

    const groupIdsBeingPurged = new Set<string>(
      (currentRec.groups || []).filter(g => g?.item?.id).map(g => String(g.item.id).trim())
    );
    const studentIdsBeingPurged = new Set<string>(
      (currentRec.students || []).filter(s => s?.item?.id).map(s => String(s.item.id).trim())
    );

    const allKnownStudents: Student[] = [
      ...ctx.students,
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
      ...((ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) ? ctx.fullLessonsRef.current : ctx.lessons),
      ...(currentRec.lessons || []).map(d => d.item)
    ];
    const lessonIdsBeingPurged = new Set<string>(
      (currentRec.lessons || []).filter(l => l?.item?.id).map(l => String(l.item.id).trim())
    );
    // M42 (2026-12-06): emptying the trash also purges trashed sets.
    const setIdsBeingPurged = new Set<string>(
      (currentRec.sets || []).filter(s => s?.item?.id).map(s => String(s.item.id).trim())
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
      ...Array.from(setIdsBeingPurged).map(id => ({ id, type: 'lernstudioSet' as const, purgedAt: nowStr, updatedAt: nowMs, originRevision: rev }))
    ];

    ctx.applyCascadePurgeTombstonesToAppState(newTombstones);
}


export function addLessonImpl(ctx: AppCtx, lessonData: Omit<Lesson, 'id' | 'sessionNumber' | 'totalSessionsInPackage'> & { id?: string }, repeatWeeks: number = 1, opts?: { silent?: boolean }) {const targetGroup = ctx.groups.find(g => (g.id === lessonData.groupId || (g.name && lessonData.groupId && g.name.trim().toLowerCase() === lessonData.groupId.trim().toLowerCase())) && !g.deleted);
    const allLessonsSource = ctx.fullLessonsRef.current.length > 0 ? ctx.fullLessonsRef.current : ctx.lessons;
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

      const existingMatch = activeLessons.find(l => areDuplicateLessons(l, candidate, ctx.students));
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
                groupWeeklySessions: ctx.groupWeeklySessionsRef.current,
                defaultZoomLink: ctx.profile.defaultZoomLink
              })
            : undefined,
          locationAddress: lessonData.type === 'offline' ? (lessonData.locationAddress || targetGroup?.address || '') : undefined,
          scheduleRecurrence: effectiveRecurrence,
          biweeklyWeek: getAlternatingWeek(lessonDate)
        };
        const targetStudent = ctx.students.find(s => (lessonData.studentId && s.id === lessonData.studentId) || (lessonData.studentName && s.name === lessonData.studentName));
        const resolved = resolveLessonCycleNumber(probeLesson, [...activeLessons, ...createdLessons], {
          group: targetGroup,
          student: targetStudent,
          students: ctx.students
        });

        createdLessons.push(ctx.wrapMutation({
          ...probeLesson,
          // UNIFIED numbering (2026-12-11): a new lesson continues from the
          // previous lesson's STORED number, never renumbering existing ones.
          sessionNumber: assignSessionNumberForNewLesson(probeLesson, [...activeLessons, ...createdLessons], {
            group: targetGroup,
            student: targetStudent,
            students: ctx.students
          }),
          totalSessionsInPackage: resolved.totalCycleSessions
        } as Lesson));
      } else {
        // Return existing lesson instead of creating duplicate
        createdLessons.push(existingMatch);
      }
    }

    if (createdLessons.length > 0) {
      const targetStudent = ctx.students.find(s => (lessonData.studentId && s.id === lessonData.studentId) || (lessonData.studentName && s.name === lessonData.studentName));
      ctx.updateFullLessonsStorage(prev => {
        const existingIds = new Set(prev.map(l => l.id));
        const newOnly = createdLessons.filter(cl => !existingIds.has(cl.id));
        const combined = [...prev, ...newOnly];
        return resequenceScheduledLessonsAfterChange(combined, createdLessons[0], {
          group: targetGroup,
          student: targetStudent,
          students: ctx.students,
          wrapMutation: ctx.wrapMutation
        });
      });
      autoSyncEngine.notifyMutation('lessons', createdLessons[0]?.id || 'new');
    }
    if (!opts?.silent && createdLessons.length > 0) {
      ctx.triggerToast(ctx._t(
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
}


export function updateLessonImpl(ctx: AppCtx, id: string, updates: Partial<Lesson>, lessonSnapshot?: Lesson) {const normalizedStudentPaymentsUpdate = updates.studentPayments
      ? normalizeStudentPaymentsForLesson(updates.studentPayments as any, ctx.students)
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
      const isExplicitFieldEdit =
        sanitizedUpdates.status !== undefined ||
        sanitizedUpdates.date !== undefined ||
        sanitizedUpdates.time !== undefined ||
        sanitizedUpdates.report !== undefined;
      let updated = allLessons.map(l => {
        if (l.id === id) {
          found = true;
          previousStatus = l.status;
          previousDate = l.date;
          previousTime = l.time;
          previousGroupId = l.groupId;
          previousGroupName = l.groupName;
          const nextRaw = {
            ...l,
            ...sanitizedUpdates,
            ...(isExplicitFieldEdit ? { isAutoGenerated: false } : {})
          } as Lesson;
          const mutated = stampFieldTimestamps(l, ctx.wrapMutation(nextRaw));
          targetItem = mutated;
          return mutated;
        }
        return l;
      });
      if (!found) {
        const base =
          lessonSnapshot ||
          ((ctx.selectedLesson && ctx.selectedLesson.id === id)
            ? ctx.selectedLesson
            : ctx.lessons.find(l => l.id === id));
        if (base) {
          previousStatus = base.status;
          previousDate = base.date;
          previousTime = base.time;
          previousGroupId = base.groupId;
          previousGroupName = base.groupName;
          const nextRaw = {
            ...base,
            ...sanitizedUpdates,
            ...(isExplicitFieldEdit ? { isAutoGenerated: false } : {})
          } as Lesson;
          const mutated = stampFieldTimestamps(base, ctx.wrapMutation(nextRaw));
          targetItem = mutated;
          updated.unshift(mutated);
        }
      }

      const requiresResequence =
        updates.status === 'cancelled' ||
        (previousStatus === 'cancelled' && Boolean(updates.status)) ||
        (updates.date !== undefined && updates.date !== previousDate) ||
        (updates.time !== undefined && updates.time !== previousTime) ||
        updates.groupId !== undefined ||
        updates.studentId !== undefined;

      // S7-1: moving a projected (l_auto_) lesson off its original slot
      // must tombstone that slot, or the projector recreates the lesson
      // there alongside the moved one. The moved row keeps its id (payment
      // / recording references stay valid); the tombstone is a separate
      // deleted row keyed by the original group+date+time slot.
      if (
        targetItem && previousDate && previousTime &&
        id.startsWith('l_auto_') &&
        ((updates.date !== undefined && updates.date !== previousDate) ||
          (updates.time !== undefined && updates.time !== previousTime)) &&
        !updated.some(l => l.deleted && l.groupId === targetItem!.groupId && l.date === previousDate && l.time === previousTime)
      ) {
        updated = [ctx.wrapDeletion({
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
          const prevGrp = ctx.groups.find(g => g.id === previousGroupId || (previousGroupName && g.name === previousGroupName));
          updated = resequenceScheduledLessonsAfterChange(
            updated,
            { groupId: previousGroupId, groupName: prevGrp?.name || previousGroupName },
            {
              group: prevGrp,
              students: ctx.students,
              wrapMutation: ctx.wrapMutation
            }
          );
        }

        const targetGroupId = targetItem.groupId;
        const targetStudentId = targetItem.studentId;
        const targetStudentName = targetItem.studentName;
        const grp = ctx.groups.find(g => (targetGroupId && g.id === targetGroupId) || (targetItem?.groupName && g.name === targetItem?.groupName));
        const st = ctx.students.find(s => (targetStudentId && s.id === targetStudentId) || (targetStudentName && s.name === targetStudentName));

        // CANCEL COMPACTION inverse (2026-12-11): re-activating a cancelled
        // lesson (un-cancel) takes its old number back and shifts the tail
        // back UP by one. A plain reschedule / group move never passes this.
        const isUncancel = previousStatus === 'cancelled' && Boolean(updates.status) && updates.status !== 'cancelled';
        updated = resequenceScheduledLessonsAfterChange(updated, targetItem, {
          group: grp,
          student: st,
          students: ctx.students,
          wrapMutation: ctx.wrapMutation,
          uncancelShiftUp: isUncancel
        });
      }

      return updated;
    };
    const storagePromise = ctx.updateFullLessonsStorage(updater);
    if (ctx.selectedLesson && ctx.selectedLesson.id === id) {
      ctx.setSelectedLesson(prev => prev ? { ...prev, ...updates } : null);
    }
    autoSyncEngine.notifyMutation('lessons', id);
    // Portal auto-update (2026-12-04): a lesson edit (time / status /
    // group / student) changes the next-lesson slot and attendance. Also
    // covers late-arriving Grain recordings — the background Grain fetch
    // applies matches through updateLesson.
    requestPortalRepublish();
    return storagePromise;
}


export function setLessonSessionNumberAnchorImpl(ctx: AppCtx, 
    lesson: Partial<Lesson>,
    desiredSessionNumber: number,
    targetGroupOverride?: Partial<Group> | null
  ) {if (!lesson || !Number.isFinite(desiredSessionNumber) || desiredSessionNumber < 1) return;
    const fullSource = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) ? ctx.fullLessonsRef.current : ctx.lessons;
    const resolvedGroupId = targetGroupOverride?.id || lesson.groupId;
    const liveGroup = resolvedGroupId
      ? ctx.groups.find(g => g.id === resolvedGroupId)
      : (lesson.groupName ? ctx.groups.find(g => g.name && g.name.trim().toLowerCase() === lesson.groupName!.trim().toLowerCase()) : undefined);
    const liveStudent = lesson.studentId
      ? ctx.students.find(s => s.id === lesson.studentId)
      : (lesson.studentName ? ctx.students.find(s => s.name === lesson.studentName) : undefined);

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
        students: ctx.students
      });
      anchoredGroup = ctx.wrapMutation({
        ...liveGroup,
        ...anchorFields
      } as Group);
      ctx.setGroups(prev => prev.map(g => (g.id === liveGroup.id ? anchoredGroup! : g)));
      autoSyncEngine.notifyMutation('groups', liveGroup.id);
    }

    ctx.updateFullLessonsStorage(allLessons => {
      let updated = [...allLessons];
      let targetIdx = lesson.id ? updated.findIndex(l => l.id === lesson.id) : -1;
      if (targetIdx === -1 && lesson.id) {
        const materialized = ctx.wrapMutation({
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
          ctx.wrapMutation({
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
          { group: anchoredGroup, student: liveStudent, students: ctx.students }
        );
        const queuedAnchoredGroup: Group = { ...anchoredGroup, ...exactAnchorFields };
        // UNIFIED numbering (2026-12-11): this is the ONE explicit manual
        // correction path — it re-derives the anchor lesson and the tail
        // after it from the new anchor, so the correction visibly follows
        // through. Every automatic resequence stays sticky.
        updated = resequenceScheduledLessonsAfterChange(
          updated,
          targetIdx !== -1 ? updated[targetIdx] : lesson,
          { group: queuedAnchoredGroup, student: liveStudent, students: ctx.students, wrapMutation: ctx.wrapMutation, rederiveFromAnchor: true }
        );
      }
      return updated;
    });

    if (ctx.selectedLesson && lesson.id && ctx.selectedLesson.id === lesson.id) {
      ctx.setSelectedLesson(prev =>
        prev ? { ...prev, sessionNumber: clampedDesired, totalSessionsInPackage: totalCycleSessions } : null
      );
    }
    if (lesson.id) {
      autoSyncEngine.notifyMutation('lessons', lesson.id);
    }
}


export function isPaidOrCompletedLessonImpl(ctx: AppCtx, l?: Lesson | null) {if (!l) return false;
    if (l.status === 'completed') return true;
    if (l.paymentStatus === 'paid' && (Number(l.amountPaid) || 0) > 0) return true;
    if ((Number(l.amountPaid) || 0) > 0) return true;
    const entries = [
      ...Object.values(l.studentPayments || {}),
      ...Object.values((l.report?.studentPayments as any) || {}),
    ] as any[];
    return entries.some(e => e && (e.paymentStatus === 'paid' || e.status === 'paid')
      && (Number(e.amountPaid ?? e.amount ?? 0) || 0) > 0);
}


export function deleteLessonImpl(ctx: AppCtx, id: string, lessonSnapshot?: Lesson) {// S7-1: a projected lesson has no stored row and may not be selected;
    // the caller's snapshot materializes it as deleted so the slot stays gone.
    const targetLesson = (ctx.fullLessonsRef.current || ctx.lessons).find(l => l.id === id)
      || (ctx.selectedLesson?.id === id ? ctx.selectedLesson : null)
      || (lessonSnapshot?.id === id ? lessonSnapshot : null);
    if (ctx.isPaidOrCompletedLesson(targetLesson)) {
      ctx.triggerToast(ctx._t('لا يمكن حذف حصة مدفوعة أو مكتملة — ألغِ الحصة بدلًا من ذلك لعكس الدفع.', 'A paid/completed lesson cannot be deleted — cancel it instead so the payment is reversed.', 'Eine bezahlte/abgeschlossene Lektion kann nicht gelöscht werden – bitte stattdessen absagen, damit die Zahlung storniert wird.'));
      return Promise.resolve(ctx.fullLessonsRef.current || ctx.lessons);
    }
    if (targetLesson) {
      ctx.setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          lessons: [{ item: targetLesson, deletedAt: new Date().toISOString() }, ...prev.lessons]
        };
        ctx.recentlyDeletedRef.current = next;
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
          deletedItem = ctx.wrapDeletion(l);
          return deletedItem;
        }
        return l;
      });
      if (!found && targetLesson) {
        deletedItem = ctx.wrapDeletion(targetLesson);
        updated = [deletedItem, ...updated];
      }
      const baseLesson = targetLesson || deletedItem;
      if (baseLesson && baseLesson.status !== 'cancelled') {
        const targetGroupId = baseLesson.groupId;
        const targetStudentId = baseLesson.studentId;
        const targetStudentName = baseLesson.studentName;
        const grp = ctx.groups.find(g => (targetGroupId && g.id === targetGroupId) || (baseLesson.groupName && g.name === baseLesson.groupName));
        const st = ctx.students.find(s => (targetStudentId && s.id === targetStudentId) || (targetStudentName && s.name === targetStudentName));
        updated = resequenceScheduledLessonsAfterChange(updated, { ...baseLesson, deleted: true }, {
          group: grp,
          student: st,
          students: ctx.students,
          wrapMutation: ctx.wrapMutation
        });
      }
      return updated;
    };
    const storagePromise = ctx.updateFullLessonsStorage(updater);
    ctx.setNotifications(prev => prev.map(n => n.lessonId === id ? ctx.wrapDeletion(n) : n));
    if (ctx.selectedLesson?.id === id) {
      ctx.closeLessonControl();
    }
    ctx.refreshCalendarAndDashboard();
    autoSyncEngine.notifyMutation('lessons', id);
    // Portal auto-update (2026-12-04): deleting a lesson changes the
    // next-lesson slot and the attendance counts.
    requestPortalRepublish();
    return storagePromise;
}


export function deleteFutureGroupLessonsImpl(ctx: AppCtx, groupId: string, fromDate: string, currentLessonId?: string, lessonSnapshot?: Lesson) {const grp = ctx.groups.find(g => g.id === groupId);
    const updater = (allLessons: Lesson[]) => {
      let updated = allLessons.map(l => {
        if (l.groupId === groupId && !l.deleted) {
          const isTarget = (currentLessonId && l.id === currentLessonId) || l.date >= fromDate;
          const isModifiable = l.status === 'scheduled' && (!l.report || (!l.report.attendanceStatus && !l.report.teacherNotes));
          // S7-5: never delete a paid/completed row here either.
          if (isTarget && isModifiable && !ctx.isPaidOrCompletedLesson(l)) {
            return ctx.wrapDeletion(l);
          }
        }
        return l;
      });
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
          .map(t => ctx.wrapDeletion(t));
        if (lessonSnapshot && lessonSnapshot.groupId === groupId
          && !updated.some(l => l.id === lessonSnapshot.id)) {
          tombstones.unshift(ctx.wrapDeletion({ ...lessonSnapshot, amountPaid: 0, studentPayments: undefined }));
        }
        updated = [...tombstones, ...updated];
      }
      return updated;
    };
    const storagePromise = ctx.updateFullLessonsStorage(updater);
    if (ctx.selectedLesson && ctx.selectedLesson.groupId === groupId && (ctx.selectedLesson.id === currentLessonId || ctx.selectedLesson.date >= fromDate)) {
      ctx.closeLessonControl();
    }
    autoSyncEngine.notifyMutation('lessons', groupId);
    // Portal auto-update (2026-12-04): deleting a group's future lessons
    // changes the next-lesson slot for every student in the group.
    requestPortalRepublish();
    return storagePromise;
}


export function deleteAllGroupLessonsImpl(ctx: AppCtx, groupId: string, onlyScheduled: boolean = false, lessonSnapshot?: Lesson) {const grp = ctx.groups.find(g => g.id === groupId);
    const updater = (allLessons: Lesson[]) => {
      let updated = allLessons.map(l => {
        if (l.groupId === groupId && !l.deleted) {
          // S7-5: paid/completed rows (and their money) are kept even in
          // delete-all; cancel is the reversing path.
          if (ctx.isPaidOrCompletedLesson(l)) return l;
          if (onlyScheduled) {
            if (l.status === 'scheduled' && !l.report) {
              return ctx.wrapDeletion(l);
            }
            return l;
          }
          return ctx.wrapDeletion(l);
        }
        return l;
      });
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
          .map(t => ctx.wrapDeletion(t));
        if (lessonSnapshot && lessonSnapshot.groupId === groupId
          && !updated.some(l => l.id === lessonSnapshot.id)) {
          tombstones.unshift(ctx.wrapDeletion({ ...lessonSnapshot, amountPaid: 0, studentPayments: undefined }));
        }
        updated = [...tombstones, ...updated];
      }
      return updated;
    };
    const storagePromise = ctx.updateFullLessonsStorage(updater);
    if (ctx.selectedLesson && ctx.selectedLesson.groupId === groupId) {
      ctx.closeLessonControl();
    }
    autoSyncEngine.notifyMutation('lessons', groupId);
    // Portal auto-update (2026-12-04): deleting all of a group's lessons
    // changes the next-lesson slot and attendance for its students.
    requestPortalRepublish();
    return storagePromise;
}


export function closeLessonControlImpl(ctx: AppCtx) {ctx.setIsControlModalOpen(false);
    ctx.setSelectedLesson(null);
}


export function effectL7132Impl(ctx: AppCtx) {if (ctx.activeLessonSession) {
      storage.setItem('dl_active_lesson_session', ctx.activeLessonSession);
    } else {
      storage.removeItem('dl_active_lesson_session');
      clearActiveLessonNotification();
    }
}


export function saveLessonReportImpl(ctx: AppCtx, 
    lessonId: string,
    report: LessonReport,
    packageCount?: number,
    sessionNumber?: number,
    lessonSnapshot?: Lesson
  ) {const targetLesson =
      (ctx.fullLessonsRef.current || []).find(l => l.id === lessonId) ||
      ctx.lessons.find(l => l.id === lessonId) ||
      (ctx.selectedLesson && ctx.selectedLesson.id === lessonId ? ctx.selectedLesson : undefined) ||
      lessonSnapshot;
    if (!targetLesson) return;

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

    const targetGroup = ctx.groups.find(g => g.id === targetLesson.groupId || (g.name && targetLesson.groupId && g.name.trim().toLowerCase() === targetLesson.groupId.trim().toLowerCase()));
    const targetStudentObj = ctx.students.find(s => (targetLesson.studentId && s.id === targetLesson.studentId) || (targetLesson.studentName && s.name === targetLesson.studentName));
    const fullLessonsForCycle = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) ? ctx.fullLessonsRef.current : ctx.lessons;
    const cycleRes = resolveLessonCycleNumber(targetLesson, fullLessonsForCycle, {
      group: targetGroup,
      student: targetStudentObj,
      students: ctx.students
    });
    const isPerLesson = cycleRes.isPerLesson;
    const finalSessionNumber = isPerLesson
      ? 1
      : (sessionNumber !== undefined && sessionNumber > 0
          ? sessionNumber
          : cycleRes.sessionNumber);
    const updatedTotalSessions = isPerLesson ? 1 : (targetGroup?.sessionCount || packageCount || cycleRes.totalCycleSessions || 4);

    // If the teacher explicitly selected a different session number before saving the report,
    // anchor the group to this lesson so resequenceScheduledLessonsAfterChange preserves it!
    let effectiveTargetGroup = targetGroup;
    if (
      targetGroup &&
      !isPerLesson &&
      sessionNumber !== undefined &&
      sessionNumber > 0 &&
      sessionNumber !== cycleRes.sessionNumber
    ) {
      const anchorFields = buildGroupCycleAnchorFields(targetLesson, finalSessionNumber, fullLessonsForCycle, {
        group: targetGroup,
        student: targetStudentObj,
        students: ctx.students
      });
      effectiveTargetGroup = ctx.wrapMutation({
        ...targetGroup,
        ...anchorFields
      } as Group);
      ctx.setGroups(prev => prev.map(g => (g.id === targetGroup.id ? effectiveTargetGroup! : g)));
      autoSyncEngine.notifyMutation('groups', targetGroup.id);
    }

    const finalAmountPaid = report.amountPaid ?? targetLesson.amountPaid;
    const today = formatLocalDate();

    const groupSts = targetLesson.groupId 
      ? ctx.students.filter(s => !s.deleted && s.status !== 'archived' && s.groupId === targetLesson.groupId)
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

    const reportUpdater = (allLessons: Lesson[]) => {
      let found = false;
      const updatedStudentPayments =
        // F-P2-10: never invent a 200 EGP fee for a lesson with no price —
        // unknown amountDue normalizes to 0 ("no fee recorded").
        normalizeStudentPaymentsForLesson(reportPaymentsForSave as any, ctx.students, targetLesson.amountDue ?? 0) || {};

      const updated = allLessons.map(l => {
        if (l.id === lessonId) {
          found = true;
          const mutated = ctx.wrapMutation({
            ...l,
            status: 'completed',
            isAutoGenerated: false,
            sessionNumber: finalSessionNumber,
            totalSessionsInPackage: updatedTotalSessions,
            // X-P1-2: teacherNotes is teacher-private and must never land in
            // topic — the parent portal reads topic as "what was explained".
            // No explanation saved => keep the previous topic (or none).
            topic: report.arabicTopicsExplained || (l as any).topic,
            paymentStatus: report.paymentStatus !== undefined ? report.paymentStatus : (l.paymentStatus || 'pending'),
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
              ctx.wrapMutation({
                ...targetLesson,
                status: 'completed',
                isAutoGenerated: false,
                sessionNumber: finalSessionNumber,
                totalSessionsInPackage: updatedTotalSessions,
                // X-P1-2: teacherNotes is teacher-private and must never land in
                // topic — the parent portal reads topic as "what was explained".
                // No explanation saved => keep the previous topic (or none).
                topic: report.arabicTopicsExplained || (targetLesson as any).topic,
                paymentStatus: report.paymentStatus !== undefined ? report.paymentStatus : (targetLesson.paymentStatus || 'pending'),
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

      const st = ctx.students.find(s => (targetLesson.studentId && s.id === targetLesson.studentId) || (targetLesson.studentName && s.name === targetLesson.studentName));
      const completedPivot = withCompleted.find(l => l.id === lessonId);
      return resequenceScheduledLessonsAfterChange(withCompleted, completedPivot, {
        group: effectiveTargetGroup,
        student: st,
        students: ctx.students,
        wrapMutation: ctx.wrapMutation
      });
    };

    syncEventQueue.enqueue('lesson_updated', { lessonId, status: 'completed', timestamp: Date.now() });
    // DIAG-FLIP (temporary): was the lesson stored, or is this a projected
    // lesson saved via the !found twin-prepend branch?
    const saveWasFound = fullLessonsForCycle.some(l => l && l.id === lessonId);
    diagFlipLog(`SAVE id=${diagFlipShortId(lessonId)} found=${saveWasFound} twin=${!saveWasFound} who=${targetLesson.groupName || targetLesson.studentName || ''}`);
    const lessonUpdatePromise = ctx.updateFullLessonsStorage(reportUpdater, 'saveLessonReport');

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
      const lostFields = detectLostLessonSave(ctx.fullLessonsRef.current || [], lessonId);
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
      return ctx.updateFullLessonsStorage(reportUpdater, 'saveLessonReport-guard-retry').then((rewritten) => {
        // DIAG-FLIP (temporary): did the one retry heal it, or is it
        // still lost (a later writer drops it again)?
        const stillLost = detectLostLessonSave(ctx.fullLessonsRef.current || [], lessonId);
        diagFlipLog(`GUARD save id=${diagFlipShortId(lessonId)} retry ${stillLost.length === 0 ? 'HEALED' : `STILL-LOST fields=${stillLost.join(',')}`}`);
        return rewritten;
      });
    });

    autoSyncEngine.notifyMutation('lessons', lessonId);

    // Auto-sync payment records directly into Payments Center (Zahlungszentrum) based on attended lesson cycles
    const paymentUpdater = (prevPayments: PaymentRecord[]) => {
      let nextPayments = [...prevPayments];
      const latestLessons = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) ? ctx.fullLessonsRef.current : ctx.lessons;

      const targetStudents = groupSts.length > 0
        ? groupSts
        : (targetLesson.studentId
            ? ctx.students.filter(s => s.id === targetLesson.studentId)
            : (targetLesson.studentName ? ctx.students.filter(s => s.name === targetLesson.studentName) : []));

      if (targetStudents.length > 0) {
        targetStudents.forEach(st => {
          // Check attendance status for student in this lesson
          const stAttendance = report.studentAttendance?.[st.id] || report.attendanceStatus || 'present';
          // Only track if student was present or late (attended)
          if (stAttendance === 'absent') return;

          // Determine bundle size and price for student using canonical pricing utility
          const grp = ctx.groups.find(g => g.id === st.groupId || g.id === targetLesson.groupId);
          const { cycleLength: bundleSize, amountDue: bundlePrice } = getStudentCyclePricing(st, grp);

          // Format lesson date as DD/MM/YYYY
          const parts = targetLesson.date.split('-');
          const formattedDate = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : targetLesson.date;

          // Get starting session offset for the first cycle
          const hasPaidPayments = nextPayments.some(p => p.studentId === st.id && p.status === 'paid');
          const startSess = grp?.startingSessionNumber || 1;
          const virtualOffset = !hasPaidPayments && startSess > 1 ? (startSess - 1) : 0;

          // Find open payment record cycle for this student where lesson dates length < bundleSize and status is not fully settled
          // S8-3: never write a report into a deleted / exempted /
          // advance / exemption record — only a genuinely open cycle.
          const openCycleIndex = nextPayments.findIndex(p =>
            p.studentId === st.id &&
            !p.deleted &&
            p.status !== 'paid' &&
            p.status !== 'exempted' &&
            p.paymentType !== 'advance_payment' &&
            p.paymentType !== 'exemption' &&
            (p.lessonDates?.length || 0) < (p.bundleSize || bundleSize)
          );

          // GUARD (push 17 — one lesson = one payment record): the lookup
          // above only finds OPEN records, so a settled (paid) cycle was
          // invisible here and every re-save of the same report minted a
          // twin record (same amount, same date). Before creating anything,
          // look for ANY existing record for this student that already
          // contains this lesson — even if already 'paid'.
          const alreadyBilledRecord = findAlreadyBilledPaymentRecord(nextPayments, st.id, targetLesson.id);
          const alreadyBilledIndex = alreadyBilledRecord ? nextPayments.indexOf(alreadyBilledRecord) : -1;
          
          const stPayChoice = reportPaymentsForSave?.[st.id];

          // Compute how many unbilled lessons this student has right now
          const paidLessonIds = new Set<string>();
          nextPayments.forEach(p => {
            if (p.studentId === st.id && p.status === 'paid' && p.lessonIds) {
              p.lessonIds.forEach(id => paidLessonIds.add(id));
            }
          });
          
          const unbilledCompletedLessons = latestLessons.filter(l => {
             if (l.deleted) return false;
             if (l.status !== 'completed' && l.id !== targetLesson.id) return false;
             
             // Check if lesson belongs to student's group or student individually
             const matchesGroup = st.groupId ? l.groupId === st.groupId : false;
             const matchesStudent = l.studentId ? l.studentId === st.id : (!!l.studentName && l.studentName === st.name);
             if (!matchesGroup && !matchesStudent) return false;

             if (paidLessonIds.has(l.id) && l.id !== targetLesson.id) return false;
             const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || (l.id === targetLesson.id ? stAttendance : 'present');
             if (att === 'absent') return false;
             return true;
          });
          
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
                const matchedLesson = latestLessons.find(l => 
                  ((targetLesson.groupId && l.groupId === targetLesson.groupId) || (st.id && l.studentId === st.id)) && 
                  l.sessionNumber === i
                );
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
                    const matchedLesson = latestLessons.find(l => 
                      ((targetLesson.groupId && l.groupId === targetLesson.groupId) || (st.id && l.studentId === st.id)) && 
                      l.sessionNumber === i
                    );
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
            const prevLessonContribution = lessonAlreadyInRecord
              && (prevEntry?.paymentStatus === 'paid' || prevEntry?.status === 'paid')
              ? (Number(prevEntry?.amountPaid ?? prevEntry?.amount ?? 0) || 0)
              : 0;
            const newLessonAmount = stPayChoice?.status === 'paid' && !(stPayChoice.amount > 0)
              ? (bundlePrice / Math.max(1, bundleSize))
              : stPayChoice?.amount !== undefined
                ? stPayChoice.amount
                : prevLessonContribution;
            const recDue = currentRec.amountDue || bundlePrice;
            const recDiscount = Number(currentRec.discountAmount || 0);
            const curPaid = currentRec.status === 'exempted'
              ? (currentRec.amountPaid || 0)
              : applyLessonPaymentToRecord(currentRec.amountPaid || 0, prevLessonContribution, newLessonAmount);
            const curStatus = currentRec.status === 'exempted'
              ? currentRec.status
              : derivePaymentRecordStatus(curPaid, recDue, recDiscount);

            const updatedRecord: PaymentRecord = ctx.wrapMutation({
              ...currentRec,
              groupId: st.groupId || targetLesson.groupId || '',
              groupName: grp?.name || targetLesson.groupName || 'Gruppe',
              bundleSize: currentRec.bundleSize || bundleSize,
              amountDue: recDue,
              amountPaid: curPaid,
              remainingBalance: computePaymentRemainingBalance(recDue, curPaid, recDiscount),
              dueDate: targetLesson.date,
              lessonIds: updatedIds,
              lessonDates: updatedDates,
              status: curStatus,
              paidDate: curStatus === 'paid' ? today : currentRec.paidDate,
              notes: `Paket (${updatedDates.length}/${currentRec.bundleSize || bundleSize} Lektionen)`
            });

            nextPayments[openCycleIndex] = updatedRecord;
          } else if (alreadyBilledIndex >= 0) {
            // GUARD (push 17): this lesson is already billed — update the
            // existing record in place with the same accumulate math as the
            // open branch (a plain re-save is a no-op: the lesson's previous
            // share is swapped out for the same new amount). Never mint a
            // second record for the same lesson. An exempted record is never
            // re-billed: it is left untouched and no record is created.
            const billedRec = nextPayments[alreadyBilledIndex];
            if (billedRec.status !== 'exempted') {
              const prevEntry: any = targetLesson.studentPayments?.[st.id]
                || (targetLesson.report?.studentPayments as any)?.[st.id];
              const prevLessonContribution = (prevEntry?.paymentStatus === 'paid' || prevEntry?.status === 'paid')
                ? (Number(prevEntry?.amountPaid ?? prevEntry?.amount ?? 0) || 0)
                : 0;
              const newLessonAmount = stPayChoice?.status === 'paid' && !(stPayChoice.amount > 0)
                ? (bundlePrice / Math.max(1, bundleSize))
                : stPayChoice?.amount !== undefined
                  ? stPayChoice.amount
                  : prevLessonContribution;
              const billedDue = billedRec.amountDue || bundlePrice;
              const billedDiscount = Number(billedRec.discountAmount || 0);
              const billedPaid = applyLessonPaymentToRecord(billedRec.amountPaid || 0, prevLessonContribution, newLessonAmount);
              const billedStatus = derivePaymentRecordStatus(billedPaid, billedDue, billedDiscount);
              const mergedIds = [...(billedRec.lessonIds || [])];
              if (!mergedIds.includes(targetLesson.id)) mergedIds.push(targetLesson.id);
              nextPayments[alreadyBilledIndex] = ctx.wrapMutation({
                ...billedRec,
                amountPaid: billedPaid,
                remainingBalance: computePaymentRemainingBalance(billedDue, billedPaid, billedDiscount),
                status: billedStatus,
                lessonIds: mergedIds,
                // Keep the original paid date: a re-save must not make the
                // payment look freshly paid.
                paidDate: billedStatus === 'paid' ? (billedRec.paidDate || today) : billedRec.paidDate
              });
            }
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
                const matchedLesson = latestLessons.find(l => 
                  ((targetLesson.groupId && l.groupId === targetLesson.groupId) || (st.id && l.studentId === st.id)) && 
                  l.sessionNumber === i
                );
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
                    const matchedLesson = latestLessons.find(l => 
                      ((targetLesson.groupId && l.groupId === targetLesson.groupId) || (st.id && l.studentId === st.id)) && 
                      l.sessionNumber === i
                    );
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

            // Prorated amount if partially virtual
            const pricePerSession = bundlePrice / bundleSize;
            const actualCount = initialIds.length;
            const adjustedAmountDue = reachedBundleSize ? bundlePrice : (virtualOffset > 0 ? Math.round(pricePerSession * actualCount) : bundlePrice);

            const initStatus = stPayChoice?.status === 'exempted'
              ? 'exempted'
              : derivePaymentRecordStatus(initPaid, adjustedAmountDue, 0);
            const newRecord: PaymentRecord = ctx.wrapMutation({
              id: `pay_cycle_${st.id}_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
              studentId: st.id,
              studentName: st.name,
              groupId: st.groupId || targetLesson.groupId || '',
              groupName: grp?.name || targetLesson.groupName || 'Gruppe',
              bundleSize: bundleSize,
              amountDue: adjustedAmountDue,
              amountPaid: initPaid,
              remainingBalance: Math.max(0, adjustedAmountDue - initPaid),
              dueDate: targetLesson.date,
              paidDate: initStatus === 'paid' ? today : undefined,
              status: initStatus,
              lessonIds: initialIds,
              lessonDates: initialDates,
              paymentType: bundleSize > 1 ? 'package_bundle' : 'lesson_fee',
              
              notes: `Zahlungszyklus (${bundleSize}er Paket)`,
              createdAt: new Date().toISOString()
            });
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
        ctx.updateFullPaymentsStorage(paymentUpdater)
          .catch(() => ctx.updateFullPaymentsStorage(paymentUpdater))
          .catch(() => ctx.triggerToast(ctx._t('تعذّر حفظ بيانات الدفع — أعد فتح التقرير واحفظه مجدداً.', 'Could not save the payment data — reopen the report and save it again.', 'Die Zahlungsdaten konnten nicht gespeichert werden – bitte den Bericht erneut öffnen und speichern.')))
          .then(() => autoSyncEngine.notifyMutation('payments', lessonId));
      },
      () => ctx.triggerToast(ctx._t('تعذّر حفظ التقرير — حاول مجدداً.', 'Could not save the report — try again.', 'Der Bericht konnte nicht gespeichert werden – bitte erneut versuchen.'))
    );

    // Update students payment status in state
    ctx.setStudents(prev => prev.map(s => {
      if (s.deleted || s.status === 'archived') return s;
      const isGroupMember = targetLesson.groupId && s.groupId === targetLesson.groupId;
      const isIndividual = targetLesson.studentId ? s.id === targetLesson.studentId : (!!targetLesson.studentName && s.name === targetLesson.studentName);

      if (isGroupMember || isIndividual) {
        const stPayChoice = reportPaymentsForSave?.[s.id];
        // If it's a group member, only set paid if this student specifically has paid in stPayChoice
        const newStatus = isGroupMember
          ? (stPayChoice?.status || 'pending')
          : (stPayChoice?.status || report.paymentStatus || s.paymentStatus || 'pending');
        return ctx.wrapMutation({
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
      
      ctx.addAppNotification('⚠️ السايكل اكتملت ومستحق السداد', notifMsg, 'payment', { 
        lessonId,
        groupId: targetLesson.groupId,
        studentId: targetLesson.studentId
      });
    }

    if (ctx.selectedLesson && ctx.selectedLesson.id === lessonId) {
      ctx.setSelectedLesson(prev => prev ? {
        ...prev,
        status: 'completed',
        sessionNumber: finalSessionNumber,
        totalSessionsInPackage: updatedTotalSessions,
        paymentStatus: report.paymentStatus !== undefined ? report.paymentStatus : (prev.paymentStatus || 'pending'),
        amountPaid: report.amountPaid !== undefined ? report.amountPaid : (prev.amountPaid ?? finalAmountPaid),
        report
      } : null);
    }

    if (ctx.activeLessonSession && ctx.activeLessonSession.lessonId === lessonId) {
      const clearedAt = ctx.bumpSettingsTimestamp();
      ctx.activeLessonSessionUpdatedAtRef.current = clearedAt;
      storage.setItem('dl_active_lesson_session_updated_at', clearedAt);
      ctx.setActiveLessonSession(null);
      clearActiveLessonNotification();
      storage.removeItem('dl_active_lesson_session');
      ctx.bumpSyncRevision();
    }

    // Lesson completed: fetch Grain recordings in the background so the
    // recording (and its title options) are already there when the teacher
    // opens the report — no manual Grain sync needed.
    ctx.triggerBackgroundGrainFetch();

    // Lesson saved: the parent portal snapshot is republished from here
    // (2026-11-30 P0 — snapshots publish ONLY on lesson save / cancel, no
    // periodic pass). Debounced ~5s inside the publisher hook.
    requestPortalRepublish();

    /* confetti removed */
    // OLD-17: memoized so the provider value holds its identity across
    // renders that do not touch this function's inputs.
}


export function cancelLessonImpl(ctx: AppCtx, lessonId: string, notes?: string, lessonSnapshot?: Lesson) {syncEventQueue.enqueue('session_cancelled', { lessonId, notes, timestamp: Date.now() });

    // F-P1-5(c): snapshot the lesson BEFORE it is sealed as cancelled, so
    // its paid share can be reversed from the payment records and Finance
    // below. (The lesson updater itself runs async in the storage queue.)
    const cancelTarget = (ctx.fullLessonsRef.current || []).find(l => l.id === lessonId)
      || ctx.lessons.find(l => l.id === lessonId)
      || (ctx.selectedLesson?.id === lessonId ? ctx.selectedLesson : null)
      // Outside quick-cancel (2026-12-08): Home can show a PROJECTED
      // lesson that has no stored row yet and is not selected. Without
      // the shown snapshot this cancel silently no-opped (updater found
      // nothing and had no twin to prepend), while cancelling from
      // inside the modal worked via selectedLesson.
      || (lessonSnapshot?.id === lessonId ? lessonSnapshot : null);
    // Per payment record containing this lesson: how much of the record's
    // collected money belongs to this lesson, and whether the record covers
    // only this lesson (then the debt dies with it).
    const cancelPaymentReversals: { recordId: string; contribution: number; singleLesson: boolean; lessonFee: number }[] = [];
    if (cancelTarget) {
      const cancelPaymentSources = (ctx.fullPaymentsRef.current && ctx.fullPaymentsRef.current.length > 0) ? ctx.fullPaymentsRef.current : ctx.payments;
      cancelPaymentSources.forEach(p => {
        if (!p || p.deleted) return;
        if (!(p.lessonId === lessonId || (p.lessonIds && p.lessonIds.includes(lessonId)))) return;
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
        || (ctx.selectedLesson?.id === lessonId ? ctx.selectedLesson : null)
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

          const mutated = ctx.wrapMutation({
            ...l,
            status: 'cancelled' as LessonStatus,
            isAutoGenerated: false,
            paymentStatus: 'pending' as PaymentStatus,
            report: l.report ? {
              ...l.report,
              // F-P2-8: a cancelled lesson contributes nothing — strip
              // grades, per-student performance, homework, attendance and
              // per-student payment entries from the kept report.
              ...CANCELLED_LESSON_REPORT_STRIP,
              teacherNotes: combinedNotes,
              savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            } : {
              homeworkStatus: 'not_completed' as HomeworkStatus,
              paymentStatus: 'pending',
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
          ctx.wrapMutation({
            ...target,
            status: 'cancelled' as LessonStatus,
            isAutoGenerated: false,
            paymentStatus: 'pending' as PaymentStatus,
            report: {
              homeworkStatus: 'not_completed' as HomeworkStatus,
              paymentStatus: 'pending',
              teacherNotes: combinedNotes,
              savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            }
          } as Lesson)
        );
        updated.unshift(cancelledBase);
      }

      // Re-sequence scheduled lessons after the cancelled lesson in the group or student so session numbering stays continuous
      const grp = ctx.groups.find(g => (targetGroupId && g.id === targetGroupId) || (target?.groupName && g.name === target?.groupName));
      const st = ctx.students.find(s => (targetStudentId && s.id === targetStudentId) || (targetStudentName && s.name === targetStudentName));
      const cancelledPivot = updated.find(l => l.id === lessonId) || (target ? { ...target, status: 'cancelled' as LessonStatus } : null);

      return resequenceScheduledLessonsAfterChange(updated, cancelledPivot, {
        group: grp,
        student: st,
        students: ctx.students,
        wrapMutation: ctx.wrapMutation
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
    const cancelWasFound = (ctx.fullLessonsRef.current || []).some(l => l.id === lessonId) || ctx.lessons.some(l => l.id === lessonId);
    diagFlipLog(`CANCEL id=${diagFlipShortId(lessonId)} target=${cancelTarget ? 'present' : 'absent'} found=${cancelWasFound} twin=${!cancelWasFound && !!cancelTarget}`);
    const runCancelPaymentReversals = () => {
      if (cancelPaymentReversals.length === 0) return Promise.resolve();
      const cancelledDateIso = cancelTarget?.date ? normalizeDateToISO(cancelTarget.date) : '';
      return ctx.updateFullPaymentsStorage(prev => prev.map(p => {
        const plan = cancelPaymentReversals.find(r => r.recordId === p.id);
        if (!plan || p.deleted) return p;
        if (p.lessonId !== lessonId && !(p.lessonIds && p.lessonIds.includes(lessonId))) return p;
        const remainingIds = (p.lessonIds || []).filter(id => id !== lessonId);
        const lessonIdGone = p.lessonId === lessonId || !p.lessonId;
        if (plan.singleLesson || (remainingIds.length === 0 && lessonIdGone)) {
          return ctx.wrapDeletion(p);
        }
        const nextPaid = removeLessonPaymentFromRecord(p.amountPaid || 0, plan.contribution);
        const nextDue = Math.max(0, round2((Number(p.amountDue) || 0) - plan.lessonFee));
        const discount = Number(p.discountAmount || 0);
        const remainingDates = (p.lessonDates || []).filter(d => {
          if (!cancelledDateIso) return true;
          const m = d?.match(/(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{1,2}-\d{1,2})/);
          return !(m && normalizeDateToISO(m[1]) === cancelledDateIso);
        });
        return ctx.wrapMutation({
          ...p,
          amountDue: nextDue,
          amountPaid: nextPaid,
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
            if (r.contribution > 0) ctx.reverseRecordIncomeTransactions(r.recordId, r.contribution);
          });
        }
        autoSyncEngine.notifyMutation('payments', lessonId);
      });
    };
    ctx.updateFullLessonsStorage(updater, 'cancelLesson').then(
      () => {
        // DIAG-FLIP (temporary): did the cancel stick right after the write?
        const afterCancel = (ctx.fullLessonsRef.current || []).find(l => l.id === lessonId);
        diagFlipLog(`CANCEL-DONE id=${diagFlipShortId(lessonId)} status=${afterCancel ? afterCancel.status : 'MISSING'}`);
        return runCancelPaymentReversals()
          .catch(() => runCancelPaymentReversals())
          .catch(() => ctx.triggerToast(ctx._t('تعذّر إلغاء بيانات الدفع للحصة — أعد المحاولة.', 'Could not reverse the payment data for this lesson — try again.', 'Die Zahlungsdaten für diese Lektion konnten nicht storniert werden – bitte erneut versuchen.')));
      },
      () => ctx.triggerToast(ctx._t('تعذّر إلغاء الحصة — حاول مجدداً.', 'Could not cancel the lesson — try again.', 'Die Lektion konnte nicht abgesagt werden – bitte erneut versuchen.'))
    );

    if (ctx.selectedLesson && ctx.selectedLesson.id === lessonId) {
      ctx.setSelectedLesson(prev => prev ? {
        ...prev,
        status: 'cancelled',
        report: prev.report ? {
          ...prev.report,
          // F-P2-8: same strip as the storage updater above.
          ...CANCELLED_LESSON_REPORT_STRIP,
          teacherNotes: notes ? (prev.report.teacherNotes ? `${prev.report.teacherNotes} | Absage-Notiz: ${notes}` : `Absage-Notiz: ${notes}`) : prev.report.teacherNotes
        } : {
          homeworkStatus: 'not_completed',
          paymentStatus: 'pending',
          teacherNotes: notes ? `Absage-Notiz: ${notes}` : 'Lektion abgesagt',
          savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      } : null);
      ctx.closeLessonControl();
    }

    if (ctx.activeLessonSession && ctx.activeLessonSession.lessonId === lessonId) {
      const clearedAt = ctx.bumpSettingsTimestamp();
      ctx.activeLessonSessionUpdatedAtRef.current = clearedAt;
      storage.setItem('dl_active_lesson_session_updated_at', clearedAt);
      ctx.setActiveLessonSession(null);
      clearActiveLessonNotification();
      storage.removeItem('dl_active_lesson_session');
      ctx.bumpSyncRevision();
    }

    storage.removeItem(`dl_draft_report_${lessonId}`);
    autoSyncEngine.notifyMutation('lessons', lessonId);

    // Lesson cancelled: republish the portal snapshot from here (2026-11-30
    // P0 — snapshots publish ONLY on lesson save / cancel). A cancelled
    // lesson changes attendance counts and the next-lesson slot.
    requestPortalRepublish();
    // OLD-17: memoized so the provider value holds its identity across
    // renders that do not touch this function's inputs.
}


export function generateGroupScheduleLessonsImpl(ctx: AppCtx, groupId: string, days: string[], defaultTime: string, numWeeks: number = 52, customDayTimes?: Record<string, string>, groupOverride?: Group) {const targetGroup = groupOverride || ctx.groups.find(g => g.id === groupId && !g.deleted);
    if (!targetGroup) return;

    const effectiveGroup: Group = {
      ...targetGroup,
      scheduleDays: days && days.length > 0 ? days : targetGroup.scheduleDays,
      scheduleTime: defaultTime || targetGroup.scheduleTime,
      scheduleDayTimes: customDayTimes || targetGroup.scheduleDayTimes,
    };

    const slots = getGroupScheduleSlots(effectiveGroup);
    if (slots.length === 0) return;

    const newLessons: Lesson[] = [];
    const today = new Date();

    const activeLessons = ctx.lessons.filter(l => !l.deleted && l.status !== 'cancelled');
    const existingSlotSet = buildLessonSlotSet(activeLessons);
    // M21 (2026-12-06): the session-number anchor is the LATEST lesson's
    // sessionNumber, not the COUNT of lessons. Counting drifted whenever
    // lessons were deleted or the cycle restarted: e.g. a group on session
    // 3 of 4 with only 1 surviving lesson would restart numbering at 2
    // instead of continuing at 4. With no lessons yet, the anchor is
    // startingSessionNumber − 1.
    const groupLessonsSorted = activeLessons
      .filter(l => l.groupId === groupId)
      .sort((a, b) => {
        const dateCmp = (normalizeDateToISO(a.date) || '').localeCompare(normalizeDateToISO(b.date) || '');
        if (dateCmp !== 0) return dateCmp;
        const timeCmp = (normalizeTime(a.time) || '').localeCompare(normalizeTime(b.time) || '');
        if (timeCmp !== 0) return timeCmp;
        return (a.sessionNumber || 0) - (b.sessionNumber || 0);
      });
    const latestGroupLesson = groupLessonsSorted[groupLessonsSorted.length - 1];
    const sessionSequenceAnchor = latestGroupLesson
      ? (latestGroupLesson.sessionNumber || 0)
      : ((targetGroup.startingSessionNumber || 1) - 1);
    const isPerLesson = isGroupPerLesson(targetGroup);
    const perSessionPrice = isPerLesson && targetGroup.pricePerSession
      ? targetGroup.pricePerSession
      : Math.round((targetGroup.monthlyPackagePrice || 0) / (targetGroup.sessionCount || 4));

    const checkOverlap = (l1: { date: string; time: string; durationMinutes: number }, l2: { date: string; time: string; durationMinutes: number }) => {
      if (l1.date !== l2.date) return false;
      const getMinutes = (timeStr: string) => {
        const [h, m] = (timeStr || "00:00").split(':').map(Number);
        return (h || 0) * 60 + (m || 0);
      };
      const start1 = getMinutes(l1.time);
      const end1 = start1 + (l1.durationMinutes || 60);
      const start2 = getMinutes(l2.time);
      const end2 = start2 + (l2.durationMinutes || 60);
      return start1 < end2 && start2 < end1;
    };

    for (let dayOffset = 0; dayOffset < numWeeks * 7; dayOffset++) {
      const d = new Date();
      d.setDate(today.getDate() + dayOffset);
      const dayNum = d.getDay();

      const matchingSlots = slots.filter(s => getDayNumber(s.day) === dayNum);

      for (const matchingSlot of matchingSlots) {
        // Alternating week check (Week A vs Week B)
        if (!isDateMatchingGroupRecurrence(targetGroup.scheduleRecurrence, d)) {
          continue;
        }

        const dateStr = formatLocalDate(d);
        const sessionTime = matchingSlot.time || defaultTime || '17:00';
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
          
          // Conflict check against other distinct groups
          const hasConflict = activeLessons.some(l => 
            l.groupId !== groupId && 
            checkOverlap(dummyLesson, l)
          ) || newLessons.some(l => checkOverlap(dummyLesson, l));
          
          if (!hasConflict) {
            existingSlotSet.add(slotKey);
            newLessons.push(ctx.wrapMutation({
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
              sessionNumber: isPerLesson ? 1 : ((((sessionSequenceAnchor + newLessons.length) % (targetGroup.sessionCount || 4)) + 1)),
              totalSessionsInPackage: isPerLesson ? 1 : (targetGroup.sessionCount || 4),
              status: 'scheduled',
              paymentStatus: targetGroup.type === 'offline' ? undefined : 'pending',
              amountDue: perSessionPrice,
              amountPaid: 0,
              meetingLink: targetGroup.type === 'online'
                ? resolveActiveMeetingLinkForLesson({
                    group: targetGroup,
                    lesson: { groupId: targetGroup.id, date: dateStr, time: sessionTime },
                    groupWeeklySessions: ctx.groupWeeklySessionsRef.current,
                    defaultZoomLink: ctx.profile.defaultZoomLink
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
    return ctx.updateFullLessonsStorage(prev => {
      // Soft-delete stale future scheduled lessons of this group that don't match the new alternating week recurrence
      let cleanedPrev = prev;
      if (targetGroup.scheduleRecurrence && targetGroup.scheduleRecurrence !== 'weekly') {
        cleanedPrev = prev.map(l => {
          if (l.groupId !== groupId) return l;
          if (l.deleted || l.status !== 'scheduled' || l.date < todayIso) return l;
          if (l.report?.attendanceStatus || l.report?.teacherNotes || (l.amountPaid && l.amountPaid > 0)) return l;
          if (!isDateMatchingGroupRecurrence(targetGroup.scheduleRecurrence, l.date)) {
            return ctx.wrapDeletion(l);
          }
          return l;
        });
      }

      if (newLessons.length === 0) {
        return cleanedPrev;
      }

      const existingIds = new Set(cleanedPrev.map(l => l.id));
      const prevSlotSet = buildLessonSlotSet(cleanedPrev);
      const deduplicated = newLessons.filter(
        nl => !existingIds.has(nl.id) && !prevSlotSet.has(makeLessonSlotKey(nl.groupId || '', nl.date, nl.time))
      );
      const combined = deduplicated.length > 0 ? [...cleanedPrev, ...deduplicated] : cleanedPrev;
      return resequenceScheduledLessonsAfterChange(combined, { groupId: targetGroup.id }, {
        group: targetGroup,
        students: ctx.students,
        wrapMutation: ctx.wrapMutation
      });
    });
}


export function addQuickLessonImpl(ctx: AppCtx, data: Omit<Lesson, 'id' | 'sessionNumber' | 'totalSessionsInPackage' | 'groupId' | 'groupName'> & {
    studentName: string;
    quickStudentPhone?: string;
    quickParentPhone?: string;
    quickNotes?: string;
  }) {// Check if an active lesson on this date & time already exists for this student
    const existing = ctx.lessons.find(l => !l.deleted && l.status !== 'cancelled' && areDuplicateLessons(l, {
      id: 'quick_check',
      studentName: data.studentName,
      date: data.date,
      time: data.time,
      durationMinutes: data.durationMinutes
    }, ctx.students));

    if (existing) {
      return existing;
    }

    const newLesson: Lesson = ctx.wrapMutation({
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
      meetingLink: data.type === 'online' ? (data.meetingLink || ctx.profile.defaultZoomLink) : undefined,
      locationAddress: data.type === 'offline' ? (data.locationAddress || 'Kairo Schulungsraum') : undefined,
    } as Lesson);

    ctx.setLessons(prev => [newLesson, ...prev]);

    // Create corresponding payment record so it reflects in Revenue & Reports
    // M22 (2026-12-06): no explicit account → the DEFAULT cash account.
    const targetAccountId = resolveFinanceAccountId(undefined, ctx.financeAccounts);
    const finalStatus = data.paymentStatus || (data.amountPaid >= data.amountDue ? 'paid' : data.amountPaid > 0 ? 'partial' : 'pending');
    const newPayId = `p_ql_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const newPayment: PaymentRecord = ctx.wrapMutation({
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

    ctx.updateFullLessonsStorage(prev => [newLesson, ...prev.filter(l => l.id !== newLesson.id)]);
    ctx.updateFullPaymentsStorage(prev => [newPayment, ...prev.filter(p => p.id !== newPayment.id)]);

    if ((data.amountPaid || 0) > 0) {
      ctx.addFinanceTransaction({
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
}


export function convertQuickLessonToStudentImpl(ctx: AppCtx, lessonId: string) {const targetLesson = ctx.lessons.find(l => l.id === lessonId);
    if (!targetLesson || !targetLesson.studentName) return null;

    let defaultGroup = ctx.groups[0];
    if (!defaultGroup) {
      defaultGroup = ctx.addGroup({
        name: 'Einzelunterricht (1-on-1)',
        grade: targetLesson.grade || resolveDefaultGrade(ctx.groups, ctx.profile.defaultGrade),
        type: targetLesson.type || 'online',
        monthlyPackagePrice: 0,
        sessionCount: 4,
        color: '#3b82f6'
      }, { silent: true });
    }

    const newStudent: Student = ctx.wrapMutation({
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

    ctx.setStudents(prev => [newStudent, ...prev]);

    // Convert all matching quick lessons to permanent student lessons
    ctx.updateFullLessonsStorage(prev => prev.map(l => {
      if (l.studentName === targetLesson.studentName && (l.isQuickLesson || l.groupId === 'quick_group')) {
        return ctx.wrapMutation({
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
    ctx.updateFullPaymentsStorage(prev => prev.map(p => {
      if (p.studentName === targetLesson.studentName) {
        return ctx.wrapMutation({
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
}


export async function executeSmartLessonCleanupImpl(ctx: AppCtx, forceFull = false) {const currentLessons = ctx.fullLessonsRef.current || ctx.lessons || [];
    const analysis = analyzeLessonCleanup(currentLessons, ctx.groups, ctx.students, ctx.payments, ctx.financeTransactions);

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

    const res = await executeLessonCleanup(currentLessons, analysis);

    // FIX (2026-12-07, quick-complete flip-back race): NEVER write back a
    // lessons list captured before an await. executeLessonCleanup's archive
    // I/O takes seconds; any complete/cancel landing in that window was
    // erased by the old setLessons(res.cleanedLessons) write-back, which is
    // why a quick-complete flipped back ~1 s later and a cancel wiped an
    // earlier good completion. Prune by id from the FRESH list instead,
    // through the same serialized queue every other lesson writer uses —
    // concurrent completions survive.
    const remaining = await ctx.updateFullLessonsStorage((all) => all.filter((l) => !prunableIds.has(l.id)));

    // P2-24: the automatic run only archives locally (no external copy).
    // Record what it pruned so the cleanup card can show it and warn that
    // the archive lives on this device only.
    if (res.prunedCount > 0) {
      recordLastAutoCleanupSummary({
        date: formatLocalDateStr(new Date()),
        prunedCount: res.prunedCount,
        prunedLessonIds: res.prunedLessons.map((l) => l.id),
        archiveKey: PRUNED_LESSONS_BACKUP_KEY
      });
    }

    // Notify auto-sync engine of cleanup
    autoSyncEngine.notifyMutation('lessons', 'cleanup_batch');
    return { prunedCount: res.prunedCount, remainingCount: remaining.length };
}


export function effectL11560Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current || !ctx.lessons || ctx.lessons.length === 0) return;
    const todayStr = formatLocalDateStr(new Date());
    const lastCleanDate = localStorage.getItem(LAST_CLEANUP_DATE_KEY);
    if (lastCleanDate !== todayStr) {
      const timer = setTimeout(() => {
        ctx.executeSmartLessonCleanup(false).catch(err => console.warn('Daily auto-cleanup error:', err));
      }, 5000);
      return () => clearTimeout(timer);
    }
}


export function openLessonControlImpl(ctx: AppCtx, lesson: Lesson) {ctx.setSelectedLesson(lesson);
    ctx.setIsControlModalOpen(true);
}


export function startActiveLessonTimerImpl(ctx: AppCtx, lesson: Lesson) {// G8 (sixth-pass 2026-12-07): the active-lesson session is a singleton
    // — starting lesson B while lesson A is running used to replace A's
    // session outright, discarding A's accumulated seconds, while A stayed
    // `in_progress` with no session (and re-opening A auto-started a fresh
    // 0:00 timer). REFUSE instead: keep the existing session untouched and
    // tell the caller (return value) so it can warn. The teacher ends or
    // pauses A first; B stays `in_progress` (the caller marks that) and its
    // timer starts when B's control modal is opened with no session running
    // (LessonControlModal auto-start effect). Restarting the SAME lesson's
    // timer is still allowed.
    if (ctx.activeLessonSession && ctx.activeLessonSession.lessonId !== lesson.id) {
      console.warn(
        `[G8] startActiveLessonTimer refused: lesson ${ctx.activeLessonSession.lessonId} already has a running timer session; ` +
        `not starting a second session for lesson ${lesson.id}. End or pause the first lesson first.`
      );
      return false;
    }
    const startTimeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const now = ctx.bumpSettingsTimestamp();
    const targetGroup = ctx.groups.find(g => g.id === lesson.groupId);
    const resolvedDuration = lesson.durationMinutes || targetGroup?.lessonDurationMinutes || (ctx.profile as any).defaultLessonDuration || 60;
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
    ctx.activeLessonSessionUpdatedAtRef.current = now;
    storage.setItem('dl_active_lesson_session_updated_at', now);
    ctx.setActiveLessonSession(session);
    ctx.updateLesson(lesson.id, { status: 'in_progress' });
    ctx.bumpSyncRevision();
    return true;
}


export function pauseActiveLessonTimerImpl(ctx: AppCtx) {if (!ctx.activeLessonSession || !ctx.activeLessonSession.isRunning) return;
    const now = ctx.bumpSettingsTimestamp();
    const elapsed = Math.max(0, Math.floor((now - ctx.activeLessonSession.startedAt) / 1000));
    ctx.activeLessonSessionUpdatedAtRef.current = now;
    storage.setItem('dl_active_lesson_session_updated_at', now);
    ctx.setActiveLessonSession({
      ...ctx.activeLessonSession,
      isRunning: false,
      accumulatedSeconds: ctx.activeLessonSession.accumulatedSeconds + elapsed,
      updatedAt: now
    });
    ctx.bumpSyncRevision();
}


export function resumeActiveLessonTimerImpl(ctx: AppCtx) {if (!ctx.activeLessonSession || ctx.activeLessonSession.isRunning) return;
    const now = ctx.bumpSettingsTimestamp();
    ctx.activeLessonSessionUpdatedAtRef.current = now;
    storage.setItem('dl_active_lesson_session_updated_at', now);
    ctx.setActiveLessonSession({
      ...ctx.activeLessonSession,
      isRunning: true,
      startedAt: now,
      updatedAt: now
    });
    ctx.bumpSyncRevision();
}


export function endActiveLessonTimerImpl(ctx: AppCtx) {const now = ctx.bumpSettingsTimestamp();
    ctx.activeLessonSessionUpdatedAtRef.current = now;
    storage.setItem('dl_active_lesson_session_updated_at', now);
    ctx.setActiveLessonSession(null);
    clearActiveLessonNotification();
    storage.removeItem('dl_active_lesson_session');
    ctx.bumpSyncRevision();
}


export function cancelActiveLessonTimerImpl(ctx: AppCtx) {if (ctx.activeLessonSession) {
      ctx.cancelLesson(ctx.activeLessonSession.lessonId, 'Abgebrochen während der laufenden Sitzung');
    }
    const now = ctx.bumpSettingsTimestamp();
    ctx.activeLessonSessionUpdatedAtRef.current = now;
    storage.setItem('dl_active_lesson_session_updated_at', now);
    ctx.setActiveLessonSession(null);
    clearActiveLessonNotification();
    storage.removeItem('dl_active_lesson_session');
    ctx.bumpSyncRevision();
}


export function enrichedStudentsImpl(ctx: AppCtx) {// Map studentId -> Set of paid lesson IDs for fast lookup
    const studentPaidLessons = new Map<string, Set<string>>();
    ctx.payments.forEach(p => {
      if (p.status === 'paid' && p.lessonIds && p.lessonIds.length > 0) {
        const stId = p.studentId;
        if (stId) {
          if (!studentPaidLessons.has(stId)) {
            studentPaidLessons.set(stId, new Set<string>());
          }
          p.lessonIds.forEach(id => studentPaidLessons.get(stId)!.add(id));
        }
      }
    });

    return ctx.students.map(st => {
      const grp = ctx.groups.find(g => g.id === st.groupId);
      const { cycleLength } = getStudentCyclePricing(st, grp);
      const paidIds = studentPaidLessons.get(st.id) || new Set<string>();

      const unbilledCompletedCount = ctx.lessons.filter(l => {
        if (l.status !== 'completed') return false;
        const matchesGroup = grp ? l.groupId === grp.id : false;
        const matchesStudent = l.studentId ? l.studentId === st.id : (!!l.studentName && l.studentName === st.name);
        if (!matchesGroup && !matchesStudent) return false;

        const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || 'present';
        if (att === 'absent') return false;

        if (paidIds.has(l.id)) return false;

        return true;
      }).length;

      const packageProgress = unbilledCompletedCount === 0 ? 0 : (unbilledCompletedCount % cycleLength || cycleLength);

      return {
        ...st,
        packageProgress,
        totalLessonsCount: cycleLength
      };
    });
}


export function effectL11725Impl(ctx: AppCtx) {const timer = setTimeout(() => {
      syncAllWidgetsToNative({
        lessons: ctx.lessons,
        students: ctx.students,
        payments: ctx.payments,
        todos: ctx.todos,
        groups: ctx.groups,
        profile: ctx.profile,
        financeInstallments: ctx.financeInstallments,
        financeRecurring: ctx.financeRecurring,
        activeSession: ctx.activeLessonSession ? {
          id: ctx.activeLessonSession.lessonId,
          groupName: ctx.activeLessonSession.groupName,
          startTime: ctx.activeLessonSession.startedAt,
          attendanceCount: 0
        } : null
      }).catch(err => console.warn('Master widget sync error:', err));
    }, 4000);
    return () => clearTimeout(timer);
}


export function activeGroupsImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.groups));
}


export function activeStudentsImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.enrichedStudents));
}


export function activeLessonsImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.lessons));
}


export function activeLernstudioSetsImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.lernstudioSets));
}
