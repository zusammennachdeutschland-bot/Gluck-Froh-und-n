/**
 * Wi-Fi-only updates + Sync Center ICE network hint (ideas 2 & 3, 2026-12-01).
 *
 * Pure-function tests (node:assert, tsx) — no React rendering, no device:
 * - WU-01: getUpdateConnectionType maps navigator.connection.type
 *   (wifi/cellular/ethernet/unknown/absent) — effectiveType is NOT used,
 *   it cannot tell Wi-Fi from mobile data.
 * - WU-02: shouldWaitForWifi — P3-43: waits when Wi-Fi-only is ON and the
 *   connection is not positively wifi/ethernet (cellular/other/unknown).
 * - WU-03: the Wi-Fi-only setting persists in localStorage (dl_update_wifi_only)
 *   and DEFAULTS ON — only an explicit stored 'false' turns it off.
 * - WU-04: getUnresolvedIceFailure — the newest failed diagnostic attempt
 *   decides; a newer success or a newer non-ICE failure hides the hint.
 * - WU-05: structural pins — AppUpdateCard wires the gate + waiting phase,
 *   SyncCenterModal wires the hint selector + Arabic hint text.
 *
 * What is NOT tested here: the card's tap flow and the modal rendering
 * (needs a real device / React harness), and the live ICE failure itself
 * (needs two devices on different networks).
 *
 * Run: tsx src/tests/wifiOnlyUpdate.test.ts
 */
import assert from 'node:assert/strict';

(globalThis as any).__TEST_ENV__ = true;

// Minimal localStorage polyfill for Node execution (same idiom as p2pRebuild.test.ts)
const memStorage = new Map<string, string>();
if (typeof (globalThis as any).localStorage === 'undefined') {
  (globalThis as any).localStorage = {
    getItem: (k: string) => (memStorage.has(k) ? memStorage.get(k)! : null),
    setItem: (k: string, v: string) => {
      memStorage.set(k, String(v));
    },
    removeItem: (k: string) => {
      memStorage.delete(k);
    },
    clear: () => memStorage.clear(),
    key: (i: number) => Array.from(memStorage.keys())[i] ?? null,
    get length() {
      return memStorage.size;
    }
  };
}

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  getUpdateConnectionType,
  readWifiOnlyUpdateSetting,
  shouldWaitForWifi,
  UPDATE_WIFI_ONLY_STORAGE_KEY,
  writeWifiOnlyUpdateSetting
} from '../shared/appUpdateInstallerPlugin';
import {
  __resetPeerNetworkForTests,
  getUnresolvedIceFailure,
  recordP2pDiagnosticAttempt
} from '../services/sync/peerNetwork';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');

function fakeStorage(initial: Record<string, string> = {}): Pick<Storage, 'getItem' | 'setItem'> {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    }
  };
}

// --- WU-01: connection-type detection ---------------------------------------
assert.equal(getUpdateConnectionType({ connection: { type: 'wifi' } }), 'wifi');
assert.equal(getUpdateConnectionType({ connection: { type: 'WiFi' } }), 'wifi');
assert.equal(getUpdateConnectionType({ connection: { type: 'cellular' } }), 'cellular');
assert.equal(getUpdateConnectionType({ connection: { type: 'CELLULAR' } }), 'cellular');
assert.equal(getUpdateConnectionType({ connection: { type: 'ethernet' } }), 'ethernet');
assert.equal(getUpdateConnectionType({ connection: { type: 'none' } }), 'unknown');
assert.equal(getUpdateConnectionType({ connection: { type: 'unknown' } }), 'unknown');
assert.equal(getUpdateConnectionType({ connection: {} }), 'unknown');
assert.equal(getUpdateConnectionType({ connection: null }), 'unknown');
assert.equal(getUpdateConnectionType({}), 'unknown');
assert.equal(getUpdateConnectionType(null), 'unknown');
assert.equal(getUpdateConnectionType(undefined), 'unknown');
assert.equal(getUpdateConnectionType({ connection: { type: 'bluetooth' } }), 'other');
// No navigator in Node: no-arg call must not throw and must not claim cellular.
assert.equal(getUpdateConnectionType(), 'unknown');

// --- WU-02: wait gate ---------------------------------------------------------
assert.equal(shouldWaitForWifi(true, 'cellular'), true);
assert.equal(shouldWaitForWifi(true, 'wifi'), false);
assert.equal(shouldWaitForWifi(true, 'ethernet'), false);
assert.equal(shouldWaitForWifi(true, 'other'), true, 'P3-43: other waits');
assert.equal(shouldWaitForWifi(true, 'unknown'), true, 'P3-43: unknown waits');
assert.equal(shouldWaitForWifi(false, 'cellular'), false);
assert.equal(shouldWaitForWifi(false, 'wifi'), false);

// --- WU-03: Wi-Fi-only setting, default ON ------------------------------------
assert.equal(UPDATE_WIFI_ONLY_STORAGE_KEY, 'dl_update_wifi_only');
assert.equal(readWifiOnlyUpdateSetting(fakeStorage({})), true, 'absent key defaults ON');
assert.equal(readWifiOnlyUpdateSetting(fakeStorage({ [UPDATE_WIFI_ONLY_STORAGE_KEY]: 'true' })), true);
assert.equal(readWifiOnlyUpdateSetting(fakeStorage({ [UPDATE_WIFI_ONLY_STORAGE_KEY]: 'false' })), false);
assert.equal(
  readWifiOnlyUpdateSetting(fakeStorage({ [UPDATE_WIFI_ONLY_STORAGE_KEY]: 'yes' })),
  true,
  'only an explicit false turns it off'
);
assert.equal(readWifiOnlyUpdateSetting(null), true, 'missing storage defaults ON');
assert.equal(
  readWifiOnlyUpdateSetting({ getItem: () => { throw new Error('denied'); } }),
  true,
  'throwing storage defaults ON'
);
{
  const store = fakeStorage({});
  writeWifiOnlyUpdateSetting(false, store);
  assert.equal(store.getItem(UPDATE_WIFI_ONLY_STORAGE_KEY), 'false');
  assert.equal(readWifiOnlyUpdateSetting(store), false);
  writeWifiOnlyUpdateSetting(true, store);
  assert.equal(store.getItem(UPDATE_WIFI_ONLY_STORAGE_KEY), 'true');
  assert.equal(readWifiOnlyUpdateSetting(store), true);
  // No-throw when storage is missing (e.g. restricted WebView).
  writeWifiOnlyUpdateSetting(true, null);
}

// --- WU-04: unresolved ICE failure --------------------------------------------
function recordIceFail(target = 'glueck-dev-phone') {
  recordP2pDiagnosticAttempt({
    operation: 'ping',
    targetPeerId: target,
    ok: false,
    errorCode: 'ICE_FAILED',
    message: 'WebRTC ICE negotiation failed (NAT/firewall blocked).'
  });
}
function recordFail(code: 'TIMEOUT' | 'PEER_OFFLINE') {
  recordP2pDiagnosticAttempt({
    operation: 'ping',
    targetPeerId: 'glueck-dev-phone',
    ok: false,
    errorCode: code,
    message: code
  });
}
function recordOk() {
  recordP2pDiagnosticAttempt({
    operation: 'ping',
    targetPeerId: 'glueck-dev-phone',
    ok: true,
    latencyMs: 42,
    iceCandidateType: 'host'
  });
}

__resetPeerNetworkForTests();
assert.equal(getUnresolvedIceFailure(), null, 'no attempts -> no hint');

recordIceFail();
assert.ok(getUnresolvedIceFailure(), 'ICE failure shows the hint');
assert.equal(getUnresolvedIceFailure()?.errorCode, 'ICE_FAILED');

recordOk();
assert.equal(getUnresolvedIceFailure(), null, 'a later success supersedes the ICE failure');

__resetPeerNetworkForTests();
recordIceFail();
recordFail('TIMEOUT');
assert.equal(
  getUnresolvedIceFailure(),
  null,
  'a newer non-ICE failure (peer offline) hides the ICE hint — it explains the state now'
);

__resetPeerNetworkForTests();
recordFail('PEER_OFFLINE');
recordIceFail();
assert.ok(getUnresolvedIceFailure(), 'ICE failure newer than the offline failure shows the hint');

__resetPeerNetworkForTests();
recordIceFail('glueck-dev-tablet');
recordIceFail('glueck-dev-phone');
assert.equal(
  getUnresolvedIceFailure()?.targetPeerId,
  'glueck-dev-phone',
  'newest ICE failure wins'
);

__resetPeerNetworkForTests();
recordFail('TIMEOUT');
assert.equal(getUnresolvedIceFailure(), null, 'non-ICE failure alone -> no hint');

// --- WU-05: structural pins ----------------------------------------------------
const cardSrc = readFileSync(join(repoRoot, 'src/components/AppUpdateCard.tsx'), 'utf8');
assert.ok(cardSrc.includes('waiting-wifi'), 'card has the waiting-wifi phase');
assert.ok(cardSrc.includes('shouldWaitForWifi'), 'card gates the download on shouldWaitForWifi');
assert.ok(cardSrc.includes('readWifiOnlyUpdateSetting'), 'card reads the persisted Wi-Fi-only option');
assert.ok(cardSrc.includes('handleDownloadAndInstall(true)'), 'card has the one-time mobile-data override');
assert.ok(cardSrc.includes('onClick={() => void handleDownloadAndInstall()}'), 'download button wraps the handler (no click-event-as-allowCellular leak)');

const modalSrc = readFileSync(join(repoRoot, 'src/components/sync/SyncCenterModal.tsx'), 'utf8');
assert.ok(modalSrc.includes('getUnresolvedIceFailure'), 'Sync Center reads the unresolved ICE failure');
assert.ok(modalSrc.includes('على شبكتين مختلفتين'), 'Sync Center shows the same-WiFi hint text');
assert.ok(modalSrc.includes("setActiveTab('diagnostics')"), 'hint links to the Diagnostics tab');

const pluginSrc = readFileSync(join(repoRoot, 'src/shared/appUpdateInstallerPlugin.ts'), 'utf8');
assert.ok(pluginSrc.includes("from '@capacitor/network'") && pluginSrc.includes('getNativeConnectionType'), 'native Network plugin gate');
const otaSrc = readFileSync(join(repoRoot, 'src/shared/otaUpdate.ts'), 'utf8');
assert.ok(otaSrc.includes('await getNativeConnectionType()') && otaSrc.includes('onWifiConnected'), 'OTA waits on cellular, resumes on Wi-Fi');
assert.ok(cardSrc.includes('await getNativeConnectionType()'), 'APK download uses native connection type');

console.log('wifiOnlyUpdate.test.ts: all WU-01..WU-05 checks passed');
