import React, { useState, useEffect, useCallback } from 'react';
import { DrillInPageShell } from '../../shared/components/DrillInPageShell';
import {
  X,
  LayoutDashboard,
  Smartphone,
  Send,
  History,
  Activity,
  Wrench,
  RefreshCw,
  Wifi,
  Cloud,
  CloudOff,
  Laptop,
  Plus,
  Radio,
  LogIn
} from 'lucide-react';
import {
  SyncConnectionState,
  DevicePresenceState,
  PairedPeer,
  PendingOutboxSummary,
  SyncHistoryEntry,
  SyncStateMetadata,
  P2pDiagnosticAttempt,
  P2pHostStartResult,
  PresenceRoomState
} from '../../types';
import { LinkedDevicesHub } from './LinkedDevicesHub';
import { PairingWizard } from './PairingWizard';
import { OutboxInspector } from './OutboxInspector';
import { SyncHistoryTimeline } from './SyncHistoryTimeline';
import { DiagnosticsCenter } from './DiagnosticsCenter';
import { RecoveryTools } from './RecoveryTools';
import { useApp } from '../../context/AppContext';
import {
  getLocalHostStatus,
  regeneratePairingPin,
  subscribeP2pHostStatus
} from '../../services/sync/localServer';
import { connectivityEngine } from '../../services/sync/connectivityEngine';
import { getUnresolvedIceFailure } from '../../services/sync/peerNetwork';
import { discoverNewDevices, refreshDiscovery } from '../../services/sync/discoveryService';
import { isLegacyLanOnlyPeer } from '../../services/sync/syncMigration';
import { runForceFullSyncForPeers } from '../../services/sync/autoSyncEngine';
import {
  getPendingHomeworkSyncCount,
  flushPendingHomeworkSyncQueue,
  syncAndFetchTeacherAssignments,
  isFirestoreReadQuotaExhausted
} from '../../shared/homeworkStorageSync';

export interface SyncCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  syncStatus: 'offline' | 'connected' | 'syncing';
  lastSyncTime: string;
  nextAutoSyncTime?: string;
  localDevice: { name: string; id: string };
  onRenameLocalDevice: (newName: string) => void;
  pairedPeers: PairedPeer[];
  onPair: (targetDeviceId: string, pairingPin: string) => Promise<void>;
  onForceSync: (peerId?: string) => void;
  onUnpair: (peerId: string) => void;
  onRenamePeer: (peerId: string, newName: string) => void;
  activityLogs?: any[];
  onStartHosting?: () => Promise<P2pHostStartResult>;
  onRegeneratePin?: () => Promise<P2pHostStartResult>;
  onRediscoverPeers?: () => Promise<any>;
  roomState?: PresenceRoomState | null;
  connectionState?: SyncConnectionState;
  devicePresences?: Map<string, DevicePresenceState>;
  syncState?: SyncStateMetadata | null;
  autoSyncEnabled?: boolean;
  onToggleAutoSync?: (enabled: boolean) => void;
  getPendingOutbox?: () => PendingOutboxSummary;
  getSyncHistory?: () => Promise<SyncHistoryEntry[]>;
  onClearSyncHistory?: () => Promise<void>;
  onForceFullSync?: (peerId?: string) => Promise<any>;
}

export const SyncCenterModal: React.FC<SyncCenterModalProps> = ({
  isOpen,
  onClose,
  syncStatus,
  lastSyncTime,
  localDevice,
  onRenameLocalDevice,
  pairedPeers,
  onPair,
  onForceSync,
  onUnpair,
  onRenamePeer,
  onStartHosting,
  onRegeneratePin,
  onRediscoverPeers,
  roomState,
  connectionState = 'NETWORK_CONNECTED',
  devicePresences = new Map(),
  syncState,
  autoSyncEnabled = true,
  getPendingOutbox,
  getSyncHistory,
  onClearSyncHistory,
  onForceFullSync
}) => {
  const { _t, updateSyncState } = useApp();
  const [activeTab, setActiveTab] = useState<'overview' | 'devices' | 'outbox' | 'history' | 'diagnostics' | 'recovery'>('overview');
  const [isPairingOpen, setIsPairingOpen] = useState(false);
  const [pairingPrefillDeviceId, setPairingPrefillDeviceId] = useState<string>('');
  const [hostStatus, setHostStatus] = useState<P2pHostStartResult | null>(() => getLocalHostStatus());
  const [outbox, setOutbox] = useState<PendingOutboxSummary>({
    totalCount: 0,
    byEntity: {},
    items: [],
    oldestPendingTimestamp: null
  });
  const [historyList, setHistoryList] = useState<SyncHistoryEntry[]>([]);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [hwCloudAvailable, setHwCloudAvailable] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine && !isFirestoreReadQuotaExhausted() : !isFirestoreReadQuotaExhausted()
  );
  const [pendingHwCount, setPendingHwCount] = useState<number>(() => getPendingHomeworkSyncCount());
  const [isSyncingHwCloud, setIsSyncingHwCloud] = useState(false);
  // Idea 2 (2026-12-01): the most recent unresolved ICE failure, if any —
  // the overview shows the same-WiFi hint for it (see banner below).
  const [iceFailure, setIceFailure] = useState<P2pDiagnosticAttempt | null>(null);

  const refreshData = useCallback(async () => {
    setIceFailure(getUnresolvedIceFailure());
    setHwCloudAvailable(
      typeof navigator !== 'undefined' ? navigator.onLine && !isFirestoreReadQuotaExhausted() : !isFirestoreReadQuotaExhausted()
    );
    setPendingHwCount(getPendingHomeworkSyncCount());

    if (getPendingOutbox) {
      try {
        setOutbox(getPendingOutbox());
      } catch {}
    }
    if (getSyncHistory) {
      try {
        const hist = await getSyncHistory();
        setHistoryList(hist);
      } catch {}
    }

    const st = getLocalHostStatus();
    setHostStatus(st);
    // Initialize host when signalling isn't connected yet OR the
    // pairing PIN is dead (expired / listener lost on reconnect) —
    // opening Sync Center must always leave a live code to read,
    // never a "tap New Code" chore. startLocalServer reuses a
    // still-valid PIN, so an active code is never regenerated here.
    if ((!st.brokerConnected || !st.pin) && onStartHosting) {
      try {
        const started = await onStartHosting();
        setHostStatus(started);
      } catch {}
    }
    if (onRediscoverPeers) {
      void onRediscoverPeers().catch(() => {});
    }
  }, [getPendingOutbox, getSyncHistory, onStartHosting, onRediscoverPeers]);

  useEffect(() => {
    if (!isOpen) return;
    void refreshData();
    const unsub = subscribeP2pHostStatus((st) => setHostStatus(st));
    // Device-bug fix (outbox drain progress): recount the outbox
    // while the Sync Center is open so a draining queue visibly
    // counts down instead of sitting at its opening value.
    const outboxTimer = setInterval(() => {
      if (getPendingOutbox) {
        try {
          setOutbox(getPendingOutbox());
        } catch {}
      }
    }, 5000);
    return () => {
      unsub();
      clearInterval(outboxTimer);
    };
  }, [isOpen, refreshData, getPendingOutbox]);

  // Device-bug fix: discovery refresh actually scans (presence
  // room re-announce/rebroadcast/re-election + paired-peer probe)
  // with loading/feedback/error state. The old button only
  // refreshed host status and swallowed every error.
  const [isRefreshingDiscovery, setIsRefreshingDiscovery] = useState(false);
  const [discoveryFeedback, setDiscoveryFeedback] = useState<string | null>(null);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const handleRefreshDiscovery = useCallback(async () => {
    const res = await refreshDiscovery(pairedPeers || []);
    await refreshData();
    return { discoveredCount: res.discoveredCount, roomStatus: res.roomStatus };
  }, [pairedPeers, refreshData]);
  const handleDiscoveryButton = useCallback(async () => {
    if (isRefreshingDiscovery) return;
    setIsRefreshingDiscovery(true);
    setDiscoveryError(null);
    setDiscoveryFeedback(
      _t('جارٍ البحث عن أجهزتك...', 'Searching for your devices...', 'Suche nach Ihren Geräten...')
    );
    try {
      const res = await handleRefreshDiscovery();
      if (res.roomStatus === 'signed_out') {
        setDiscoveryFeedback(null);
        setDiscoveryError(
          _t(
            'سجّل الدخول بنفس حساب Google على الجهازين لاكتشافهما تلقائياً.',
            'Sign in with the same Google account on both devices for auto-discovery.',
            'Melden Sie sich auf beiden Geräten mit demselben Google-Konto an.'
          )
        );
      } else if (res.roomStatus === 'connecting' || res.roomStatus === 'error' || res.roomStatus === 'idle') {
        // Team21: discovery itself is not up yet — saying "no
        // device appeared" blamed the other device for a local
        // room that never joined.
        setDiscoveryFeedback(null);
        setDiscoveryError(
          _t(
            'البحث عن الأجهزة لسه بيتصل — استنى لحظة واضغط بحث تاني.',
            'Device discovery is still connecting — wait a moment and tap Search again.',
            'Gerätesuche verbindet noch — kurz warten und erneut suchen.'
          )
        );
      } else if (res.discoveredCount > 0) {
        setDiscoveryFeedback(
          _t(
            `تم العثور على ${res.discoveredCount} جهاز.`,
            `Found ${res.discoveredCount} device(s).`,
            `${res.discoveredCount} Gerät(e) gefunden.`
          )
        );
      } else {
        setDiscoveryFeedback(
          _t(
            'لم يظهر جهاز بعد — تأكد أن التطبيق مفتوح على الجهاز الآخر وبنفس حساب Google، ثم حدّث مرة أخرى.',
            'No device appeared yet — make sure the app is open on the other device with the same Google account, then refresh again.',
            'Noch kein Gerät sichtbar — App auf dem anderen Gerät mit demselben Google-Konto öffnen und erneut aktualisieren.'
          )
        );
      }
    } catch (err: any) {
      setDiscoveryFeedback(null);
      setDiscoveryError(
        _t(
          `تعذّر البحث عن الأجهزة: ${err?.message || err || ''}`,
          `Device search failed: ${err?.message || err || ''}`,
          `Gerätesuche fehlgeschlagen: ${err?.message || err || ''}`
        )
      );
    } finally {
      setIsRefreshingDiscovery(false);
    }
  }, [_t, handleRefreshDiscovery, isRefreshingDiscovery]);

  const handleSyncAllOutbox = async () => {
    setIsSyncingAll(true);
    try {
      await onForceSync();
      await refreshData();
    } finally {
      setIsSyncingAll(false);
    }
  };

  const handleSyncHomeworkCloudNow = async () => {
    setIsSyncingHwCloud(true);
    try {
      await flushPendingHomeworkSyncQueue();
      await syncAndFetchTeacherAssignments();
      setPendingHwCount(getPendingHomeworkSyncCount());
    } finally {
      setIsSyncingHwCloud(false);
    }
  };

  const handleRegenerateCode = async () => {
    const res = onRegeneratePin ? await onRegeneratePin() : await regeneratePairingPin();
    if (res) setHostStatus(res);
  };

  if (!isOpen) return null;

  const tabs = [
    { key: 'overview', label: _t('نظرة عامة', 'Overview', 'Übersicht'), icon: LayoutDashboard },
    { key: 'devices', label: `${_t('الأجهزة', 'Devices', 'Geräte')} (${pairedPeers.length})`, icon: Smartphone },
    { key: 'outbox', label: `${_t('قيد الإرسال', 'Outbox', 'Postausgang')} (${outbox.totalCount})`, icon: Send },
    { key: 'history', label: _t('السجل', 'History', 'Verlauf'), icon: History },
    { key: 'diagnostics', label: _t('التشخيص', 'Diagnostics', 'Diagnose'), icon: Activity },
    { key: 'recovery', label: _t('الاستعادة', 'Recovery', 'Wiederherstellung'), icon: Wrench }
  ];

  const typedPeers: PairedPeer[] = (pairedPeers || []).map((p) => {
    const livePresence = devicePresences ? devicePresences.get(p.deviceId) : null;
    const legacy = isLegacyLanOnlyPeer(p);
    return {
      ...p,
      isOnline: !legacy && (livePresence ? livePresence.isOnline : false),
      latencyMs: livePresence?.latencyMs ?? p.latencyMs
    };
  });

  const onlineCount = typedPeers.filter((p) => p.isOnline).length;
  const legacyPeersCount = typedPeers.filter((p) => legacyOrRequired(p)).length;
  const nearbyNewDevices = discoverNewDevices(typedPeers);
  const statusSummary = connectivityEngine.getStatusSummary();

  function legacyOrRequired(peer: PairedPeer) {
    return isLegacyLanOnlyPeer(peer);
  }

  return (
    <DrillInPageShell
      pageId="sync-center"
      title={_t('المزامنة المباشرة WebRTC P2P', 'Direct WebRTC P2P Sync', 'Direkte WebRTC-P2P-Synchronisation')}
      onBack={onClose}
      backLabel={_t('رجوع', 'Back', 'Zurück')}
      width="wide"
    >
      <div className="flex flex-1 min-h-0 w-full flex-col overflow-hidden bg-background text-text-main">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-surface-border bg-surface px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
              <Wifi className={`w-4 h-4 ${syncStatus === 'syncing' ? 'animate-pulse' : ''}`} />
            </div>
            <div className="min-w-0">
<p className="text-xs font-bold text-text-main break-words">{statusSummary.label}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onClearSyncHistory && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await onClearSyncHistory();
                    await refreshData();
                  } catch {}
                }}
                className="min-h-[44px] px-3 rounded-xl border border-surface-border bg-surface hover:bg-surface-hover text-xs font-semibold text-text-main flex items-center gap-1.5 cursor-pointer"
                title={_t('مسح السجل المؤقت', 'Clear Sync Log', 'Synchronisierungsverlauf löschen')}
              >
                <span>{_t('مسح', 'Clear', 'Löschen')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Strip */}
        <div className="border-b border-surface-border bg-surface px-4 py-2">
          <div className="flex flex-wrap items-center gap-1 bg-surface-hover p-1 rounded-xl border border-surface-border">
            {tabs.map(({ key, label, icon: Icon }) => {
              const isActive = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setActiveTab(key as any);
                    setIsPairingOpen(false);
                  }}
                  className={`min-h-[44px] flex-1 sm:flex-initial justify-center flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer border ${
                    isActive
                      ? 'bg-surface text-primary border-surface-border shadow-2xs'
                      : 'border-transparent text-text-muted hover:text-text-main'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-background">
          {isPairingOpen ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  setIsPairingOpen(false);
                  setPairingPrefillDeviceId('');
                }}
                className="text-xs font-bold text-primary hover:underline cursor-pointer"
              >
                ← {_t('العودة', 'Back', 'Zurück')}
              </button>

              <PairingWizard
                localDevice={localDevice}
                hostStatus={hostStatus}
                roomState={roomState}
                pairedPeers={typedPeers}
                onRefreshHostStatus={refreshData}
                onRefreshDiscovery={handleRefreshDiscovery}
                onRegenerateCode={handleRegenerateCode}
                onPair={async (targetDeviceId, pin) => {
                  await onPair(targetDeviceId, pin);
                  setIsPairingOpen(false);
                  setPairingPrefillDeviceId('');
                  await refreshData();
                }}
                prefillDeviceId={pairingPrefillDeviceId}
              />
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <div className="space-y-4">
                  {/* Main Action Strip */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-primary text-primary-fg">
                    <div>
                      <h3 className="text-sm sm:text-base font-bold">
                        {syncStatus === 'syncing'
                          ? _t('جاري المزامنة الآن...', 'Synchronizing...', 'Synchronisation läuft...')
                          : onlineCount > 0
                          ? _t(
                              `متصل مباشرة بـ ${onlineCount} جهاز عبر WebRTC P2P`,
                              `Connected to ${onlineCount} peer device(s) via WebRTC P2P`,
                              `Verbunden mit ${onlineCount} Gerät(en) per P2P`
                            )
                          : statusSummary.label}
                      </h3>
                      <p className="text-xs opacity-90 mt-0.5 tabular-nums">
                        {_t('آخر مزامنة:', 'Last sync:', 'Letzte Sync:')} <strong>{lastSyncTime}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setPairingPrefillDeviceId('');
                          setIsPairingOpen(true);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-surface/15 hover:bg-surface/25 text-primary-fg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{_t('ربط جهاز (QR / PIN)', 'Pair Device', 'Gerät koppeln')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onForceSync()}
                        disabled={syncStatus === 'syncing' || typedPeers.length === 0}
                        className="px-3.5 py-2 rounded-xl bg-surface text-text-main hover:bg-surface-hover text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 text-primary ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                        <span>{_t('مزامنة الآن', 'Sync Now', 'Jetzt syncen')}</span>
                      </button>
                    </div>
                  </div>

                  {/* Idea 2 (2026-12-01): ICE failed — the two devices are most
                      likely on different networks. Same-WiFi-only sync is
                      deliberate (X-P2-8); this hint only explains the failure,
                      it does not change sync behaviour. Shown only while the
                      newest failed diagnostic attempt is ICE_FAILED and no
                      later attempt succeeded (getUnresolvedIceFailure). */}
                  {iceFailure && (
                    <div className="p-3.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 text-xs flex items-start gap-2.5">
                      <Wifi className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="font-bold text-amber-800 dark:text-amber-300">
                          {_t(
                            'الجهازان على شبكتين مختلفتين — وصّلهما على نفس شبكة الواي فاي وحاول المزامنة تاني.',
                            'The two devices are on different networks — connect them to the same Wi-Fi network and try syncing again.',
                            'Die beiden Geräte sind in unterschiedlichen Netzwerken — verbinde sie mit demselben WLAN und versuche es erneut.'
                          )}
                        </div>
                        <div className="text-amber-700/80 dark:text-amber-300/80">
                          {_t(
                            'تعذّر الاتصال المباشر بين الجهازين — المزامنة بتشتغل لما الجهازان على نفس الواي فاي.',
                            'The direct connection between the devices failed — sync works when both devices are on the same Wi-Fi.',
                            'Die direkte Verbindung zwischen den Geräten ist fehlgeschlagen — Sync funktioniert, wenn beide Geräte im selben WLAN sind.'
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('diagnostics')}
                        className="px-2.5 py-1 rounded-lg bg-amber-500 text-white font-bold shrink-0 cursor-pointer"
                      >
                        {_t('التشخيص', 'Diagnostics', 'Diagnose')}
                      </button>
                    </div>
                  )}

                  {/* Active P2P Pairing PIN Card (only displays when brokerConnected & valid PIN exists) */}
                  <div className="p-4 rounded-2xl border border-surface-border bg-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <Laptop className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                      <div className="text-xs space-y-0.5">
                        <div className="font-bold text-text-main">{localDevice.name}</div>
                        <div className="font-mono text-text-muted tabular-nums">
                          {hostStatus?.brokerConnected
                            ? hostStatus.pin
                              ? `${_t('رمز الاقتران:', 'Pairing PIN:', 'Kopplungs-PIN:')} ${hostStatus.pin}`
                              : _t('جاهز لإنشاء رمز', 'Ready to generate PIN', 'Bereit')
                            : statusSummary.label}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRegenerateCode}
                      className="px-3 py-1.5 rounded-xl border border-surface-border bg-background hover:bg-surface-hover text-xs font-bold text-text-main cursor-pointer shrink-0"
                    >
                      {_t('رمز جديد', 'New Code', 'Neuer Code')}
                    </button>
                  </div>

                  {/* Account-Scoped Nearby Devices Discovery */}
                  {roomState?.status === 'signed_out' ? (
                    <div className="p-3.5 rounded-xl border border-surface-border bg-surface text-xs text-text-muted flex items-center gap-2.5">
                      <LogIn className="w-4 h-4 text-primary shrink-0" />
                      <span>
                        {_t(
                          'سجّل الدخول بحساب Google من الإعدادات لاكتشاف أجهزتك الأخرى تلقائياً في نفس الحساب.',
                          'Sign in with Google in Settings to auto-discover your devices on the same account.',
                          'Mit Google anmelden für automatische Geräteerkennung im selben Konto.'
                        )}
                      </span>
                    </div>
                  ) : (
                    <div className="p-4 rounded-2xl border border-primary/25 bg-primary-soft/50 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-primary flex items-center gap-1.5">
                          <Radio className="w-4 h-4" />
                          <span>
                            {nearbyNewDevices.length > 0
                              ? _t(
                                  `تم اكتشاف ${nearbyNewDevices.length} جهاز على حسابك`,
                                  `${nearbyNewDevices.length} nearby device(s) on your account`,
                                  `${nearbyNewDevices.length} Gerät(e) im Konto entdeckt`
                                )
                              : _t(
                                  'أجهزتك على نفس الحساب',
                                  'Your devices on the same account',
                                  'Ihre Geräte im selben Konto'
                                )}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDiscoveryButton()}
                          disabled={isRefreshingDiscovery}
                          aria-label={_t('البحث عن الأجهزة', 'Search for devices', 'Geräte suchen')}
                          className="min-w-[44px] min-h-[44px] px-3 rounded-xl border border-surface-border bg-surface hover:bg-surface-hover text-xs font-bold text-text-main flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
                        >
                          <RefreshCw className={`w-4 h-4 ${isRefreshingDiscovery ? 'animate-spin' : ''}`} />
                          <span>{_t('بحث', 'Search', 'Suchen')}</span>
                        </button>
                      </div>
                      {discoveryFeedback && (
                        <div role="status" className="text-xs text-text-muted">
                          {discoveryFeedback}
                        </div>
                      )}
                      {discoveryError && (
                        <div role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">
                          {discoveryError}
                        </div>
                      )}
                      {nearbyNewDevices.length === 0 && !discoveryFeedback && !discoveryError && (
                        <div className="text-xs text-text-muted">
                          {_t(
                            'لم يظهر جهاز جديد بعد — افتح التطبيق على الجهاز الآخر بنفس حساب Google واضغط بحث.',
                            'No new device visible yet — open the app on the other device with the same Google account and tap Search.',
                            'Noch kein neues Gerät sichtbar — App auf dem anderen Gerät mit demselben Google-Konto öffnen und Suchen tippen.'
                          )}
                        </div>
                      )}
                      <div className="space-y-2">
                        {nearbyNewDevices.map((dev) => (
                          <div
                            key={dev.deviceId}
                            className="p-2.5 rounded-xl bg-surface border border-surface-border flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-text-main truncate">{dev.deviceName}</div>
                              <div className="text-[11px] text-text-muted">
                                {dev.platform === 'android' ? 'Android' : 'Web Browser'}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setPairingPrefillDeviceId(dev.deviceId);
                                setIsPairingOpen(true);
                              }}
                              className="min-h-[44px] px-3 py-1.5 rounded-lg bg-primary text-primary-fg font-bold cursor-pointer shrink-0"
                            >
                              {_t('ربط', 'Pair', 'Koppeln')}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {legacyPeersCount > 0 && (
                    <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs flex items-center justify-between gap-2">
                      <span>
                        {_t(
                          `يوجد ${legacyPeersCount} جهاز قديم يتطلب إعادة اقتران عبر WebRTC P2P (جميع بياناتك محفوظة).`,
                          `${legacyPeersCount} legacy device record(s) require quick P2P re-pairing (your data and history are preserved).`,
                          `${legacyPeersCount} älteres Gerät muss neu per P2P gekoppelt werden.`
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('devices')}
                        className="px-2.5 py-1 rounded-lg bg-amber-500 text-white font-bold shrink-0 cursor-pointer"
                      >
                        {_t('عرض', 'Review', 'Prüfen')}
                      </button>
                    </div>
                  )}

                  {/* Compact Metric Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 rounded-2xl border border-surface-border bg-surface divide-x divide-y sm:divide-y-0 divide-surface-border overflow-hidden">
                    <div className="p-3.5">
                      <span className="text-[11px] font-semibold text-text-muted block mb-0.5">
                        {_t('الأجهزة النشطة', 'Online Peers', 'Aktive Geräte')}
                      </span>
                      <span className="text-base font-bold text-text-main tabular-nums">
                        {onlineCount} / {typedPeers.length}
                      </span>
                    </div>
                    <div className="p-3.5">
                      <span className="text-[11px] font-semibold text-text-muted block mb-0.5">
                        {_t('تعديلات معلقة', 'Pending Outbox', 'Ausstehend')}
                      </span>
                      <span className="text-base font-bold text-primary tabular-nums">
                        {outbox.totalCount}
                      </span>
                    </div>
                    <div className="p-3.5">
                      <span className="text-[11px] font-semibold text-text-muted block mb-0.5">
                        {_t('المزامنة التلقائية', 'Auto-Sync', 'Auto-Sync')}
                      </span>
                      <span className="text-base font-bold text-text-main">
                        {autoSyncEnabled ? _t('نشط', 'On', 'Ein') : _t('متوقف', 'Off', 'Aus')}
                      </span>
                    </div>
                    <div className="p-3.5">
                      <span className="text-[11px] font-semibold text-text-muted block mb-0.5">
                        {_t('سحابة الواجبات', 'Homework Cloud', 'Hausaufgaben-Cloud')}
                      </span>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold flex items-center gap-1 text-text-main">
                          {hwCloudAvailable ? <Cloud className="w-3.5 h-3.5 text-primary" /> : <CloudOff className="w-3.5 h-3.5 text-amber-500" />}
                          {pendingHwCount > 0 ? `${pendingHwCount} pending` : hwCloudAvailable ? 'OK' : 'Offline'}
                        </span>
                        {hwCloudAvailable && (
                          <button
                            type="button"
                            onClick={handleSyncHomeworkCloudNow}
                            disabled={isSyncingHwCloud}
                            className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
                          >
                            {isSyncingHwCloud ? '...' : _t('مزامنة', 'Sync', 'Sync')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'devices' && (
                <LinkedDevicesHub
                  localDevice={localDevice}
                  pairedPeers={typedPeers}
                  devicePresences={devicePresences}
                  onRenameLocalDevice={onRenameLocalDevice}
                  onRenamePeer={onRenamePeer}
                  onUnpair={onUnpair}
                  onSyncPeer={async (peerId) => {
                    await onForceSync(peerId);
                    await refreshData();
                  }}
                  onForceSyncPeer={async (peerId) => {
                    if (onForceFullSync) {
                      // CROSS165-X3: executeSync resolves {success:false}
                      // on failure/quarantine — ignoring it made a failed
                      // force sync look identical to a successful one.
                      const res: any = await onForceFullSync(peerId);
                      if (res && res.success === false) {
                        throw new Error(res.report?.errorMessage || 'Force full sync failed.');
                      }
                    } else {
                      await onForceSync(peerId);
                    }
                    await refreshData();
                  }}
                  onOpenPairing={(prefill) => {
                    setPairingPrefillDeviceId(prefill?.deviceId || '');
                    setIsPairingOpen(true);
                  }}
                />
              )}

              {activeTab === 'outbox' && (
                <OutboxInspector
                  outbox={outbox}
                  onSyncAll={handleSyncAllOutbox}
                  isSyncing={isSyncingAll}
                />
              )}

              {activeTab === 'history' && (
                <SyncHistoryTimeline
                  history={historyList}
                  onClearHistory={async () => {
                    if (onClearSyncHistory) {
                      await onClearSyncHistory();
                      await refreshData();
                    }
                  }}
                />
              )}

              {activeTab === 'diagnostics' && (
                <DiagnosticsCenter
                  connectionState={connectionState}
                  devicePresences={devicePresences}
                  pendingCount={outbox.totalCount}
                  hostStatus={hostStatus}
                  roomState={roomState}
                />
              )}

              {activeTab === 'recovery' && (
                <RecoveryTools
                  pairedPeers={typedPeers}
                  onForceFullSync={async () => {
                    // CROSS165-X3: this button promises a full sync
                    // against ALL devices, but onForceFullSync is the
                    // per-peer forceSyncPeer(peerId) — calling it with
                    // no id always failed on peer "undefined" and the
                    // success toast still showed. Run each paired peer
                    // sequentially and throw unless every one synced.
                    if (onForceFullSync) {
                      const peerIds = typedPeers.map((peer) => peer.deviceId).filter(Boolean);
                      if (peerIds.length === 0) {
                        throw new Error(_t('لا توجد أجهزة مقترنة للمزامنة معها.', 'No paired devices to sync with.', 'Keine gekoppelten Geräte zum Synchronisieren.'));
                      }
                      const { syncedPeerIds, failures } = await runForceFullSyncForPeers(peerIds, onForceFullSync);
                      await refreshData();
                      if (failures.length > 0) {
                        throw new Error(_t(
                          `اكتملت المزامنة مع ${syncedPeerIds.length} من ${peerIds.length} جهاز — فشل: ${failures.map((f) => f.error).join('؛ ')}`,
                          `Synced ${syncedPeerIds.length} of ${peerIds.length} device(s) — failed: ${failures.map((f) => f.error).join('; ')}`,
                          `${syncedPeerIds.length} von ${peerIds.length} Gerät(en) synchronisiert — fehlgeschlagen: ${failures.map((f) => f.error).join('; ')}`
                        ));
                      }
                    } else {
                      await onForceSync();
                      await refreshData();
                    }
                  }}
                  onRecalculateWatermarks={async () => {
                    // CROSS165-X3: no sync state = nothing was reset;
                    // do not let RecoveryTools report success for a no-op.
                    if (!syncState) {
                      throw new Error(_t('المزامنة غير مهيأة بعد — لم يتم إعادة تعيين أي فهارس.', 'Sync is not initialized yet — no watermarks were reset.', 'Synchronisation noch nicht initialisiert — keine Revisionsgrenzen zurückgesetzt.'));
                    }
                    await updateSyncState({ ...syncState, peerWatermarkTable: {} });
                  }}
                  onClearLocalCache={async () => {
                    if (!onClearSyncHistory) {
                      throw new Error(_t('مسح ذاكرة المزامنة غير متاح هنا — لم يتم مسح شيء.', 'Clearing sync memory is unavailable here — nothing was cleared.', 'Leeren des Sync-Speichers hier nicht verfügbar — nichts wurde geleert.'));
                    }
                    await onClearSyncHistory();
                    await refreshData();
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>
    </DrillInPageShell>
  );
};
