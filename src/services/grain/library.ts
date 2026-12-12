// Grain library: discovered recordings, removed ids, URL/share classification.

import { GrainDiscoveredRecording, GrainExtractedLessonContent, GrainGroupLearningRecord, GrainLessonMetadata, GrainShareAccessClassification, GrainWorkflowStatusBadge, Lesson } from '../../types';
import { redactZoomSecrets } from '../zoomService';
import { GRAIN_LOCAL_DISCOVERED_KEY, GRAIN_REMOVED_LIBRARY_IDS_KEY, dispatchGrainLibraryChanged, grainMemoryFallbacks } from './storage';
import { redactGrainSecrets } from './api';
import { sanitizeGrainGroupLearningRecord, normalizeZoomMeetingUrl } from './matching';
import { deduplicateGermanExtractedContent } from './aiNotes';

export function loadRemovedGrainLibraryIds(): string[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return Array.from(grainMemoryFallbacks.removed);
  }
  try {
    const raw = localStorage.getItem(GRAIN_REMOVED_LIBRARY_IDS_KEY);
    if (!raw) return Array.from(grainMemoryFallbacks.removed);
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return Array.from(grainMemoryFallbacks.removed);
  }
}

/**
 * Union-merge ids into the removed-from-library set. Returns true when
 * the set actually grew (i.e. the caller should treat this as a change
 * worth syncing). Used by the P2P receive path to apply the peer's
 * removal flags without touching the discovered-recordings cache —
 * loadDiscoveredGrainRecordings() already filters by this set at read
 * time, so the library view hides them on the peer as well.
 */
export function addRemovedGrainLibraryIds(ids: Iterable<string>): boolean {
  const clean = Array.from(ids || [])
    .map((id) => String(id || '').trim())
    .filter(Boolean);
  if (clean.length === 0) return false;
  const current = new Set(loadRemovedGrainLibraryIds());
  const beforeSize = current.size;
  for (const id of clean) current.add(id);
  if (current.size === beforeSize) return false;
  grainMemoryFallbacks.removed = current;
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(GRAIN_REMOVED_LIBRARY_IDS_KEY, JSON.stringify(Array.from(current)));
    } catch {
      // Ignore storage errors — the in-memory set already holds them.
    }
  }
  dispatchGrainLibraryChanged();
  return true;
}

export function removeGrainRecordingFromLocalLibrary(recordingId: string): GrainDiscoveredRecording[] {
  const cleanId = String(recordingId || '').trim();
  if (!cleanId) return loadDiscoveredGrainRecordings();
  const alreadyRemoved = loadRemovedGrainLibraryIds().includes(cleanId);
  grainMemoryFallbacks.removed.add(cleanId);
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      const currentRemoved = new Set(loadRemovedGrainLibraryIds());
      currentRemoved.add(cleanId);
      localStorage.setItem(GRAIN_REMOVED_LIBRARY_IDS_KEY, JSON.stringify(Array.from(currentRemoved)));
    } catch {
      // Ignore storage errors
    }
  }
  const existing = loadDiscoveredGrainRecordings({ includeRemoved: true });
  const updated = existing.map((r) => (r.id === cleanId ? { ...r, removedFromLibrary: true } : r));
  saveDiscoveredGrainRecordings(updated);
  // S6: only a genuinely new removal is a sync event — re-removing an
  // already-removed recording (e.g. applying the peer's own flags back)
  // must not re-bump the settings revision.
  if (!alreadyRemoved) dispatchGrainLibraryChanged();
  return updated.filter((r) => !r.removedFromLibrary);
}

/**
 * Unlink patch for one Grain recording (M7, 2026-12-06): deleting a
 * recording from the Grain library used to leave the lesson's
 * recordingLink / grainMeta in place, so the portal kept showing a
 * recording the teacher thought he removed. Returns a Partial<Lesson>
 * clearing ONLY the slot (part 1 or part 2) whose Grain id — or, when
 * the lesson carries no id, whose URL — matches; the other slot is
 * untouched. Returns null when the lesson does not reference the
 * recording. Same patch shape the auto-matcher uses (lesson-level AND
 * report-level links + grainMeta, one object for both).
 */
export function buildGrainRecordingUnlinkPatch(
  lesson: Lesson,
  recordingId: string,
  recordingUrl?: string | null
): Partial<Lesson> | null {
  const cleanId = String(recordingId || '').trim();
  const cleanUrl = String(recordingUrl || '').trim();
  if (!cleanId && !cleanUrl) return null;
  const meta = lesson.grainMeta;
  const url1 = (lesson.recordingLink || lesson.report?.recordingLink || '').trim();
  const url2 = (lesson.recordingLink2 || lesson.report?.recordingLink2 || '').trim();
  const isPart1 =
    (cleanId !== '' && meta?.recordingId === cleanId) ||
    (cleanUrl !== '' && (meta?.recordingUrl === cleanUrl || (url1 !== '' && url1 === cleanUrl)));
  const isPart2 =
    (cleanId !== '' && meta?.recordingIdPart2 === cleanId) ||
    (cleanUrl !== '' && (meta?.recordingUrlPart2 === cleanUrl || (url2 !== '' && url2 === cleanUrl)));
  if (!isPart1 && !isPart2) return null;
  const slot: 'recordingLink' | 'recordingLink2' = isPart1 ? 'recordingLink' : 'recordingLink2';
  const clearedMeta: GrainLessonMetadata = {
    ...(meta || {
      source: 'grain',
      matchingStatus: 'confirmed' as const,
      confirmedLessonId: lesson.id,
      lastSyncedAt: new Date().toISOString(),
      recordingId: '',
      recordingTitle: '',
      startTimestamp: '',
      durationMinutes: 0,
      recordingUrl: ''
    }),
    ...(slot === 'recordingLink'
      ? {
          recordingId: '',
          recordingTitle: '',
          startTimestamp: '',
          endTimestamp: '',
          durationMinutes: 0,
          recordingUrl: '',
          workflowStatuses: (meta?.workflowStatuses || []).filter((s) => s !== 'part1_detected')
        }
      : {
          recordingIdPart2: '',
          recordingTitlePart2: '',
          startTimestampPart2: '',
          endTimestampPart2: '',
          durationMinutesPart2: 0,
          recordingUrlPart2: '',
          workflowStatuses: (meta?.workflowStatuses || []).filter((s) => s !== 'part2_detected')
        }),
    lastSyncedAt: new Date().toISOString()
  };
  // Never write `undefined` into a patch (Firestore rejects undefined
  // values): drop the slot's classification key instead of nulling it.
  if (slot === 'recordingLink') delete clearedMeta.shareAccessClassification;
  else delete clearedMeta.shareAccessClassificationPart2;
  const patch: Partial<Lesson> = {
    ...(slot === 'recordingLink' ? { recordingLink: '' } : { recordingLink2: '' }),
    grainMeta: clearedMeta,
    ...(lesson.report
      ? {
          report: {
            ...lesson.report,
            ...(slot === 'recordingLink' ? { recordingLink: '' } : { recordingLink2: '' }),
            grainMeta: clearedMeta
          }
        }
      : {})
  };
  return patch;
}

export function restoreRemovedGrainLibraryEntries(): GrainDiscoveredRecording[] {
  // 2026-12-11 filter fix: this used to return the WHOLE store, so the
  // "restored" banner claimed e.g. 133 restored recordings when only a
  // couple had ever been hidden. It now returns ONLY the recordings that
  // were actually hidden (in the removed set) — the caller reports that
  // count.
  const removedSet = new Set(loadRemovedGrainLibraryIds());
  grainMemoryFallbacks.removed.clear();
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(GRAIN_REMOVED_LIBRARY_IDS_KEY);
    } catch {
      // Ignore
    }
  }
  const existing = loadDiscoveredGrainRecordings({ includeRemoved: true }).map((r) => ({
    ...r,
    removedFromLibrary: false
  }));
  saveDiscoveredGrainRecordings(existing);
  return existing.filter((r) => removedSet.has(r.id));
}

export function loadDiscoveredGrainRecordings(options?: { includeRemoved?: boolean }): GrainDiscoveredRecording[] {
  const removedSet = new Set(loadRemovedGrainLibraryIds());
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    const validMem = grainMemoryFallbacks.discovered
      .filter((r) => r && typeof r.id === 'string' && typeof r.recordingUrl === 'string')
      .map((r) => ({
        ...r,
        removedFromLibrary: Boolean(r.removedFromLibrary || removedSet.has(r.id))
      }));
    return options?.includeRemoved ? validMem : validMem.filter((r) => !r.removedFromLibrary);
  }
  try {
    const raw = localStorage.getItem(GRAIN_LOCAL_DISCOVERED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed
      .filter((r) => r && typeof r.id === 'string' && typeof r.recordingUrl === 'string')
      .map((r) => ({
        ...r,
        removedFromLibrary: Boolean(r.removedFromLibrary || removedSet.has(r.id))
      }));
    return options?.includeRemoved ? valid : valid.filter((r) => !r.removedFromLibrary);
  } catch {
    return [];
  }
}

export function saveDiscoveredGrainRecordings(recordings: GrainDiscoveredRecording[]): void {
  // L4 (2026-12-06): the 200 cap used to drop the OLDEST entries — which
  // included recordings never linked to a lesson. The 12h-overlap
  // incremental sync never re-fetches anything older than its cutoff, so
  // a dropped unlinked recording vanished from the library for good.
  // Unlinked recordings are the review queue: they always survive the
  // trim (appended after the newest 200, input order preserved); the cap
  // applies to linked ones only.
  const isUnlinked = (r: GrainDiscoveredRecording): boolean =>
    !r.confirmedLessonId &&
    r.matchStatus !== 'automatically_matched' &&
    r.matchStatus !== 'already_linked';
  // Newest first BEFORE the cap: callers do not all pass sorted input, and
  // slicing unsorted input could drop today's recording while keeping old
  // ones (library top stuck on an old date, Abdo 2026-12-10).
  const sortedNewestFirst = [...recordings].sort(
    (a, b) => (Date.parse(b.startDatetime || '') || 0) - (Date.parse(a.startDatetime || '') || 0)
  );
  const first200 = sortedNewestFirst.slice(0, 200);
  const keptIds = new Set(first200.map((r) => r.id));
  const extraUnlinked = sortedNewestFirst
    .slice(200)
    .filter((r) => isUnlinked(r) && !keptIds.has(r.id));
  const trimmed = [...first200, ...extraUnlinked].map((r) => ({
    ...r,
    aiSummaryExcerpt: r.aiSummaryExcerpt ? r.aiSummaryExcerpt.slice(0, 450) : undefined
  }));
  grainMemoryFallbacks.discovered = trimmed;
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return;
  }
  try {
    localStorage.setItem(GRAIN_LOCAL_DISCOVERED_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

// ==========================================
// PART 2 (FIX-1): PUBLIC GRAIN RECORDING LINK VERIFICATION FOR PARENTS
// ==========================================

/**
 * Checks whether a URL is a valid Grain web recording/share page URL rather than:
 * - A Zoom meeting URL
 * - A Grain API endpoint (`/_/public-api/`)
 * - A transcript download endpoint (`/transcript`)
 * - A raw video download URL (`.mp4`, `.webm`, `/download`)
 * - An internal Glück route
 */
export function isGrainRecordingUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    const isGrainHost =
      host === 'grain.com' ||
      host.endsWith('.grain.com') ||
      host === 'grain.co' ||
      host.endsWith('.grain.co');
    if (!isGrainHost) return false;
    if (host === 'api.grain.com' || host === 'api.grain.co') return false;

    const pathname = u.pathname.toLowerCase();
    // Reject API endpoints, transcript downloads, or raw video file downloads
    if (
      pathname.includes('/_/public-api') ||
      pathname.includes('/public-api/') ||
      pathname.endsWith('/transcript') ||
      pathname.includes('/transcript/') ||
      pathname.endsWith('/download') ||
      /\.(mp4|webm|m4a|mp3|vtt|srt|json)$/i.test(pathname)
    ) {
      return false;
    }
    return pathname.length > 1;
  } catch {
    return false;
  }
}

/**
 * P2-15: detects the dead placeholder URLs the extraction paths used to
 * stamp when a lesson had no real recording (`/app/recordings/unlinked`,
 * `/app/recordings/manual`, and the bare homepage). They are Grain URLs but
 * never a recording — a placeholder must never count as a confirmed match
 * and must never be stored (or re-stored) as a recording URL.
 * P2-4 (review round 3): the bare recordings listing page
 * (`/app/recordings`, last segment `recordings`) is a placeholder too —
 * it is an empty list page, not a recording, so it must never be stamped
 * `confirmed` either. A real recording URL always ends in an ID/slug,
 * never in the bare `recordings` segment.
 */
export function isPlaceholderGrainRecordingUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    const isGrainHost =
      host === 'grain.com' ||
      host.endsWith('.grain.com') ||
      host === 'grain.co' ||
      host.endsWith('.grain.co');
    if (!isGrainHost) return false;
    const path = u.pathname.toLowerCase();
    if (path.length <= 1) return true;
    const segments = path.split('/').filter(Boolean);
    const last = segments[segments.length - 1] || '';
    return last === 'unlinked' || last === 'manual' || last === 'recordings';
  } catch {
    return false;
  }
}

/**
 * Part 2 (FIX-1): Classifies a Grain recording's sharing/access permissions into:
 * 1. "public_access_verified" — Confirmed public/external link accessible without a Grain account or workspace login.
 * 2. "workspace_only" — Restricted to members of the teacher's Grain workspace.
 * 3. "restricted" — Private / restricted to owners or invited participants only.
 * 4. "unknown" — Grain returned a valid recording URL, but did not confirm public sharing state.
 * 5. "link_unavailable" — URL is missing, invalid, a Zoom link, an API endpoint, a transcript download, or raw video.
 *
 * Rules:
 * - Never assume a URL is publicly accessible merely because Grain returns `url` or `public_url`.
 * - Never treat `"workspace"` as public.
 * - Never automatically change sharing permissions.
 */
export function classifyGrainRecordingShareAccess(rawInput: {
  url?: string | null;
  public_url?: string | null;
  share_url?: string | null;
  recordingUrl?: string | null;
  share_state?: string | null;
  rawShareState?: string | null;
  sharing?: any;
  access_level?: string | null;
  visibility?: string | null;
  is_public?: boolean | null;
  public_access?: boolean | null;
  teacherVerifiedPublic?: boolean | null;
} | null | undefined): {
  classification: GrainShareAccessClassification;
  rawShareState?: string;
  validGrainPageUrl: string | null;
} {
  if (!rawInput || typeof rawInput !== 'object') {
    return { classification: 'link_unavailable', validGrainPageUrl: null };
  }

  const candidateUrl = String(
    rawInput.recordingUrl ||
      rawInput.share_url ||
      rawInput.public_url ||
      rawInput.url ||
      ''
  ).trim();

  if (!candidateUrl || !isGrainRecordingUrl(candidateUrl)) {
    return { classification: 'link_unavailable', validGrainPageUrl: null };
  }

  const rawStateCandidate =
    rawInput.share_state ??
    rawInput.rawShareState ??
    (typeof rawInput.sharing === 'string'
      ? rawInput.sharing
      : rawInput.sharing?.state || rawInput.sharing?.share_state || rawInput.sharing?.access_level || rawInput.sharing?.visibility) ??
    rawInput.access_level ??
    rawInput.visibility ??
    '';

  const normState = String(rawStateCandidate || '').trim().toLowerCase();

  // Explicit boolean flags if provided by Grain or verified by teacher
  if (rawInput.is_public === false || rawInput.public_access === false) {
    if (normState.includes('workspace') || normState.includes('team') || normState.includes('org') || normState === 'internal') {
      return { classification: 'workspace_only', rawShareState: normState || 'workspace', validGrainPageUrl: candidateUrl };
    }
    return { classification: 'restricted', rawShareState: normState || 'restricted', validGrainPageUrl: candidateUrl };
  }

  if (
    normState === 'public' ||
    normState === 'anyone_with_link' ||
    normState === 'anyone' ||
    normState === 'public_link' ||
    normState === 'external' ||
    normState === 'unlisted_public' ||
    rawInput.is_public === true ||
    rawInput.public_access === true ||
    rawInput.teacherVerifiedPublic === true
  ) {
    return {
      classification: 'public_access_verified',
      rawShareState: normState || 'public',
      validGrainPageUrl: candidateUrl
    };
  }

  if (
    normState === 'workspace' ||
    normState === 'workspace_only' ||
    normState === 'internal' ||
    normState === 'team' ||
    normState === 'organization' ||
    normState === 'company'
  ) {
    return {
      classification: 'workspace_only',
      rawShareState: normState,
      validGrainPageUrl: candidateUrl
    };
  }

  if (
    normState === 'private' ||
    normState === 'restricted' ||
    normState === 'owners_only' ||
    normState === 'owner' ||
    normState === 'invited' ||
    normState === 'participants_only' ||
    normState === 'none' ||
    normState === 'disabled'
  ) {
    return {
      classification: 'restricted',
      rawShareState: normState,
      validGrainPageUrl: candidateUrl
    };
  }

  // If no explicit share_state metadata was returned, do NOT assume public_url is public!
  return {
    classification: 'unknown',
    rawShareState: normState || undefined,
    validGrainPageUrl: candidateUrl
  };
}

/**
 * Part 2 (FIX-1): Returns true ONLY if the URL is a valid Grain recording page AND its share classification
 * is `'public_access_verified'`, or if it is a non-Grain external recording link (e.g. YouTube/Drive) that is not a Zoom meeting link.
 * For Grain links, only `'public_access_verified'` may be presented as parent-accessible without login.
 */
export function isParentReadyPublicGrainLink(
  rawUrl?: string | null,
  classification?: GrainShareAccessClassification | null
): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  // Never allow a Zoom meeting URL, Grain API endpoint, transcript download, or raw video download
  if (normalizeZoomMeetingUrl(trimmed)) return false;
  if (/\/_\/public-api\/|\/public-api\/|\/transcript(\/|$)|\.(mp4|webm|m4a|vtt|srt)(\?|$)/i.test(trimmed)) {
    return false;
  }
  if (isGrainRecordingUrl(trimmed)) {
    return classification === 'public_access_verified';
  }
  return false;
}

/**
 * Resolves the share access classification for a lesson's primary or secondary recording link.
 */
export function getLessonRecordingShareClassification(
  lesson: Lesson,
  slot: 'recordingLink' | 'recordingLink2' = 'recordingLink',
  discoveredRecordings?: GrainDiscoveredRecording[]
): GrainShareAccessClassification {
  // A legacy polluted recordingLink (homework/material URL) must not
  // mask the matched Grain URL in grainMeta (2026-12-09): classify the
  // first actual Grain URL among the candidates.
  const candidates =
    slot === 'recordingLink'
      ? [lesson.recordingLink, lesson.report?.recordingLink, lesson.grainMeta?.recordingUrl]
      : [lesson.recordingLink2, lesson.report?.recordingLink2, lesson.grainMeta?.recordingUrlPart2];
  const rawUrl = (
    candidates.find((c) => c && isGrainRecordingUrl(c.trim())) ||
    candidates.find((c) => c && c.trim()) ||
    ''
  ).trim();

  if (!rawUrl || !isGrainRecordingUrl(rawUrl)) {
    return 'link_unavailable';
  }

  const metaClass =
    slot === 'recordingLink'
      ? lesson.grainMeta?.shareAccessClassification || lesson.report?.grainMeta?.shareAccessClassification
      : lesson.grainMeta?.shareAccessClassificationPart2 || lesson.report?.grainMeta?.shareAccessClassificationPart2;

  if (metaClass) {
    return metaClass;
  }

  const list = discoveredRecordings || loadDiscoveredGrainRecordings({ includeRemoved: true });
  const recId = slot === 'recordingLink' ? lesson.grainMeta?.recordingId : lesson.grainMeta?.recordingIdPart2;
  const matchedRec = list.find((r) => (recId && r.id === recId) || r.recordingUrl.trim() === rawUrl);
  if (matchedRec?.shareAccessClassification) {
    return matchedRec.shareAccessClassification;
  }

  return 'unknown';
}

// ==========================================
// RULE 3, SECTION 14 & SECTION 15: P2P, FIREBASE & BACKUP PRIVACY SANITIZER
// ==========================================

const FORBIDDEN_GRAIN_KEYS = new Set([
  'transcript',
  'rawTranscript',
  'fullTranscript',
  'utterances',
  'ai_template_sections',
  'highlights',
  'ai_action_items',
  'rawAiNotes',
  'grainApiToken',
  'grainPersonalAccessToken',
  'grainToken',
  'grainMasterKey',
  'grainSessionToken',
  'unreviewedAiAnalysis',
  'startUrl',
  'start_url',
  'zoomClientSecret',
  'clientSecret',
  'zoomAccessToken',
  'zoomAccountId',
  'zak'
]);

const VALID_SHARE_CLASSIFICATIONS = new Set<GrainShareAccessClassification>([
  'public_access_verified',
  'workspace_only',
  'restricted',
  'unknown',
  'link_unavailable'
]);

const VALID_WORKFLOW_STATUSES = new Set<GrainWorkflowStatusBadge>([
  'automatically_matched',
  'part1_detected',
  'part2_detected',
  'lesson_content_extracted',
  'transcript_unavailable',
  'needs_teacher_confirmation'
]);

function sanitizeExtractedLessonContent(raw: any): GrainExtractedLessonContent | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const core = deduplicateGermanExtractedContent({
    themaDerStunde: String(raw.themaDerStunde || ''),
    behandelteInhalte: Array.isArray(raw.behandelteInhalte) ? raw.behandelteInhalte : [],
    neueWoerterUndRedemittel: Array.isArray(raw.neueWoerterUndRedemittel) ? raw.neueWoerterUndRedemittel : [],
    grammatik: Array.isArray(raw.grammatik) ? raw.grammatik : [],
    beispiele: Array.isArray(raw.beispiele) ? raw.beispiele : [],
    uebungenUndAktivitaeten: Array.isArray(raw.uebungenUndAktivitaeten) ? raw.uebungenUndAktivitaeten : [],
    offenePunkte: Array.isArray(raw.offenePunkte) ? raw.offenePunkte : [],
    formattedLessonSummaryDe: ''
  });

  const formatted = core.formattedLessonSummaryDe; // title only; stored dumps dropped

  let cleanPending: GrainExtractedLessonContent['pendingUpdatedExtraction'] | undefined;
  if (raw.pendingUpdatedExtraction && typeof raw.pendingUpdatedExtraction === 'object') {
    const pCore = deduplicateGermanExtractedContent({
      themaDerStunde: String(raw.pendingUpdatedExtraction.themaDerStunde || ''),
      behandelteInhalte: Array.isArray(raw.pendingUpdatedExtraction.behandelteInhalte)
        ? raw.pendingUpdatedExtraction.behandelteInhalte
        : [],
      neueWoerterUndRedemittel: Array.isArray(raw.pendingUpdatedExtraction.neueWoerterUndRedemittel)
        ? raw.pendingUpdatedExtraction.neueWoerterUndRedemittel
        : [],
      grammatik: Array.isArray(raw.pendingUpdatedExtraction.grammatik)
        ? raw.pendingUpdatedExtraction.grammatik
        : [],
      beispiele: Array.isArray(raw.pendingUpdatedExtraction.beispiele)
        ? raw.pendingUpdatedExtraction.beispiele
        : [],
      uebungenUndAktivitaeten: Array.isArray(raw.pendingUpdatedExtraction.uebungenUndAktivitaeten)
        ? raw.pendingUpdatedExtraction.uebungenUndAktivitaeten
        : [],
      offenePunkte: Array.isArray(raw.pendingUpdatedExtraction.offenePunkte)
        ? raw.pendingUpdatedExtraction.offenePunkte
        : [],
      formattedLessonSummaryDe: ''
    });
    cleanPending = {
      ...pCore,
      sourceRecordingIds: Array.isArray(raw.pendingUpdatedExtraction.sourceRecordingIds)
        ? raw.pendingUpdatedExtraction.sourceRecordingIds
            .map((id: any) => redactGrainSecrets(String(id || '').trim()).slice(0, 128))
            .filter(Boolean)
            .slice(0, 4)
        : [],
      sourceContentFingerprint: String(raw.pendingUpdatedExtraction.sourceContentFingerprint || '').slice(0, 180),
      extractedAt: String(raw.pendingUpdatedExtraction.extractedAt || new Date().toISOString())
    };
  }

  return {
    ...core,
    formattedLessonSummaryDe: formatted,
    sourceRecordingIds: Array.isArray(raw.sourceRecordingIds)
      ? raw.sourceRecordingIds
          .map((id: any) => redactGrainSecrets(String(id || '').trim()).slice(0, 128))
          .filter(Boolean)
          .slice(0, 4)
      : [],
    sourceContentFingerprint: String(raw.sourceContentFingerprint || '').slice(0, 180),
    extractedAt: String(raw.extractedAt || new Date().toISOString()),
    origin:
      raw.origin === 'teacher_edited' ||
      raw.origin === 'teacher_written' ||
      raw.origin === 'deterministic_transcript' ||
      raw.origin === 'ai_extracted' ||
      raw.origin === 'grain_transcript_and_notes'
        ? raw.origin
        : 'grain_transcript_and_notes',
    ...(Array.isArray(raw.sourceKinds)
      ? {
          sourceKinds: raw.sourceKinds.filter(
            (k: any): k is 'transcript' | 'ai_notes' => k === 'transcript' || k === 'ai_notes'
          )
        }
      : {}),
    transcriptStatus:
      raw.transcriptStatus === 'transcript_unavailable' || raw.transcriptStatus === 'partial_transcript'
        ? raw.transcriptStatus
        : 'complete',
    partCount: raw.partCount === 2 ? 2 : 1,
    teacherEdited: Boolean(raw.teacherEdited || raw.origin === 'teacher_edited'),
    ...(typeof raw.teacherEditedAt === 'string' ? { teacherEditedAt: raw.teacherEditedAt } : {}),
    ...(cleanPending ? { pendingUpdatedExtraction: cleanPending } : {})
  };
}

/**
 * Sanitizes a `GrainLessonMetadata` object before persisting, syncing (P2P/Firebase), or exporting to backup.
 * Ensures zero tokens, zero raw transcripts, and bounded compact strings.
 */
export function sanitizeGrainLessonMetadata(meta: any): GrainLessonMetadata | undefined {
  if (!meta || typeof meta !== 'object') return undefined;
  const recordingId = String(meta.recordingId || '').trim();
  let rawRecordingUrl = String(meta.recordingUrl || '').trim();

  // P1-3 (review round 3): a teacher's manual edit must never be dropped
  // by sanitization. The manual-edit path builds fallback meta with
  // recordingId 'teacher_edited' + recordingUrl '' (no real recording
  // behind it), which matches the no-evidence deletion rule exactly — so
  // a teacher edit would be wiped at the first sync/backup. The extracted
  // content keeps its teacherEdited flag/origin through
  // sanitizeExtractedLessonContent, so this guard is stable across
  // repeated sanitizations.
  const hasTeacherEditedContent =
    meta.extractedLessonContent?.teacherEdited === true ||
    meta.extractedLessonContent?.origin === 'teacher_edited' ||
    meta.extractedLessonContent?.origin === 'teacher_written';

  // X-P2-4: a bare https://grain.com URL is not a recording — never persist
  // it as recordingUrl, even inside an otherwise-valid meta (e.g. stale
  // data stamped before the picker/panel fixes). Real recording pages have
  // a path; the bare homepage has none.
  try {
    const parsedUrl = new URL(rawRecordingUrl);
    const host = parsedUrl.hostname.toLowerCase();
    if (
      (host === 'grain.com' || host === 'grain.co' || host.endsWith('.grain.com') || host.endsWith('.grain.co')) &&
      parsedUrl.pathname.length <= 1
    ) {
      // P1-3: a teacher-edited meta survives — the bare URL is stripped
      // to empty instead of dropping the whole edit with it.
      if (hasTeacherEditedContent) rawRecordingUrl = '';
      else return undefined;
    }
  } catch {
    // Not a parseable URL at all — leave the existing behaviour untouched.
  }

  // P2-15: a placeholder URL ('/unlinked', '/manual') is not a recording
  // URL — treat it as missing, so stale placeholder metas stop counting as
  // confirmed matches at the persist/sync boundary.
  const recordingUrl = isPlaceholderGrainRecordingUrl(rawRecordingUrl) ? '' : rawRecordingUrl;
  const hasRealRecordingId =
    recordingId !== '' && recordingId !== 'unlinked' && recordingId !== 'teacher_edited';
  // P2-15: drop only when there is no recording evidence at all. The old
  // rule dropped any meta with an empty URL, which only worked because the
  // extraction paths fabricated a placeholder URL; a meta with a real
  // recording id may legitimately carry extracted content with no URL yet,
  // and that content must still sync.
  // P1-3: ... except a teacher's manual edit — it is never dropped.
  if (!hasRealRecordingId && !recordingUrl && !hasTeacherEditedContent) return undefined;

  const cleanExtracted = sanitizeExtractedLessonContent(meta.extractedLessonContent);
  const cleanWorkflowStatuses = Array.isArray(meta.workflowStatuses)
    ? meta.workflowStatuses.filter((s: any): s is GrainWorkflowStatusBadge => VALID_WORKFLOW_STATUSES.has(s))
    : undefined;

  return {
    recordingId: redactGrainSecrets(recordingId).slice(0, 128),
    ...(meta.recordingIdPart2 ? { recordingIdPart2: redactGrainSecrets(meta.recordingIdPart2).slice(0, 128) } : {}),
    recordingTitle: redactGrainSecrets(meta.recordingTitle || 'Grain Recording').slice(0, 200),
    ...(meta.recordingTitlePart2 ? { recordingTitlePart2: redactGrainSecrets(meta.recordingTitlePart2).slice(0, 200) } : {}),
    startTimestamp: String(meta.startTimestamp || ''),
    ...(meta.endTimestamp ? { endTimestamp: String(meta.endTimestamp) } : {}),
    ...(meta.startTimestampPart2 ? { startTimestampPart2: String(meta.startTimestampPart2) } : {}),
    ...(meta.endTimestampPart2 ? { endTimestampPart2: String(meta.endTimestampPart2) } : {}),
    durationMinutes: Math.max(0, Number(meta.durationMinutes) || 0),
    ...(typeof meta.durationMinutesPart2 === 'number'
      ? { durationMinutesPart2: Math.max(0, Number(meta.durationMinutesPart2) || 0) }
      : {}),
    ...(typeof meta.part2StartGapMinutes === 'number'
      ? { part2StartGapMinutes: Math.round(Number(meta.part2StartGapMinutes)) }
      : {}),
    recordingUrl: redactGrainSecrets(recordingUrl).slice(0, 500),
    ...(meta.recordingUrlPart2 ? { recordingUrlPart2: redactGrainSecrets(meta.recordingUrlPart2).slice(0, 500) } : {}),
    ...(VALID_SHARE_CLASSIFICATIONS.has(meta.shareAccessClassification)
      ? { shareAccessClassification: meta.shareAccessClassification }
      : {}),
    ...(VALID_SHARE_CLASSIFICATIONS.has(meta.shareAccessClassificationPart2)
      ? { shareAccessClassificationPart2: meta.shareAccessClassificationPart2 }
      : {}),
    ...(typeof meta.groupId === 'string' && meta.groupId.trim()
      ? { groupId: redactGrainSecrets(meta.groupId.trim()).slice(0, 128) }
      : {}),
    source: String(meta.source || 'zoom').slice(0, 32),
    // X-P2-4: preserve an 'unconfirmed' match — never upgrade a match with
    // no recording evidence back to 'confirmed' on persist/sync/backup.
    // P1-3: a teacher-edited meta kept without recording evidence is
    // likewise always 'unconfirmed', never 'confirmed'.
    matchingStatus:
      meta.matchingStatus === 'unconfirmed' ||
      (hasTeacherEditedContent && !hasRealRecordingId && !recordingUrl)
        ? 'unconfirmed'
        : 'confirmed',
    ...(typeof meta.matchedAutomatically === 'boolean' ? { matchedAutomatically: meta.matchedAutomatically } : {}),
    ...(typeof meta.learnedRecurringRuleId === 'string' && meta.learnedRecurringRuleId.trim()
      ? { learnedRecurringRuleId: redactGrainSecrets(meta.learnedRecurringRuleId.trim()).slice(0, 128) }
      : {}),
    ...(cleanWorkflowStatuses && cleanWorkflowStatuses.length > 0
      ? { workflowStatuses: cleanWorkflowStatuses }
      : {}),
    confirmedLessonId: String(meta.confirmedLessonId || '').slice(0, 128),
    lastSyncedAt: String(meta.lastSyncedAt || new Date().toISOString()),
    ...(typeof meta.approvedSummary === 'string' && meta.approvedSummary.trim()
      ? { approvedSummary: redactGrainSecrets(meta.approvedSummary.trim()).slice(0, 500) }
      : {}),
    ...(typeof meta.approvedSummaryEn === 'string' && meta.approvedSummaryEn.trim()
      ? { approvedSummaryEn: redactGrainSecrets(meta.approvedSummaryEn.trim()).slice(0, 500) }
      : {}),
    ...(typeof meta.approvedSummaryDe === 'string' && meta.approvedSummaryDe.trim()
      ? { approvedSummaryDe: redactGrainSecrets(meta.approvedSummaryDe.trim()).slice(0, 500) }
      : {}),
    ...(Array.isArray(meta.approvedTopics)
      ? { approvedTopics: meta.approvedTopics.map((t: any) => redactGrainSecrets(t).slice(0, 120)).slice(0, 10) }
      : {}),
    ...(Array.isArray(meta.approvedVocabulary)
      ? {
          approvedVocabulary: meta.approvedVocabulary.slice(0, 20).map((v: any) => ({
            german: String(v?.german || '').slice(0, 80),
            article: typeof v?.article === 'string' ? v.article.slice(0, 10) : undefined,
            arabic: String(v?.arabic || '').slice(0, 80),
            example: typeof v?.example === 'string' ? v.example.slice(0, 160) : undefined
          }))
        }
      : {}),
    ...(Array.isArray(meta.approvedGrammarTopics)
      ? { approvedGrammarTopics: meta.approvedGrammarTopics.map((t: any) => redactGrainSecrets(t).slice(0, 120)).slice(0, 10) }
      : {}),
    ...(typeof meta.approvedHomeworkSuggestion === 'string' && meta.approvedHomeworkSuggestion.trim()
      ? { approvedHomeworkSuggestion: redactGrainSecrets(meta.approvedHomeworkSuggestion.trim()).slice(0, 300) }
      : {}),
    ...(typeof meta.approvedParentReportSummaryAr === 'string' && meta.approvedParentReportSummaryAr.trim()
      ? { approvedParentReportSummaryAr: redactGrainSecrets(meta.approvedParentReportSummaryAr.trim()).slice(0, 450) }
      : {}),
    ...(typeof meta.approvedParentReportSummaryEn === 'string' && meta.approvedParentReportSummaryEn.trim()
      ? { approvedParentReportSummaryEn: redactGrainSecrets(meta.approvedParentReportSummaryEn.trim()).slice(0, 450) }
      : {}),
    ...(typeof meta.approvedParentReportSummaryDe === 'string' && meta.approvedParentReportSummaryDe.trim()
      ? { approvedParentReportSummaryDe: redactGrainSecrets(meta.approvedParentReportSummaryDe.trim()).slice(0, 450) }
      : {}),
    ...(cleanExtracted ? { extractedLessonContent: cleanExtracted } : {}),
    ...(Array.isArray(meta.supplementaryParticipantsObserved)
      ? {
          supplementaryParticipantsObserved: meta.supplementaryParticipantsObserved
            .map((p: any) => String(p || '').trim().slice(0, 60))
            .filter(Boolean)
            .slice(0, 25)
        }
      : {})
  };
}

/**
 * Recursively strips any forbidden Grain keys (`transcript`, `rawTranscript`, `utterances`, `grain_pat_...`)
 * from any entity record before P2P sync, Firebase sync, or Backup export.
 */
export function sanitizeEntityForGrainPrivacy<T>(record: T): T {
  if (!record || typeof record !== 'object') return record;
  if (Array.isArray(record)) {
    return record.map((item) => sanitizeEntityForGrainPrivacy(item)) as unknown as T;
  }

  const clone: Record<string, any> = {};
  for (const [k, v] of Object.entries(record as Record<string, any>)) {
    if (FORBIDDEN_GRAIN_KEYS.has(k)) {
      continue;
    }
    if (k === 'grainMeta') {
      const cleanMeta = sanitizeGrainLessonMetadata(v);
      if (cleanMeta) clone.grainMeta = cleanMeta;
      continue;
    }
    if (k === 'grainGroupLearningRecords' && Array.isArray(v)) {
      clone.grainGroupLearningRecords = v
        .map((r: any) => sanitizeGrainGroupLearningRecord(r))
        .filter((r): r is GrainGroupLearningRecord => Boolean(r));
      continue;
    }
    if (typeof v === 'string') {
      const cleanedGrain = v.includes('grain_pat_') ? redactGrainSecrets(v) : v;
      clone[k] = redactZoomSecrets(cleanedGrain);
    } else if (v && typeof v === 'object') {
      clone[k] = sanitizeEntityForGrainPrivacy(v);
    } else {
      clone[k] = v;
    }
  }
  return clone as T;
}
