import { 
  CURRENT_SYNC_PROTOCOL_VERSION, 
  MIN_SUPPORTED_SYNC_PROTOCOL_VERSION, 
  APP_BUILD_VERSION, 
  DEFAULT_CAPABILITIES, 
  ProtocolHeader, 
  SyncCapability,
  SyncDeltaPayload,
  PairedPeer
} from '../../types';

// R42: peer header numerics/flags round-trip as Arabic/string shapes.
const numShape42 = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFKC').trim()
    .replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) =>
      String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0xFF10 ? 0xFF10 : d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
const boolish42 = (v: unknown): boolean | undefined => {
  if (typeof v === 'boolean') return v;
  if (v === 1) return true;
  if (v === 0) return false;
  const t = typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase() : '';
  if (['true','yes','on','y','1','١','نعم','أيوه','ايوه'].includes(t)) return true;
  if (['false','no','off','n','0','٠','لا'].includes(t)) return false;
  return undefined;
};

export interface NegotiationResult {
  negotiatedVersion: number;
  agreedCapabilities: SyncCapability[];
  status: 'compatible' | 'upgrade_required' | 'incompatible';
  isLegacy: boolean;
  message?: string;
}

/**
 * Creates a standard ProtocolHeader for outbound requests and responses.
 */
export function createProtocolHeader(customCapabilities?: SyncCapability[]): ProtocolHeader {
  return {
    protocolVersion: CURRENT_SYNC_PROTOCOL_VERSION,
    minSupportedVersion: MIN_SUPPORTED_SYNC_PROTOCOL_VERSION,
    appVersion: APP_BUILD_VERSION,
    capabilities: customCapabilities || DEFAULT_CAPABILITIES,
    timestamp: Date.now()
  };
}

/**
 * Negotiates protocol version and agreed capabilities between local device and remote peer.
 * Gracefully handles legacy peers (v1) that do not send a ProtocolHeader.
 */
export function negotiateProtocol(remoteHeader?: ProtocolHeader): NegotiationResult {
  // Legacy peer fallback: If no header is provided, assume Version 1 with core entities only
  // R42: a PRESENT version '٢' read as legacy v1 (settings/todos
  // stripped); only an absent version is a legacy peer.
  if (!remoteHeader || (remoteHeader as any).protocolVersion === undefined
    || (remoteHeader as any).protocolVersion === null) {
    return {
      negotiatedVersion: 1,
      agreedCapabilities: ['core_entities'],
      status: 'compatible',
      isLegacy: true,
      message: 'Peer running legacy Sync Protocol v1. Operating in backward compatibility mode.'
    };
  }

  const remoteVersion = numShape42(remoteHeader.protocolVersion as unknown);
  const remoteMinSupported = (remoteHeader as any).minSupportedVersion === undefined
    || (remoteHeader as any).minSupportedVersion === null
    ? 1 : numShape42(remoteHeader.minSupportedVersion as unknown);

  // Review23 round5: PeerJS structured-clone can carry NaN/Infinity
  // (JSON cannot). Every comparison against NaN is false, so a NaN
  // version sailed through both boundary checks below and negotiated
  // "compatible" at version NaN; Infinity/fractional versions and a
  // NaN minSupported did the same. A present-but-invalid version is
  // not a legacy peer — refuse it instead of guessing.
  const isValidVersion = (v: unknown): v is number =>
    typeof v === 'number' && Number.isSafeInteger(v) && v >= 0; // R42 pre-parsed
  if (!isValidVersion(remoteVersion) || !isValidVersion(remoteMinSupported)) {
    return {
      negotiatedVersion: 0,
      agreedCapabilities: [],
      status: 'incompatible',
      isLegacy: false,
      message: 'Remote device sent an invalid sync protocol version.'
    };
  }

  // Check version support boundaries
  if (remoteVersion < MIN_SUPPORTED_SYNC_PROTOCOL_VERSION) {
    return {
      negotiatedVersion: 0,
      agreedCapabilities: [],
      status: 'upgrade_required',
      isLegacy: false,
      message: `Remote device is running an outdated sync protocol (v${remoteVersion}). Minimum required is v${MIN_SUPPORTED_SYNC_PROTOCOL_VERSION}.`
    };
  }

  if (CURRENT_SYNC_PROTOCOL_VERSION < remoteMinSupported) {
    return {
      negotiatedVersion: 0,
      agreedCapabilities: [],
      status: 'upgrade_required',
      isLegacy: false,
      message: `This device requires an update to sync with the remote device (requires v${remoteMinSupported}+).`
    };
  }

  // Negotiate version: Minimum of both supported protocol versions
  const negotiatedVersion = Math.min(CURRENT_SYNC_PROTOCOL_VERSION, remoteVersion);

  // Compute capability intersection
  // Round14: a present header with non-array capabilities granted
  // core_entities the peer never claimed. Invalid shape = no caps.
  const remoteCapabilities = Array.isArray(remoteHeader.capabilities) ? remoteHeader.capabilities : [];
  // R42: padded/case/fullwidth capability spellings dropped agreed caps.
  const capSet42 = new Set(remoteCapabilities.map((c: unknown) =>
    typeof c === 'string' ? c.normalize('NFKC').trim().toLowerCase() : ''));
  const agreedCapabilities = DEFAULT_CAPABILITIES.filter(cap => capSet42.has(cap));

  return {
    negotiatedVersion,
    agreedCapabilities,
    status: 'compatible',
    isLegacy: negotiatedVersion === 1,
    message: `Negotiated Protocol v${negotiatedVersion} with ${agreedCapabilities.length} active capabilities.`
  };
}

/**
 * Checks if a specific capability was agreed upon during negotiation.
 */
export function isCapabilitySupported(agreedCapabilities: SyncCapability[], capability: SyncCapability): boolean {
  return agreedCapabilities.includes(capability);
}

/**
 * Adapts an outbound delta payload according to negotiated capabilities.
 * Filters out unsupported entities (e.g., settings on v1 peers) to guarantee backward compatibility.
 */
export function adaptOutboundPayloadForPeer(
  payload: SyncDeltaPayload,
  negotiatedVersion: number,
  agreedCapabilities: SyncCapability[]
): SyncDeltaPayload {
  const settingsRecord = Array.isArray(payload.records?.settings)
    ? payload.records.settings.find(s => s && s.id === 'singleton_teacher_settings')
    : undefined;
  const fallbackPurged = settingsRecord?.recentlyDeleted?.purgedRecords;
  const authoritativePurged = Array.isArray(payload.purgedRecords)
    ? payload.purgedRecords
    : Array.isArray(fallbackPurged)
    ? fallbackPurged
    : [];

  const adaptedPayload: SyncDeltaPayload = {
    header: createProtocolHeader(agreedCapabilities),
    senderDeviceId: payload.senderDeviceId,
    senderDeviceName: payload.senderDeviceName,
    peerWatermarks: payload.peerWatermarks,
    records: { ...payload.records },
    purgedRecords: authoritativePurged,
    // M1: never default an absent flag to authoritative — a peer that does
    // not claim tombstone authority (legacy peers send no flag) must not
    // be trusted as if it did. The receiver defers unknown records until
    // the sender's tombstones are known.
    hasAuthoritativeTombstones: boolish42(payload.hasAuthoritativeTombstones as unknown) === true, // R42 'false' truthy
    // H15/M1: delivery acks and deferral lists travel with the payload —
    // adapt must not strip them.
    ...(payload.appliedEventIds ? { appliedEventIds: payload.appliedEventIds } : {}),
    ...(payload.deferredRecordIds ? { deferredRecordIds: payload.deferredRecordIds } : {}),
    ...(payload.syncEvents ? { syncEvents: payload.syncEvents } : {}),
    ...(boolish42(payload.requestFullSync as unknown) === true ? { requestFullSync: true } : {}), // R42
    metadata: { totalEntitiesCount: 0 }
  };

  // If settings_sync is not supported by the peer, exclude settings to prevent peer ingestion errors,
  // while keeping top-level `purgedRecords` intact so tombstones are NEVER stripped!
  if (!isCapabilitySupported(agreedCapabilities, 'settings_sync') && adaptedPayload.records.settings) {
    delete adaptedPayload.records.settings;
  }

  // If todos_sync is not supported, exclude todos
  if (!isCapabilitySupported(agreedCapabilities, 'todos_sync') && adaptedPayload.records.todos) {
    delete adaptedPayload.records.todos;
  }

  // Round14: count AFTER capability stripping — the receiver's
  // completeness check compared against a count that included
  // settings/todos buckets that were never sent.
  // Review23 round5: a missing/non-array bucket must not crash the
  // adapt (or count a string bucket's characters as entities).
  adaptedPayload.metadata.totalEntitiesCount = Object.values(adaptedPayload.records ?? {}).reduce(
    (acc, curr) => acc + (Array.isArray(curr) ? curr.length : 0), 0);

  return adaptedPayload;
}

/**
 * Finds a registered paired peer that has not been flagged for re-pairing.
 * Raw auth token verification runs in platform secure storage (Electron main / AndroidKeyStore).
 */
export function findAuthenticatedPeer(
  pairedPeers: PairedPeer[] | undefined,
  deviceIdOrLegacyToken: string | undefined
): PairedPeer | undefined {
  if (!deviceIdOrLegacyToken || typeof deviceIdOrLegacyToken !== 'string' || !deviceIdOrLegacyToken.trim()) {
    return undefined;
  }
  const clean = deviceIdOrLegacyToken.trim();
  // Round14: junk peer rows (null/primitives from corrupt storage)
  // crashed the auth lookup; padded stored ids/tokens never matched.
  return (Array.isArray(pairedPeers) ? pairedPeers : []).find(
    (p) => !!p && typeof p === 'object' && boolish42(p.requiresRePairing as unknown) !== true && ( // R42 'false' blocked
      (typeof p.deviceId === 'string' && p.deviceId.trim() === clean) ||
      (typeof p.pairingToken === 'string' && p.pairingToken.trim() !== '' && p.pairingToken.trim() === clean)
    )
  );
}

