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
  if (!remoteHeader || typeof remoteHeader.protocolVersion !== 'number') {
    return {
      negotiatedVersion: 1,
      agreedCapabilities: ['core_entities'],
      status: 'compatible',
      isLegacy: true,
      message: 'Peer running legacy Sync Protocol v1. Operating in backward compatibility mode.'
    };
  }

  const remoteVersion = remoteHeader.protocolVersion;
  const remoteMinSupported = remoteHeader.minSupportedVersion ?? 1;

  // Review23 round5: PeerJS structured-clone can carry NaN/Infinity
  // (JSON cannot). Every comparison against NaN is false, so a NaN
  // version sailed through both boundary checks below and negotiated
  // "compatible" at version NaN; Infinity/fractional versions and a
  // NaN minSupported did the same. A present-but-invalid version is
  // not a legacy peer — refuse it instead of guessing.
  const isValidVersion = (v: unknown): v is number =>
    typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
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
  const agreedCapabilities = DEFAULT_CAPABILITIES.filter(cap => remoteCapabilities.includes(cap));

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
    hasAuthoritativeTombstones: payload.hasAuthoritativeTombstones ?? false,
    // H15/M1: delivery acks and deferral lists travel with the payload —
    // adapt must not strip them.
    ...(payload.appliedEventIds ? { appliedEventIds: payload.appliedEventIds } : {}),
    ...(payload.deferredRecordIds ? { deferredRecordIds: payload.deferredRecordIds } : {}),
    ...(payload.syncEvents ? { syncEvents: payload.syncEvents } : {}),
    ...(payload.requestFullSync ? { requestFullSync: true } : {}),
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
    (p) => !!p && typeof p === 'object' && !p.requiresRePairing && (
      (typeof p.deviceId === 'string' && p.deviceId.trim() === clean) ||
      (typeof p.pairingToken === 'string' && p.pairingToken.trim() !== '' && p.pairingToken.trim() === clean)
    )
  );
}

