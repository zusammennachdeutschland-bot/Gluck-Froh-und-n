/**
 * Review-fix stream B (2026-12-14): OTA / storage / UI-loading.
 * Problems 4, 5, 6, 13, 14, 16, 17, 31, 37, 38, 39.
 * Run: tsx src/tests/reviewFixB20261214.test.ts
 * NOTE: parent must add this file to package.json "test" before push
 * (Build #980 lesson: a test file missing from the list broke publish).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// localStorage mock BEFORE importing storageService, with a quota mode
// for the eviction test: writing 'quota_target' throws QuotaExceeded
// while the heavy key still occupies localStorage.
const lsMap = new Map<string, string>();
let quotaMode = false;
(globalThis as any).localStorage = {
  getItem: (k: string) => (lsMap.has(k) ? lsMap.get(k)! : null),
  setItem: (k: string, v: string) => {
    if (quotaMode && k === 'quota_target' && lsMap.has('dl_lernstudio_sets')) {
      const err: any = new Error('quota');
      err.name = 'QuotaExceededError';
      throw err;
    }
    lsMap.set(k, String(v));
  },
  removeItem: (k: string) => { lsMap.delete(k); },
  clear: () => { lsMap.clear(); },
  key: (i: number) => Array.from(lsMap.keys())[i] ?? null,
  get length() { return lsMap.size; },
};
// NOTE: do not fake window — @capacitor/network probes it at import.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

async function run() {
  // ---- 39: accent foreground AA for every preset ----
  const { getContrastTextColor, getReadableTextForLightMode, contrastRatio } =
    await import('../utils/colorUtils');
  const presets: Record<string, string> = {
    blue: '#3b82f6', green: '#22c55e', purple: '#a855f7', orange: '#f97316',
    red: '#ef4444', teal: '#14b8a6', indigo: '#6366f1', rose: '#f43f5e',
    amber: '#f59e0b', emerald: '#10b981', fuchsia: '#d946ef', cyan: '#06b6d4',
    violet: '#8b5cf6', slate: '#64748b', pink: '#ec4899', lime: '#84cc16',
    darkblue: '#1e40af', white: '#ffffff', black: '#000000',
  };
  for (const [name, hex] of Object.entries(presets)) {
    const fg = getContrastTextColor(hex);
    assert.ok(contrastRatio(hex, fg) >= 4.5, `39: ${name} fg ${fg} on ${hex} = ${contrastRatio(hex, fg).toFixed(2)} < AA`);
    const text = getReadableTextForLightMode(hex);
    assert.ok(contrastRatio(text, '#ffffff') >= 4.5, `39: ${name} text ${text} on white < AA`);
  }
  console.log('✓ 39 accent contrast AA (all presets, fg + light-mode text)');

  // ---- 6/13/16: OTA pure decisions ----
  const ota = await import('../shared/otaUpdate');
  const t0 = Date.parse('2026-12-14T10:00:00Z');
  assert.equal(ota.isOtaDowngrade({ version: 'old', builtAt: '2026-12-13T10:00:00Z' }, 'vercel', t0), true, '6: older Vercel manifest is a downgrade');
  assert.equal(ota.isOtaDowngrade({ version: 'new', builtAt: '2026-12-14T11:00:00Z' }, 'vercel', t0), false, '6: newer Vercel manifest allowed');
  assert.equal(ota.isOtaDowngrade({ version: 'x' }, 'vercel', t0), true, '6: Vercel manifest without builtAt cannot prove freshness');
  assert.equal(ota.isOtaDowngrade({ version: 'x' }, 'github', t0), false, '6: GitHub manifest authoritative without builtAt');
  assert.equal(ota.isOtaDowngrade({ version: 'old', builtAt: '2026-12-13T10:00:00Z' }, 'github', t0), true, '6: rolled-back GitHub publish also rejected');
  assert.equal(ota.isOtaDowngrade({ version: 'any', builtAt: '2026-12-13T10:00:00Z' }, 'vercel', null), false, '6: no known newest yet, no verdict');
  const sha = 'a'.repeat(40);
  const versioned = `https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/ota-latest/bundle-${sha}.zip`;
  assert.equal(ota.resolveOtaBundleUrl({ url: versioned }), versioned, '13: versioned bundle url honoured');
  assert.equal(ota.resolveOtaBundleUrl({ url: 'https://evil.example/bundle.zip' }), ota.OTA_GITHUB_BUNDLE_URL, '13: foreign url rejected to rolling asset');
  assert.equal(ota.resolveOtaBundleUrl({}), ota.OTA_GITHUB_BUNDLE_URL, '13: missing url falls back');
  const parked = { version: 'parked1', builtAt: '2026-12-14T10:00:00Z' };
  assert.equal(ota.isParkedOtaSuperseded(parked, { version: 'newer2', builtAt: '2026-12-14T12:00:00Z' }, 'github'), true, '16: GitHub newer manifest supersedes parked');
  assert.equal(ota.isParkedOtaSuperseded(parked, { version: 'parked1' }, 'github'), false, '16: parked is still latest');
  assert.equal(ota.isParkedOtaSuperseded(parked, { version: 'older0', builtAt: '2026-12-13T10:00:00Z' }, 'vercel'), false, '16: lagging Vercel cannot condemn parked');
  assert.equal(ota.isParkedOtaSuperseded(parked, null, null), false, '16: offline never supersedes');
  console.log('✓ 6/13/16 OTA downgrade, versioned-url, parked-freshness decisions');

  // ---- 5/31: storage divergence, eviction sole-copy, debounce max-wait ----
  const st = await import('../services/storageService');
  st.__setSimulatePrimaryDbForTests(true);

  // Eviction: sole localStorage copy must survive quota pressure.
  lsMap.set('dl_lernstudio_sets', JSON.stringify({ sole: true }));
  quotaMode = true;
  assert.equal(st.safeLocalStorageSetItem('quota_target', 'x'), false, '5: write fails rather than evicting sole copy');
  assert.ok(lsMap.has('dl_lernstudio_sets'), '5: sole copy NOT evicted');
  // Once confirmed in primary DB, eviction of the mirror is safe.
  await st.storage.setItem('dl_lernstudio_sets', { sole: true });
  assert.equal(st.safeLocalStorageSetItem('quota_target', 'x'), true, '5: eviction allowed with confirmed primary copy');
  assert.ok(!lsMap.has('dl_lernstudio_sets'), '5: mirror evicted');
  assert.deepEqual(await st.storage.getItem('dl_lernstudio_sets'), { sole: true }, '5: value still served from primary');
  quotaMode = false;
  console.log('✓ 5 quota eviction never deletes a sole copy');

  // Divergence: primary write fails, mirror succeeds -> throw + marker,
  // reads serve the mirror (no stale resurrection), then heal.
  await st.storage.setItem('div_k', { v: 1 });
  st.__setSimulatePrimaryDbWriteFailureForTests(true);
  await assert.rejects(st.storage.setItem('div_k', { v: 2 }), '5: primary failure surfaces despite mirror success');
  assert.ok(lsMap.has('__dl_storage_diverged__div_k'), '5: divergence marker recorded');
  assert.deepEqual(await st.storage.getItem('div_k'), { v: 2 }, '5: mirror served, stale primary not resurrected');
  assert.deepEqual(st.__getSimulatedPrimaryDbValueForTests('div_k'), { v: 1 }, '5: primary still stale while failing');
  st.__setSimulatePrimaryDbWriteFailureForTests(false);
  assert.deepEqual(await st.storage.getItem('div_k'), { v: 2 }, '5: healed read still newest');
  assert.deepEqual(st.__getSimulatedPrimaryDbValueForTests('div_k'), { v: 2 }, '5: primary healed from mirror');
  assert.ok(!lsMap.has('__dl_storage_diverged__div_k'), '5: marker cleared after heal');
  console.log('✓ 5 quota divergence: throw + marker + mirror read + heal');

  // Debounce starvation: writes every 100ms must still flush by max-wait.
  let firstFlushAt: number | null = null;
  const startedAt = Date.now();
  st.__setStorageFailureHookForTests((op, key) => {
    if (op === 'set' && key === 'starve_k' && firstFlushAt === null) firstFlushAt = Date.now() - startedAt;
  });
  const writes: Promise<void>[] = [];
  for (let i = 0; i < 26; i++) {
    writes.push(st.storage.setItem('starve_k', { i }));
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(firstFlushAt !== null, '31: continuous writes flushed at least once (no starvation)');
  assert.ok(firstFlushAt! <= st.STORAGE_WRITE_MAX_WAIT_MS + 400, `31: first flush at ${firstFlushAt}ms within max-wait`);
  await Promise.all(writes);
  st.__setStorageFailureHookForTests(null);
  st.__setSimulatePrimaryDbForTests(false);
  console.log(`✓ 31 debounce max-wait flush (first at ${firstFlushAt}ms)`);

  // ---- source pins: 4, 13, 14, 17, 31, 37, 38 ----
  const readySrc = src('../shared/otaReady.ts');
  assert.ok(readySrc.indexOf('CapacitorUpdater.notifyAppReady()') > readySrc.indexOf('export function confirmOtaReadyAfterFirstRender'),
    '4: notify only inside after-first-render confirm, not at import');
  const mainSrc = src('../main.tsx');
  assert.ok(mainSrc.indexOf('confirmOtaReadyAfterFirstRender()') > mainSrc.indexOf('createRoot'),
    '4: main confirms after render');
  const otaSrc = src('../shared/otaUpdate.ts');
  assert.ok(!otaSrc.includes('void CapacitorUpdater.notifyAppReady'), '4: no module-load confirm in otaUpdate');
  assert.ok(otaSrc.includes('confirmOtaReadyAfterFirstRender'), '4: init joins after-render confirm');
  assert.ok(otaSrc.includes('initOtaInFlight') && otaSrc.includes('applyOtaInFlight'), '14: OTA in-flight guards');
  const applyBody = otaSrc.slice(otaSrc.indexOf('export async function applyPendingOta'));
  assert.ok(applyBody.indexOf('flushPendingWrites') > -1 &&
    applyBody.indexOf('flushPendingWrites') < applyBody.indexOf('CapacitorUpdater.set('),
    '31: storage flushed before OTA apply reload');
  assert.ok(applyBody.includes('isParkedOtaSuperseded'), '16: apply freshness-checks parked bundle');
  const pluginSrc = src('../shared/appUpdateInstallerPlugin.ts');
  assert.ok(pluginSrc.includes('wifiWaitListenerRegistered'), '14: single Wi-Fi listener guard');
  const wf = src('../../.github/workflows/publish-ota.yml');
  assert.ok(wf.indexOf('bundle-${OTA_SHA}.zip') > -1, '13: versioned bundle asset');
  assert.ok(wf.indexOf('gh release upload ota-latest "dist/ota/bundle-${OTA_SHA}.zip"') <
    wf.indexOf('gh release upload ota-latest dist/ota/manifest.json'),
    '13: versioned bundle uploaded before manifest flip');
  const card = src('../components/AppUpdateCard.tsx');
  assert.ok(card.includes("phase === 'up-to-date'") && card.includes('لم يتم الفحص بعد'),
    '17: up-to-date claimed only after a check; idle says not checked yet');
  assert.ok(card.includes("otaDl.phase === 'up-to-date'"), '17: online line same rule');
  assert.ok(card.includes('motion-reduce:animate-none'), '38: card spinners respect reduced motion');
  assert.ok(card.includes('text-primary-fg'), '39: card primary button uses AA foreground');
  const portal = src('../pages/ParentPortalPage.tsx');
  const rmBlock = portal.slice(portal.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.ok(rmBlock.slice(0, 600).includes('.pp-skel'), '38: portal skeleton respects reduced motion');
  const indexHtml = src('../../index.html');
  assert.ok(indexHtml.includes('maximum-scale=1.0, user-scalable=no'), '37: teacher viewport lock kept by default');
  assert.ok(indexHtml.includes('/parent/') && indexHtml.includes('/homework/'), '37: portal/homework zoom relaxation');
  assert.ok(mainSrc.includes("addEventListener('hashchange', applyRouteViewportZoom)"), '37: hash navigation re-applies zoom rule');
  console.log('✓ 4/13/14/16/17/31/37/38/39 source pins');

  console.log('reviewFixB20261214: all assertions passed');
}

run().catch((err) => { console.error(err); process.exit(1); });
