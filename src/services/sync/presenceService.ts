import { DevicePresenceState, PairedPeer } from '../../types';
import { sendHeartbeat } from './syncClient';
import { isLegacyLanOnlyPeer } from './syncMigration';

type PresenceListener = (presences: Map<string, DevicePresenceState>) => void;

const HEARTBEAT_INTERVAL_MS = 12000;
const PRESENCE_EXPIRATION_MS = 30000;

export class PresenceService {
  private activePresences: Map<string, DevicePresenceState> = new Map();
  private listeners: Set<PresenceListener> = new Set();
  private heartbeatTimer: any = null;
  private isRunning = false;
  // S7-49: pulse generation — only the newest pulse may apply results.
  // A slow heartbeat resolving after a newer pulse (or after stop()) used
  // to overwrite fresher state / mark a peer online after shutdown.
  private pulseGeneration = 0;
  private pulseInFlightGeneration = 0;
  private currentGetPeers: (() => PairedPeer[]) | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', () => this.handleUnload());
      window.addEventListener('pagehide', () => this.handleUnload());
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          this.pulseHeartbeats();
        }
      });
    }
  }

  public start(getPeers: () => PairedPeer[]) {
    this.currentGetPeers = getPeers;
    if (this.isRunning) return;
    this.isRunning = true;

    void this.pulse(getPeers);

    this.heartbeatTimer = setInterval(() => {
      if (this.currentGetPeers) {
        void this.pulse(this.currentGetPeers);
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  public stop() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.isRunning = false;
    // Invalidate any in-flight pulse: its results must not land.
    this.pulseGeneration += 1;
  }

  // Review23 round7: snapshots were shallow — a consumer mutating a
  // state object (isOnline=false) rewrote the service's own record.
  private snapshot(): Map<string, DevicePresenceState> {
    return new Map(Array.from(this.activePresences, ([id, s]) => [id, { ...s }]));
  }

  public subscribe(listener: PresenceListener): () => void {
    this.listeners.add(listener);
    try { listener(this.snapshot()); } catch (err) {
      console.warn('[PresenceService] Listener error:', err);
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getPresences(): Map<string, DevicePresenceState> {
    return this.snapshot();
  }

  public getDevicePresence(deviceId: string): DevicePresenceState | null {
    const state = this.activePresences.get(deviceId);
    return state ? { ...state } : null;
  }

  public updatePresenceManually(deviceId: string, isOnline: boolean, latencyMs?: number) {
    // Round7: non-string/whitespace ids and NaN/Infinity/negative
    // latencies were stored verbatim; arbitrary ids also grew the
    // map without bound (ghost prune only runs inside a pulse).
    const cleanId = typeof deviceId === 'string' ? deviceId.trim().slice(0, 256) : '';
    if (!cleanId) return;
    const cleanLatency = typeof latencyMs === 'number' && Number.isFinite(latencyMs) && latencyMs >= 0
      ? Math.min(latencyMs, 10 * 60 * 1000) : undefined;
    const existing = this.activePresences.get(cleanId);
    if (existing) {
      existing.isOnline = isOnline;
      existing.lastHeartbeat = isOnline ? Date.now() : existing.lastHeartbeat;
      if (cleanLatency !== undefined) {
        existing.latencyMs = cleanLatency;
      } else if (!isOnline) {
        existing.latencyMs = undefined;
      }
    } else {
      if (this.activePresences.size >= 500) return;
      this.activePresences.set(cleanId, {
        deviceId: cleanId,
        deviceName: 'Companion Device',
        isOnline,
        lastHeartbeat: isOnline ? Date.now() : 0,
        latencyMs: cleanLatency
      });
    }
    this.notify();
  }

  private async pulse(getPeers: () => PairedPeer[]) {
    // R14-49: on a slow network a heartbeat outlived the 12s interval;
    // every newer pulse superseded it via the generation guard, so its
    // result was always discarded and the peer never showed online.
    // Skip ticks while a pulse is in flight instead.
    if (this.pulseInFlightGeneration === this.pulseGeneration && this.pulseGeneration !== 0) return;
    const generation = ++this.pulseGeneration;
    this.pulseInFlightGeneration = generation;
    try {
      await this.pulseInner(getPeers, generation);
    } finally {
      if (this.pulseInFlightGeneration === generation) this.pulseInFlightGeneration = 0;
    }
  }

  private async pulseInner(getPeers: () => PairedPeer[], generation: number) {
    const isCurrent = () => generation === this.pulseGeneration && this.isRunning;
    // Round7: a throwing/non-array getPeers or null peer rows crashed
    // the pulse (unhandled rejection, presence frozen stale).
    let peers: PairedPeer[] = [];
    try {
      const rawPeers = getPeers();
      peers = Array.isArray(rawPeers) ? rawPeers.filter((p) => p && typeof p === 'object') : [];
    } catch {
      peers = [];
    }
    const now = Date.now();

    let changed = false;
    // S7-49: prune ghosts — presences for peers no longer paired used to
    // linger forever (and count as discovered/online in consumers).
    const currentPeerIds = new Set(peers.map((p) => p.deviceId).filter(Boolean));
    for (const deviceId of Array.from(this.activePresences.keys())) {
      if (!currentPeerIds.has(deviceId)) {
        this.activePresences.delete(deviceId);
        changed = true;
      }
    }
    for (const [, state] of this.activePresences.entries()) {
      if (state.isOnline && now - state.lastHeartbeat > PRESENCE_EXPIRATION_MS) {
        state.isOnline = false;
        state.latencyMs = undefined;
        changed = true;
      }
    }

    await Promise.all(
      peers.map(async (peer) => {
        if (!isCurrent()) return;
        if (!peer.deviceId) return; // Round7: no presence row keyed by ''/undefined
        if (isLegacyLanOnlyPeer(peer)) {
          const offlineState: DevicePresenceState = {
            deviceId: peer.deviceId,
            deviceName: peer.deviceName,
            isOnline: false,
            lastHeartbeat: peer.lastHeartbeat || 0,
            protocolVersion: peer.protocolVersion,
            supportedFeatures: peer.capabilities
          };
          this.activePresences.set(peer.deviceId, offlineState);
          changed = true;
          return;
        }

        try {
          const result = await sendHeartbeat(peer);
          if (!isCurrent()) return;

          const presence: DevicePresenceState = this.activePresences.get(peer.deviceId) || {
            deviceId: peer.deviceId,
            deviceName: peer.deviceName,
            isOnline: false,
            lastHeartbeat: 0,
            protocolVersion: peer.protocolVersion,
            supportedFeatures: peer.capabilities
          };

          if (result.ok) {
            presence.isOnline = true;
            presence.latencyMs = result.latencyMs;
            presence.lastHeartbeat = Date.now();
            presence.deviceName = peer.deviceName || presence.deviceName;
          } else {
            presence.isOnline = false;
            presence.latencyMs = undefined;
          }

          this.activePresences.set(peer.deviceId, presence);
          changed = true;
        } catch {
          if (!isCurrent()) return;
          const presence = this.activePresences.get(peer.deviceId);
          if (presence && presence.isOnline) {
            presence.isOnline = false;
            presence.latencyMs = undefined;
            changed = true;
          }
        }
      })
    );

    if (changed && isCurrent()) {
      this.notify();
    }
  }

  public pulseHeartbeats() {
    if (this.isRunning && this.currentGetPeers) {
      void this.pulse(this.currentGetPeers);
    } else if (this.isRunning) {
      this.notify();
    }
  }

  private handleUnload() {
    for (const [, state] of this.activePresences.entries()) {
      state.isOnline = false;
    }
    this.notify();
  }

  private notify() {
    for (const listener of this.listeners) {
      try {
        // Fresh snapshot per listener: one mutating consumer must
        // not rewrite what the next listener sees.
        listener(this.snapshot());
      } catch (err) {
        console.warn('[PresenceService] Listener error:', err);
      }
    }
  }
}

export const presenceService = new PresenceService();
