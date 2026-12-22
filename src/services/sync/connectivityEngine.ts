import { SyncConnectionState, P2pSyncErrorCode } from '../../types';

type ConnectionListener = (state: SyncConnectionState) => void;

/** R14-48: inside Capacitor the page is served from the local bundle
 * (capacitor://localhost / https://localhost), so probing /favicon.ico
 * always succeeds offline and announced phantom internet. */
// R45: 'false'/'نعم' setter flags + Arabic/fullwidth host/protocol.
const boolish45 = (v: unknown): boolean | undefined => {
  if (typeof v === 'boolean') return v;
  if (v === 1) return true;
  if (v === 0) return false;
  if (typeof v === 'string') {
    const t = v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase();
    if (['true','yes','on','y','1','١','نعم','أيوه','ايوه'].includes(t)) return true;
    if (['false','no','off','n','0','٠','لا'].includes(t)) return false;
  }
  return undefined;
};
const num45 = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFKC').replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
    (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))).trim();
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
export function isLocalBundleOrigin(protocol: string, hostname: string): boolean {
  const proto45 = String(protocol || '').normalize('NFKC').trim().toLowerCase();
  const host = String(hostname || '').normalize('NFKC')
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
      (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)))
    .trim().toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  // Round9: 0.0.0.0 and *.localhost also serve the local bundle
  // (phantom internet), while 127.999.x.x is not a loopback address.
  const loopback127 = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  return proto45 === 'capacitor:' || proto45 === 'file:' ||
    host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '0.0.0.0' ||
    Boolean(loopback127 && loopback127.slice(1).every((o) => Number(o) <= 255));
}

export interface ConnectivityDetails {
  state: SyncConnectionState;
  brokerConnected: boolean;
  isSyncing: boolean;
  hasPeersReady: boolean;
  discoveredCount: number;
  lastBrokerErrorCode: P2pSyncErrorCode | null;
  lastErrorMessage: string | null;
  lastIceCandidateType: string | null;
}

class ConnectivityEngine {
  private currentState: SyncConnectionState = 'NETWORK_CONNECTED';
  private listeners: Set<ConnectionListener> = new Set();
  private checkInterval: ReturnType<typeof setInterval> | null = null;
  private isChecking = false;

  private brokerConnected = false;
  private isSyncing = false;
  private hasPeersReady = false;
  private discoveredCount = 0;
  private lastBrokerErrorCode: P2pSyncErrorCode | null = null;
  private lastErrorMessage: string | null = null;
  private lastIceCandidateType: string | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.handleNetworkChange(true));
      window.addEventListener('offline', () => this.handleNetworkChange(false));
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void this.checkConnectivity();
        }
      });
    }
  }

  public init() {
    if (this.checkInterval) return;
    void this.checkConnectivity();
    if (typeof window !== 'undefined') {
      this.checkInterval = setInterval(() => {
        void this.checkConnectivity();
      }, 30000);
    }
  }

  public getState(): SyncConnectionState {
    return this.currentState;
  }

  public getLastError(): string | null {
    return this.lastErrorMessage;
  }

  public getDetails(): ConnectivityDetails {
    return {
      state: this.currentState,
      brokerConnected: this.brokerConnected,
      isSyncing: this.isSyncing,
      hasPeersReady: this.hasPeersReady,
      discoveredCount: this.discoveredCount,
      lastBrokerErrorCode: this.lastBrokerErrorCode,
      lastErrorMessage: this.lastErrorMessage,
      lastIceCandidateType: this.lastIceCandidateType
    };
  }

  public getStatusSummary(): {
    code:
      | 'offline'
      | 'connecting'
      | 'signalling_unreachable'
      | 'id_in_use'
      | 'syncing'
      | 'discovered'
      | 'ready'
      | 'error';
    label: string;
  } {
    if (this.currentState === 'OFFLINE' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      return { code: 'offline', label: 'Offline — will sync when back online' };
    }
    if (this.currentState === 'SYNCING' || this.isSyncing) {
      return { code: 'syncing', label: 'Syncing…' };
    }
    if (this.currentState === 'SYNC_ERROR') {
      return {
        code: 'error',
        label: `Error: ${this.lastErrorMessage || 'Sync failed'}`
      };
    }
    if (!this.brokerConnected) {
      if (this.lastBrokerErrorCode === 'ID_IN_USE') {
        return {
          code: 'id_in_use',
          label: 'Error: Device ID already in use on another session'
        };
      }
      if (this.lastBrokerErrorCode === 'BROKER_DOWN') {
        return { code: 'signalling_unreachable', label: 'Signalling unreachable' };
      }
      return { code: 'connecting', label: 'Connecting to signalling…' };
    }
    if (this.discoveredCount > 0 && !this.hasPeersReady) {
      return {
        code: 'discovered',
        label: `Discovered ${this.discoveredCount} device${this.discoveredCount === 1 ? '' : 's'}`
      };
    }
    return { code: 'ready', label: 'P2P ready' };
  }

  public subscribe(listener: ConnectionListener): () => void {
    this.listeners.add(listener);
    // Round7: a throwing listener propagated out of subscribe (the
    // caller never got its unsubscribe) while staying registered.
    try { listener(this.currentState); } catch (err) {
      console.warn('[ConnectivityEngine] Listener error:', err);
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    for (const listener of this.listeners) {
      try {
        listener(this.currentState);
      } catch (err) {
        console.warn('[ConnectivityEngine] Listener error:', err);
      }
    }
  }

  private setState(newState: SyncConnectionState, errorMsg?: string) {
    if (errorMsg) {
      this.lastErrorMessage = errorMsg;
    } else if (newState !== 'SYNC_ERROR' && newState !== 'INTERNET_AVAILABLE') {
      this.lastErrorMessage = null;
    }

    // Perf 2026-12-22: notify only on a real transition. This used to
    // fire on every presence pulse (setPeersReady -> evaluateState ->
    // setState, every 12s) with the SAME state string, waking the
    // AppProvider render for nothing. Listeners receive only the
    // state string and get the current value on subscribe, so a
    // same-state notify carried no information.
    if (this.currentState !== newState) {
      this.currentState = newState;
      this.notify();
    }
  }

  public setBrokerStatus(connected: boolean, errorCode?: P2pSyncErrorCode | null, errorMessage?: string | null) {
    connected = boolish45(connected) ?? false; // R45 'false' read ready
    errorCode = (typeof errorCode === 'string'
      ? errorCode.normalize('NFKC').trim().toUpperCase().replace(/[\s-]+/g, '_') : errorCode) as any;
    this.brokerConnected = connected;
    if (connected) {
      this.lastBrokerErrorCode = null;
      this.lastErrorMessage = null;
    } else if (errorCode) {
      this.lastBrokerErrorCode = errorCode;
      if (errorMessage) {
        this.lastErrorMessage = errorMessage;
      }
    }
    this.evaluateState();
  }

  public setSyncing(syncing: boolean) {
    this.isSyncing = boolish45(syncing) ?? false;
    this.evaluateState();
  }

  public setPeersReady(ready: boolean) {
    this.hasPeersReady = boolish45(ready) ?? false;
    this.evaluateState();
  }

  public setDiscoveredCount(count: number) {
    // Round7: Infinity survived floor/max and the summary announced
    // "Discovered Infinity devices" forever.
    const count45 = num45(count); // R45 Arabic/string count
    const clean = count45 !== null ? Math.min(10000, Math.max(0, Math.floor(count45))) : 0;
    if (this.discoveredCount !== clean) {
      this.discoveredCount = clean;
      this.notify();
    }
  }

  public setLastIceCandidateType(candidateType: string | null) {
    const t45 = String(candidateType ?? '').normalize('NFKC').trim().toLowerCase();
    this.lastIceCandidateType = t45 ? t45.slice(0, 64) : null;
  }

  public setSyncError(error: string) {
    this.setState('SYNC_ERROR', error);
  }

  private handleNetworkChange(isOnline: boolean) {
    if (!isOnline) {
      this.brokerConnected = false;
      this.setState('OFFLINE');
    } else {
      void this.checkConnectivity();
    }
  }

  public async checkConnectivity(): Promise<SyncConnectionState> {
    if (this.isChecking) return this.currentState;
    this.isChecking = true;

    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this.setState('OFFLINE');
        return 'OFFLINE';
      }

      const hasInternet = await this.probeInternetReachability();
      if (!hasInternet) {
        this.setState('NETWORK_CONNECTED');
        return 'NETWORK_CONNECTED';
      }

      this.evaluateState(true);
      return this.currentState;
    } catch (err: any) {
      this.setState('NETWORK_CONNECTED', err?.message);
      return 'NETWORK_CONNECTED';
    } finally {
      this.isChecking = false;
    }
  }

  private evaluateState(internetConfirmed: boolean = true) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.setState('OFFLINE');
      return;
    }
    if (this.isSyncing) {
      this.setState('SYNCING');
      return;
    }
    if (!internetConfirmed && this.currentState === 'OFFLINE') {
      this.setState('NETWORK_CONNECTED');
      return;
    }
    if (!this.brokerConnected) {
      this.setState('INTERNET_AVAILABLE', this.lastErrorMessage || undefined);
      return;
    }
    if (this.hasPeersReady) {
      this.setState('SYNC_READY');
      return;
    }
    this.setState('BROKER_CONNECTED');
  }

  private async probeInternetReachability(): Promise<boolean> {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return true;
    // R14-48: local-bundle origin — the favicon is on-device. Ask the
    // native network plugin instead; fall back to navigator.onLine.
    try {
      const loc = window.location;
      if (loc && isLocalBundleOrigin(loc.protocol, loc.hostname)) {
        try {
          const { Network } = await import('@capacitor/network');
          const status = await Network.getStatus();
          // R41: native variant flags/types ('نعم', ' None ', fullwidth)
          const conn41 = (status as any).connected;
          const type41 = String((status as any).connectionType ?? '')
            .normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase();
          const connected41 = conn41 === true || conn41 === 1 || (typeof conn41 === 'string' &&
            ['true','yes','on','y','1','١','نعم','أيوه','ايوه'].includes(
              conn41.normalize('NFKC').trim().toLowerCase()));
          return connected41 && type41 !== 'none' && type41 !== 'لا_يوجد';
        } catch {
          return typeof navigator === 'undefined' || navigator.onLine !== false;
        }
      }
    } catch { /* fall through to the web probe */ }
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const response = await fetch(`/favicon.ico?_probe=${Date.now()}`, {
        method: 'HEAD',
        cache: 'no-store',
        signal: controller.signal
      }).catch(() => null);
      clearTimeout(timeout);
      return response !== null;
    } catch {
      return false;
    }
  }

  public destroy() {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
    this.brokerConnected = false;
    this.isSyncing = false;
    this.hasPeersReady = false;
    this.discoveredCount = 0;
    this.lastBrokerErrorCode = null;
    this.lastErrorMessage = null;
    this.lastIceCandidateType = null;
    this.currentState = 'NETWORK_CONNECTED';
    this.listeners.clear();
  }
}

export const connectivityEngine = new ConnectivityEngine();
