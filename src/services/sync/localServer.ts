import {
  CURRENT_SYNC_PROTOCOL_VERSION,
  DEFAULT_CAPABILITIES,
  PAIRING_PIN_TTL_MS,
  P2pHostStartResult,
  PairedPeer,
  SyncDeltaPayload,
  SyncStateMetadata
} from '../../types';
import {
  buildLocalPageImageManifest,
  getLocalPageImageChunk,
  handleInboundExchange,
  syncMissingPageImagesWithPeer,
  SyncDataSource
} from './syncOrchestrator';
import {
  peerNetwork,
  createP2pError,
  getP2pErrorCode
} from './peerNetwork';
import { negotiateProtocol, findAuthenticatedPeer } from './protocolNegotiator';
import { computePeerAuthProof, isValidPeerAuthNonce } from './peerAuth';
import { sanitizeSyncStateForStorage } from './syncMigration';
import { presenceService } from './presenceService';
import { shouldChunkDelta, splitDeltaByEntityType } from './deltaBuilder';
import { storage } from '../storageService';

// R40: exchange/authority flags carried variant spellings ('نعم'/1/
// fullwidth) from synced/backup peers; ===true pre-booleanised them
// away before deltaBuilder's R39 reader ever saw them.
const boolishExchange40 = (v: unknown): boolean =>
  v === true || v === 1 || (typeof v === 'string' &&
    ['true','yes','on','y','1','١','نعم','أيوه','ايوه']
      .includes(v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()));
const trimPeerId40 = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';

// R41: persisted PIN/lockout/chunk shapes (Arabic/fullwidth digits,
// ISO/epoch-s/{seconds} stamps, string counts) — typeof-number
// reads reset the lockout and regenerated a live pairing PIN.
const foldDigits41 = (s: string): string => s.normalize('NFKC')
  .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
    (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
const numShape41 = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = foldDigits41(v.trim());
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
const stampMs41 = (v: unknown): number => {
  const norm = (n: number): number => !Number.isFinite(n) || n <= 0 ? 0
    : n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
  const direct = numShape41(v);
  if (direct !== null) return norm(direct);
  if (typeof v === 'string' && v.trim()) {
    const ms = Date.parse(foldDigits41(v.trim()));
    return Number.isFinite(ms) ? norm(ms) : 0;
  }
  if (v && typeof v === 'object') {
    const sec = numShape41((v as any).seconds) ?? numShape41((v as any)._seconds);
    if (sec !== null && sec > 0) return norm(sec * 1000);
  }
  return 0;
};
const pinShape41 = (v: unknown): string => {
  const t = foldDigits41(String(v ?? '')).trim();
  return /^\d{6}$/.test(t) ? t : '';
};

let activeDataSource: SyncDataSource | null = null;

// R18-10: response slices are computed ONCE per exchange and cached
// per peer. Recomputing per slice request let the ack fold between
// requests shrink the outbound delta, shifting slice boundaries: a
// record could move into an already-fetched slice and vanish while
// the initiator's watermark advanced past it — permanently, until a
// force-full sync. Continuation requests (responseChunkIndex set,
// or outbound chunk index > 0) serve the cached snapshot; a fresh
// exchange (no responseChunkIndex, chunk 0/absent) recomputes.
export const RESPONSE_SLICE_CACHE_TTL_MS = 5 * 60 * 1000;
// R19-17: keyed by peer AND exchange. Keyed by peer alone, a
// second overlapping exchange with the same device overwrote the
// first exchange's slices; its continuations then received the
// other exchange's records while watermarks advanced past the
// undelivered ones. Old-build initiators send no exchangeId and
// keep the per-peer key (their slices stay unstamped).
const responseSliceCache = new Map<string, { slices: SyncDeltaPayload[]; at: number }>();
const RESPONSE_SLICE_CACHE_MAX_ENTRIES = 16;

export function resolveResponseSlice(args: {
  peerId: string;
  outboundDelta: SyncDeltaPayload;
  wantedIndex: number;
  isContinuation: boolean;
  exchangeId?: string;
  now?: number;
}): SyncDeltaPayload | null {
  const now = args.now ?? Date.now();
  const exchangeId = typeof args.exchangeId === 'string' && args.exchangeId
    ? args.exchangeId.slice(0, 128)
    : '';
  // Review23 round12: newline-joined keys collided across
  // (peer, exchange) pairs — one exchange could read another's
  // cached slices. JSON pair key cannot collide.
  const cacheKey = exchangeId ? JSON.stringify([args.peerId, exchangeId]) : args.peerId;
  // Round12: a fractional/NaN continuation index returned
  // slices[1.5] (undefined) or fell through and re-served slice 0
  // while the initiator advanced its watermark past slice 1.
  if (args.isContinuation
    && (!Number.isInteger(args.wantedIndex) || args.wantedIndex < 0)) {
    return null;
  }
  const cached = responseSliceCache.get(cacheKey);
  if (
    args.isContinuation && cached &&
    now - cached.at <= RESPONSE_SLICE_CACHE_TTL_MS &&
    args.wantedIndex >= 0 && args.wantedIndex < cached.slices.length
  ) {
    cached.at = now; // sliding TTL while slices are being fetched
    return cached.slices[args.wantedIndex];
  }
  if (!shouldChunkDelta(args.outboundDelta)) {
    if (!args.isContinuation) responseSliceCache.delete(cacheKey);
    return null;
  }
  const slices = splitDeltaByEntityType(args.outboundDelta);
  if (slices.length <= 1) {
    if (!args.isContinuation) responseSliceCache.delete(cacheKey);
    return null;
  }
  // Stamp every slice with the exchange it belongs to so the
  // initiator can refuse a foreign slice outright.
  if (exchangeId) {
    for (const slice of slices) slice.exchangeId = exchangeId;
  }
  // Bound the cache: drop expired entries, then oldest first.
  for (const [key, entry] of responseSliceCache) {
    if (now - entry.at > RESPONSE_SLICE_CACHE_TTL_MS) responseSliceCache.delete(key);
  }
  while (responseSliceCache.size >= RESPONSE_SLICE_CACHE_MAX_ENTRIES) {
    const oldest = responseSliceCache.keys().next().value;
    if (oldest === undefined) break;
    responseSliceCache.delete(oldest);
  }
  responseSliceCache.set(cacheKey, { slices, at: now });
  const idx = Math.max(0, Math.min(Math.floor(args.wantedIndex) || 0, slices.length - 1));
  return slices[idx];
}

export function __clearResponseSliceCacheForTests(): void {
  responseSliceCache.clear();
}
let lastKnownHostStatus: P2pHostStartResult | null = null;
const hostStatusListeners = new Set<(status: P2pHostStartResult) => void>();

// PIN brute-force lockout: 5 wrong pairing PINs lock ALL pairing attempts
// for 60 seconds. The lockout is deliberately GLOBAL, not keyed by the
// caller-claimed `deviceId`: that value comes from the /api/sync/pair
// payload, so an attacker could rotate it per guess and the lockout would
// never trip. Pairing is a rare, teacher-initiated action (and the PIN
// rotates after every successful pairing), so a global lockout
// after 5 wrong guesses mainly inconveniences an attacker — a teacher
// who mistypes 5 times waits a minute or taps "New Code", which clears
// the lockout because the guessed PIN is dead anyway. The lockout AND
// the failure count are persisted (dl_pin_lockout) so an app restart does
// not clear either (F22: the count used to live in memory only until the
// lockout tripped).
const PIN_LOCKOUT_MAX_ATTEMPTS = 5;
// Tenth review: 5-minute global lockout was a repeatable pairing DoS
// (5 wrong PINs from anyone, forever). 60s still caps guessing at
// ~50 tries per 10-minute PIN lifetime (of 1,000,000) while shrinking
// the denial window for the teacher, who can also tap "New Code".
const PIN_LOCKOUT_MS = 60 * 1000;
const PIN_LOCKOUT_STORAGE_KEY = 'dl_pin_lockout';
let pinLockoutState: { failures: number; lockedUntilMs: number } = { failures: 0, lockedUntilMs: 0 };
let pinLockoutLoadedFromStorage = false;
let pinLockoutLoadInFlight: Promise<void> | null = null;
// R16-31: bumped whenever the lockout is cleared/reset. A storage
// load that started BEFORE a clear ("New Code") used to land after
// it and revive the cancelled lock from the stale stored copy.
let pinLockoutGeneration = 0;

/** R16-31: clamp a stored lockout to sane bounds — a far-future
 * lockedUntilMs (clock skew / tampered storage) locked pairing
 * effectively forever; the lock is 60 s by design, never more. */
export function sanitizePinLockoutState(
  stored: { failures?: unknown; lockedUntilMs?: unknown } | null | undefined,
  nowMs: number
): { failures: number; lockedUntilMs: number } {
  const rawFailures = Math.floor(numShape41(stored?.failures) ?? 0); // R41
  const failures = Math.min(PIN_LOCKOUT_MAX_ATTEMPTS, Math.max(0, rawFailures));
  const rawLockedUntil = stampMs41(stored?.lockedUntilMs); // R41
  if (rawLockedUntil > 0 && rawLockedUntil <= nowMs) {
    return { failures: 0, lockedUntilMs: 0 };
  }
  return {
    failures,
    lockedUntilMs: rawLockedUntil > 0
      ? Math.min(rawLockedUntil, nowMs + PIN_LOCKOUT_MS)
      : 0
  };
}

async function loadPinLockoutState(): Promise<void> {
  if (pinLockoutLoadedFromStorage) return;
  // R16-31: concurrent callers JOIN the in-flight load instead of
  // reading the default (unlocked) state while it is still reading.
  if (pinLockoutLoadInFlight) return pinLockoutLoadInFlight;
  const generationAtStart = pinLockoutGeneration;
  pinLockoutLoadInFlight = (async () => {
    try {
      const stored = await storage.getItem<{ failures: number; lockedUntilMs: number }>(PIN_LOCKOUT_STORAGE_KEY);
      // R16-31: cleared/reset while loading — the stored copy is
      // stale and must not revive the cancelled lock.
      if (generationAtStart !== pinLockoutGeneration) return;
      if (!stored) return;
      // F22: restore the failure count even when not locked yet —
      // failures 1–4 are persisted on every recordPinFailure now, so
      // an app restart must not reset the count. An expired lockout
      // is discarded (the count resets with it, same as the
      // in-memory expiry path) — sanitizePinLockoutState does both,
      // plus the far-future clamp.
      pinLockoutState = sanitizePinLockoutState(stored, Date.now());
    } catch {
      // In-memory state stands; a storage failure must never unlock pairing.
    } finally {
      pinLockoutLoadedFromStorage = true;
      pinLockoutLoadInFlight = null;
    }
  })();
  return pinLockoutLoadInFlight;
}

async function persistPinLockoutState(): Promise<void> {
  try {
    // F22: persist whenever there is anything to remember (failures or a
    // live lockout); remove the key only when the slate is clean.
    if (pinLockoutState.failures > 0 || pinLockoutState.lockedUntilMs > 0) {
      // Snapshot: storage writes are debounced, the live object mutates.
      await storage.setItem(PIN_LOCKOUT_STORAGE_KEY, { ...pinLockoutState });
    } else {
      await storage.removeItem(PIN_LOCKOUT_STORAGE_KEY);
    }
  } catch {
    // Best-effort: the in-memory lockout still applies for this run.
  }
}

async function isPinLockedOut(): Promise<boolean> {
  await loadPinLockoutState();
  if (pinLockoutState.lockedUntilMs > 0 && Date.now() < pinLockoutState.lockedUntilMs) return true;
  if (pinLockoutState.lockedUntilMs > 0 && Date.now() >= pinLockoutState.lockedUntilMs) {
    pinLockoutState = { failures: 0, lockedUntilMs: 0 };
    await persistPinLockoutState();
    return false;
  }
  return false;
}

async function recordPinFailure(): Promise<boolean> {
  const generationAtStart = pinLockoutGeneration;
  await loadPinLockoutState();
  // R16-31: the PIN was rotated / lockout cleared while this failure
  // was loading — it was a guess against the dead PIN and must not
  // count against the new one.
  if (generationAtStart !== pinLockoutGeneration) {
    return pinLockoutState.lockedUntilMs > 0 && Date.now() < pinLockoutState.lockedUntilMs;
  }
  pinLockoutState.failures += 1;
  if (pinLockoutState.failures >= PIN_LOCKOUT_MAX_ATTEMPTS) {
    pinLockoutState.lockedUntilMs = Date.now() + PIN_LOCKOUT_MS;
  }
  // F22: persist the failure count on EVERY failure, not only when the
  // lockout trips — otherwise an app restart resets the count and the
  // header comment's "persisted so an app restart does not clear it"
  // holds only once the lockout has already tripped.
  await persistPinLockoutState();
  return pinLockoutState.lockedUntilMs > 0 && Date.now() < pinLockoutState.lockedUntilMs;
}

function clearPinLockout(): void {
  pinLockoutGeneration++;
  pinLockoutState = { failures: 0, lockedUntilMs: 0 };
  void persistPinLockoutState();
}

/** Test hook: clears all PIN lockout state. */
export function __resetPinLockoutForTests(): void {
  pinLockoutGeneration++;
  pinLockoutState = { failures: 0, lockedUntilMs: 0 };
  pinLockoutLoadedFromStorage = true;
  void persistPinLockoutState();
}

function generateSixDigitPin(): string {
  const bytes = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    bytes[0] = Math.floor(Math.random() * 900000) + 100000;
  }
  const num = 100000 + (bytes[0] % 900000);
  return String(num);
}

function generateAuthToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `glk_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `glk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

function notifyHostListeners(status: P2pHostStartResult) {
  lastKnownHostStatus = status;
  for (const listener of hostStatusListeners) {
    try {
      listener(status);
    } catch {}
  }
}

export function subscribeP2pHostStatus(listener: (status: P2pHostStartResult) => void): () => void {
  hostStatusListeners.add(listener);
  if (lastKnownHostStatus) {
    listener(lastKnownHostStatus);
  }
  return () => {
    hostStatusListeners.delete(listener);
  };
}

export function getLocalHostStatus(): P2pHostStartResult {
  // Team21 one-action: never hand back the cached status verbatim.
  // It outlived the PIN (10-min TTL, no notify on expiry) and broker
  // drops, so the overview kept showing a dead code as valid and
  // SyncCenter's "start hosting if disconnected" check never fired.
  // Reconcile pin/broker against the live peer network every read.
  const hasPin =
    boolishExchange40(peerNetwork.brokerConnected) && // R41
    Boolean(peerNetwork.currentPairingPin) &&
    peerNetwork.currentPairingPinExpiresAt > Date.now();
  if (lastKnownHostStatus) {
    return {
      ...lastKnownHostStatus,
      listening: hasPin,
      brokerConnected: boolishExchange40(peerNetwork.brokerConnected),
      pin: hasPin ? peerNetwork.currentPairingPin! : '',
      pinExpiresAt: hasPin ? peerNetwork.currentPairingPinExpiresAt : 0
    };
  }
  return {
    listening: boolishExchange40(peerNetwork.brokerConnected),
    brokerConnected: boolishExchange40(peerNetwork.brokerConnected),
    peerId: peerNetwork.myId || '',
    deviceId: peerNetwork.myDeviceId || '',
    pin: hasPin ? peerNetwork.currentPairingPin! : '',
    pinExpiresAt: hasPin ? peerNetwork.currentPairingPinExpiresAt : 0,
    errorCode: peerNetwork.lastHostErrorCode || undefined,
    errorMessage: peerNetwork.lastHostErrorMessage || undefined
  };
}

/**
 * Returns the persisted valid 6-digit PIN + expiry if not yet expired, or creates & persists a new one.
 * Never regenerates a still-valid PIN.
 */
export async function getOrEnsureActivePairingPin(
  stateInput?: SyncStateMetadata,
  dataSource?: SyncDataSource,
  ttlMs: number = PAIRING_PIN_TTL_MS
): Promise<{ pin: string; pinExpiresAt: number }> {
  const ds = dataSource || activeDataSource;
  // R20-syncfix (army15 #1): the caller snapshot may predate a long
  // host-start await during which pairing/watermarks changed; using
  // it as the write base clobbered those changes (and could resurrect
  // a rotated PIN as the displayed code). Fresh state always wins;
  // the snapshot is only a fallback when nothing fresher exists.
  const state = ds?.getSyncState() || stateInput || (await storage.getItem<SyncStateMetadata>('dl_sync_state'));
  const now = Date.now();

  if (pinShape41(state?.pairingPin) && stampMs41(state?.pairingPinExpiresAt) > now) { // R41
    return {
      pin: pinShape41(state?.pairingPin),
      pinExpiresAt: stampMs41(state?.pairingPinExpiresAt)
    };
  }

  const nextPin = generateSixDigitPin();
  const nextExpiresAt = now + Math.max(1000, ttlMs);

  if (state) {
    // Re-read once more at write time and merge ONLY the PIN fields
    // into the freshest state (same pattern as persistPairingPin).
    const freshest = ds?.getSyncState() || state;
    // A valid PIN appeared meanwhile (pairing rotation / New Code):
    // adopt it instead of overwriting with ours.
    if ( // R41
      freshest !== state &&
      pinShape41(freshest.pairingPin) &&
      stampMs41(freshest.pairingPinExpiresAt) > Date.now()
    ) {
      return { pin: pinShape41(freshest.pairingPin), pinExpiresAt: stampMs41(freshest.pairingPinExpiresAt) };
    }
    const updatedState = sanitizeSyncStateForStorage({
      ...freshest,
      pairingPin: nextPin,
      pairingPinExpiresAt: nextExpiresAt,
      pairingPinUpdatedAt: now
    });
    if (ds) {
      await ds.updateSyncState(updatedState);
    } else {
      await storage.setItem('dl_sync_state', updatedState);
    }
  }

  return { pin: nextPin, pinExpiresAt: nextExpiresAt };
}

async function persistPairingPin(
  pin: string,
  expiresAt: number,
  dataSource?: SyncDataSource
): Promise<void> {
  const ds = dataSource || activeDataSource;
  const current = ds?.getSyncState() || (await storage.getItem<SyncStateMetadata>('dl_sync_state'));
  if (!current) return;
  const nextState = sanitizeSyncStateForStorage({
    ...current,
    pairingPin: pin,
    pairingPinExpiresAt: expiresAt,
    pairingPinUpdatedAt: Date.now()
  });
  if (ds) {
    await ds.updateSyncState(nextState);
  } else {
    await storage.setItem('dl_sync_state', nextState);
  }
}

/**
 * Team21 one-action: a live pairing code must always be on screen —
 * expiry used to strand the teacher on "tap New Code" (and the
 * overview kept showing the dead code). When the active PIN expires
 * while signalling is healthy, rotate to a fresh one automatically
 * and notify listeners; the only action left is reading the code on
 * one device and entering/scanning it on the other. A newer PIN
 * (manual New Code, pairing rotation) replaces this timer via
 * enablePairingPinWithRenewal, and a broker-down expiry is left to
 * SyncCenter's reopen check instead of spinning here.
 */
let pinAutoRenewTimer: any = null;

function schedulePairingPinAutoRenew(pin: string, pinExpiresAt: number): void {
  if (pinAutoRenewTimer) {
    clearTimeout(pinAutoRenewTimer);
    pinAutoRenewTimer = null;
  }
  // Clamp: a corrupt far-future expiry overflowed setTimeout and
  // fired immediately; the TTL is minutes, never days.
  const delayMs = Math.min(Math.max(0, pinExpiresAt - Date.now()) + 50, PAIRING_PIN_TTL_MS + 60_000);
  pinAutoRenewTimer = setTimeout(() => {
    pinAutoRenewTimer = null;
    // A different PIN is live now — it owns its own renewal timer.
    if (peerNetwork.currentPairingPin && peerNetwork.currentPairingPin !== pin) return;
    if (!activeDataSource) return;
    // Round2-D: broker down at the expiry instant (or a failed
    // regenerate) consumed the one-shot timer and stranded the
    // teacher with a dead code until they tapped New Code — the
    // exact failure auto-renew exists to prevent. Retry on a slow
    // cadence; stopLocalServer clears this same timer, and a live
    // different PIN takes over above. regeneratePairingPin itself
    // re-attempts host start, so recovery needs no tap.
    const retry = () => {
      if (!activeDataSource) return;
      if (peerNetwork.currentPairingPin && peerNetwork.currentPairingPin !== pin) return;
      schedulePairingPinAutoRenew(pin, Date.now() + 30_000);
    };
    if (!peerNetwork.brokerConnected) { retry(); return; }
    void regeneratePairingPin(undefined, activeDataSource)
      .then((res) => { if (!res.pin) retry(); })
      .catch(retry);
  }, delayMs);
  if (typeof pinAutoRenewTimer?.unref === 'function') pinAutoRenewTimer.unref();
}

/**
 * S7-46: enable a PIN listener, renewing to a fresh PIN when the ID is
 * held by another session (ID_IN_USE). The shown/persisted PIN is always
 * the one whose listener actually opened; other failures surface as-is.
 */
async function enablePairingPinWithRenewal(
  pin: string,
  pinExpiresAt: number,
  dataSource?: SyncDataSource
): Promise<{ pin: string; pinExpiresAt: number; enableRes: Awaited<ReturnType<typeof peerNetwork.enablePairingPin>> }> {
  let currentPin = pin;
  let currentExpiresAt = pinExpiresAt;
  for (let attempt = 0; attempt < 3; attempt++) {
    const ttlMs = Math.max(1000, currentExpiresAt - Date.now());
    const enableRes = await peerNetwork.enablePairingPin(currentPin, ttlMs);
    if (enableRes.ok || enableRes.errorCode !== 'ID_IN_USE' || attempt === 2) {
      if (enableRes.ok) schedulePairingPinAutoRenew(currentPin, currentExpiresAt);
      return { pin: currentPin, pinExpiresAt: currentExpiresAt, enableRes };
    }
    let nextPin = generateSixDigitPin();
    while (nextPin === currentPin) nextPin = generateSixDigitPin();
    currentPin = nextPin;
    currentExpiresAt = Date.now() + PAIRING_PIN_TTL_MS;
    await persistPairingPin(currentPin, currentExpiresAt, dataSource);
  }
  // Unreachable: loop returns on attempt 2.
  return {
    pin: currentPin,
    pinExpiresAt: currentExpiresAt,
    enableRes: { ok: false, errorCode: 'ID_IN_USE', message: 'Pairing code is already in use.' }
  };
}

function getCurrentDataSourceState(): SyncStateMetadata | null {
  return activeDataSource ? activeDataSource.getSyncState() : null;
}

function authenticateInboundPeer(
  senderDeviceId: string | undefined,
  token: string | undefined
): PairedPeer {
  const state = getCurrentDataSourceState();
  if (!state) {
    throw createP2pError('STORAGE_SAVE_FAILED', 'Local sync data source not initialized.');
  }

  const matched = findAuthenticatedPeer(state.pairedPeers, senderDeviceId || token);
  if (!matched) {
    throw createP2pError('UNAUTHORIZED_DEVICE', 'This device is not paired or access was revoked.');
  }

  // Tenth review: a peer record without a pairingToken used to skip
  // the token check entirely — anyone claiming that deviceId over
  // PeerJS was authenticated. Tokenless peers must re-pair.
  if (!matched.pairingToken || !token || token !== matched.pairingToken) {
    throw createP2pError('UNAUTHORIZED_DEVICE', 'Invalid or revoked device authentication token.');
  }

  return matched;
}

/**
 * Device-bug fix: retire the consumed PIN listener and publish the
 * rotated PIN only after the pairing response has had time to flush
 * over the connection the initiator dialed. Guards: if a newer PIN
 * took over meanwhile ("New Code", another pairing, host restart
 * re-enabling the rotated PIN), the deferred step must not kill the
 * live listener or resurrect the stale rotated code.
 */
let pairRotationDelayMs = 1200;

/** Test hook: shorten the deferred PIN rotation delay. */
export function __setPairRotationDelayForTests(ms: number): void {
  pairRotationDelayMs = Math.max(0, ms);
}

function scheduleDeferredPairingPinRotation(
  rotatedPin: string,
  rotatedExpiresAt: number,
  localDeviceId: string
): void {
  setTimeout(() => {
    void (async () => {
      const fresh = getCurrentDataSourceState();
      // A newer PIN was persisted meanwhile — it owns the listener.
      if (fresh?.pairingPin && fresh.pairingPin !== rotatedPin) return;
      // The rotated PIN is already live (host restart re-enabled it).
      if (peerNetwork.currentPairingPin === rotatedPin) return;
      // A different PIN is live — never tear it down from here.
      if (peerNetwork.currentPairingPin) return;
      peerNetwork.disablePairingPin();
      const renewed = await enablePairingPinWithRenewal(
        rotatedPin,
        rotatedExpiresAt,
        activeDataSource || undefined
      );
      const enableRes = renewed.enableRes;
      notifyHostListeners({
        listening: peerNetwork.brokerConnected,
        brokerConnected: peerNetwork.brokerConnected,
        peerId: peerNetwork.myId || '',
        deviceId: localDeviceId,
        pin: enableRes.ok ? renewed.pin : '',
        pinExpiresAt: enableRes.ok ? renewed.pinExpiresAt : 0,
        errorCode: enableRes.errorCode,
        errorMessage: enableRes.message
      });
    })().catch(() => {});
  }, pairRotationDelayMs);
}

let lastPairAttemptAtMs = 0;

let pairAttemptInFlight = false;

/**
 * R13-51: ONE pairing attempt at a time. The handler awaits lockout
 * load, peer persistence and PIN rotation; a second attempt arriving
 * during those awaits validated against the still-live old PIN and
 * both paired with the same single-use code (the second also wrote
 * from a stale state snapshot, dropping the first peer). The claim is
 * taken synchronously before any await.
 */
async function handlePairRoute(data: any, state: any): Promise<any> {
  // Tenth review: bound pair-attempt flood — at most one attempt
  // processed per second; excess attempts are refused before any PIN
  // work (and do not count toward the lockout).
  const nowMs = Date.now();
  if (nowMs - lastPairAttemptAtMs < 1000) {
    throw createP2pError('PIN_LOCKED', 'Pairing attempts are coming too fast. Wait a moment and try again.');
  }
  lastPairAttemptAtMs = nowMs;
  if (!activeDataSource || !state) {
    throw createP2pError('STORAGE_SAVE_FAILED', 'Host storage is not initialized.');
  }

  if (data?.header) {
    const neg = negotiateProtocol(data.header);
    if (neg.status !== 'compatible') {
      throw createP2pError('PROTOCOL_VERSION_MISMATCH', neg.message || 'Incompatible sync protocol version.');
    }
  }

  const submittedPin = pinShape41(data?.pairingPin || data?.pin) || String(data?.pairingPin || data?.pin || '').trim(); // R41
  // R18-32: pairing claiming THIS device's own id created a paired
  // self-record with a valid token (identity confusion, self-sync
  // loops). Refuse before any PIN work so the PIN is not burned.
  const claimedDeviceId = String(data?.deviceId || '').trim();
  if (claimedDeviceId && state?.localDeviceId && claimedDeviceId === String(state.localDeviceId).trim()) {
    throw createP2pError('UNAUTHORIZED_DEVICE', 'A device cannot pair with itself.');
  }
  // Global lockout (see header comment): the caller-claimed deviceId
  // is attacker-controlled, so it must never be the lockout key.
  if (await isPinLockedOut()) {
    throw createP2pError(
      'PIN_LOCKED',
      'Too many wrong pairing codes. Try again in a minute.'
    );
  }
  const pinCheck = peerNetwork.validatePairingPin(submittedPin);
  if (pinCheck.ok === false) {
    // Also check persisted state expiry in case PIN expired between app restarts
    if (
      pinCheck.errorCode === 'PIN_INVALID' &&
      pinShape41(state.pairingPin) &&
      pinShape41(state.pairingPin) === pinShape41(submittedPin) &&
      stampMs41(state.pairingPinExpiresAt) > 0 &&
      Date.now() > stampMs41(state.pairingPinExpiresAt) // R41
    ) {
      throw createP2pError('PIN_EXPIRED', 'Pairing code has expired. Generate a new code and try again.');
    }
    // Only wrong-PIN failures count toward the lockout (expired PINs do
    // not — they are not guesses).
    if (pinCheck.errorCode === 'PIN_INVALID' && (await recordPinFailure())) {
      throw createP2pError(
        'PIN_LOCKED',
        'Too many wrong pairing codes. Try again in a minute.'
      );
    }
    throw createP2pError(pinCheck.errorCode, pinCheck.message);
  }
  clearPinLockout();

  // R19-18: re-read FRESH state before writing. The snapshot from
  // route entry predates the lockout/PIN awaits above; writing
  // {...staleState, pairedPeers: stalePeers + newPeer} resurrected
  // a device unpaired during the wait (with its old token valid
  // again) and overwrote a PIN regenerated meanwhile. A PIN that
  // changed under us is dead — refuse instead of pairing under it.
  const freshState = getCurrentDataSourceState() || state;
  if (
    pinShape41(freshState.pairingPin) &&
    pinShape41(freshState.pairingPin) !== pinShape41(submittedPin) // R41
  ) {
    throw createP2pError('PIN_INVALID', 'Pairing code was regenerated. Enter the new code.');
  }
  state = freshState;

  const remoteDeviceId = String(data?.deviceId || '').trim();
  const remoteDeviceName = String(data?.deviceName || 'Companion Device').trim();
  if (!remoteDeviceId) {
    throw createP2pError('DEVICE_ID_MISSING', 'Client device ID is required for pairing.');
  }

  const newAuthToken = generateAuthToken();
  const now = Date.now();
  const existingPeers = Array.isArray(state.pairedPeers) ? state.pairedPeers : [];
  const prevPeer = existingPeers.find((p) => trimPeerId40(p.deviceId) === trimPeerId40(remoteDeviceId)); // R40 padded id

  const newPeer: PairedPeer = {
    deviceId: remoteDeviceId,
    deviceName: remoteDeviceName || prevPeer?.deviceName || 'Companion Device',
    lastKnownIp: 'P2P (WebRTC)',
    port: 0,
    pairingToken: newAuthToken,
    hasStoredAuthToken: true,
    requiresRePairing: false,
    // S8-34: pairing is not an exchange — keep only a real prior stamp.
    lastSyncedTimestamp: prevPeer?.lastSyncedTimestamp || 0,
    hasCompletedExchange: boolishExchange40(prevPeer?.hasCompletedExchange),
    isOnline: true,
    lastHeartbeat: now,
    protocolVersion: data?.header?.protocolVersion || CURRENT_SYNC_PROTOCOL_VERSION,
    capabilities: Array.isArray(data?.header?.capabilities) && data.header.capabilities.length > 0
      ? data.header.capabilities
      : DEFAULT_CAPABILITIES,
    iceCandidateType: peerNetwork.lastIceCandidateType || undefined
  };

  // Rotate single-use PIN ONLY after persisting the new paired peer succeeds
  const rotatedPin = generateSixDigitPin();
  const rotatedExpiresAt = now + PAIRING_PIN_TTL_MS;

  const updatedPeers = [...existingPeers.filter((p) => p.deviceId !== remoteDeviceId), newPeer];
  await activeDataSource.updateSyncState(
    sanitizeSyncStateForStorage({
      ...state,
      pairedPeers: updatedPeers,
      pairingPin: rotatedPin,
      pairingPinExpiresAt: rotatedExpiresAt,
      pairingPinUpdatedAt: now
    })
  );

  presenceService.updatePresenceManually(remoteDeviceId, true);

  // Device-bug fix (pairing asymmetry): do NOT destroy the pairing
  // listener here. The initiator dialed the PIN-derived peer id, and
  // Peer.destroy() closes all of its data connections — destroying
  // it before this handler returns killed the connection carrying
  // the auth-token response ("Connection closed before completing
  // handshake"). The host kept the paired record, the initiator
  // kept zero devices, and every later sync hit "not paired or
  // access was revoked". Consume the PIN now (single-use holds:
  // validation rejects it immediately), return the response over
  // the still-open connection, and retire the listener + publish
  // the rotated PIN a moment later.
  peerNetwork.consumePairingPin();
  scheduleDeferredPairingPinRotation(rotatedPin, rotatedExpiresAt, state.localDeviceId);

  return {
    ok: true,
    authToken: newAuthToken,
    deviceId: state.localDeviceId,
    deviceName: state.localDeviceName,
    protocolVersion: CURRENT_SYNC_PROTOCOL_VERSION,
    capabilities: DEFAULT_CAPABILITIES
  };
}

function attachRouteHandlers(localDeviceName: string, localDeviceId: string) {
  peerNetwork.setRouteHandler(async (route: string, data: any) => {
    const state = getCurrentDataSourceState();

    if (route === '/api/sync/ping') {
      // Tenth review: ping is unauthenticated (any PeerJS client that
      // reaches this peer id), so it must not leak deviceId/deviceName
      // — that identity is what pairing/exchange impersonation targets.
      // A paired caller proving its token still gets the identity.
      let paired = false;
      try {
        authenticateInboundPeer(data?.deviceId, data?.token);
        paired = true;
      } catch {
        paired = false;
      }
      return {
        ok: true,
        ...(paired
          ? {
              deviceId: state?.localDeviceId || localDeviceId,
              deviceName: state?.localDeviceName || localDeviceName
            }
          : {}),
        protocolVersion: CURRENT_SYNC_PROTOCOL_VERSION,
        capabilities: DEFAULT_CAPABILITIES,
        timestamp: Date.now()
      };
    }

    if (route === '/api/sync/pair') {
      if (pairAttemptInFlight) {
        throw createP2pError('PIN_LOCKED', 'Pairing attempts are coming too fast. Wait a moment and try again.');
      }
      pairAttemptInFlight = true;
      try {
        // Fresh state inside the claim: the snapshot captured at route
        // entry may predate a just-finished pairing/rotation.
        return await handlePairRoute(data, getCurrentDataSourceState());
      } finally {
        pairAttemptInFlight = false;
      }
    }

    if (route === '/api/sync/auth-challenge') {
      // P1-3: prove to a paired initiator that THIS device holds the
      // shared pairing token, before it sends the token or any delta.
      // The proof is HMAC(token, nonce + both device ids): it reveals
      // nothing about the high-entropy token and cannot be replayed
      // against a fresh nonce. Unknown/unpaired initiators get the
      // same UNAUTHORIZED as any other route.
      const initiatorDeviceId = String(data?.deviceId || '').trim();
      const nonce = data?.nonce;
      if (!initiatorDeviceId || !isValidPeerAuthNonce(nonce)) {
        throw createP2pError('UNAUTHORIZED_DEVICE', 'Invalid authentication challenge.');
      }
      const peer = findAuthenticatedPeer(state?.pairedPeers, initiatorDeviceId);
      if (!peer || peer.deviceId !== initiatorDeviceId || !peer.pairingToken) {
        throw createP2pError('UNAUTHORIZED_DEVICE', 'This device is not paired or access was revoked.');
      }
      const responderDeviceId = state?.localDeviceId || localDeviceId;
      const proof = await computePeerAuthProof({
        pairingToken: peer.pairingToken,
        nonce,
        responderDeviceId,
        initiatorDeviceId
      });
      return { ok: true, deviceId: responderDeviceId, proof };
    }

    if (route === '/api/sync/heartbeat') {
      const peer = authenticateInboundPeer(data?.deviceId, data?.token);
      presenceService.updatePresenceManually(peer.deviceId, true);
      return {
        ok: true,
        deviceId: state?.localDeviceId || localDeviceId,
        timestamp: Date.now()
      };
    }

    if (route === '/api/sync/exchange') {
      if (!activeDataSource) {
        throw createP2pError('STORAGE_SAVE_FAILED', 'Host storage is not initialized.');
      }
      const inboundDelta = (data?.delta || data) as SyncDeltaPayload;
      if (!inboundDelta || !inboundDelta.senderDeviceId) {
        throw createP2pError('UNAUTHORIZED_DEVICE', 'Missing sender identity on delta exchange.');
      }
      const peer = authenticateInboundPeer(inboundDelta.senderDeviceId, data?.token);
      try {
        // The sender was authenticated above (paired peer + token), so the
        // merge can verify record origins against this deviceId.
        const outboundDelta = await handleInboundExchange(inboundDelta, activeDataSource, {
          authenticatedPeerDeviceId: peer.deviceId
        });
        void syncMissingPageImagesWithPeer({ peer, dataSource: activeDataSource }).catch(() => {});
        // R14-50: the RESPONSE is chunked too. Return only the slice
        // the initiator asked for (responseChunkIndex, else the
        // outbound chunk index); it fetches the rest with empty-delta
        // requests. R18-10: slices come from the per-exchange cache
        // (resolveResponseSlice), never recomputed mid-exchange.
        const wanted = numShape41(inboundDelta.responseChunkIndex) // R41
          ?? (numShape41(inboundDelta.chunk?.index) ?? 0);
        const isContinuation =
          numShape41(inboundDelta.responseChunkIndex) !== null ||
          (numShape41(inboundDelta.chunk?.index) ?? 0) > 0;
        const slice = resolveResponseSlice({
          peerId: peer.deviceId,
          outboundDelta,
          wantedIndex: Math.floor(wanted) || 0,
          isContinuation,
          // R19-17: slices are cached/served per exchange, never
          // shared between overlapping exchanges with this peer.
          exchangeId: typeof inboundDelta.exchangeId === 'string'
            ? inboundDelta.exchangeId
            : undefined
        });
        if (slice) return { ok: true, delta: slice };
        if (typeof inboundDelta.exchangeId === 'string' && inboundDelta.exchangeId) {
          outboundDelta.exchangeId = inboundDelta.exchangeId.slice(0, 128);
        }
        return { ok: true, delta: outboundDelta };
      } catch (err: any) {
        throw createP2pError(
          getP2pErrorCode(err, 'STORAGE_SAVE_FAILED'),
          err?.message || 'Failed to persist inbound sync delta.'
        );
      }
    }

    if (route === '/api/sync/page-images/manifest') {
      authenticateInboundPeer(data?.deviceId, data?.token);
      return buildLocalPageImageManifest(data || {});
    }

    if (route === '/api/sync/page-images/chunk') {
      authenticateInboundPeer(data?.deviceId, data?.token);
      const chunk = await getLocalPageImageChunk(data || {});
      return { chunk };
    }

    throw createP2pError('PEER_OFFLINE', `Unsupported P2P sync route: ${route}`);
  });
}

/**
 * Starts the P2P WebRTC host node for this device and ensures an active 10-minute PIN is published
 * whenever the PeerJS signalling broker is genuinely connected.
 * Never regenerates an existing non-expired PIN and never issues a fake PIN when brokerConnected is false.
 */
export async function startLocalServer(
  deviceName: string,
  deviceId: string,
  syncState?: SyncStateMetadata,
  dataSource?: SyncDataSource
): Promise<P2pHostStartResult> {
  if (dataSource) {
    activeDataSource = dataSource;
  }

  attachRouteHandlers(deviceName, deviceId);

  const hostRes = await peerNetwork.startHost(deviceId);
  if (!hostRes.brokerConnected) {
    peerNetwork.disablePairingPin();
    const failedResult: P2pHostStartResult = {
      listening: false,
      brokerConnected: false,
      peerId: hostRes.peerId,
      deviceId,
      pin: '',
      pinExpiresAt: 0,
      errorCode: hostRes.errorCode || 'BROKER_DOWN',
      errorMessage: hostRes.errorMessage || 'Signalling server unreachable.'
    };
    notifyHostListeners(failedResult);
    return failedResult;
  }

  // R20-syncfix (army15 #1): re-read AFTER the host-start await; the
  // passed snapshot predates it and may be stale (see above).
  const dsState = activeDataSource?.getSyncState() || syncState;
  const ensured = await getOrEnsureActivePairingPin(dsState, dataSource);
  const renewed = await enablePairingPinWithRenewal(ensured.pin, ensured.pinExpiresAt, dataSource);
  const pinRes = renewed.enableRes;

  const result: P2pHostStartResult = {
    listening: pinRes.ok,
    brokerConnected: hostRes.brokerConnected,
    peerId: hostRes.peerId,
    deviceId,
    pin: pinRes.ok ? renewed.pin : '',
    pinExpiresAt: pinRes.ok ? renewed.pinExpiresAt : 0,
    errorCode: pinRes.errorCode,
    errorMessage: pinRes.message
  };

  notifyHostListeners(result);
  return result;
}

/**
 * Explicitly rotates the 6-digit pairing code ("New Code" button).
 */
export async function regeneratePairingPin(
  ttlMs: number = PAIRING_PIN_TTL_MS,
  dataSource?: SyncDataSource
): Promise<P2pHostStartResult> {
  const ds = dataSource || activeDataSource;
  const state = ds?.getSyncState() || (await storage.getItem<SyncStateMetadata>('dl_sync_state'));
  const deviceId = state?.localDeviceId || peerNetwork.myDeviceId || '';

  if (!peerNetwork.brokerConnected) {
    const startRes = await peerNetwork.startHost(deviceId);
    if (!startRes.brokerConnected) {
      const failStatus: P2pHostStartResult = {
        listening: false,
        brokerConnected: false,
        peerId: startRes.peerId,
        deviceId,
        pin: '',
        pinExpiresAt: 0,
        errorCode: startRes.errorCode || 'BROKER_DOWN',
        errorMessage: startRes.errorMessage || 'Cannot generate a new code while signalling is disconnected.'
      };
      notifyHostListeners(failStatus);
      return failStatus;
    }
  }

  const nextPin = generateSixDigitPin();
  const nextExpiresAt = Date.now() + Math.max(1000, ttlMs);

  await persistPairingPin(nextPin, nextExpiresAt, ds);
  // A fresh PIN makes every previous guess useless, so a lockout tripped
  // by guessing the old PIN must not block pairing with the new one.
  clearPinLockout();
  peerNetwork.disablePairingPin();
  const renewed = await enablePairingPinWithRenewal(nextPin, nextExpiresAt, ds || undefined);
  const enableRes = renewed.enableRes;

  const status: P2pHostStartResult = {
    listening: enableRes.ok,
    brokerConnected: peerNetwork.brokerConnected,
    peerId: peerNetwork.myId || '',
    deviceId,
    pin: enableRes.ok ? renewed.pin : '',
    pinExpiresAt: enableRes.ok ? renewed.pinExpiresAt : 0,
    errorCode: enableRes.errorCode,
    errorMessage: enableRes.message
  };

  notifyHostListeners(status);
  return status;
}

export function stopLocalServer(): void {
  if (pinAutoRenewTimer) {
    clearTimeout(pinAutoRenewTimer);
    pinAutoRenewTimer = null;
  }
  responseSliceCache.clear();
  peerNetwork.destroy();
  const stopped: P2pHostStartResult = {
    listening: false,
    brokerConnected: false,
    peerId: '',
    deviceId: '',
    pin: '',
    pinExpiresAt: 0
  };
  notifyHostListeners(stopped);
}
