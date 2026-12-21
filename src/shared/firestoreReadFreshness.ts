/**
 * S13 (sixth pass): honest staleness tracking for Firestore-backed
 * mirror / portal / Telegram state.
 *
 * The runners and the portal own `recording_mirrors`, `telegram_channels`,
 * `parent_portal_snapshots`, `parent_portal_tokens` and `mirror_settings`
 * in Firestore. That state reaches the second device through Firestore
 * reads, never through the P2P delta — and the P2P engine is structurally
 * blind to it, so NO structural change was made here. What this module
 * does instead: remember the last SUCCESSFUL Firestore read per scope
 * (in memory + localStorage, so it survives a restart), so the UI can say
 * "mirror/portal state is X hours old — last Firestore read at …" instead
 * of letting stale status chips pass for current state.
 *
 * What it covers, exactly:
 * - 'mirror': one-shot reads of `recording_mirrors` (per-student snapshot
 *   prefetch) and `mirror_settings/provider` (provider choice).
 * - 'portal': one-shot reads of `parent_portal_tokens` (token docs).
 * What it does NOT cover: P2P-synced lesson/student data (that freshness
 * is the sync engine's watermarks, not this), Grain's own recording data
 * (read from Grain, not Firestore), and snapshot *writes* (a successful
 * publish does not prove a later read is fresh).
 *
 * A scope is "stale" when it has never been read successfully, or the
 * last successful read is older than FRESHNESS_STALE_AFTER_MS (1 hour).
 * The banner shows only when the device is offline or a scope is stale —
 * while online with a fresh read it stays hidden.
 */

export type FirestoreReadScope = 'mirror' | 'portal';

const STORAGE_PREFIX = 'dl_last_firestore_read_';
export const FRESHNESS_STALE_AFTER_MS = 60 * 60 * 1000; // 1 hour

const memoryLastRead: Partial<Record<FirestoreReadScope, number>> = {};

function storageKey(scope: FirestoreReadScope): string {
  return `${STORAGE_PREFIX}${scope}`;
}

/** Dispatched on window whenever a read is recorded, so the staleness
 * note re-renders and clears immediately instead of on its 60s tick. */
export const FIRESTORE_READ_RECORDED_EVENT = 'gluck-firestore-read-recorded';

export function recordFirestoreRead(scope: FirestoreReadScope, atMs: number = Date.now()): void {
  if (!Number.isFinite(atMs) || atMs <= 0) return;
  // Review20 army18: a future stamp (wrong clock / corrupt storage)
  // suppressed the stale warning until real time caught up with it.
  // Clamp to now on write; the read side also distrusts future stamps
  // persisted by older builds.
  atMs = Math.min(atMs, Date.now());
  memoryLastRead[scope] = atMs;
  try {
    localStorage.setItem(storageKey(scope), String(atMs));
  } catch {
    // In-memory copy still stands; the persisted copy is best-effort.
  }
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(
        typeof CustomEvent === 'function'
          ? new CustomEvent(FIRESTORE_READ_RECORDED_EVENT, { detail: { scope } })
          : ({ type: FIRESTORE_READ_RECORDED_EVENT } as Event)
      );
    }
  } catch {
    // Listener notification is best-effort; the timestamp already landed.
  }
}

export function getLastFirestoreReadAt(scope: FirestoreReadScope): number | null {
  const mem = memoryLastRead[scope];
  if (typeof mem === 'number' && Number.isFinite(mem) && mem > 0) return mem;
  try {
    const raw = localStorage.getItem(storageKey(scope));
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed > 0) {
      memoryLastRead[scope] = parsed;
      return parsed;
    }
  } catch {
    // No readable persisted value.
  }
  return null;
}

export interface FirestoreReadFreshness {
  scope: FirestoreReadScope;
  lastReadAt: number | null;
  ageMs: number | null;
  /** Hours since the last successful read, rounded to 1 decimal; null when never read. */
  ageHours: number | null;
  isStale: boolean;
}

export function getFirestoreReadFreshness(
  scope: FirestoreReadScope,
  nowMs: number = Date.now()
): FirestoreReadFreshness {
  const lastReadAt = getLastFirestoreReadAt(scope);
  if (lastReadAt === null) {
    return { scope, lastReadAt: null, ageMs: null, ageHours: null, isStale: true };
  }
  if (lastReadAt - nowMs > 5 * 60 * 1000) {
    // Future stamp beyond clock skew: malformed — warn, don't trust it.
    return { scope, lastReadAt, ageMs: null, ageHours: null, isStale: true };
  }
  const ageMs = Math.max(0, nowMs - lastReadAt);
  return {
    scope,
    lastReadAt,
    ageMs,
    ageHours: Math.round((ageMs / 3600000) * 10) / 10,
    isStale: ageMs > FRESHNESS_STALE_AFTER_MS
  };
}

/** The oldest (stalest) freshness across both scopes — what the banner reports. */
export function getMirrorPortalFreshness(nowMs: number = Date.now()): {
  mirror: FirestoreReadFreshness;
  portal: FirestoreReadFreshness;
  stalest: FirestoreReadFreshness;
} {
  const mirror = getFirestoreReadFreshness('mirror', nowMs);
  const portal = getFirestoreReadFreshness('portal', nowMs);
  // The scope with the older (or missing) read is the one the banner reports.
  // Review23 round12: a future/malformed stamp is STALE but has the
  // LARGEST lastReadAt, so the older-read comparison picked the
  // other (fresh) scope and the banner stayed hidden. A stale scope
  // always outranks a fresh one; among stale scopes, missing /
  // malformed (ageMs null) outranks merely old.
  const rank = (f: FirestoreReadFreshness): number =>
    !f.isStale ? 0 : f.ageMs === null ? 2 : 1;
  const stalest = rank(mirror) !== rank(portal)
    ? (rank(mirror) > rank(portal) ? mirror : portal)
    : mirror.lastReadAt === null
      ? mirror
      : portal.lastReadAt === null
        ? portal
        : mirror.lastReadAt <= portal.lastReadAt
          ? mirror
          : portal;
  return { mirror, portal, stalest };
}
