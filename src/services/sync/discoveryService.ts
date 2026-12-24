import { DiscoveredRoomDevice, PairedPeer } from '../../types';
import { formatDevicePeerId } from './peerNetwork';
import { isLegacyLanOnlyPeer } from './syncMigration';
import { sendHeartbeat } from './syncClient';
import { presenceService } from './presenceService';
import { presenceRoom } from './presenceRoom';

const REDISCOVERY_INTERVAL_MS = 30000;

export function resolvePeerP2pTarget(peer: PairedPeer | null | undefined): string | null {
  // Review23 round13: a whitespace id formatted to the bare
  // `glueck-dev-` prefix (whoever squats it) and a non-string id
  // (corrupt import) crashed on .trim().
  const deviceId = typeof peer?.deviceId === 'string' || typeof peer?.deviceId === 'number' ? String(peer.deviceId).trim() : ''; // R45
  if (!peer || !deviceId || isLegacyLanOnlyPeer(peer)) {
    return null;
  }
  return formatDevicePeerId(deviceId);
}

// Round13: the 30s loop, an `online` event, a visibility return and
// a manual refresh could all probe the same peer at once — duplicate
// authenticated heartbeats, and the older probe finishing last
// overwrote presence with staler truth. Coalesce in-flight probes
// per peer (token included: a re-paired row must probe afresh).
const inFlightProbes = new Map<string, Promise<boolean>>();

function probePeerOnce(peer: PairedPeer): Promise<boolean> {
  const deviceId = String(peer.deviceId).trim();
  const key = `${deviceId}\u0000${peer.pairingToken || ''}`;
  const existing = inFlightProbes.get(key);
  if (existing) return existing;
  const probe = (async (): Promise<boolean> => {
    try {
      const res = await sendHeartbeat(peer);
      presenceService.updatePresenceManually(deviceId, res.ok, res.latencyMs);
      return res.ok;
    } catch {
      presenceService.updatePresenceManually(deviceId, false);
      return false;
    }
  })();
  inFlightProbes.set(key, probe);
  const cleanup = () => {
    if (inFlightProbes.get(key) === probe) inFlightProbes.delete(key);
  };
  void probe.then(cleanup, cleanup);
  return probe;
}

/**
 * Probes all paired P2P peers directly via WebRTC ping and updates PresenceService.
 */
export async function rediscoverPairedPeers(
  pairedPeers: PairedPeer[]
): Promise<{ onlinePeerIds: string[]; checkedCount: number }> {
  // Review23 round6: duplicate paired rows probed/reported the same
  // device twice (checkedCount + online list inflated).
  const seenPeerIds = new Set<string>();
  const validPeers = (pairedPeers || []).filter((p) => {
    const id = typeof p?.deviceId === 'string' || typeof p?.deviceId === 'number' ? String(p.deviceId).trim() : '';
    if (!id || isLegacyLanOnlyPeer(p) || seenPeerIds.has(id)) return false;
    seenPeerIds.add(id);
    return true;
  });
  const onlinePeerIds: string[] = [];

  await Promise.all(
    validPeers.map(async (peer) => {
      // R20-syncfix (army15 #5): paired-peer rediscovery must be
      // AUTHENTICATED. The anonymous ping returns ok for whoever
      // currently holds the deterministic peer id on the public
      // broker — a squatter read as "device online", triggered
      // auto-sync, failed auth, and counted toward the quarantine
      // of the real device. sendHeartbeat proves the responder
      // with the pairing token first (fail-closed without one).
      if (await probePeerOnce(peer)) {
        onlinePeerIds.push(String(peer.deviceId).trim());
      }
    })
  );

  return {
    onlinePeerIds,
    checkedCount: validPeers.length
  };
}

/**
 * Returns online devices announced in the account-scoped presence room that are not yet actively paired.
 */
export function discoverNewDevices(pairedPeers: PairedPeer[] = []): DiscoveredRoomDevice[] {
  const activePairedIds = new Set(
    (pairedPeers || [])
      .filter((p) => (typeof p?.deviceId === 'string' || typeof p?.deviceId === 'number') && String(p.deviceId).trim() && !isLegacyLanOnlyPeer(p))
      .map((p) => String(p.deviceId).trim())
  );
  const seen = new Set<string>();
  return presenceRoom.getDiscoveredDevices().filter((d) => {
    const id = typeof d?.deviceId === 'string' || typeof d?.deviceId === 'number' ? String(d.deviceId).trim() : '';
    if (!id || activePairedIds.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export interface DiscoveryRefreshResult {
  roomStatus: string;
  discoveredCount: number;
  onlinePeerIds: string[];
  checkedCount: number;
}

/**
 * Device-bug fix: the discovery refresh button's actual scan.
 * Triggers a presence-room refresh (re-announce / rebroadcast /
 * re-election — same-account devices) AND an authenticated probe
 * of already-paired peers, then reports what is visible now.
 * Errors propagate so the button can surface them instead of
 * silently doing nothing.
 */
export async function refreshDiscovery(
  pairedPeers: PairedPeer[] = []
): Promise<DiscoveryRefreshResult> {
  const roomState = presenceRoom.refresh();
  const probe = await rediscoverPairedPeers(pairedPeers || []);
  // The holder's rebroadcast / our re-announce round-trip lands
  // asynchronously; give it a brief bounded window so the count
  // the button reports reflects the scan it just triggered.
  await new Promise((r) => setTimeout(r, 600));
  return {
    roomStatus: presenceRoom.getState().status || roomState.status,
    discoveredCount: discoverNewDevices(pairedPeers || []).length,
    onlinePeerIds: probe.onlinePeerIds,
    checkedCount: probe.checkedCount
  };
}

/**
 * Starts the automatic background rediscovery loop (startup, online, visibilitychange, and every 30s).
 */
export function startRediscoveryLoop(getPeers: () => PairedPeer[]): () => void {
  let probeRunning = false;
  let lastProbeStartedAt = 0;
  const runProbe = () => {
    // Round13: a throwing getPeers crashed loop startup (and every
    // interval tick); overlapping ticks stacked probes. Skip both.
    if (probeRunning) return;
    // Hang hunt 2026-12-24 (resume burst): visibility + online +
    // overdue 30s tick all probed in the same second on resume.
    if (Date.now() - lastProbeStartedAt < 5000) return;
    let peers: PairedPeer[] = [];
    try {
      peers = getPeers() || [];
    } catch {
      return;
    }
    if (peers.length > 0) {
      probeRunning = true;
      lastProbeStartedAt = Date.now();
      void rediscoverPairedPeers(peers)
        .catch(() => {})
        .finally(() => { probeRunning = false; });
    }
  };

  runProbe();

  const onOnline = () => runProbe();
  const onVisibility = () => {
    if (typeof document !== 'undefined' && String(document.visibilityState).trim().toLowerCase() === 'visible') {
      runProbe();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', onOnline);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
  }

  const intervalId = setInterval(runProbe, REDISCOVERY_INTERVAL_MS);

  return () => {
    clearInterval(intervalId);
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', onOnline);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
  };
}
