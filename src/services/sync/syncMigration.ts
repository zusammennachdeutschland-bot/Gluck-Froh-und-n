import { storage } from '../storageService';
// Bundle team E: mergeEngine on demand; runSyncMigration awaits it.
type MergeEngineModule = typeof import('./mergeEngine');
let mergeEngineModule: MergeEngineModule | null = null;
let mergeEnginePromise: Promise<MergeEngineModule> | null = null;
const preloadMergeEngine = (): Promise<MergeEngineModule> => {
  if (!mergeEnginePromise) {
    mergeEnginePromise = import('./mergeEngine')
      .then((m) => { mergeEngineModule = m; return m; })
      .catch((err) => { mergeEnginePromise = null; throw err; });
  }
  return mergeEnginePromise;
};
const isDeletedSyncRecord = (item: any): boolean => {
  if (mergeEngineModule) return mergeEngineModule.isDeletedSyncRecord(item);
  void preloadMergeEngine().catch(() => undefined);
  if (!item || typeof item !== 'object') return false;
  const status = typeof item.status === 'string' ? item.status.trim().toLowerCase() : '';
  return item.deleted === true || item.isDeleted === true || item.deletedFlag === true
    || status === 'deleted' || status === 'archived';
};
import {
  SyncStateMetadata,
  TeacherSettingsRecord,
  TeacherProfile,
  CURRENT_SYNC_PROTOCOL_VERSION,
  PairedPeer
} from '../../types';

const MIGRATION_KEYS = [
  'dl_groups',
  'dl_students',
  'dl_lessons',
  'dl_payments',
  'dl_notifications',
  'dl_quick_todos',
  'dl_certificates',
  'hod_german_students',
  'hod_complaints',
  'hod_student_action_plans',
  'hod_visit_records',
  'dl_school_notes',
  'dl_finance_accounts',
  'dl_finance_categories',
  'dl_finance_transactions',
  'dl_finance_recurring',
  'dl_finance_installments',
  // R20-data15: these were never stamped with sync metadata.
  'dl_lernstudio_sets',
  'dl_finance_notifications'
];

/** Round8: negative/fractional/NaN ports read as "not LAN" in
 * isLegacyLanOnlyPeer (port > 0 was the only check) yet un-paired a
 * valid P2P peer in migrateLegacyPeerRecords (port === 0 required).
 * One normalization: a real TCP port, else 0 (P2P). */
// R39: peer flags/stamps round-trip as 'نعم'/'false'/1 and ISO/seconds
// stamps — raw truthiness un-paired valid peers, claimed stored tokens
// that do not exist, and dedupe kept the stale peer row.
const boolishPeer39 = (v: unknown): boolean | undefined => {
  if (typeof v === 'boolean') return v;
  if (v === 1) return true;
  if (v === 0) return false;
  const t = typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase() : '';
  if (['true','yes','on','y','1','١','نعم','أيوه','ايوه'].includes(t)) return true;
  if (['false','no','off','n','0','٠','لا'].includes(t)) return false;
  return undefined;
};
const peerStampMs39 = (v: unknown): number => {
  const fold = (x: string) => x.replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g,
    (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0xFF10 ? 0xFF10 : d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
  const asNum = (x: unknown): number | null =>
    typeof x === 'number' && Number.isFinite(x) ? x
    : typeof x === 'string' && /^\d+(\.\d+)?$/.test(fold(x.trim())) ? Number(fold(x.trim())) : null;
  const raw = asNum(v);
  if (raw !== null && raw > 0) return raw >= 1e9 && raw <= 4.2e9 ? raw * 1000 : raw;
  if (typeof v === 'string' && v.trim()) {
    const t = Date.parse(fold(v.trim()));
    return Number.isFinite(t) && t > 0 ? t : 0;
  }
  if (v && typeof v === 'object') {
    const sec = asNum((v as any).seconds) ?? asNum((v as any)._seconds);
    if (sec !== null && sec > 0) return sec * 1000;
  }
  return 0;
};
const isP2pMarker39 = (v: unknown): boolean => {
  const t = typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase() : '';
  return ['p2p (webrtc)','p2p','p2p-webrtc','p2p_webrtc','webrtc'].includes(t); // R45
};
function normalizePeerPort(value: unknown): number {
  // R42: Number('٨٠٨٠')=NaN un-paired a LAN peer; Number(true)=1
  // invented a port. Shape-aware, bool never a port.
  const fold42 = (x: string) => x.normalize('NFKC').trim()
    .replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) =>
      String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0xFF10 ? 0xFF10 : d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
  const n = typeof value === 'number' ? value
    : typeof value === 'string' && /^\d+$/.test(fold42(value)) ? Number(fold42(value)) : NaN;
  return Number.isSafeInteger(n) && n > 0 && n <= 65535 ? n : 0;
}

/** Round8: duplicate deviceId rows (corrupt import / double pair)
 * were dialed twice and discovery counted one device twice. Keep
 * the row with the newest sync stamp per deviceId. */
function dedupePeersByDeviceId(peers: PairedPeer[]): PairedPeer[] {
  const byId = new Map<string, PairedPeer>();
  const noId: PairedPeer[] = [];
  for (const peer of peers) {
    const id = typeof peer.deviceId === 'string' || typeof peer.deviceId === 'number' ? String(peer.deviceId).trim() : ''; // R45
    if (!id) { noId.push(peer); continue; }
    const existing = byId.get(id);
    const stamp = (x: PairedPeer) => peerStampMs39(x.lastSyncedTimestamp); // R39
    if (!existing || stamp(peer) > stamp(existing)) byId.set(id, peer);
  }
  return [...byId.values(), ...noId];
}

function isNumericIpv4(value?: string): boolean {
  if (!value) return false;
  const folded45 = value.normalize('NFKC').trim()
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
      (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
  const parts45 = folded45.split('.');
  return parts45.length === 4 && parts45.every((x) => /^\d{1,3}$/.test(x) && Number(x) <= 255);
}

/**
 * Returns true if a paired peer is a legacy LAN-IP/PIN-as-IP record or was previously flagged as needing re-pairing.
 * Valid WebRTC P2P peers (`lastKnownIp === 'P2P (WebRTC)'` or `'P2P'` with `port === 0` and a stored token) return false.
 */
export function isLegacyLanOnlyPeer(peer: PairedPeer | null | undefined): boolean {
  if (!peer) return true;
  if (boolishPeer39(peer.requiresRePairing) === true) return true; // R39 'false' string

  const ip = String(peer.lastKnownIp || '').normalize('NFKC').trim()
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
      (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))); // R45
  const port = normalizePeerPort(peer.port);
  if (port > 0) return true;

  const isP2pMarker = isP2pMarker39(ip); // R39 padded/cased
  if (!isP2pMarker) {
    // Numeric PIN-as-IP, IPv4, or empty non-P2P host
    if (/^\d{6}$/.test(ip) || isNumericIpv4(ip) || ip.length > 0) {
      return true;
    }
    return true;
  }

  return false;
}

/**
 * Normalizes SyncStateMetadata for local persistence.
 * Keeps P2P peer auth tokens intact across restarts so Web + Android remain paired without Electron/KeyStore,
 * while ensuring valid P2P peers are cleanly typed.
 */
export function sanitizeSyncStateForStorage(state: SyncStateMetadata): SyncStateMetadata {
  if (!state) return state;
  // Round2-D: a null/primitive peer entry (corrupt dl_sync_state)
  // crashed sanitize — which runs on every sync-state persist, so
  // pairing/watermarks could never save again. Drop non-objects;
  // port Infinity/NaN persisted as null and read back as legacy.
  const cleanPeers: PairedPeer[] = Array.isArray(state.pairedPeers)
    ? dedupePeersByDeviceId(state.pairedPeers
        .filter((p) => p && typeof p === 'object')
        .map((p) => ({
          ...p,
          deviceId: typeof p.deviceId === 'string' || typeof p.deviceId === 'number' ? String(p.deviceId).trim() : p.deviceId, // R45
          ...(boolishPeer39(p.requiresRePairing) !== undefined
            ? { requiresRePairing: boolishPeer39(p.requiresRePairing) } : {}),
          port: normalizePeerPort(p.port),
          // A non-string token object can never authenticate; do not
          // let it claim a stored token exists.
          // Round14: a whitespace token claimed a stored credential
          // that could never authenticate.
          pairingToken: typeof p.pairingToken === 'string' && p.pairingToken.trim()
            ? p.pairingToken.trim() : undefined,
          hasStoredAuthToken: Boolean(
            (typeof p.pairingToken === 'string' && p.pairingToken.trim())
            || boolishPeer39(p.hasStoredAuthToken) === true // R39 'false' claimed token
          )
        })))
    : [];

  return {
    ...state,
    pairedPeers: cleanPeers
  };
}

/**
 * Strips sensitive pairing secrets (`pairingPin`, per-peer `pairingToken`) before displaying or exporting diagnostics.
 */
export function redactSyncStateForDiagnostics(state: SyncStateMetadata | null | undefined): any {
  if (!state) return null;
  const { pairingPin: _omitPin, ...restState } = state;
  return {
    ...restState,
    ...(typeof state.pairingPin === 'string' && state.pairingPin ? { pairingPin: '[REDACTED]' } : {}),
    pairedPeers: Array.isArray(state.pairedPeers)
      ? state.pairedPeers.filter((peer) => peer && typeof peer === 'object').map((peer) => {
          const { pairingToken, ...restPeer } = peer as any;
          // Round14: secret-shaped keys beyond pairingToken
          // (authToken/clientSecret from corrupt/imported records)
          // leaked whole into diagnostics exports.
          for (const k of Object.keys(restPeer)) {
            if (/token|secret|password|pin/i.test(k) && k !== 'hasStoredAuthToken') {
              restPeer[k] = restPeer[k] ? '[REDACTED]' : restPeer[k];
            }
          }
          return {
            ...restPeer,
            ...(pairingToken ? { pairingToken: '[REDACTED]' } : {}),
            hasStoredAuthToken: Boolean(pairingToken || peer.hasStoredAuthToken)
          };
        })
      : []
  };
}

/**
 * Generates a unique device ID for the local instance.
 */
function generateDeviceId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 11);
}

/**
 * Extracts a deterministic baseline timestamp from an existing record.
 */
function extractTimestamp(item: any): number {
  if (!item) return 0;
  // Round2-D: Infinity/far-future stamps were stamped onto migrated
  // records verbatim and won every merge forever.
  const sane = (ms: number): number =>
    Number.isFinite(ms) && ms > 0 && ms <= Date.now() + 5 * 60 * 1000 ? ms : 0;

  let timeValue: string | number | undefined;

  // R42: Arabic/ISO/{seconds}/epoch-sec stamps read 0 and migrated
  // records were stamped now, winning merges they should lose.
  const stamp42 = peerStampMs39(item.updatedAt);
  if (stamp42 > 0) return sane(stamp42);
  if (item.updatedAt) {
    return 0;
  } else if (item.createdAt) {
    timeValue = item.createdAt;
  } else if (item.joinedDate) {
    timeValue = item.joinedDate;
  } else if (item.date) {
    timeValue = item.time ? `${item.date}T${item.time}` : item.date;
  }

  if (timeValue !== undefined) {
    const ms42 = peerStampMs39(timeValue); // R42 shape-aware
    if (ms42 > 0) return sane(ms42);
    const parsed = new Date(timeValue as any).getTime();
    if (!isNaN(parsed)) {
      return sane(parsed);
    }
  }

  return 0;
}

/**
 * Safely creates or migrates the singleton TeacherSettingsRecord from dl_profile.
 */
export async function migrateTeacherSettings(localDeviceId: string): Promise<TeacherSettingsRecord> {
  const existingSettings = await storage.getItem<TeacherSettingsRecord[]>('dl_settings');
  if (
    Array.isArray(existingSettings) &&
    existingSettings.length > 0 &&
    existingSettings[0].id === 'singleton_teacher_settings'
  ) {
    return existingSettings[0];
  }

  const existingProfile = await storage.getItem<TeacherProfile>('dl_profile');
  const now = Date.now();

  const initialSettingsRecord: TeacherSettingsRecord = {
    id: 'singleton_teacher_settings',
    profile: existingProfile || {
      id: 'teacher_1',
      displayName: 'Teacher',
      email: '',
      avatarUrl: '',
      currency: 'EGP',
      language: 'de',
      isGoogleConnected: false,
      lastSyncedAt: null,
      workingHours: {
        workingDays: [1, 2, 3, 4, 5],
        startTime: '09:00',
        endTime: '21:00'
      },
      defaultZoomLink: '',
      defaultMeetLink: ''
    },
    schedulingPreferences: {
      defaultLessonDuration: 60,
      bufferBetweenLessonsMins: 15,
      autoAlertMinutes: 30
    },
    updatedAt: now,
    updatedByDeviceId: localDeviceId,
    originDeviceId: localDeviceId,
    originRevision: 1,
    deleted: false,
    syncedAt: now
  };

  await storage.setItem('dl_settings', [initialSettingsRecord]);
  return initialSettingsRecord;
}

/**
 * Migrates paired peer records when transitioning back to WebRTC P2P sync:
 * - Preserves valid `P2P (WebRTC)` / `P2P` peers with `port: 0` cleanly (clearing accidental `requiresRePairing` if a token is intact; keeping `requiresRePairing` if its token was wiped).
 * - Flags legacy LAN-IP (`192.168.x.x` / `port > 0`) or PIN-as-IP peers with `requiresRePairing: true` without deleting watermarks or user data.
 */
export function migrateLegacyPeerRecords(state: SyncStateMetadata): {
  migratedState: SyncStateMetadata;
  didChange: boolean;
} {
  if (!state || !Array.isArray(state.pairedPeers)) {
    return { migratedState: state, didChange: false };
  }

  let didChange = false;
  const objectPeers = state.pairedPeers
    .filter((rawPeer) => rawPeer && typeof rawPeer === 'object');
  const upgradedPeers: PairedPeer[] = objectPeers
    .map((rawPeer) => {
    const ip = String(rawPeer.lastKnownIp || '').trim();
    const port = normalizePeerPort(rawPeer.port);
    // Round14: a token held only in secure storage (Electron
    // KeyStore) has no pairingToken in the JS record — treating it
    // as tokenless flagged a paired device requiresRePairing and
    // cleared hasStoredAuthToken on every boot migration.
    const hasToken =
      (typeof rawPeer.pairingToken === 'string' && rawPeer.pairingToken.trim().length > 0) ||
      boolishPeer39(rawPeer.hasStoredAuthToken) === true; // R39 'نعم' tokenless
    const wasP2p =
      (isP2pMarker39(ip) || isP2pMarker39(rawPeer.legacyMigratedFrom)) && // R39 padded
      port === 0;

    if (wasP2p) {
      // Device-bug fix: a requiresRePairing flag set because the
      // other device rejected our token (UNAUTHORIZED_DEVICE — not
      // paired / revoked on that side) is REAL state, not an
      // accidental legacy flag. Clearing it on every boot revived
      // the dead pairing, auto-sync retried into the same rejection
      // forever, and the re-pair state never stuck. Only clear the
      // flag when no such rejection is recorded.
      if (hasToken && boolishPeer39(rawPeer.requiresRePairing) === true && rawPeer.lastErrorCode !== 'UNAUTHORIZED_DEVICE') {
        didChange = true;
        return {
          ...rawPeer,
          lastKnownIp: 'P2P (WebRTC)',
          port: 0,
          hasStoredAuthToken: true,
          requiresRePairing: false
        };
      }
      if (!hasToken && boolishPeer39(rawPeer.requiresRePairing) !== true) {
        didChange = true;
        return {
          ...rawPeer,
          lastKnownIp: 'P2P (WebRTC)',
          port: 0,
          hasStoredAuthToken: false,
          requiresRePairing: true,
          isOnline: false
        };
      }
      return {
        ...rawPeer,
        lastKnownIp: 'P2P (WebRTC)',
        port: 0,
        hasStoredAuthToken: hasToken || boolishPeer39(rawPeer.hasStoredAuthToken) === true
      };
    }

    // Legacy LAN-only peer or PIN-as-IP
    if (boolishPeer39(rawPeer.requiresRePairing) !== true || port > 0 || isNumericIpv4(ip) || /^\d{6}$/.test(ip)) {
      didChange = true;
      return {
        ...rawPeer,
        lastKnownIp: ip,
        port,
        requiresRePairing: true,
        isOnline: false,
        legacyMigratedFrom: rawPeer.legacyMigratedFrom || (isNumericIpv4(ip) ? 'lan_ip' : ip || 'legacy')
      };
    }

      return rawPeer;
    });

  // Round2-D: dropped null peers are a change worth persisting.
  if (upgradedPeers.length !== state.pairedPeers.length) didChange = true;
  // Round14: normalization-only upgrades ('P2P' -> 'P2P (WebRTC)',
  // port '0' -> 0, hasStoredAuthToken filled) returned didChange
  // false, so the original un-normalized state was handed back and
  // the cleanup never persisted.
  if (upgradedPeers.some((peer, i) => JSON.stringify(peer) !== JSON.stringify(objectPeers[i]))) {
    didChange = true;
  }
  // Round8: duplicate deviceId rows are a change worth persisting
  // (sanitize dedupes, but only runs when didChange is set).
  if (dedupePeersByDeviceId(upgradedPeers).length !== upgradedPeers.length) didChange = true;
  if (!didChange) {
    return { migratedState: state, didChange: false };
  }

  return {
    migratedState: sanitizeSyncStateForStorage({
      ...state,
      pairedPeers: upgradedPeers
    }),
    didChange: true
  };
}

/**
 * Executes Safe Multi-Version Sync Migration.
 */
export async function runSyncMigration(): Promise<void> {
  await preloadMergeEngine().catch(() => undefined);
  try {
    const existingState = await storage.getItem<SyncStateMetadata>('dl_sync_state');

    if (existingState && typeof existingState === 'object') {
      // R13-22: a state whose localDeviceId is missing/corrupt used to
      // fall into the full first-run migration below — a NEW identity,
      // every record re-stamped to it, and dl_sync_state overwritten
      // without pairedPeers/watermarks/PIN (everything unpaired). Keep
      // the state and only mint the missing id.
      const hadDeviceId = typeof existingState.localDeviceId === 'string' && existingState.localDeviceId.trim().length > 0;
      const localDeviceId = hadDeviceId ? existingState.localDeviceId : generateDeviceId();
      await migrateTeacherSettings(localDeviceId);

      const { migratedState, didChange } = migrateLegacyPeerRecords(existingState);
      const needsProtocolBump =
        !migratedState.protocolVersion || migratedState.protocolVersion < CURRENT_SYNC_PROTOCOL_VERSION;

      if (didChange || needsProtocolBump || !hadDeviceId) {
        await storage.setItem(
          'dl_sync_state',
          sanitizeSyncStateForStorage({
            ...migratedState,
            localDeviceId,
            protocolVersion: Math.max(CURRENT_SYNC_PROTOCOL_VERSION,
              Number.isFinite(migratedState.protocolVersion) ? migratedState.protocolVersion : 0)
          })
        );
      }
      // R13-22: a completed migration's pre-migration snapshot is a
      // full-dataset copy that was never deleted — drop any leftover.
      try { await storage.removeItem('dl_backup_premigration_snapshot'); } catch {}
      return;
    }

    const localDeviceId = generateDeviceId();

    const snapshot: Record<string, any[]> = {};
    for (const key of MIGRATION_KEYS) {
      const data = await storage.getItem<any[]>(key);
      snapshot[key] = Array.isArray(data) ? data : [];
    }

    const serializedSnapshot = JSON.stringify(snapshot);
    await storage.setItem('dl_backup_premigration_snapshot', serializedSnapshot);

    const readBackString = await storage.getItem<string>('dl_backup_premigration_snapshot');
    if (!readBackString) {
      throw new Error('Sync Migration Aborted: Snapshot verification failed (empty read).');
    }

    let parsedSnapshot: Record<string, any[]>;
    try {
      parsedSnapshot = JSON.parse(readBackString);
    } catch {
      throw new Error('Sync Migration Aborted: Snapshot verification failed (parse error).');
    }

    const migratedData: Record<string, any[]> = {};
    for (const key of MIGRATION_KEYS) {
      const items = parsedSnapshot[key] || [];
      const seenIds = new Set<string>();

      // R20-data15: null/primitive entries became ghost records and
      // duplicate ids were renamed with references left behind. Skip
      // non-objects; drop later duplicates (first wins, references
      // keep pointing at the surviving record).
      migratedData[key] = items.flatMap((item, idx) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
        const itemId = item.id ? String(item.id) : `rec_${Date.now()}_${idx}`;
        if (seenIds.has(itemId)) return [];
        seenIds.add(itemId);
        return [{
          ...item,
          id: itemId,
          updatedAt: extractTimestamp(item) || Date.now(),
          updatedByDeviceId: localDeviceId,
          originDeviceId: localDeviceId,
          originRevision: 1,
          deleted: isDeletedSyncRecord(item), // Round33: 'false' string migrated as deleted:true
          version: 1
        }];
      });
    }

    for (const key of MIGRATION_KEYS) {
      await storage.setItem(key, migratedData[key]);
    }

    await migrateTeacherSettings(localDeviceId);

    const syncState: SyncStateMetadata = {
      localDeviceId,
      localDeviceName: 'My Device',
      localRevisionCounter: 1,
      peerWatermarkTable: {},
      protocolVersion: CURRENT_SYNC_PROTOCOL_VERSION
    };

    await storage.setItem('dl_sync_state', syncState);

    // R13-22: migration verified + applied — the snapshot has served
    // its purpose; keeping it forever wastes IndexedDB quota.
    try { await storage.removeItem('dl_backup_premigration_snapshot'); } catch {}

    console.log('Sync migration completed successfully.');
  } catch (error) {
    console.error('Critical Error during Sync Migration:', error);
    throw error;
  }
}
