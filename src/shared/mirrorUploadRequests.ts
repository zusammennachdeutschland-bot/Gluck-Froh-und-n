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

export const MIRROR_UPLOAD_REQUESTS_COLLECTION = 'mirror_upload_requests';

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
    ownerUid: input.ownerUid,
    grainRecordingId: input.grainRecordingId,
    provider: 'youtube',
    status: 'pending',
    title: String(input.title || '').slice(0, 300),
    startDatetime: String(input.startDatetime || '').slice(0, 64),
    durationSeconds:
      typeof input.durationSeconds === 'number' && Number.isFinite(input.durationSeconds)
        ? Math.max(0, Math.round(input.durationSeconds))
        : 0,
    requestedAt: input.requestedAt,
    updatedAt: input.requestedAt
  };
}

/** True when a queue doc is a live (not yet consumed) YouTube request. */
export function isPendingYoutubeUploadRequest(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  return d.provider === 'youtube' && d.status === 'pending';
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
  const ids = [...new Set((grainRecordingIds || []).map((id) => String(id || '').trim()).filter(Boolean))];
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
