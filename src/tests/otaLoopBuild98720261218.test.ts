import assert from 'node:assert';
import { readFileSync } from 'node:fs';
// Build #987 OTA loop (2026-12-18): update notification -> About ->
// "old bundle removed — checking latest", while Build #987's online
// version was already current. Two resurrection paths:
//  1. reconcile parked a PREVIOUS bundle (native status 'success' =
//     already applied + confirmed) as a fresh ready update; only a
//     downloaded-not-yet-applied bundle is 'pending'.
//  2. A verified bundle parked before the newer APK short-circuited
//     every boot check, so manifest==running up-to-date was never
//     reached until an Apply tap discarded it.
// Plus the card kept the "old bundle removed" line after the fresh
// check had already proved up-to-date.
// @ts-ignore - pure helpers only; plugin import is side-effect free under tsx
import { pickReadyBundleFromDevice, isOtaDowngrade } from '../shared/otaUpdate';

// 1. Previous/rollback bundle on device is NOT a ready update.
assert.equal(
  pickReadyBundleFromDevice(
    [{ id: 'prev', version: 'oldsha', status: 'success', downloaded: '2026-12-17T04:00:00Z' }],
    'currentsha',
  ),
  null,
  'success (previously applied) bundle never re-offered as an update',
);
// Even when it is the newest thing on the device list.
assert.equal(
  pickReadyBundleFromDevice(
    [
      { id: 'prev', version: 'oldsha', status: 'success', downloaded: '2026-12-18T04:00:00Z' },
      { id: 'run', version: 'currentsha', status: 'success', downloaded: '2026-12-18T05:00:00Z' },
    ],
    'currentsha',
  ),
  null,
  'current build with only old success bundles parks nothing (no notification, no redownload)',
);
// A genuinely downloaded, not-yet-applied bundle still parks.
assert.equal(
  pickReadyBundleFromDevice(
    [
      { id: 'prev', version: 'oldsha', status: 'success', downloaded: '2026-12-18T04:00:00Z' },
      { id: 'new', version: 'newsha', status: 'pending', downloaded: '2026-12-18T03:00:00Z' },
    ],
    'currentsha',
  )?.id,
  'new',
  'pending bundle still parked as ready (100%-download heal intact)',
);

// 2. Parked bundle built before the running bundle is a downgrade
//    and pruneStalePendingOta discards it before the verified
//    short-circuit in the boot check.
const runningBuiltAt = Date.parse('2026-12-18T06:00:00Z');
assert.equal(
  isOtaDowngrade({ version: 'oldsha', builtAt: '2026-12-17T20:00:00Z' }, 'github', null, runningBuiltAt),
  true,
  'pre-APK parked bundle is a downgrade vs the running build',
);
assert.equal(
  isOtaDowngrade({ version: 'newsha', builtAt: '2026-12-18T07:00:00Z' }, 'github', null, runningBuiltAt),
  false,
  'bundle built after the running build is not condemned',
);
const otaSrc = readFileSync(new URL('../shared/otaUpdate.ts', import.meta.url), 'utf8');
const pruneBody = otaSrc.slice(otaSrc.indexOf('export async function pruneStalePendingOta'));
assert.ok(
  pruneBody.includes('isOtaDowngrade({ version: pending.version'),
  'prune discards a downgrade parked bundle locally (no Apply tap needed)',
);
const initBody = otaSrc.slice(otaSrc.indexOf('async function initOtaUpdatesInner'));
assert.ok(
  initBody.indexOf('await pruneStalePendingOta();') < initBody.indexOf('parkedReady?.verified'),
  'downgrade prune runs before the verified-ready short-circuit, so the check reaches up-to-date',
);
assert.ok(
  initBody.includes('isOtaUpToDateVerdictTrusted(manifest, fetched.source, running')
    && initBody.includes("setOtaState({ phase: 'up-to-date', version: running"),
  'trusted manifest naming the running version reports up-to-date (no download); stale/malformed copies cannot',
);

// 3. Card clears the stale "old bundle removed" line once the fresh
//    check completes up-to-date, and at the start of a plain check.
const card = readFileSync(new URL('../components/AppUpdateCard.tsx', import.meta.url), 'utf8');
assert.ok(
  card.includes("if (getOtaDownloadState().phase === 'up-to-date') setOtaApplyError('');"),
  'old-bundle line cleared after up-to-date check',
);
console.log('otaLoopBuild98720261218: ok');
