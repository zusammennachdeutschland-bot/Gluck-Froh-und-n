import PeerPkg, { type DataConnection } from 'peerjs';
import {
  PAIRING_PIN_TTL_MS,
  P2pDiagnosticAttempt,
  P2pSyncErrorCode
} from '../../types';
import { connectivityEngine } from './connectivityEngine';

const DefaultPeerCtor = (PeerPkg as any).default || PeerPkg;
// R44: ICE/connection state variants (' Failed ', fullwidth) reused
// dead connections; candidate-pair 'Succeeded' missed.
const peerState44 = (v: unknown): string => typeof v === 'string'
  ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()
      .replace(/[\s-]+/g, '_') : '';

export interface PeerLike {
  id: string;
  open: boolean;
  destroyed: boolean;
  disconnected: boolean;
  on(event: string, listener: (...args: any[]) => void): void;
  once?(event: string, listener: (...args: any[]) => void): void;
  connect(id: string, opts?: any): DataConnection;
  reconnect(): void;
  destroy(): void;
}

export type PeerConstructor = new (id?: string, options?: any) => PeerLike;

let activePeerCtor: PeerConstructor = DefaultPeerCtor as unknown as PeerConstructor;

// Public STUN servers for direct WebRTC P2P traversal across NAT / Wi-Fi / mobile networks.
// Optional TURN relay slot (disabled by default): add TURN credentials here only if symmetric NAT relay is needed.
export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' },
  { urls: 'stun:stun4.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' }
  // { urls: 'turn:turn.example.com:3478', username: '', credential: '' }
];

export interface P2pTransportError extends Error {
  errorCode: P2pSyncErrorCode;
}

export function createP2pError(errorCode: P2pSyncErrorCode, message: string): P2pTransportError {
  const err = new Error(message) as P2pTransportError;
  err.name = 'P2pTransportError';
  err.errorCode = errorCode;
  return err;
}

export function isP2pErrorCode(err: unknown, code: P2pSyncErrorCode): boolean {
  return Boolean(err && typeof err === 'object' && (err as any).errorCode === code);
}

const KNOWN_P2P_ERROR_CODES = new Set<string>([
  'PEER_OFFLINE', 'PIN_EXPIRED', 'PIN_INVALID', 'PIN_LOCKED', 'BROKER_DOWN',
  'ICE_FAILED', 'ID_IN_USE', 'TIMEOUT', 'DEVICE_ID_MISSING',
  'UNAUTHORIZED_DEVICE', 'PROTOCOL_VERSION_MISMATCH', 'INVALID_PAYLOAD',
  'STORAGE_SAVE_FAILED',
]);

export function getP2pErrorCode(err: unknown, fallback: P2pSyncErrorCode = 'PEER_OFFLINE'): P2pSyncErrorCode {
  // Review23 round12: an arbitrary errorCode string rode through the
  // cast verbatim (diagnostics/UI switches never matched it), and
  // msg.includes('ice') matched devICE/servICE — 'device id missing'
  // classified ICE_FAILED and the DEVICE_ID_MISSING branch was dead.
  if (err && typeof err === 'object' && KNOWN_P2P_ERROR_CODES.has((err as any).errorCode)) {
    return (err as any).errorCode as P2pSyncErrorCode;
  }
  const msg = String((err as any)?.message || err || '').toLowerCase();
  if (msg.includes('expired')) return 'PIN_EXPIRED';
  if (msg.includes('invalid pin') || msg.includes('wrong pin')) return 'PIN_INVALID';
  if (msg.includes('timed out') || msg.includes('timeout')) return 'TIMEOUT';
  if (/\bice\b/.test(msg)) return 'ICE_FAILED';
  if (msg.includes('device id missing')) return 'DEVICE_ID_MISSING';
  if (msg.includes('unauthorized') || msg.includes('not paired') || msg.includes('revoked')) return 'UNAUTHORIZED_DEVICE';
  if (msg.includes('protocol')) return 'PROTOCOL_VERSION_MISMATCH';
  if (msg.includes('storage')) return 'STORAGE_SAVE_FAILED';
  if (msg.includes('broker') || msg.includes('signalling')) return 'BROKER_DOWN';
  if (msg.includes('in use') || msg.includes('unavailable-id')) return 'ID_IN_USE';
  return fallback;
}

export function sanitizePeerId(identifier: string): string {
  return String(identifier || '').replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function formatDevicePeerId(deviceId: string): string {
  const cleanId = sanitizePeerId(deviceId.trim());
  return `glueck-dev-${cleanId}`;
}

/**
 * Review 2026-12-14 #15: the pairing listener id used to BE the PIN
 * (`glueck-<PIN>`) on the public PeerJS broker, so anyone could probe
 * ids and learn a live PIN by existence — bypassing the on-device
 * wrong-PIN lockout entirely (no pair request is ever sent while
 * probing). The id is now a one-way derived value: both devices run
 * this same function, so pairing by PIN still works unchanged for the
 * user, but the PIN itself no longer appears on the broker, in error
 * messages, or in diagnostics.
 *
 * Honest residual: a 6-digit PIN has only 1e6 values, so a determined
 * attacker can still precompute the derived id for every PIN and probe
 * those. Hashing removes the plaintext leak and casual enumeration; it
 * does not add entropy. Real resistance needs a longer pairing code
 * (a UX change) — the short TTL + single-use rotation + lockout remain
 * the other layers. Cross-version note: a device on the old build
 * listens on `glueck-<PIN>` and will not be found by this build (and
 * vice versa) — both devices must update before pairing.
 */
function pairingPinHash(input: string, seed: number): string {
  // cyrb53 — small synchronous hash (formatPairingPinId is sync API).
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function formatPairingPinId(pin: string): string {
  const cleanPin = String(pin || '').replace(/\D/g, '').slice(0, 6);
  const derived =
    pairingPinHash(`glueck-pairing-v2:${cleanPin}`, 0x9e3779b9) +
    pairingPinHash(`glueck-pairing-v2:${cleanPin}`, 0x85ebca6b);
  return `glueck-pair-${derived}`;
}

const MAX_DIAGNOSTIC_ATTEMPTS = 40;
const recentP2pAttempts: P2pDiagnosticAttempt[] = [];

export function recordP2pDiagnosticAttempt(attempt: Omit<P2pDiagnosticAttempt, 'id' | 'timestamp'>): void {
  const entry: P2pDiagnosticAttempt = {
    ...attempt,
    id: `p2p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now()
  };
  recentP2pAttempts.unshift(entry);
  if (recentP2pAttempts.length > MAX_DIAGNOSTIC_ATTEMPTS) {
    recentP2pAttempts.length = MAX_DIAGNOSTIC_ATTEMPTS;
  }
}

export function getLastP2pAttempts(): P2pDiagnosticAttempt[] {
  return [...recentP2pAttempts];
}

/**
 * Idea 2 (2026-12-01): the most recent ICE failure that no later success
 * has superseded, or null — the Sync Center UI shows the same-WiFi hint
 * for exactly this case. The newest failure decides: a newer non-ICE
 * failure (e.g. TIMEOUT = peer offline) or any newer success hides the
 * hint. Same-WiFi-only sync itself is deliberate (X-P2-8 left as-is) —
 * this only *explains* the failure; it changes no sync behaviour.
 * Array order is newest-first (recordP2pDiagnosticAttempt unshifts), so
 * index comparison — not timestamps — decides what supersedes what.
 */
export function getUnresolvedIceFailure(): P2pDiagnosticAttempt | null {
  const latestFailure = recentP2pAttempts.find((a) => !a.ok);
  if (!latestFailure || latestFailure.errorCode !== 'ICE_FAILED') return null;
  const latestSuccess = recentP2pAttempts.find((a) => a.ok);
  if (
    latestSuccess &&
    recentP2pAttempts.indexOf(latestSuccess) < recentP2pAttempts.indexOf(latestFailure)
  ) {
    return null;
  }
  return latestFailure;
}

export interface StartHostResult {
  peerId: string;
  brokerConnected: boolean;
  errorCode?: P2pSyncErrorCode;
  errorMessage?: string;
}

export interface EnablePinResult {
  ok: boolean;
  peerId?: string;
  errorCode?: P2pSyncErrorCode;
  message?: string;
}

class PeerNetwork {
  private peer: PeerLike | null = null;
  private pairingPeer: PeerLike | null = null;
  private connections: Map<string, DataConnection> = new Map();
  // P1-3: connections whose responder proved the pairing token
  // (syncClient challenge). A fetch that carries secrets/data must
  // reuse THIS connection object — if it dropped and fetch would
  // reconnect, the new holder of the deterministic id is
  // unauthenticated and the fetch fails closed instead.
  private authenticatedConnections: Map<string, DataConnection> = new Map();
  private resolvers: Map<string, { resolve: (val: any) => void; reject: (err: any) => void; timeout: any; connection?: DataConnection }> = new Map();
  // S7-48: a SET per target — one entry per in-flight connect attempt,
  // each tied to its own connection, so attempts never overwrite or
  // settle each other.
  private pendingConnects: Map<string, Set<{ reject: (err: any) => void; timeout: any; conn?: DataConnection }>> = new Map();

  public myId: string | null = null;
  public myDeviceId: string | null = null;
  public currentPairingPin: string | null = null;
  public currentPairingPinExpiresAt: number = 0;
  // Device-bug fix: a PIN that already paired a device. It is dead
  // for validation immediately, but its listener stays alive until
  // the pairing response has flushed (see consumePairingPin).
  private consumedPairingPin: string | null = null;
  public lastIssuedPin: string | null = null;
  public lastIssuedPinExpiresAt: number = 0;
  public brokerConnected: boolean = false;
  public lastHostErrorCode: P2pSyncErrorCode | null = null;
  public lastHostErrorMessage: string | null = null;
  public lastIceCandidateType: string | null = null;

  private activeRouteHandler: ((route: string, data: any) => Promise<any>) | null = null;
  private reconnectTimer: any = null;
  private pairingPinTimer: any = null;
  private pairingPinActivationSeq = 0;
  private startHostPromise: Promise<StartHostResult> | null = null;
  private startHostDeviceKey: string | null = null;
  private isDestroyed = false;

  // Configurable timing knobs (overridden in unit tests so tests run quickly without real 6s waits)
  private brokerConnectTimeoutMs = 5000;
  private unavailableIdRetryDelaysMs = [2000, 2000, 2000];

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.reconnect();
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.peer && this.peer.disconnected) {
          this.reconnect();
        }
      });
    }
  }

  public __setTimingForTests(opts?: {
    brokerConnectTimeoutMs?: number;
    unavailableIdRetryDelaysMs?: number[];
  }) {
    this.brokerConnectTimeoutMs = opts?.brokerConnectTimeoutMs ?? 5000;
    this.unavailableIdRetryDelaysMs = opts?.unavailableIdRetryDelaysMs ?? [2000, 2000, 2000];
  }

  /**
   * Validates an incoming PIN against the active or recently expired PIN,
   * distinguishing PIN_EXPIRED from PIN_INVALID.
   */
  public validatePairingPin(submittedPin: string): { ok: true } | { ok: false; errorCode: 'PIN_EXPIRED' | 'PIN_INVALID'; message: string } {
    const cleanSubmitted = String(submittedPin || '').replace(/\D/g, '').slice(0, 6);
    if (!cleanSubmitted || cleanSubmitted.length < 6) {
      return { ok: false, errorCode: 'PIN_INVALID', message: 'Invalid 6-digit pairing code.' };
    }
    const now = Date.now();
    // Device-bug fix: a consumed (already-paired) PIN is not a guess —
    // report it like an expired code so it never counts toward the
    // wrong-PIN lockout and the initiator gets an actionable state
    // ("enter the new code") instead of PIN_INVALID.
    if (this.consumedPairingPin && cleanSubmitted === this.consumedPairingPin) {
      return {
        ok: false,
        errorCode: 'PIN_EXPIRED',
        message: 'Pairing code was already used. Enter the new code shown on the other device.'
      };
    }
    if (this.currentPairingPin && cleanSubmitted === this.currentPairingPin) {
      if (this.currentPairingPinExpiresAt > 0 && now > this.currentPairingPinExpiresAt) {
        this.disablePairingPin();
        return {
          ok: false,
          errorCode: 'PIN_EXPIRED',
          message: 'Pairing code has expired. Generate a new code and try again.'
        };
      }
      return { ok: true };
    }
    if (this.lastIssuedPin && cleanSubmitted === this.lastIssuedPin && this.lastIssuedPinExpiresAt > 0 && now > this.lastIssuedPinExpiresAt) {
      return {
        ok: false,
        errorCode: 'PIN_EXPIRED',
        message: 'Pairing code has expired. Generate a new code and try again.'
      };
    }
    return {
      ok: false,
      errorCode: 'PIN_INVALID',
      message: 'Incorrect 6-digit pairing code.'
    };
  }

  /**
   * Starts the primary long-lived host node for this device with deterministic ID.
   * Never fakes readiness on timeout or unavailable-id; retries unavailable-id up to 3x before failing.
   */
  async startHost(deviceId: string): Promise<StartHostResult> {
    const cleanDeviceId = String(deviceId || '').trim();
    if (!cleanDeviceId) {
      this.brokerConnected = false;
      this.lastHostErrorCode = 'DEVICE_ID_MISSING';
      this.lastHostErrorMessage = 'Local device ID is missing.';
      connectivityEngine.setBrokerStatus(false, 'DEVICE_ID_MISSING', this.lastHostErrorMessage);
      return {
        peerId: '',
        brokerConnected: false,
        errorCode: 'DEVICE_ID_MISSING',
        errorMessage: this.lastHostErrorMessage
      };
    }

    this.isDestroyed = false;
    this.myDeviceId = cleanDeviceId;
    const peerId = formatDevicePeerId(cleanDeviceId);

    // Reuse existing healthy open peer
    if (this.peer && this.myId === peerId && !this.peer.destroyed && this.peer.open && this.brokerConnected) {
      return { peerId, brokerConnected: true };
    }

    if (this.startHostPromise && this.startHostDeviceKey === cleanDeviceId) {
      return this.startHostPromise;
    }

    this.startHostDeviceKey = cleanDeviceId;
    this.startHostPromise = this.attemptStartHostWithRetries(peerId).finally(() => {
      if (this.startHostDeviceKey === cleanDeviceId) {
        this.startHostPromise = null;
        this.startHostDeviceKey = null;
      }
    });

    return this.startHostPromise;
  }

  private async attemptStartHostWithRetries(peerId: string): Promise<StartHostResult> {
    const retryDelays = this.unavailableIdRetryDelaysMs;
    const maxAttempts = 1 + retryDelays.length;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (this.isDestroyed) {
        return {
          peerId,
          brokerConnected: false,
          errorCode: 'BROKER_DOWN',
          errorMessage: 'Peer network was stopped before connecting.'
        };
      }

      const result = await this.attemptSingleHostOpen(peerId);
      if (result.brokerConnected) {
        return result;
      }
      if (result.errorCode === 'ID_IN_USE' && attempt < retryDelays.length) {
        await new Promise((r) => setTimeout(r, retryDelays[attempt]));
        continue;
      }
      return result;
    }

    // R20-syncfix (army15 #7): only claim global status if this
    // attempt is still the current one for this peer id.
    if (this.myId === peerId && !this.brokerConnected) {
      this.brokerConnected = false;
      this.lastHostErrorCode = 'ID_IN_USE';
      this.lastHostErrorMessage = 'Device signalling ID is already in use.';
      connectivityEngine.setBrokerStatus(false, 'ID_IN_USE', this.lastHostErrorMessage);
    }
    return {
      peerId,
      brokerConnected: false,
      errorCode: 'ID_IN_USE',
      errorMessage: this.lastHostErrorMessage
    };
  }

  private attemptSingleHostOpen(peerId: string): Promise<StartHostResult> {
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {}
      this.peer = null;
    }

    this.myId = peerId;
    this.brokerConnected = false;

    return new Promise((resolve) => {
      let isSettled = false;
      let suppressLifecycleEvents = false;
      let candidatePeer: PeerLike;

      const finish = (res: StartHostResult, destroyFailedPeer = false) => {
        if (isSettled) return;
        isSettled = true;
        clearTimeout(initTimeout);

        // R20-syncfix (army15 #7): a superseded candidate (a newer
        // startHost replaced this.peer, or destroy()+restart) must
        // not flip global broker status — its late error/timeout
        // marked a healthy host disconnected and pairing refused.
        // It still resolves its own promise with its own result.
        const superseded = Boolean(candidatePeer) && this.peer !== candidatePeer && this.peer !== null;
        if (!superseded) {
          this.brokerConnected = res.brokerConnected;
          this.lastHostErrorCode = res.errorCode || null;
          this.lastHostErrorMessage = res.errorMessage || null;
          connectivityEngine.setBrokerStatus(
            res.brokerConnected,
            res.errorCode || null,
            res.errorMessage || null
          );
        }

        if (destroyFailedPeer) {
          suppressLifecycleEvents = true;
          if (this.peer === candidatePeer) {
            this.peer = null;
          }
          try {
            candidatePeer?.destroy();
          } catch {}
        }
        resolve(res);
      };

      try {
        candidatePeer = new activePeerCtor(peerId, {
          debug: 0,
          config: {
            iceServers: DEFAULT_ICE_SERVERS,
            sdpSemantics: 'unified-plan'
          }
        });
        this.peer = candidatePeer;
      } catch (initErr: any) {
        finish(
          {
            peerId,
            brokerConnected: false,
            errorCode: 'BROKER_DOWN',
            errorMessage: initErr?.message || 'Failed to initialize WebRTC signalling client.'
          },
          true
        );
        return;
      }

      const initTimeout = setTimeout(() => {
        finish(
          {
            peerId,
            brokerConnected: false,
            errorCode: 'BROKER_DOWN',
            errorMessage: 'Signalling server connection timed out.'
          },
          true
        );
      }, this.brokerConnectTimeoutMs);

      candidatePeer.on('open', (id: string) => {
        if (suppressLifecycleEvents || this.peer !== candidatePeer) return;
        this.myId = id || peerId;
        if (isSettled) {
          // R20-sync9: 'open' after a disconnect/reconnect — finish()
          // early-returns once settled, so brokerConnected stayed
          // false forever and pairing stayed refused. Restore status.
          this.brokerConnected = true;
          this.lastHostErrorCode = null;
          this.lastHostErrorMessage = null;
          connectivityEngine.setBrokerStatus(true, null, null);
          return;
        }
        finish({ peerId: this.myId, brokerConnected: true }, false);
      });

      candidatePeer.on('disconnected', () => {
        if (suppressLifecycleEvents || this.peer !== candidatePeer) return;
        this.brokerConnected = false;
        connectivityEngine.setBrokerStatus(false, 'BROKER_DOWN', 'Disconnected from signalling server.');
        this.scheduleReconnect();
      });

      candidatePeer.on('close', () => {
        if (suppressLifecycleEvents || this.peer !== candidatePeer) return;
        this.brokerConnected = false;
        connectivityEngine.setBrokerStatus(false, 'BROKER_DOWN', 'Signalling connection closed.');
      });

      candidatePeer.on('connection', (conn: DataConnection) => {
        if (suppressLifecycleEvents || this.peer !== candidatePeer) return;
        this.setupConnection(conn, true);
      });

      candidatePeer.on('error', (err: any) => {
        // R20-syncfix (army15 #7): same identity guard as the other
        // lifecycle handlers — a superseded candidate's error must
        // not touch the current peer's status/pending connects.
        if (suppressLifecycleEvents || this.peer !== candidatePeer) return;
        const errType = String(err?.type || '');
        const errMsg = String(err?.message || err || 'Unknown PeerJS error');

        if (errType === 'peer-unavailable') {
          const match = errMsg.match(/glueck-(?:dev-)?[a-zA-Z0-9_-]+/);
          const failedTargetId = match ? match[0] : null;
          if (failedTargetId) {
            this.handlePeerUnavailable(failedTargetId);
          } else {
            for (const targetId of Array.from(this.pendingConnects.keys())) {
              this.handlePeerUnavailable(targetId);
            }
          }
          return;
        }

        if (errType === 'unavailable-id') {
          finish(
            {
              peerId,
              brokerConnected: false,
              errorCode: 'ID_IN_USE',
              errorMessage: 'Device signalling ID is already held by another active session.'
            },
            true
          );
          return;
        }

        if (
          errType === 'network' ||
          errType === 'disconnected' ||
          errType === 'socket-error' ||
          errType === 'socket-closed' ||
          errType === 'server-error'
        ) {
          if (!isSettled) {
            finish(
              {
                peerId,
                brokerConnected: false,
                errorCode: 'BROKER_DOWN',
                errorMessage: errMsg || 'Signalling broker unreachable.'
              },
              false
            );
          } else {
            this.brokerConnected = false;
            connectivityEngine.setBrokerStatus(false, 'BROKER_DOWN', errMsg);
            this.scheduleReconnect();
          }
          return;
        }

        if (!isSettled) {
          finish(
            {
              peerId,
              brokerConnected: false,
              errorCode: 'BROKER_DOWN',
              errorMessage: errMsg
            },
            true
          );
        }
      });
    });
  }

  /**
   * Activates an ephemeral signalling listener `glueck-pair-<hash>` ONLY when host broker connection is healthy.
   */
  async enablePairingPin(pin: string, ttlMs: number = PAIRING_PIN_TTL_MS): Promise<EnablePinResult> {
    const cleanPin = String(pin || '').replace(/\D/g, '').slice(0, 6);
    if (cleanPin.length !== 6) {
      return {
        ok: false,
        errorCode: 'PIN_INVALID',
        message: 'Pairing PIN must be 6 digits.'
      };
    }

    if (!this.brokerConnected || !this.peer || this.peer.destroyed || !this.peer.open) {
      this.disablePairingPin();
      return {
        ok: false,
        errorCode: this.lastHostErrorCode || 'BROKER_DOWN',
        message: this.lastHostErrorMessage || 'Cannot activate pairing code while signalling is disconnected.'
      };
    }

    const pairingPeerId = formatPairingPinId(cleanPin);
    const expiresAt = Date.now() + Math.max(1000, ttlMs);

    if (this.pairingPinTimer) {
      clearTimeout(this.pairingPinTimer);
      this.pairingPinTimer = null;
    }

    this.currentPairingPin = cleanPin;
    this.currentPairingPinExpiresAt = expiresAt;
    if (this.consumedPairingPin !== cleanPin) this.consumedPairingPin = null;
    this.lastIssuedPin = cleanPin;
    this.lastIssuedPinExpiresAt = expiresAt;

    if (ttlMs > 0) {
      this.pairingPinTimer = setTimeout(() => {
        this.disablePairingPin();
      }, ttlMs);
    }

    if (this.pairingPeer && !this.pairingPeer.destroyed && this.pairingPeer.open && this.pairingPeer.id === pairingPeerId) {
      return { ok: true, peerId: pairingPeerId };
    }

    if (this.pairingPeer) {
      try {
        this.pairingPeer.destroy();
      } catch {}
      this.pairingPeer = null;
    }

    // R15-30: identity of THIS activation. A concurrent newer
    // activation replaces pin/expiry/timer; this attempt failing
    // later must not clear the newer PIN's expiry timer (it stayed
    // looking alive past its TTL) or its pin fields.
    const myPinExpiresAt = expiresAt;
    const myPinTimer = this.pairingPinTimer;
    const myActivationSeq = ++this.pairingPinActivationSeq;
    return new Promise((resolve) => {
      let settled = false;
      let pPeer: PeerLike | null = null;
      const done = (res: EnablePinResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(pinTimeout);
        if (!res.ok) {
          // S7-46: a PIN whose listener never registered must not stay
          // "current" — validatePairingPin would accept it on the device
          // ID route while PIN-route requests go to another holder (or
          // nowhere) and the UI shows a dead code as active.
          if (pPeer && this.pairingPeer === pPeer) {
            try {
              pPeer.destroy();
            } catch {}
            this.pairingPeer = null;
          }
          const stillCurrentActivation =
            this.currentPairingPin === cleanPin &&
            this.currentPairingPinExpiresAt === myPinExpiresAt &&
            this.pairingPinTimer === myPinTimer &&
            this.pairingPinActivationSeq === myActivationSeq;
          if (stillCurrentActivation) {
            this.currentPairingPin = null;
            this.currentPairingPinExpiresAt = 0;
            if (this.pairingPinTimer) {
              clearTimeout(this.pairingPinTimer);
              this.pairingPinTimer = null;
            }
          }
        }
        resolve(res);
      };

      const pinTimeout = setTimeout(() => {
        // S7-46: no 'open' within the budget = listener not registered.
        // This used to resolve ok:true and show a dead PIN as active.
        done({
          ok: false,
          errorCode: 'TIMEOUT',
          message: 'Pairing code listener did not register in time.'
        });
      }, Math.min(2500, this.brokerConnectTimeoutMs));

      try {
        pPeer = new activePeerCtor(pairingPeerId, {
          debug: 0,
          config: {
            iceServers: DEFAULT_ICE_SERVERS,
            sdpSemantics: 'unified-plan'
          }
        });
        this.pairingPeer = pPeer;

        pPeer.on('open', (id: string) => {
          done({ ok: true, peerId: id || pairingPeerId });
        });

        pPeer.on('connection', (conn: DataConnection) => {
          if (settled && this.pairingPeer !== pPeer) return;
          this.setupConnection(conn, true);
        });

        pPeer.on('error', (err: any) => {
          const errType = String(err?.type || '');
          if (errType === 'unavailable-id') {
            // S7-46: another holder owns the derived pairing id; reporting success
            // sent pairing requests to that holder. Fail with ID_IN_USE
            // so the caller renews to a fresh PIN.
            done({
              ok: false,
              errorCode: 'ID_IN_USE',
              message: 'Pairing code is already in use by another session.'
            });
            return;
          }
          if (errType === 'network' || errType === 'socket-error' || errType === 'server-error') {
            done({
              ok: false,
              errorCode: 'BROKER_DOWN',
              message: err?.message || 'Signalling unreachable for pairing listener.'
            });
            return;
          }
          done({
            ok: false,
            errorCode: 'BROKER_DOWN',
            message: err?.message || 'Failed to publish pairing code.'
          });
        });
      } catch (e: any) {
        done({
          ok: false,
          errorCode: 'BROKER_DOWN',
          message: e?.message || 'Failed to start pairing PIN listener.'
        });
      }
    });
  }

  /**
   * Device-bug fix (pairing asymmetry): mark the live PIN consumed
   * WITHOUT destroying its listener. Peer.destroy() closes every
   * data connection on that peer — the old pair handler destroyed
   * the pairing listener before returning, so the auth-token
   * response never reached the initiator ("Connection closed
   * before completing handshake"): the host persisted the paired
   * peer, the initiator kept zero devices, and later syncs failed
   * "not paired or access was revoked". Consuming first keeps the
   * PIN single-use (validatePairingPin rejects it at once) while
   * the connection survives long enough for the response to flush;
   * the caller retires the listener and publishes the rotated PIN
   * right after (localServer deferred rotation).
   */
  public consumePairingPin(): void {
    if (this.currentPairingPin) {
      this.consumedPairingPin = this.currentPairingPin;
    }
    if (this.pairingPinTimer) {
      clearTimeout(this.pairingPinTimer);
      this.pairingPinTimer = null;
    }
    this.currentPairingPin = null;
    this.currentPairingPinExpiresAt = 0;
  }

  public disablePairingPin() {
    if (this.pairingPinTimer) {
      clearTimeout(this.pairingPinTimer);
      this.pairingPinTimer = null;
    }
    if (this.pairingPeer) {
      try {
        this.pairingPeer.destroy();
      } catch {}
      this.pairingPeer = null;
    }
    this.currentPairingPin = null;
    this.currentPairingPinExpiresAt = 0;
  }

  setRouteHandler(handler: (route: string, data: any) => Promise<any>) {
    this.activeRouteHandler = handler;
  }

  private scheduleReconnect() {
    if (this.isDestroyed || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.reconnect();
    }, 4000);
  }

  public reconnect() {
    if (this.isDestroyed) return;
    if (this.peer && !this.peer.destroyed && this.peer.disconnected) {
      try {
        this.peer.reconnect();
      } catch {}
    } else if ((!this.peer || this.peer.destroyed) && this.myDeviceId) {
      void this.startHost(this.myDeviceId);
    }
  }

  private handlePeerUnavailable(targetId: string) {
    const friendly = targetId.replace(/^glueck-dev-|^glueck-pair-|^glueck-/, '');
    const pendingSet = this.pendingConnects.get(targetId);
    if (pendingSet) {
      this.pendingConnects.delete(targetId);
      for (const pending of Array.from(pendingSet)) {
        clearTimeout(pending.timeout);
        pending.reject(
          createP2pError('PEER_OFFLINE', `Peer ${friendly} is offline or unreachable on signalling.`)
        );
      }
    }
    // S7-48: never evict a live (open) connection on an unavailable
    // signal that may belong to a superseded attempt.
    const existing = this.connections.get(targetId);
    if (existing && !existing.open) {
      try {
        existing.close();
      } catch {}
      if (this.connections.get(targetId) === existing) {
        this.connections.delete(targetId);
      }
    }
  }

  private removePendingConnect(
    targetId: string,
    entry: { reject: (err: any) => void; timeout: any; conn?: DataConnection }
  ) {
    const set = this.pendingConnects.get(targetId);
    if (!set) return;
    set.delete(entry);
    if (set.size === 0) this.pendingConnects.delete(targetId);
  }

  private captureIceCandidateStats(conn: DataConnection) {
    try {
      const pc = (conn as any)?.peerConnection as RTCPeerConnection | undefined;
      if (!pc || typeof pc.getStats !== 'function') return;
      void pc
        .getStats()
        .then((stats) => {
          stats.forEach((report: any) => {
            if (peerState44(report?.type) === 'candidate_pair' && peerState44(report.state) === 'succeeded' && report.remoteCandidateId) { // R44
              const remote = stats.get(report.remoteCandidateId);
              const cType = remote?.candidateType || report?.candidateType;
              if (cType) {
                this.lastIceCandidateType = String(cType);
                connectivityEngine.setLastIceCandidateType(this.lastIceCandidateType);
              }
            }
          });
        })
        .catch(() => {});
    } catch {}
  }

  /** P2-28: a connection can stay `open` while the path is dead
   * (ICE disconnected, peer vanished without close). Reusing it made
   * every later request time out on the same corpse forever. */
  private isConnectionUsable(conn: DataConnection): boolean {
    if (!conn || !conn.open) return false;
    const pc: any = (conn as any).peerConnection;
    const ice = peerState44(pc?.iceConnectionState); // R44
    const cs = peerState44(pc?.connectionState);
    if (ice === 'disconnected' || ice === 'failed' || ice === 'closed') return false;
    if (cs === 'disconnected' || cs === 'failed' || cs === 'closed') return false;
    return true;
  }

  private evictConnection(targetId: string, conn: DataConnection): void {
    if (this.connections.get(targetId) === conn) {
      this.connections.delete(targetId);
    }
    // P1-3: an evicted connection is no longer the authenticated one.
    if (this.authenticatedConnections.get(targetId) === conn) {
      this.authenticatedConnections.delete(targetId);
    }
    try { conn.close(); } catch {}
  }

  private setupConnection(conn: DataConnection, inbound = false) {
    const targetId = conn.peer;
    // R18-8: remember direction. An INBOUND connection is whoever
    // dialed us claiming this peer id — unverified until it proves
    // the pairing token; it must never squat the paired device's
    // slot in the outbound-reuse map.
    if (inbound) (conn as any).__gluckInbound = true;

    conn.on('open', () => {
      // R12-12: a connection abandoned before it opened (connect
      // timeout / peer-unavailable / destroy) must not register itself
      // over a newer live connection when it finally opens late.
      if ((conn as any).__gluckAbandoned) {
        if (this.connections.get(targetId) === conn) {
          this.connections.delete(targetId);
        }
        try { conn.close(); } catch {}
        return;
      }
      // R18-8: an unverified inbound connection does not overwrite
      // an existing usable (outbound or authenticated) connection
      // for the same id — the impersonator dialing in as the paired
      // device used to take over its slot, and every later sync
      // reused the impersonator and failed auth without evicting it.
      const existing = this.connections.get(targetId);
      if (
        inbound && existing && existing !== conn &&
        this.isConnectionUsable(existing) &&
        (!(existing as any).__gluckInbound ||
          this.authenticatedConnections.get(targetId) === existing)
      ) {
        this.captureIceCandidateStats(conn);
        return;
      }
      this.connections.set(targetId, conn);
      this.captureIceCandidateStats(conn);
    });

    // S7-48: identity guards — a late close/error/ICE-failure from a
    // replaced connection must not evict the live connection registered
    // under the same target, nor settle another attempt's pending entry.
    conn.on('iceStateChanged', (rawState44: string) => {
      const state44 = peerState44(rawState44); // R44
      if (state44 === 'disconnected' || state44 === 'closed') {
        // P2-28: dead-but-open — drop from the reuse map so the next
        // request reconnects instead of timing out on this connection.
        if (this.connections.get(targetId) === conn) {
          this.connections.delete(targetId);
        }
        if (this.authenticatedConnections.get(targetId) === conn) {
          this.authenticatedConnections.delete(targetId);
        }
      }
      if (state44 === 'failed') {
        if (this.connections.get(targetId) === conn) {
          this.connections.delete(targetId);
        }
        if (this.authenticatedConnections.get(targetId) === conn) {
          this.authenticatedConnections.delete(targetId);
        }
        const pendingSet = this.pendingConnects.get(targetId);
        if (pendingSet) {
          for (const pending of Array.from(pendingSet)) {
            if (pending.conn !== conn) continue;
            clearTimeout(pending.timeout);
            this.removePendingConnect(targetId, pending);
            pending.reject(createP2pError('ICE_FAILED', 'WebRTC ICE negotiation failed (NAT/firewall blocked).'));
          }
        }
      }
    });

    conn.on('close', () => {
      if (this.connections.get(targetId) === conn) {
        this.connections.delete(targetId);
      }
      if (this.authenticatedConnections.get(targetId) === conn) {
        this.authenticatedConnections.delete(targetId);
      }
    });

    conn.on('error', () => {
      if (this.connections.get(targetId) === conn) {
        this.connections.delete(targetId);
      }
      if (this.authenticatedConnections.get(targetId) === conn) {
        this.authenticatedConnections.delete(targetId);
      }
    });

    conn.on('data', async (payload: any) => {
      // R12-12: never serve requests on an abandoned connection.
      if ((conn as any).__gluckAbandoned) return;
      if (payload?.type === 'request' && this.activeRouteHandler) {
        try {
          const responseData = await this.activeRouteHandler(payload.route, payload.data);
          conn.send({ type: 'response', id: payload.id, data: responseData });
        } catch (error: any) {
          const errorCode = getP2pErrorCode(error, 'STORAGE_SAVE_FAILED');
          conn.send({
            type: 'error',
            id: payload.id,
            errorCode,
            error: error?.message || 'Remote sync error'
          });
          // R18-8: an inbound connection that just failed
          // authentication is evicted from the reuse map (and
          // closed) instead of squatting the paired device's slot.
          // Pairing routes are exempt: a wrong PIN is not proof the
          // dialer is an impersonator of a paired device, and the
          // pairing flow may retry on the same connection.
          if (
            errorCode === 'UNAUTHORIZED_DEVICE' &&
            (conn as any).__gluckInbound &&
            payload.route !== '/api/sync/pair'
          ) {
            // Remove from the reuse map NOW, close after a short
            // delay so the error response above actually flushes
            // (closing a DataChannel can drop queued messages).
            if (this.connections.get(targetId) === conn) {
              this.connections.delete(targetId);
            }
            if (this.authenticatedConnections.get(targetId) === conn) {
              this.authenticatedConnections.delete(targetId);
            }
            setTimeout(() => { try { conn.close(); } catch {} }, 300);
          }
        }
      } else if (payload?.type === 'response') {
        const resolver = this.resolvers.get(payload.id);
        if (resolver) {
          clearTimeout(resolver.timeout);
          resolver.resolve(payload.data);
          this.resolvers.delete(payload.id);
        }
      } else if (payload?.type === 'error') {
        const resolver = this.resolvers.get(payload.id);
        if (resolver) {
          clearTimeout(resolver.timeout);
          const code = (payload.errorCode as P2pSyncErrorCode) || getP2pErrorCode(payload.error, 'STORAGE_SAVE_FAILED');
          resolver.reject(createP2pError(code, payload.error || 'Remote error'));
          this.resolvers.delete(payload.id);
        }
      }
    });
  }

  /**
   * Resolves the proper PeerJS ID for a given target identifier.
   * 6-digit numeric PIN -> 'glueck-pair-{hash}' (see formatPairingPinId)
   * Device ID -> 'glueck-dev-{deviceId}'
   */
  public resolveTargetPeerId(targetIdentifier: string): string {
    const cleaned = String(targetIdentifier || '').trim();
    if (cleaned.startsWith('glueck-')) {
      return cleaned;
    }
    if (/^\d{6}$/.test(cleaned)) {
      return formatPairingPinId(cleaned);
    }
    return formatDevicePeerId(cleaned);
  }

  /** P1-3: bind the current open connection to a target as authenticated.
   * R15-28: when expectedConnection is given (the exact connection
   * that answered the auth challenge), bind ONLY that object — a
   * replacement connection that took over the id while the proof was
   * being verified must not inherit the authenticated mark. */
  public markConnectionAuthenticated(
    targetIdentifier: string,
    expectedConnection?: unknown
  ): boolean {
    const targetId = this.resolveTargetPeerId(String(targetIdentifier || '').trim());
    const conn = this.connections.get(targetId);
    if (!conn || !conn.open) return false;
    if (expectedConnection !== undefined && conn !== expectedConnection) return false;
    this.authenticatedConnections.set(targetId, conn);
    return true;
  }

  /** R18-8: evict the connection registered for a target when it
   * is NOT the authenticated one (auth-challenge proof failed).
   * Without this the impersonator's inbound connection stayed in
   * the reuse map and every later sync reused it and failed, even
   * after the real device returned. Returns true when evicted. */
  public evictUnverifiedConnection(
    targetIdentifier: string,
    expectedConnection?: unknown
  ): boolean {
    const targetId = this.resolveTargetPeerId(String(targetIdentifier || '').trim());
    const conn = this.connections.get(targetId);
    if (!conn) return false;
    if (expectedConnection !== undefined && conn !== expectedConnection) return false;
    if (this.authenticatedConnections.get(targetId) === conn) return false;
    this.evictConnection(targetId, conn);
    return true;
  }

  async fetch(
    targetIdentifier: string,
    route: string,
    data: any,
    timeoutMs = 8000,
    opts?: {
      requireAuthenticatedConnection?: boolean;
      /** R15-28: receives the exact connection this request travels on. */
      captureConnection?: (connection: DataConnection) => void;
    }
  ): Promise<any> {
    if (!this.myDeviceId) {
      throw createP2pError('DEVICE_ID_MISSING', 'Local device ID is missing; cannot send P2P request.');
    }

    const cleanTarget = String(targetIdentifier || '').trim();
    if (!cleanTarget) {
      throw createP2pError('PEER_OFFLINE', 'Target peer identifier is empty.');
    }

    if (!this.peer || this.peer.destroyed || !this.brokerConnected) {
      const hostRes = await this.startHost(this.myDeviceId);
      if (!hostRes.brokerConnected || !this.peer || this.peer.destroyed) {
        throw createP2pError(
          hostRes.errorCode || 'BROKER_DOWN',
          hostRes.errorMessage || 'Signalling broker is unreachable.'
        );
      }
    }

    const targetId = this.resolveTargetPeerId(cleanTarget);
    const friendlyName = cleanTarget.replace(/^glueck-dev-|^glueck-pair-|^glueck-/, '');

    return new Promise((resolve, reject) => {
      let isSettled = false;
      const safeResolve = (val: any) => {
        if (!isSettled) {
          isSettled = true;
          resolve(val);
        }
      };
      const safeReject = (err: any) => {
        if (!isSettled) {
          isSettled = true;
          reject(err);
        }
      };

      const doRequest = (connection: DataConnection) => {
        const reqId =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : 'req_' + Date.now() + '_' + Math.random().toString(36).substring(2);

        const timeout = setTimeout(() => {
          this.resolvers.delete(reqId);
          // P2-28/R15-11: evict the dead-but-open connection — but
          // only when no other request is in flight on it; one slow
          // ping must not close the shared connection under an
          // exchange. The last pending request cleans up.
          const othersInFlight = Array.from(this.resolvers.values())
            .some((r) => r.connection === connection);
          if (!othersInFlight) this.evictConnection(targetId, connection);
          safeReject(createP2pError('TIMEOUT', `Request to ${friendlyName} timed out.`));
        }, timeoutMs);

        this.resolvers.set(reqId, { resolve: safeResolve, reject: safeReject, timeout, connection });
        try { opts?.captureConnection?.(connection); } catch {}

        try {
          connection.send({
            type: 'request',
            id: reqId,
            route,
            data
          });
        } catch (sendErr: any) {
          clearTimeout(timeout);
          this.resolvers.delete(reqId);
          if (this.connections.get(targetId) === connection) {
            this.connections.delete(targetId);
          }
          safeReject(
            createP2pError(getP2pErrorCode(sendErr, 'ICE_FAILED'), sendErr?.message || 'Failed sending WebRTC message.')
          );
        }
      };

      const existingConn = this.connections.get(targetId);
      if (opts?.requireAuthenticatedConnection) {
        // P1-3: secrets/data only ever travel on the exact connection
        // whose responder proved the pairing token. A dropped/replaced
        // connection means the current id holder is unauthenticated —
        // fail closed; the caller re-runs the challenge. P2-28: a
        // dead-but-open authenticated connection is likewise unusable
        // (fail closed, never silently reconnect unauthenticated).
        if (
          !existingConn ||
          !this.isConnectionUsable(existingConn) ||
          this.authenticatedConnections.get(targetId) !== existingConn
        ) {
          safeReject(
            createP2pError(
              'UNAUTHORIZED_DEVICE',
              'Sync peer connection is not authenticated. Reconnect and try again.'
            )
          );
          return;
        }
        doRequest(existingConn);
        return;
      }
      if (existingConn && this.isConnectionUsable(existingConn)) {
        doRequest(existingConn);
        return;
      }

      if (existingConn) {
        try {
          existingConn.close();
        } catch {}
        if (this.connections.get(targetId) === existingConn) {
          this.connections.delete(targetId);
        }
      }

      // S7-48: this attempt's own pending entry — handlers below remove
      // only this entry and evict only this connection, never a newer
      // attempt's registration under the same target.
      const pendingEntry: { reject: (err: any) => void; timeout: any; conn?: DataConnection } = {
        reject: (err: any) => {
          clearTimeout(pendingEntry.timeout);
          // Settle FIRST: closing the connection below can synchronously
          // fire its 'close' handler, which must not mask this error
          // (e.g. TIMEOUT) with a generic PEER_OFFLINE.
          safeReject(err);
          // R12-12: every reject of a pending connect is terminal for
          // its connection (timeout, peer-unavailable, ICE failure,
          // destroy). Mark + close it so a late 'open' cannot send the
          // request anyway or clobber the live connection registered
          // under this target by a newer attempt.
          const conn = pendingEntry.conn;
          if (conn) {
            (conn as any).__gluckAbandoned = true;
            if (this.connections.get(targetId) === conn) {
              this.connections.delete(targetId);
            }
            if (this.authenticatedConnections.get(targetId) === conn) {
              this.authenticatedConnections.delete(targetId);
            }
            try { conn.close(); } catch {}
          }
        },
        timeout: null
      };
      pendingEntry.timeout = setTimeout(() => {
        this.removePendingConnect(targetId, pendingEntry);
        pendingEntry.reject(createP2pError('TIMEOUT', `Connection to ${friendlyName} timed out (device may be offline).`));
      }, timeoutMs);
      const connectTimeout = pendingEntry.timeout;

      if (!this.pendingConnects.has(targetId)) {
        this.pendingConnects.set(targetId, new Set());
      }
      this.pendingConnects.get(targetId)!.add(pendingEntry);

      try {
        const conn = this.peer!.connect(targetId, { reliable: true });
        pendingEntry.conn = conn;
        this.setupConnection(conn);

        conn.on('open', () => {
          // R12-12: opened after the attempt already settled (connect
          // timeout / peer-unavailable / destroy) — abort: never send
          // the request, never register over a newer live connection.
          if (isSettled || (conn as any).__gluckAbandoned) {
            (conn as any).__gluckAbandoned = true;
            if (this.connections.get(targetId) === conn) {
              this.connections.delete(targetId);
            }
            if (this.authenticatedConnections.get(targetId) === conn) {
              this.authenticatedConnections.delete(targetId);
            }
            try { conn.close(); } catch {}
            return;
          }
          clearTimeout(connectTimeout);
          this.removePendingConnect(targetId, pendingEntry);
          this.connections.set(targetId, conn);
          this.captureIceCandidateStats(conn);
          doRequest(conn);
        });

        conn.on('iceStateChanged', (state: string) => {
          if (peerState44(state) === 'failed') { // R44
            clearTimeout(connectTimeout);
            this.removePendingConnect(targetId, pendingEntry);
            if (this.connections.get(targetId) === conn) {
              this.connections.delete(targetId);
            }
            safeReject(createP2pError('ICE_FAILED', 'WebRTC ICE negotiation failed (NAT/firewall blocked).'));
          }
        });

        conn.on('close', () => {
          if (this.connections.get(targetId) === conn) {
            this.connections.delete(targetId);
          }
          if (!isSettled) {
            clearTimeout(connectTimeout);
            this.removePendingConnect(targetId, pendingEntry);
            safeReject(createP2pError('PEER_OFFLINE', `Connection to ${friendlyName} closed before completing handshake.`));
          }
        });

        conn.on('error', (err: any) => {
          clearTimeout(connectTimeout);
          this.removePendingConnect(targetId, pendingEntry);
          if (this.connections.get(targetId) === conn) {
            this.connections.delete(targetId);
          }
          safeReject(createP2pError(getP2pErrorCode(err, 'ICE_FAILED'), err?.message || 'WebRTC connection failed.'));
        });
      } catch (e: any) {
        clearTimeout(connectTimeout);
        this.removePendingConnect(targetId, pendingEntry);
        safeReject(createP2pError(getP2pErrorCode(e, 'BROKER_DOWN'), e?.message || 'Unable to open P2P channel.'));
      }
    });
  }

  public destroy() {
    this.isDestroyed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.disablePairingPin();
    for (const [, conn] of this.connections) {
      try {
        conn.close();
      } catch {}
    }
    this.connections.clear();
    this.authenticatedConnections.clear();
    for (const [, res] of this.resolvers) {
      clearTimeout(res.timeout);
      res.reject(createP2pError('PEER_OFFLINE', 'Peer network destroyed.'));
    }
    this.resolvers.clear();
    for (const [, pendingSet] of this.pendingConnects) {
      for (const pending of Array.from(pendingSet)) {
        clearTimeout(pending.timeout);
        pending.reject(createP2pError('PEER_OFFLINE', 'Peer network destroyed.'));
      }
    }
    this.pendingConnects.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {}
      this.peer = null;
    }
    this.myId = null;
    this.myDeviceId = null;
    this.brokerConnected = false;
    this.lastHostErrorCode = null;
    this.lastHostErrorMessage = null;
    this.lastIssuedPin = null;
    this.lastIssuedPinExpiresAt = 0;
    this.consumedPairingPin = null;
    this.startHostPromise = null;
    this.startHostDeviceKey = null;
  }
}

export const peerNetwork = new PeerNetwork();

export function __setPeerConstructorForTests(ctor: PeerConstructor | null) {
  activePeerCtor = ctor || (DefaultPeerCtor as unknown as PeerConstructor);
}

export function __resetPeerNetworkForTests(timingOpts?: {
  brokerConnectTimeoutMs?: number;
  unavailableIdRetryDelaysMs?: number[];
}) {
  peerNetwork.destroy();
  peerNetwork.__setTimingForTests(timingOpts);
  recentP2pAttempts.length = 0;
}
