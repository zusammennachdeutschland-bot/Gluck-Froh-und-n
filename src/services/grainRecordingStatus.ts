import {
  GrainDiscoveredRecording,
  GrainExtractedLessonContent,
  GrainShareAccessClassification,
  Group,
  GroupWeeklySession,
  Lesson,
  Student,
  ZoomMeetingHistory
} from '../types';
import { normalizeSearchText } from '../utils/nameUtils';
import {
  parseRecordingStartMs,
  normalizeRecordingStartDatetime
} from '../shared/recordingStartTime';
import { isDeletedRecord } from '../utils/studentGroupGuards'; // Round33
import {
  classifyGrainRecordingShareAccess,
  normalizeZoomMeetingUrl
} from './grainService';

export type GrainLifecycleStatus =
  | 'received'
  | 'processing'
  | 'transcript_available'
  | 'ai_notes_available'
  | 'lesson_extraction_completed'
  | 'pending_part2'
  | 'review_required'
  | 'processing_failed';

export type GrainRecognitionState = 'recognized' | 'review_required' | 'inaccessible';

export type GrainRecognitionSource =
  | 'active_zoom_id'
  | 'historical_zoom_id'
  | 'standardized_topic'
  | 'calendar_uid'
  | 'schedule_session'
  | 'linked_lesson'
  | 'unresolved';

export type GrainTranscriptAvailability = 'available' | 'partial' | 'unavailable' | 'pending';

export type GrainExtractionState = 'completed' | 'partial' | 'pending' | 'unavailable' | 'failed';

export type GrainLibraryFilterKey =
  | 'all'
  | 'processing'
  | 'completed'
  | 'pending_part2'
  | 'review_required'
  | 'processing_failed';

export type GrainPrimaryActionKind = 'view_details' | 'view_progress' | 'retry' | 'resolve_issue';

export type GrainSecondaryActionKind =
  | 'view_details'
  | 'open_in_grain'
  | 'open_linked_group'
  | 'retry_processing'
  | 'delete_recording';

export interface GrainRecordingSegmentItem {
  slot: 'part1' | 'part2';
  recordingId: string;
  title: string;
  startDatetime: string;
  endDatetime?: string;
  durationMinutes: number;
  recordingUrl: string;
  zoomMeetingId?: string;
  shareAccess: GrainShareAccessClassification;
  hasAiNotes: boolean;
  sourceRecording?: GrainDiscoveredRecording;
}

export interface GrainLibraryEntry {
  /** Stable key for list rendering (primary recording ID) */
  id: string;
  primaryRecording: GrainDiscoveredRecording;
  segments: GrainRecordingSegmentItem[];
  segmentCount: 1 | 2;
  part2StartGapMinutes?: number;
  title: string;
  startDatetime: string;
  dateYmd: string;
  startTimeHm: string;
  totalDurationMinutes: number;
  zoomMeetingId?: string;
  zoomSourceLabel?: string;

  /** A. Independent Recording Recognition state */
  recognition: {
    status: GrainRecognitionState;
    source: GrainRecognitionSource;
    group?: Group;
    groupName?: string;
    session?: GroupWeeklySession;
    lesson?: Lesson;
    reviewReasonCode?:
      | 'conflicting_identifiers'
      | 'multiple_candidates'
      | 'unrecognized_meeting'
      | 'schedule_changed'
      | 'slot_overwrite_conflict'
      | 'inaccessible_recording'
      | 'ambiguous_segment'
      | 'cancelled_lesson';
    reviewReasonDetail?: string;
  };

  /** B. Independent Grain Processing state */
  grain: {
    recordingAvailable: boolean;
    transcriptStatus: GrainTranscriptAvailability;
    aiNotesAvailable: boolean;
    shareAccess: GrainShareAccessClassification;
    processingError?: string;
  };

  /** C. Independent Glück Lesson Extraction state */
  extraction: {
    status: GrainExtractionState;
    content?: GrainExtractedLessonContent;
    teacherEdited: boolean;
    hasPendingUpdatedExtraction: boolean;
  };

  /** Overall lifecycle status accurately derived from actual recording & lesson data */
  lifecycleStatus: GrainLifecycleStatus;
  /** Primary contextual action — NEVER "Match" or "Confirm" */
  primaryAction: GrainPrimaryActionKind;
  /** Applicable secondary actions for overflow menu / bottom sheet */
  secondaryActions: GrainSecondaryActionKind[];
  /** Non-sensitive participant names for search & details display only */
  participantNames: string[];
}

export interface GrainLibraryStats {
  total: number;
  processing: number;
  completed: number;
  reviewRequired: number;
  pendingPart2: number;
  failed: number;
  /** Entries whose card holds two Grain sessions (Part 1 + Part 2). */
  twoSegment: number;
}

/**
 * Segment duration in minutes, honest about unknown (Team E1
 * 2026-12-21): a stored positive durationMinutes wins, else a
 * positive durationSeconds rounds (sub-minute still 1), else 0.
 * The old Math.max(1, ...) invented 1 min for unknown durations and
 * the part-2 metadata fallback invented 20 — X-P2-3: never invent.
 */
// Round32: numeric/Arabic-digit string durations from synced storage
// read 0 (library showed no duration); boolean never invents 1.
const numShape = (v: unknown): number | undefined => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v !== 'string' || !v.trim()) return undefined;
  const t = v.trim().replace(/[٠-٩۰-۹０-９]/g, (d) => {
    const c = d.charCodeAt(0);
    return String(c - (c >= 0xff10 ? 0xff10 : c >= 0x06f0 ? 0x06f0 : 0x0660));
  });
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : undefined;
};

function segmentDurationMinutes(durationMinutes?: unknown, durationSeconds?: unknown): number {
  const mins = numShape(durationMinutes);
  if (mins !== undefined && mins > 0) return Math.round(mins);
  const secs = numShape(durationSeconds);
  if (secs !== undefined && secs > 0) return Math.max(1, Math.round(secs / 60));
  return 0;
}

// Round31: raw start shapes (epoch s/ms, Firestore, Arabic digits)
// read blank here and impossible ISO sliced to a fake dateYmd.
function formatHmFromIso(iso: unknown): string {
  const ms = parseRecordingStartMs(iso);
  if (!ms) return '—';
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatDateYmdFromIso(iso: unknown): string {
  const ms = parseRecordingStartMs(iso);
  if (!ms) return '';
  const d = new Date(ms);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

// Round31 fresh parity: padded ids / part-slot spellings /
// removedFromLibrary:'false' from synced storage broke pairing,
// dedupe and library visibility while canonical rows worked.
const trimId = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const normPartSlot = (v: unknown): 'part1' | 'part2' | undefined => {
  const t = normStatusTok(v).replace(/_/g, '');
  return t === 'part1' ? 'part1' : t === 'part2' ? 'part2' : undefined;
};
// R39: synced hasAiSummary/teacherEdited 'false' read true (AI notes
// claimed, teacher edit locked); pendingUpdatedExtraction 'نعم' false.
const boolish39 = (v: unknown): boolean =>
  v === true || v === 1 || (typeof v === 'string' &&
    ['true','yes','on','y','1','١','نعم','أيوه','ايوه']
      .includes(v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()));
// R45: numeric/Arabic zoom ids crashed/missed; 'false' flags read true.
const foldDigits45 = (s: string): string => s.normalize('NFKC')
  .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
    (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
const zoomId45 = (v: unknown): string | undefined => {
  const t = foldDigits45(trimId(v)).replace(/[\s-]+/g, '');
  return /^\d{8,13}$/.test(t) ? t : undefined;
};
const boolishOpt45 = (v: unknown, def: boolean): boolean => {
  if (v === undefined || v === null) return def;
  if (typeof v === 'boolean') return v;
  if (v === 1) return true;
  if (v === 0) return false;
  if (typeof v === 'string') {
    const t = v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase();
    if (['true','yes','on','y','1','١','نعم','أيوه','ايوه'].includes(t)) return true;
    if (['false','no','off','n','0','٠','لا'].includes(t)) return false;
  }
  return def;
};
const scalarText45 = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const shareAccess45 = (v: unknown): GrainShareAccessClassification | undefined => {
  const t = normStatusTok(v);
  return (['public_access_verified','workspace_only','restricted','link_unavailable','unknown']
    .includes(t) ? t : undefined) as GrainShareAccessClassification | undefined;
};
const isRemovedFlag = (v: unknown): boolean =>
  v === true || v === 1 || // R38 parity with grainService spellings
  (typeof v === 'string' && ['true','yes','on','y','1','١','نعم','أيوه','ايوه']
    .includes(v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()));

function extractCanonicalZoomId(rec: GrainDiscoveredRecording, session?: GroupWeeklySession): string | undefined {
  return zoomId45(rec.zoomMeetingId)
    || normalizeZoomMeetingUrl(scalarText45(rec.zoomMeetingUrl))?.meetingId
    || zoomId45(rec.evidence?.normalizedGrainZoomId)
    || zoomId45(session?.zoomMeetingId);
}

function deriveRecognitionSource(
  rec: GrainDiscoveredRecording,
  isRecognized: boolean
): GrainRecognitionSource {
  if (!isRecognized) return 'unresolved';
  if (boolish39(rec.evidence?.matchedFromHistory)) return 'historical_zoom_id'; // R45 'false'
  const tier45 = normStatusTok(rec.matchTier) || normStatusTok(rec.evidence?.matchTier);
  if (tier45 === 'zoom_meeting_id') return 'active_zoom_id';
  if (tier45 === 'standardized_topic') return 'standardized_topic';
  if (tier45 === 'calendar_uid') return 'calendar_uid';
  if (normStatusTok(rec.matchStatus) === 'already_linked') return 'linked_lesson';
  return 'schedule_session';
}

function deriveReviewReason(rec: GrainDiscoveredRecording): {
  code: NonNullable<GrainLibraryEntry['recognition']['reviewReasonCode']>;
  detail: string;
} {
  const reasons45 = (Array.isArray(rec.matchReasons) ? rec.matchReasons : [rec.matchReasons])
    .map(scalarText45).filter(Boolean); // R45 string/object reasons crashed join/find
  const joinedReasons = reasons45.join(' ');
  const lower = joinedReasons.toLowerCase();

  // Cancelled-tied recordings are surfaced in the review queue (Prüfen)
  // instead of dropped (2026-12-11 fix): the matcher flag can over-fire
  // on a cancelled duplicate of an active lesson, so the teacher must see
  // the recording and decide — re-check it or remove it.
  if (lower.includes('cancelled lesson')) {
    return {
      code: 'cancelled_lesson',
      detail:
        reasons45.find((r) => /cancelled lesson/i.test(r)) ||
        'Recording was tied to a cancelled lesson and is shown for review.'
    };
  }

  if (normStatusTok(rec.matchStatus) === 'inaccessible' || !scalarText45(rec.recordingUrl)) {
    return {
      code: 'inaccessible_recording',
      detail: 'Recording link is missing or inaccessible in Grain.'
    };
  }
  if (
    lower.includes('conflicting identifiers') ||
    lower.includes('different weekly session') ||
    normStatusTok(rec.evidence?.zoomLinkStatus) === 'mismatch'
  ) {
    return {
      code: 'conflicting_identifiers',
      detail:
        reasons45.find((r) => /conflict|mismatch|differs|different weekly session/i.test(r)) ||
        'Zoom meeting identity conflicts with the recording topic or scheduled session.'
    };
  }
  if (lower.includes('overlaps another scheduled lesson') || lower.includes('potential part 2')) {
    return {
      code: 'ambiguous_segment',
      detail:
        reasons45.find((r) => /part 2|overlaps/i.test(r)) ||
        'Second recording segment overlaps another scheduled session and could not be paired automatically.'
    };
  }
  if (lower.includes('already contains an existing recording link')) {
    return {
      code: 'slot_overwrite_conflict',
      detail: 'Target lesson already has a linked recording; review before replacing it.'
    };
  }
  if (normStatusTok(rec.matchStatus) === 'multiple_possible_lessons') {
    return {
      code: 'multiple_candidates',
      detail: 'Multiple scheduled lessons overlap this recording time window without a unique Zoom identity.'
    };
  }
  if (boolish39(rec.evidence?.scheduleChangedRequiresConfirmation)) {
    return {
      code: 'schedule_changed',
      detail: 'Recording time differs from the group’s usual weekly schedule.'
    };
  }
  return {
    code: 'unrecognized_meeting',
    detail:
      'No recognizable standardized Zoom meeting ID, historical meeting mapping, or matching scheduled session was found.'
  };
}

function isExtractedContentPopulated(content?: GrainExtractedLessonContent): boolean {
  if (!content || typeof content !== 'object') return false;
  if (normStatusTok(content.transcriptStatus) === 'transcript_unavailable') return false;
  const list45 = (v: unknown) => Array.isArray(v) && v.some((x) => scalarText45(x));
  return Boolean(scalarText45(content.themaDerStunde)
    || scalarText45(content.formattedLessonSummaryDe)
    || list45(content.behandelteInhalte) || list45(content.neueWoerterUndRedemittel)
    || list45(content.grammatik));
}

/**
 * Builds modernized library entries by:
 * 1. Pairing Part 1 + Part 2 segments belonging to the same logical Glück lesson without duplicates.
 * 2. Separating Recognition, Grain Processing, and Glück Lesson Extraction states cleanly.
 * 3. Computing accurate lifecycle statuses and contextual actions (no Match/Confirm actions on normal items).
 */
// Round26: synced/imported status spellings (' Cancelled ', ' Archived ')
// classify like the canonical token, as lessons-domain normToken does.
// Round30: separator spellings ('needs-update', 'in progress') and US
// 'canceled' canonicalize like backupEngine does for imported rows.
const AR_TOK36: Record<string, string> = {
  'تمت_المطابقة_تلقائياً': 'automatically_matched', 'تمت_المطابقة_تلقائيا': 'automatically_matched',
  'مطابقة_تلقائية': 'automatically_matched', 'مرتبط_بالفعل': 'already_linked',
  'مطابقة_قوية': 'strong_match', 'غير_مرتبط': 'unmatched',
  'يحتاج_تأكيد': 'needs_confirmation', 'غير_متاح': 'inaccessible',
  'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مؤرشف': 'archived', 'محذوف': 'deleted',
  'الجزء_الأول': 'part1', 'الجزء_الاول': 'part1', 'جزء_١': 'part1', 'جزء_1': 'part1',
  'الجزء_الثاني': 'part2', 'جزء_٢': 'part2', 'جزء_2': 'part2'
};
const normStatusTok = (v: unknown): string => {
  const t = typeof v === 'string' ? foldDigits45(v).replace(/[\u200b-\u200f\ufeff]/g, '')
    .trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '') : ''; // R45 fullwidth/ZW
  return AR_TOK36[t] || (t === 'canceled' ? 'cancelled' : t);
};

export function buildGrainLibraryEntries(options: {
  recordings: GrainDiscoveredRecording[];
  lessons: Lesson[];
  groups: Group[];
  weeklySessions?: GroupWeeklySession[];
  zoomHistory?: ZoomMeetingHistory[];
  processingRecordingIds?: ReadonlySet<string>;
  failedRecordingErrors?: Readonly<Record<string, string>>;
  // Abdo 2026-12-12: "ومش لازم ندمج الجزئين مع بعض" — the library
  // list shows Teil 1 and Teil 2 as separate rows, so entry count =
  // session count and no session can be swallowed by pairing.
  mergeParts?: boolean;
}): GrainLibraryEntry[] {
  const {
    recordings = [],
    lessons = [],
    groups = [],
    weeklySessions = [],
    zoomHistory = [],
    processingRecordingIds,
    failedRecordingErrors,
    mergeParts: mergePartsRaw = true
  } = options || ({} as any);
  // R45: non-array collections crashed; mergeParts 'false' merged.
  const mergeParts = boolishOpt45(mergePartsRaw, true);
  const arr45 = <T,>(v: unknown): T[] => (Array.isArray(v) ? v : []);

  const activeGroups = arr45<any>(groups).filter((g) => g && !isDeletedRecord(g));
  const activeSessions = arr45<any>(weeklySessions).filter((s) => s && !isDeletedRecord(s));
  // Cancelled lessons never resolve as a recording's lesson here: a
  // cancelled-tied recording is shown in the review queue (Prüfen) as
  // unmatched instead — it must never vanish from the page (2026-12-11
  // fix: a cancelled duplicate row over-flagged real recordings and 12
  // new sessions produced zero entries).
  const activeLessons = arr45<any>(lessons).filter((l) => l && !isDeletedRecord(l) && normStatusTok(l.status) !== 'cancelled');

  // A recording is tied to a cancelled lesson when the matcher flagged it
  // (cancelledLessonId) or when a stored link/suggestion still points at a
  // lesson that has since been cancelled. Such recordings are surfaced in
  // the review queue below instead of dropped, so the teacher can see and
  // rescue them.
  const cancelledLessonIds = new Set(
    arr45<any>(lessons).filter((l) => l && normStatusTok(l.status) === 'cancelled').map((l) => trimId(l.id))
  );
  const isCancelledTiedRecording = (rec: GrainDiscoveredRecording | undefined): boolean => {
    if (!rec) return false;
    if (rec.cancelledLessonId) return true;
    if (rec.confirmedLessonId && cancelledLessonIds.has(rec.confirmedLessonId)) return true;
    if (rec.suggestedLessonId && cancelledLessonIds.has(rec.suggestedLessonId)) return true;
    return false;
  };

  // P2-19 (review round 3): a recording whose ONLY tie to a cancelled
  // lesson is a stale suggestion must not be hidden. The lesson may have
  // been cancelled and then replaced (rescheduled) after the suggestion
  // was stored — the recording belongs back in review so the next Grain
  // sync can re-match it against the replacement lesson. The stale
  // suggestion is cleared and the match reset to unmatched; the stored
  // recording itself is untouched (the matcher re-evaluates it on the
  // next sync). A matcher flag (cancelledLessonId) or a confirmed link
  // to a cancelled lesson is surfaced in review instead (see
  // withCancelledTieSurfaced below) — never dropped.
  const withStaleSuggestionCleared = (
    rec: GrainDiscoveredRecording
  ): GrainDiscoveredRecording => {
    if (!rec) return rec;
    if (rec.cancelledLessonId) return rec;
    if (rec.confirmedLessonId && cancelledLessonIds.has(rec.confirmedLessonId)) return rec;
    if (!rec.suggestedLessonId || !cancelledLessonIds.has(rec.suggestedLessonId)) return rec;
    return {
      ...rec,
      matchStatus: 'unmatched',
      cancelledLessonId: undefined,
      suggestedLessonId: undefined,
      confirmedLessonId: undefined,
      matchedGroupId: undefined,
      matchedGroupName: undefined,
      matchedStudentIds: undefined,
      confidenceScore: 0,
      confidenceLevel: 'low',
      matchTier: undefined,
      matchReasons: [
        'Previous suggestion points at a cancelled lesson — re-checking against current lessons.'
      ],
      workflowStatuses: ['needs_teacher_confirmation']
    };
  };

  // Cancelled-tie surfacing (2026-12-11 fix): a recording tied to a
  // cancelled lesson — matcher flag, confirmed link, or a suggestion the
  // stale-clear above did not already reset — is shown in the review
  // queue (Prüfen) as unmatched instead of vanishing from the page. The
  // cancelled tie is cleared on the entry copy (the stored recording is
  // untouched; the matcher re-evaluates it on the next sync) and the
  // reason names the cancelled lesson, so the teacher can re-check it
  // against the current lessons or remove it. Genuinely-cancelled
  // lessons' recordings land here too — visible in Prüfen with the
  // reason, instead of silently missing.
  const withCancelledTieSurfaced = (
    rec: GrainDiscoveredRecording
  ): GrainDiscoveredRecording => {
    if (!rec || !isCancelledTiedRecording(rec)) return rec;
    const tiedId = rec.cancelledLessonId || rec.confirmedLessonId || rec.suggestedLessonId;
    const tiedLesson = arr45<any>(lessons).find((l) => l && trimId(l.id) === trimId(tiedId));
    const label = tiedLesson
      ? `"${tiedLesson.title || tiedLesson.groupName || tiedLesson.id}" (${[tiedLesson.date, tiedLesson.time].filter(Boolean).join(' ')})`
      : 'a cancelled lesson';
    return {
      ...rec,
      matchStatus: 'unmatched',
      cancelledLessonId: undefined,
      suggestedLessonId: undefined,
      confirmedLessonId: undefined,
      matchedGroupId: undefined,
      matchedGroupName: undefined,
      matchedStudentIds: undefined,
      confidenceScore: 0,
      confidenceLevel: 'low',
      matchTier: undefined,
      matchReasons: [
        `Recording was tied to cancelled lesson ${label} — shown for review so it is not lost; check it against the current lessons or remove it.`,
        ...(rec.matchReasons || [])
      ],
      workflowStatuses: ['needs_teacher_confirmation']
    };
  };

  const lessonById = new Map<string, Lesson>();
  for (const l of activeLessons) lessonById.set(trimId(l.id), l);

  const groupById = new Map<string, Group>();
  for (const g of activeGroups) groupById.set(trimId(g.id), g);

  const sessionById = new Map<string, GroupWeeklySession>();
  for (const s of activeSessions) sessionById.set(trimId(s.id), s);

  const recById = new Map<string, GrainDiscoveredRecording>();
  for (const r of arr45<any>(recordings)) {
    if (!r || isRemovedFlag((r as any).removedFromLibrary)) continue;
    const id = trimId(r.id);
    if (!id || recById.has(id)) continue;
    recById.set(id, {
      ...r,
      id,
      startDatetime: normalizeRecordingStartDatetime(r.startDatetime),
      endDatetime: normalizeRecordingStartDatetime(r.endDatetime) || undefined,
      confirmedLessonId: trimId(r.confirmedLessonId) || undefined,
      suggestedLessonId: trimId(r.suggestedLessonId) || undefined,
      cancelledLessonId: trimId(r.cancelledLessonId) || undefined,
      pairedRecordingId: trimId(r.pairedRecordingId) || undefined,
      matchedGroupId: trimId(r.matchedGroupId) || undefined,
      matchedSessionId: trimId(r.matchedSessionId) || undefined,
      detectedPartSlot: normPartSlot(r.detectedPartSlot),
      matchStatus: (normStatusTok(r.matchStatus) || r.matchStatus) as typeof r.matchStatus
    });
  }

  // Group paired Part 1 & Part 2 segments belonging to the same logical lesson so the library
  // shows ONE logical entry with clear segment count instead of duplicating the lesson row.
  const consumedPart2Ids = new Set<string>();
  const pairedGroups: Array<{
    primary: GrainDiscoveredRecording;
    secondary?: GrainDiscoveredRecording;
    lesson?: Lesson;
  }> = [];

  // Sort deterministically chronologically (oldest first within pairs, then we sort entries newest first at end)
  const orderedRecordings = Array.from(recById.values()).sort(
    (a, b) => parseRecordingStartMs(a.startDatetime) - parseRecordingStartMs(b.startDatetime)
  );

  for (const rec of orderedRecordings) {
    if (consumedPart2Ids.has(rec.id)) continue;
    // P2-19: a recording tied to a cancelled lesson only through a stale
    // suggestion is re-evaluated (suggestion cleared) instead of dropped.
    // Cancelled-tied recordings are surfaced in the review queue (Prüfen)
    // as unmatched — never dropped, so a matcher over-flag can no longer
    // make a real recording vanish from the page.
    const entryRec = withCancelledTieSurfaced(withStaleSuggestionCleared(rec));

    const confirmedLesson = entryRec.confirmedLessonId ? lessonById.get(entryRec.confirmedLessonId) : undefined;

    // Look for a confirmed or confidently paired Part 2 partner.
    // Abdo 2026-12-12 hypothesis: cards merging whole LESSONS (same
    // group, different days) instead of just the two parts. Pairing
    // detection is gap-constrained, but a STALE pairedRecordingId in
    // the store was trusted here with no date check — a Dec 11
    // session could be consumed under a Dec 6 card and Alle would
    // never grow. A real Part 2 starts 15–120 min after Part 1 on
    // the same lesson; anything else is not a partner.
    const isPlausiblePart2Partner = (candidate: GrainDiscoveredRecording): boolean => {
      const gapMin =
        (parseRecordingStartMs(candidate.startDatetime) - parseRecordingStartMs(entryRec.startDatetime)) / 60000;
      return Number.isFinite(gapMin) && gapMin >= 15 && gapMin <= 120;
    };
    let partner: GrainDiscoveredRecording | undefined;
    if (mergeParts && entryRec.detectedPartSlot !== 'part2') {
      if (entryRec.pairedRecordingId && recById.has(entryRec.pairedRecordingId)) {
        const candidatePartner = withCancelledTieSurfaced(
          withStaleSuggestionCleared(recById.get(entryRec.pairedRecordingId)!)
        );
        if (
          candidatePartner.id !== entryRec.id &&
          !consumedPart2Ids.has(candidatePartner.id) &&
          isPlausiblePart2Partner(candidatePartner) &&
          // Round9: a stale pairedRecordingId pointing at a recording
          // confirmed to a DIFFERENT lesson consumed that lesson's
          // recording as this one's part 2 (it vanished as its own
          // entry). Same-lesson or unconfirmed partners only.
          !(candidatePartner.confirmedLessonId &&
            candidatePartner.confirmedLessonId !== entryRec.confirmedLessonId) &&
          normStatusTok(candidatePartner.matchStatus) !== 'needs_confirmation' &&
          normStatusTok(candidatePartner.matchStatus) !== 'multiple_possible_lessons'
        ) {
          partner = candidatePartner;
        }
      } else if (
        trimId(confirmedLesson?.grainMeta?.recordingId) === entryRec.id &&
        confirmedLesson.grainMeta?.recordingIdPart2 &&
        recById.has(trimId(confirmedLesson.grainMeta.recordingIdPart2))
      ) {
        const candidatePartner = withCancelledTieSurfaced(
          withStaleSuggestionCleared(recById.get(trimId(confirmedLesson.grainMeta.recordingIdPart2))!)
        );
        if (
          candidatePartner.id !== entryRec.id &&
          !consumedPart2Ids.has(candidatePartner.id) &&
          isPlausiblePart2Partner(candidatePartner)
        ) {
          partner = candidatePartner;
        }
      }
    }

    if (partner) {
      consumedPart2Ids.add(partner.id);
    }

    pairedGroups.push({
      primary: entryRec,
      secondary: partner,
      lesson: confirmedLesson
    });
  }

  const entries: GrainLibraryEntry[] = pairedGroups.map(({ primary, secondary, lesson: confirmedLesson }) => {
    // Determine if recording is automatically recognized / linked vs genuinely requiring review
    const isInaccessible = normStatusTok(primary.matchStatus) === 'inaccessible' || !primary.recordingUrl;
    const isRecognized =
      !isInaccessible &&
      (normStatusTok(primary.matchStatus) === 'already_linked' ||
        normStatusTok(primary.matchStatus) === 'automatically_matched' ||
        Boolean(confirmedLesson));

    const effectiveLesson =
      confirmedLesson ||
      (isRecognized && primary.suggestedLessonId ? lessonById.get(primary.suggestedLessonId) : undefined);

    const matchedSessionId =
      primary.matchedSessionId ||
      primary.evidence?.matchedSessionId ||
      secondary?.matchedSessionId ||
      secondary?.evidence?.matchedSessionId;
    let linkedSession = matchedSessionId ? sessionById.get(trimId(matchedSessionId)) : undefined;

    const canonicalZoomId = extractCanonicalZoomId(primary, linkedSession);

    // Fallback session resolution by active/historical Zoom meeting ID when recognized
    if (!linkedSession && canonicalZoomId) {
      linkedSession = activeSessions.find((s) => zoomId45(s.zoomMeetingId) === canonicalZoomId);
      if (!linkedSession) {
        const hist = arr45<any>(zoomHistory).find(
          (h) =>
            !isDeletedRecord(h) &&
            (zoomId45(h.previousZoomMeetingId) === canonicalZoomId || zoomId45(h.newZoomMeetingId) === canonicalZoomId)
        );
        if (hist?.sessionId) {
          linkedSession = sessionById.get(trimId(hist.sessionId));
        }
      }
    }

    const resolvedGroupId = isRecognized
      ? effectiveLesson?.groupId || primary.matchedGroupId || linkedSession?.groupId
      : undefined;
    const linkedGroup = resolvedGroupId ? groupById.get(trimId(resolvedGroupId)) : undefined;
    const resolvedGroupName = isRecognized
      ? linkedGroup?.name || effectiveLesson?.groupName || primary.matchedGroupName || linkedSession?.groupNameSnapshot
      : undefined;

    // Build segment list (1 or 2 segments)
    const share1 =
      shareAccess45(primary.shareAccessClassification) ||
      classifyGrainRecordingShareAccess({
        recordingUrl: primary.recordingUrl,
        share_state: primary.rawShareState
      }).classification;

    const segments: GrainRecordingSegmentItem[] = [
      {
        slot: primary.detectedPartSlot === 'part2' && !secondary ? 'part2' : 'part1',
        recordingId: primary.id,
        title: primary.title,
        startDatetime: primary.startDatetime,
        endDatetime: primary.endDatetime,
        durationMinutes: segmentDurationMinutes(primary.durationMinutes, primary.durationSeconds),
        recordingUrl: primary.recordingUrl,
        zoomMeetingId: extractCanonicalZoomId(primary, linkedSession),
        shareAccess: share1,
        hasAiNotes: boolish39(primary.hasAiSummary), // R39
        sourceRecording: primary
      }
    ];

    if (secondary) {
      const share2 =
        shareAccess45(secondary.shareAccessClassification) ||
        classifyGrainRecordingShareAccess({
          recordingUrl: secondary.recordingUrl,
          share_state: secondary.rawShareState
        }).classification;
      segments.push({
        slot: 'part2',
        recordingId: secondary.id,
        title: secondary.title,
        startDatetime: secondary.startDatetime,
        endDatetime: secondary.endDatetime,
        durationMinutes: segmentDurationMinutes(secondary.durationMinutes, secondary.durationSeconds),
        recordingUrl: secondary.recordingUrl,
        zoomMeetingId: extractCanonicalZoomId(secondary, linkedSession),
        shareAccess: share2,
        hasAiNotes: boolish39(secondary.hasAiSummary),
        sourceRecording: secondary
      });
    } else if (
      mergeParts &&
      effectiveLesson?.grainMeta?.recordingIdPart2 &&
      trimId(effectiveLesson.grainMeta.recordingIdPart2) !== primary.id &&
      effectiveLesson.grainMeta.recordingUrlPart2
    ) {
      // Lesson already carries Part 2 metadata even if Part 2 wasn't in the active page
      segments.push({
        slot: 'part2',
        recordingId: trimId(effectiveLesson.grainMeta.recordingIdPart2),
        // army20 #3: never synthesise a "(Part 2)" title — it is
        // nonstandard, so an upload request carrying it is guaranteed
        // to expire. Both parts share the real standardized title.
        title: effectiveLesson.grainMeta.recordingTitlePart2 || primary.title,
        startDatetime: normalizeRecordingStartDatetime(effectiveLesson.grainMeta.startTimestampPart2) || primary.startDatetime,
        endDatetime: normalizeRecordingStartDatetime(effectiveLesson.grainMeta.endTimestampPart2) || undefined,
        durationMinutes: segmentDurationMinutes(effectiveLesson.grainMeta.durationMinutesPart2),
        recordingUrl: effectiveLesson.grainMeta.recordingUrlPart2,
        zoomMeetingId: canonicalZoomId,
        shareAccess: shareAccess45(effectiveLesson.grainMeta.shareAccessClassificationPart2) || 'unknown',
        hasAiNotes: false
      });
    }

    const segmentCount: 1 | 2 = segments.length >= 2 ? 2 : 1;
    const totalDurationMinutes = segments.reduce((sum, seg) => sum + (seg.durationMinutes || 0), 0);
    const gap43 = numShape(primary.part2StartGapMinutes)
      ?? numShape(secondary?.part2StartGapMinutes)
      ?? numShape(effectiveLesson?.grainMeta?.part2StartGapMinutes); // R43
    const part2StartGapMinutes = gap43 !== undefined && gap43 > 0
      ? Math.round(gap43) : undefined;

    // B. Grain Processing state
    const extracted = effectiveLesson?.grainMeta?.extractedLessonContent;
    // R45: sourceKinds string substring-matched; processing ids padded.
    const sourceKinds = new Set((Array.isArray(extracted?.sourceKinds)
      ? extracted.sourceKinds : String(extracted?.sourceKinds || '').split(','))
      .map(normStatusTok).filter(Boolean));
    const processingError = scalarText45(failedRecordingErrors?.[primary.id])
      || (secondary ? scalarText45(failedRecordingErrors?.[secondary.id]) : '')
      || scalarText45(primary.processingError) || scalarText45(secondary?.processingError)
      || undefined;
    const processingIds45 = new Set([...(processingRecordingIds || [])].map(trimId).filter(Boolean));
    const isActivelyProcessing = Boolean(
      processingIds45.has(primary.id) || (secondary && processingIds45.has(secondary.id))
    );

    const hasAiNotes = Boolean(
      boolish39(primary.hasAiSummary) ||
        boolish39(secondary?.hasAiSummary) ||
        sourceKinds.has('ai_notes')
    );

    let transcriptStatus: GrainTranscriptAvailability = 'pending';
    if (normStatusTok(extracted?.transcriptStatus) === 'transcript_unavailable') {
      transcriptStatus = 'unavailable';
    } else if (
      normStatusTok(extracted?.transcriptStatus) === 'partial_transcript' ||
      normStatusTok(extracted?.transcriptStatus) === 'partial_part1_only' ||
      normStatusTok(extracted?.transcriptStatus) === 'partial_part2_only'
    ) {
      transcriptStatus = 'partial';
    } else if (
      sourceKinds.has('transcript') ||
      normStatusTok(extracted?.transcriptStatus) === 'complete' ||
      normStatusTok(extracted?.transcriptStatus) === 'extracted'
    ) {
      transcriptStatus = 'available';
    }

    // C. Glück Lesson Extraction state
    let extractionStatus: GrainExtractionState = 'pending';
    if (processingError) {
      extractionStatus = 'failed';
    } else if (isExtractedContentPopulated(extracted)) {
      extractionStatus =
        normStatusTok(extracted?.transcriptStatus) === 'partial_transcript' ||
        normStatusTok(extracted?.transcriptStatus) === 'partial_part1_only' ||
        normStatusTok(extracted?.transcriptStatus) === 'partial_part2_only'
          ? 'partial'
          : 'completed';
    } else if (normStatusTok(extracted?.transcriptStatus) === 'transcript_unavailable') {
      extractionStatus = 'unavailable';
    }

    // Detect "Pending Part 2" strictly when backed by actual recording + lesson/session duration data:
    // Part 1 is recognized (~33-45m Zoom Basic cutoff), no Part 2 yet, and scheduled lesson/session is > 45 min (or planWarning40Min)
    const scheduledDuration = [effectiveLesson?.durationMinutes, effectiveLesson?.duration,
      linkedSession?.durationMinutes, linkedGroup?.lessonDurationMinutes]
      .map(numShape).find((v) => v !== undefined && v > 0) || 0; // R45 Arabic/string
    const part1Duration = segments[0]?.durationMinutes || 0;
    // R15-15: the library now lists Teil 1 / Teil 2 as separate rows
    // (mergeParts: false), so gating pending-part2 on mergeParts made the
    // tab permanently zero. Pending means: no Part 2 is known anywhere —
    // not merged as a segment, not in the lesson's grainMeta, and no
    // Part-2 recording for this lesson / paired to this Part 1 exists in
    // the store (it would be its own row when mergeParts is off).
    const hasKnownPart2 = Boolean(
      secondary ||
        (effectiveLesson?.grainMeta?.recordingIdPart2 &&
          trimId(effectiveLesson.grainMeta.recordingIdPart2) !== primary.id) ||
        (primary.pairedRecordingId &&
          recById.has(primary.pairedRecordingId) &&
          recById.get(primary.pairedRecordingId)!.detectedPartSlot !== 'part1') ||
        Array.from(recById.values()).some((candidate) => {
          if (candidate.id === primary.id || candidate.detectedPartSlot !== 'part2') return false;
          if (candidate.pairedRecordingId === primary.id) return true;
          const candidateLessonId = candidate.confirmedLessonId || candidate.suggestedLessonId;
          if (!effectiveLesson || candidateLessonId !== effectiveLesson.id) return false;
          const gapMin =
            (parseRecordingStartMs(candidate.startDatetime) - parseRecordingStartMs(primary.startDatetime)) /
            60000;
          return Number.isFinite(gapMin) && gapMin >= 15 && gapMin <= 120;
        })
    );
    const isPendingPart2 = Boolean(
      !hasKnownPart2 &&
      isRecognized &&
        segmentCount === 1 &&
        segments[0]?.slot === 'part1' &&
        (scheduledDuration > 45 || boolish39(linkedSession?.planWarning40Min)) &&
        part1Duration >= 33 &&
        part1Duration <= 45 &&
        !processingError
    );

    // Derive primary lifecycle status accurately from actual state
    let lifecycleStatus: GrainLifecycleStatus;
    if (isInaccessible || Boolean(processingError)) {
      lifecycleStatus = 'processing_failed';
    } else if (!isRecognized) {
      lifecycleStatus = 'review_required';
    } else if (isActivelyProcessing) {
      lifecycleStatus = 'processing';
    } else if (isPendingPart2 && extractionStatus !== 'completed') {
      lifecycleStatus = 'pending_part2';
    } else if (extractionStatus === 'completed') {
      lifecycleStatus = isPendingPart2 ? 'pending_part2' : 'lesson_extraction_completed';
    } else if (hasAiNotes) {
      lifecycleStatus = 'ai_notes_available';
    } else if (transcriptStatus === 'available' || transcriptStatus === 'partial') {
      lifecycleStatus = 'transcript_available';
    } else if (effectiveLesson && extractionStatus === 'pending') {
      lifecycleStatus = 'processing';
    } else {
      lifecycleStatus = 'received';
    }

    // Recognition object
    const recognitionStatus: GrainRecognitionState = isInaccessible
      ? 'inaccessible'
      : isRecognized
      ? 'recognized'
      : 'review_required';
    const reviewInfo = recognitionStatus !== 'recognized' ? deriveReviewReason(primary) : undefined;

    // Contextual Primary Action (NEVER Match or Confirm)
    let primaryAction: GrainPrimaryActionKind = 'view_details';
    if (lifecycleStatus === 'processing_failed') {
      primaryAction = 'retry';
    } else if (lifecycleStatus === 'review_required') {
      primaryAction = 'resolve_issue';
    } else if (lifecycleStatus === 'processing' || lifecycleStatus === 'pending_part2') {
      primaryAction = 'view_progress';
    } else {
      primaryAction = 'view_details';
    }

    // Applicable Secondary Actions only
    const secondaryActions: GrainSecondaryActionKind[] = ['view_details'];
    if (primary.recordingUrl) {
      secondaryActions.push('open_in_grain');
    }
    if (linkedGroup) {
      secondaryActions.push('open_linked_group');
    }
    if (
      effectiveLesson &&
      !isInaccessible &&
      (lifecycleStatus === 'processing_failed' ||
        extractionStatus === 'unavailable' ||
        extractionStatus === 'pending' ||
        extractionStatus === 'partial' ||
        lifecycleStatus === 'pending_part2')
    ) {
      secondaryActions.push('retry_processing');
    }
    secondaryActions.push('delete_recording');

    const participantsSet = new Set<string>([primary.participantNames, secondary?.participantNames]
      .flatMap((v: any) => (Array.isArray(v) ? v : [v])).map(scalarText45).filter(Boolean)); // R45

    return {
      id: primary.id,
      primaryRecording: primary,
      segments,
      segmentCount,
      part2StartGapMinutes,
      title: primary.title || 'Grain Recording',
      startDatetime: primary.startDatetime,
      dateYmd: formatDateYmdFromIso(primary.startDatetime),
      startTimeHm: formatHmFromIso(primary.startDatetime),
      totalDurationMinutes,
      zoomMeetingId: canonicalZoomId,
      zoomSourceLabel:
        boolish39(primary.evidence?.matchedFromHistory)
          ? 'historical_zoom_id'
          : canonicalZoomId
          ? 'active_zoom_id'
          : undefined,
      recognition: {
        status: recognitionStatus,
        source: deriveRecognitionSource(primary, isRecognized),
        group: linkedGroup,
        groupName: resolvedGroupName,
        session: linkedSession,
        lesson: effectiveLesson,
        reviewReasonCode: reviewInfo?.code,
        reviewReasonDetail: reviewInfo?.detail
      },
      grain: {
        recordingAvailable: !isInaccessible,
        transcriptStatus,
        aiNotesAvailable: hasAiNotes,
        shareAccess: share1,
        processingError
      },
      extraction: {
        status: extractionStatus,
        content: extracted,
        // TEST-FIX2: pendingUpdatedExtraction is an OBJECT (the queued
        // extraction), not a flag — boolish39(object) was always false,
        // so the library never showed the pending-update state. A
        // non-empty object counts; variant flag spellings still count.
        // teacherEdited also honours origin (grainService parity).
        teacherEdited: boolish39(extracted?.teacherEdited)
          || normStatusTok(extracted?.origin) === 'teacher_edited'
          || normStatusTok(extracted?.origin) === 'teacher_written',
        hasPendingUpdatedExtraction: boolish39(extracted?.pendingUpdatedExtraction)
          || (!!extracted?.pendingUpdatedExtraction
            && typeof extracted.pendingUpdatedExtraction === 'object'
            && Object.keys(extracted.pendingUpdatedExtraction).length > 0)
      },
      lifecycleStatus,
      primaryAction,
      secondaryActions,
      participantNames: Array.from(participantsSet)
    };
  });

  // Sort newest first by instant (string sort breaks across timezone
  // offsets — a Dec 9 lesson could sort below Dec 6).
  return entries.sort(
    (a, b) => parseRecordingStartMs(b.startDatetime) - parseRecordingStartMs(a.startDatetime)
  );
}

export function computeGrainLibraryStats(entries: GrainLibraryEntry[]): GrainLibraryStats {
  // Round8: a corrupt cached entry (null / missing fields) crashed
  // the whole library stats; count only real entry objects.
  entries = (Array.isArray(entries) ? entries : []).filter(
    (e) => e && typeof e === 'object'
  );
  let processing = 0;
  let completed = 0;
  let reviewRequired = 0;
  let pendingPart2 = 0;
  let failed = 0;
  let twoSegment = 0;

  for (const e of entries) {
    if (numShape(e.segmentCount) === 2) twoSegment++; // R45
    switch (normStatusTok(e.lifecycleStatus)) {
      case 'lesson_extraction_completed':
        completed++;
        break;
      case 'review_required':
        reviewRequired++;
        break;
      case 'pending_part2':
        // 2026-12-11 filter fix (Abdo: "أنا عايز الفلترة دي تتظبط"): the
        // tabs must partition Alle — a pending-Part-2 entry counts ONLY
        // under Teil 2, never also under Aktiv. The old code counted it
        // in processing too, so Aktiv + Fertig + Teil 2 + Prüfen summed
        // to MORE than Alle, and the Aktiv tab count (48) never matched
        // the entries its filter actually showed (48 − 14).
        pendingPart2++;
        break;
      case 'processing_failed':
        failed++;
        break;
      case 'received':
      case 'processing':
      case 'transcript_available':
      case 'ai_notes_available':
        processing++;
        break;
    }
  }

  return {
    total: entries.length,
    processing,
    completed,
    reviewRequired,
    pendingPart2,
    failed,
    twoSegment
  };
}

/**
 * Reconciles a sync's Grain session count with the library's entry
 * (card) count. Every non-removed session becomes exactly one entry
 * unless it was consumed as the Part-2 partner of another entry's card,
 * so sessions − entries is exactly the number of Part-2 sessions merged
 * under Part-1 cards. The sync toast used to report the session count
 * as if it were the library size ("149 synchronisiert" while Alle showed
 * 96) — this helper is what the honest toast is built from.
 */
export function reconcileGrainSyncCounts(
  sessionCount: number,
  entryCount: number
): { sessions: number; entries: number; mergedPart2Sessions: number } {
  // Round8: Infinity survived floor/max — the toast announced
  // "Infinity synchronisiert". Counts are safe integers or 0.
  const saneCount = (n: unknown) => { const v = numShape(n); // R45 Arabic/string
    return v !== undefined && v > 0 && Number.isSafeInteger(Math.floor(v)) ? Math.floor(v) : 0; };
  const sessions = saneCount(sessionCount);
  const entries = saneCount(entryCount);
  return { sessions, entries, mergedPart2Sessions: Math.max(0, sessions - entries) };
}

export function filterGrainLibraryEntries(
  entries: GrainLibraryEntry[],
  filters: {
    searchQuery?: string;
    statusFilter?: GrainLibraryFilterKey;
    groupFilter?: string;
    studentFilter?: string;
    dateFilter?: string;
    students?: Student[];
  }
): GrainLibraryEntry[] {
  filters = filters && typeof filters === 'object' ? filters : {};
  const q = normalizeSearchText(filters.searchQuery);
  const statusFilter = normStatusTok(filters.statusFilter) || 'all'; // R45 variants
  const groupFilter = trimId(filters.groupFilter) || 'all';
  const studentFilter = trimId(filters.studentFilter) || 'all';
  const dateFilter = foldDigits45(scalarText45(filters.dateFilter)).slice(0, 10);
  const targetStudent =
    studentFilter !== 'all' && Array.isArray(filters.students)
      ? filters.students.find((s) => s && trimId(s.id) === studentFilter) : undefined;

  return (Array.isArray(entries) ? entries : [])
    .filter((entry) => entry && typeof entry === 'object')
    // Round9: normalize corrupt fields on a COPY — round8 mutated the
    // caller's entries in place, permanently rewriting cached state
    // (segments/recognition) as a side effect of filtering.
    .map((entry) => ({
      ...entry,
      recognition: entry.recognition && typeof entry.recognition === 'object' ? entry.recognition : {} as any,
      segments: Array.isArray(entry.segments)
        ? entry.segments.filter((seg) => seg && typeof seg === 'object') : [],
      participantNames: (Array.isArray(entry.participantNames) ? entry.participantNames
        : [entry.participantNames]).map(scalarText45).filter(Boolean),
      lifecycleStatus: normStatusTok(entry.lifecycleStatus) as any,
      dateYmd: foldDigits45(scalarText45(entry.dateYmd)).slice(0, 10),
    }))
    .sort((a, b) => parseRecordingStartMs(b.startDatetime) - parseRecordingStartMs(a.startDatetime))
    .filter((entry) => {
    if (statusFilter !== 'all') {
      if (
        statusFilter === 'processing' &&
        entry.lifecycleStatus !== 'processing' &&
        entry.lifecycleStatus !== 'received' &&
        entry.lifecycleStatus !== 'transcript_available' &&
        entry.lifecycleStatus !== 'ai_notes_available'
      ) {
        return false;
      }
      if (statusFilter === 'completed' && entry.lifecycleStatus !== 'lesson_extraction_completed') {
        return false;
      }
      if (statusFilter === 'pending_part2' && entry.lifecycleStatus !== 'pending_part2') {
        return false;
      }
      if (statusFilter === 'review_required' && entry.lifecycleStatus !== 'review_required') {
        return false;
      }
      if (statusFilter === 'processing_failed' && entry.lifecycleStatus !== 'processing_failed') {
        return false;
      }
    }

    // 2026-12-11 filter fix: match the LOCAL calendar date only
    // (entry.dateYmd). The old `startDatetime.startsWith(dateFilter)`
    // fallback matched the UTC date inside the ISO string, so a 00:30
    // Cairo recording (22:30 UTC the day before) wrongly appeared under
    // the previous day's filter.
    if (dateFilter && entry.dateYmd !== dateFilter) {
      return false;
    }

    const entryGroupId = trimId(entry.recognition.group?.id) || trimId(entry.recognition.lesson?.groupId);
    if (groupFilter !== 'all' && entryGroupId !== groupFilter) {
      return false;
    }

    if (studentFilter !== 'all') {
      const lesson = entry.recognition.lesson;
      // Review 14 #64: membership at recording time, not only the
      // student's CURRENT group — a student who moved groups (or was
      // archived from it) vanished from their old recordings. Evidence:
      // the lesson's own student/attendance/payment records, then
      // current + previous + history + archived group ids.
      const inLessonRecords =
        trimId(lesson?.studentId) === studentFilter ||
        // R39: 'false'/'لا' map values claimed membership evidence.
        [lesson?.report?.studentAttendance?.[studentFilter],
         lesson?.studentPayments?.[studentFilter],
         lesson?.whatsAppDispatchedStudents?.[studentFilter]]
          .some((v) => v !== undefined && v !== null && v !== false && v !== 0
            && !(typeof v === 'string' && ['false','no','off','0','٠','لا']
              .includes(v.normalize('NFKC').trim().toLowerCase())));
      // Review 17 #38: group membership is date-bounded. A recording from
      // before the student joined that group (or after they left it) is
      // not theirs, even though the group id matches. Lesson records
      // above remain direct evidence and override the dates.
      const entryYmd = entry.dateYmd || formatDateYmdFromIso(entry.startDatetime);
      const historyForGroup = (targetStudent?.groupHistory || []).filter(
        (h) => h && trimId(h.groupId) === entryGroupId
      );
      let matchesStudentGroup = false;
      if (entryGroupId && targetStudent) {
        if (historyForGroup.length > 0) {
          matchesStudentGroup = historyForGroup.some((h) => {
            const joinedYmd = foldDigits45(scalarText45(h.joinedDate)).slice(0, 10);
            const leftYmd = foldDigits45(scalarText45(h.leftDate)).slice(0, 10);
            if (joinedYmd && entryYmd && entryYmd < joinedYmd) return false;
            if (leftYmd && entryYmd && entryYmd > leftYmd) return false;
            return true;
          });
        }
        if (!matchesStudentGroup && entryGroupId === trimId(targetStudent.groupId)) {
          const joinedYmd = foldDigits45(scalarText45(targetStudent.joinedDate)).slice(0, 10);
          matchesStudentGroup = !joinedYmd || !entryYmd || entryYmd >= joinedYmd;
        } else if (
          historyForGroup.length === 0 &&
          (entryGroupId === trimId(targetStudent.archivedGroupId) ||
          (Array.isArray(targetStudent.previousGroupIds) ? targetStudent.previousGroupIds
            : [targetStudent.previousGroupIds]).map(trimId).includes(entryGroupId))
        ) {
          // No dated history for this old group: the join/leave dates are
          // unknown, so keep the legacy match rather than hiding the
          // student's old recordings entirely.
          matchesStudentGroup = true;
        }
      }
      if (!inLessonRecords && !matchesStudentGroup) {
        return false;
      }
    }

    if (q) {
      // Review 14 #64: search every segment title/Zoom id (Part 2 often
      // carries a different title), the linked lesson/group names, with
      // the shared Arabic/German-folding normalizer (#63).
      const lesson = entry.recognition.lesson;
      const haystacks = [
        entry.title,
        ...entry.segments.flatMap((seg) => [seg.title, seg.zoomMeetingId || '']),
        entry.recognition.groupName || '',
        entry.recognition.group?.name || '',
        entry.recognition.session?.sessionCode || '',
        lesson?.title || '',
        lesson?.groupName || '',
        lesson?.studentName || '',
        entry.dateYmd,
        entry.zoomMeetingId || '',
        ...entry.participantNames
      ];
      if (!haystacks.some((h) => normalizeSearchText(h).includes(q))) {
        return false;
      }
    }

    return true;
  });
}
