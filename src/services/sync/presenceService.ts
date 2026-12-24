import { DevicePresenceState, PairedPeer } from '../../types';
import { sendHeartbeat } from './syncClient';
import { isLegacyLanOnlyPeer } from './syncMigration';

type PresenceListener = (presences: Map<string, DevicePresenceState>) => void;

const HEARTBEAT_INTERVAL_MS = 12000;
const PRESENCE_EXPIRATION_MS = 30000;
// Hang fix 2026-12-24: a resume (visibility return) right after a
// scheduled pulse must not burst a second heartbeat round onto the
// tap path. Explicit pulseHeartbeats()/start() are never throttled.
const RESUME_PULSE_THROTTLE_MS = 3000;

function sameCapabilities(
  a: DevicePresenceState['supportedFeatures'],
  b: DevicePresenceState['supportedFeatures']
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((cap, i) => cap === b[i]);
}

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
  private lastPulseStartedAt = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', () => this.handleUnload());
      window.addEventListener('pagehide', () => this.handleUnload());
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          // Resume throttle: state from a pulse <3s ago is fresh;
          // the 12s interval covers the next check.
          if (Date.now() - this.lastPulseStartedAt < RESUME_PULSE_THROTTLE_MS) return;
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

  public subscribe(listener: PresenceListener): () => void {
    this.listeners.add(listener);
    listener(new Map(this.activePresences));
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getPresences(): Map<string, DevicePresenceState> {
    return new Map(this.activePresences);
  }

  public getDevicePresence(deviceId: string): DevicePresenceState | null {
    return this.activePresences.get(deviceId) || null;
  }

  public updatePresenceManually(deviceId: string, isOnline: boolean, latencyMs?: number) {
    if (!deviceId) return;
    const existing = this.activePresences.get(deviceId);
    // Hang fix 2026-12-24: notify only on a new entry or an
    // online/offline flip. Steady-state probes (discovery every
    // 30s, sync success) update heartbeat/latency silently instead
    // of re-rendering every presence consumer.
    const visibleChange = !existing || existing.isOnline !== isOnline;
    if (existing) {
      existing.isOnline = isOnline;
      existing.lastHeartbeat = isOnline ? Date.now() : existing.lastHeartbeat;
      if (typeof latencyMs === 'number') {
        existing.latencyMs = latencyMs;
      } else if (!isOnline) {
        existing.latencyMs = undefined;
      }
    } else {
      this.activePresences.set(deviceId, {
        deviceId,
        deviceName: 'Companion Device',
        isOnline,
        lastHeartbeat: isOnline ? Date.now() : 0,
        latencyMs
      });
    }
    if (visibleChange) this.notify();
  }

  private async pulse(getPeers: () => PairedPeer[]) {
    // R14-49: on a slow network a heartbeat outlived the 12s interval;
    // every newer pulse superseded it via the generation guard, so its
    // result was always discarded and the peer never showed online.
    // Skip ticks while a pulse is in flight instead.
    if (this.pulseInFlightGeneration === this.pulseGeneration && this.pulseGeneration !== 0) return;
    this.lastPulseStartedAt = Date.now();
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
    const peers = getPeers() || [];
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
        if (!peer.deviceId || isLegacyLanOnlyPeer(peer)) {
          // Hang fix 2026-12-24: compare BEFORE mutating the shared
          // entry; a steady legacy peer used to notify (re-render
          // every consumer) on every 12s pulse.
          const existing = this.activePresences.get(peer.deviceId);
          if (
            !existing ||
            existing.isOnline !== false ||
            existing.deviceName !== peer.deviceName ||
            existing.protocolVersion !== peer.protocolVersion ||
            !sameCapabilities(existing.supportedFeatures, peer.capabilities)
          ) {
            changed = true;
          }
          const offlineState: DevicePresenceState = existing || {
            deviceId: peer.deviceId,
            deviceName: peer.deviceName,
            isOnline: false,
            lastHeartbeat: peer.lastHeartbeat || 0,
            protocolVersion: peer.protocolVersion,
            supportedFeatures: peer.capabilities
          };
          offlineState.deviceName = peer.deviceName;
          offlineState.isOnline = false;
          offlineState.lastHeartbeat = peer.lastHeartbeat || 0;
          offlineState.protocolVersion = peer.protocolVersion;
          offlineState.supportedFeatures = peer.capabilities;
          this.activePresences.set(peer.deviceId, offlineState);
          return;
        }

        try {
          const result = await sendHeartbeat(peer);
          if (!isCurrent()) return;

          // Hang fix 2026-12-24: compare BEFORE mutating the shared
          // entry. Only a new entry or a visible field change
          // (online flip, name, protocol, capabilities) notifies;
          // lastHeartbeat/latencyMs update silently, so latency
          // refreshes on the next transition/render, not every 12s.
          const existing = this.activePresences.get(peer.deviceId);
          const isOnline = result.ok;
          const deviceName = isOnline
            ? peer.deviceName || existing?.deviceName || peer.deviceName
            : existing?.deviceName ?? peer.deviceName;
          if (
            !existing ||
            existing.isOnline !== isOnline ||
            existing.deviceName !== deviceName ||
            existing.protocolVersion !== peer.protocolVersion ||
            !sameCapabilities(existing.supportedFeatures, peer.capabilities)
          ) {
            changed = true;
          }

          const presence: DevicePresenceState = existing || {
            deviceId: peer.deviceId,
            deviceName: peer.deviceName,
            isOnline: false,
            lastHeartbeat: 0,
            protocolVersion: peer.protocolVersion,
            supportedFeatures: peer.capabilities
          };

          presence.isOnline = isOnline;
          presence.deviceName = deviceName;
          presence.protocolVersion = peer.protocolVersion;
          presence.supportedFeatures = peer.capabilities;
          if (isOnline) {
            presence.latencyMs = result.latencyMs;
            presence.lastHeartbeat = Date.now();
          } else {
            presence.latencyMs = undefined;
          }

          this.activePresences.set(peer.deviceId, presence);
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
    let anyOnline = false;
    for (const [, state] of this.activePresences.entries()) {
      if (state.isOnline) anyOnline = true;
      state.isOnline = false;
    }
    if (anyOnline) this.notify();
  }

  private notify() {
    const snapshot = new Map(this.activePresences);
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch (err) {
        console.warn('[PresenceService] Listener error:', err);
      }
    }
  }
}

export const presenceService = new PresenceService();
