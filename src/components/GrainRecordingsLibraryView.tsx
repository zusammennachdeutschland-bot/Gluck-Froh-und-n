import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  RefreshCw,
  Search,
  MoreVertical,
  SlidersHorizontal,
  CheckCircle2,
  AlertTriangle,
  Clock,
  XCircle,
  FileText,
  Sparkles,
  Inbox,
  X,
  RotateCcw,
  Settings,
  Download,
  Play,
  Video,
  Youtube,
  Send,
  Upload
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLocalToast } from '../shared/useLocalToast';
import { formatCairoDateTime } from '../utils/timeUtils';
import {
  GrainDiscoveredRecording,
  GrainEducationalDraft,
  Group,
  Lesson
} from '../types';
import {
  loadDiscoveredGrainRecordings,
  loadRemovedGrainLibraryIds,
  saveDiscoveredGrainRecordings,
  syncGrainRecordingsIncrementally,
  evaluateRecordingMatchAgainstLessons,
  detectGrainTwoPartRecordingPairs,
  correctGrainRecordingAssignment,
  removeGrainRecordingFromLocalLibrary,
  restoreRemovedGrainLibraryEntries,
  buildGrainRecordingUnlinkPatch,
  generateEducationalDraftForRecording,
  buildLernstudioDraftFromGrainEducationalDraft,
  loadGrainIntegrationMeta,
  classifyGrainRecordingShareAccess,
  extractStructuredLessonContentForLesson,
  applyExtractedLessonContentToLesson,
  acceptPendingUpdatedLessonExtraction,
  dismissPendingUpdatedLessonExtraction
} from '../services/grainService';
import {
  buildGrainLibraryEntries,
  computeGrainLibraryStats,
  filterGrainLibraryEntries,
  reconcileGrainSyncCounts,
  GrainLibraryEntry,
  GrainLibraryFilterKey,
  GrainLifecycleStatus,
  GrainPrimaryActionKind,
  GrainRecordingSegmentItem
} from '../services/grainRecordingStatus';
import { requestPortalRepublish } from '../shared/portalPublishEvents';
import {
  loadPendingYoutubeUploadRequestIds,
  requestYoutubeUpload
} from '../shared/mirrorUploadRequests';
import { MirrorPortalStalenessNote } from './MirrorPortalStalenessNote';
import { findPairedGrainRecording } from './GrainTitlePicker';
import {
  listParentPortalTokens,
  setRecordingMirrorRemoved
} from '../shared/parentPortalService';
import { loadMirrorProvider } from '../shared/mirrorSettings';
import { auth } from '../shared/firebaseCloudSync';
import {
  buildYoutubeEmbedUrl,
  getRecordingDailymotionStatus,
  getRecordingTelegramStatus,
  getRecordingYoutubeStatus,
  hasAnyRecordingMirror,
  isStandardizedMirrorTitle,
  loadRecordingMirrors,
  type RecordingMirror
} from '../shared/recordingMirrors';
import {
  GrainAdvancedFiltersSheet,
  GrainDeleteConfirmDialog,
  GrainOverflowActionSheet,
  GrainReviewResolveSheet
} from './GrainRecordingActionSheets';
import { GrainRecordingDetailsSheet } from './GrainRecordingDetailsSheet';
import { GroupProfileModal } from './GroupProfileModal';
import { Pagination } from './common/Pagination';
import { RecordingSkeletonList } from './Skeleton';

type Translator = (ar: string, en: string, de: string) => string;

// Grain library pager: 10 recording cards per page.
export const GRAIN_LIBRARY_PAGE_SIZE = 20; // list rows (Abdo 2026-12-12), was 10 video cards

// Clamp a requested page into the existing range (same semantics as
// clampLibraryPage in LernstudioView): a filter/search that shrinks the
// list must never leave the view on an empty "page 3 of 1".
export function clampGrainLibraryPage(currentPage: number, totalPages: number): number {
  const safeTotal = Math.max(1, totalPages);
  return Math.min(Math.max(1, currentPage), safeTotal);
}

function formatCompactDate(dateYmd: string, language: string): string {
  if (!dateYmd || !/^\d{4}-\d{2}-\d{2}$/.test(dateYmd)) return dateYmd || '—';
  const [y, m, d] = dateYmd.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (isNaN(dt.getTime())) return dateYmd;
  try {
    const locale = language === 'ar' ? 'ar-EG' : language === 'de' ? 'de-DE' : 'en-GB';
    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    }).format(dt);
  } catch {
    return dateYmd;
  }
}

function getStatusMeta(status: GrainLifecycleStatus, tr: Translator) {
  switch (status) {
    case 'lesson_extraction_completed':
      return {
        label: tr('مكتمل', 'Completed', 'Abgeschlossen'),
        fullLabel: tr('اكتمل استخراج الحصة', 'Lesson Extraction Completed', 'Lektionsextraktion abgeschlossen'),
        textClass: 'text-emerald-700 dark:text-emerald-400',
        Icon: CheckCircle2
      };
    case 'ai_notes_available':
      return {
        label: tr('ملاحظات AI متاحة', 'AI Notes Available', 'KI-Notizen verfügbar'),
        fullLabel: tr('ملاحظات Grain AI متاحة', 'AI Notes Available', 'KI-Notizen verfügbar'),
        textClass: 'text-primary',
        Icon: Sparkles
      };
    case 'transcript_available':
      return {
        label: tr('النص متاح', 'Transcript Available', 'Transkript verfügbar'),
        fullLabel: tr('النص متاح', 'Transcript Available', 'Transkript verfügbar'),
        textClass: 'text-sky-700 dark:text-sky-400',
        Icon: FileText
      };
    case 'pending_part2':
      return {
        label: tr('بانتظار الجزء 2', 'Pending Part 2', 'Wartet auf Teil 2'),
        fullLabel: tr('بانتظار الجزء 2', 'Pending Part 2', 'Wartet auf Teil 2'),
        textClass: 'text-amber-700 dark:text-amber-400',
        Icon: Clock
      };
    case 'processing':
      return {
        label: tr('قيد المعالجة', 'Processing', 'Verarbeitung'),
        fullLabel: tr('قيد المعالجة', 'Processing', 'Verarbeitung'),
        textClass: 'text-primary',
        Icon: RefreshCw
      };
    case 'review_required':
      return {
        label: tr('يتطلب مراجعة', 'Review Required', 'Prüfung nötig'),
        fullLabel: tr('يتطلب مراجعة', 'Review Required', 'Überprüfung erforderlich'),
        textClass: 'text-amber-700 dark:text-amber-400',
        Icon: AlertTriangle
      };
    case 'processing_failed':
      return {
        label: tr('فشلت المعالجة', 'Processing Failed', 'Fehlgeschlagen'),
        fullLabel: tr('فشلت المعالجة', 'Processing Failed', 'Verarbeitung fehlgeschlagen'),
        textClass: 'text-rose-600 dark:text-rose-400',
        Icon: XCircle
      };
    default:
      return {
        label: tr('تم الاستلام', 'Received', 'Empfangen'),
        fullLabel: tr('تم استلام التسجيل', 'Received', 'Empfangen'),
        textClass: 'text-text-muted',
        Icon: Inbox
      };
  }
}

function getPrimaryActionLabel(action: GrainPrimaryActionKind, tr: Translator): string {
  switch (action) {
    case 'retry':
      return tr('إعادة المحاولة', 'Retry', 'Wiederholen');
    case 'resolve_issue':
      return tr('حل المشكلة', 'Resolve Issue', 'Problem lösen');
    case 'view_progress':
      return tr('عرض التقدم', 'View Progress', 'Fortschritt');
    default:
      return tr('عرض التفاصيل', 'View Details', 'Details');
  }
}

function buildCompactPipelineSummary(entry: GrainLibraryEntry, tr: Translator): string {
  const parts: string[] = [];
  if (entry.grain.transcriptStatus === 'available') {
    parts.push(`${tr('النص', 'Transcript', 'Transkript')}: ${tr('متاح', 'Available', 'Verfügbar')}`);
  } else if (entry.grain.transcriptStatus === 'partial') {
    parts.push(`${tr('النص', 'Transcript', 'Transkript')}: ${tr('جزئي', 'Partial', 'Teilweise')}`);
  } else if (entry.grain.aiNotesAvailable) {
    parts.push(`${tr('ملاحظات AI', 'AI Notes', 'KI-Notizen')}: ${tr('متاحة', 'Available', 'Verfügbar')}`);
  } else if (entry.grain.transcriptStatus === 'unavailable') {
    parts.push(`${tr('النص', 'Transcript', 'Transkript')}: ${tr('غير متاح', 'Unavailable', 'Nicht verfügbar')}`);
  } else if (entry.grain.recordingAvailable) {
    parts.push(`${tr('التسجيل', 'Recording', 'Aufzeichnung')}: ${tr('متاح', 'Available', 'Verfügbar')}`);
  }

  if (entry.extraction.status === 'completed') {
    parts.push(`${tr('الاستخراج', 'Extraction', 'Extraktion')}: ${tr('مكتمل', 'Completed', 'Abgeschlossen')}`);
  } else if (entry.extraction.status === 'partial') {
    parts.push(`${tr('الاستخراج', 'Extraction', 'Extraktion')}: ${tr('جزئي', 'Partial', 'Teilweise')}`);
  } else if (entry.extraction.status === 'failed') {
    parts.push(`${tr('الاستخراج', 'Extraction', 'Extraktion')}: ${tr('فشل', 'Failed', 'Fehlgeschlagen')}`);
  } else if (entry.lifecycleStatus === 'pending_part2') {
    parts.push(tr('تم استلام الجزء 1 فقط', 'Part 1 received only', 'Nur Teil 1 empfangen'));
  }

  if (entry.extraction.hasPendingUpdatedExtraction) {
    parts.push(tr('تحديث متاح', 'Update available', 'Update verfügbar'));
  }

  return parts.join(' · ');
}

export interface YoutubePlayRequest {
  title: string;
  youtubeUrl: string;
}

/** First segment with a complete, embeddable YouTube mirror, if any. */
function firstYoutubePlayRequest(
  entry: GrainLibraryEntry,
  mirrors: ReadonlyMap<string, RecordingMirror>
): YoutubePlayRequest | null {
  for (const seg of entry.segments) {
    const yt = getRecordingYoutubeStatus(seg.recordingId, mirrors);
    if (yt.status === 'uploaded' && buildYoutubeEmbedUrl(yt.youtubeUrl)) {
      return { title: seg.title || entry.title, youtubeUrl: yt.youtubeUrl };
    }
  }
  return null;
}

/**
 * Mirror status per recording segment (2026-12-05 YouTube, 2026-12-05
 * Dailymotion, 2026-12-06 Telegram). Three compact chips per segment —
 * one per provider. Uploaded is a badge-styled link to the provider URL
 * (status text follows the card's existing status-text pattern; the
 * badge itself is the link, no extra labelled button), pending is a
 * muted badge. Theme colours only, no extra explanation. The YouTube
 * chip is unchanged from the original one-provider version; the
 * Dailymotion chip mirrors it in the same style (no Dailymotion brand
 * icon exists in lucide — generic Video icon); the Telegram chip does
 * the same with the Send icon. Telegram also has uploading / held /
 * failed states from the runner (providers.telegram), shown as muted
 * or red badges — never a link until the upload is complete.
 */
function MirrorStatusChips({
  segments,
  mirrors,
  tr,
  onPlayYoutube,
  youtubeUploadState,
  onRequestYoutubeUpload
}: {
  segments: GrainRecordingSegmentItem[];
  mirrors: ReadonlyMap<string, RecordingMirror>;
  tr: Translator;
  onPlayYoutube: (request: YoutubePlayRequest) => void;
  youtubeUploadState: ReadonlyMap<string, 'pending' | 'requesting'>;
  onRequestYoutubeUpload: (segment: GrainRecordingSegmentItem) => void;
}) {
  if (!segments || segments.length === 0) return null;
  const multi = segments.length > 1;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {segments.map((seg) => {
        const ytStatus = getRecordingYoutubeStatus(seg.recordingId, mirrors);
        const dmStatus = getRecordingDailymotionStatus(seg.recordingId, mirrors);
        const tgStatus = getRecordingTelegramStatus(seg.recordingId, mirrors);
        // FIX165-G (30 P3): apply the standardized-title ignored rule
        // locally on ALL providers — a nonstandard recording the
        // runner never sees (older than its 48h list, no mirror doc)
        // showed "Dailymotion/Telegram pending" forever. Uploaded /
        // failed / uploading artifact states are preserved.
        const nonstandardTitle = !isStandardizedMirrorTitle(seg.title);
        const ytIgnored =
          ytStatus.status === 'ignored' || (nonstandardTitle && ytStatus.status === 'pending');
        const dmIgnored =
          dmStatus.status === 'ignored' || (nonstandardTitle && dmStatus.status === 'pending');
        const tgIgnored =
          tgStatus.status === 'ignored' ||
          (nonstandardTitle && (tgStatus.status === 'pending' || tgStatus.status === 'held'));
        const partLabel = multi
          ? `${seg.slot === 'part2' ? '2' : '1'} · `
          : '';
        const partWord = seg.slot === 'part2' ? '2' : '1';
        return (
          <React.Fragment key={seg.recordingId}>
            {ytStatus.status === 'uploaded' ? (
              <button
                type="button"
                key={`${seg.recordingId}-yt`}
                onClick={() =>
                  buildYoutubeEmbedUrl(ytStatus.youtubeUrl)
                    ? onPlayYoutube({ title: seg.title, youtubeUrl: ytStatus.youtubeUrl })
                    : window.open(ytStatus.youtubeUrl, '_blank', 'noreferrer')
                }
                aria-label={tr(
                  `مشاهدة الجزء ${seg.slot === 'part2' ? 'الثاني' : 'الأول'} على يوتيوب`,
                  `Watch Part ${seg.slot === 'part2' ? '2' : '1'} on YouTube`,
                  `Teil ${seg.slot === 'part2' ? '2' : '1'} auf YouTube ansehen`
                )}
                title={tr('مرفوع على يوتيوب — اضغط للمشاهدة', 'Uploaded to YouTube — tap to watch', 'Auf YouTube hochgeladen — tippen zum Ansehen')}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap cursor-pointer"
              >
                <Youtube className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {partLabel}
                  YouTube
                </span>
              </button>
            ) : (
              <>
                <span
                  key={`${seg.recordingId}-yt`}
                  title={
                    ytIgnored
                      ? tr('عنوان غير قياسي — لن يُرفع على يوتيوب', 'Nonstandard title — will not upload to YouTube', 'Nicht standardisierter Titel — kein YouTube-Upload')
                      : ytStatus.status === 'failed'
                        ? ytStatus.willRetry
                          ? tr('فشل الرفع إلى يوتيوب — ستتم إعادة المحاولة', 'YouTube upload failed — will retry', 'YouTube-Upload fehlgeschlagen — wird erneut versucht')
                          : tr('فشل الرفع إلى يوتيوب نهائياً', 'YouTube upload failed permanently', 'YouTube-Upload endgültig fehlgeschlagen')
                        : ytStatus.status === 'uploading'
                          ? tr('جارٍ الرفع إلى يوتيوب', 'Uploading to YouTube', 'Wird auf YouTube hochgeladen')
                          : tr('لم يُرفع على يوتيوب بعد — التسجيل متاح على Grain فقط', 'Not uploaded to YouTube yet — Grain only', 'Noch nicht auf YouTube — nur Grain')
                  }
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${ytStatus.status === 'failed' ? 'bg-red-500/10 text-red-700 dark:text-red-400' : 'bg-surface-hover text-text-muted'}`}
                >
                  {ytIgnored || ytStatus.status === 'failed' ? (
                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {partLabel}
                    {ytIgnored
                      ? tr('يوتيوب متجاهل', 'YouTube ignored', 'YouTube ignoriert')
                      : ytStatus.status === 'failed'
                        ? ytStatus.willRetry
                          ? tr('فشل يوتيوب — إعادة محاولة', 'YouTube failed — will retry', 'YouTube fehlgeschlagen — neuer Versuch')
                          : tr('فشل يوتيوب', 'YouTube failed', 'YouTube fehlgeschlagen')
                        : ytStatus.status === 'uploading'
                          ? tr('يُرفع إلى يوتيوب', 'Uploading to YouTube', 'YouTube-Upload läuft')
                          : tr('بانتظار يوتيوب', 'YouTube pending', 'YouTube ausstehend')}
                  </span>
                </span>
                {/* Upload-to-YouTube-now button (2026-12-09): icon-only
                    44px; writes a mirror_upload_requests queue doc the
                    mirror runner honours on its next run. Disabled
                    while the request is being written or already
                    pending. */}
                {(ytStatus.status === 'pending' || (ytStatus.status === 'failed' && ytStatus.willRetry)) && isStandardizedMirrorTitle(seg.title) && (
                <button
                  type="button"
                  key={`${seg.recordingId}-yt-upload`}
                  aria-disabled={youtubeUploadState.has(seg.recordingId)}
                  onClick={() => { if (!youtubeUploadState.has(seg.recordingId)) onRequestYoutubeUpload(seg); }}
                  aria-label={tr(
                    `رفع الجزء ${seg.slot === 'part2' ? 'الثاني' : 'الأول'} على يوتيوب الآن`,
                    `Upload Part ${seg.slot === 'part2' ? '2' : '1'} to YouTube now`,
                    `Teil ${seg.slot === 'part2' ? '2' : '1'} jetzt auf YouTube hochladen`
                  )}
                  title={
                    youtubeUploadState.get(seg.recordingId) === 'pending'
                      ? tr(
                          'طلب الرفع مسجل — سيُرفع في التشغيلة القادمة',
                          'Upload requested — it will upload on the next run',
                          'Upload angefordert — wird beim nächsten Lauf hochgeladen'
                        )
                      : tr('رفع على يوتيوب الآن', 'Upload to YouTube now', 'Jetzt auf YouTube hochladen')
                  }
                  className="min-h-[44px] min-w-[44px] rounded-full bg-primary-soft text-primary border border-primary-border flex items-center justify-center cursor-pointer transition-colors hover:bg-primary hover:text-primary-fg aria-disabled:opacity-50 disabled:opacity-50 disabled:cursor-default shrink-0"
                >
                  <Upload className="w-4 h-4" />
                </button>
                )}
              </>
            )}
            {dmStatus.status === 'uploaded' && dmStatus.dailymotionUrl ? (
              <a
                key={`${seg.recordingId}-dm`}
                href={dmStatus.dailymotionUrl}
                target="_blank"
                rel="noreferrer"
                aria-label={tr(
                  `مشاهدة الجزء ${seg.slot === 'part2' ? 'الثاني' : 'الأول'} على ديليموشن`,
                  `Watch Part ${partWord} on Dailymotion`,
                  `Teil ${partWord} auf Dailymotion ansehen`
                )}
                title={tr('مرفوع على ديليموشن — اضغط للمشاهدة', 'Uploaded to Dailymotion — tap to watch', 'Auf Dailymotion hochgeladen — tippen zum Ansehen')}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap"
              >
                <Video className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {partLabel}
                  Dailymotion
                </span>
              </a>
            ) : (
              <span
                key={`${seg.recordingId}-dm`}
                title={
                  dmIgnored
                    ? tr('عنوان غير قياسي — لن يُرفع على ديليموشن', 'Nonstandard title — will not upload to Dailymotion', 'Nicht standardisierter Titel — kein Dailymotion-Upload')
                    : dmStatus.status === 'failed'
                      ? dmStatus.willRetry
                        ? tr('فشل الرفع إلى ديليموشن — ستتم إعادة المحاولة', 'Dailymotion upload failed — will retry', 'Dailymotion-Upload fehlgeschlagen — wird erneut versucht')
                        : tr('فشل الرفع إلى ديليموشن نهائياً', 'Dailymotion upload failed permanently', 'Dailymotion-Upload endgültig fehlgeschlagen')
                      : tr('لم يُرفع على ديليموشن بعد — التسجيل متاح على Grain فقط', 'Not uploaded to Dailymotion yet — Grain only', 'Noch nicht auf Dailymotion — nur Grain')
                }
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${dmStatus.status === 'failed' ? 'bg-red-500/10 text-red-700 dark:text-red-400' : 'bg-surface-hover text-text-muted'}`}
              >
                {dmIgnored || dmStatus.status === 'failed' ? (
                  <XCircle className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {partLabel}
                  {dmIgnored
                    ? tr('ديليموشن متجاهل', 'Dailymotion ignored', 'Dailymotion ignoriert')
                    : dmStatus.status === 'failed'
                      ? dmStatus.willRetry
                        ? tr('فشل ديليموشن — إعادة محاولة', 'Dailymotion failed — will retry', 'Dailymotion fehlgeschlagen — neuer Versuch')
                        : tr('فشل ديليموشن', 'Dailymotion failed', 'Dailymotion fehlgeschlagen')
                      : dmStatus.status === 'uploading'
                        ? tr('يُرفع إلى ديليموشن', 'Uploading to Dailymotion', 'Dailymotion-Upload läuft')
                        : tr('بانتظار ديليموشن', 'Dailymotion pending', 'Dailymotion ausstehend')}
                </span>
              </span>
            )}
            {/* TG-APP-STATUS (2026-12-06): Telegram upload status per
                segment — same chip pattern. Only a complete upload is a
                link (t.me/c message link); uploading / held / failed are
                badges, and a recording the runner has not seen yet shows
                the pending badge like the other providers. */}
            {tgStatus.status === 'uploaded' && tgStatus.telegramUrl ? (
              <a
                key={`${seg.recordingId}-tg`}
                href={tgStatus.telegramUrl}
                target="_blank"
                rel="noreferrer"
                aria-label={tr(
                  `مشاهدة الجزء ${seg.slot === 'part2' ? 'الثاني' : 'الأول'} على تيليجرام`,
                  `Watch Part ${partWord} on Telegram`,
                  `Teil ${partWord} auf Telegram ansehen`
                )}
                title={tr('مرفوع على تيليجرام — اضغط للمشاهدة', 'Uploaded to Telegram — tap to watch', 'Auf Telegram hochgeladen — tippen zum Ansehen')}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {partLabel}
                  Telegram
                </span>
              </a>
            ) : tgStatus.status === 'failed' ? (
              <span
                key={`${seg.recordingId}-tg`}
                title={
                  tgStatus.reason
                    ? tr(
                        `فشل الرفع إلى تيليجرام: ${tgStatus.reason}`,
                        `Telegram upload failed: ${tgStatus.reason}`,
                        `Telegram-Upload fehlgeschlagen: ${tgStatus.reason}`
                      )
                    : tr('فشل الرفع إلى تيليجرام', 'Telegram upload failed', 'Telegram-Upload fehlgeschlagen')
                }
                className="inline-flex items-center gap-1 rounded-full bg-red-500/10 text-red-700 dark:text-red-400 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap"
              >
                <XCircle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {partLabel}
                  {tr('فشل تيليجرام', 'Telegram failed', 'Telegram fehlgeschlagen')}
                </span>
              </span>
            ) : tgStatus.status === 'uploading' ? (
              <span
                key={`${seg.recordingId}-tg`}
                title={tr('جارٍ الرفع إلى تيليجرام', 'Uploading to Telegram', 'Wird auf Telegram hochgeladen')}
                className="inline-flex items-center gap-1 rounded-full bg-surface-hover text-text-muted px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap"
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {partLabel}
                  {tr('يُرفع إلى تيليجرام', 'Uploading to Telegram', 'Telegram-Upload läuft')}
                </span>
              </span>
            ) : tgIgnored ? (
              <span
                key={`${seg.recordingId}-tg`}
                title={tr('عنوان غير قياسي — لن يُرفع على تيليجرام', 'Nonstandard title — will not upload to Telegram', 'Nicht standardisierter Titel — kein Telegram-Upload')}
                className="inline-flex items-center gap-1 rounded-full bg-surface-hover text-text-muted px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap"
              >
                <XCircle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {partLabel}
                  {tr('تيليجرام متجاهل', 'Telegram ignored', 'Telegram ignoriert')}
                </span>
              </span>
            ) : tgStatus.status === 'held' ? (
              <span
                key={`${seg.recordingId}-tg`}
                title={
                  tgStatus.reason
                    ? tr(
                        `تيليجرام مؤجل: ${tgStatus.reason}`,
                        `Telegram held: ${tgStatus.reason}`,
                        `Telegram zurückgestellt: ${tgStatus.reason}`
                      )
                    : tr('لم يُرفع على تيليجرام بعد — بانتظار التأكيد', 'Not uploaded to Telegram yet — waiting to be confirmed', 'Noch nicht auf Telegram — wartet auf Bestätigung')
                }
                className="inline-flex items-center gap-1 rounded-full bg-surface-hover text-text-muted px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap"
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {partLabel}
                  {tr('تيليجرام مؤجل', 'Telegram held', 'Telegram zurückgestellt')}
                </span>
              </span>
            ) : (
              <span
                key={`${seg.recordingId}-tg`}
                title={tr('لم يُرفع على تيليجرام بعد — التسجيل متاح على Grain فقط', 'Not uploaded to Telegram yet — Grain only', 'Noch nicht auf Telegram — nur Grain')}
                className="inline-flex items-center gap-1 rounded-full bg-surface-hover text-text-muted px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap"
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {partLabel}
                  {tr('بانتظار تيليجرام', 'Telegram pending', 'Telegram ausstehend')}
                </span>
              </span>
            )}
          </React.Fragment>
        );
      })}
    </span>
  );
}

interface RecordingRowProps {
  entry: GrainLibraryEntry;
  language: string;
  tr: Translator;
  isRetrying: boolean;
  recordingMirrors: ReadonlyMap<string, RecordingMirror>;
  onPrimaryAction: (entry: GrainLibraryEntry) => void;
  onOpenOverflow: (entry: GrainLibraryEntry) => void;
  onOpenDetails: (entry: GrainLibraryEntry) => void;
  onPlayYoutube: (request: YoutubePlayRequest) => void;
  youtubeUploadState: ReadonlyMap<string, 'pending' | 'requesting'>;
  onRequestYoutubeUpload: (segment: GrainRecordingSegmentItem) => void;
}

const MobileRecordingItem = React.memo<RecordingRowProps>(
  ({ entry, language, tr, isRetrying, recordingMirrors, onPrimaryAction, onOpenOverflow, onOpenDetails, onPlayYoutube, youtubeUploadState, onRequestYoutubeUpload }) => {
    const statusMeta = getStatusMeta(entry.lifecycleStatus, tr);
    const StatusIcon = statusMeta.Icon;
    const primaryLabel = getPrimaryActionLabel(entry.primaryAction, tr);
    const pipelineLine = buildCompactPipelineSummary(entry, tr);
    const formattedDate = formatCompactDate(entry.dateYmd, language);
    const youtubePlay = firstYoutubePlayRequest(entry, recordingMirrors);

    const partSlot = entry.segments[0]?.slot;
    return (
      <article className="px-3 py-2.5 space-y-1.5 transition-colors hover:bg-surface-hover/40">
        {/* Compact list row (Abdo 2026-12-12: no video-card look,
            Teil 1 / Teil 2 separate rows): play button + group/title
            + part label + status, all in one line. */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => (youtubePlay ? onPlayYoutube(youtubePlay) : onOpenDetails(entry))}
            aria-label={entry.title}
            className="min-h-[44px] min-w-[44px] rounded-full bg-primary text-primary-fg flex items-center justify-center shadow-sm cursor-pointer shrink-0 active:scale-95 transition-transform"
          >
            <Play className="w-4 h-4 fill-current ms-0.5" />
          </button>
          <h3 className="text-sm font-semibold text-text-main leading-snug line-clamp-2 break-words min-w-0 flex-1">
            {entry.recognition.status === 'recognized'
              ? (entry.recognition.groupName || tr('حصة مرتبطة', 'Linked session', 'Verknüpfte Sitzung'))
              : entry.title}
            {partSlot && (
              <span className="ms-1.5 inline-flex items-center rounded-md bg-surface-hover border border-surface-border px-1.5 py-0.5 text-[11px] font-bold text-text-muted align-middle whitespace-nowrap">
                {partSlot === 'part2'
                  ? tr('الجزء 2', 'Part 2', 'Teil 2')
                  : tr('الجزء 1', 'Part 1', 'Teil 1')}
              </span>
            )}
          </h3>
          <span
            className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 whitespace-nowrap ${statusMeta.textClass}`}
          >
            <StatusIcon
              className={`w-3.5 h-3.5 shrink-0 ${
                entry.lifecycleStatus === 'processing' || isRetrying ? 'animate-spin' : ''
              }`}
            />
            <span>{statusMeta.label}</span>
          </span>
        </div>

        {/* Row 2: Date · Time · Duration · Segments */}
        <div className="text-xs text-text-muted tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span>{formattedDate}</span>
          <span aria-hidden="true">·</span>
          <span>{entry.startTimeHm}</span>
          <span aria-hidden="true">·</span>
          <span>
            {entry.totalDurationMinutes} {tr('دقيقة', 'min', 'Min.')}
          </span>
          {entry.segmentCount === 2 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-text-main">
                {tr('مقطعان (1+2)', '2 segments', '2 Segmente')}
              </span>
            </>
          )}
        </div>

        {/* Mirror status per segment (2026-12-05 YouTube/Dailymotion,
            2026-12-06 Telegram) */}
        <div className="flex flex-wrap items-center gap-1">
          <MirrorStatusChips segments={entry.segments} mirrors={recordingMirrors} tr={tr} onPlayYoutube={onPlayYoutube} youtubeUploadState={youtubeUploadState} onRequestYoutubeUpload={onRequestYoutubeUpload} />
        </div>

        {/* Unrecognized: review reason (group name already sits under the video) */}
        {entry.recognition.status !== 'recognized' && (
          <p className="text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
            {entry.recognition.reviewReasonDetail}
          </p>
        )}

        {/* Row 4: Processing & Extraction summary */}
        {pipelineLine && (
          <div className="text-xs text-text-muted leading-snug">{pipelineLine}</div>
        )}

        {/* Row 5: Contextual Primary Action + Overflow Menu (44px touch targets) */}
        <div className="pt-1 flex items-center justify-between gap-2">
          <button
            type="button"
            aria-disabled={isRetrying && entry.primaryAction === 'retry'}
            onClick={() => { if (!(isRetrying && entry.primaryAction === 'retry')) onPrimaryAction(entry); }}
            className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              entry.primaryAction === 'retry' || entry.primaryAction === 'resolve_issue'
                ? 'bg-primary hover:bg-primary-hover text-primary-fg'
                : 'border border-surface-border bg-surface hover:bg-surface-hover text-text-main'
            }`}
          >
            {isRetrying && entry.primaryAction === 'retry'
              ? tr('جارٍ إعادة المحاولة...', 'Retrying...', 'Wird wiederholt...')
              : primaryLabel}
          </button>

          <button
            type="button"
            onClick={() => onOpenOverflow(entry)}
            aria-label={tr(
              `المزيد من الإجراءات لـ ${entry.title}`,
              `More actions for ${entry.title}`,
              `Weitere Aktionen für ${entry.title}`
            )}
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-hover cursor-pointer transition-colors shrink-0"
          >
            <MoreVertical className="w-5 h-5" />
          </button>
        </div>
      </article>
    );
  }
);

MobileRecordingItem.displayName = 'MobileRecordingItem';

const DesktopRecordingRow = React.memo<RecordingRowProps>(
  ({ entry, language, tr, isRetrying, recordingMirrors, onPrimaryAction, onOpenOverflow, onOpenDetails, onPlayYoutube, youtubeUploadState, onRequestYoutubeUpload }) => {
    const statusMeta = getStatusMeta(entry.lifecycleStatus, tr);
    const StatusIcon = statusMeta.Icon;
    const primaryLabel = getPrimaryActionLabel(entry.primaryAction, tr);
    const pipelineLine = buildCompactPipelineSummary(entry, tr);
    const formattedDate = formatCompactDate(entry.dateYmd, language);
    const youtubePlay = firstYoutubePlayRequest(entry, recordingMirrors);

    return (
      <tr className="hover:bg-surface-hover/40 transition-colors">
        {/* Recording */}
        <td className="py-3 px-4 max-w-[320px] align-top">
          <button
            type="button"
            onClick={() => (youtubePlay ? onPlayYoutube(youtubePlay) : onOpenDetails(entry))}
            className="text-start group cursor-pointer flex items-center gap-2.5 w-full"
          >
            <span className="min-h-[38px] min-w-[38px] rounded-full bg-primary text-primary-fg flex items-center justify-center shadow-sm shrink-0">
              <Play className="w-3.5 h-3.5 fill-current ms-0.5" />
            </span>
            <span className="text-sm font-semibold text-text-main group-hover:text-primary transition-colors line-clamp-2 break-words leading-snug">
              {entry.title}
              {entry.segments[0]?.slot && (
                <span className="ms-1.5 inline-flex items-center rounded-md bg-surface-hover border border-surface-border px-1.5 py-0.5 text-[11px] font-bold text-text-muted align-middle whitespace-nowrap">
                  {entry.segments[0].slot === 'part2'
                    ? tr('الجزء 2', 'Part 2', 'Teil 2')
                    : tr('الجزء 1', 'Part 1', 'Teil 1')}
                </span>
              )}
            </span>
          </button>
          {/* Mirror status per segment (2026-12-05 YouTube/Dailymotion,
              2026-12-06 Telegram) — outside the details button above: a
              link must never nest inside a button. */}
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <MirrorStatusChips segments={entry.segments} mirrors={recordingMirrors} tr={tr} onPlayYoutube={onPlayYoutube} youtubeUploadState={youtubeUploadState} onRequestYoutubeUpload={onRequestYoutubeUpload} />
          </div>
        </td>

        {/* Date */}
        <td className="py-3 px-3 whitespace-nowrap align-top tabular-nums">
          <div className="text-sm font-medium text-text-main">{formattedDate}</div>
          <div className="text-xs text-text-muted mt-0.5">{entry.startTimeHm}</div>
        </td>

        {/* Duration */}
        <td className="py-3 px-3 whitespace-nowrap align-top tabular-nums text-sm text-text-main">
          {entry.totalDurationMinutes} {tr('دقيقة', 'min', 'Min.')}
        </td>

        {/* Group */}
        <td className="py-3 px-3 max-w-[220px] align-top">
          {entry.recognition.status === 'recognized' ? (
            <div>
              <div className="text-sm font-medium text-text-main break-words leading-snug">
                {entry.recognition.groupName || tr('حصة مرتبطة', 'Linked session', 'Verknüpfte Sitzung')}
              </div>
              {entry.recognition.session && (
                <div className="text-xs text-text-muted mt-0.5 tabular-nums">
                  {entry.recognition.session.weekdayName} · {entry.recognition.session.startTime}
                </div>
              )}
            </div>
          ) : (
            <div className="text-xs text-amber-700 dark:text-amber-300 leading-snug">
              {tr('يتطلب مراجعة', 'Review Required', 'Prüfung nötig')}
            </div>
          )}
        </td>

        {/* Processing */}
        <td className="py-3 px-3 max-w-[240px] align-top">
          <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusMeta.textClass}`}>
            <StatusIcon
              className={`w-3.5 h-3.5 shrink-0 ${
                entry.lifecycleStatus === 'processing' || isRetrying ? 'animate-spin' : ''
              }`}
            />
            <span>{statusMeta.label}</span>
          </div>
          {pipelineLine && (
            <div className="text-xs text-text-muted mt-0.5 leading-snug">{pipelineLine}</div>
          )}
        </td>

        {/* Actions */}
        <td className="py-3 px-4 whitespace-nowrap text-end align-top">
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              aria-disabled={isRetrying && entry.primaryAction === 'retry'}
              onClick={() => { if (!(isRetrying && entry.primaryAction === 'retry')) onPrimaryAction(entry); }}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                entry.primaryAction === 'retry' || entry.primaryAction === 'resolve_issue'
                  ? 'bg-primary hover:bg-primary-hover text-primary-fg'
                  : 'border border-surface-border bg-surface hover:bg-surface-hover text-text-main'
              }`}
            >
              {primaryLabel}
            </button>
            <button
              type="button"
              onClick={() => onOpenOverflow(entry)}
              aria-label={tr(
                `المزيد من الإجراءات لـ ${entry.title}`,
                `More actions for ${entry.title}`,
                `Weitere Aktionen für ${entry.title}`
              )}
              className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-hover cursor-pointer transition-colors"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>
        </td>
      </tr>
    );
  }
);

DesktopRecordingRow.displayName = 'DesktopRecordingRow';

export const GrainRecordingsLibraryView: React.FC = () => {
  const {
    lessons,
    students,
    groups,
    groupWeeklySessions,
    zoomMeetingHistory,
    updateLesson,
    saveLernstudioSet,
    language,
    setActiveTab
  } = useApp();

  const tr = useCallback<Translator>(
    (ar, en, de) => (language === 'ar' ? ar : language === 'de' ? de : en),
    [language]
  );

  const [recordings, setRecordings] = useState<GrainDiscoveredRecording[]>([]);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [hasConnectedToken, setHasConnectedToken] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState(false);
  // 2026-12-11 filter fix: the sync toast used to report Grain SESSION
  // count ("149 synchronisiert") while the page counts ENTRY cards (96 —
  // Part 2 sessions merge under Part-1 cards), so Abdo read it as 149
  // recordings missing from the page. The honest toast is built only
  // AFTER the library rebuilds, from the real displayed entry count.
  const [pendingSyncNotice, setPendingSyncNotice] = useState<{
    sessions: number;
    newSessions: number;
    auto: number;
    truncated?: boolean;
  } | null>(null);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [feedbackNotice, setFeedbackNoticeState] = useState<{
    kind: 'success' | 'error';
    text: string;
    // Review 12 #25: segments whose mirror retraction failed, so the
    // notice itself can retry — the item is already gone from the
    // library, so "delete it again" was impossible advice.
    retryRetract?: Array<{ recordingId: string; title?: string; startDatetime?: string }>;
  } | null>(null);
  // Pass11 P3-7: sequenced announcements behind persistent live
  // regions — success polite, errors assertive (the visible notice
  // was inserted already containing text under role="status", so
  // errors were polite and repeats never re-announced).
  const { toastMsg: feedbackSuccessAnnounce, showToast: announceFeedbackSuccess, clearToast: clearFeedbackSuccessAnnounce } = useLocalToast(0);
  const { toastMsg: feedbackErrorAnnounce, showToast: announceFeedbackError, clearToast: clearFeedbackErrorAnnounce } = useLocalToast(0);
  const setFeedbackNotice = (notice: typeof feedbackNotice) => {
    setFeedbackNoticeState(notice);
    if (!notice) {
      clearFeedbackSuccessAnnounce();
      clearFeedbackErrorAnnounce();
    } else if (notice.kind === 'error') {
      clearFeedbackSuccessAnnounce();
      announceFeedbackError(notice.text, 0);
    } else {
      clearFeedbackErrorAnnounce();
      announceFeedbackSuccess(notice.text, 0);
    }
  };
  // Auto-sync on open when stale (Abdo 2026-12-10: page showed Zuletzt
  // 20:13 with an old top item — it only ever loaded the local cache).
  const autoSyncOnOpenRef = useRef(false);
  useEffect(() => {
    if (autoSyncOnOpenRef.current) return;
    autoSyncOnOpenRef.current = true;
    const meta = loadGrainIntegrationMeta();
    if (!meta.hasToken) return;
    const lastMs = Date.parse(meta.lastSuccessfulSyncAt || '');
    if (!Number.isFinite(lastMs) || Date.now() - lastMs > 5 * 60 * 1000) {
      void handleSyncFromGrain(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Idea 1 — "Import from date": re-fetch recordings from a chosen date
  // (uses the existing afterDatetime filter in syncGrainRecordingsIncrementally).
  const [importFromDate, setImportFromDate] = useState('');

  // Per-recording processing & failure state
  const [processingRecordingIds, setProcessingRecordingIds] = useState<Set<string>>(() => new Set());
  const [failedRecordingErrors, setFailedRecordingErrors] = useState<Record<string, string>>({});

  // Grain -> YouTube / Dailymotion / Telegram mirrors (2026-12-05,
  // 2026-12-06): complete mirrors — plus Telegram upload status
  // (held/uploading/failed) — for the visible page only, loaded
  // one-shot (<=20 reads) when the visible list changes. No listener,
  // no polling — a mirror that lands later shows after the next sync /
  // page change / reopen.
  const [recordingMirrors, setRecordingMirrors] = useState<Map<string, RecordingMirror>>(
    () => new Map()
  );
  // In-app YouTube player (2026-12-09): complete mirror plays embedded
  // here instead of leaving the app; null = closed.
  const [playingYoutube, setPlayingYoutube] = useState<{
    title: string;
    embedUrl: string;
  } | null>(null);
  const handlePlayYoutube = useCallback((request: YoutubePlayRequest) => {
    const embedUrl = buildYoutubeEmbedUrl(request.youtubeUrl);
    if (embedUrl) setPlayingYoutube({ title: request.title, embedUrl });
  }, []);
  // Upload-to-YouTube-now requests (2026-12-09): per-segment state for
  // the icon button — 'requesting' while the queue doc is written,
  // 'pending' once the runner still owes the upload.
  const [youtubeUploadState, setYoutubeUploadState] = useState<
    Map<string, 'pending' | 'requesting'>
  >(() => new Map());
  const handleRequestYoutubeUpload = useCallback(
    async (segment: GrainRecordingSegmentItem) => {
      const id = segment.recordingId;
      if (!id) return;
      // army20 #3: only standardized titles enter the mirror queue —
      // never write a request (or promise an upload) the runner will
      // terminally ignore.
      if (!isStandardizedMirrorTitle(segment.title)) {
        setFeedbackNotice({
          kind: 'error',
          text: tr(
            'عنوان التسجيل غير قياسي — لن يُرفع على يوتيوب. العناوين القياسية فقط تدخل قائمة الرفع.',
            'Nonstandard recording title — it will not upload to YouTube. Only standardized titles enter the upload queue.',
            'Nicht standardisierter Titel — kein YouTube-Upload möglich.'
          )
        });
        return;
      }
      setYoutubeUploadState((prev) => {
        if (prev.has(id)) return prev;
        const next = new Map(prev);
        next.set(id, 'requesting');
        return next;
      });
      try {
        await requestYoutubeUpload({
          grainRecordingId: id,
          title: segment.title,
          startDatetime: segment.startDatetime,
          durationSeconds: Math.round((segment.durationMinutes || 0) * 60)
        });
        setYoutubeUploadState((prev) => {
          const next = new Map(prev);
          next.set(id, 'pending');
          return next;
        });
        setFeedbackNotice({
          kind: 'success',
          text: tr(
            'طلب الرفع مسجل — سيُرفع على يوتيوب في التشغيلة القادمة.',
            'Upload requested — it will upload to YouTube on the next run.',
            'Upload angefordert — wird beim nächsten Lauf auf YouTube hochgeladen.'
          )
        });
      } catch {
        setYoutubeUploadState((prev) => {
          const next = new Map(prev);
          next.delete(id);
          return next;
        });
        setFeedbackNotice({
          kind: 'error',
          text: tr(
            'تعذر تسجيل طلب الرفع. تحقق من الاتصال وحاول مرة أخرى.',
            'Could not register the upload request. Check your connection and try again.',
            'Upload-Anforderung konnte nicht gespeichert werden.'
          )
        });
      }
    },
    [tr]
  );

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<GrainLibraryFilterKey>('all');
  const [groupFilter, setGroupFilter] = useState('all');
  const [studentFilter, setStudentFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  // Pager for the recording list: 10 cards per page.
  const [currentPage, setCurrentPage] = useState(1);

  // Contextual Sheets & Modals
  const [detailsEntryId, setDetailsEntryId] = useState<string | null>(null);
  const [overflowEntryId, setOverflowEntryId] = useState<string | null>(null);
  const [resolveEntryId, setResolveEntryId] = useState<string | null>(null);
  const [deleteTargetEntryId, setDeleteTargetEntryId] = useState<string | null>(null);
  // Review 13 #57: delete busy guard (ref flips synchronously).
  const deletingRef = useRef(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [viewingGroup, setViewingGroup] = useState<Group | null>(null);
  const [isResolvingIssue, setIsResolvingIssue] = useState(false);

  // On-demand Educational Draft state (only loaded inside Details sheet)
  const [isGeneratingDraft, setIsGeneratingDraft] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [activeDraft, setActiveDraft] = useState<GrainEducationalDraft | null>(null);
  const [draftApprovedMessage, setDraftApprovedMessage] = useState<string | null>(null);

  const refreshLocalLibrary = useCallback(() => {
    const disc = loadDiscoveredGrainRecordings({ includeRemoved: false });
    const meta = loadGrainIntegrationMeta();
    setRecordings(disc);
    setLastSyncAt(meta.lastSuccessfulSyncAt);
    setHasConnectedToken(meta.hasToken);
  }, []);

  useEffect(() => {
    refreshLocalLibrary();
    const onFocus = () => refreshLocalLibrary();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshLocalLibrary]);

  // Automatic recognition using standardized Zoom sessions & immutable Zoom history (preserving historical compatibility)
  const evaluatedRecordings = useMemo(() => {
    const evaluated = recordings.map((rec) =>
      evaluateRecordingMatchAgainstLessons(
        rec,
        lessons,
        groups,
        students,
        undefined,
        undefined,
        groupWeeklySessions,
        zoomMeetingHistory
      )
    );
    return detectGrainTwoPartRecordingPairs({
      recordings: evaluated,
      lessons,
      groups,
      students
    });
  }, [recordings, lessons, groups, students, groupWeeklySessions, zoomMeetingHistory]);

  const libraryEntries = useMemo(
    () =>
      buildGrainLibraryEntries({
        recordings: evaluatedRecordings,
        lessons,
        groups,
        weeklySessions: groupWeeklySessions,
        zoomHistory: zoomMeetingHistory,
        processingRecordingIds,
        failedRecordingErrors,
        // Abdo 2026-12-12: list view, Teil 1 / Teil 2 separate rows.
        mergeParts: false
      }),
    [
      evaluatedRecordings,
      lessons,
      groups,
      groupWeeklySessions,
      zoomMeetingHistory,
      processingRecordingIds,
      failedRecordingErrors
    ]
  );

  const stats = useMemo(() => computeGrainLibraryStats(libraryEntries), [libraryEntries]);

  // Fire the honest sync toast once the library has rebuilt from the
  // synced store, so the "cards" number in it is exactly the Alle count
  // on screen (sessions − cards = Part-2 sessions merged under Part-1
  // cards — nothing is missing, it is just paired).
  useEffect(() => {
    if (!pendingSyncNotice) return;
    // Round 2 (2026-12-12): sessions must come from the SAME store
    // the cards were built from (recordings state), not from the
    // sync result — when the save silently failed, result=141 vs
    // cards=81 produced the false "60 merged" toast while the
    // accounting line said 118 sessions / 37 two-part.
    const { sessions } = reconcileGrainSyncCounts(
      recordings.length,
      libraryEntries.length
    );
    setFeedbackNotice({
      kind: pendingSyncNotice.truncated ? 'error' : 'success',
      text:
        tr(
          `تمت مزامنة ${sessions} جلسة في المكتبة؛ ${pendingSyncNotice.newSessions} جديدة${pendingSyncNotice.auto > 0 ? `، ${pendingSyncNotice.auto} تمت معالجتها تلقائياً` : ''}.`,
          `Synced ${sessions} sessions in the library; ${pendingSyncNotice.newSessions} new${pendingSyncNotice.auto > 0 ? `, ${pendingSyncNotice.auto} processed automatically` : ''}.`,
          `${sessions} Sitzungen in der Bibliothek synchronisiert; ${pendingSyncNotice.newSessions} neu${pendingSyncNotice.auto > 0 ? `, ${pendingSyncNotice.auto} automatisch verarbeitet` : ''}.`
        ) +
        (pendingSyncNotice.truncated
          ? tr(
              ' المزامنة غير مكتملة: لم تصل كل التسجيلات (الأحدث قد يكون ناقصاً). استخدم «استيراد كل الصفحات» أو «الاستيراد من تاريخ».',
              ' Sync incomplete: not all recordings were fetched (the newest may be missing). Use "Import all pages" or "Import from date".',
              ' Synchronisierung unvollständig: Nicht alle Aufnahmen wurden geladen.'
            )
          : '')
    });
    setPendingSyncNotice(null);
  }, [libraryEntries, pendingSyncNotice, recordings.length, tr]);

  const filteredEntries = useMemo(
    () =>
      filterGrainLibraryEntries(libraryEntries, {
        searchQuery,
        statusFilter,
        groupFilter,
        studentFilter,
        dateFilter,
        students
      }),
    [libraryEntries, searchQuery, statusFilter, groupFilter, studentFilter, dateFilter, students]
  );

  // Reset to page 1 whenever any filter/search changes.
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, groupFilter, studentFilter, dateFilter]);

  // Pagination is computed from the FILTERED list, so the status tabs,
  // search, advanced filters and date filter all compose with the pager.
  // A filter that shrinks the list clamps the page back into range
  // instead of landing on an empty page.
  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / GRAIN_LIBRARY_PAGE_SIZE));
  const safePage = clampGrainLibraryPage(currentPage, totalPages);

  const visibleEntries = useMemo(
    () =>
      filteredEntries.slice(
        (safePage - 1) * GRAIN_LIBRARY_PAGE_SIZE,
        safePage * GRAIN_LIBRARY_PAGE_SIZE
      ),
    [filteredEntries, safePage]
  );

  // Load mirrors for the visible page only (one-shot, <=20
  // reads: 10 cards x at most 2 segments). Merges into the map so a
  // page change never drops mirrors loaded for another page.
  useEffect(() => {
    const ids: string[] = [];
    for (const entry of visibleEntries) {
      for (const seg of entry.segments) {
        if (seg.recordingId) ids.push(seg.recordingId);
      }
    }
    if (ids.length === 0) return;
    let cancelled = false;
    // Pending upload-to-YouTube requests for the visible page, so the
    // button shows its queued state after a reopen too.
    void loadPendingYoutubeUploadRequestIds(ids)
      .then((pendingIds) => {
        if (cancelled || pendingIds.size === 0) return;
        setYoutubeUploadState((prev) => {
          const next = new Map(prev);
          for (const id of pendingIds) {
            if (!next.has(id)) next.set(id, 'pending');
          }
          return next;
        });
      })
      .catch(() => undefined);
    void loadRecordingMirrors(ids)
      .then((found) => {
        if (cancelled) return;
        // Review 13 #56: evict mirrors withdrawn while the page is
        // open — merging only ever added, so a retracted mirror's
        // buttons stayed alive. Ids just re-read and not found are
        // gone; ids from other pages are untouched.
        setRecordingMirrors((prev) => {
          const next = new Map(prev);
          for (const id of ids) {
            const mirror = found.get(id);
            if (mirror) next.set(id, mirror);
            else next.delete(id);
          }
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [visibleEntries]);

  const entryById = useMemo(() => {
    const map = new Map<string, GrainLibraryEntry>();
    for (const e of libraryEntries) map.set(e.id, e);
    return map;
  }, [libraryEntries]);

  const activeDetailsEntry = detailsEntryId ? entryById.get(detailsEntryId) || null : null;
  const activeOverflowEntry = overflowEntryId ? entryById.get(overflowEntryId) || null : null;
  const activeResolveEntry = resolveEntryId ? entryById.get(resolveEntryId) || null : null;
  const activeDeleteEntry = deleteTargetEntryId ? entryById.get(deleteTargetEntryId) || null : null;

  const advancedFilterCount =
    (groupFilter !== 'all' ? 1 : 0) + (studentFilter !== 'all' ? 1 : 0) + (dateFilter ? 1 : 0);
  const hasAnyActiveFilters =
    Boolean(searchQuery.trim()) || statusFilter !== 'all' || advancedFilterCount > 0;

  const clearAllFilters = useCallback(() => {
    setSearchQuery('');
    setStatusFilter('all');
    setGroupFilter('all');
    setStudentFilter('all');
    setDateFilter('');
  }, []);

  // Staleness note (2026-12-09): Sync must actually refresh the
  // Firestore mirror + portal state the note reports on — a Grain-only
  // sync left 'portal never read on this device' standing forever.
  // loadMirrorProvider records a 'mirror' read, listParentPortalTokens
  // records a 'portal' read; both notify the note via
  // FIRESTORE_READ_RECORDED_EVENT so it clears immediately when fresh.
  const refreshMirrorPortalFreshness = useCallback(async () => {
    const uid = auth?.currentUser?.uid || '';
    await Promise.allSettled([
      loadMirrorProvider(),
      uid ? listParentPortalTokens(uid) : Promise.resolve([])
    ]);
  }, []);

  const handleSyncFromGrain = useCallback(
    async (forceFull: boolean = false, afterDatetime?: string) => {
      setIsSyncing(true);
      setShowHeaderMenu(false);
      setFeedbackNotice(null);
      try {
        const result = await syncGrainRecordingsIncrementally({
          lessons: lessons || [],
          groups: groups || [],
          students: students || [],
          weeklySessions: groupWeeklySessions || [],
          zoomMeetingHistory: zoomMeetingHistory || [],
          ...(afterDatetime ? { afterDatetime } : {}),
          // Review16 #16: actually forward the flag — without it "Import
          // all pages" was the same 20-page incremental sync as Sync.
          ...(forceFull ? { forceFull: true } : { maxPages: 20 }),
          onUpdateLesson: updateLesson
        });
        if (!result.success) {
          setFeedbackNotice({
            kind: 'error',
            text:
              result.error ||
              tr(
                'تعذر استيراد التسجيلات من Grain. تحقق من الاتصال في الإعدادات.',
                'Could not sync recordings from Grain. Check your connection in Settings.',
                'Grain-Aufzeichnungen konnten nicht synchronisiert werden.'
              )
          });
        } else {
          refreshLocalLibrary();
          // Grain -> YouTube mirror republish (2026-12-05): same rule
          // as the background fetch in AppContext — when a sync matched
          // recordings that already have a complete mirror, ask for a
          // republish pass so the published snapshots pick up the
          // YouTube links (the hook's hash dedupe skips unchanged ones).
          void (async () => {
            try {
              const matchedIds = result.autoMatchedLessonIds || [];
              if (matchedIds.length === 0) return;
              const ids: string[] = [];
              for (const rec of result.recordings || []) {
                const linkedId = rec.confirmedLessonId || rec.suggestedLessonId;
                if (linkedId && matchedIds.includes(linkedId) && rec.id) ids.push(rec.id);
              }
              if (ids.length === 0) return;
              if (await hasAnyRecordingMirror(ids)) requestPortalRepublish();
            } catch {
              // Best-effort only.
            }
          })();
          // army20 #5: truncated flag rides the pending notice so the
          // rebuilt-library toast never presents it as a clean sync.
          const autoCount = result.autoMatchedLessonIds?.length || 0;
          // Honest toast (2026-12-11 filter fix): do NOT report the
          // session count here — the toast fires from the effect above
          // once the library has rebuilt, so its card count matches Alle.
          setPendingSyncNotice({
            sessions: result.recordings.length,
            newSessions: result.newCount,
            auto: autoCount,
            truncated: Boolean(result.truncated)
          });
        }
      } catch (err: any) {
        setFeedbackNotice({
          kind: 'error',
          text: err?.message || tr('حدث خطأ أثناء المزامنة.', 'Sync error occurred.', 'Synchronisierungsfehler.')
        });
      } finally {
        await refreshMirrorPortalFreshness();
        setIsSyncing(false);
      }
    },
    [lessons, groups, students, groupWeeklySessions, zoomMeetingHistory, updateLesson, refreshLocalLibrary, refreshMirrorPortalFreshness, tr]
  );

  // Idea 1 — "Import from date": re-fetch recordings from the chosen date
  // onward (afterDatetime filter, full 20-page sweep) to recover recordings
  // missed by paging / the incremental since-last-sync cutoff.
  const handleImportFromDate = useCallback(() => {
    if (!importFromDate) return;
    void handleSyncFromGrain(true, importFromDate);
  }, [importFromDate, handleSyncFromGrain]);

  const handleRetryProcessing = useCallback(
    async (entry: GrainLibraryEntry) => {
      const targetLesson = entry.recognition.lesson;
      if (!targetLesson) {
        await handleSyncFromGrain(false);
        return;
      }

      setProcessingRecordingIds((prev) => new Set(prev).add(entry.id));
      setFailedRecordingErrors((prev) => {
        const next = { ...prev };
        delete next[entry.id];
        return next;
      });

      try {
        const extracted = await extractStructuredLessonContentForLesson({
          lesson: targetLesson,
          recordings: evaluatedRecordings
        });
        const applied = applyExtractedLessonContentToLesson(targetLesson, extracted);
        if (applied.updated) {
          updateLesson(targetLesson.id, applied.lessonPatch);
        }
        refreshLocalLibrary();
        setFeedbackNotice({
          kind: 'success',
          text:
            extracted.transcriptStatus === 'transcript_unavailable'
              ? tr(
                  'تم فحص التسجيل: النص وملاحظات AI غير متاحة بعد في Grain.',
                  'Checked Grain: transcript and AI Notes are not available yet.',
                  'Geprüft: Transkript und KI-Notizen sind in Grain noch nicht verfügbar.'
                )
              : tr(
                  'تمت إعادة معالجة التسجيل وتحديث محتوى الحصة بنجاح.',
                  'Recording reprocessed and lesson content updated.',
                  'Aufzeichnung erneut verarbeitet und Unterrichtsinhalt aktualisiert.'
                )
        });
      } catch (err: any) {
        const msg =
          err?.message ||
          tr('فشلت إعادة معالجة التسجيل.', 'Failed to reprocess recording.', 'Erneute Verarbeitung fehlgeschlagen.');
        setFailedRecordingErrors((prev) => ({ ...prev, [entry.id]: msg }));
        setFeedbackNotice({ kind: 'error', text: msg });
      } finally {
        setProcessingRecordingIds((prev) => {
          const next = new Set(prev);
          next.delete(entry.id);
          return next;
        });
      }
    },
    [evaluatedRecordings, handleSyncFromGrain, refreshLocalLibrary, tr, updateLesson]
  );

  const handleResolveIssueToLesson = useCallback(
    async (entry: GrainLibraryEntry, targetLessonId: string) => {
      const targetLesson = lessons.find((l) => l.id === targetLessonId);
      if (!targetLesson) return;

      setIsResolvingIssue(true);
      try {
        const rec = entry.primaryRecording;
        const previousLesson = rec.confirmedLessonId
          ? lessons.find((l) => l.id === rec.confirmedLessonId) || null
          : null;

        const corrected = correctGrainRecordingAssignment({
          recording: rec,
          targetLesson,
          previousLesson,
          groups,
          students,
          preferredSlot: 'auto',
          allowOverwrite: true
        });

        if (corrected.previousLessonPatch && previousLesson) {
          updateLesson(previousLesson.id, corrected.previousLessonPatch);
        }

        const workingLesson: Lesson = {
          ...targetLesson,
          ...corrected.targetLessonPatch
        };
        updateLesson(targetLesson.id, corrected.targetLessonPatch);

        const shareClass =
          rec.shareAccessClassification ||
          classifyGrainRecordingShareAccess({
            recordingUrl: rec.recordingUrl,
            share_state: rec.rawShareState
          }).classification;

        const updatedList = recordings.map((item) =>
          item.id === rec.id
            ? {
                ...item,
                confirmedLessonId: targetLesson.id,
                suggestedLessonId: targetLesson.id,
                matchedGroupId: targetLesson.groupId || undefined,
                matchStatus: 'already_linked' as const,
                shareAccessClassification: shareClass
              }
            : item
        );
        saveDiscoveredGrainRecordings(updatedList);

        try {
          const extracted = await extractStructuredLessonContentForLesson({
            lesson: workingLesson,
            recordings: updatedList
          });
          const applied = applyExtractedLessonContentToLesson(workingLesson, extracted);
          if (applied.updated) {
            updateLesson(targetLesson.id, {
              ...corrected.targetLessonPatch,
              ...applied.lessonPatch
            });
          }
        } catch {
          // Extraction errors handled smoothly on next retry
        }

        refreshLocalLibrary();
        setResolveEntryId(null);
        setFeedbackNotice({
          kind: 'success',
          text: tr(
            `تم ربط التسجيل بحصة ${targetLesson.groupName || targetLesson.date} بنجاح.`,
            `Recording assigned to ${targetLesson.groupName || targetLesson.date}.`,
            `Aufzeichnung wurde ${targetLesson.groupName || targetLesson.date} zugewiesen.`
          )
        });
      } finally {
        setIsResolvingIssue(false);
      }
    },
    [groups, lessons, recordings, refreshLocalLibrary, students, tr, updateLesson]
  );

  const handleConfirmDelete = useCallback(
    async (entry: GrainLibraryEntry) => {
      // #57: a double tap must not re-unlink / re-withdraw.
      if (deletingRef.current) return;
      deletingRef.current = true;
      setIsDeleting(true);
      try {
      for (const seg of entry.segments) {
        removeGrainRecordingFromLocalLibrary(seg.recordingId);
      }
      // M7 (2026-12-06): removing a recording from the library must
      // ALSO unlink it from its lesson — the old code only set
      // removedFromLibrary, so the lesson kept recordingLink/grainMeta
      // and the portal kept showing a recording the teacher thought he
      // removed. Only the matching slot is cleared (a part 2 on the same
      // lesson survives a part 1 delete); the republish then carries
      // the removal to parents.
      let unlinked = false;
      for (const seg of entry.segments) {
        for (const lesson of lessons || []) {
          const patch = buildGrainRecordingUnlinkPatch(lesson, seg.recordingId, seg.recordingUrl);
          if (!patch) continue;
          updateLesson(lesson.id, patch);
          unlinked = true;
        }
      }
      if (unlinked) requestPortalRepublish();
      // P9 (fifth-pass review 2026-12-07): retract the mirrors too —
      // deleting from the library must not leave the video watchable
      // on YouTube / Dailymotion / Telegram, and must not let a later
      // run upload it anyway. The server sets `removed: true` on the
      // mirror doc; the runners delete the provider artifacts on
      // their next run. Best-effort: a failed call leaves the local
      // delete in place, but the teacher is told the mirrors were NOT
      // retracted so he can try again.
      const retractFailedSegs: Array<{ recordingId: string; title?: string; startDatetime?: string }> = [];
      for (const seg of entry.segments) {
        const ok = await setRecordingMirrorRemoved(seg.recordingId, true, {
          title: seg.title || entry.title,
          startDatetime: seg.startDatetime || entry.startDatetime
        });
        if (!ok) {
          retractFailedSegs.push({
            recordingId: seg.recordingId,
            title: seg.title || entry.title,
            startDatetime: seg.startDatetime || entry.startDatetime
          });
        }
      }
      const retractFailed = retractFailedSegs.length > 0;
      if (detailsEntryId === entry.id) setDetailsEntryId(null);
      setDeleteTargetEntryId(null);
      setRecordingMirrors((prev) => {
        const next = new Map(prev);
        for (const seg of entry.segments) next.delete(seg.recordingId);
        return next;
      });
      refreshLocalLibrary();
      setFeedbackNotice({
        kind: retractFailed ? 'error' : 'success',
        ...(retractFailed ? { retryRetract: retractFailedSegs } : {}),
        text: retractFailed
          ? tr(
              'تمت إزالة التسجيل من المكتبة المحلية، لكن تعذّر سحب نسخه المنشورة (YouTube / Dailymotion / Telegram) — اضغط زر إعادة المحاولة.',
              'Removed from the local library, but its published copies (YouTube / Dailymotion / Telegram) could not be retracted — tap the retry button.',
              'Aus der lokalen Bibliothek entfernt, aber die veröffentlichten Kopien (YouTube / Dailymotion / Telegram) konnten nicht zurückgezogen werden — bitte die Wiederholen-Schaltfläche antippen.'
            )
          : tr(
              'تمت إزالة التسجيل من مكتبة Glück، وسيتم سحب نسخه المنشورة (YouTube / Dailymotion / Telegram) — ويبقى محفوظاً في Grain.',
              'Removed from the local Glück library; its published copies (YouTube / Dailymotion / Telegram) will be retracted — it remains intact in Grain.',
              'Aus der lokalen Glück-Bibliothek entfernt; die veröffentlichten Kopien (YouTube / Dailymotion / Telegram) werden zurückgezogen — in Grain weiterhin vorhanden.'
            )
      });
      } finally {
        deletingRef.current = false;
        setIsDeleting(false);
      }
    },
    [detailsEntryId, lessons, refreshLocalLibrary, tr, updateLesson]
  );

  // Review 12 #25: retry ONLY the failed mirror retractions from the
  // notice; success clears it, another failure keeps the (shrunk)
  // retry payload so the teacher can try again when back online.
  const handleRetryRetract = useCallback(
    async (segs: Array<{ recordingId: string; title?: string; startDatetime?: string }>) => {
      const stillFailed: typeof segs = [];
      for (const seg of segs) {
        const ok = await setRecordingMirrorRemoved(seg.recordingId, true, {
          title: seg.title,
          startDatetime: seg.startDatetime
        });
        if (!ok) stillFailed.push(seg);
      }
      setFeedbackNotice(
        stillFailed.length === 0
          ? {
              kind: 'success',
              text: tr(
                'تم سحب النسخ المنشورة (YouTube / Dailymotion / Telegram) بنجاح.',
                'Published copies (YouTube / Dailymotion / Telegram) retracted.',
                'Veröffentlichte Kopien (YouTube / Dailymotion / Telegram) wurden zurückgezogen.'
              )
            }
          : {
              kind: 'error',
              retryRetract: stillFailed,
              text: tr(
                'ما زال تعذّر سحب النسخ المنشورة (YouTube / Dailymotion / Telegram) — تحقق من الاتصال واضغط زر إعادة المحاولة.',
                'Still could not retract the published copies (YouTube / Dailymotion / Telegram) — check the connection and tap retry.',
                'Veröffentlichte Kopien konnten weiterhin nicht zurückgezogen werden — Verbindung prüfen und erneut versuchen.'
              )
            }
      );
    },
    [tr]
  );

  const handleRestoreRemoved = useCallback(() => {
    setShowHeaderMenu(false);
    // P9: clear the mirror-retraction flag for the recordings being
    // restored, so the runners can mirror them again — otherwise a
    // restored recording would stay retracted forever while the library
    // shows it again. Fire-and-forget: the local restore itself never
    // fails on a server error.
    const removedIds = loadRemovedGrainLibraryIds();
    const restored = restoreRemovedGrainLibraryEntries();
    refreshLocalLibrary();
    if (removedIds.length > 0) {
      void Promise.all(removedIds.map((id) => setRecordingMirrorRemoved(id, false)));
    }
    setFeedbackNotice({
      kind: 'success',
      text: tr(
        `تمت استعادة التسجيلات المخفية محلياً (${restored.length} إجمالي).`,
        `Restored locally hidden recordings (${restored.length} total).`,
        `Lokal ausgeblendete Aufzeichnungen wiederhergestellt (${restored.length} gesamt).`
      )
    });
  }, [refreshLocalLibrary, tr]);

  const handleAcceptPendingExtraction = useCallback(
    (entry: GrainLibraryEntry) => {
      if (!entry.recognition.lesson) return;
      const patch = acceptPendingUpdatedLessonExtraction(entry.recognition.lesson);
      if (Object.keys(patch).length > 0) {
        updateLesson(entry.recognition.lesson.id, patch);
        setFeedbackNotice({
          kind: 'success',
          text: tr(
            'تم اعتماد الاستخراج المحدث وحفظه في سجل الحصة.',
            'Updated lesson extraction applied and saved.',
            'Aktualisierte Extraktion übernommen und gespeichert.'
          )
        });
      }
    },
    [tr, updateLesson]
  );

  const handleDismissPendingExtraction = useCallback(
    (entry: GrainLibraryEntry) => {
      if (!entry.recognition.lesson) return;
      const patch = dismissPendingUpdatedLessonExtraction(entry.recognition.lesson);
      if (Object.keys(patch).length > 0) {
        updateLesson(entry.recognition.lesson.id, patch);
        setFeedbackNotice({
          kind: 'success',
          text: tr(
            'تم الاحتفاظ بمحتوى الحصة الذي عدّله المعلم دون تغيير.',
            'Kept your teacher-edited lesson content unchanged.',
            'Ihre bearbeiteten Unterrichtsinhalte wurden unverändert beibehalten.'
          )
        });
      }
    },
    [tr, updateLesson]
  );

  const handleGenerateDraft = useCallback(
    async (entry: GrainLibraryEntry) => {
      setIsGeneratingDraft(true);
      setDraftError(null);
      setDraftApprovedMessage(null);
      approvedDraftRef.current = null;
      try {
        const res = await generateEducationalDraftForRecording(entry.primaryRecording, {
          lesson: entry.recognition.lesson,
          students,
          includeTranscriptAnalysis: true,
          // Review 2026-12-14: include the other part of a two-part
          // lesson (identifier-backed pairing only).
          pairedRecording:
            findPairedGrainRecording(
              recordings,
              entry.primaryRecording,
              entry.recognition.lesson || {
                id:
                  entry.primaryRecording.confirmedLessonId ||
                  entry.primaryRecording.suggestedLessonId ||
                  ''
              }
            ) || null,
          // The library draft feeds the Lernstudio set only — it never
          // composes a lecture summary (that lives in the report card),
          // so no free AI call is spent here.
          composeSummary: false
        });
        if (!res.success || !res.draft) {
          setDraftError(
            res.error ||
              tr(
                'تعذر توليد المسودة التعليمية من هذا التسجيل.',
                'Could not generate educational draft for this recording.',
                'Entwurf konnte nicht erstellt werden.'
              )
          );
          return;
        }
        setActiveDraft(res.draft);
      } catch (err: any) {
        setDraftError(err?.message || 'Draft generation error');
      } finally {
        setIsGeneratingDraft(false);
      }
    },
    [recordings, students, tr]
  );

  // Review 17 #40: one set per generated draft — the button stayed live
  // after success and every extra tap saved another copy. The ref guard
  // is synchronous, so even a double-tap in one frame cannot duplicate;
  // generating a fresh draft re-arms it.
  const approvedDraftRef = useRef<string | null>(null);
  const handleApproveLernstudioSet = useCallback(
    (entry: GrainLibraryEntry) => {
      if (!activeDraft) return;
      const draftKey = `${activeDraft.recordingId}:${entry.id}`;
      if (approvedDraftRef.current === draftKey) return;
      approvedDraftRef.current = draftKey;
      const grp = entry.recognition.group;
      const newSet = buildLernstudioDraftFromGrainEducationalDraft(activeDraft, {
        title: `Grain: ${entry.title}`,
        grade: grp?.grade || 'General',
        level: (grp?.level as any) || 'A1'
      });
      saveLernstudioSet(newSet as any);
      setDraftApprovedMessage(
        tr(
          `تم إنشاء مجموعة Lernstudio "${newSet.title}" (${newSet.items.length} مفردة).`,
          `Created Lernstudio set "${newSet.title}" (${newSet.items.length} items).`,
          `Lernstudio-Set "${newSet.title}" (${newSet.items.length} Einträge) erstellt.`
        )
      );
    },
    [activeDraft, saveLernstudioSet, tr]
  );

  const openDetailsForEntry = useCallback((entry: GrainLibraryEntry) => {
    setActiveDraft(null);
    setDraftError(null);
    setDraftApprovedMessage(null);
    setDetailsEntryId(entry.id);
  }, []);

  const handlePrimaryAction = useCallback(
    (entry: GrainLibraryEntry) => {
      if (entry.primaryAction === 'retry') {
        void handleRetryProcessing(entry);
        return;
      }
      if (entry.primaryAction === 'resolve_issue') {
        setResolveEntryId(entry.id);
        return;
      }
      openDetailsForEntry(entry);
    },
    [handleRetryProcessing, openDetailsForEntry]
  );

  const handleOpenOverflow = useCallback((entry: GrainLibraryEntry) => {
    setOverflowEntryId(entry.id);
  }, []);

  const openGrainSettings = useCallback(() => {
    try {
      (window as any).__glueckPendingSettingsCategory = 'grain';
    } catch {}
    setShowHeaderMenu(false);
    setActiveTab('settings');
  }, [setActiveTab]);

  const filterTabs: Array<{ key: GrainLibraryFilterKey; label: string; count: number }> = useMemo(
    () => [
      { key: 'all', label: tr('الكل', 'All', 'Alle'), count: stats.total },
      { key: 'processing', label: tr('المعالجة', 'Processing', 'Aktiv'), count: stats.processing },
      { key: 'completed', label: tr('مكتمل', 'Completed', 'Fertig'), count: stats.completed },
      { key: 'pending_part2', label: tr('بانتظار الجزء 2', 'Part 2 pending', 'Teil 2 ausstehend'), count: stats.pendingPart2 },
      { key: 'review_required', label: tr('مراجعة', 'Review', 'Prüfen'), count: stats.reviewRequired },
      { key: 'processing_failed', label: tr('فشل', 'Failed', 'Fehler'), count: stats.failed }
    ],
    [stats, tr]
  );

  return (
    <div className="w-full min-w-0 space-y-2.5 pb-[calc(6rem+env(safe-area-inset-bottom,16px))] md:pb-8">
      {/* S13 (sixth pass): mirror/portal chips on this screen come from
          Firestore, not from P2P — show their staleness when offline or
          when the last successful read is over an hour old. */}
      <MirrorPortalStalenessNote scope="mirror" />
      {/* Compact Top Action Bar (Header already displays the section title) */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 text-xs text-text-muted truncate">
          {!hasConnectedToken ? (
            <span className="font-semibold text-amber-700 dark:text-amber-300">
              {tr(
                'Grain غير متصل بعد — اربط الحساب من الإعدادات',
                'Grain is not connected yet — set up in Settings',
                'Grain nicht verbunden — in Einstellungen einrichten'
              )}
            </span>
          ) : lastSyncAt ? (
            <span className="tabular-nums">
              {tr('آخر مزامنة:', 'Last synced:', 'Zuletzt:')}{' '}
              {formatCairoDateTime(lastSyncAt)}
            </span>
          ) : (
            <span>
              {tr(
                `${stats.total} تسجيل محفوظ`,
                `${stats.total} saved recordings`,
                `${stats.total} Aufzeichnungen`
              )}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0 relative">
          {hasConnectedToken ? (
            <>
              <button
                type="button"
                onClick={() => { if (!isSyncing) void handleSyncFromGrain(false); }}
                aria-disabled={isSyncing}
                className="min-h-[44px] px-3.5 rounded-xl bg-primary hover:bg-primary-hover aria-disabled:opacity-50 disabled:opacity-50 text-primary-fg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 shadow-2xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{tr('مزامنة', 'Sync', 'Sync')}</span>
              </button>
              {/* D6 — "Import all pages" is the only rescue from the X-P1-6
                  sync gap, so it is a visible icon-only button next to Sync
                  (icons only, no menu), not hidden behind the ⋮ menu. */}
              <button
                type="button"
                onClick={() => { if (!isSyncing) void handleSyncFromGrain(true); }}
                aria-disabled={isSyncing}
                title={tr('استيراد جميع الصفحات', 'Import All Pages', 'Alle Seiten importieren')}
                aria-label={tr('استيراد جميع الصفحات', 'Import All Pages', 'Alle Seiten importieren')}
                className="min-h-[44px] min-w-[44px] rounded-xl border border-surface-border bg-surface hover:bg-surface-hover text-text-muted hover:text-text-main flex items-center justify-center aria-disabled:opacity-50 disabled:opacity-50 cursor-pointer transition-colors shrink-0"
              >
                <Download className="w-4 h-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={openGrainSettings}
              className="min-h-[44px] px-3.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 shadow-2xs"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{tr('إعداد Grain', 'Configure Grain', 'Grain einrichten')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowHeaderMenu((prev) => !prev)}
            aria-label={tr('خيارات المكتبة', 'Library options', 'Bibliotheksoptionen')}
            aria-expanded={showHeaderMenu}
            className="min-h-[44px] min-w-[44px] rounded-xl border border-surface-border bg-surface hover:bg-surface-hover text-text-muted hover:text-text-main flex items-center justify-center cursor-pointer transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {showHeaderMenu && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowHeaderMenu(false)}
              />
              <div className="absolute top-11 end-0 z-50 w-56 rounded-2xl border border-surface-border bg-surface shadow-lg p-1.5 space-y-0.5">
                <button
                  type="button"
                  onClick={handleRestoreRemoved}
                  className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-2.5 text-start text-xs font-medium text-text-main hover:bg-surface-hover cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-text-muted shrink-0" />
                  <span>{tr('استعادة المخفي محلياً', 'Restore Hidden Entries', 'Ausgeblendete wiederherstellen')}</span>
                </button>
                <button
                  type="button"
                  onClick={openGrainSettings}
                  className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-2.5 text-start text-xs font-semibold text-primary hover:bg-primary-soft cursor-pointer"
                >
                  <Settings className="w-4 h-4 shrink-0" />
                  <span>{tr('إعدادات Grain و Zoom', 'Grain & Zoom Settings', 'Grain & Zoom Einstellungen')}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Idea 1 — "Import from date": re-fetch recordings from a chosen date
          onward (afterDatetime filter) to recover recordings missed by paging.
          Hidden until Grain is connected; the button stays disabled with no
          date picked, and isSyncing disables it during a fetch. */}
      {hasConnectedToken && (
        <div className="flex items-center gap-1.5">
          <label
            htmlFor="grain-import-from-date"
            className="text-[11px] font-bold text-text-muted whitespace-nowrap shrink-0"
          >
            {tr('استيراد من تاريخ:', 'Import from date:', 'Ab Datum importieren:')}
          </label>
          <input
            id="grain-import-from-date"
            type="date"
            value={importFromDate}
            onChange={(e) => setImportFromDate(e.target.value)}
            disabled={isSyncing}
            aria-label={tr('استيراد التسجيلات من هذا التاريخ', 'Import recordings from this date', 'Aufzeichnungen ab diesem Datum importieren')}
            className="min-h-[44px] min-w-0 flex-1 sm:flex-none rounded-xl border border-surface-border bg-surface px-2.5 text-xs font-medium text-text-main focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors aria-disabled:opacity-50 disabled:opacity-50"
          />
          <button
            type="button"
            onClick={() => { if (!isSyncing) handleImportFromDate(); }}
            disabled={!importFromDate}
            aria-disabled={isSyncing}
            title={tr('استيراد التسجيلات من هذا التاريخ', 'Import recordings from this date', 'Aufzeichnungen ab diesem Datum importieren')}
            aria-label={tr('استيراد التسجيلات من هذا التاريخ', 'Import recordings from this date', 'Aufzeichnungen ab diesem Datum importieren')}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-primary hover:bg-primary-hover aria-disabled:opacity-50 disabled:opacity-50 text-primary-fg flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      )}

      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{feedbackSuccessAnnounce ?? ''}</div>
      <div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only">{feedbackErrorAnnounce ?? ''}</div>
      {/* Inline Feedback Notice */}
      {feedbackNotice && (
        <div
          className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedbackNotice.kind === 'error'
              ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          <span className="leading-snug flex-1">{feedbackNotice.text}</span>
          {feedbackNotice.retryRetract && feedbackNotice.retryRetract.length > 0 && (
            <button
              type="button"
              onClick={() => void handleRetryRetract(feedbackNotice.retryRetract!)}
              title={tr('إعادة محاولة سحب النسخ المنشورة', 'Retry retracting published copies', 'Zurückziehen erneut versuchen')}
              aria-label={tr('إعادة محاولة سحب النسخ المنشورة', 'Retry retracting published copies', 'Zurückziehen erneut versuchen')}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg cursor-pointer shrink-0 hover:bg-surface-hover"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setFeedbackNotice(null)}
            aria-label={tr('إغلاق الإشعار', 'Dismiss notice', 'Hinweis schließen')}
            data-toast-close
            className="min-h-[44px] min-w-[44px] -me-1 flex items-center justify-center rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search + Single Unified Segmented Filter Toolbar */}
      <section className="space-y-2" aria-label={tr('البحث والتصفية', 'Search and filters', 'Suche und Filter')}>
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-text-muted/80 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr(
                'بحث في التسجيلات أو المجموعات...',
                'Search recordings or groups...',
                'Aufzeichnungen oder Gruppen suchen...'
              )}
              className="w-full min-h-[44px] ps-8.5 pe-8.5 rounded-xl border border-surface-border bg-surface text-xs font-medium text-text-main placeholder:text-text-muted/70 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={tr('مسح البحث', 'Clear search', 'Suche löschen')}
                className="min-h-[32px] min-w-[32px] absolute top-1/2 -translate-y-1/2 end-1 flex items-center justify-center text-text-muted hover:text-text-main cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowAdvancedFilters(true)}
            aria-label={tr('فلاتر متقدمة', 'Advanced filters', 'Erweiterte Filter')}
            className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              advancedFilterCount > 0
                ? 'border-primary bg-primary-soft text-primary'
                : 'border-surface-border bg-surface text-text-main hover:bg-surface-hover'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{tr('تصفية', 'Filters', 'Filter')}</span>
            {advancedFilterCount > 0 && (
              <span className="tabular-nums">({advancedFilterCount})</span>
            )}
          </button>
        </div>

        {/* Single Unified Status Segmented Bar (Counts + Filtering in one bar) */}
        <div className="flex flex-wrap items-center gap-1 bg-surface-hover p-1 rounded-xl border border-surface-border max-w-full min-w-0">
          {filterTabs.map((tab) => {
            const isActive = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`min-h-[44px] px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 border ${
                  isActive
                    ? 'bg-surface text-primary border-surface-border shadow-2xs'
                    : 'border-transparent text-text-muted hover:text-text-main hover:bg-surface/50'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`tabular-nums text-[10.5px] ${
                    isActive ? 'text-primary' : 'text-text-muted/80'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* 2026-12-11 filter fix: sessions ↔ cards accounting. A 60-min
            lesson produces TWO Grain sessions (Part 1 + Part 2) but ONE
            card, so "149 synchronisiert" never equalled Alle — this line
            makes the arithmetic visible instead of looking like missing
            recordings. */}
        {recordings.length > 0 && (
          <p className="px-1 text-[11px] leading-relaxed text-text-muted tabular-nums">
            {tr(
              `${recordings.length} جلسة • كل جزء في صف لوحده`,
              `${recordings.length} sessions • each part its own row`,
              `${recordings.length} Sitzungen • jeder Teil eine eigene Zeile`
            )}
          </p>
        )}
      </section>

      {/* Recording Library Content */}
      <section className="rounded-2xl border border-surface-border bg-surface overflow-hidden shadow-2xs">
        {isSyncing && filteredEntries.length === 0 ? (
          <RecordingSkeletonList rows={GRAIN_LIBRARY_PAGE_SIZE} />
        ) : filteredEntries.length === 0 ? (
          <div className="px-4 py-6 text-center space-y-2">
            <div className="w-9 h-9 rounded-xl bg-primary-soft border border-primary-border/60 text-primary flex items-center justify-center mx-auto">
              <Inbox className="w-4 h-4" />
            </div>
            <p className="text-xs sm:text-sm font-bold text-text-main">
              {libraryEntries.length === 0
                ? tr('لا توجد تسجيلات مستوردة بعد', 'No recordings imported yet', 'Noch keine Aufzeichnungen importiert')
                : tr('لا توجد تسجيلات مطابقة للتصفية الحالية', 'No recordings match your filters', 'Keine Aufzeichnungen entsprechen den Filtern')}
            </p>
            <p className="text-[11px] text-text-muted max-w-sm mx-auto leading-relaxed">
              {libraryEntries.length === 0
                ? !hasConnectedToken
                  ? tr(
                      'اربط حساب Grain أولاً من الإعدادات لتظهر تسجيلات حصصك وتُطابق تلقائياً.',
                      'Connect Grain in Settings first to automatically import and match your lesson recordings.',
                      'Verbinden Sie Grain zuerst in den Einstellungen, um Aufzeichnungen automatisch zu importieren.'
                    )
                  : tr(
                      'استخدم زر «مزامنة» بالأعلى لاستيراد تسجيلات Grain وربطها بمجموعاتك.',
                      'Use Sync above to import your Grain recordings and match them with your Zoom groups.',
                      'Tippen Sie oben auf Sync, um Grain-Aufzeichnungen zu importieren.'
                    )
                : tr(
                    'جرّب تغيير كلمات البحث أو مسح الفلاتر لعرض جميع التسجيلات.',
                    'Try adjusting your search or clearing filters to view all recordings.',
                    'Ändern Sie die Suche oder setzen Sie die Filter zurück.'
                  )}
            </p>
            {hasAnyActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="min-h-[38px] px-3.5 rounded-xl border border-surface-border bg-surface-hover hover:bg-surface text-xs font-bold text-text-main cursor-pointer"
              >
                {tr('مسح الفلاتر', 'Clear Filters', 'Filter zurücksetzen')}
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Single-Column Compact List (< md: 320px–767px) */}
            <div className="md:hidden divide-y divide-surface-border">
              {visibleEntries.map((entry) => (
                <MobileRecordingItem
                  key={entry.id}
                  entry={entry}
                  language={language}
                  tr={tr}
                  isRetrying={processingRecordingIds.has(entry.id)}
                  recordingMirrors={recordingMirrors}
                  onPrimaryAction={handlePrimaryAction}
                  onOpenOverflow={handleOpenOverflow}
                  onOpenDetails={openDetailsForEntry}
                  onPlayYoutube={handlePlayYoutube}
                  youtubeUploadState={youtubeUploadState}
                  onRequestYoutubeUpload={handleRequestYoutubeUpload}
                />
              ))}
            </div>

            {/* Tablet & Desktop Responsive Structured Table (>= md: 768px–1440px+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-start border-collapse">
                <thead>
                  <tr className="border-b border-surface-border bg-background/60 text-xs font-semibold text-text-muted">
                    <th scope="col" className="py-2.5 px-4 text-start">{tr('التسجيل', 'Recording', 'Aufzeichnung')}</th>
                    <th scope="col" className="py-2.5 px-3 text-start">{tr('التاريخ', 'Date', 'Datum')}</th>
                    <th scope="col" className="py-2.5 px-3 text-start">{tr('المدة', 'Duration', 'Dauer')}</th>
                    <th scope="col" className="py-2.5 px-3 text-start">{tr('المجموعة', 'Group', 'Gruppe')}</th>
                    <th scope="col" className="py-2.5 px-3 text-start">{tr('المعالجة', 'Processing', 'Verarbeitung')}</th>
                    <th scope="col" className="py-2.5 px-4 text-end">{tr('إجراءات', 'Actions', 'Aktionen')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {visibleEntries.map((entry) => (
                    <DesktopRecordingRow
                      key={entry.id}
                      entry={entry}
                      language={language}
                      tr={tr}
                      isRetrying={processingRecordingIds.has(entry.id)}
                      recordingMirrors={recordingMirrors}
                      onPrimaryAction={handlePrimaryAction}
                      onOpenOverflow={handleOpenOverflow}
                      onOpenDetails={openDetailsForEntry}
                  onPlayYoutube={handlePlayYoutube}
                      youtubeUploadState={youtubeUploadState}
                      onRequestYoutubeUpload={handleRequestYoutubeUpload}
                    />
                  ))}
                </tbody>
              </table>
            </div>

          </>
        )}
      </section>

      {/* Pager below the list (10 cards per page; hidden when one page fits) */}
      <Pagination
        currentPage={safePage}
        totalPages={totalPages}
        totalItems={filteredEntries.length}
        pageSize={GRAIN_LIBRARY_PAGE_SIZE}
        onPageChange={setCurrentPage}
        itemName={tr('تسجيل', 'recordings', 'Aufzeichnungen')}
      />

      {/* Contextual Overflow Action Sheet */}
      <GrainOverflowActionSheet
        entry={activeOverflowEntry}
        tr={tr}
        isRetrying={activeOverflowEntry ? processingRecordingIds.has(activeOverflowEntry.id) : false}
        onClose={() => setOverflowEntryId(null)}
        onViewDetails={openDetailsForEntry}
        onOpenGroup={(grp) => setViewingGroup(grp)}
        onRetryProcessing={handleRetryProcessing}
        onRequestDelete={(entry) => setDeleteTargetEntryId(entry.id)}
      />

      {/* Recording Details Sheet / Drawer */}
      <GrainRecordingDetailsSheet
        entry={activeDetailsEntry}
        tr={tr}
        isRetrying={activeDetailsEntry ? processingRecordingIds.has(activeDetailsEntry.id) : false}
        isGeneratingDraft={isGeneratingDraft}
        draftError={draftError}
        draftApprovedMessage={draftApprovedMessage}
        activeDraft={activeDraft}
        onClose={() => setDetailsEntryId(null)}
        onOpenGroup={(grp) => setViewingGroup(grp)}
        onRetryProcessing={handleRetryProcessing}
        onOpenResolveIssue={(entry) => {
          setDetailsEntryId(null);
          setResolveEntryId(entry.id);
        }}
        onAcceptPendingExtraction={handleAcceptPendingExtraction}
        onDismissPendingExtraction={handleDismissPendingExtraction}
        onGenerateDraft={handleGenerateDraft}
        onApproveLernstudioSet={handleApproveLernstudioSet}
        onRequestDelete={(entry) => setDeleteTargetEntryId(entry.id)}
      />

      {/* Exceptional Case Resolution Sheet (Review Required ONLY) */}
      <GrainReviewResolveSheet
        entry={activeResolveEntry}
        lessons={lessons}
        groups={groups}
        tr={tr}
        isSubmitting={isResolvingIssue}
        onClose={() => setResolveEntryId(null)}
        onResolveToLesson={handleResolveIssueToLesson}
      />

      {/* Advanced Filters Bottom Sheet */}
      <GrainAdvancedFiltersSheet
        isOpen={showAdvancedFilters}
        tr={tr}
        groups={groups}
        students={students}
        groupFilter={groupFilter}
        studentFilter={studentFilter}
        dateFilter={dateFilter}
        onGroupChange={setGroupFilter}
        onStudentChange={setStudentFilter}
        onDateChange={setDateFilter}
        onClearAll={() => {
          setGroupFilter('all');
          setStudentFilter('all');
          setDateFilter('');
        }}
        onClose={() => setShowAdvancedFilters(false)}
      />

      {/* Destructive Delete Confirmation Dialog */}
      <GrainDeleteConfirmDialog
        entry={activeDeleteEntry}
        tr={tr}
        isBusy={isDeleting}
        onCancel={() => setDeleteTargetEntryId(null)}
        onConfirm={handleConfirmDelete}
      />

      {/* In-app YouTube player: embedded iframe, icon-only close */}
      {playingYoutube && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3"
          role="dialog"
          aria-modal="true"
          aria-label={playingYoutube.title}
          onClick={() => setPlayingYoutube(null)}
        >
          <div
            className="w-full max-w-3xl rounded-2xl bg-surface border border-surface-border overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 px-3 py-2">
              <h3 className="flex-1 min-w-0 text-sm font-semibold text-text-main truncate">
                {playingYoutube.title}
              </h3>
              <button
                type="button"
                onClick={() => setPlayingYoutube(null)}
                aria-label={tr('إغلاق', 'Close', 'Schließen')}
                className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-hover cursor-pointer transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="relative w-full aspect-video bg-black">
              <iframe
                src={playingYoutube.embedUrl}
                title={playingYoutube.title}
                className="absolute inset-0 w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          </div>
        </div>
      )}

      {/* Linked Group Profile Modal */}
      {viewingGroup && (
        <GroupProfileModal
          group={viewingGroup}
          onClose={() => setViewingGroup(null)}
        />
      )}
    </div>
  );
};
