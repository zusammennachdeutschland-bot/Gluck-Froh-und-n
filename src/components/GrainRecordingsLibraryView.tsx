import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  RefreshCw,
  Search,
  MoreVertical,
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
  reconcileGrainSyncCounts,
  GrainLibraryEntry,
  GrainLibraryFilterKey,
  GrainLifecycleStatus,
  GrainPrimaryActionKind,
  GrainRecordingSegmentItem
} from '../services/grainRecordingStatus';
import {
  applyLibraryView,
  type GrainLibraryViewFilters
} from '../services/grainLibraryViewModel';
import { requestPortalRepublish } from '../shared/portalPublishEvents';
import {
  loadPendingYoutubeUploadRequestIds,
  requestYoutubeUpload
} from '../shared/mirrorUploadRequests';
import { MirrorPortalStalenessNote } from './MirrorPortalStalenessNote';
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
  loadRecordingMirrors,
  type RecordingMirror
} from '../shared/recordingMirrors';
import {
  GrainDeleteConfirmDialog,
  GrainOverflowActionSheet,
  GrainReviewResolveSheet
} from './GrainRecordingActionSheets';
import { GrainRecordingDetailsSheet } from './GrainRecordingDetailsSheet';
import { GroupProfileModal } from './GroupProfileModal';
import { TeacherCrestLogo } from '../shared/components/TeacherCrestLogo';
import { Pagination } from './common/Pagination';

type Translator = (ar: string, en: string, de: string) => string;

// Grain library pager: 10 recording cards per page.
export const GRAIN_LIBRARY_PAGE_SIZE = 10;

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

type StatusMetaRow = {
  label: [string, string, string];
  fullLabel: [string, string, string];
  textClass: string;
  Icon: typeof CheckCircle2;
};

// Table-driven (2026-12-11 rebuild): the old 8-way switch spelled the
// same four fields out eight times; one row per lifecycle status.
const STATUS_META_TABLE: Record<string, StatusMetaRow> = {
  lesson_extraction_completed: {
    label: ['مكتمل', 'Completed', 'Abgeschlossen'],
    fullLabel: ['اكتمل استخراج الحصة', 'Lesson Extraction Completed', 'Lektionsextraktion abgeschlossen'],
    textClass: 'text-emerald-700 dark:text-emerald-400',
    Icon: CheckCircle2
  },
  ai_notes_available: {
    label: ['ملاحظات AI متاحة', 'AI Notes Available', 'KI-Notizen verfügbar'],
    fullLabel: ['ملاحظات Grain AI متاحة', 'AI Notes Available', 'KI-Notizen verfügbar'],
    textClass: 'text-primary',
    Icon: Sparkles
  },
  transcript_available: {
    label: ['النص متاح', 'Transcript Available', 'Transkript verfügbar'],
    fullLabel: ['النص متاح', 'Transcript Available', 'Transkript verfügbar'],
    textClass: 'text-sky-700 dark:text-sky-400',
    Icon: FileText
  },
  pending_part2: {
    label: ['بانتظار الجزء 2', 'Pending Part 2', 'Wartet auf Teil 2'],
    fullLabel: ['بانتظار الجزء 2', 'Pending Part 2', 'Wartet auf Teil 2'],
    textClass: 'text-amber-700 dark:text-amber-400',
    Icon: Clock
  },
  processing: {
    label: ['قيد المعالجة', 'Processing', 'Verarbeitung'],
    fullLabel: ['قيد المعالجة', 'Processing', 'Verarbeitung'],
    textClass: 'text-primary',
    Icon: RefreshCw
  },
  review_required: {
    label: ['يتطلب مراجعة', 'Review Required', 'Prüfung nötig'],
    fullLabel: ['يتطلب مراجعة', 'Review Required', 'Überprüfung erforderlich'],
    textClass: 'text-amber-700 dark:text-amber-400',
    Icon: AlertTriangle
  },
  processing_failed: {
    label: ['فشلت المعالجة', 'Processing Failed', 'Fehlgeschlagen'],
    fullLabel: ['فشلت المعالجة', 'Processing Failed', 'Verarbeitung fehlgeschlagen'],
    textClass: 'text-rose-600 dark:text-rose-400',
    Icon: XCircle
  }
};

const STATUS_META_RECEIVED: StatusMetaRow = {
  label: ['تم الاستلام', 'Received', 'Empfangen'],
  fullLabel: ['تم استلام التسجيل', 'Received', 'Empfangen'],
  textClass: 'text-text-muted',
  Icon: Inbox
};

function getStatusMeta(status: GrainLifecycleStatus, tr: Translator) {
  const row = STATUS_META_TABLE[status] || STATUS_META_RECEIVED;
  return {
    label: tr(row.label[0], row.label[1], row.label[2]),
    fullLabel: tr(row.fullLabel[0], row.fullLabel[1], row.fullLabel[2]),
    textClass: row.textClass,
    Icon: row.Icon
  };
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

type MirrorChipTone = 'ok' | 'muted' | 'bad';

/**
 * One mirror badge for one provider + segment. Uploaded is a link (or a
 * play button for YouTube, which plays in-app), pending/held/uploading
 * is a muted badge, failed is red — never a link until the upload is
 * complete. Theme colours only.
 */
function MirrorChip({
  tone,
  Icon,
  label,
  title,
  href,
  onClick,
  ariaLabel
}: {
  tone: MirrorChipTone;
  Icon: typeof Youtube;
  label: string;
  title?: string;
  href?: string;
  onClick?: () => void;
  ariaLabel?: string;
}) {
  const toneClass =
    tone === 'ok'
      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-bold'
      : tone === 'bad'
        ? 'bg-red-500/10 text-red-700 dark:text-red-400 font-semibold'
        : 'bg-surface-hover text-text-muted font-semibold';
  const className = `inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] whitespace-nowrap ${toneClass}`;
  const inner = (
    <>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </>
  );
  if (href) {
    return (
      <a href={href} target="_blank" rel="noreferrer" title={title} aria-label={ariaLabel} className={className}>
        {inner}
      </a>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} title={title} aria-label={ariaLabel} className={`${className} cursor-pointer`}>
        {inner}
      </button>
    );
  }
  return (
    <span title={title} className={className}>
      {inner}
    </span>
  );
}

/**
 * Mirror status per recording segment (2026-12-05 YouTube, 2026-12-05
 * Dailymotion, 2026-12-06 Telegram). Three compact chips per segment —
 * one per provider. The Dailymotion chip mirrors the YouTube one (no
 * Dailymotion brand icon exists in lucide — generic Video icon); the
 * Telegram chip does the same with the Send icon. Telegram also has
 * uploading / held / failed states from the runner.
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
        const partLabel = multi ? `${seg.slot === 'part2' ? '2' : '1'} · ` : '';
        const partWord = seg.slot === 'part2' ? '2' : '1';
        const partAr = seg.slot === 'part2' ? 'الثاني' : 'الأول';
        return (
          <React.Fragment key={seg.recordingId}>
            {ytStatus.status === 'uploaded' ? (
              <button
                type="button"
                onClick={() =>
                  buildYoutubeEmbedUrl(ytStatus.youtubeUrl)
                    ? onPlayYoutube({ title: seg.title, youtubeUrl: ytStatus.youtubeUrl })
                    : window.open(ytStatus.youtubeUrl, '_blank', 'noreferrer')
                }
                aria-label={tr(
                  `مشاهدة الجزء ${partAr} على يوتيوب`,
                  `Watch Part ${partWord} on YouTube`,
                  `Teil ${partWord} auf YouTube ansehen`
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
                <MirrorChip
                  tone="muted"
                  Icon={Clock}
                  label={`${partLabel}${tr('بانتظار يوتيوب', 'YouTube pending', 'YouTube ausstehend')}`}
                  title={tr('لم يُرفع على يوتيوب بعد — التسجيل متاح على Grain فقط', 'Not uploaded to YouTube yet — Grain only', 'Noch nicht auf YouTube — nur Grain')}
                />
                {/* Upload-to-YouTube-now button (2026-12-09): icon-only
                    44px; writes a mirror_upload_requests queue doc the
                    mirror runner honours on its next run. Disabled
                    while the request is being written or already
                    pending. */}
                <button
                  type="button"
                  key={`${seg.recordingId}-yt-upload`}
                  disabled={youtubeUploadState.has(seg.recordingId)}
                  onClick={() => onRequestYoutubeUpload(seg)}
                  aria-label={tr(`رفع الجزء ${partAr} على يوتيوب الآن`, `Upload Part ${partWord} to YouTube now`, `Teil ${partWord} jetzt auf YouTube hochladen`)}
                  title={
                    youtubeUploadState.get(seg.recordingId) === 'pending'
                      ? tr('طلب الرفع مسجل — سيُرفع في التشغيلة القادمة', 'Upload requested — it will upload on the next run', 'Upload angefordert — wird beim nächsten Lauf hochgeladen')
                      : tr('رفع على يوتيوب الآن', 'Upload to YouTube now', 'Jetzt auf YouTube hochladen')
                  }
                  className="min-h-[44px] min-w-[44px] rounded-full bg-primary-soft text-primary border border-primary-border flex items-center justify-center cursor-pointer transition-colors hover:bg-primary hover:text-primary-fg disabled:opacity-50 disabled:cursor-default shrink-0"
                >
                  <Upload className="w-4 h-4" />
                </button>
              </>
            )}
            {dmStatus.status === 'uploaded' && dmStatus.dailymotionUrl ? (
              <a
                href={dmStatus.dailymotionUrl}
                target="_blank"
                rel="noreferrer"
                aria-label={tr(
                  `مشاهدة الجزء ${partAr} على ديليموشن`,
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
              <MirrorChip
                tone="muted"
                Icon={Clock}
                label={`${partLabel}${tr('بانتظار ديليموشن', 'Dailymotion pending', 'Dailymotion ausstehend')}`}
                title={tr('لم يُرفع على ديليموشن بعد — التسجيل متاح على Grain فقط', 'Not uploaded to Dailymotion yet — Grain only', 'Noch nicht auf Dailymotion — nur Grain')}
              />
            )}
            {tgStatus.status === 'uploaded' && tgStatus.telegramUrl ? (
              <a
                href={tgStatus.telegramUrl}
                target="_blank"
                rel="noreferrer"
                aria-label={tr(
                  `مشاهدة الجزء ${partAr} على تيليجرام`,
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
              <MirrorChip
                tone="bad"
                Icon={XCircle}
                label={`${partLabel}${tr('فشل تيليجرام', 'Telegram failed', 'Telegram fehlgeschlagen')}`}
                title={
                  tgStatus.reason
                    ? tr(`فشل الرفع إلى تيليجرام: ${tgStatus.reason}`, `Telegram upload failed: ${tgStatus.reason}`, `Telegram-Upload fehlgeschlagen: ${tgStatus.reason}`)
                    : tr('فشل الرفع إلى تيليجرام', 'Telegram upload failed', 'Telegram-Upload fehlgeschlagen')
                }
              />
            ) : tgStatus.status === 'uploading' ? (
              <MirrorChip
                tone="muted"
                Icon={Clock}
                label={`${partLabel}${tr('يُرفع إلى تيليجرام', 'Uploading to Telegram', 'Telegram-Upload läuft')}`}
                title={tr('جارٍ الرفع إلى تيليجرام', 'Uploading to Telegram', 'Wird auf Telegram hochgeladen')}
              />
            ) : tgStatus.status === 'held' ? (
              <MirrorChip
                tone="muted"
                Icon={Clock}
                label={`${partLabel}${tr('تيليجرام مؤجل', 'Telegram held', 'Telegram zurückgestellt')}`}
                title={
                  tgStatus.reason
                    ? tr(`تيليجرام مؤجل: ${tgStatus.reason}`, `Telegram held: ${tgStatus.reason}`, `Telegram zurückgestellt: ${tgStatus.reason}`)
                    : tr('لم يُرفع على تيليجرام بعد — بانتظار التأكيد', 'Not uploaded to Telegram yet — waiting to be confirmed', 'Noch nicht auf Telegram — wartet auf Bestätigung')
                }
              />
            ) : (
              <MirrorChip
                tone="muted"
                Icon={Clock}
                label={`${partLabel}${tr('بانتظار تيليجرام', 'Telegram pending', 'Telegram ausstehend')}`}
                title={tr('لم يُرفع على تيليجرام بعد — التسجيل متاح على Grain فقط', 'Not uploaded to Telegram yet — Grain only', 'Noch nicht auf Telegram — nur Grain')}
              />
            )}
          </React.Fragment>
        );
      })}
    </span>
  );
}

interface RecordingCardProps {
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

/**
 * The one recording card (2026-12-11 rebuild): the old page had two
 * renderers — a mobile card and a desktop table — that could drift apart.
 * This single card is used at every width (single column on phones, a
 * responsive grid on wider screens). Cancelled-tied recordings carry a
 * visible "cancelled lesson" label and surface in the Prüfen tab.
 */
const RecordingCard = React.memo<RecordingCardProps>(
  ({ entry, language, tr, isRetrying, recordingMirrors, onPrimaryAction, onOpenOverflow, onOpenDetails, onPlayYoutube, youtubeUploadState, onRequestYoutubeUpload }) => {
    const statusMeta = getStatusMeta(entry.lifecycleStatus, tr);
    const StatusIcon = statusMeta.Icon;
    const primaryLabel = getPrimaryActionLabel(entry.primaryAction, tr);
    const pipelineLine = buildCompactPipelineSummary(entry, tr);
    const formattedDate = formatCompactDate(entry.dateYmd, language);
    const youtubePlay = firstYoutubePlayRequest(entry, recordingMirrors);
    const isCancelledTied = entry.recognition.reviewReasonCode === 'cancelled_lesson';

    return (
      <article className="rounded-2xl border border-surface-border bg-surface overflow-hidden shadow-2xs px-3.5 py-3.5 space-y-2 transition-colors hover:bg-surface-hover/40">
        {/* Video thumb: teacher logo as the card image + play marker
            (display only — no real Grain thumbnail). The play marker is
            a small badge in the corner so the full logo shows clearly
            (a centered button used to cover the crest). */}
        <button
          type="button"
          onClick={() => (youtubePlay ? onPlayYoutube(youtubePlay) : onOpenDetails(entry))}
          aria-label={entry.title}
          className="relative block w-full aspect-video rounded-xl overflow-hidden bg-[#141c2b] cursor-pointer group"
        >
          <span className="absolute inset-0 flex items-center justify-center">
            <TeacherCrestLogo size="md" />
          </span>
          <span className="absolute bottom-2 start-2 w-8 h-8 rounded-full bg-primary text-primary-fg flex md:hidden items-center justify-center shadow-md group-active:scale-95 transition-transform">
            <Play className="w-4 h-4 fill-current ms-0.5" />
          </span>
          <span className="absolute bottom-1.5 start-1.5 w-6 h-6 rounded-full bg-primary text-primary-fg hidden md:flex items-center justify-center shadow group-active:scale-95 transition-transform">
            <Play className="w-3 h-3 fill-current ms-0.5" />
          </span>
          <span className="absolute bottom-2 end-2 bg-black/60 text-white text-[11px] font-semibold px-2 py-0.5 rounded-md tabular-nums">
            {entry.totalDurationMinutes} {tr('دقيقة', 'min', 'Min.')}
          </span>
        </button>

        {/* Caption: group name (or recording title when unrecognized) + status */}
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-[15px] font-semibold text-text-main leading-snug line-clamp-2 break-words min-w-0 flex-1">
            {entry.recognition.status === 'recognized'
              ? (entry.recognition.groupName || tr('حصة مرتبطة', 'Linked session', 'Verknüpfte Sitzung'))
              : entry.title}
          </h3>
          <span
            className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 whitespace-nowrap pt-0.5 ${statusMeta.textClass}`}
          >
            <StatusIcon
              className={`w-3.5 h-3.5 shrink-0 ${
                entry.lifecycleStatus === 'processing' || isRetrying ? 'animate-spin' : ''
              }`}
            />
            <span>{statusMeta.label}</span>
          </span>
        </div>

        {/* Cancelled-tied recordings (2026-12-11): visible label — the
            recording belongs to a cancelled lesson, never a live one. */}
        {isCancelledTied && (
          <p className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 px-2 py-0.5 text-[11px] font-bold">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{tr('حصة ملغاة', 'Cancelled lesson', 'Abgesagte Stunde')}</span>
          </p>
        )}

        {/* Date · Time · Duration · Segments */}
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

        {/* Mirror status per segment (YouTube / Dailymotion / Telegram) */}
        <div className="flex flex-wrap items-center gap-1">
          <MirrorStatusChips segments={entry.segments} mirrors={recordingMirrors} tr={tr} onPlayYoutube={onPlayYoutube} youtubeUploadState={youtubeUploadState} onRequestYoutubeUpload={onRequestYoutubeUpload} />
        </div>

        {/* Unrecognized: review reason (group name already sits under the video) */}
        {entry.recognition.status !== 'recognized' && entry.recognition.reviewReasonDetail && (
          <p className="text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
            {entry.recognition.reviewReasonDetail}
          </p>
        )}

        {/* Processing & Extraction summary */}
        {pipelineLine && (
          <div className="text-xs text-text-muted leading-snug">{pipelineLine}</div>
        )}

        {/* Contextual Primary Action + Overflow Menu (44px touch targets) */}
        <div className="pt-1 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={isRetrying && entry.primaryAction === 'retry'}
            onClick={() => onPrimaryAction(entry)}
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

RecordingCard.displayName = 'RecordingCard';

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
  } | null>(null);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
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

  // Filters — all visible in one row (2026-12-11 rebuild): NO hidden
  // advanced-filters sheet. The old page hid group/student/date behind
  // a sheet, so a stale filter could shrink the list while the tab
  // counts (computed on the unfiltered set) still showed Alle 81.
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<GrainLibraryFilterKey>('all');
  const [groupFilter, setGroupFilter] = useState('all');
  const [studentFilter, setStudentFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');

  // Pager for the recording list: 10 cards per page.
  const [currentPage, setCurrentPage] = useState(1);

  // Contextual Sheets & Modals
  const [detailsEntryId, setDetailsEntryId] = useState<string | null>(null);
  const [overflowEntryId, setOverflowEntryId] = useState<string | null>(null);
  const [resolveEntryId, setResolveEntryId] = useState<string | null>(null);
  const [deleteTargetEntryId, setDeleteTargetEntryId] = useState<string | null>(null);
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
        failedRecordingErrors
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

  // THE single source of truth (2026-12-11 rebuild): one pipeline —
  // non-tab filters first, then a partition into tabs — and the counts
  // come from the SAME filtered set the list renders from. Alle N always
  // equals the cards rendered, by construction; an empty list with
  // Alle > 0 is impossible.
  const viewFilters: GrainLibraryViewFilters = useMemo(
    () => ({
      tab: statusFilter,
      searchQuery,
      groupId: groupFilter,
      studentId: studentFilter,
      dateYmd: dateFilter
    }),
    [statusFilter, searchQuery, groupFilter, studentFilter, dateFilter]
  );
  const view = useMemo(
    () => applyLibraryView(libraryEntries, viewFilters, students),
    [libraryEntries, viewFilters, students]
  );
  const filteredEntries = view.visible;
  const counts = view.counts;

  // Fire the honest sync toast once the library has rebuilt from the
  // synced store, so the "cards" number in it is exactly the Alle count
  // on screen (sessions − cards = Part-2 sessions merged under Part-1
  // cards — nothing is missing, it is just paired).
  useEffect(() => {
    if (!pendingSyncNotice) return;
    const { sessions, entries, mergedPart2Sessions } = reconcileGrainSyncCounts(
      pendingSyncNotice.sessions,
      libraryEntries.length
    );
    setFeedbackNotice({
      kind: 'success',
      text: tr(
        `تمت مزامنة ${sessions} جلسة → ${entries} بطاقة في المكتبة (${mergedPart2Sessions} جزءًا ثانيًا مدموجة تحت بطاقات الجزء الأول)؛ ${pendingSyncNotice.newSessions} جديدة${pendingSyncNotice.auto > 0 ? `، ${pendingSyncNotice.auto} تمت معالجتها تلقائياً` : ''}.`,
        `Synced ${sessions} sessions → ${entries} cards in the library (${mergedPart2Sessions} second parts merged under first-part cards); ${pendingSyncNotice.newSessions} new${pendingSyncNotice.auto > 0 ? `, ${pendingSyncNotice.auto} automatically processed` : ''}.`,
        `${sessions} Sitzungen synchronisiert → ${entries} Karten in der Bibliothek (${mergedPart2Sessions} zweite Teile unter Karten des ersten Teils zusammengeführt); ${pendingSyncNotice.newSessions} neu${pendingSyncNotice.auto > 0 ? `, ${pendingSyncNotice.auto} automatisch verarbeitet` : ''}.`
      )
    });
    setPendingSyncNotice(null);
  }, [libraryEntries, pendingSyncNotice, tr]);

  // Reset to page 1 whenever any filter/search changes.
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, groupFilter, studentFilter, dateFilter]);

  // Pagination is computed from the FILTERED list, so the status tabs,
  // search, filters and date filter all compose with the pager.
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
        if (cancelled || found.size === 0) return;
        setRecordingMirrors((prev) => {
          const next = new Map(prev);
          for (const [id, mirror] of found) next.set(id, mirror);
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

  const hasAnyActiveFilters = view.hasActiveFilters || statusFilter !== 'all';

  // "Filter zurücksetzen": clears search + group + student + date AND
  // the tab back to Alle — one button, no stale filter left behind.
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
          maxPages: 20,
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
          const autoCount = result.autoMatchedLessonIds?.length || 0;
          // Honest toast (2026-12-11 filter fix): do NOT report the
          // session count here — the toast fires from the effect above
          // once the library has rebuilt, so its card count matches Alle.
          setPendingSyncNotice({
            sessions: result.recordings.length,
            newSessions: result.newCount,
            auto: autoCount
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
      let retractFailed = false;
      for (const seg of entry.segments) {
        const ok = await setRecordingMirrorRemoved(seg.recordingId, true, {
          title: seg.title || entry.title,
          startDatetime: seg.startDatetime || entry.startDatetime
        });
        if (!ok) retractFailed = true;
      }
      if (detailsEntryId === entry.id) setDetailsEntryId(null);
      setDeleteTargetEntryId(null);
      refreshLocalLibrary();
      setFeedbackNotice({
        kind: retractFailed ? 'error' : 'success',
        text: retractFailed
          ? tr(
              'تمت إزالة التسجيل من المكتبة المحلية، لكن تعذّر سحب نسخه المنشورة (YouTube / Dailymotion / Telegram) — حاول حذفه مرة أخرى.',
              'Removed from the local library, but its published copies (YouTube / Dailymotion / Telegram) could not be retracted — try deleting it again.',
              'Aus der lokalen Bibliothek entfernt, aber die veröffentlichten Kopien (YouTube / Dailymotion / Telegram) konnten nicht zurückgezogen werden — bitte erneut löschen.'
            )
          : tr(
              'تمت إزالة التسجيل من مكتبة Glück، وسيتم سحب نسخه المنشورة (YouTube / Dailymotion / Telegram) — ويبقى محفوظاً في Grain.',
              'Removed from the local Glück library; its published copies (YouTube / Dailymotion / Telegram) will be retracted — it remains intact in Grain.',
              'Aus der lokalen Glück-Bibliothek entfernt; die veröffentlichten Kopien (YouTube / Dailymotion / Telegram) werden zurückgezogen — in Grain weiterhin vorhanden.'
            )
      });
    },
    [detailsEntryId, lessons, refreshLocalLibrary, tr, updateLesson]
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
      try {
        const res = await generateEducationalDraftForRecording(entry.primaryRecording, {
          lesson: entry.recognition.lesson,
          students,
          includeTranscriptAnalysis: true,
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
    [students, tr]
  );

  const handleApproveLernstudioSet = useCallback(
    (entry: GrainLibraryEntry) => {
      if (!activeDraft) return;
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

  // Tab counts come from applyLibraryView — the same partition the list
  // renders from, so a tab count can never disagree with its list.
  const filterTabs: Array<{ key: GrainLibraryFilterKey; label: string; count: number }> = useMemo(
    () => [
      { key: 'all', label: tr('الكل', 'All', 'Alle'), count: counts.all },
      { key: 'processing', label: tr('المعالجة', 'Processing', 'Aktiv'), count: counts.processing },
      { key: 'completed', label: tr('مكتمل', 'Completed', 'Fertig'), count: counts.completed },
      { key: 'pending_part2', label: tr('بانتظار الجزء 2', 'Part 2 pending', 'Teil 2 ausstehend'), count: counts.pendingPart2 },
      { key: 'review_required', label: tr('مراجعة', 'Review', 'Prüfen'), count: counts.reviewRequired },
      { key: 'processing_failed', label: tr('فشل', 'Failed', 'Fehler'), count: counts.failed }
    ],
    [counts, tr]
  );

  const cardProps = (entry: GrainLibraryEntry) => ({
    entry,
    language,
    tr,
    isRetrying: processingRecordingIds.has(entry.id),
    recordingMirrors,
    onPrimaryAction: handlePrimaryAction,
    onOpenOverflow: handleOpenOverflow,
    onOpenDetails: openDetailsForEntry,
    onPlayYoutube: handlePlayYoutube,
    youtubeUploadState,
    onRequestYoutubeUpload: handleRequestYoutubeUpload
  });

  return (
    <div className="w-full min-w-0 space-y-2.5 pb-[calc(6rem+env(safe-area-inset-bottom,16px))] md:pb-8">
      {/* S13 (sixth pass): mirror/portal chips on this screen come from
          Firestore, not from P2P — show their staleness when offline or
          when the last successful read is over an hour old. */}
      <MirrorPortalStalenessNote />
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
              {lastSyncAt.slice(0, 16).replace('T', ' ')}
            </span>
          ) : (
            <span>
              {tr(
                `${counts.all} تسجيل محفوظ`,
                `${counts.all} saved recordings`,
                `${counts.all} Aufzeichnungen`
              )}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0 relative">
          {hasConnectedToken ? (
            <>
              <button
                type="button"
                onClick={() => handleSyncFromGrain(false)}
                disabled={isSyncing}
                className="min-h-[44px] px-3.5 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-fg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 shadow-2xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{tr('مزامنة', 'Sync', 'Sync')}</span>
              </button>
              {/* D6 — "Import all pages" is the only rescue from the X-P1-6
                  sync gap, so it is a visible icon-only button next to Sync
                  (icons only, no menu), not hidden behind the ⋮ menu. */}
              <button
                type="button"
                onClick={() => handleSyncFromGrain(true)}
                disabled={isSyncing}
                title={tr('استيراد جميع الصفحات', 'Import All Pages', 'Alle Seiten importieren')}
                aria-label={tr('استيراد جميع الصفحات', 'Import All Pages', 'Alle Seiten importieren')}
                className="min-h-[44px] min-w-[44px] rounded-xl border border-surface-border bg-surface hover:bg-surface-hover text-text-muted hover:text-text-main flex items-center justify-center disabled:opacity-50 cursor-pointer transition-colors shrink-0"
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
            className="min-h-[44px] min-w-0 flex-1 sm:flex-none rounded-xl border border-surface-border bg-surface px-2.5 text-xs font-medium text-text-main focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors disabled:opacity-50"
          />
          <button
            type="button"
            onClick={handleImportFromDate}
            disabled={isSyncing || !importFromDate}
            title={tr('استيراد التسجيلات من هذا التاريخ', 'Import recordings from this date', 'Aufzeichnungen ab diesem Datum importieren')}
            aria-label={tr('استيراد التسجيلات من هذا التاريخ', 'Import recordings from this date', 'Aufzeichnungen ab diesem Datum importieren')}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-fg flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Inline Feedback Notice */}
      {feedbackNotice && (
        <div
          role="status"
          className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedbackNotice.kind === 'error'
              ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          <span className="leading-snug">{feedbackNotice.text}</span>
          <button
            type="button"
            onClick={() => setFeedbackNotice(null)}
            aria-label={tr('إغلاق الإشعار', 'Dismiss notice', 'Hinweis schließen')}
            className="min-h-[32px] min-w-[32px] -me-1 flex items-center justify-center rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search + Filters — ALL visible in one row (2026-12-11 rebuild):
          no hidden advanced-filters sheet. Search, group, student and
          Cairo-local date are always on screen, next to the one reset
          button that clears them all AND returns the tab to Alle. */}
      <section className="space-y-2" aria-label={tr('البحث والتصفية', 'Search and filters', 'Suche und Filter')}>
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative flex-1 min-w-[180px]">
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

          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            aria-label={tr('تصفية حسب المجموعة', 'Filter by group', 'Nach Gruppe filtern')}
            className="min-h-[44px] max-w-[180px] rounded-xl border border-surface-border bg-surface px-2.5 text-xs font-medium text-text-main focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors cursor-pointer"
          >
            <option value="all">{tr('كل المجموعات', 'All groups', 'Alle Gruppen')}</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>

          <select
            value={studentFilter}
            onChange={(e) => setStudentFilter(e.target.value)}
            aria-label={tr('تصفية حسب الطالب', 'Filter by student', 'Nach Schüler filtern')}
            className="min-h-[44px] max-w-[180px] rounded-xl border border-surface-border bg-surface px-2.5 text-xs font-medium text-text-main focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors cursor-pointer"
          >
            <option value="all">{tr('كل الطلاب', 'All students', 'Alle Schüler')}</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label={tr('تصفية حسب التاريخ', 'Filter by date', 'Nach Datum filtern')}
            className="min-h-[44px] rounded-xl border border-surface-border bg-surface px-2.5 text-xs font-medium text-text-main focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
          />

          <button
            type="button"
            onClick={clearAllFilters}
            disabled={!hasAnyActiveFilters}
            className="min-h-[44px] px-3.5 rounded-xl border border-surface-border bg-surface hover:bg-surface-hover disabled:opacity-50 text-xs font-bold text-text-main cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            {tr('إعادة تعيين الفلاتر', 'Reset filters', 'Filter zurücksetzen')}
          </button>
        </div>

        {/* Single Unified Status Segmented Bar (Counts + Filtering in one bar).
            Counts come from applyLibraryView — the same partition the list
            renders from — so a count can never disagree with its list. */}
        <div className="flex items-center gap-1 bg-surface-hover p-1 rounded-xl border border-surface-border overflow-x-auto hide-scrollbar">
          {filterTabs.map((tab) => {
            const isActive = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer flex items-center gap-1.5 border ${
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
            recordings. sessions = recordings.length (Grain sessions). */}
        {recordings.length > 0 && (
          <p className="px-1 text-[11px] leading-relaxed text-text-muted tabular-nums">
            {tr(
              `${counts.all} بطاقة • ${recordings.length} جلسة • ${view.twoSegment} بطاقة بجزأين`,
              `${counts.all} cards • ${recordings.length} sessions • ${view.twoSegment} two-part cards`,
              `${counts.all} Karten • ${recordings.length} Sitzungen • ${view.twoSegment} Karten mit 2 Teilen`
            )}
          </p>
        )}
      </section>

      {/* Recording Library Content — one responsive card list at every
          width: single column on phones, a grid on wider screens. The
          old desktop table is gone; the same RecordingCard renders in
          both layouts so the two can never drift apart again. */}
      <section aria-label={tr('مكتبة التسجيلات', 'Recording library', 'Aufzeichnungsbibliothek')}>
        {filteredEntries.length === 0 ? (
          <div className="rounded-2xl border border-surface-border bg-surface px-4 py-6 text-center space-y-2">
            <div className="w-9 h-9 rounded-xl bg-primary-soft border border-primary-border/60 text-primary flex items-center justify-center mx-auto">
              <Inbox className="w-4 h-4" />
            </div>
            <p className="text-xs sm:text-sm font-bold text-text-main">
              {libraryEntries.length === 0
                ? tr('لا توجد تسجيلات مستوردة بعد', 'No recordings imported yet', 'Noch keine Aufzeichnungen importiert')
                : tr('لا توجد تسجيلات مطابقة للفلاتر الحالية', 'No recordings match these filters', 'Keine Aufzeichnungen entsprechen diesen Filtern')}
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
                    'لا توجد بطاقات تطابق البحث أو الفلاتر أو التبويب الحالي — جرّب إعادة تعيين الفلاتر لعرض جميع التسجيلات.',
                    'No cards match the current search, filters or tab — reset the filters to show all recordings.',
                    'Keine Karten entsprechen der aktuellen Suche, den Filtern oder dem Tab — setzen Sie die Filter zurück, um alle Aufzeichnungen zu sehen.'
                  )}
            </p>
            {hasAnyActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="min-h-[44px] px-3.5 rounded-xl border border-surface-border bg-surface-hover hover:bg-surface text-xs font-bold text-text-main cursor-pointer"
              >
                {tr('إعادة تعيين الفلاتر', 'Reset filters', 'Filter zurücksetzen')}
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Single-Column Compact List (< md: 320px–767px) */}
            <div className="md:hidden space-y-2">
              {visibleEntries.map((entry) => (
                <RecordingCard key={entry.id} {...cardProps(entry)} />
              ))}
            </div>

            {/* Tablet & Desktop Responsive Card Grid (>= md: 768px–1440px+) */}
            <div className="hidden md:block">
              <div className="grid gap-2 lg:grid-cols-2 xl:grid-cols-3">
                {visibleEntries.map((entry) => (
                  <RecordingCard key={entry.id} {...cardProps(entry)} />
                ))}
              </div>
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

      {/* Destructive Delete Confirmation Dialog */}
      <GrainDeleteConfirmDialog
        entry={activeDeleteEntry}
        tr={tr}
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

