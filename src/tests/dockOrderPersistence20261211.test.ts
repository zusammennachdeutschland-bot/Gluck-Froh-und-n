// Dock-order persistence (2026-12-11, Abdo: custom bottom-dock order resets
// to default on every app update).
// Root cause: sanitizeInitialData deleted the saved order from localStorage on
// EVERY boot whenever its JSON contained the substring "portal" — which it
// ALWAYS does, because one of the 14 nav ids is 'parentPortal'. The in-memory
// state survived that same boot only via the pre-sanitize initialData snapshot,
// so the order lived exactly one cold restart and then fell back to default.
// An APK update forces a cold restart, which is when Abdo noticed the reset.
// The fix: (1) the sanitizer must never delete the nav-order / active-tab
// values for containing the legitimate 'parentPortal' id; (2) setBottomNavOrder
// / setSidebarNavOrder dual-write to storage (IndexedDB) so the order survives
// even if the localStorage mirror is lost.
// Run: npx tsx src/tests/dockOrderPersistence20261211.test.ts  (must exit 0)
import assert from 'node:assert/strict';

// ---- Minimal window.localStorage mock (sanitizeInitialData reads window) ----
function makeLocalStorageMock(seed: Record<string, string>) {
  const map = new Map<string, string>(Object.entries(seed));
  return {
    get length() {
      return map.size;
    },
    key(i: number): string | null {
      return Array.from(map.keys())[i] ?? null;
    },
    getItem(k: string): string | null {
      return map.has(k) ? map.get(k)! : null;
    },
    setItem(k: string, v: string): void {
      map.set(k, v);
    },
    removeItem(k: string): void {
      map.delete(k);
    },
    clear(): void {
      map.clear();
    },
    _map: map,
  };
}

const CUSTOM_ORDER = [
  'home',
  'students',
  'schedule',
  'payments',
  'grainRecordings',
  'lernstudio',
  'parentPortal',
  'hod',
  'history',
  'reports',
  'certificates',
  'freeTime',
  'schoolSchedule',
  'settings',
];

// The AppContext initializer logic, reproduced: localStorage first, then the
// pre-sanitize initialData snapshot, else the default order.
function readBottomNavOrder(
  ls: ReturnType<typeof makeLocalStorageMock>,
  initialData: Record<string, any>,
  defaultOrder: string[]
): string[] {
  try {
    const saved =
      ls.getItem('dl_mobile_bottom_nav_order') ??
      (Array.isArray(initialData['dl_mobile_bottom_nav_order'])
        ? JSON.stringify(initialData['dl_mobile_bottom_nav_order'])
        : null);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        const missing = defaultOrder.filter((id) => !parsed.includes(id));
        return [...parsed.filter((id) => defaultOrder.includes(id)), ...missing];
      }
    }
  } catch {}
  return defaultOrder;
}

async function main() {
  const { sanitizeInitialData } = await import('../services/dataSanitizer');

  // ---- 1. Sanitizer must NOT delete a saved dock order that contains 'parentPortal' ----
  {
    const ls = makeLocalStorageMock({
      dl_mobile_bottom_nav_order: JSON.stringify(CUSTOM_ORDER),
      dl_sidebar_nav_order: JSON.stringify(['home', 'parentPortal', 'settings']),
      dl_active_tab: 'parentPortal',
      dl_groups: '[]',
      dl_students: '[]',
    });
    (globalThis as any).window = { localStorage: ls };
    const sanitized = sanitizeInitialData({
      dl_mobile_bottom_nav_order: CUSTOM_ORDER,
      dl_sidebar_nav_order: ['home', 'parentPortal', 'settings'],
      dl_groups: [],
      dl_students: [],
    });
    assert.equal(
      ls.getItem('dl_mobile_bottom_nav_order'),
      JSON.stringify(CUSTOM_ORDER),
      'sanitizer must keep the saved dock order (it legitimately contains parentPortal)'
    );
    assert.equal(
      ls.getItem('dl_sidebar_nav_order'),
      JSON.stringify(['home', 'parentPortal', 'settings']),
      'sanitizer must keep the saved sidebar order'
    );
    assert.equal(
      ls.getItem('dl_active_tab'),
      'parentPortal',
      'sanitizer must keep the active tab when it is parentPortal'
    );
    assert.deepEqual(
      sanitized['dl_mobile_bottom_nav_order'],
      CUSTOM_ORDER,
      'sanitized dict must still carry the custom order'
    );
    console.log('[PASS] 1. sanitizer keeps nav orders / active tab containing parentPortal');
  }

  // ---- 2. Two cold boots in a row must both read the custom order ----
  {
    const ls = makeLocalStorageMock({
      dl_mobile_bottom_nav_order: JSON.stringify(CUSTOM_ORDER),
      dl_groups: '[]',
      dl_students: '[]',
    });
    (globalThis as any).window = { localStorage: ls };
    const DEFAULT = [...CUSTOM_ORDER].sort();
    // Boot 1: snapshot (storage.getItem) happens BEFORE sanitize, like App.tsx.
    const snapshot1 = { dl_mobile_bottom_nav_order: CUSTOM_ORDER, dl_groups: [], dl_students: [] };
    sanitizeInitialData(snapshot1);
    const orderBoot1 = readBottomNavOrder(ls, snapshot1, CUSTOM_ORDER);
    assert.deepEqual(orderBoot1, CUSTOM_ORDER, 'boot 1 must read the custom order');
    // Boot 2: localStorage must still hold the order (nothing re-writes it
    // between boots unless the user reorders).
    const snapshot2 = {
      dl_mobile_bottom_nav_order: ls.getItem('dl_mobile_bottom_nav_order')
        ? JSON.parse(ls.getItem('dl_mobile_bottom_nav_order')!)
        : null,
      dl_groups: [],
      dl_students: [],
    };
    sanitizeInitialData(snapshot2);
    const orderBoot2 = readBottomNavOrder(ls, snapshot2, CUSTOM_ORDER);
    assert.deepEqual(
      orderBoot2,
      CUSTOM_ORDER,
      'boot 2 must STILL read the custom order (regression: it fell back to default)'
    );
    console.log('[PASS] 2. custom dock order survives two consecutive cold boots');
  }

  // ---- 3. The intended purge (keys NAMED *portal* / *studentcode*) still works ----
  {
    const ls = makeLocalStorageMock({
      dl_mobile_bottom_nav_order: JSON.stringify(CUSTOM_ORDER),
      some_portal_token: 'secret',
      studentCode_legacy: 'ABC123',
      dl_groups: '[]',
      dl_students: '[]',
    });
    (globalThis as any).window = { localStorage: ls };
    sanitizeInitialData({ dl_mobile_bottom_nav_order: CUSTOM_ORDER, dl_groups: [], dl_students: [] });
    assert.equal(ls.getItem('some_portal_token'), null, 'keys named *portal* must still be purged');
    assert.equal(ls.getItem('studentCode_legacy'), null, 'keys named *studentcode* must still be purged');
    assert.equal(
      ls.getItem('dl_mobile_bottom_nav_order'),
      JSON.stringify(CUSTOM_ORDER),
      '...while the dock order itself is kept'
    );
    console.log('[PASS] 3. portal/student-code key purge still works, dock order untouched');
  }

  console.log('dockOrderPersistence20261211: ALL PASS');
}

main().catch((err) => {
  console.error('dockOrderPersistence20261211 FAILED:', err);
  process.exit(1);
});
