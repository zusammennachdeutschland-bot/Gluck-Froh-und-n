/**
 * Explicit "upload to YouTube now" requests (2026-12-09).
 *
 * The recordings library shows an icon-only upload button on every
 * segment whose YouTube mirror is not complete. Tapping it writes ONE
 * queue doc — mirror_upload_requests/{grainRecordingId} — and the
 * existing grain-youtube-mirror runner picks it up on its next run:
 * the recording joins the YouTube queue even when it aged out of the
 * 48h Grain list, would sit held as schedule-unconfirmed, or the
 * Settings provider is currently Dailymotion (the request forces
 * provider=youtube for that recording only). The runner marks the
 * request done once the mirror is complete (or already was — a
 * complete mirror is never re-uploaded); deferred/failed requests
 * stay pending and retry on later runs.
 *
 * No GitHub token in the client and no new service: Firestore is the
 * queue, exactly like mirror_settings/provider is the provider switch.
 * Rules (firestore.rules mirror_upload_requests block): owner-only
 * get/create/update, client may only write a pending youtube request
 * with pinned fields; the runner (Admin SDK) owns status transitions
 * to done. One doc per recording id makes re-taps idempotent.
 *
 * Firebase is imported lazily inside the functions (same pattern as
 * mirrorSettings.ts) so the pure builders stay unit-testable and
 * importing this module never pulls in Firebase.
 */

import { isStandardizedMirrorTitle } from './recordingMirrorCore.js';
import { normalizeRecordingStartDatetime } from './recordingStartTime.js';

export const MIRROR_UPLOAD_REQUESTS_COLLECTION = 'mirror_upload_requests';

// Round32: numeric/Arabic-digit string shapes; boolean never a number.
const numShape = (v: unknown): number | undefined => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v !== 'string' || !v.trim()) return undefined;
  const t = v.trim().replace(/[٠-٩۰-۹０-９]/g, (d) => {
    const c = d.charCodeAt(0);
    return String(c - (c >= 0xff10 ? 0xff10 : c >= 0x06f0 ? 0x06f0 : 0x0660));
  });
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : undefined;
};

export interface YoutubeUploadRequestPayload {
  ownerUid: string;
  grainRecordingId: string;
  provider: 'youtube';
  status: 'pending';
  title: string;
  startDatetime: string;
  durationSeconds: number;
  requestedAt: unknown;
  updatedAt: unknown;
}

export interface YoutubeUploadRequestInput {
  grainRecordingId: string;
  title: string;
  startDatetime: string;
  durationSeconds: number;
}

export interface RequestYoutubeUploadOverrides {
  ownerUid?: string | null;
  requestedAt?: unknown;
  writeDoc?: (grainRecordingId: string, payload: YoutubeUploadRequestPayload) => Promise<void>;
}

export interface LoadPendingYoutubeUploadRequestsOverrides {
  readDoc?: (grainRecordingId: string) => Promise<unknown | null>;
}

/** The exact doc the button writes. `requestedAt` may be a Firestore
 * serverTimestamp sentinel at runtime (ISO string in tests). */
export function buildYoutubeUploadRequestPayload(input: {
  grainRecordingId: string;
  ownerUid: string;
  title: string;
  startDatetime: string;
  durationSeconds: number;
  requestedAt: unknown;
}): YoutubeUploadRequestPayload {
  return {
    // Review23 round7: untrimmed ids/uid in the payload disagreed
    // with the doc id / auth uid the rules compare against, and a
    // 1e308 durationSeconds passed the finite check into Firestore.
    ownerUid: String(input.ownerUid || '').trim(),
    grainRecordingId: String(input.grainRecordingId || '').trim(),
    provider: 'youtube',
    status: 'pending',
    title: String(input.title || '').trim().slice(0, 300),
    // Round31: raw string rode verbatim into the queue doc (epoch/Arabic
    // starts unparseable by runners; junk/secret-shaped text stored).
    startDatetime: normalizeRecordingStartDatetime(input.startDatetime),
    // Round32: numeric/Arabic-digit string duration read 0 (runner
    // ended/budget math lost); boolean never invents 1.
    durationSeconds: Math.min(24 * 60 * 60, Math.max(0, Math.round(numShape(input.durationSeconds) ?? 0))),
    requestedAt: input.requestedAt,
    updatedAt: input.requestedAt
  };
}

/** True when a queue doc is a live (not yet consumed) YouTube request. */
export function isPendingYoutubeUploadRequest(data: unknown): boolean {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const d = data as Record<string, unknown>;
  // R23R17: a legacy/hand-edited doc ('YouTube' / ' Pending ') read
  // as "no request", so the button re-queued an already-pending upload.
  const token = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
  return token(d.provider) === 'youtube' && token(d.status) === 'pending';
}

/**
 * Write (or refresh) the pending request for one recording. Throws
 * when there is no signed-in teacher uid — the rules require
 * ownerUid == auth.uid, so a uid-less write could only be denied.
 */
export async function requestYoutubeUpload(
  input: YoutubeUploadRequestInput,
  overrides: RequestYoutubeUploadOverrides = {}
): Promise<void> {
  const grainRecordingId = String(input.grainRecordingId || '').trim();
  if (!grainRecordingId) throw new Error('Missing Grain recording id');
  // Team27: a slash/dot id is not a valid Firestore doc id — the
  // write targeted a nested path and failed (or worse, queued under
  // a different doc than the runner reads).
  // Round7: firestore.rules isValidId only allows [A-Za-z0-9_-]{1,128}
  // — an id with spaces/unicode/>128 chars was written here and then
  // silently denied by the rules, so the upload never queued. Fail
  // loudly at the same boundary instead.
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(grainRecordingId)) {
    throw new Error('Invalid Grain recording id');
  }
  let ownerUid = overrides.ownerUid;
  let requestedAt = overrides.requestedAt;
  let writeDoc = overrides.writeDoc;
  if (ownerUid === undefined || requestedAt === undefined || !writeDoc) {
    const [{ doc, setDoc, serverTimestamp }, { db, getCurrentHomeworkOwnerUid }] =
      await Promise.all([import('firebase/firestore'), import('./firebaseCloudSync')]);
    if (ownerUid === undefined) ownerUid = getCurrentHomeworkOwnerUid();
    if (requestedAt === undefined) requestedAt = serverTimestamp();
    if (!writeDoc) {
      writeDoc = (id, payload) =>
        setDoc(doc(db, MIRROR_UPLOAD_REQUESTS_COLLECTION, id), payload, { merge: true });
    }
  }
  const cleanUid = typeof ownerUid === 'string' ? ownerUid.trim() : '';
  if (!cleanUid) {
    throw new Error('Not signed in — cannot request a YouTube upload');
  }
  // Team E1 2026-12-21: enforce the standardized-title gate at the
  // queue boundary itself, not only in the library button — any
  // other caller (Boody action, future UI) writing a nonstandard
  // title promises an upload the runner terminally ignores and
  // leaves a pending doc to expire. Checked after the uid guard so
  // the signed-out error stays the first failure.
  if (!isStandardizedMirrorTitle(input.title)) {
    throw new Error(
      'Nonstandard recording title — only standardized "{Weekday} - {HH:mm} - {Group}" titles enter the YouTube upload queue'
    );
  }
  await writeDoc(
    grainRecordingId,
    buildYoutubeUploadRequestPayload({ ...input, grainRecordingId, ownerUid: cleanUid, requestedAt })
  );
}

/**
 * Which of these recordings already have a pending request (visible
 * page only, one getDoc each — same cost shape as loadRecordingMirrors).
 * Never throws: a missing doc reads as denied under the owner-only
 * rules and simply means "no request".
 */
export async function loadPendingYoutubeUploadRequestIds(
  grainRecordingIds: string[],
  overrides: LoadPendingYoutubeUploadRequestsOverrides = {}
): Promise<Set<string>> {
  const ids = [
    ...new Set(
      // R23R17: never-throws contract — a bare string id crashed on
      // .map instead of reading as "no ids".
      (Array.isArray(grainRecordingIds) ? grainRecordingIds : [])
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter((id) => /^[A-Za-z0-9_-]{1,128}$/.test(id))
    )
  ];
  const pending = new Set<string>();
  if (ids.length === 0) return pending;
  let readDoc = overrides.readDoc;
  if (!readDoc) {
    const [{ doc, getDoc }, { db }] = await Promise.all([
      import('firebase/firestore'),
      import('./firebaseCloudSync')
    ]);
    readDoc = async (id) => {
      const snap = await getDoc(doc(db, MIRROR_UPLOAD_REQUESTS_COLLECTION, id));
      return snap.exists() ? snap.data() : null;
    };
  }
  await Promise.all(
    ids.map(async (id) => {
      try {
        if (isPendingYoutubeUploadRequest(await readDoc!(id))) pending.add(id);
      } catch {
        // Missing/denied doc = no pending request.
      }
    })
  );
  return pending;
}
