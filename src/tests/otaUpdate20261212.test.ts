import assert from 'node:assert';
// @ts-ignore - pure helper only; plugin import is side-effect free under tsx
import { shouldApplyOta, clampOtaPercent, OTA_GITHUB_API_URL, OTA_GITHUB_BUNDLE_URL } from '../shared/otaUpdate';

const sum = 'a'.repeat(64);
assert.equal(shouldApplyOta({ version: 'abc', url: '/ota/bundle.zip', checksum: sum }, 'bundled', null), true);
assert.equal(shouldApplyOta({ version: 'abc', url: '/ota/bundle.zip', checksum: sum }, 'abc', null), false, 'same version skipped');
assert.equal(shouldApplyOta({ version: 'abc', url: '/ota/bundle.zip', checksum: sum }, 'bundled', 'abc'), false, 'failed version not retried');
assert.equal(shouldApplyOta({ version: 'abc', url: '/ota/bundle.zip', checksum: 'nope' }, 'bundled', null), false, 'bad checksum rejected');
assert.equal(shouldApplyOta(null, 'bundled', null), false);
assert.equal(shouldApplyOta({}, 'bundled', null), false);
// Regression 2026-12-12: OTA diagnostic hooks were AFTER
// `if (!isNative) return null` in AppUpdateCard — hook count changed
// when isNative flipped, crashing Settings -> About on device.
import { readFileSync } from 'node:fs';
const card = readFileSync(new URL('../components/AppUpdateCard.tsx', import.meta.url), 'utf8');
const earlyReturn = card.indexOf('if (!isNative) return null;');
assert.ok(earlyReturn > 0, 'early return present');
const after = card.slice(earlyReturn);
assert.ok(!/\buse(State|Effect|Memo|Ref|Callback)\s*\(/.test(after), 'no hooks after early return in AppUpdateCard');
assert.ok(OTA_GITHUB_API_URL.includes('api.github.com') && OTA_GITHUB_API_URL.endsWith('/releases/tags/ota-latest'), 'OTA manifest from GitHub API');
assert.ok(OTA_GITHUB_BUNDLE_URL.endsWith('/releases/download/ota-latest/bundle.zip'), 'OTA bundle from GitHub release');
// Approval gate (Abdo 2026-12-12): download parks the bundle and
// prompts; next()/reload happen only inside applyPendingOta.
const otaSrc = readFileSync(new URL('../shared/otaUpdate.ts', import.meta.url), 'utf8');
const applyFn = otaSrc.slice(otaSrc.indexOf('export async function applyPendingOta'));
const applyBody = applyFn.slice(0, applyFn.indexOf('\n}\n'));
assert.ok(applyBody.includes('CapacitorUpdater.next') && applyBody.includes('CapacitorUpdater.reload'), 'apply does next+reload');
const initFn = otaSrc.slice(otaSrc.indexOf('export async function initOtaUpdates'));
assert.ok(!initFn.includes('CapacitorUpdater.next') && !initFn.includes('CapacitorUpdater.reload'), 'init never applies without approval');
assert.ok(initFn.includes("'awaiting-approval'"), 'init parks update awaiting approval');
assert.equal(clampOtaPercent(42.6), 43);
assert.equal(clampOtaPercent(150), 100);
assert.equal(clampOtaPercent(-1), null);
assert.equal(clampOtaPercent('x'), null);
assert.ok(otaSrc.includes("addListener('download'"), 'OTA download progress listener wired');
assert.ok(card.includes('role="switch"') && card.includes('writeWifiOnlyUpdateSetting'), 'Wi-Fi-only toggle in update section');
assert.ok(card.includes('otaDl.percent'), 'OTA progress bar in update card');
console.log('otaUpdate20261212: all assertions passed');
