/**
 * Grain -> YouTube recording mirrors (2026-12-05).
 *
 * The scheduled GitHub Actions job downloads each new Grain recording,
 * uploads it to Abdo's YouTube channel as Unlisted, and writes one
 * document per recording into Firestore `recording_mirrors/{grainId}`:
 *   { ownerUid, grainRecordingId, youtubeVideoId, youtubeUrl, title,
 *     startDatetime, durationSeconds, mediaType, status, createdAt, updatedAt }
 * The script writes through the Firebase Admin SDK; the client NEVER
 * writes this collection (see firestore.rules — owner-only get-by-id,
 * no client writes).
 *
 * This module is the single place that knows how to read a mirror and
 * how to swap a Grain URL for its YouTube URL. Every reader — the
 * portal snapshot publisher, the parent report, the recordings library
 * page, and the republish trigger — goes through here so the swap rule
 * stays identical everywhere:
 *   - mirror present with status === 'complete' -> use the YouTube URL.
 *     The script writes 'uploaded' right after the insert and upgrades
 *     to 'complete' only after processing AND playlisting succeed, so
 *     'uploaded' / 'processing' / 'failed' / missing all mean "no mirror
 *     yet" — an 'uploaded' video may not be watchable yet and may not
 *     be in its playlist, so it must never replace the Grain link;
 *   - otherwise -> keep the Grain URL (fallback, never a broken link);
 *   - a URL the teacher already pasted as YouTube is never overwritten;
 *   - a Grain URL that is NOT this slot's stored Grain recording is
 *     never swapped (the mirror belongs to the recording id, not to
 *     whatever text happens to sit in the field).
 *
 * No listeners, no polling: every read is a one-shot getDoc per Grain
 * recording id, capped by the caller. No Firebase import at module
 * top level on purpose — the pure resolver is imported by grainService
 * too, and the Firestore read is loaded lazily (dynamic import) only
 * when a caller actually reads mirrors, so importing this module never
 * pulls the Firebase SDK into a pure-logic consumer.
 */

export interface RecordingMirror {
  grainRecordingId: string;
  youtubeVideoId?: string;
  youtubeUrl: string;
  title?: string;
  startDatetime?: string;
  durationSeconds?: number;
  mediaType?: string;
  status?: string;
}

/** A mirror is usable only when the script finished it: status ===
 * 'complete' (processing done AND playlisted) plus a real YouTube
 * watch URL. 'uploaded' means the insert succeeded but processing /
 * playlisting may still be pending — the video may not be watchable
 * yet — so it counts as "no mirror yet", exactly like 'processing',
 * 'failed', or a missing status. */
export function isCompleteRecordingMirror(data: unknown): data is RecordingMirror {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  if (typeof d.status !== 'string' || d.status.trim() !== 'complete') return false;
  const url = typeof d.youtubeUrl === 'string' ? d.youtubeUrl.trim() : '';
  if (!url || !/^https:\/\//i.test(url)) return false;
  if (!isYouTubeWatchUrl(url)) return false;
  return true;
}

export function parseRecordingMirrorDoc(
  grainRecordingId: string,
  data: unknown
): RecordingMirror | null {
  if (!isCompleteRecordingMirror(data)) return null;
  const d = data as unknown as Record<string, unknown>;
  return {
    grainRecordingId,
    ...(typeof d.youtubeVideoId === 'string' && d.youtubeVideoId.trim()
      ? { youtubeVideoId: d.youtubeVideoId.trim() }
      : {}),
    youtubeUrl: (d.youtubeUrl as string).trim(),
    ...(typeof d.title === 'string' && d.title.trim() ? { title: d.title.trim() } : {}),
    ...(typeof d.startDatetime === 'string' ? { startDatetime: d.startDatetime } : {}),
    ...(typeof d.durationSeconds === 'number' ? { durationSeconds: d.durationSeconds } : {}),
    ...(typeof d.mediaType === 'string' ? { mediaType: d.mediaType } : {}),
    ...(typeof d.status === 'string' ? { status: d.status } : {})
  };
}

/** True for https youtube.com / youtu.be watch URLs (any subdomain). */
export function isYouTubeWatchUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    return (
      host === 'youtu.be' ||
      host.endsWith('.youtu.be') ||
      host === 'youtube.com' ||
      host.endsWith('.youtube.com')
    );
  } catch {
    return false;
  }
}

/**
 * Narrow host check for Grain recording pages. The canonical classifier
 * is isGrainRecordingUrl in grainService (it also rejects API paths,
 * transcripts and raw files); this host-only check is just the guard
 * used when a lesson has no stored Grain URL to compare against, so a
 * non-Grain link is never swapped for a mirror.
 */
export function isGrainHostUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    if (host === 'api.grain.com' || host === 'api.grain.co') return false;
    return (
      host === 'grain.com' ||
      host.endsWith('.grain.com') ||
      host === 'grain.co' ||
      host.endsWith('.grain.co')
    );
  } catch {
    return false;
  }
}

/**
 * Minimal lesson shape the swap needs (structural — Lesson satisfies it).
 * recordingLink(2) live on the lesson AND on its report; grainMeta holds
 * the matched Grain recording ids (part 1: recordingId, part 2:
 * recordingIdPart2 — both are stored by the matcher, see grainService).
 */
export interface LessonRecordingLinkSource {
  recordingLink?: string | null;
  recordingLink2?: string | null;
  report?: {
    recordingLink?: string | null;
    recordingLink2?: string | null;
  } | null;
  grainMeta?: {
    recordingId?: string | null;
    recordingUrl?: string | null;
    recordingIdPart2?: string | null;
    recordingUrlPart2?: string | null;
  } | null;
}

/**
 * Which Grain recording id backs the URL the portal/report would show
 * for this lesson — same precedence as the snapshot publisher:
 * report.recordingLink -> report.recordingLink2 -> lesson.recordingLink.
 * (lesson.recordingLink2 is never consulted by the publisher, so it is
 * not consulted here either.) Returns null when the chosen slot has no
 * stored Grain id — then no mirror can apply and the URL stays as-is.
 */
export function getLessonSnapshotRecordingGrainId(
  lesson: LessonRecordingLinkSource | null | undefined
): { grainRecordingId: string; grainRecordingUrl: string; slot: 'part1' | 'part2' } | null {
  if (!lesson) return null;
  const reportLink1 = String(lesson.report?.recordingLink || '').trim();
  const reportLink2 = String(lesson.report?.recordingLink2 || '').trim();
  const lessonLink1 = String(lesson.recordingLink || '').trim();
  if (reportLink1) {
    const id = String(lesson.grainMeta?.recordingId || '').trim();
    if (!id) return null;
    return {
      grainRecordingId: id,
      grainRecordingUrl: String(lesson.grainMeta?.recordingUrl || '').trim(),
      slot: 'part1'
    };
  }
  if (reportLink2) {
    const id = String(lesson.grainMeta?.recordingIdPart2 || '').trim();
    if (!id) return null;
    return {
      grainRecordingId: id,
      grainRecordingUrl: String(lesson.grainMeta?.recordingUrlPart2 || '').trim(),
      slot: 'part2'
    };
  }
  if (lessonLink1) {
    const id = String(lesson.grainMeta?.recordingId || '').trim();
    if (!id) return null;
    return {
      grainRecordingId: id,
      grainRecordingUrl: String(lesson.grainMeta?.recordingUrl || '').trim(),
      slot: 'part1'
    };
  }
  return null;
}

/**
 * Pure swap: YouTube URL when a complete mirror exists for this slot's
 * Grain recording, otherwise the current URL unchanged (Grain fallback).
 * Never throws, never returns an empty string for a non-empty input.
 */
export function resolveRecordingUrlWithMirror(args: {
  currentUrl: string;
  grainRecordingUrl?: string | null;
  grainRecordingId?: string | null;
  mirrors?: ReadonlyMap<string, RecordingMirror> | null;
}): string {
  const current = String(args.currentUrl || '').trim();
  if (!current) return '';
  const grainId = String(args.grainRecordingId || '').trim();
  if (!grainId || !args.mirrors) return current;
  const mirror = args.mirrors.get(grainId);
  if (!mirror || !isCompleteRecordingMirror(mirror)) return current;
  // The teacher already pasted a YouTube link: keep exactly that video.
  if (isYouTubeWatchUrl(current)) return current;
  const storedGrainUrl = String(args.grainRecordingUrl || '').trim();
  if (storedGrainUrl) {
    // Only swap when the shown URL IS this slot's stored Grain recording.
    // A different Grain URL pasted into the field belongs to another
    // recording and must keep its own link.
    if (current !== storedGrainUrl) return current;
  } else if (!isGrainHostUrl(current)) {
    return current;
  }
  return mirror.youtubeUrl;
}

/** Grain ids for a list of lessons (one per lesson, deduped, capped). */
export function collectLessonGrainRecordingIds(
  lessons: readonly (LessonRecordingLinkSource | null | undefined)[],
  maxIds = 5
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const lesson of lessons || []) {
    if (out.length >= maxIds) break;
    const found = getLessonSnapshotRecordingGrainId(lesson);
    if (!found || seen.has(found.grainRecordingId)) continue;
    seen.add(found.grainRecordingId);
    out.push(found.grainRecordingId);
  }
  return out;
}

/** One-shot doc reader (injected in tests so they never touch Firestore). */
export type MirrorDocReader = (grainRecordingId: string) => Promise<unknown | null>;

/** Default reader: one-shot getDoc per id (no listener, no query). */
async function readMirrorDocFromFirestore(grainRecordingId: string): Promise<unknown | null> {
  const [{ doc, getDoc }, { db }] = await Promise.all([
    import('firebase/firestore'),
    import('./firebaseCloudSync')
  ]);
  const snap = await getDoc(doc(db, 'recording_mirrors', grainRecordingId));
  return snap.exists() ? snap.data() : null;
}

/**
 * One-shot mirror lookup for a list of Grain recording ids. Returns only
 * complete mirrors. Never throws and never returns a partial mirror:
 * a missing doc, a denied read, a failed upload, or a Firestore error
 * all mean "no mirror" — the caller falls back to the Grain URL.
 */
export async function loadRecordingMirrors(
  grainRecordingIds: readonly string[],
  readDoc: MirrorDocReader = readMirrorDocFromFirestore
): Promise<Map<string, RecordingMirror>> {
  const out = new Map<string, RecordingMirror>();
  const ids = Array.from(
    new Set((grainRecordingIds || []).map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (ids.length === 0) return out;
  try {
    const results = await Promise.all(
      ids.map(async (id) => {
        try {
          return { id, mirror: parseRecordingMirrorDoc(id, await readDoc(id)) };
        } catch {
          return { id, mirror: null as RecordingMirror | null };
        }
      })
    );
    for (const { id, mirror } of results) {
      if (mirror) out.set(id, mirror);
    }
  } catch {
    // Unreachable in practice (per-doc errors are caught above) — but a
    // mirror lookup must never break a publish, a report, or a page.
    return out;
  }
  return out;
}

/**
 * Mirror lookup for whole lessons: collects each lesson's snapshot Grain
 * id (one per lesson) and reads those docs, capped at `maxReads` reads.
 * Pass the lessons newest-first so the cap keeps the most recent ones.
 */
export async function loadRecordingMirrorsForLessons(
  lessons: readonly (LessonRecordingLinkSource | null | undefined)[],
  maxReads = 60,
  readDoc?: MirrorDocReader
): Promise<Map<string, RecordingMirror>> {
  return loadRecordingMirrors(
    collectLessonGrainRecordingIds(lessons, Math.max(0, maxReads)),
    readDoc
  );
}

/** Per-recording YouTube status for the recordings library page. */
export function getRecordingYoutubeStatus(
  grainRecordingId: string | null | undefined,
  mirrors: ReadonlyMap<string, RecordingMirror> | null | undefined
): { status: 'uploaded'; youtubeUrl: string } | { status: 'pending'; youtubeUrl: null } {
  const id = String(grainRecordingId || '').trim();
  const mirror = id && mirrors ? mirrors.get(id) : undefined;
  if (mirror && isCompleteRecordingMirror(mirror)) {
    return { status: 'uploaded', youtubeUrl: mirror.youtubeUrl };
  }
  return { status: 'pending', youtubeUrl: null };
}

/** True when at least one of the ids already has a complete mirror. */
export async function hasAnyRecordingMirror(
  grainRecordingIds: readonly string[],
  readDoc?: MirrorDocReader
): Promise<boolean> {
  try {
    return (await loadRecordingMirrors(grainRecordingIds, readDoc)).size > 0;
  } catch {
    return false;
  }
}
