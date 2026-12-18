import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  PauseCircle,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
  XCircle
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  GoogleCalendarConnectionState,
  getInMemoryGoogleCalendarToken,
  requestGoogleCalendarAccessToken,
  deleteGoogleCalendarEventForCleanup
} from '../services/calendarSyncService';
import {
  CleanupRebuildOperationRecord,
  CleanupRebuildPreview,
  CleanupRebuildProgressUpdate,
  applyCleanupMeetingExclusions,
  clearCleanupRebuildOperation,
  executeZoomCalendarCleanupRebuild,
  loadCleanupRebuildOperation,
  previewZoomCalendarCleanupRebuild
} from '../services/zoomCalendarCleanupRebuildService';

interface ZoomCleanupRebuildSectionProps {
  timezone: string;
  zoomConnected: boolean;
  calendarConn: GoogleCalendarConnectionState;
  onConnectCalendar: (forcePrompt?: boolean) => Promise<void>;
}

export const ZoomCleanupRebuildSection: React.FC<ZoomCleanupRebuildSectionProps> = ({
  timezone,
  zoomConnected,
  calendarConn,
  onConnectCalendar
}) => {
  const {
    groups,
    groupWeeklySessions,
    zoomMeetingRecords,
    zoomMeetingHistory,
    applyZoomWorkspaceSnapshot,
    _t,
    triggerToast
  } = useApp();

  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [preview, setPreview] = useState<CleanupRebuildPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);
  // BUG-14: per-meeting exclusions from deletion, chosen by the teacher in the preview list.
  const [excludedMeetingIds, setExcludedMeetingIds] = useState<Set<string>>(new Set());

  const handleToggleExcludeMeeting = (meetingId: string) => {
    if (!preview) return;
    const next = new Set(excludedMeetingIds);
    if (next.has(meetingId)) next.delete(meetingId);
    else next.add(meetingId);
    setExcludedMeetingIds(next);
    setPreview(applyCleanupMeetingExclusions(preview, next));
  };

  const handleDeleteAmbiguousEvent = async (eventId: string) => {
    const token = getInMemoryGoogleCalendarToken();
    if (!token) {
      triggerToast(_t('يرجى توصيل تقويم Google أولاً', 'Please connect Google Calendar first', 'Bitte zuerst Google Kalender verbinden'));
      return;
    }
    setDeletingEventId(eventId);
    try {
      const res = await deleteGoogleCalendarEventForCleanup({
        eventId,
        accessToken: token,
        calendarId: 'primary',
        maxRetries: 3,
        retryDelayMs: 1000
      });
      if (res.ok) {
        triggerToast(_t('تم حذف الحدث بنجاح', 'Calendar event deleted successfully', 'Kalendertermin erfolgreich gelöscht'));
        await handlePreviewCleanup();
      } else {
        triggerToast(res.error || _t('تعذر حذف الحدث', 'Failed to delete event', 'Termin konnte nicht gelöscht werden'));
      }
    } catch (err: any) {
      triggerToast(err?.message || _t('تعذر حذف الحدث', 'Failed to delete event', 'Termin konnte nicht gelöscht werden'));
    } finally {
      setDeletingEventId(null);
    }
  };

  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [confirmMode, setConfirmMode] = useState<'clean_and_rebuild' | 'clean_only'>('clean_and_rebuild');
  const [confirmChecked, setConfirmChecked] = useState(false);

  const [isExecuting, setIsExecuting] = useState(false);
  const [progress, setProgress] = useState<CleanupRebuildProgressUpdate | null>(null);
  const [operation, setOperation] = useState<CleanupRebuildOperationRecord | null>(null);

  const [showZoomDetails, setShowZoomDetails] = useState(true);
  const [showCalendarDetails, setShowCalendarDetails] = useState(false);
  const [showRebuildDetails, setShowRebuildDetails] = useState(false);

  const pauseRequestedRef = useRef(false);

  // Load any previously persisted operation state on mount — NEVER auto-execute or auto-delete!
  useEffect(() => {
    let mounted = true;
    loadCleanupRebuildOperation()
      .then((saved) => {
        if (mounted && saved) {
          setOperation(saved);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const hasCalendarToken = Boolean(getInMemoryGoogleCalendarToken());

  const handlePreviewCleanup = async () => {
    if (!zoomConnected) {
      triggerToast(_t('يرجى ربط حساب Zoom أولاً', 'Please connect your Zoom account first', 'Bitte zuerst dein Zoom-Konto verbinden'));
      return;
    }
    setIsLoadingPreview(true);
    setPreviewError(null);
    try {
      const calToken = getInMemoryGoogleCalendarToken();
      const res = await previewZoomCalendarCleanupRebuild({
        groups,
        existingSessions: groupWeeklySessions,
        existingRecords: zoomMeetingRecords,
        existingHistory: zoomMeetingHistory,
        timezone,
        calendarAccessToken: calToken
      });
      if (!res.ok || !res.preview) {
        const errMsg = res.error || _t('تعذر إنشاء معاينة التنظيف', 'Failed to generate cleanup preview', 'Bereinigungsvorschau konnte nicht erstellt werden');
        setPreviewError(errMsg);
        triggerToast(errMsg);
        return;
      }
      setPreview(res.preview);
      setExcludedMeetingIds(new Set());
      setConfirmChecked(false);
      triggerToast(
        _t(
          `تم الفحص: ${res.preview.totalScheduledZoomMeetingsFound} اجتماع Zoom • ${res.preview.calendarEventsToDeleteCount} حدث تقويم مرتبط`,
          `Preview ready: ${res.preview.totalScheduledZoomMeetingsFound} Zoom meetings • ${res.preview.calendarEventsToDeleteCount} linked Calendar events`
        , `Vorschau bereit: ${res.preview.totalScheduledZoomMeetingsFound} Zoom-Meetings • ${res.preview.calendarEventsToDeleteCount} verknüpfte Kalendertermine`)
      );
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const runOperation = async (mode: 'start' | 'resume' | 'retry_failed') => {
    if (isExecuting) return;
    if (mode === 'start' && !preview) return;

    const cleanupOnly = mode === 'start' ? confirmMode === 'clean_only' : Boolean(operation?.cleanupOnly);

    pauseRequestedRef.current = false;
    setConfirmModalOpen(false);
    setConfirmChecked(false);
    setIsExecuting(true);
    setPreviewError(null);

    try {
      const currentCalToken = getInMemoryGoogleCalendarToken();
      const result = await executeZoomCalendarCleanupRebuild({
        mode,
        cleanupOnly: mode === 'start' ? cleanupOnly : undefined,
        preview: mode === 'start' ? preview || undefined : undefined,
        groups,
        existingSessions: groupWeeklySessions,
        existingRecords: zoomMeetingRecords,
        existingHistory: zoomMeetingHistory,
        includeGoogleCalendar:
          mode === 'start'
            ? Boolean(preview?.calendarConnected && currentCalToken)
            : undefined,
        calendarAccessToken: currentCalToken,
        onRenewCalendarToken: async () => {
          const authRes = await requestGoogleCalendarAccessToken(true);
          return authRes.ok && authRes.accessToken ? authRes.accessToken : null;
        },
        onWorkspaceUpdate: (snapshot) => {
          void applyZoomWorkspaceSnapshot({
            sessions: snapshot.sessions,
            records: snapshot.records,
            history: snapshot.history
          });
        },
        onProgress: (upd) => {
          setProgress(upd);
          setOperation(upd.operation);
        },
        shouldPause: () => pauseRequestedRef.current
      });

      if (result.locked) {
        triggerToast(_t('عملية تنظيف أخرى قيد التنفيذ بالفعل', 'Another cleanup operation is already running', 'Eine andere Bereinigung läuft bereits'));
        return;
      }

      setOperation(result.operation);
      const persistRes = await applyZoomWorkspaceSnapshot({
        sessions: result.sessions,
        records: result.records,
        history: result.history
      });
      if (!persistRes.ok || !persistRes.verified) {
        triggerToast(
          persistRes.error ||
            _t('تعذر حفظ تحديثات Zoom محلياً — يرجى إعادة المحاولة', 'Failed to persist Zoom updates locally — please retry', 'Zoom-Updates konnten lokal nicht gespeichert werden — bitte erneut versuchen')
        );
        return;
      }

      if (result.operation.state === 'completed') {
        if (result.operation.cleanupOnly) {
          triggerToast(
            _t(
              `تم المسح بالكامل بنجاح بدون إعادة بناء (${result.operation.report.zoomMeetingsDeleted} اجتماع Zoom • ${result.operation.report.calendarEventsDeleted} حدث تقويم)`,
              `Clean Only completed & verified (${result.operation.report.zoomMeetingsDeleted} Zoom & ${result.operation.report.calendarEventsDeleted} Calendar deleted, 0 rebuilt)`
            , `Nur bereinigen abgeschlossen & geprüft (${result.operation.report.zoomMeetingsDeleted} Zoom & ${result.operation.report.calendarEventsDeleted} Kalender gelöscht, 0 neu aufgebaut)`)
          );
        } else {
          triggerToast(
            _t(
              `اكتمل التنظيف وإعادة البناء وتم التحقق: ${result.operation.report.newGluckZoomMeetingsCreated} اجتماع جديد`,
              `Clean & Rebuild completed and verified: ${result.operation.report.newGluckZoomMeetingsCreated} new meetings`
            , `Bereinigen & Neuaufbau abgeschlossen und geprüft: ${result.operation.report.newGluckZoomMeetingsCreated} neue Meetings`)
          );
        }
      } else if (result.operation.state === 'paused') {
        triggerToast(
          _t('تم إيقاف العملية بأمان — يمكنك الاستكمال من نفس النقطة', 'Operation paused safely — you can resume anytime', 'Vorgang sicher pausiert — jederzeit fortsetzbar')
        );
      } else {
        triggerToast(
          _t(
            'انتهت العملية مع وجود ملاحظات أو عناصر تحتاج إعادة محاولة',
            'Operation finished with remaining issues — review report below'
          , 'Vorgang mit verbleibenden Problemen beendet — Bericht unten prüfen')
        );
      }
    } catch (err: any) {
      const msg = err?.message || 'Cleanup & Rebuild error';
      setPreviewError(msg);
      triggerToast(msg);
    } finally {
      setIsExecuting(false);
    }
  };

  const handleDismissSavedOperation = async () => {
    if (isExecuting) return;
    await clearCleanupRebuildOperation();
    setOperation(null);
    setProgress(null);
  };

  const canResume =
    Boolean(operation) &&
    !isExecuting &&
    (operation!.state === 'paused' ||
      operation!.state === 'cleanup_in_progress' ||
      operation!.state === 'zoom_deletion_in_progress' ||
      operation!.state === 'calendar_cleanup_in_progress' ||
      operation!.state === 'old_meetings_verified_empty' ||
      operation!.state === 'rebuilding_zoom_meetings' ||
      operation!.state === 'syncing_calendar_events');

  const canRetryFailed =
    Boolean(operation) &&
    !isExecuting &&
    (operation!.state === 'completed_with_errors' || operation!.state === 'failed');

  return (
    <div className="bg-surface border border-surface-border rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-2xs">
      {/* Header */}
      <div className="flex items-start gap-3 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
          <ShieldAlert className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h4 className="text-sm font-bold text-text-main">
            {_t(
              'تنظيف وإعادة بناء اجتماعات Glück',
              'Clean & Rebuild Glück Meetings',
              'Glück-Meetings bereinigen & neu aufbauen'
            )}
          </h4>
          <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
            {_t(
              'حذف اجتماعات Zoom القديمة من حساب المضيف المتصل وأحداث Google Calendar المرتبطة بها فقط، ثم إعادة إنشاء اجتماعات مجموعات Glück النشطة ومزامنة التقويم.',
              'Deletes old scheduled Zoom meetings in the connected Zoom host account and only confidently linked Google Calendar events, then rebuilds active Glück group meetings and re-syncs Calendar.'
            , 'Löscht alte geplante Zoom-Meetings im verbundenen Host-Konto und nur sicher verknüpfte Google-Kalendertermine, baut dann aktive Glück-Gruppenmeetings neu auf und synchronisiert den Kalender erneut.')}
          </p>
        </div>
      </div>

      {/* Unified Action Row */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          disabled={!zoomConnected || isLoadingPreview || isExecuting}
          onClick={handlePreviewCleanup}
          className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors ${
            preview
              ? 'bg-surface-hover hover:bg-surface border border-surface-border text-text-main'
              : 'bg-primary hover:bg-primary-hover text-primary-fg shadow-2xs'
          }`}
        >
          <Eye className={`w-3.5 h-3.5 ${preview ? 'text-primary' : ''} ${isLoadingPreview ? 'animate-pulse' : ''}`} />
          <span>
            {isLoadingPreview
              ? _t('جاري الفحص...', 'Scanning...', 'Prüfen...')
              : preview
              ? _t('إعادة الفحص', 'Rescan Preview', 'Vorschau erneut prüfen')
              : _t('معاينة التنظيف', 'Preview Cleanup', 'Bereinigung in Vorschau')}
          </span>
        </button>

        <button
          type="button"
          disabled={!zoomConnected || !preview || isLoadingPreview || isExecuting}
          onClick={() => {
            setConfirmMode('clean_only');
            setConfirmChecked(false);
            setConfirmModalOpen(true);
          }}
          className="min-h-[44px] px-3.5 rounded-xl bg-surface hover:bg-rose-500/10 border border-rose-500/40 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{_t('مسح فقط (بدون بناء)', 'Clean Only (No Rebuild)', 'Nur bereinigen (kein Neuaufbau)')}</span>
        </button>

        <button
          type="button"
          disabled={!zoomConnected || !preview || isLoadingPreview || isExecuting}
          onClick={() => {
            setConfirmMode('clean_and_rebuild');
            setConfirmChecked(false);
            setConfirmModalOpen(true);
          }}
          className="min-h-[44px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors shadow-2xs"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{_t('تنظيف وإعادة بناء', 'Clean & Rebuild', 'Bereinigen & Neuaufbau')}</span>
        </button>
      </div>

      {/* Host Scope Disclosure + Calendar Connection Notice */}
      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-900 dark:text-amber-200 space-y-2">
        <div className="flex items-start gap-2 leading-relaxed">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <span>
            {preview?.hostScopeDisclosure ||
              _t(
                'النطاق: يتم فحص الاجتماعات المجدولة التابعة للمضيف المتصل فقط. جميع بيانات الطلاب والحصص والمدفوعات والحضور وأحداث التقويم الشخصية غير المرتبطة محفوظة ولن تُمس.',
                'Scope: Only scheduled meetings owned by the connected Zoom host are cleaned. Students, groups, lessons, attendance, payments, Grain matches, and unrelated personal Calendar events are never deleted.'
              , 'Umfang: Nur geplante Meetings des verbundenen Zoom-Hosts werden bereinigt. Schüler, Gruppen, Lektionen, Anwesenheit, Zahlungen, Grain-Treffer und unabhängige persönliche Kalendertermine werden nie gelöscht.')}
          </span>
        </div>
        {!hasCalendarToken && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-500/20">
            <span className="text-[11.5px]">
              {_t(
                'Google Calendar غير متصل — اربطه أولاً إذا كنت تريد تنظيف وإعادة بناء أحداث التقويم أيضاً.',
                'Google Calendar is not connected — connect first if you also want linked Calendar events cleaned and rebuilt.'
              , 'Google Kalender ist nicht verbunden — verbinde ihn zuerst, wenn auch verknüpfte Termine bereinigt und neu aufgebaut werden sollen.')}
            </span>
            <button
              type="button"
              onClick={() => onConnectCalendar(calendarConn.status === 'reconnect_required' || calendarConn.status === 'expired')}
              className="min-h-[44px] px-3.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg font-bold text-xs cursor-pointer transition-colors"
            >
              {_t('ربط Google Calendar', 'Connect Calendar', 'Kalender verbinden')}
            </button>
          </div>
        )}
      </div>

      {previewError && (
        <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-1.5">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{previewError}</span>
        </div>
      )}

      {/* Active / Interrupted / Resumable Progress Banner */}
      {(isExecuting || canResume) && operation && (
        <div className="p-3.5 rounded-xl bg-primary-soft border border-primary-border space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-text-main">
              <RefreshCw className={`w-3.5 h-3.5 text-primary shrink-0 ${isExecuting ? 'animate-spin' : ''}`} />
              <span>
                {progress?.phaseLabel ||
                  (operation.state === 'paused'
                    ? _t('العملية متوقفة مؤقتاً (قابلة للاستكمال)', 'Operation Paused (Resumable)', 'Vorgang pausiert (fortsetzbar)')
                    : _t('عملية سابقة غير مكتملة (قابلة للاستكمال)', 'Interrupted Operation Found (Resumable)', 'Unterbrochener Vorgang gefunden (fortsetzbar)'))}
              </span>
              <span className="text-[11px] font-medium text-text-muted">
                · {operation.cleanupOnly ? _t('مسح فقط', 'Clean Only', 'Nur bereinigen') : _t('تنظيف وبناء', 'Clean & Rebuild', 'Bereinigen & Neuaufbau')}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {isExecuting ? (
                <button
                  type="button"
                  onClick={() => {
                    pauseRequestedRef.current = true;
                  }}
                  className="min-h-[44px] px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <PauseCircle className="w-3.5 h-3.5" />
                  <span>{_t('إيقاف مؤقت آمن', 'Pause', 'Pause')}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => runOperation('resume')}
                    className="min-h-[44px] px-3 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{_t('استكمال العملية', 'Resume', 'Fortsetzen')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDismissSavedOperation}
                    className="min-h-[44px] px-3 rounded-xl border border-surface-border bg-surface text-xs font-semibold text-text-muted hover:text-text-main cursor-pointer"
                  >
                    {_t('تجاهل', 'Dismiss', 'Schließen')}
                  </button>
                </>
              )}
            </div>
          </div>

          {progress && (
            <>
              <div className="flex items-center justify-between text-[11px] text-text-muted">
                <span className="truncate">{progress.currentItemLabel || operation.operationId}</span>
                <span className="font-mono tabular-nums shrink-0">
                  {progress.completedSteps} / {progress.totalSteps}
                </span>
              </div>
              <div className="w-full h-2 bg-surface rounded-full overflow-hidden border border-surface-border">
                <div
                  className="h-full bg-primary transition-all"
                  style={{
                    width: `${Math.min(100, Math.round((progress.completedSteps / Math.max(1, progress.totalSteps)) * 100))}%`
                  }}
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* Preview Breakdown */}
      {preview && (
        <div className="space-y-3 pt-2.5 border-t border-surface-border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-text-main">
              {_t('نتائج المعاينة (لم يتم حذف أي شيء بعد)', 'Cleanup Preview (Read-Only)', 'Bereinigungsvorschau (nur Lesen)')}
            </span>
            <span className="text-[11px] font-mono text-text-muted" dir="ltr">
              {preview.timezone} · {preview.hostEmail || 'connected host'}
            </span>
          </div>

          {/* Unified Hairline-Divided Metric Grid (No nested rainbow cards) */}
          <div className="rounded-xl bg-surface-hover/40 border border-surface-border grid grid-cols-2 sm:grid-cols-4 divide-x divide-y divide-surface-border overflow-hidden text-center">
            <div className="px-3 py-2.5">
              <div className="text-base font-bold text-text-main tabular-nums">{preview.totalScheduledZoomMeetingsFound}</div>
              <div className="text-[11px] text-text-muted">{_t('اجتماعات Zoom', 'Zoom Found', 'Zoom gefunden')}</div>
            </div>
            <div className="px-3 py-2.5">
              <div className="text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums">{preview.zoomMeetingsToDeleteCount}</div>
              <div className="text-[11px] text-text-muted">{_t('Zoom ستحذف', 'Zoom Delete', 'Zoom löschen')}</div>
            </div>
            <div className="px-3 py-2.5">
              <div className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{preview.activeGluckOnlineSessionsCount}</div>
              <div className="text-[11px] text-text-muted">{_t('جلسات ستُبنى', 'To Rebuild', 'Neu aufzubauen')}</div>
            </div>
            <div className="px-3 py-2.5">
              <div className="text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums">{preview.calendarEventsToDeleteCount}</div>
              <div className="text-[11px] text-text-muted">{_t('تقويم سيحذف', 'Cal Delete', 'Kal. löschen')}</div>
            </div>
            <div className="px-3 py-2.5">
              <div className="text-base font-bold text-primary tabular-nums">{preview.calendarEventsUntouchedCount}</div>
              <div className="text-[11px] text-text-muted">{_t('تقويم لن يُمس', 'Cal Safe', 'Kal. sicher')}</div>
            </div>
            <div className="px-3 py-2.5">
              <div className="text-base font-bold text-amber-600 dark:text-amber-400 tabular-nums">{preview.liveMeetingsBlockedCount}</div>
              <div className="text-[11px] text-text-muted">{_t('جارية الآن', 'Live', 'Live')}</div>
            </div>
            <div className="px-3 py-2.5 col-span-2">
              <div className="text-base font-bold text-amber-700 dark:text-amber-300 tabular-nums">{preview.manualResolutionItems.length}</div>
              <div className="text-[11px] text-text-muted">{_t('مراجعة يدوية', 'Manual Review', 'Manuelle Prüfung')}</div>
            </div>
          </div>

          {/* Manual Resolution / Live Meetings Warning Box */}
          {preview.manualResolutionItems.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-2 text-xs">
              <div className="font-bold text-amber-800 dark:text-amber-300">
                {_t('سجلات تتطلب مراجعة يدوية:', 'Items Requiring Attention:', 'Elemente, die Aufmerksamkeit brauchen:')}
              </div>
              <ul className="space-y-1.5 list-none text-amber-900 dark:text-amber-200 text-[11px]">
                {preview.manualResolutionItems.map((item, idx) => (
                  <li key={`${item.category}_${item.id}_${idx}`} className="flex items-center justify-between gap-2 bg-amber-500/5 p-2 rounded-lg border border-amber-500/15">
                    <div className="min-w-0 flex-1">
                      <span className="font-bold">{item.title}:</span> {item.detail}
                    </div>
                    {item.category === 'ambiguous_calendar_event' && (
                      <button
                        type="button"
                        disabled={deletingEventId === item.id}
                        onClick={() => handleDeleteAmbiguousEvent(item.id)}
                        className="inline-flex items-center gap-1 min-h-[44px] px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold text-[11px] transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{_t('حذف', 'Delete', 'Löschen')}</span>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Collapsible 1: Zoom Meetings to Delete */}
          <div className="border border-surface-border rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowZoomDetails((v) => !v)}
              className="w-full min-h-[44px] px-3 py-2 bg-surface-hover/50 hover:bg-surface-hover flex items-center justify-between text-xs font-bold text-text-main cursor-pointer transition-colors"
            >
              <span>
                {_t(
                  `اجتماعات Zoom المكتشفة (${preview.zoomMeetings.length})`,
                  `Discovered Zoom Meetings (${preview.zoomMeetings.length})`
                , `Gefundene Zoom-Meetings (${preview.zoomMeetings.length})`)}
              </span>
              {showZoomDetails ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
            </button>
            {showZoomDetails && (
              <div className="max-h-52 overflow-y-auto divide-y divide-surface-border text-xs">
                {preview.zoomMeetings.length === 0 ? (
                  <div className="p-3 text-text-muted text-center">
                    {_t('لا توجد اجتماعات Zoom مجدولة حالياً في هذا الحساب.', 'No scheduled Zoom meetings currently exist in this account.', 'In diesem Konto gibt es aktuell keine geplanten Zoom-Meetings.')}
                  </div>
                ) : (
                  preview.zoomMeetings.map((m) => (
                    <div key={m.id} className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex items-start gap-2 flex-1">
                        {/* BUG-14: per-meeting exclusion — only associated, non-live meetings are deletable at all. */}
                        {!m.isLive && m.associationSource !== 'unreferenced_external_or_manual' && (
                          <label className="flex items-center gap-1 shrink-0 pt-0.5 cursor-pointer" title={_t('استثناء هذا الاجتماع من الحذف', 'Exclude this meeting from deletion', 'Dieses Meeting vom Löschen ausschließen')}>
                            <input
                              type="checkbox"
                              checked={excludedMeetingIds.has(m.id)}
                              onChange={() => handleToggleExcludeMeeting(m.id)}
                              className="w-4 h-4 rounded accent-rose-600 shrink-0"
                            />
                            <span className="text-[11px] font-semibold text-text-muted">{_t('استثناء', 'Exclude', 'Ausschließen')}</span>
                          </label>
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-text-main truncate" dir="ltr">
                            {m.topic}
                          </div>
                          <div className="text-[11px] text-text-muted font-mono flex flex-wrap gap-x-2 gap-y-0.5 tabular-nums" dir="ltr">
                            <span>ID {m.id}</span>
                            {m.startTime && <span>· {m.startTime}</span>}
                            <span>· {m.isRecurring ? 'Recurring' : `Type ${m.type}`}</span>
                            {m.associatedGroupName ? (
                              <span className="text-primary font-sans font-semibold">
                                · {m.associatedGroupName}
                              </span>
                            ) : (
                              <span className="text-text-muted font-sans">· External / Manual</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-xs font-semibold shrink-0 ${
                          m.isLive
                            ? 'text-amber-600 dark:text-amber-400'
                            : m.willDelete
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {m.isLive
                          ? _t('جارٍ الآن · محمي', 'Live · Protected', 'Live · geschützt')
                          : m.excludedByUser
                            ? _t('مستثنى · لن يُحذف', 'Excluded · Won\u2019t delete', 'Ausgeschlossen · wird nicht gelöscht')
                            : m.willDelete
                              ? _t('سيُحذف', 'Will delete', 'Wird gelöscht')
                              : _t('محفوظ · لن يُحذف', 'Kept · Won\u2019t delete', 'Behalten · wird nicht gelöscht')}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Collapsible 2: Linked Google Calendar Events to Delete */}
          <div className="border border-surface-border rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowCalendarDetails((v) => !v)}
              className="w-full min-h-[44px] px-3 py-2 bg-surface-hover/50 hover:bg-surface-hover flex items-center justify-between text-xs font-bold text-text-main cursor-pointer transition-colors"
            >
              <span>
                {_t(
                  `أحداث التقويم المرتبطة (${preview.calendarEventsToDeleteCount}) · محفوظة (${preview.calendarEventsUntouchedCount})`,
                  `Linked Calendar Events (${preview.calendarEventsToDeleteCount}) · Untouched (${preview.calendarEventsUntouchedCount})`
                , `Verknüpfte Kalendertermine (${preview.calendarEventsToDeleteCount}) · Unberührt (${preview.calendarEventsUntouchedCount})`)}
              </span>
              {showCalendarDetails ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
            </button>
            {showCalendarDetails && (
              <div className="max-h-48 overflow-y-auto divide-y divide-surface-border text-xs">
                {!preview.calendarConnected ? (
                  <div className="p-3 text-text-muted text-center">
                    {_t('Google Calendar غير متصل — لم يتم فحص أحداث التقويم.', 'Google Calendar is not connected — Calendar events were not scanned.', 'Google Kalender ist nicht verbunden — Kalendertermine wurden nicht geprüft.')}
                  </div>
                ) : preview.calendarEventsToDelete.length === 0 ? (
                  <div className="p-3 text-text-muted text-center">
                    {_t('لا توجد أحداث Google Calendar مرتبطة باجتماعات Zoom للحذف.', 'No confidently linked Google Calendar events found for deletion.', 'Keine sicher verknüpften Google-Kalendertermine zum Löschen gefunden.')}
                  </div>
                ) : (
                  preview.calendarEventsToDelete.map((e) => (
                    <div key={e.eventId} className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-text-main truncate" dir="ltr">{e.summary}</div>
                        <div className="text-[11px] text-text-muted font-mono tabular-nums" dir="ltr">
                          {e.startDateTime || e.eventId}
                          {e.isRecurringSeries ? ' · Recurring' : ''}
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-rose-600 dark:text-rose-400 shrink-0">
                        {_t('سيُحذف', 'Will delete', 'Wird gelöscht')}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Collapsible 3: Active Glück Sessions to Rebuild */}
          <div className="border border-surface-border rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowRebuildDetails((v) => !v)}
              className="w-full min-h-[44px] px-3 py-2 bg-surface-hover/50 hover:bg-surface-hover flex items-center justify-between text-xs font-bold text-text-main cursor-pointer transition-colors"
            >
              <span>
                {_t(
                  `الحصص التي ستُعاد بناؤها (${preview.activeGluckOnlineSessionsCount})`,
                  `Sessions to Rebuild (${preview.activeGluckOnlineSessionsCount})`
                , `Neu aufzubauende Sitzungen (${preview.activeGluckOnlineSessionsCount})`)}
              </span>
              {showRebuildDetails ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
            </button>
            {showRebuildDetails && (
              <div className="max-h-48 overflow-y-auto divide-y divide-surface-border text-xs">
                {preview.activeSessionsToRebuild.map((s) => (
                  <div key={s.sessionId} className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-text-main" dir="ltr">{s.standardizedTitle}</span>
                      <span className="ms-2 text-[11px] text-text-muted tabular-nums">
                        · {s.durationMinutes} {_t('د', 'm', 'm')}
                      </span>
                      {s.planWarning40Min && (
                        <span className="ms-2 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                          · {_t('حد 40 د', '40m cap', '40-Min.-Limit')}
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      {_t('إعادة إنشاء', 'Will rebuild', 'Wird neu aufgebaut')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Final User Report */}
      {operation && (operation.state === 'completed' || operation.state === 'completed_with_errors' || operation.state === 'failed') && (
        <div
          className={`p-3.5 rounded-xl border space-y-3 ${
            operation.state === 'completed' && operation.report.verificationPassed
              ? 'bg-emerald-500/10 border-emerald-500/25'
              : 'bg-amber-500/10 border-amber-500/25'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {operation.state === 'completed' && operation.report.verificationPassed ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
              <span className="text-xs font-bold text-text-main">
                {operation.state === 'completed' && operation.report.verificationPassed
                  ? operation.cleanupOnly
                    ? _t('تم المسح بالكامل بنجاح (بدون إعادة بناء)', 'Clean Only Completed & Verified', 'Nur bereinigen abgeschlossen & geprüft')
                    : _t('اكتمل التنظيف وإعادة البناء بنجاح', 'Clean & Rebuild Completed & Verified', 'Bereinigen & Neuaufbau abgeschlossen & geprüft')
                  : _t('انتهت العملية مع ملاحظات تحتاج مراجعة', 'Completed With Remaining Issues', 'Abgeschlossen mit verbleibenden Problemen')}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {canRetryFailed && (
                <button
                  type="button"
                  onClick={() => runOperation('retry_failed')}
                  className="min-h-[44px] px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{_t('إعادة محاولة الفاشلة', 'Retry Failed', 'Fehlgeschlagene erneut versuchen')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleDismissSavedOperation}
                className="min-h-[44px] px-3 rounded-xl border border-surface-border bg-surface text-xs font-semibold text-text-muted hover:text-text-main cursor-pointer"
              >
                {_t('إغلاق التقرير', 'Dismiss', 'Schließen')}
              </button>
            </div>
          </div>

          {/* Hairline-Divided Report Summary */}
          <div className="rounded-xl bg-surface border border-surface-border grid grid-cols-2 sm:grid-cols-4 divide-x divide-y divide-surface-border overflow-hidden text-center">
            <div className="px-2.5 py-2">
              <div className="text-sm font-bold text-text-main tabular-nums">{operation.report.zoomMeetingsFoundBeforeCleanup}</div>
              <div className="text-[10.5px] text-text-muted">{_t('Zoom قبل المسح', 'Zoom Before', 'Zoom vorher')}</div>
            </div>
            <div className="px-2.5 py-2">
              <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{operation.report.zoomMeetingsDeleted}</div>
              <div className="text-[10.5px] text-text-muted">{_t('Zoom محذوفة', 'Zoom Deleted', 'Zoom gelöscht')}</div>
            </div>
            <div className="px-2.5 py-2">
              <div className="text-sm font-bold text-amber-600 dark:text-amber-400 tabular-nums">{operation.report.zoomMeetingsSkippedOrFailed}</div>
              <div className="text-[10.5px] text-text-muted">{_t('متخطى / فاشل', 'Skipped/Failed', 'Übersprungen/fehlgeschlagen')}</div>
            </div>
            <div className="px-2.5 py-2">
              <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{operation.report.calendarEventsDeleted}</div>
              <div className="text-[10.5px] text-text-muted">{_t('تقويم محذوف', 'Cal Deleted', 'Kal. gelöscht')}</div>
            </div>
            <div className="px-2.5 py-2">
              <div className="text-sm font-bold text-primary tabular-nums">{operation.report.calendarEventsUntouched}</div>
              <div className="text-[10.5px] text-text-muted">{_t('تقويم محفوظ', 'Cal Safe', 'Kal. sicher')}</div>
            </div>
            {!operation.cleanupOnly && (
              <>
                <div className="px-2.5 py-2">
                  <div className="text-sm font-bold text-primary tabular-nums">{operation.report.newGluckZoomMeetingsCreated}</div>
                  <div className="text-[10.5px] text-text-muted">{_t('Zoom الجديد', 'New Zoom', 'Neues Zoom')}</div>
                </div>
                <div className="px-2.5 py-2">
                  <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{operation.report.calendarEventsRecreatedOrUpdated}</div>
                  <div className="text-[10.5px] text-text-muted">{_t('التقويم المحدث', 'Cal Synced', 'Kal. synchronisiert')}</div>
                </div>
              </>
            )}
            <div className="px-2.5 py-2">
              <div className={`text-sm font-bold tabular-nums ${operation.report.failedItemsCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                {operation.report.failedItemsCount}
              </div>
              <div className="text-[10.5px] text-text-muted">{_t('عناصر فاشلة', 'Failed', 'Fehlgeschlagen')}</div>
            </div>
            <div className="px-2.5 py-2 col-span-2 sm:col-span-4">
              <span
                className={`text-xs font-bold ${
                  operation.report.verificationPassed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {operation.report.verificationPassed
                  ? _t('حالة التحقق النهائي: ناجح', 'Verification: Passed', 'Prüfung: bestanden')
                  : _t('حالة التحقق النهائي: غير مكتمل', 'Verification: Failed', 'Prüfung: fehlgeschlagen')}
              </span>
            </div>
          </div>

          {operation.report.remainingProblems.length > 0 && (
            <div className="p-2.5 rounded-xl bg-surface border border-rose-500/25 text-xs space-y-1">
              <div className="font-bold text-rose-600 dark:text-rose-400">
                {_t('المشاكل المتبقية:', 'Remaining Problems:', 'Verbleibende Probleme:')}
              </div>
              <ul className="list-disc list-inside space-y-0.5 text-text-main text-[11px]">
                {operation.report.remainingProblems.map((prob, i) => (
                  <li key={i}>{prob}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Explicit Destructive Confirmation Modal */}
      {confirmModalOpen && preview && (
        <div className="fixed inset-0 z-[130] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-surface border-t sm:border border-surface-border rounded-t-3xl sm:rounded-2xl max-w-lg w-full p-4 sm:p-5 pb-safe-bottom sm:pb-5 space-y-3.5 shadow-2xl">
            <div data-sheet-handle className="w-10 h-1 bg-surface-border rounded-full mx-auto -mt-1 sm:hidden shrink-0" />
            <div className="flex items-center justify-between gap-2">
              <h5 className="text-sm font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>
                  {confirmMode === 'clean_only'
                    ? _t('تأكيد: مسح اجتماعات Zoom والتقويم فقط', 'Confirm Clean Only (No Rebuild)', 'Nur bereinigen bestätigen (kein Neuaufbau)')
                    : _t('تأكيد: تنظيف وإعادة بناء اجتماعات Glück', 'Confirm Cleanup & Rebuild', 'Bereinigung & Neuaufbau bestätigen')}
                </span>
              </h5>
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-hover cursor-pointer" aria-label={_t('إغلاق', 'Close', 'Schließen')}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs space-y-1.5 text-text-main leading-relaxed">
              <p className="font-semibold">
                {_t(
                  `سيتم حذف ${preview.zoomMeetingsToDeleteCount} اجتماع Zoom مجدول بشكل دائم (بما في ذلك السلاسل المتكررة بالكامل) من حساب المضيف المتصل، وحذف ${preview.calendarEventsToDeleteCount} حدث Google Calendar مرتبط فقط.`,
                  `This will permanently delete ${preview.zoomMeetingsToDeleteCount} scheduled Zoom meeting(s) (including full recurring series) in the connected host account and ${preview.calendarEventsToDeleteCount} confidently linked Google Calendar event(s).`
                , `Dies löscht dauerhaft ${preview.zoomMeetingsToDeleteCount} geplante Zoom-Meeting(s) (einschließlich ganzer Serien) im verbundenen Host-Konto und ${preview.calendarEventsToDeleteCount} sicher verknüpfte Google-Kalendertermin(e).`)}
              </p>
              <p className="text-[11px] text-text-muted">
                {confirmMode === 'clean_only'
                  ? _t(
                      `وضع المسح فقط: سيتم مسح الروابط القديمة من الجلسات بعد التأكد من خلو Zoom مع أرشفتها لحماية سجلات Grain، ولن يتم إنشاء أي اجتماعات Zoom جديدة أو أحداث تقويم جديدة. لن يتم المساس بـ ${preview.calendarEventsUntouchedCount} حدث تقويم غير مرتبط أو أي بيانات طلاب أو حصص أو مدفوعات.`,
                      `Clean Only Mode: Obsolete links will be archived (preserving Grain history) and cleared from Glück sessions, and ZERO new Zoom meetings or Calendar events will be created. ${preview.calendarEventsUntouchedCount} unrelated Calendar event(s) and all student/lesson/payment/attendance records remain untouched.`
                    , `Nur-bereinigen-Modus: Veraltete Links werden archiviert (Grain-Verlauf bleibt) und aus Glück-Sitzungen entfernt, und NULL neue Zoom-Meetings oder Kalendertermine werden erstellt. ${preview.calendarEventsUntouchedCount} unabhängige Kalendertermin(e) und alle Schüler-/Lektions-/Zahlungs-/Anwesenheitsdaten bleiben unberührt.`)
                  : _t(
                      `بعد التحقق من خلو Zoom من الاجتماعات القديمة، سيتم إنشاء ${preview.activeGluckOnlineSessionsCount} اجتماع Glück جديد وإعادة مزامنة تقويم Google. لن يتم حذف ${preview.calendarEventsUntouchedCount} حدث تقويم غير مرتبط أو أي بيانات طلاب أو حصص أو مدفوعات.`,
                      `After verifying old Zoom meetings are empty, Glück will rebuild ${preview.activeGluckOnlineSessionsCount} active online session meeting(s) and re-sync Google Calendar. ${preview.calendarEventsUntouchedCount} unrelated Calendar event(s) and all student/lesson/payment/attendance records remain untouched.`
                    , `Nachdem geprüft wurde, dass alte Zoom-Meetings leer sind, baut Glück ${preview.activeGluckOnlineSessionsCount} aktive Online-Sitzungsmeeting(s) neu auf und synchronisiert Google Kalender erneut. ${preview.calendarEventsUntouchedCount} unabhängige Kalendertermin(e) und alle Schüler-/Lektions-/Zahlungs-/Anwesenheitsdaten bleiben unberührt.`)}
              </p>
              <p className="text-[11px] text-text-muted">
                {_t(
                  'ملاحظة: لقطة الاسترداد تحفظ روابط الاجتماعات المحذوفة للرجوع إليها فقط، ولا تعيد إنشاء أي اجتماع محذوف — الحذف نهائي ولا يمكن التراجع عنه.',
                  'Note: the recovery snapshot only saves the deleted meetings\u2019 links for reference — it cannot re-create a deleted meeting. Deletion is permanent and cannot be undone.'
                , 'Hinweis: Der Wiederherstellungs-Snapshot speichert nur die Links der gelöschten Meetings zur Referenz — er kann ein gelöschtes Meeting nicht neu erstellen. Löschen ist endgültig und kann nicht rückgängig gemacht werden.')}
              </p>
            </div>

            {preview.liveMeetingsBlockedCount > 0 && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300 font-semibold">
                {_t(
                  `تحذير: يوجد ${preview.liveMeetingsBlockedCount} اجتماع جارٍ (Live) حالياً ولن يتم حذفه، ولن تكتمل حالة النظافة الكاملة قبل إنهائه.`,
                  `Warning: ${preview.liveMeetingsBlockedCount} live Zoom meeting(s) are currently running. They will NOT be deleted, and cleanup will not be marked fully complete until they end.`
                , `Warnung: ${preview.liveMeetingsBlockedCount} Live-Zoom-Meeting(s) laufen gerade. Sie werden NICHT gelöscht, und die Bereinigung gilt erst als vollständig, wenn sie enden.`)}
              </div>
            )}

            <label className="flex items-start gap-2.5 text-xs cursor-pointer select-none p-3 rounded-xl bg-surface-hover border border-surface-border">
              <input
                type="checkbox"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-rose-600 shrink-0"
              />
              <span className="font-semibold text-text-main leading-relaxed">
                {confirmMode === 'clean_only'
                  ? _t(
                      'أؤكد أنني راجعت المعاينة وأوافق على الحذف الدائم لاجتماعات Zoom وأحداث التقويم المرتبطة فقط بدون إعادة بناء.',
                      'I have reviewed the preview and confirm permanent deletion of scheduled Zoom meetings and linked Calendar events ONLY (without rebuilding).'
                    , 'Ich habe die Vorschau geprüft und bestätige das dauerhafte Löschen geplanter Zoom-Meetings und verknüpfter Kalendertermine NUR (ohne Neuaufbau).')
                  : _t(
                      'أؤكد أنني راجعت المعاينة وأوافق على الحذف الدائم لاجتماعات Zoom القديمة وإعادة بناء اجتماعات مجموعات Glück.',
                      'I have reviewed the preview and confirm permanent deletion of old scheduled Zoom meetings and linked Calendar events, followed by rebuilding Glück meetings.'
                    , 'Ich habe die Vorschau geprüft und bestätige das dauerhafte Löschen alter geplanter Zoom-Meetings und verknüpfter Kalendertermine sowie den Neuaufbau der Glück-Meetings.')}
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="min-h-[44px] px-4 rounded-xl border border-surface-border text-xs font-semibold text-text-main hover:bg-surface-hover cursor-pointer"
              >
                {_t('إلغاء', 'Cancel', 'Abbrechen')}
              </button>
              <button
                type="button"
                disabled={!confirmChecked || isExecuting}
                onClick={() => runOperation('start')}
                className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                {confirmMode === 'clean_only' ? (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{_t('تأكيد وبدء المسح فقط', 'Confirm Clean Only', 'Nur bereinigen bestätigen')}</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{_t('تأكيد التنظيف وإعادة البناء', 'Confirm Clean & Rebuild', 'Bereinigen & Neuaufbau bestätigen')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
