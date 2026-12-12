/**
 * M16 regression: widget data lives in Capacitor SharedPreferences, which
 * the app's storage.clear() does NOT touch — so a device wipe / teacher
 * sign-out used to leave children's lesson, payment and contact data
 * behind. clearAllWidgetData() must remove every key the widget sync
 * writes, and both wipe paths must call it.
 *
 * Runs in node with a localStorage polyfill: the Capacitor Preferences
 * web implementation round-trips through it, so this is a real
 * behavioural test, not a source pin.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

if (typeof (globalThis as any).localStorage === 'undefined') {
  const memStore = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (key: string) => memStore.get(key) ?? null,
    setItem: (key: string, value: string) => { memStore.set(key, String(value)); },
    removeItem: (key: string) => { memStore.delete(key); },
    clear: () => { memStore.clear(); },
    get length() { return memStore.size; },
    key: (index: number) => Array.from(memStore.keys())[index] ?? null
  };
}
if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = globalThis;
}

import { Preferences } from '@capacitor/preferences';
import { WIDGET_PREFERENCE_KEYS, clearAllWidgetData } from '../services/widgetService';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

async function runWidgetDataWipeTests() {
  console.log('--- Starting Widget Data Wipe (M16) Tests ---');

  // M16 behavioural: every widget key is actually removed.
  for (const key of WIDGET_PREFERENCE_KEYS) {
    await Preferences.set({ key, value: JSON.stringify({ probe: true, key }) });
  }
  const before = await Preferences.get({ key: WIDGET_PREFERENCE_KEYS[0] });
  assert.ok(before.value, 'M16: probe data must be readable before the wipe');
  await clearAllWidgetData();
  for (const key of WIDGET_PREFERENCE_KEYS) {
    const after = await Preferences.get({ key });
    assert.equal(after.value, null, `M16: key ${key} must be gone after clearAllWidgetData`);
  }
  console.log(`[PASS] M16: clearAllWidgetData removes all ${WIDGET_PREFERENCE_KEYS.length} widget keys`);

  // M16 completeness: the wipe list must cover EVERY key the widget sync
  // writes, so a future key cannot silently survive the wipe.
  const widgetSrc = readFileSync(join(root, 'src/services/widgetService.ts'), 'utf8');
  const writtenKeys = new Set<string>();
  for (const m of widgetSrc.matchAll(/Preferences\.set\(\{\s*key:\s*'([^']+)'/g)) {
    writtenKeys.add(m[1]);
  }
  assert.ok(writtenKeys.size > 0, 'M16: expected Preferences.set calls in widgetService.ts');
  for (const key of writtenKeys) {
    assert.ok(
      (WIDGET_PREFERENCE_KEYS as readonly string[]).includes(key),
      `M16: widget sync writes '${key}' but WIDGET_PREFERENCE_KEYS does not list it — the wipe would miss it`
    );
  }
  console.log(`[PASS] M16: WIDGET_PREFERENCE_KEYS covers all ${writtenKeys.size} keys the widget sync writes`);

  // M16 wiring: both wipe paths must call clearAllWidgetData.
  // clearAllData lives in the sync domain since the AppContext split.
  const appCtxSrc = readFileSync(join(root, 'src/context/domains/sync.ts'), 'utf8');
  assert.ok(appCtxSrc.includes('clearAllWidgetData'), 'M16: AppContext must reference clearAllWidgetData');
  const clearAllDataIdx = appCtxSrc.indexOf('clearAllData');
  assert.ok(clearAllDataIdx >= 0, 'M16: clearAllData not found in AppContext');
  assert.ok(
    appCtxSrc.indexOf('clearAllWidgetData()', clearAllDataIdx) >= 0,
    'M16: clearAllData must call clearAllWidgetData() (SharedPreferences survives storage.clear())'
  );
  const cloudSyncSrc = readFileSync(join(root, 'src/shared/firebaseCloudSync.ts'), 'utf8');
  const wipeIdx = cloudSyncSrc.indexOf('signOutTeacherFirebaseAndWipeDeviceData');
  assert.ok(wipeIdx >= 0, 'M16: signOutTeacherFirebaseAndWipeDeviceData not found');
  assert.ok(
    cloudSyncSrc.indexOf('clearAllWidgetData()', wipeIdx) >= 0,
    'M16: sign-out wipe must call clearAllWidgetData()'
  );
  console.log('[PASS] M16: device wipe (clearAllData) and sign-out wipe both call clearAllWidgetData');

  console.log('--- ALL WIDGET DATA WIPE (M16) TESTS PASSED ---');
}

runWidgetDataWipeTests().catch((err) => {
  console.error('Widget Data Wipe (M16) Test Failed:', err);
  process.exit(1);
});
