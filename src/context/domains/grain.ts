/**
 * grain domain — extracted from src/context/AppContext.tsx
 * (refactor 2026-12-11, candidate 1). Grain / Zoom domain: Zoom meeting records, Grain recording matches, weekly sessions and background Grain fetch.
 *
 * Each function takes the shared `ctx` store as its first argument;
 * `ctx.<name>` is exactly what the original code read as `<name>`.
 * Behaviour-preserving: bodies are the original bodies, only renamed.
 */

import type { AppCtx } from './ctx';
import { DEFAULT_ZOOM_TIMEZONE, reconcileGroupWeeklySessions, resolveActiveMeetingLinkForLesson } from '../../services/zoomSessionStandardizer';
import { AICertificateBackground, AccentColor, ActiveLessonSession, AppLanguage, AttendanceStatus, BackupData, BackupIntegrityReport, CertificateRecord, Complaint, FinanceAccount, FinanceCategory, FinanceInstallment, FinanceNotification, FinanceRecurring, FinanceTransaction, GrainRecordingMatch, Group, GroupWeeklySession, HodGermanStudent, HomeworkStatus, InspirationDisplayMethod, InspirationFrequency, InspirationMessage, InspirationSettings, InspirationSource, Lesson, LessonReport, LessonStatus, NotificationItem, NotificationSettings, P2pHostStartResult, PaymentPlanType, PaymentRecord, PaymentStatus, PendingOutboxSummary, PresenceRoomState, PurgedRecordTombstone, RecentlyDeletedData, ScheduledNotificationItem, SchoolNote, Student, StudentActionPlan, StudentDocument, StudentPaymentDetail, SyncCycleReport, SyncHistoryEntry, SyncStatus, TeacherProfile, TeacherSettingsRecord, TodoItem, VisitRecord, ZoomMeetingHistory, ZoomMeetingRecord } from '../../types';
import { autoSyncEngine } from '../../services/sync/autoSyncEngine';
import { ZoomPersistenceVerificationResult, autoSyncPendingZoomSessions, loadZoomUiMeta, persistZoomWorkspaceDurably, sanitizeZoomRecordForStorage } from '../../services/zoomService';
import { collectLessonGrainRecordingIds, hasAnyRecordingMirror } from '../../shared/recordingMirrors';
import { diagFlipLog, diagFlipMergeDecisions, diagFlipRefAssign, diagFlipScanDuplicates, diagFlipShortId, diagFlipStorageOp } from '../../utils/diagFlipLog';
import { enforcePurgedTombstonesOnWorkspace, mergeDismissedDashboardLessons, mergeEntities, mergePurgedTombstones, mergeRecentlyDeleted, stampFieldTimestamps } from '../../services/sync/mergeEngine';
import { detectLocalOriginPlatform, getActiveRecords, trackLocalDeletion, trackLocalMutation } from '../../services/sync/mutationTracker';
import { isMeetGroup } from '../../utils/groupPlatformUtils';
import { GRAIN_LIBRARY_CHANGED_EVENT, addRemovedGrainLibraryIds, loadGrainGroupLearningRecords, loadGrainIntegrationMeta, loadRemovedGrainLibraryIds, sanitizeGrainGroupLearningRecord, saveGrainGroupLearningRecords, syncGrainRecordingsIncrementally } from '../../services/grainService';
import { recordStoragePersistenceFailure, storage } from '../../services/storageService';
import { requestPortalRepublish } from '../../shared/portalPublishEvents';
export function effectL2445Impl(ctx: AppCtx) {ctx.groupWeeklySessionsRef.current = ctx.groupWeeklySessions;
    if (!ctx.isInitializedRef.current) return;
    storage
      .setItem('glueck_group_weekly_sessions_v1', ctx.groupWeeklySessions.map((x) => sanitizeZoomRecordForStorage(x)))
      .catch((err) => recordStoragePersistenceFailure('glueck_group_weekly_sessions_v1', err, 'AppContext:autoSave'));
}


export function effectL2458Impl(ctx: AppCtx) {ctx.zoomMeetingRecordsRef.current = ctx.zoomMeetingRecords;
    if (!ctx.isInitializedRef.current) return;
    storage
      .setItem('glueck_zoom_meeting_records_v1', ctx.zoomMeetingRecords.map((x) => sanitizeZoomRecordForStorage(x)))
      .catch((err) => recordStoragePersistenceFailure('glueck_zoom_meeting_records_v1', err, 'AppContext:autoSave'));
}


export function effectL2471Impl(ctx: AppCtx) {ctx.zoomMeetingHistoryRef.current = ctx.zoomMeetingHistory;
    if (!ctx.isInitializedRef.current) return;
    storage
      .setItem('glueck_zoom_meeting_history_v1', ctx.zoomMeetingHistory.map((x) => sanitizeZoomRecordForStorage(x)))
      .catch((err) => recordStoragePersistenceFailure('glueck_zoom_meeting_history_v1', err, 'AppContext:autoSave'));
}


export function effectL2483Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage
      .setItem('glueck_grain_recording_matches_v1', ctx.grainRecordingMatches.map((x) => sanitizeZoomRecordForStorage(x)))
      .catch((err) => recordStoragePersistenceFailure('glueck_grain_recording_matches_v1', err, 'AppContext:autoSave'));
}


export async function applyZoomWorkspaceSnapshotImpl(ctx: AppCtx, snapshot: {
    sessions?: GroupWeeklySession[];
    records?: ZoomMeetingRecord[];
    history?: ZoomMeetingHistory[];
    matches?: GrainRecordingMatch[];
  }) {const cleanedSessions = snapshot.sessions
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
      ctx.groupWeeklySessionsRef.current = cleanedSessions;
      ctx.setGroupWeeklySessions(cleanedSessions);
      autoSyncEngine.notifyMutation('groupWeeklySessions', 'bulk_zoom_update');

      // Automatically refresh meetingLink on upcoming/in-progress online lessons so every
      // reminder, schedule card, and open-Zoom button immediately reflects canonical approved links
      // without touching completed/cancelled historical lessons.
      const refreshLessonMeetingLink = (l: Lesson): Lesson => {
        if (l.deleted || l.type !== 'online' || !l.groupId) return l;
        if (l.status !== 'scheduled' && l.status !== 'in_progress') return l;
        const resolved = resolveActiveMeetingLinkForLesson({
          group: ctx.groups.find(g => g.id === l.groupId),
          groupId: l.groupId,
          lesson: l,
          groupWeeklySessions: cleanedSessions
        });
        const nextLink = resolved || undefined;
        if ((l.meetingLink || undefined) === nextLink) return l;
        return ctx.wrapMutation({
          ...l,
          meetingLink: nextLink
        } as Lesson);
      };

      ctx.setLessons((prev) => {
        let changed = false;
        const next = prev.map((l) => {
          const updated = refreshLessonMeetingLink(l);
          if (updated !== l) changed = true;
          return updated;
        });
        return changed ? next : prev;
      });
      await ctx.updateFullLessonsStorage((all) => {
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
      ctx.zoomMeetingRecordsRef.current = cleanedRecords;
      ctx.setZoomMeetingRecords(cleanedRecords);
      autoSyncEngine.notifyMutation('zoomMeetingRecords', 'bulk_zoom_update');
    }
    if (cleanedHistory) {
      ctx.zoomMeetingHistoryRef.current = cleanedHistory;
      ctx.setZoomMeetingHistory(cleanedHistory);
      autoSyncEngine.notifyMutation('zoomMeetingHistory', 'bulk_zoom_update');
    }
    if (cleanedMatches) {
      ctx.setGrainRecordingMatches(cleanedMatches);
      autoSyncEngine.notifyMutation('grainRecordingMatches', 'bulk_zoom_update');
    }
    ctx.bumpSyncRevision();
    return persistRes;
}


export async function triggerAutoZoomSyncImpl(ctx: AppCtx, targetGroups?: Group[]) {if (ctx.zoomAutoSyncInFlightRef.current) return;
    if (!loadZoomUiMeta().connected) return;
    const groupsToSync = (targetGroups && targetGroups.length > 0 ? targetGroups : ctx.groups)
      .filter((g) => g && !g.deleted && g.type === 'online' && g.status !== 'archived' && !isMeetGroup(g));
    if (groupsToSync.length === 0) return;
    ctx.zoomAutoSyncInFlightRef.current = true;
    try {
      const result = await autoSyncPendingZoomSessions({
        groups: groupsToSync,
        sessions: ctx.groupWeeklySessionsRef.current,
        records: ctx.zoomMeetingRecordsRef.current,
        history: ctx.zoomMeetingHistoryRef.current,
        timezone: ctx.profile.defaultZoomTimezone || loadZoomUiMeta().defaultTimezone || DEFAULT_ZOOM_TIMEZONE
      });
      if (!result.attempted || result.processedSessionIds.length === 0) return;
      const persistRes = await ctx.applyZoomWorkspaceSnapshot({
        sessions: result.sessions,
        records: result.records,
        history: result.history
      });
      if (!persistRes.ok || !persistRes.verified) {
        // Keep the pending state visible; the teacher can still sync manually
        // from the sessions panel.
        return;
      }
    } catch {
      // Background only: never break group create/update flows.
    } finally {
      ctx.zoomAutoSyncInFlightRef.current = false;
    }
}


export function effectL2630Impl(ctx: AppCtx) {if (ctx.hasRunBackgroundSyncOnInitRef.current) return;
    if (!ctx.groups || ctx.groups.length === 0) return;
    // S8-101: mark as run only when the timer actually fires — a groups
    // change inside the 1.5s window used to clear the timer while the
    // flag stayed set, cancelling the initial Zoom/Grain sync forever.
    const timer = setTimeout(() => {
      ctx.hasRunBackgroundSyncOnInitRef.current = true;
      void ctx.triggerAutoZoomSync();
      void ctx.triggerBackgroundGrainFetch({ onlyIfRecentUnlinked: true });
    }, 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
}


export function reconcileGroupSessionsStateImpl(ctx: AppCtx, group: Group, options?: { includeOffline?: boolean }) {const tz = ctx.profile.defaultZoomTimezone || loadZoomUiMeta().defaultTimezone || DEFAULT_ZOOM_TIMEZONE;
    const hasExistingOfflineForGroup = ctx.groupWeeklySessionsRef.current.some(
      (s) => s && !s.deleted && s.groupId === group.id && s.sessionMode === 'offline'
    );
    const shouldIncludeOffline =
      typeof options?.includeOffline === 'boolean'
        ? options.includeOffline
        : group.type !== 'online' && (Boolean(ctx.profile.includeOfflineInGoogleCalendar) || hasExistingOfflineForGroup);

    const rec = reconcileGroupWeeklySessions({
      group,
      existingSessions: ctx.groupWeeklySessionsRef.current,
      timezone: tz,
      includeOffline: shouldIncludeOffline
    });
    const cleanedSessions = rec.sessions.map((x) => sanitizeZoomRecordForStorage(x));
    ctx.groupWeeklySessionsRef.current = cleanedSessions;
    ctx.setGroupWeeklySessions(cleanedSessions);
    storage.setItem('glueck_group_weekly_sessions_v1', cleanedSessions);
    autoSyncEngine.notifyMutation('groupWeeklySessions', group.id);

    if (rec.historyEntries.length > 0) {
      const cleanedHistory = [...rec.historyEntries, ...ctx.zoomMeetingHistoryRef.current]
        .slice(0, 2000)
        .map((x) => sanitizeZoomRecordForStorage(x));
      ctx.zoomMeetingHistoryRef.current = cleanedHistory;
      ctx.setZoomMeetingHistory(cleanedHistory);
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
}


export function effectL3137Impl(ctx: AppCtx) {if (ctx.hasEnforcedStartupTombstonesRef.current) return;
    ctx.hasEnforcedStartupTombstonesRef.current = true;
    const initialPurged = ctx.recentlyDeletedRef.current?.purgedRecords || [];
    if (initialPurged.length === 0) return;

    const snap: any = {
      groups: ctx.groups,
      students: ctx.students,
      lessons: (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) ? ctx.fullLessonsRef.current : ctx.lessons,
      schoolNotes: ctx.schoolNotes,
      notifications: ctx.notifications,
      groupWeeklySessions: ctx.groupWeeklySessions,
      zoomMeetingRecords: ctx.zoomMeetingRecords,
      zoomMeetingHistory: ctx.zoomMeetingHistory,
      grainRecordingMatches: ctx.grainRecordingMatches,
      recentlyDeleted: ctx.recentlyDeletedRef.current
    };
    enforcePurgedTombstonesOnWorkspace(snap, initialPurged);

    if (snap.groups.length !== ctx.groups.length) {
      ctx.setGroups(snap.groups);
      storage.setItem('dl_groups', snap.groups);
    }
    if (snap.students.length !== ctx.students.length) {
      ctx.setStudents(snap.students);
      storage.setItem('dl_students', snap.students);
    }
    const baseLessonsLen = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) ? ctx.fullLessonsRef.current.length : ctx.lessons.length;
    if (snap.lessons.length !== baseLessonsLen) {
      ctx.fullLessonsRef.current = snap.lessons;
      // DIAG-FLIP (temporary): startup tombstone ref assignment.
      diagFlipRefAssign('tombstone', snap.lessons);
      storage.setItem('dl_lessons', snap.lessons);
      ctx.setLessons(ctx.filterActiveLessons(snap.lessons));
    }
    if (snap.schoolNotes.length !== ctx.schoolNotes.length) {
      ctx.setSchoolNotes(snap.schoolNotes);
      storage.setItem('dl_school_notes', snap.schoolNotes);
    }
    if (snap.notifications.length !== ctx.notifications.length) {
      ctx.setNotifications(snap.notifications);
      storage.setItem('dl_notifications', snap.notifications);
    }
    if (snap.groupWeeklySessions.length !== ctx.groupWeeklySessions.length) {
      ctx.groupWeeklySessionsRef.current = snap.groupWeeklySessions;
      ctx.setGroupWeeklySessions(snap.groupWeeklySessions);
      storage.setItem('glueck_group_weekly_sessions_v1', snap.groupWeeklySessions);
    }
    if (snap.zoomMeetingRecords.length !== ctx.zoomMeetingRecords.length) {
      ctx.zoomMeetingRecordsRef.current = snap.zoomMeetingRecords;
      ctx.setZoomMeetingRecords(snap.zoomMeetingRecords);
      storage.setItem('glueck_zoom_meeting_records_v1', snap.zoomMeetingRecords);
    }
    if (snap.zoomMeetingHistory.length !== ctx.zoomMeetingHistory.length) {
      ctx.zoomMeetingHistoryRef.current = snap.zoomMeetingHistory;
      ctx.setZoomMeetingHistory(snap.zoomMeetingHistory);
      storage.setItem('glueck_zoom_meeting_history_v1', snap.zoomMeetingHistory);
    }
    if (snap.grainRecordingMatches.length !== ctx.grainRecordingMatches.length) {
      ctx.setGrainRecordingMatches(snap.grainRecordingMatches);
      storage.setItem('glueck_grain_recording_matches_v1', snap.grainRecordingMatches);
    }
}


export function triggerBackgroundGrainFetchImpl(ctx: AppCtx, options?: { onlyIfRecentUnlinked?: boolean }) {if (ctx.grainFetchInFlightRef.current) return;
    let meta: ReturnType<typeof loadGrainIntegrationMeta>;
    try {
      meta = loadGrainIntegrationMeta();
    } catch {
      return;
    }
    if (!meta.connected || !meta.enabled) return;
    const currentLessons =
      ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0 ? ctx.fullLessonsRef.current : ctx.lessons;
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
    ctx.grainFetchInFlightRef.current = true;
    void syncGrainRecordingsIncrementally({
      lessons: currentLessons,
      groups: ctx.groups,
      students: ctx.students,
      onUpdateLesson: ctx.updateLesson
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
            ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0
              ? ctx.fullLessonsRef.current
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
        ctx.grainFetchInFlightRef.current = false;
      });
}


export function activeGroupWeeklySessionsImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.groupWeeklySessions || []));
}


export function activeZoomMeetingRecordsImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.zoomMeetingRecords || []));
}


export function activeZoomMeetingHistoryImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.zoomMeetingHistory || []));
}


export function activeGrainRecordingMatchesImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.grainRecordingMatches || []));
}
