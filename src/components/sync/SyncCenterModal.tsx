import React, { useState, useEffect, useCallback } from 'react';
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
import { discoverNewDevices } from '../../services/sync/discoveryService';
import { isLegacyLanOnlyPeer } from '../../services/sync/syncMigration';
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
    // Only initialize host when signalling isn't connected yet (never regenerate an active PIN on tab switch/modal open)
    if (!st.brokerConnected && onStartHosting) {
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
    return unsub;
  }, [isOpen, refreshData]);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] pt-[calc(0.5rem+env(safe-area-inset-top,24px))] sm:px-4 sm:pb-4 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-4xl flex-col overflow-hidden bg-background text-text-main sm:max-h-[90vh] rounded-3xl shadow-2xl border border-surface-border">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-surface-border bg-surface px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
              <Wifi className={`w-4 h-4 ${syncStatus === 'syncing' ? 'animate-pulse' : ''}`} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold tracking-tight text-text-main truncate">
                {_t('المزامنة المباشرة WebRTC P2P', 'Direct WebRTC P2P Sync', 'Direkte WebRTC-P2P-Synchronisation')}
              </h2>
              <p className="text-[11px] text-text-muted truncate">{statusSummary.label}</p>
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
                className="min-h-[36px] px-3 rounded-xl border border-surface-border bg-surface hover:bg-surface-hover text-xs font-semibold text-text-main flex items-center gap-1.5 cursor-pointer"
                title={_t('مسح السجل المؤقت', 'Clear Sync Log', 'Synchronisierungsverlauf löschen')}
              >
                <span>{_t('مسح', 'Clear', 'Löschen')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-2 text-text-muted hover:bg-surface-hover hover:text-text-main border border-surface-border cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Strip */}
        <div className="border-b border-surface-border bg-surface px-4 py-2">
          <div className="flex items-center gap-1 bg-surface-hover p-1 rounded-xl border border-surface-border overflow-x-auto no-scrollbar">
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
                  className={`min-h-[34px] flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer border ${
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
                  ) : nearbyNewDevices.length > 0 ? (
                    <div className="p-4 rounded-2xl border border-primary/25 bg-primary-soft/50 space-y-2.5">
                      <div className="text-xs font-bold text-primary flex items-center gap-1.5">
                        <Radio className="w-4 h-4" />
                        <span>
                          {_t(
                            `تم اكتشاف ${nearbyNewDevices.length} جهاز على حسابك`,
                            `${nearbyNewDevices.length} nearby device(s) on your account`,
                            `${nearbyNewDevices.length} Gerät(e) im Konto entdeckt`
                          )}
                        </span>
                      </div>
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
                              className="px-3 py-1.5 rounded-lg bg-primary text-primary-fg font-bold cursor-pointer shrink-0"
                            >
                              {_t('ربط', 'Pair', 'Koppeln')}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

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
                      await onForceFullSync(peerId);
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
                    if (onForceFullSync) {
                      await onForceFullSync();
                    } else {
                      await onForceSync();
                    }
                    await refreshData();
                  }}
                  onRecalculateWatermarks={async () => {
                    if (syncState) {
                      await updateSyncState({ ...syncState, peerWatermarkTable: {} });
                    }
                  }}
                  onClearLocalCache={async () => {
                    if (onClearSyncHistory) {
                      await onClearSyncHistory();
                    }
                    await refreshData();
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
