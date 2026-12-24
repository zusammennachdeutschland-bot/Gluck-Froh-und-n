import {
  CURRENT_SYNC_PROTOCOL_VERSION,
  DEFAULT_CAPABILITIES,
  P2pSyncErrorCode,
  PairedPeer,
  SyncCapability,
  SyncDeltaPayload
} from '../../types';
import { createProtocolHeader } from './protocolNegotiator';
import {
  assessChunkedResponseCompleteness,
  mergeResponseDeltas,
  shouldChunkDelta,
  splitDeltaByEntityType
} from './deltaBuilder';
import {
  createP2pError,
  formatDevicePeerId,
  formatPairingPinId,
  getP2pErrorCode,
  peerNetwork,
  recordP2pDiagnosticAttempt
} from './peerNetwork';
import { isLegacyLanOnlyPeer } from './syncMigration';
// R42: chunk index/total + auth ok round-trip as string/Arabic shapes.
const chunkNum42 = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFKC').trim()
    .replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) =>
      String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0xFF10 ? 0xFF10 : d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
  return /^\d+$/.test(t) ? Number(t) : null;
};
const okFlag42 = (v: unknown): boolean =>
  v === true || v === 1 || (typeof v === 'string' &&
    ['true','yes','on','y','1','١','نعم','أيوه','ايوه']
      .includes(v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()));
import { generatePeerAuthNonce, verifyPeerAuthProof } from './peerAuth';
import type { GrammarPageImageChunk } from '../../shared/lernstudioPageImageStore';
import type { PageImageManifestEntry } from './syncOrchestrator';

/**
 * P1-3: authenticate the responder BEFORE sending the pairing token
 * or any data. The deterministic PeerJS id can be held by a squatter
 * while the real device is offline; only the real paired device can
 * answer the nonce challenge with an HMAC proof keyed by the shared
 * pairing token. Fails closed: an old-build responder that does not
 * know the challenge route is treated as unauthenticated (both
 * devices must update), never as a reason to send secrets anyway.
 * On success the connection is bound as authenticated, and the
 * secret-bearing fetches require that exact connection.
 */
export async function authenticateResponder(args: {
  targetDeviceId: string;
  myDeviceId: string;
  pairingToken: string;
  timeoutMs?: number;
}): Promise<void> {
  const { targetDeviceId, myDeviceId, pairingToken } = args;
  if (!targetDeviceId || !myDeviceId || !pairingToken) {
    throw createP2pError('UNAUTHORIZED_DEVICE', 'Missing pairing credentials for peer authentication.');
  }
  const nonce = generatePeerAuthNonce();
  let res: any;
  // R15-28: remember the exact connection that answered the
  // challenge; only that object may be marked authenticated.
  let challengedConnection: unknown;
  try {
    res = await peerNetwork.fetch(
      targetDeviceId,
      '/api/sync/auth-challenge',
      { deviceId: myDeviceId, nonce, header: createProtocolHeader() },
      args.timeoutMs ?? 8000,
      { captureConnection: (conn) => { challengedConnection = conn; } }
    );
  } catch (err: any) {
    // R18-8: whoever answered could not prove itself — evict that
    // (possibly inbound-squatted) connection so the next attempt
    // dials out to the real device instead of reusing it forever.
    peerNetwork.evictUnverifiedConnection(targetDeviceId, challengedConnection);
    // Unsupported-route / unauthorized from an old or foreign holder
    // of the id: normalize to UNAUTHORIZED so callers never fall back
    // to sending the token. Genuine offline/timeout stays as-is.
    const code = getP2pErrorCode(err, 'PEER_OFFLINE');
    if (code === 'PEER_OFFLINE' && /unsupported/i.test(String(err?.message || ''))) {
      throw createP2pError(
        'UNAUTHORIZED_DEVICE',
        'The other device did not prove its identity (it may need an app update). Nothing was sent.'
      );
    }
    throw err;
  }
  const ok =
    res &&
    okFlag42(res.ok) && // R42 'true' auth reply rejected
    String(res.deviceId || '') === targetDeviceId &&
    (await verifyPeerAuthProof({
      pairingToken,
      nonce,
      responderDeviceId: targetDeviceId,
      initiatorDeviceId: myDeviceId,
      proof: res.proof
    }));
  if (!ok) {
    // R18-8: proof failed — evict the unverified connection.
    peerNetwork.evictUnverifiedConnection(targetDeviceId, challengedConnection);
    throw createP2pError(
      'UNAUTHORIZED_DEVICE',
      'The device answering is not the paired device. Nothing was sent.'
    );
  }
  if (!peerNetwork.markConnectionAuthenticated(targetDeviceId, challengedConnection)) {
    peerNetwork.evictUnverifiedConnection(targetDeviceId, challengedConnection);
    throw createP2pError(
      'UNAUTHORIZED_DEVICE',
      'Sync peer connection dropped during authentication. Nothing was sent.'
    );
  }
}

export async function pingPeer(
  targetIdentifier: string,
  credentials?: { deviceId: string; token: string }
): Promise<{
  ok: boolean;
  deviceId?: string;
  deviceName?: string;
  protocolVersion?: number;
  capabilities?: any[];
  latencyMs?: number;
  errorCode?: P2pSyncErrorCode;
  message?: string;
}> {
  const startedAt = Date.now();
  const resolvedPeer = peerNetwork.resolveTargetPeerId(targetIdentifier);
  try {
    // P1-3: a credentialed ping carries the pairing token — prove the
    // responder first. Anonymous ping (discovery) sends no secret.
    const credentialed = Boolean(credentials?.deviceId && credentials?.token);
    if (credentialed) {
      await authenticateResponder({
        targetDeviceId: String(targetIdentifier || '').trim(),
        myDeviceId: credentials!.deviceId,
        pairingToken: credentials!.token,
        timeoutMs: 6000
      });
    }
    const res = await peerNetwork.fetch(
      targetIdentifier,
      '/api/sync/ping',
      {
        timestamp: Date.now(),
        header: createProtocolHeader(),
        // Tenth review: identity is only returned to a paired caller
        // proving its token; anonymous ping gets ok/protocol only.
        ...(credentials?.deviceId && credentials?.token
          ? { deviceId: credentials.deviceId, token: credentials.token }
          : {})
      },
      6000,
      credentialed ? { requireAuthenticatedConnection: true } : undefined
    );
    const latencyMs = Date.now() - startedAt;
    recordP2pDiagnosticAttempt({
      operation: 'ping',
      targetPeerId: resolvedPeer,
      ok: true,
      latencyMs,
      iceCandidateType: peerNetwork.lastIceCandidateType || undefined
    });
    return {
      ok: true,
      deviceId: res?.deviceId,
      deviceName: res?.deviceName,
      protocolVersion: res?.protocolVersion,
      capabilities: res?.capabilities,
      latencyMs
    };
  } catch (err: any) {
    const latencyMs = Date.now() - startedAt;
    const errorCode = getP2pErrorCode(err, 'PEER_OFFLINE');
    recordP2pDiagnosticAttempt({
      operation: 'ping',
      targetPeerId: resolvedPeer,
      ok: false,
      errorCode,
      message: err?.message,
      latencyMs
    });
    return {
      ok: false,
      errorCode,
      message: err?.message || 'Peer is offline.',
      latencyMs
    };
  }
}

/**
 * Initiates WebRTC P2P pairing with a remote Glück device.
 *
 * P1-3: the PIN is sent ONLY to the PIN-derived peer id
 * (`glueck-pair-<hash(pin)>`), never to the deterministic device id.
 * Anyone can squat `glueck-dev-<deviceId>` while the real device is
 * offline and harvest the PIN (then pair with the real device, or
 * impersonate it here); holding the PIN-derived id already requires
 * knowing the PIN, so the responder there is authenticated by
 * construction. The expected-device check below still applies when
 * the target device is known. A PIN-keyed HMAC challenge was rejected:
 * a 6-digit PIN proof is offline-brute-forceable and would bypass the
 * wrong-PIN lockout (see peerAuth.ts).
 */
export async function pairWithPeer(
  targetDeviceId: string,
  pin: string,
  localDevice: { deviceId: string; deviceName: string }
): Promise<{
  ok: boolean;
  peer?: PairedPeer;
  errorCode?: P2pSyncErrorCode;
  message?: string;
  latencyMs?: number;
}> {
  const cleanTargetId = String(targetDeviceId || '').trim();
  // Review23 round13: `.slice(0, 6)` silently turned a 7-digit entry
  // into a DIFFERENT valid PIN (burning lockout attempts / pairing
  // with whoever held that PIN), and letters were stripped away.
  // Grouped digits (`123 456`) are fine; anything else is invalid.
  const rawPin = String(pin || '').trim();
  const pinDigits = rawPin.replace(/\D/g, '');
  const cleanPin = /^[\d\s-]+$/.test(rawPin) && pinDigits.length === 6 ? pinDigits : '';

  if (!localDevice?.deviceId) {
    return {
      ok: false,
      errorCode: 'DEVICE_ID_MISSING',
      message: 'Local device ID is missing.'
    };
  }

  // R18-32: never pair with ourselves (own QR scanned / own id typed).
  if (cleanTargetId && cleanTargetId === String(localDevice.deviceId).trim()) {
    return {
      ok: false,
      errorCode: 'UNAUTHORIZED_DEVICE',
      message: 'A device cannot pair with itself.'
    };
  }

  if (cleanPin.length !== 6) {
    return {
      ok: false,
      errorCode: 'PIN_INVALID',
      message: 'Enter a valid 6-digit pairing code.'
    };
  }

  const payload = {
    deviceId: localDevice.deviceId,
    deviceName: localDevice.deviceName,
    pairingPin: cleanPin,
    header: createProtocolHeader()
  };

  // Device-bug fix: one bounded retry when the connection opened
  // then closed before the handshake completed (or ICE failed) —
  // a transient drop must not strand pairing half-done. A
  // peer-unavailable (nobody listening on that PIN) and PIN
  // rejections are NOT retried: the first would just fail again,
  // the second must never burn lockout attempts. If the first
  // attempt actually paired but its response was lost, the host
  // has consumed the PIN and the retry returns the actionable
  // PIN_EXPIRED "already used — enter the new code" state.
  const candidates: Array<{ rawTarget: string; label: string }> = [
    { rawTarget: cleanPin, label: formatPairingPinId(cleanPin) },
    { rawTarget: cleanPin, label: formatPairingPinId(cleanPin) }
  ];

  const startedAt = Date.now();
  let lastErrorCode: P2pSyncErrorCode = 'PEER_OFFLINE';
  let lastErrorMessage = 'Peer device could not be reached.';

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    const isLast = i === candidates.length - 1;

    try {
      const res = await peerNetwork.fetch(candidate.rawTarget, '/api/sync/pair', payload, 12000);
      const latencyMs = Date.now() - startedAt;

      // S7-46: when the expected device is known, the responder must BE
      // that device — a different holder of the PIN must not be paired
      // under the expected identity.
      const resDeviceId = typeof res?.deviceId === 'string' ? res.deviceId.trim() : '';
      const resAuthToken = typeof res?.authToken === 'string' ? res.authToken.trim() : '';
      if (
        res && res.ok && resDeviceId && resAuthToken &&
        cleanTargetId && cleanTargetId !== cleanPin &&
        resDeviceId !== cleanTargetId
      ) {
        recordP2pDiagnosticAttempt({
          operation: 'pair',
          targetPeerId: candidate.label,
          ok: false,
          errorCode: 'UNAUTHORIZED_DEVICE',
          message: 'Pairing responder device ID does not match the expected device.',
          latencyMs
        });
        // Team7 (2026-12-22): do NOT retry. The responder already
        // paired us and consumed the single-use PIN; a second
        // attempt on it only fails PIN_EXPIRED, replacing the real
        // reason (wrong device selected / code from another
        // device) and leaving that device holding a paired record
        // this side never stored. Name the one next step instead.
        return {
          ok: false,
          errorCode: 'UNAUTHORIZED_DEVICE',
          message: 'That code belongs to a different device than the one selected. Enter the new code shown on the selected device.',
          latencyMs
        };
      }

      // R18-32: the responder claims to BE this device — refuse the
      // self-pairing record even with a valid-looking token.
      if (res && res.ok && resDeviceId && resDeviceId === String(localDevice.deviceId).trim()) {
        return {
          ok: false,
          errorCode: 'UNAUTHORIZED_DEVICE',
          message: 'A device cannot pair with itself.',
          latencyMs
        };
      }

      // Round13: a whitespace-only authToken/deviceId counted as a
      // pairing — the stored peer could never authenticate again
      // yet showed requiresRePairing:false.
      if (!res || !res.ok || !resDeviceId || resDeviceId.length > 256
        || !resAuthToken || resAuthToken.length > 1024) {
        recordP2pDiagnosticAttempt({
          operation: 'pair',
          targetPeerId: candidate.label,
          ok: false,
          errorCode: 'PIN_INVALID',
          message: 'Remote peer returned an incomplete pairing response.',
          latencyMs
        });
        return {
          ok: false,
          errorCode: 'PIN_INVALID',
          message: 'Remote peer rejected pairing.',
          latencyMs
        };
      }

      const now = Date.now();
      const peer: PairedPeer = {
        deviceId: resDeviceId,
        deviceName: String(res.deviceName || 'Companion Device')
          .replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120) || 'Companion Device',
        lastKnownIp: 'P2P (WebRTC)',
        port: 0,
        pairingToken: resAuthToken,
        hasStoredAuthToken: true,
        requiresRePairing: false,
        // S8-34: pairing is not an exchange — no sync stamp yet.
        lastSyncedTimestamp: 0,
        hasCompletedExchange: false,
        isOnline: true,
        lastHeartbeat: now,
        protocolVersion:
          Number.isSafeInteger(res.protocolVersion) && res.protocolVersion > 0
            ? res.protocolVersion
            : CURRENT_SYNC_PROTOCOL_VERSION,
        capabilities: (() => {
          const known = new Set<string>([...DEFAULT_CAPABILITIES, 'binary_compression']);
          const caps: SyncCapability[] = Array.isArray(res.capabilities)
            ? Array.from(new Set(res.capabilities.filter(
              (c: unknown): c is SyncCapability =>
                typeof c === 'string' && known.has(c))))
            : [];
          return caps.length > 0 ? caps : DEFAULT_CAPABILITIES;
        })(),
        iceCandidateType: peerNetwork.lastIceCandidateType || undefined
      };

      recordP2pDiagnosticAttempt({
        operation: 'pair',
        targetPeerId: candidate.label,
        ok: true,
        latencyMs,
        iceCandidateType: peerNetwork.lastIceCandidateType || undefined
      });

      return { ok: true, peer, latencyMs };
    } catch (err: any) {
      lastErrorCode = getP2pErrorCode(err, 'PEER_OFFLINE');
      lastErrorMessage = err?.message || 'Pairing attempt failed.';
      recordP2pDiagnosticAttempt({
        operation: 'pair',
        targetPeerId: candidate.label,
        ok: false,
        errorCode: lastErrorCode,
        message: lastErrorMessage,
        latencyMs: Date.now() - startedAt
      });

      // Bounded handshake retry (see candidates above): only a
      // close-before-handshake or ICE failure earns the second try.
      const handshakeClosed =
        lastErrorCode === 'PEER_OFFLINE' &&
        /closed before completing handshake/i.test(lastErrorMessage);
      if (!isLast && (handshakeClosed || lastErrorCode === 'ICE_FAILED')) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
      break;
    }
  }

  return {
    ok: false,
    errorCode: lastErrorCode,
    message: lastErrorMessage,
    latencyMs: Date.now() - startedAt
  };
}

// Hang hunt 2026-12-24 (resume burst): on visibility return the
// presence pulse, the rediscovery probe and their overdue interval
// ticks all heartbeat the same peer at once — each is an
// authenticateResponder + WebRTC fetch with 5s timeouts. Coalesce
// in-flight heartbeats per device+token so concurrent callers share
// one probe and one result.
const inFlightHeartbeats = new Map<string, Promise<{
  ok: boolean;
  latencyMs?: number;
  errorCode?: P2pSyncErrorCode;
  message?: string;
}>>();

export function sendHeartbeat(
  peer: PairedPeer
): Promise<{
  ok: boolean;
  latencyMs?: number;
  errorCode?: P2pSyncErrorCode;
  message?: string;
}> {
  if (peer && typeof peer.deviceId === 'string' && peer.deviceId.trim()) {
    const key = `${peer.deviceId.trim()}\u0000${peer.pairingToken || ''}`;
    const existing = inFlightHeartbeats.get(key);
    if (existing) return existing;
    const probe = sendHeartbeatOnce(peer);
    inFlightHeartbeats.set(key, probe);
    const cleanup = () => {
      if (inFlightHeartbeats.get(key) === probe) inFlightHeartbeats.delete(key);
    };
    void probe.then(cleanup, cleanup);
    return probe;
  }
  return sendHeartbeatOnce(peer);
}

async function sendHeartbeatOnce(
  peer: PairedPeer
): Promise<{
  ok: boolean;
  latencyMs?: number;
  errorCode?: P2pSyncErrorCode;
  message?: string;
}> {
  // Round13: a null peer / non-string deviceId crashed on
  // formatDevicePeerId's .trim() before the try — callers got a
  // throw instead of the documented { ok: false } result.
  if (!peer || typeof peer.deviceId !== 'string' || !peer.deviceId.trim()
    || isLegacyLanOnlyPeer(peer)) {
    return {
      ok: false,
      errorCode: 'UNAUTHORIZED_DEVICE',
      message: 'Legacy device requires P2P re-pairing.'
    };
  }

  const startedAt = Date.now();
  const targetPeerId = formatDevicePeerId(peer.deviceId.trim());
  try {
    await authenticateResponder({
      targetDeviceId: peer.deviceId,
      myDeviceId: peerNetwork.myDeviceId || '',
      pairingToken: peer.pairingToken || '',
      timeoutMs: 5000
    });
    await peerNetwork.fetch(
      peer.deviceId,
      '/api/sync/heartbeat',
      {
        deviceId: peerNetwork.myDeviceId,
        token: peer.pairingToken,
        header: createProtocolHeader()
      },
      5000,
      { requireAuthenticatedConnection: true }
    );
    const latencyMs = Date.now() - startedAt;
    recordP2pDiagnosticAttempt({
      operation: 'heartbeat',
      targetPeerId,
      ok: true,
      latencyMs,
      iceCandidateType: peerNetwork.lastIceCandidateType || undefined
    });
    return { ok: true, latencyMs };
  } catch (err: any) {
    const latencyMs = Date.now() - startedAt;
    const errorCode = getP2pErrorCode(err, 'PEER_OFFLINE');
    recordP2pDiagnosticAttempt({
      operation: 'heartbeat',
      targetPeerId,
      ok: false,
      errorCode,
      message: err?.message,
      latencyMs
    });
    return {
      ok: false,
      latencyMs,
      errorCode,
      message: err?.message || 'Peer offline.'
    };
  }
}

type ExchangeDeltasResult = {
  ok: boolean;
  delta?: SyncDeltaPayload;
  errorCode?: P2pSyncErrorCode;
  message?: string;
  latencyMs?: number;
  iceCandidateType?: string;
};

/**
 * One exchange round-trip: sends a single delta and validates the
 * response. Extracted from exchangeDeltas so the chunked path below can
 * reuse the exact same request, validation, and diagnostic shape per
 * chunk. `startedAt`/`targetPeerId` are the outer call's, so the
 * diagnostic latency covers the whole exchange, not one chunk.
 */
async function exchangeSingleDelta(
  peer: PairedPeer,
  outboundDelta: SyncDeltaPayload,
  startedAt: number,
  targetPeerId: string
): Promise<ExchangeDeltasResult> {
  try {
    const res = await peerNetwork.fetch(
      peer.deviceId,
      '/api/sync/exchange',
      {
        delta: outboundDelta,
        token: peer.pairingToken,
        header: createProtocolHeader()
      },
      25000,
      { requireAuthenticatedConnection: true }
    );
    const latencyMs = Date.now() - startedAt;
    const delta = (res?.delta || res) as SyncDeltaPayload | undefined;

    if (!delta || !delta.records) {
      recordP2pDiagnosticAttempt({
        operation: 'exchange',
        targetPeerId,
        ok: false,
        errorCode: 'STORAGE_SAVE_FAILED',
        message: 'Peer returned an invalid sync delta response.',
        latencyMs
      });
      return {
        ok: false,
        errorCode: 'STORAGE_SAVE_FAILED',
        message: 'Peer returned an invalid sync delta response.',
        latencyMs
      };
    }

    const iceCandidateType = peerNetwork.lastIceCandidateType || undefined;
    recordP2pDiagnosticAttempt({
      operation: 'exchange',
      targetPeerId,
      ok: true,
      latencyMs,
      iceCandidateType
    });

    return {
      ok: true,
      delta,
      latencyMs,
      iceCandidateType
    };
  } catch (err: any) {
    const latencyMs = Date.now() - startedAt;
    const errorCode = getP2pErrorCode(err, 'PEER_OFFLINE');
    recordP2pDiagnosticAttempt({
      operation: 'exchange',
      targetPeerId,
      ok: false,
      errorCode,
      message: err?.message || 'P2P delta exchange failed.',
      latencyMs
    });
    return {
      ok: false,
      errorCode,
      message: err?.message || 'Peer is offline or unreachable.',
      latencyMs
    };
  }
}

/** R14-50: fetch response slices not yet received, via empty-delta
 * requests naming the wanted slice. Capped; a failed slice fails the
 * exchange honestly (next cycle re-sends, merges are idempotent). */
async function fetchRemainingResponseSlices(
  peer: PairedPeer,
  outboundDelta: SyncDeltaPayload,
  responses: SyncDeltaPayload[],
  startedAt: number,
  targetPeerId: string,
  iceCandidateType?: string
): Promise<ExchangeDeltasResult> {
  // R16-28: never truncate an over-cap/inconsistent total into a
  // partial merge — fail the exchange, next cycle retries whole.
  const initial = assessChunkedResponseCompleteness(responses);
  if (initial.inconsistent || initial.total === null) {
    return {
      ok: false,
      errorCode: 'STORAGE_SAVE_FAILED',
      message: 'Chunked sync response had inconsistent or over-cap slice metadata; nothing was applied.',
      latencyMs: Date.now() - startedAt
    };
  }
  const total = initial.total;
  const fetched = new Set(responses.map(r => chunkNum42(r.chunk?.index))
    .filter((i): i is number => i !== null)); // R42
  for (let idx = 0; idx < total; idx++) {
    if (fetched.has(idx)) continue;
    const emptyDelta: SyncDeltaPayload = {
      ...outboundDelta,
      records: {},
      purgedRecords: [],
      responseChunkIndex: idx
    };
    delete (emptyDelta as any).chunk;
    delete (emptyDelta as any).syncEvents;
    delete (emptyDelta as any).requestFullSync;
    // R16-28: the returned slice must BE the slice asked for, from
    // the same total — a repeated/clamped/unchunked reply used to
    // count as fetched while its records never arrived.
    const isWantedSlice = (r: ExchangeDeltasResult): boolean =>
      Boolean(r.ok && r.delta && r.delta.chunk
        && chunkNum42(r.delta.chunk.index) === idx && chunkNum42(r.delta.chunk.total) === total // R42
        // R19-17: the slice must belong to THIS exchange. A slice
        // stamped with another exchange's id is a different
        // exchange's records, however well the index lines up.
        // Unstamped = old-build responder (accepted; its cache is
        // still per-peer, so updating both devices closes this).
        && (!r.delta.exchangeId || !outboundDelta.exchangeId
          || r.delta.exchangeId === outboundDelta.exchangeId));
    let res = await exchangeSingleDelta(peer, emptyDelta, startedAt, targetPeerId);
    if (!isWantedSlice(res)) res = await exchangeSingleDelta(peer, emptyDelta, startedAt, targetPeerId);
    if (!isWantedSlice(res) || !res.delta) {
      return {
        ok: false,
        errorCode: res.errorCode || 'STORAGE_SAVE_FAILED',
        message: `Chunked sync response failed at slice ${idx + 1}/${total}: ${res.message || res.errorCode || 'peer returned the wrong slice'}`,
        latencyMs: Date.now() - startedAt
      };
    }
    responses.push(res.delta);
    fetched.add(idx);
  }
  const finalCheck = assessChunkedResponseCompleteness(responses);
  if (!finalCheck.complete) {
    return {
      ok: false,
      errorCode: 'STORAGE_SAVE_FAILED',
      message: `Chunked sync response incomplete (${total - finalCheck.missingIndices.length}/${total} slices); nothing was applied.`,
      latencyMs: Date.now() - startedAt
    };
  }
  return {
    ok: true,
    delta: mergeResponseDeltas(responses),
    latencyMs: Date.now() - startedAt,
    iceCandidateType
  };
}

export async function exchangeDeltas(
  peer: PairedPeer,
  outboundDeltaIn: SyncDeltaPayload
): Promise<ExchangeDeltasResult> {
  // R19-17: one exchange id for the whole call — every chunk and
  // slice-continuation request carries it (spreads below), and
  // the responder keys its response-slice cache by it, so two
  // overlapping exchanges with the same peer cannot serve each
  // other's slices.
  const exchangeId = 'xchg_' + Date.now().toString(36) + '_'
    + Math.random().toString(36).slice(2, 10)
    + Math.random().toString(36).slice(2, 6);
  const outboundDelta: SyncDeltaPayload = { ...outboundDeltaIn, exchangeId };
  const isForeignDelta = (d?: SyncDeltaPayload): boolean =>
    Boolean(d?.exchangeId && d.exchangeId !== exchangeId);
  const startedAt = Date.now();
  if (!peer || typeof peer.deviceId !== 'string' || !peer.deviceId.trim()) {
    return {
      ok: false,
      errorCode: 'UNAUTHORIZED_DEVICE',
      message: 'Paired device is missing its device ID.',
      latencyMs: 0
    };
  }
  const targetPeerId = formatDevicePeerId(peer.deviceId.trim());
  // F24 (fourth pass): a force-full sync is a single unchunked request
  // with a 25 s budget and no resume — a large dataset may never
  // complete it. Above the record threshold the delta is paginated by
  // entity type (splitDeltaByEntityType): each chunk is its own exchange
  // with its own 25 s budget, and the responses are merged back into one
  // delta for the caller. A failed chunk is retried once in place —
  // resume from the last acknowledged chunk — so an early chunk that the
  // peer already applied is never re-sent within this call. If a chunk
  // still fails, the exchange reports failure; the peer keeps the chunks
  // it already applied and the next cycle re-sends the whole delta
  // (merges are idempotent), so nothing is lost or half-applied.
  // P1-3: prove the responder holds the pairing token before the
  // first chunk (token + full delta) is sent. One challenge per
  // exchangeDeltas call; every chunk then requires that exact
  // authenticated connection, so a mid-exchange reconnect to a
  // squatter fails closed instead of leaking the next chunk.
  try {
    await authenticateResponder({
      targetDeviceId: peer.deviceId,
      myDeviceId: outboundDelta?.senderDeviceId || peerNetwork.myDeviceId || '',
      pairingToken: peer.pairingToken || ''
    });
  } catch (err: any) {
    const latencyMs = Date.now() - startedAt;
    const errorCode = getP2pErrorCode(err, 'PEER_OFFLINE');
    recordP2pDiagnosticAttempt({
      operation: 'exchange',
      targetPeerId,
      ok: false,
      errorCode,
      message: err?.message,
      latencyMs
    });
    return { ok: false, errorCode, message: err?.message || 'Peer authentication failed.', latencyMs };
  }
  const chunks = shouldChunkDelta(outboundDelta)
    ? splitDeltaByEntityType(outboundDelta)
    : [];
  if (chunks.length <= 1) {
    const single = await exchangeSingleDelta(peer, outboundDelta, startedAt, targetPeerId);
    if (single.ok && isForeignDelta(single.delta)) {
      return {
        ok: false,
        errorCode: 'STORAGE_SAVE_FAILED',
        message: 'Peer returned a slice from a different sync exchange; nothing was applied.',
        latencyMs: Date.now() - startedAt
      };
    }
    if (!single.ok || !single.delta?.chunk) return single;
    if (assessChunkedResponseCompleteness([single.delta]).complete) return single;
    // R14-50: response came back chunked — fetch the remaining slices.
    return fetchRemainingResponseSlices(peer, outboundDelta, [single.delta], startedAt, targetPeerId, single.iceCandidateType);
  }
  const responses: SyncDeltaPayload[] = [];
  let lastIceCandidateType: string | undefined;
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    let res = await exchangeSingleDelta(peer, chunk, startedAt, targetPeerId);
    if (!res.ok) {
      // Resume: retry just this chunk once before giving up.
      res = await exchangeSingleDelta(peer, chunk, startedAt, targetPeerId);
    }
    if (!res.ok || !res.delta) {
      const latencyMs = Date.now() - startedAt;
      recordP2pDiagnosticAttempt({
        operation: 'exchange',
        targetPeerId,
        ok: false,
        errorCode: res.errorCode || 'PEER_OFFLINE',
        message: `Chunked sync exchange failed at chunk ${i + 1}/${chunks.length}: ${res.message || res.errorCode || 'unknown error'}`,
        latencyMs
      });
      return {
        ok: false,
        errorCode: res.errorCode,
        message: `Chunked sync exchange failed at chunk ${i + 1}/${chunks.length}: ${res.message || res.errorCode || 'unknown error'}`,
        latencyMs
      };
    }
    if (isForeignDelta(res.delta)) {
      return {
        ok: false,
        errorCode: 'STORAGE_SAVE_FAILED',
        message: 'Peer returned a slice from a different sync exchange; nothing was applied.',
        latencyMs: Date.now() - startedAt
      };
    }
    responses.push(res.delta);
    lastIceCandidateType = res.iceCandidateType || lastIceCandidateType;
  }
  // R14-50: if the response has more slices than we sent chunks, fetch
  // the rest before merging.
  // R16-28: any chunk metadata means the set must prove complete;
  // incomplete/inconsistent goes through the validating fetch path
  // (which fails honestly) instead of merging partial as success.
  const completeness = assessChunkedResponseCompleteness(responses);
  if (!completeness.complete) {
    return fetchRemainingResponseSlices(peer, outboundDelta, responses, startedAt, targetPeerId, lastIceCandidateType);
  }
  const mergedDelta = mergeResponseDeltas(responses);
  const latencyMs = Date.now() - startedAt;
  return {
    ok: true,
    delta: mergedDelta,
    latencyMs,
    iceCandidateType: lastIceCandidateType
  };
}

export async function fetchPeerPageImageManifest(
  peer: PairedPeer,
  requestedImageIds: string[],
  existingImageIds: string[]
): Promise<{ availableImages: PageImageManifestEntry[] } | null> {
  try {
    await authenticateResponder({
      targetDeviceId: peer.deviceId,
      myDeviceId: peerNetwork.myDeviceId || '',
      pairingToken: peer.pairingToken || ''
    });
    const res = await peerNetwork.fetch(
      peer.deviceId,
      '/api/sync/page-images/manifest',
      {
        deviceId: peerNetwork.myDeviceId,
        token: peer.pairingToken,
        requestedImageIds,
        existingImageIds
      },
      12000,
      { requireAuthenticatedConnection: true }
    );
    return res && Array.isArray(res.availableImages) ? res : null;
  } catch {
    return null;
  }
}

export async function fetchPeerPageImageChunk(
  peer: PairedPeer,
  imageId: string,
  chunkIndex: number,
  chunkSizeChars?: number
): Promise<GrammarPageImageChunk | null> {
  try {
    await authenticateResponder({
      targetDeviceId: peer.deviceId,
      myDeviceId: peerNetwork.myDeviceId || '',
      pairingToken: peer.pairingToken || ''
    });
    const res = await peerNetwork.fetch(
      peer.deviceId,
      '/api/sync/page-images/chunk',
      {
        deviceId: peerNetwork.myDeviceId,
        token: peer.pairingToken,
        imageId,
        chunkIndex,
        chunkSizeChars
      },
      12000,
      { requireAuthenticatedConnection: true }
    );
    return res?.chunk || res || null;
  } catch {
    return null;
  }
}
