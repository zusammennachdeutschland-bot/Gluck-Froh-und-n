import {
  CURRENT_SYNC_PROTOCOL_VERSION,
  DEFAULT_CAPABILITIES,
  P2pSyncErrorCode,
  PairedPeer,
  SyncDeltaPayload
} from '../../types';
import { createProtocolHeader } from './protocolNegotiator';
import {
  countDeltaRecords,
  mergeResponseDeltas,
  splitDeltaByEntityType,
  SYNC_EXCHANGE_CHUNK_RECORD_THRESHOLD
} from './deltaBuilder';
import {
  formatDevicePeerId,
  formatPairingPinId,
  getP2pErrorCode,
  peerNetwork,
  recordP2pDiagnosticAttempt
} from './peerNetwork';
import { isLegacyLanOnlyPeer } from './syncMigration';
import type { GrammarPageImageChunk } from '../../shared/lernstudioPageImageStore';
import type { PageImageManifestEntry } from './syncOrchestrator';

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
      6000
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
 * Prefers deterministic `glueck-dev-${targetDeviceId}` when `targetDeviceId` is known,
 * falling back to ephemeral `glueck-${pin}` ONLY when `targetDeviceId` fails with `PEER_OFFLINE`.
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
  const cleanPin = String(pin || '').replace(/\D/g, '').slice(0, 6);

  if (!localDevice?.deviceId) {
    return {
      ok: false,
      errorCode: 'DEVICE_ID_MISSING',
      message: 'Local device ID is missing.'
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

  const candidates: Array<{ rawTarget: string; label: string }> = [];
  if (cleanTargetId && cleanTargetId !== cleanPin) {
    candidates.push({
      rawTarget: cleanTargetId,
      label: formatDevicePeerId(cleanTargetId)
    });
  }
  candidates.push({
    rawTarget: cleanPin,
    label: formatPairingPinId(cleanPin)
  });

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
      // that device — a different holder of the PIN/device ID must not be
      // paired under the expected identity. On the device-ID candidate we
      // may still fall through to the PIN candidate (and verify again);
      // a mismatch there is final.
      if (
        res && res.ok && res.deviceId && res.authToken &&
        cleanTargetId && cleanTargetId !== cleanPin &&
        String(res.deviceId) !== cleanTargetId
      ) {
        recordP2pDiagnosticAttempt({
          operation: 'pair',
          targetPeerId: candidate.label,
          ok: false,
          errorCode: 'UNAUTHORIZED_DEVICE',
          message: 'Pairing responder device ID does not match the expected device.',
          latencyMs
        });
        if (!isLast) {
          lastErrorCode = 'UNAUTHORIZED_DEVICE';
          lastErrorMessage = 'Pairing responder is not the expected device.';
          continue;
        }
        return {
          ok: false,
          errorCode: 'UNAUTHORIZED_DEVICE',
          message: 'Pairing responder is not the expected device.',
          latencyMs
        };
      }

      if (!res || !res.ok || !res.deviceId || !res.authToken) {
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
        deviceId: String(res.deviceId),
        deviceName: String(res.deviceName || 'Companion Device'),
        lastKnownIp: 'P2P (WebRTC)',
        port: 0,
        pairingToken: String(res.authToken),
        hasStoredAuthToken: true,
        requiresRePairing: false,
        // S8-34: pairing is not an exchange — no sync stamp yet.
        lastSyncedTimestamp: 0,
        hasCompletedExchange: false,
        isOnline: true,
        lastHeartbeat: now,
        protocolVersion: Number(res.protocolVersion) || CURRENT_SYNC_PROTOCOL_VERSION,
        capabilities:
          Array.isArray(res.capabilities) && res.capabilities.length > 0
            ? res.capabilities
            : DEFAULT_CAPABILITIES,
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

      // Fallback from deterministic device ID to PIN peer ID ONLY on PEER_OFFLINE
      if (!isLast && lastErrorCode === 'PEER_OFFLINE') {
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

export async function sendHeartbeat(
  peer: PairedPeer
): Promise<{
  ok: boolean;
  latencyMs?: number;
  errorCode?: P2pSyncErrorCode;
  message?: string;
}> {
  if (!peer || isLegacyLanOnlyPeer(peer)) {
    return {
      ok: false,
      errorCode: 'UNAUTHORIZED_DEVICE',
      message: 'Legacy device requires P2P re-pairing.'
    };
  }

  const startedAt = Date.now();
  const targetPeerId = formatDevicePeerId(peer.deviceId);
  try {
    await peerNetwork.fetch(
      peer.deviceId,
      '/api/sync/heartbeat',
      {
        deviceId: peerNetwork.myDeviceId,
        token: peer.pairingToken,
        header: createProtocolHeader()
      },
      5000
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
      25000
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

export async function exchangeDeltas(
  peer: PairedPeer,
  outboundDelta: SyncDeltaPayload
): Promise<ExchangeDeltasResult> {
  const startedAt = Date.now();
  const targetPeerId = formatDevicePeerId(peer.deviceId);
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
  const totalRecords = countDeltaRecords(outboundDelta);
  const chunks =
    totalRecords > SYNC_EXCHANGE_CHUNK_RECORD_THRESHOLD
      ? splitDeltaByEntityType(outboundDelta)
      : [];
  if (chunks.length <= 1) {
    return exchangeSingleDelta(peer, outboundDelta, startedAt, targetPeerId);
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
    responses.push(res.delta);
    lastIceCandidateType = res.iceCandidateType || lastIceCandidateType;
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
    const res = await peerNetwork.fetch(
      peer.deviceId,
      '/api/sync/page-images/manifest',
      {
        deviceId: peerNetwork.myDeviceId,
        token: peer.pairingToken,
        requestedImageIds,
        existingImageIds
      },
      12000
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
      12000
    );
    return res?.chunk || res || null;
  } catch {
    return null;
  }
}
