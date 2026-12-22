import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, RefreshCw, Check, AlertTriangle } from 'lucide-react';
import {
  Lesson,
  Group,
  Student,
  GrainLessonMetadata,
  GrainEducationalDraft,
  GrainDiscoveredRecording
} from '../types';
import {
  loadGrainIntegrationMeta,
  loadDiscoveredGrainRecordings,
  syncGrainRecordingsIncrementally,
  generateEducationalDraftForRecording,
  isDraftSummaryReady,
  isPlaceholderGrainRecordingUrl
} from '../services/grainService';
import {
  getCachedGrainCard,
  putCachedGrainCard,
  grainCardCacheEntryToDraft
} from '../services/grainCardCache';
import type { LectureStudentEvaluation } from '../services/grainSummaryComposer';
import { parseTime, normalizeDateToISO } from '../utils/timeUtils';
import { normalizeDigits } from '../utils/phoneUtils';
import { normalizeModeToken } from '../services/zoomSessionStandardizer';
import { parseRecordingStartMs } from '../shared/recordingStartTime';
import {
  combineLectureTitleSelection,
  combineLectureHomeworkSelection
} from '../services/grainSummaryComposer';

// Round31: padded ids / slot spellings / match-status variants and
// raw start shapes broke trust + pairing while canonical rows worked.
const trimId = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
// R36: Arabic recorded match/slot tokens are the same state
// (تمت المطابقة تلقائياً automatically_matched, مرتبط بالفعل
// already_linked, مطابقة قوية strong_match, الجزء الثاني part2) —
// normTok read them as unknown, so trusted recordings vanished
// from the report picker while canonical spellings worked.
const AR_TOK36: Record<string, string> = {
  'تمت_المطابقة_تلقائياً': 'automatically_matched', 'تمت_المطابقة_تلقائيا': 'automatically_matched',
  'مطابقة_تلقائية': 'automatically_matched', 'مطابق_تلقائياً': 'automatically_matched',
  'مرتبط_بالفعل': 'already_linked', 'مرتبط': 'already_linked',
  'مطابقة_قوية': 'strong_match', 'غير_مرتبط': 'unmatched',
  'يحتاج_تأكيد': 'needs_confirmation', 'يحتاج_الى_تأكيد': 'needs_confirmation',
  'غير_متاح': 'inaccessible', 'الجزء_الأول': 'part1', 'الجزء_الاول': 'part1',
  'جزء_١': 'part1', 'جزء_1': 'part1', 'الجزء_الثاني': 'part2', 'جزء_٢': 'part2', 'جزء_2': 'part2'
};
const normTok = (v: unknown): string => {
  const t = typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '') : '';
  return AR_TOK36[t] || t;
};
const normSlot = (v: unknown): string => normTok(v).replace(/_/g, '');
const matchIs = (r: GrainDiscoveredRecording, ...want: string[]): boolean =>
  want.includes(normTok(r.matchStatus));

/**
 * Trusted-match lookup for the report picker (2026-12-10): besides an
 * already-linked / automatically matched / strong suggested recording, a
 * standardized-session auto-confirm (app-created Zoom title naming one
 * weekly session, no lesson row existed at sync time) carries no
 * suggestedLessonId — only matchedGroupId + matchedSessionId. Accept it
 * for THIS lesson only when group matches and the recording starts on the
 * lesson date within slot tolerance (or the part-2 offset window), so a
 * same-group lesson at another time never inherits it.
 */
export function findTrustedGrainRecordingForLesson(
  recs: GrainDiscoveredRecording[],
  lesson: { id: string; groupId?: string; date?: string; time?: string }
): GrainDiscoveredRecording | undefined {
  // FIX165-I P3-4: within a trust tier prefer part 1 (then earliest
  // start) as the primary — a part-2 primary made the paired finder
  // drop part 3 (same 'part2' slot).
  const preferPrimary = (list: GrainDiscoveredRecording[]) =>
    [...list].sort((a, b) => {
      const slotRank = (r: GrainDiscoveredRecording) => (normSlot(r.detectedPartSlot) === 'part2' ? 1 : 0);
      return (
        slotRank(a) - slotRank(b) ||
        parseRecordingStartMs(a.startDatetime) - parseRecordingStartMs(b.startDatetime)
      );
    })[0];
  const direct =
    // Review20 #2: a stored confirmedLessonId is trusted only when the
    // recording's current match status still agrees (not cancelled /
    // unmatched after re-evaluation).
    preferPrimary(
      recs.filter(
        (r) =>
          trimId(r.confirmedLessonId) === trimId(lesson.id) &&
          !trimId(r.cancelledLessonId) &&
          matchIs(r, 'already_linked', 'automatically_matched', 'strong_match')
      )
    ) ||
    preferPrimary(
      recs.filter(
        (r) =>
          trimId(r.suggestedLessonId) === trimId(lesson.id) &&
          !trimId(r.cancelledLessonId) &&
          matchIs(r, 'automatically_matched', 'strong_match')
      )
    );
  if (direct) return direct;
  return preferPrimary(recs.filter((r) => isStandardizedSessionRecordingForLesson(r, lesson)));
}

/**
 * Standardized-session auto-confirm for THIS lesson (app-created Zoom
 * title naming one weekly session): automatically_matched, no
 * suggested/confirmed lesson id, group + session match, starts on the
 * lesson date within slot tolerance or the part-2 offset window.
 * Shared by the trusted lookup and the all-parts lookup below — part 2
 * often carries ONLY this identity, and the paired finder used to miss
 * it, so titles/homework were built from part 1 only (Abdo
 * 2026-12-18).
 */
export function isStandardizedSessionRecordingForLesson(
  r: GrainDiscoveredRecording,
  lesson: { id: string; groupId?: string; date?: string; time?: string }
): boolean {
  if (!lesson.groupId || !lesson.date || !lesson.time) return false;
  // R17-12: 12-hour/Arabic lesson times ("5:00 PM", "٥:٠٠ م") — the raw
  // split parse read 05:00 / NaN, so the trusted recording never matched.
  if (!/^\d/.test(normalizeDigits(lesson.time.trim()))) return false;
  if (!matchIs(r, 'automatically_matched')) return false;
  if (trimId(r.suggestedLessonId) || trimId(r.confirmedLessonId)) return false;
  if (trimId(r.matchedGroupId) !== trimId(lesson.groupId) || !trimId(r.matchedSessionId)) return false;
  const startMs = parseRecordingStartMs(r.startDatetime);
  if (!startMs) return false;
  const start = new Date(startMs);
  const ymd = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(
    start.getDate()
  ).padStart(2, '0')}`;
  if (ymd !== (normalizeDateToISO(normalizeDigits(lesson.date)) || lesson.date)) return false;
  const signed = start.getHours() * 60 + start.getMinutes() - parseTime(lesson.time);
  return Math.abs(signed) <= 30 || (signed >= 32 && signed <= 52);
}

/**
 * The other part of a two-part lesson for the matched recording, when it
 * is identifier-backed: an explicit pairedRecordingId link (either
 * direction), or another recording confirmed/strong-matched to the SAME
 * lesson. Never a bare date/time guess.
 */
export function findPairedGrainRecording(
  recs: GrainDiscoveredRecording[],
  matched: GrainDiscoveredRecording,
  lesson: { id: string; groupId?: string; date?: string; time?: string }
): GrainDiscoveredRecording | undefined {
  return findAllPairedGrainRecordings(recs, matched, lesson)[0];
}

/**
 * ALL other identifier-backed parts of this lesson (Abdo 2026-12-18
 * «إعادة بناء الهومورك»): explicit pairedRecordingId links (either
 * direction, incl. chains part2->part3), recordings confirmed/strong-
 * matched to the SAME lesson, and standardized-session auto-confirms
 * for this lesson (part 2 often carries only that identity — missing
 * it built titles/homework from part 1 only). Never a bare date/time
 * guess. Ordered by start time; exact duplicates (same slot + same
 * start as an already-included part) are dropped so material is never
 * doubled.
 */
export function findAllPairedGrainRecordings(
  recs: GrainDiscoveredRecording[],
  matched: GrainDiscoveredRecording,
  lesson: { id: string; groupId?: string; date?: string; time?: string }
): GrainDiscoveredRecording[] {
  // Review20 #4: an explicit pair link is stale when the other recording
  // is now confirmed/suggested for a DIFFERENT lesson or tied to a
  // cancelled lesson — it must not leak into this lesson's report.
  const belongsElsewhere = (r: GrainDiscoveredRecording): boolean =>
    Boolean(trimId(r.cancelledLessonId)) ||
    Boolean(trimId(r.confirmedLessonId) && trimId(r.confirmedLessonId) !== trimId(lesson.id)) ||
    Boolean(
      trimId(r.suggestedLessonId) &&
        trimId(r.suggestedLessonId) !== trimId(lesson.id) &&
        matchIs(r, 'automatically_matched', 'strong_match')
    );
  // FIX165-I P3-4: slots are only part1|part2, so part 3 shares the
  // 'part2' slot — slot inequality vs the matched recording dropped
  // it. Identity (confirmed/suggested/standardized/pair-link) decides
  // membership; duplicates are removed by start-time proximity below.
  const includedIds = new Set<string>([trimId(matched.id)]);
  const parts: GrainDiscoveredRecording[] = [];
  // Repeat passes so a pair chain (part1<->part2, part2<->part3) is
  // fully collected even when part 3 links only to part 2.
  let grew = true;
  while (grew) {
    grew = false;
    for (const r of recs) {
      if (includedIds.has(trimId(r.id)) || belongsElsewhere(r)) continue;
      const pairLinked =
        (trimId(r.pairedRecordingId) && includedIds.has(trimId(r.pairedRecordingId))) ||
        recs.some((o) => includedIds.has(trimId(o.id)) && trimId(o.pairedRecordingId) === trimId(r.id));
      // Review21: a stale pair link alone must not pull another
      // day's recording into this report — parts start within
      // 120 min of an included part.
      // CrossC: an unparseable start on either side also waved the
      // stale link through; pair-link-only membership now needs both
      // starts to parse and fit the window (same-lesson identity
      // below is unaffected).
      const rStartMs = parseRecordingStartMs(r.startDatetime);
      const pairPlausible =
        rStartMs > 0 &&
        recs.some((o) => {
          if (!includedIds.has(trimId(o.id))) return false;
          const oMs = parseRecordingStartMs(o.startDatetime);
          return oMs > 0 && Math.abs(rStartMs - oMs) <= 120 * 60000;
        });
      const linkedToIncluded = pairLinked && pairPlausible;
      const sameLesson =
        ((trimId(r.confirmedLessonId) === trimId(lesson.id) &&
          matchIs(r, 'already_linked', 'automatically_matched', 'strong_match')) ||
          (trimId(r.suggestedLessonId) === trimId(lesson.id) &&
            matchIs(r, 'automatically_matched', 'strong_match')) ||
          isStandardizedSessionRecordingForLesson(r, lesson));
      if (!linkedToIncluded && !sameLesson) continue;
      includedIds.add(trimId(r.id));
      parts.push(r);
      grew = true;
    }
  }
  // Duplicate = same slot starting within 5 min of an already-kept
  // part (or the exact same start, any slot). A same-slot recording
  // well after the kept one is the next part (part 3), kept.
  const kept: GrainDiscoveredRecording[] = [matched];
  const out: GrainDiscoveredRecording[] = [];
  for (const r of parts.sort((a, b) =>
    parseRecordingStartMs(a.startDatetime) - parseRecordingStartMs(b.startDatetime)
  )) {
    const startMs = parseRecordingStartMs(r.startDatetime);
    const isDuplicate = kept.some((k) => {
      const keptMs = parseRecordingStartMs(k.startDatetime);
      if (!startMs || !keptMs) return false;
      const diffMin = Math.abs(startMs - keptMs) / 60000;
      return diffMin === 0 || (normSlot(r.detectedPartSlot) && normSlot(r.detectedPartSlot) === normSlot(k.detectedPartSlot) && diffMin <= 5);
    });
    if (isDuplicate) continue;
    kept.push(r);
    out.push(r);
  }
  return out;
}

/**
 * P2-34 (2026-12-15): the real part-1 / part-2 URLs for a matched
 * recording. Sources, in order: the sync's lesson patch, the matched
 * recording itself (by its detected slot), its paired recording (the
 * other slot), and the lesson's own grainMeta part-2 URL. Placeholder
 * URLs never count. Before this, a matched part 1 carrying only a
 * pairedRecordingId suppressed the part-2 retries while link 2 stayed
 * empty — parents got part 1 only. Pure/testable.
 */
export function resolveGrainPartLinkUrls(input: {
  matched: Pick<GrainDiscoveredRecording, 'recordingUrl' | 'detectedPartSlot'>;
  paired?: Pick<GrainDiscoveredRecording, 'recordingUrl' | 'detectedPartSlot'> | null;
  patch?: Partial<Lesson>;
  grainMetaPart2Url?: string;
}): { part1Url?: string; part2Url?: string } {
  const clean = (u?: string): string | undefined => {
    const t = (u || '').trim();
    return t && !isPlaceholderGrainRecordingUrl(t) ? t : undefined;
  };
  const { matched, paired, patch } = input;
  const part1Url =
    clean(patch?.recordingLink) ||
    (normSlot(matched.detectedPartSlot) !== 'part2' ? clean(matched.recordingUrl) : undefined) ||
    (paired && normSlot(paired.detectedPartSlot) !== 'part2' ? clean(paired.recordingUrl) : undefined);
  const part2Url =
    clean(patch?.recordingLink2) ||
    (normSlot(matched.detectedPartSlot) === 'part2' ? clean(matched.recordingUrl) : undefined) ||
    // Review21: unknown-slot paired is part 2 only when matched is
    // not already part 2 — else the same URL filled both slots.
    (paired &&
    (normSlot(paired.detectedPartSlot) === 'part2' ||
      (!normSlot(paired.detectedPartSlot) && normSlot(matched.detectedPartSlot) !== 'part2'))
      ? clean(paired.recordingUrl)
      : undefined) ||
    clean(input.grainMetaPart2Url);
  // CrossC: the same URL arriving via patch/meta for both slots must
  // not fill part 1 AND part 2 (parents get part 1 twice, no part 2).
  return { part1Url, part2Url: part2Url && part2Url !== part1Url ? part2Url : undefined };
}


/**
 * Review20 #6: part 2 can exist even when the lesson duration is missing
 * or <=45 (Zoom cuts at ~45 and the lesson ran over). Part 2 is only
 * ruled out when BOTH the scheduled duration is known <=45 AND the
 * recording itself ended well before the Zoom cut (<40 min). Unknown
 * durations keep the card incomplete so a reopen re-checks Grain.
 */
/**
 * Review20 pass2 #5: how long after the lesson ended a part 2 can
 * still plausibly appear (Zoom cut + Grain processing). Past this
 * window "possibly pending" is over — otherwise a 45-min lesson that
 * simply ended at 42 min (no part 2 ever) kept the card cache
 * incomplete forever and every report reopen re-synced Grain and
 * regenerated the AI draft.
 */
export const GRAIN_PART2_PENDING_WINDOW_MS = 3 * 60 * 60 * 1000;

export function isGrainPart2PossiblyPending(input: {
  lessonDurationMinutes?: number | null;
  recordingDurationMinutes?: number | null;
  part2Known: boolean;
  /** Lesson start (epoch ms) when known — enables the time cap. */
  lessonStartMs?: number | null;
  /** Recording start (epoch ms) when known — fallback reference. */
  recordingStartMs?: number | null;
  nowMs?: number;
}): boolean {
  if (input.part2Known) return false;
  // R43: raw Number() — bool durations (1/1) ruled part2 out,
  // Arabic/negative/Infinity kept the card pending forever.
  const dur43 = (v: unknown): number => {
    if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : 0;
    if (typeof v !== 'string') return 0;
    const t = v.normalize('NFKC').trim()
      .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
        (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
    const parsed = /^\d+(\.\d+)?$/.test(t) ? Number(t) : 0;
    return parsed > 0 ? parsed : 0;
  };
  const stamp43 = (v: unknown): number | null => {
    const parsed = dur43(v);
    if (parsed > 0) return parsed < 1e11 ? parsed * 1000 : parsed;
    if (typeof v === 'string' && v.trim()) {
      const ms = Date.parse(v.normalize('NFKC').trim()
        .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
          (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))));
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
    return null;
  };
  const lessonDur = dur43(input.lessonDurationMinutes);
  const recDur = dur43(input.recordingDurationMinutes);
  // Time cap: once the lesson (or recording) ended more than the
  // window ago, no part 2 is coming — the card may complete.
  const nowMs = stamp43(input.nowMs) ?? Date.now(); // R43
  const startMs = stamp43(input.lessonStartMs) ?? stamp43(input.recordingStartMs);
  if (startMs !== null) {
    const durMin = lessonDur || recDur || 60;
    const endedMs = startMs + durMin * 60 * 1000;
    if (nowMs - endedMs > GRAIN_PART2_PENDING_WINDOW_MS) return false;
  }
  if (lessonDur > 45) return true;
  if (!lessonDur || !recDur) return true;
  return recDur >= 40;
}

/** Lesson start epoch ms from its local date/time, or null. */
export function grainLessonStartMs(
  lesson: Pick<Lesson, 'date' | 'time'>
): number | null {
  const ymd = normalizeDateToISO(normalizeDigits(String(lesson.date || '')));
  if (!ymd || !lesson.time || !/^\d/.test(normalizeDigits(lesson.time.trim()))) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  const minutes = parseTime(lesson.time);
  if (!y || !m || !d || !Number.isFinite(minutes)) return null;
  return new Date(y, m - 1, d, Math.floor(minutes / 60), minutes % 60).getTime();
}

export type GrainTitlePickerStatus =
  | 'loading' | 'ready' | 'error' | 'no-recording' | 'not-connected' | 'waiting' | 'summary-not-ready';

/**
 * Review18 #38: once title/homework options are ready they stay
 * visible through the 2-minute part-2 retry and through a transient
 * retry error. The retry used to flip status to 'loading' (hiding
 * the card every 2 minutes while the teacher was choosing), and one
 * failed retry flipped it to 'error', trapping the ready options
 * hidden. A ready draft therefore pins the status to 'ready'; only a
 * lesson change (draft cleared) unpins it.
 */
export function resolveGrainPickerStatus(
  hasReadyDraft: boolean,
  next: GrainTitlePickerStatus
): GrainTitlePickerStatus {
  return hasReadyDraft ? 'ready' : next;
}

export function shouldShowGrainTitleOptions(
  status: GrainTitlePickerStatus,
  hasComposedSummary: boolean
): boolean {
  return hasComposedSummary && (status === 'ready' || status === 'loading' || status === 'error');
}

/**
 * Regenerate outcome (Abdo 2026-12-18 «إعادة بناء الهومورك»): the
 * card's options are rebuilt from ALL recording parts of the lesson.
 * Pure orchestration with injected deps so tests can drive every
 * path: success replaces draft + cache; empty/error preserves the old
 * options and cache untouched. Exactly one AI draft generation per
 * call — no retry loops (free Gemini tier).
 */
export type GrainRegenerateOutcome =
  | { kind: 'success'; draft: GrainEducationalDraft; recordingIds: string[]; complete: boolean }
  | { kind: 'no-recording' }
  | { kind: 'empty' }
  | { kind: 'error'; message?: string };

export async function regenerateGrainCardOptions(deps: {
  lesson: { id: string; groupId?: string; date?: string; time?: string };
  /** Fresh Grain sync (discovers a part 2 that landed after the card
   *  was first built); returns the discovered recordings. */
  syncRecordings: () => Promise<
    GrainDiscoveredRecording[] | { recordings: GrainDiscoveredRecording[]; truncated?: boolean }
  >;
  /** One AI draft generation over primary + every other part. */
  generateDraft: (
    matched: GrainDiscoveredRecording,
    otherParts: GrainDiscoveredRecording[]
  ) => Promise<{
    success: boolean;
    draft?: GrainEducationalDraft;
    error?: string;
    pairedMaterialReady?: boolean;
  }>;
  /** Replace the cached card (same store/key rules as the picker). */
  cacheCard: (recordingIds: string[], draft: GrainEducationalDraft, complete: boolean) => void;
  /** A part may still be outstanding (part-2 pending rule). */
  partMayBeOutstanding?: (
    matched: GrainDiscoveredRecording,
    otherParts: GrainDiscoveredRecording[]
  ) => boolean;
}): Promise<GrainRegenerateOutcome> {
  try {
    const syncResult = await deps.syncRecordings();
    const recs = Array.isArray(syncResult) ? syncResult : syncResult.recordings;
    const syncTruncated = !Array.isArray(syncResult) && syncResult.truncated === true;
    const matched = findTrustedGrainRecordingForLesson(recs, deps.lesson);
    if (!matched) return { kind: 'no-recording' };
    const otherParts = findAllPairedGrainRecordings(recs, matched, deps.lesson);
    const res = await deps.generateDraft(matched, otherParts);
    if (!res.success || !res.draft) return { kind: 'error', message: res.error };
    // Empty result (summary not ready / AI returned nothing usable):
    // keep the old options — never replace them with a blank card.
    // FIX165-I P2-2: a summary carrying only explainedAr (zero title
    // AND zero homework options) is empty too — it must not overwrite
    // the good card/cache while reporting success.
    const titleCount =
      res.draft.lectureTitleOptionsDe?.length ?? res.draft.composedSummary?.titlesDe?.length ?? 0;
    const homeworkCount =
      res.draft.lectureHomeworkOptionsAr?.length ??
      res.draft.composedSummary?.homeworkOptionsAr?.length ??
      0;
    if (!res.draft.composedSummary || (titleCount === 0 && homeworkCount === 0)) {
      return { kind: 'empty' };
    }
    const recordingIds = [matched.id, ...otherParts.map((r) => r.id)];
    const complete =
      !syncTruncated &&
      res.pairedMaterialReady !== false &&
      !(deps.partMayBeOutstanding?.(matched, otherParts) ?? false);
    deps.cacheCard(recordingIds, res.draft, complete);
    return { kind: 'success', draft: res.draft, recordingIds, complete };
  } catch (err: any) {
    return { kind: 'error', message: err?.message };
  }
}

/** Selections that survive a regenerated option list. */
export function pruneGrainSelections(selected: string[], options: string[]): string[] {
  return (selected || []).filter((s) => (options || []).includes(s));
}

/**
 * After regeneration prunes a selection, the combined report text may
 * be rewritten ONLY when the field still holds exactly what the
 * picker last applied. If the teacher edited the field by hand, his
 * text wins and is never overwritten (Abdo 2026-12-18). Unknown
 * current value (older caller) keeps the legacy re-apply behaviour.
 */
export function shouldReapplyPrunedSelection(
  currentFieldText: string | undefined,
  lastAppliedText: string | null
): boolean {
  if (currentFieldText === undefined) return true;
  return lastAppliedText !== null && currentFieldText === lastAppliedText;
}

interface GrainTitlePickerProps {
  selectedLesson: Lesson;
  lessons: Lesson[];
  groups: Group[];
  students: Student[];
  grainMeta?: GrainLessonMetadata;
  /**
   * German title picker (Abdo 2026-12-11 17:02 EET): the AI proposes
   * several short German titles for what was explained in the lesson
   * (from the WHOLE Grain lecture, same call as the summary card).
   * Tapping one writes ONLY that title into the report's "Behandelter
   * Stoff" field — no long text, no homework line. The homework field
   * is never touched. Optional so older callers keep working; without
   * it the title options are hidden.
   */
  onApplyLectureTitle?: (title: string) => void;
  /**
   * Homework picker (Abdo 2026-12-11 19:40 EET): the AI proposes short
   * Arabic homework options — one per homework actually assigned in
   * the lecture (same single call as the titles). Tapping one writes
   * ONLY that homework into the report's "Nächste Hausaufgabe" field.
   * When the lecture assigned no homework there are NO options and the
   * picker shows the honest "no homework in the lecture" line — the
   * field is left exactly as it was, never an invented homework.
   * Optional so older callers keep working; without it the homework
   * options are hidden.
   */
  onApplyLectureHomework?: (homework: string) => void;
  onUpdateLesson?: (lessonId: string, patch: Partial<Lesson>) => void;
  /**
   * The teacher's own per-student evaluations from the report (when he
   * has entered any). They are passed into the lecture-summary AI call
   * so the wording fits how each student performed. They feed the
   * initial compose only — there is no re-run button any more (the
   * summary paragraph it re-worded is no longer displayed).
   */
  studentEvaluations?: LectureStudentEvaluation[];
  // Called when the matched Grain recording is found, with the recording
  // URL(s) to write into the report's link field automatically. The modal
  // owns the field value; the picker only reports the URLs.
  onRecordingLinkFound?: (links: { recordingLink?: string; recordingLink2?: string }) => void;
  // Current values of the report's recording-link fields (local modal
  // state), so the picker never overwrites a link the teacher typed manually.
  currentRecordingLink?: string;
  currentRecordingLink2?: string;
  /**
   * Current report field texts ("Behandelter Stoff" / "Nächste
   * Hausaufgabe"), so regeneration/selection-pruning never overwrites
   * text the teacher edited by hand — it only rewrites a field that
   * still holds exactly what the picker last applied.
   */
  currentLectureTitleText?: string;
  currentLectureHomeworkText?: string;
  _t: (ar: string, en: string, de?: string) => string;
  triggerToast?: (msg: string) => void;
}

/**
 * Q14 — AI lecture-summary card + German title picker (REBUILT
 * 2026-12-11; title picker 2026-12-11 17:02 EET; homework picker +
 * card declutter 2026-12-11 19:40 EET; file/component name kept so
 * existing callers and tests keep working). It used to offer Grain
 * title choices that auto-filled "ما تم شرحه" — Abdo re-scoped
 * that away: the shown text was wrong, not what was taught. Now it only:
 *  (1) finds the lesson's matched Grain recording and fills the report's
 *      recording-link field (only when still empty), re-checking every
 *      2 minutes while the report stays open when Grain has no recording
 *      for the lesson yet; and
 *  (2) generates the educational draft and shows, from the SAME single
 *      free Gemini call reading the WHOLE lecture (full AI summary +
 *      full transcript + template sections), personalized with the
 *      lesson's participants (solo: the boy's name; group: "الطلاب")
 *      and the teacher's own per-student evaluations when given:
 *      several short German title options for what was explained, and
 *      short Arabic homework options — one per homework actually
 *      assigned in the lecture. Abdo taps one title and ONLY that
 *      title goes into "Behandelter Stoff"; he taps one homework and
 *      ONLY that homework goes into "Nächste Hausaufgabe". When the
 *      lecture assigned no homework there are NO homework options, just
 *      the honest "لم يُذكر واجب في المحاضرة" line — never an invented
 *      homework. The long summary paragraph (Arabic explanation +
 *      "Hausaufgabe: ..." line) is NO LONGER RENDERED on the card at
 *      all — the card shows ONLY the two option lists. Nothing is ever
 *      auto-applied.
 * The full panel below stays untouched for matching / drafts.
 */
export const GrainTitlePicker: React.FC<GrainTitlePickerProps> = ({
  selectedLesson,
  lessons,
  groups,
  students,
  onApplyLectureTitle,
  onApplyLectureHomework,
  studentEvaluations,
  onUpdateLesson,
  onRecordingLinkFound,
  currentRecordingLink,
  currentRecordingLink2,
  currentLectureTitleText,
  currentLectureHomeworkText,
  _t,
  triggerToast
}) => {
  const [status, setStatusState] = useState<GrainTitlePickerStatus>('loading');
  // Review18 #38: true once a composed draft is on screen; while true,
  // retry loading/error/waiting states never hide the options.
  const hasReadyDraftRef = useRef(false);
  const setStatus = (next: GrainTitlePickerStatus) => {
    setStatusState(resolveGrainPickerStatus(hasReadyDraftRef.current, next));
  };
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [draft, setDraft] = useState<GrainEducationalDraft | null>(null);
  // Multi-select (Abdo 2026-12-12): he can pick MORE THAN ONE title
  // and MORE THAN ONE homework option; the selected items combine
  // into the report field in option order. Selections are keyed to
  // the draft ("{recordingId}:{generatedAt}") — a fresh draft starts
  // with an empty selection.
  const [selectedTitles, setSelectedTitles] = useState<string[]>([]);
  const [selectedHomework, setSelectedHomework] = useState<string[]>([]);
  const selectionDraftKeyRef = useRef<string | null>(null);
  // True once the draft retry gave up after ~30 min, so the "not ready yet"
  // message stops promising another automatic retry.
  const [summaryRetryDone, setSummaryRetryDone] = useState(false);
  const ranForLessonRef = useRef<string | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCountRef = useRef(0);
  // Latest report link-field values, kept in a ref so the async fetch loop
  // always sees the current value — even if the teacher typed a link into
  // the field while the picker was still waiting for the recording.
  const currentLinksRef = useRef({ link: '', link2: '' });
  currentLinksRef.current = { link: currentRecordingLink || '', link2: currentRecordingLink2 || '' };
  // Latest evaluations, kept in a ref so the async fetch loop always
  // passes the evaluations as they stand when the draft is composed.
  // (The old one-tap "personalize" re-run is gone with the summary
  // paragraph it re-worded — the card shows only the option lists now,
  // and the options are grounded in the lecture, not the evaluations.)
  const evaluationsRef = useRef<LectureStudentEvaluation[] | undefined>(undefined);
  evaluationsRef.current = studentEvaluations;
  // Regenerate («إعادة بناء الهومورك», Abdo 2026-12-18): loading state
  // + double-tap guard; always cleared in finally (success / error /
  // empty). lastApplied* = the exact combined text the picker last
  // wrote into each report field, so pruning after regeneration only
  // rewrites a field the teacher has not edited by hand.
  const [regenerating, setRegenerating] = useState(false);
  const regeneratingRef = useRef(false);
  const lastAppliedTitleRef = useRef<string | null>(null);
  const lastAppliedHomeworkRef = useRef<string | null>(null);
  const currentFieldTextsRef = useRef<{ title?: string; homework?: string }>({});
  currentFieldTextsRef.current = {
    title: currentLectureTitleText,
    homework: currentLectureHomeworkText
  };

  // Retry cadence while the report stays open and Grain has no recording
  // for this lesson yet (e.g. Grain is still processing it). Stops after
  // ~30 minutes of retries.
  const RETRY_INTERVAL_MS = 2 * 60 * 1000;
  const MAX_RETRIES = 15;

  // Automatic fetch + analysis when the report opens for this lesson, plus
  // live refresh: when Grain has no recording yet, re-check every 2 minutes
  // until one appears, then fill the recording link and the title options
  // automatically.
  // P3-50 (2026-12-15): depend on the cancelled flag, not just the id —
  // un-cancelling the lesson in place (same id, report still open) must
  // re-run the fetch instead of leaving the picker stuck on 'loading'.
  const isCancelledLesson = normalizeModeToken(selectedLesson.status) === 'cancelled'; // Round30
  useEffect(() => {
    // Cancelled lessons never happened: never search Grain for a recording.
    if (isCancelledLesson) {
      ranForLessonRef.current = null;
      return;
    }
    if (ranForLessonRef.current === selectedLesson.id) return;
    ranForLessonRef.current = selectedLesson.id;
    retryCountRef.current = 0;
    hasReadyDraftRef.current = false;
    setDraft(null);
    setSummaryRetryDone(false);
    let cancelled = false;
    // P1-N1: abort the in-flight Grain sync/draft when the report closes or
    // the lesson changes, so a hung request cannot update a dead report.
    const abortController = new AbortController();

    // Write the matched recording's URL into the report's link field, but
    // ONLY when the field is still empty — never overwrite a link the
    // teacher typed manually. The part-2 slot comes from the sync result's
    // lessonPatches when present (the sync already detects part 1 / part 2
    // pairs), otherwise from the matched recording itself.
    const fillRecordingLink = (
      rec: GrainDiscoveredRecording,
      patch?: Partial<Lesson>,
      paired?: GrainDiscoveredRecording | null
    ): { part2Url?: string } => {
      const cur = currentLinksRef.current;
      const { part1Url, part2Url } = resolveGrainPartLinkUrls({
        matched: rec,
        paired,
        patch,
        grainMetaPart2Url: selectedLesson.grainMeta?.recordingUrlPart2
      });
      const links: { recordingLink?: string; recordingLink2?: string } = {};
      if (part1Url && !(cur.link || '').trim()) links.recordingLink = part1Url;
      if (part2Url && !(cur.link2 || '').trim()) links.recordingLink2 = part2Url;
      if (Object.keys(links).length > 0) {
        onRecordingLinkFound?.(links);
        // Persist on the lesson too (idempotent with what the sync already
        // applied via lessonPatches).
        onUpdateLesson?.(selectedLesson.id, links);
      }
      return { part2Url };
    };

    type AttemptOutcome = 'found' | 'not-found' | 'draft-not-ready' | 'sync-error' | 'part2-pending' | 'error';
    const runAttempt = async (forceFresh: boolean): Promise<AttemptOutcome> => {
      setStatus('loading');
      setErrorMessage(null);
      const meta = loadGrainIntegrationMeta();
      if (!meta.connected) {
        if (!cancelled) setStatus('not-connected');
        // Retry on the normal cadence: connecting Grain in Settings
        // while the report stays open must recover without reopening.
        return 'sync-error';
      }
      try {
        // P1-N1: do not re-fetch when the last successful Grain sync was
        // recent (5 min) — the locally cached recordings are fresh enough.
        // Retries bypass this guard: they must actually re-fetch, otherwise
        // a recording that finished processing on Grain would never appear.
        const lastSyncMs = Date.parse(meta.lastSuccessfulSyncAt || '');
        const syncIsRecent =
          !forceFresh && Number.isFinite(lastSyncMs) && Date.now() - lastSyncMs < 5 * 60 * 1000;
        const cachedRecordings = syncIsRecent ? loadDiscoveredGrainRecordings() : null;
        // A recent sync that does NOT contain this lesson must not delay
        // recognition by a retry cycle (sync during the lesson, report
        // opened right after): fetch fresh immediately in that case.
        const useCache =
          cachedRecordings !== null &&
          Boolean(findTrustedGrainRecordingForLesson(cachedRecordings, selectedLesson));
        const result = useCache
          ? {
              success: true as const,
              recordings: cachedRecordings,
              newCount: 0,
              lessonPatches: undefined as Record<string, Partial<Lesson>> | undefined
            }
          : await syncGrainRecordingsIncrementally({
              lessons,
              groups,
              students,
              onUpdateLesson,
              signal: abortController.signal
            });
        if (cancelled) return 'error';
        if (!result.success) {
          setErrorMessage(
            result.error ||
              _t(
                'تعذر جلب التسجيلات من Grain. تأكد من إعداد مفتاح الربط في الإعدادات.',
                'Could not fetch recordings from Grain. Verify your Personal API Token in Settings.',
                'Aufnahmen konnten nicht abgerufen werden. Bitte Token in den Einstellungen prüfen.'
              )
          );
          setStatus('error');
          // A transient sync failure (network / rate limit) must not end
          // the auto-check while the report stays open — retry on the
          // same 2-minute cadence as a not-yet-ready recording.
          return 'sync-error';
        }
        const recs = result.recordings;
        // Only trust identifier-backed matches: an already-linked recording,
        // an automatically matched one, or a strong match (>= 75). A weak
        // suggestion (needs_confirmation / suggested_match) or a bare
        // date/time fallback must never supply titles — a recording from
        // another lesson (same day, close in time) would otherwise leak its
        // content into this lesson's report. With no trusted match the picker
        // shows the existing "recording hasn't arrived yet" state and retries
        // every 2 minutes until the real recording appears.
        const matched = findTrustedGrainRecordingForLesson(recs, selectedLesson);
        if (!matched) {
          return 'not-found';
        }
        const otherParts = findAllPairedGrainRecordings(recs, matched, selectedLesson);
        const paired = otherParts[0];
        // Fill the recording link now, before draft generation — so the link
        // lands in the report even if generating the draft fails.
        const { part2Url } = fillRecordingLink(
          matched,
          result.lessonPatches?.[selectedLesson.id],
          paired
        );
        // Part 2 may land minutes after Part 1: if this is a long lesson
        // and no Part 2 link is known yet, keep re-checking (bounded)
        // instead of stopping at the first recognition. P2-34: "known"
        // means an actual URL in the field (typed, or just filled from
        // the patch / matched / paired recording) — a bare
        // pairedRecordingId or detected slot suppressed retries while
        // link 2 stayed empty and parents got part 1 only.
        const part2Known = Boolean(currentLinksRef.current.link2?.trim() || part2Url);
        const part2Pending = isGrainPart2PossiblyPending({
          lessonDurationMinutes: selectedLesson.durationMinutes,
          recordingDurationMinutes: matched.durationMinutes,
          part2Known,
          lessonStartMs: grainLessonStartMs(selectedLesson),
          recordingStartMs: parseRecordingStartMs(matched.startDatetime) || null
        });
        // Card cache (Abdo 2026-12-17): a COMPLETE cached card for this
        // exact lesson + recording set is served as-is — no Grain
        // detail/transcript fetch, no AI call. An incomplete entry
        // (part 2 was pending when it was generated) does NOT stop
        // this attempt: regenerating is how part 2 gets discovered.
        // The key deliberately excludes student evaluations: the
        // options are grounded in the lecture, and keying on
        // evaluations would refetch on every reopen after he saves
        // them — the exact refetch this cache exists to kill.
        const cardRecordingIds = [matched.id, ...otherParts.map((r) => r.id)];
        const cachedCard = getCachedGrainCard(selectedLesson.id, cardRecordingIds);
        if (cachedCard?.complete) {
          setDraft(grainCardCacheEntryToDraft(cachedCard));
          hasReadyDraftRef.current = true;
          setStatus('ready');
          return 'found';
        }
        const res = await generateEducationalDraftForRecording(matched, {
          lesson: selectedLesson,
          students,
          includeTranscriptAnalysis: true,
          pairedRecording: paired || null,
          additionalRecordings: otherParts.slice(1),
          // The teacher's evaluations as they stand right now (usually
          // none on a fresh report).
          studentEvaluations: evaluationsRef.current,
          signal: abortController.signal
        });
        if (cancelled) return 'error';
        if (!res.success || !res.draft) {
          setErrorMessage(
            res.error ||
              _t(
                'تعذر استخراج المسودة التعليمية من التسجيل.',
                'Could not generate educational draft from recording.',
                'Entwurf konnte nicht erstellt werden.'
              )
          );
          setStatus('error');
          // Transient draft failure: keep retrying while report is open.
          return 'sync-error';
        }
        // The recording matched but Grain's AI summary may not be ready yet:
        // the draft then collapses to bare metadata and must not supply a
        // lecture summary. Keep retrying the draft until the summary
        // arrives.
        if (!isDraftSummaryReady(res.draft, matched.title)) {
          if (!cancelled) setStatus('summary-not-ready');
          return 'draft-not-ready';
        }
        // Review18 #38: never replace a ready draft with a
        // not-yet-composed retry draft (that emptied the options).
        // FIX165-I P2-2: same for a composed summary with zero title
        // AND zero homework options.
        const resHasOptions =
          (res.draft.lectureTitleOptionsDe?.length ??
            res.draft.composedSummary?.titlesDe?.length ??
            0) > 0 ||
          (res.draft.lectureHomeworkOptionsAr?.length ??
            res.draft.composedSummary?.homeworkOptionsAr?.length ??
            0) > 0;
        if ((res.draft.composedSummary && resHasOptions) || !hasReadyDraftRef.current) {
          setDraft(res.draft);
        }
        if (res.draft.composedSummary) hasReadyDraftRef.current = true;
        // The draft is backed by a real lecture, but the AI summary call
        // itself failed (quota / App Check / offline / invalid output):
        // the composer returns null instead of a synthesised text, so
        // keep retrying on the same cadence instead of showing an empty
        // card as if the lecture had nothing to say.
        if (!res.draft.composedSummary) {
          if (!cancelled) setStatus('summary-not-ready');
          return 'draft-not-ready';
        }
        // Cache the card options for the next reopen (tiny, bounded —
        // see grainCardCache). Complete only when no part-2 material
        // is outstanding: part 2 still undiscovered, a part-2 link
        // known but its recording not in hand (its homework would be
        // missing), or the paired part's summary/transcript not ready
        // all keep the entry incomplete so a reopen re-checks Grain
        // instead of freezing a half-lesson card.
        // FIX165-I P2-1: a KNOWN part-2 link whose recording is not
        // in hand is missing material regardless of the 3h possibly-
        // pending cap (the cap only ends *possible* part 2s). A
        // truncated sync likewise never freezes a complete card.
        const knownPart2Missing =
          part2Known && Boolean(part2Url) && part2Url !== matched.recordingUrl;
        const syncTruncated = (result as { truncated?: boolean }).truncated === true;
        const part2MaterialMissing =
          otherParts.length === 0 && (part2Pending || knownPart2Missing);
        putCachedGrainCard({
          lessonId: selectedLesson.id,
          recordingIds: cardRecordingIds,
          draft: res.draft,
          complete: !part2MaterialMissing && !syncTruncated && res.pairedMaterialReady !== false
        });
        setStatus('ready');
        return part2Pending || syncTruncated || res.pairedMaterialReady === false
          ? 'part2-pending'
          : 'found';
      } catch (err: any) {
        if (!cancelled) {
          setErrorMessage(
            err?.message ||
              _t(
                'تعذر جلب عنوان الحصة من Grain.',
                'Could not fetch the lesson title from Grain.',
                'Titel konnte nicht von Grain geladen werden.'
              )
          );
          setStatus('error');
        }
        return 'error';
      }
    };

    const scheduleRetry = (lastOutcome: 'not-found' | 'draft-not-ready' | 'sync-error' | 'part2-pending') => {
      if (cancelled) return;
      if (retryCountRef.current >= MAX_RETRIES) {
        if (lastOutcome === 'draft-not-ready') {
          if (!cancelled) setSummaryRetryDone(true);
          if (!cancelled) setStatus('summary-not-ready');
        } else if (lastOutcome === 'not-found' && !cancelled) {
          setStatus('no-recording');
        }
        return;
      }
      retryCountRef.current += 1;
      if (!cancelled && lastOutcome !== 'sync-error' && lastOutcome !== 'part2-pending') {
        setStatus(lastOutcome === 'draft-not-ready' ? 'summary-not-ready' : 'waiting');
      }
      retryTimerRef.current = setTimeout(async () => {
        if (cancelled) return;
        const outcome = await runAttempt(true);
        if (
          !cancelled &&
          (outcome === 'not-found' || outcome === 'draft-not-ready' || outcome === 'sync-error' || outcome === 'part2-pending')
        ) {
          scheduleRetry(outcome);
        }
      }, RETRY_INTERVAL_MS);
    };

    // Card cache first (Abdo 2026-12-17): resolve the trusted
    // recording from the LOCALLY stored discovered list (no network)
    // and serve a cached card for that exact lesson + recording set
    // before any Grain sync. A complete hit skips the sync, the
    // detail/transcript fetch and the AI call entirely — reopening
    // the report is instant and free. An incomplete hit (part 2 was
    // pending) renders instantly too, but the normal attempt still
    // runs underneath to hunt for part 2. The trusted-match rules are
    // unchanged: no identifier-backed local match, no cache serve.
    let servedCompleteFromCache = false;
    try {
      const localRecs = loadDiscoveredGrainRecordings();
      const localMatched = findTrustedGrainRecordingForLesson(localRecs, selectedLesson);
      if (localMatched) {
        const localOtherParts = findAllPairedGrainRecordings(
          localRecs,
          localMatched,
          selectedLesson
        );
        const localPaired = localOtherParts[0];
        const localCard = getCachedGrainCard(selectedLesson.id, [
          localMatched.id,
          ...localOtherParts.map((r) => r.id)
        ]);
        if (localCard) {
          fillRecordingLink(localMatched, undefined, localPaired);
          setDraft(grainCardCacheEntryToDraft(localCard));
          hasReadyDraftRef.current = true;
          setStatus('ready');
          // FIX165-I P2-1: a known part-2 link with no part-2
          // recording in hand must not serve a frozen complete card.
          const knownLink2 = currentLinksRef.current.link2?.trim();
          servedCompleteFromCache =
            localCard.complete &&
            !(
              localOtherParts.length === 0 &&
              knownLink2 &&
              knownLink2 !== localMatched.recordingUrl
            );
        }
      }
    } catch {
      // Cache is an optimization only — any failure falls through to
      // the normal Grain fetch below.
    }
    if (servedCompleteFromCache) {
      return () => {
        cancelled = true;
        abortController.abort();
        if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      };
    }

    (async () => {
      const outcome = await runAttempt(false);
      if (
        !cancelled &&
        (outcome === 'not-found' || outcome === 'draft-not-ready' || outcome === 'sync-error' || outcome === 'part2-pending')
      ) {
        scheduleRetry(outcome);
      }
    })();

    return () => {
      cancelled = true;
      abortController.abort();
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLesson.id, isCancelledLesson]);

  // German title picker (Abdo 2026-12-11 17:02 EET; multi-select
  // 2026-12-12): tapping title options toggles them; the selected
  // titles combine (option order, ' + ') into "Behandelter Stoff" —
  // no long summary text, no homework line, homework field untouched.
  // Nothing is ever applied without a tap.
  const composed = draft?.composedSummary ?? null;
  const titleOptions = draft?.lectureTitleOptionsDe ?? [];
  const homeworkOptions = draft?.lectureHomeworkOptionsAr ?? [];
  // Keyed by recording + the OPTIONS THEMSELVES, not generatedAt: the
  // draft regenerates on every retry (part-2 pending, summary retry),
  // and a fresh generatedAt used to clear the teacher's selections in
  // the UI while the report field kept the combined text — UI and
  // report disagreed. Same options => selections survive regeneration.
  const composedKey =
    composed && draft
      ? `${draft.recordingId}::${titleOptions.join('\u0001')}::${homeworkOptions.join('\u0001')}`
      : null;
  // When the options genuinely change (e.g. part 2 landed), keep the
  // selections that still exist and re-apply the combined remainder to
  // the report so UI and report can never disagree. Only syncs when a
  // previously selected option disappeared — a first draft or an
  // unchanged option list never touches the report field.
  useEffect(() => {
    if (selectionDraftKeyRef.current === composedKey) return;
    const hadPreviousDraft = selectionDraftKeyRef.current !== null;
    selectionDraftKeyRef.current = composedKey;
    if (!composedKey) {
      // No draft (lesson changed / still loading): selections belong to
      // the old draft — clear them locally, report field untouched.
      if (selectedTitles.length > 0) setSelectedTitles([]);
      if (selectedHomework.length > 0) setSelectedHomework([]);
      return;
    }
    if (!hadPreviousDraft) return;
    const keptTitles = pruneGrainSelections(selectedTitles, titleOptions);
    const keptHomework = pruneGrainSelections(selectedHomework, homeworkOptions);
    if (keptTitles.length !== selectedTitles.length) {
      setSelectedTitles(keptTitles);
      // Rewrite the field only if it still holds what the picker last
      // applied — hand-edited report text is never overwritten.
      if (
        shouldReapplyPrunedSelection(
          currentFieldTextsRef.current.title,
          lastAppliedTitleRef.current
        )
      ) {
        const combined = combineLectureTitleSelection(titleOptions, keptTitles);
        lastAppliedTitleRef.current = combined;
        onApplyLectureTitle?.(combined);
      }
    }
    if (keptHomework.length !== selectedHomework.length) {
      setSelectedHomework(keptHomework);
      if (
        shouldReapplyPrunedSelection(
          currentFieldTextsRef.current.homework,
          lastAppliedHomeworkRef.current
        )
      ) {
        const combined = combineLectureHomeworkSelection(homeworkOptions, keptHomework);
        lastAppliedHomeworkRef.current = combined;
        onApplyLectureHomework?.(combined);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [composedKey]);
  const handleToggleLectureTitle = (title: string) => {
    if (!composedKey || !onApplyLectureTitle) return;
    const next = selectedTitles.includes(title)
      ? selectedTitles.filter((t) => t !== title)
      : [...selectedTitles, title];
    setSelectedTitles(next);
    const combined = combineLectureTitleSelection(titleOptions, next);
    lastAppliedTitleRef.current = combined;
    onApplyLectureTitle(combined);
  };

  // Homework picker (Abdo 2026-12-11 19:40 EET; multi-select
  // 2026-12-12): tapping homework options toggles them; the selected
  // items combine (option order, '؛ ') into "Nächste Hausaufgabe" —
  // no long summary text, no invented homework, the explanation field
  // untouched. When the lecture assigned no homework there are no
  // options at all — the honest line below says so and the field
  // stays exactly as it was.
  const handleToggleLectureHomework = (homework: string) => {
    if (!composedKey || !onApplyLectureHomework) return;
    const next = selectedHomework.includes(homework)
      ? selectedHomework.filter((h) => h !== homework)
      : [...selectedHomework, homework];
    setSelectedHomework(next);
    const combined = combineLectureHomeworkSelection(homeworkOptions, next);
    lastAppliedHomeworkRef.current = combined;
    onApplyLectureHomework(combined);
  };

  // Regenerate («إعادة بناء الهومورك», Abdo 2026-12-18): sometimes the
  // options were built from the first recording part only (part 2 had
  // not landed / was not paired yet, or a complete part-1-only card
  // was cached). One tap re-syncs Grain fresh, collects ALL parts of
  // the lesson, re-runs the single AI extraction bypassing both
  // caches, and replaces the cached card. Failure/empty keeps the old
  // options; selections that survive stay selected (pruning effect
  // above), hand-edited report text is never overwritten.
  const handleRegenerate = async () => {
    if (regeneratingRef.current) return;
    regeneratingRef.current = true;
    setRegenerating(true);
    try {
      const meta = loadGrainIntegrationMeta();
      if (!meta.connected) {
        triggerToast?.(
          _t(
            'Grain غير متصل — مقدرتش أعيد بناء الهومورك.',
            'Grain is not connected — could not rebuild the homework.',
            'Grain ist nicht verbunden — Hausaufgabe konnte nicht neu erstellt werden.'
          )
        );
        return;
      }
      const outcome = await regenerateGrainCardOptions({
        lesson: selectedLesson,
        syncRecordings: async () => {
          const result = await syncGrainRecordingsIncrementally({
            lessons,
            groups,
            students,
            onUpdateLesson
          });
          if (!result.success) {
            throw new Error(
              result.error ||
                _t(
                  'تعذر جلب التسجيلات من Grain.',
                  'Could not fetch recordings from Grain.',
                  'Aufnahmen konnten nicht von Grain geladen werden.'
                )
            );
          }
          return { recordings: result.recordings, truncated: (result as { truncated?: boolean }).truncated === true };
        },
        generateDraft: (matched, otherParts) =>
          generateEducationalDraftForRecording(matched, {
            lesson: selectedLesson,
            students,
            includeTranscriptAnalysis: true,
            pairedRecording: otherParts[0] || null,
            additionalRecordings: otherParts.slice(1),
            studentEvaluations: evaluationsRef.current,
            forceRegenerate: true
          }),
        cacheCard: (recordingIds, regeneratedDraft, complete) => {
          putCachedGrainCard({
            lessonId: selectedLesson.id,
            recordingIds,
            draft: regeneratedDraft,
            complete
          });
        },
        // FIX165-I P2-1: known link2 + no part-2 recording in hand is
        // outstanding regardless of the 3h cap.
        partMayBeOutstanding: (matched, otherParts) => {
          if (otherParts.length > 0) return false;
          const knownLink2 = currentLinksRef.current.link2?.trim();
          if (knownLink2 && knownLink2 !== matched.recordingUrl) return true;
          return isGrainPart2PossiblyPending({
            lessonDurationMinutes: selectedLesson.durationMinutes,
            recordingDurationMinutes: matched.durationMinutes,
            part2Known: false,
            lessonStartMs: grainLessonStartMs(selectedLesson),
            recordingStartMs: parseRecordingStartMs(matched.startDatetime) || null
          });
        }
      });
      if (outcome.kind === 'success') {
        setDraft(outcome.draft);
        hasReadyDraftRef.current = true;
        setStatus('ready');
        triggerToast?.(
          outcome.complete
            ? _t(
                'اتعاد بناء الهومورك من كل أجزاء التسجيل ✅',
                'Homework rebuilt from all recording parts ✅',
                'Hausaufgabe aus allen Aufnahmeteilen neu erstellt ✅'
              )
            : _t(
                'اتعاد بناء الهومورك من الأجزاء المتاحة — ممكن يكون فيه جزء لسه ما وصلش، جرّب تاني بعد شوية.',
                'Homework rebuilt from the available parts — a part may still be missing, try again later.',
                'Hausaufgabe aus den verfügbaren Teilen neu erstellt — ein Teil kann noch fehlen, bitte später erneut versuchen.'
              )
        );
      } else if (outcome.kind === 'no-recording') {
        triggerToast?.(
          _t(
            'مفيش تسجيل مطابق للحصة دي في Grain — الخيارات الحالية زي ما هي.',
            'No matching recording in Grain — current options kept.',
            'Keine passende Aufnahme in Grain — aktuelle Optionen bleiben.'
          )
        );
      } else if (outcome.kind === 'empty') {
        triggerToast?.(
          _t(
            'الملخص لسه متجهزش على Grain — الخيارات الحالية زي ما هي.',
            'Summary not ready on Grain yet — current options kept.',
            'Zusammenfassung in Grain noch nicht fertig — aktuelle Optionen bleiben.'
          )
        );
      } else {
        triggerToast?.(
          outcome.message ||
            _t(
              'تعذرت إعادة بناء الهومورك — الخيارات الحالية زي ما هي.',
              'Could not rebuild the homework — current options kept.',
              'Hausaufgabe konnte nicht neu erstellt werden — aktuelle Optionen bleiben.'
            )
        );
      }
    } finally {
      regeneratingRef.current = false;
      setRegenerating(false);
    }
  };

  return (
    <div className="rounded-xl border border-primary/30 bg-primary-soft p-2.5 space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
        <span className="text-[11px] font-black text-text-main">
          {_t('العنوان والواجب', 'Title & homework', 'Titel & Hausaufgabe')}
        </span>
      </div>

      {status === 'loading' && (
        <p className="text-[11px] text-text-muted font-medium flex items-center gap-1.5">
          <RefreshCw className="w-3 h-3 animate-spin" />
          {_t('جاري جلب تسجيل الحصة وتحليله من Grain...', 'Fetching & analyzing the lesson recording from Grain...', 'Aufnahme wird von Grain geladen & analysiert...')}
        </p>
      )}

      {status === 'not-connected' && (
        <p className="text-[11px] text-text-muted font-medium">
          {_t('Grain غير متصل.', 'Grain is not connected.', 'Grain ist nicht verbunden.')}
        </p>
      )}

      {status === 'no-recording' && (
        <p className="text-[11px] text-text-muted font-medium">
          {_t('مفيش تسجيل مطابق للحصة دي في Grain.', 'No matching recording for this lesson in Grain.', 'Keine passende Aufnahme für diese Stunde in Grain.')}
        </p>
      )}

      {status === 'waiting' && (
        <p className="text-[11px] text-text-muted font-medium flex items-center gap-1.5">
          <RefreshCw className="w-3 h-3 animate-spin" />
          {_t('لسه التسجيل متجهزش على Grain — هعيد المحاولة تلقائياً كل دقيقتين.', 'Recording not ready on Grain yet — retrying automatically every 2 minutes.', 'Aufnahme in Grain noch nicht fertig — automatischer erneuter Versuch alle 2 Minuten.')}
        </p>
      )}

      {status === 'summary-not-ready' && (
        <p className="text-[11px] text-text-muted font-medium flex items-center gap-1.5">
          {!summaryRetryDone && <RefreshCw className="w-3 h-3 animate-spin" />}
          {_t(
            summaryRetryDone
              ? 'الملخص لسه متجهزش على Grain — جرّب تفتح التقرير تاني بعد شوية.'
              : 'الملخص لسه متجهزش على Grain — هيظهر هنا أول ما يجهز. هعيد المحاولة تلقائياً كل دقيقتين.',
            summaryRetryDone
              ? 'The summary is not ready on Grain yet — try reopening the report in a bit.'
              : 'The summary is not ready on Grain yet — it will appear here as soon as it is ready. Retrying automatically every 2 minutes.',
            summaryRetryDone
              ? 'Die Zusammenfassung ist in Grain noch nicht fertig — bitte den Bericht später erneut öffnen.'
              : 'Die Zusammenfassung ist in Grain noch nicht fertig — sie erscheint hier, sobald sie fertig ist. Automatischer erneuter Versuch alle 2 Minuten.'
          )}
        </p>
      )}

      {status === 'error' && !composed && (
        <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300 flex items-start gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </p>
      )}

      {/* AI lecture options (2026-12-11 rebuild; homework picker +
          card declutter 2026-12-11 19:40 EET): the card shows ONLY the
          tap options from the SAME single Gemini call that read the
          WHOLE Grain lecture — German title options for "Behandelter
          Stoff" and Arabic homework options for "Nächste Hausaufgabe".
          The long summary paragraph (title + Arabic explanation +
          "Hausaufgabe: ..." line) is NO LONGER RENDERED here at all —
          Abdo wants the card clean. Tapping a title writes ONLY that
          title into the explanation field; tapping a homework writes
          ONLY that homework into the homework field. When the lecture
          assigned no homework there are NO homework options — the
          honest line below says so and the field stays untouched. */}
      {shouldShowGrainTitleOptions(status, Boolean(composed)) && composed && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-2.5 space-y-1.5">
          {/* Regenerate (Abdo 2026-12-18): rebuild titles/homework from
              ALL recording parts when they were built from part 1 only. */}
          <button
            type="button"
            onClick={handleRegenerate}
            disabled={regenerating}
            aria-disabled={regenerating}
            aria-busy={regenerating}
            aria-label={_t('إعادة بناء الهومورك', 'Rebuild homework', 'Hausaufgabe neu erstellen')}
            className="w-full min-h-[44px] px-2.5 py-1.5 rounded-lg border border-emerald-500/60 bg-surface hover:bg-surface-hover text-emerald-700 dark:text-emerald-300 text-[11px] font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60 disabled:cursor-wait"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${regenerating ? 'animate-spin' : ''}`} />
            <span>
              {regenerating
                ? _t('جاري إعادة بناء الهومورك من كل أجزاء التسجيل...', 'Rebuilding homework from all recording parts...', 'Hausaufgabe wird aus allen Aufnahmeteilen neu erstellt...')
                : _t('إعادة بناء الهومورك', 'Rebuild homework', 'Hausaufgabe neu erstellen')}
            </span>
          </button>
          {/* German title options (Abdo 2026-12-11 17:02 EET): short
              German titles for what was explained — tap one and ONLY that
              title goes into "Behandelter Stoff". No options when the AI
              returned none usable; the title then stays manual. */}
          {onApplyLectureTitle && titleOptions.length > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] font-black text-emerald-700 dark:text-emerald-300">
                {_t('العنوان:', 'Title:', 'Titel:')}
              </p>
              {titleOptions.map((title) => {
                const applied = selectedTitles.includes(title);
                return (
                  <button
                    key={title}
                    type="button"
                    onClick={() => handleToggleLectureTitle(title)}
                    aria-pressed={applied}
                    className={`w-full min-h-[44px] px-2.5 py-1.5 rounded-lg border text-text-main text-[11px] font-bold transition-all cursor-pointer flex items-center justify-start gap-1.5 text-left ${applied ? 'bg-emerald-500/15 border-emerald-500' : 'bg-surface hover:bg-surface-hover border-emerald-500/40'}`}
                  >
                    {applied ? (
                      <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                    )}
                    <span>{title}</span>
                  </button>
                );
              })}
            </div>
          )}
          {/* Arabic homework options (Abdo 2026-12-11 19:40 EET): one
              short option per homework actually assigned in the lecture
              — tap one and ONLY that homework goes into "Nächste
              Hausaufgabe". No options when the lecture assigned none:
              the honest line below, field untouched, never invented. */}
          {onApplyLectureHomework && (
            <div className="space-y-1">
              <p className="text-[11px] font-black text-emerald-700 dark:text-emerald-300">
                {_t('الواجب التالي — اختر واحداً أو أكثر:', 'Next homework — pick one or more:', 'Nächste Hausaufgabe — eine oder mehrere auswählen:')}
              </p>
              {homeworkOptions.length > 0 ? (
                homeworkOptions.map((homework) => {
                  const applied = selectedHomework.includes(homework);
                  return (
                    <button
                      key={homework}
                      type="button"
                      onClick={() => handleToggleLectureHomework(homework)}
                        aria-pressed={applied}
                    className={`w-full min-h-[44px] px-2.5 py-1.5 rounded-lg border text-text-main text-[11px] font-bold transition-all cursor-pointer flex items-center justify-start gap-1.5 text-left ${applied ? 'bg-emerald-500/15 border-emerald-500' : 'bg-surface hover:bg-surface-hover border-emerald-500/40'}`}
                    >
                      {applied ? (
                        <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                      )}
                      <span>{homework}</span>
                    </button>
                  );
                })
              ) : (
                <p className="text-[11px] text-text-muted leading-relaxed">
                  {_t('لم يُذكر واجب في المحاضرة.', 'No homework was assigned in the lecture.', 'In der Stunde wurde keine Hausaufgabe gestellt.')}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
