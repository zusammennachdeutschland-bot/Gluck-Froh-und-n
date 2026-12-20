import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAssistantSnapshot, proactiveBriefing } from '../utils/aiAssistant';
import { boodyCounts } from '../utils/boodyAnimations';
import { buildPortalTourSteps } from '../utils/parentPortalTour';
import { generateQrSvg } from '../services/sync/qrCodeService';
import { getNextPrayer, getPrayerTimesForDate, getHijriDate } from '../services/worship/prayerTimes';

/**
 * Device crash 2026-12-20: first render after the push showed the
 * root ErrorBoundary ('Ein Fehler beim Laden der Daten'). The
 * always-mounted UI (Boody lazy chunk + snapshot over real data +
 * GSAP, prayer card/adhan-js, dock, Virtuoso notifications) had no
 * crash isolation, and the Boody snapshot threw on null/non-array
 * entries in synced collections. Pins: mount boundary wiring +
 * snapshot/counts/tour/qr hardening.
 */
const read = (path: string) => readFileSync(path, 'utf8');

// --- crash isolation wiring ---
const bottomNav = read('src/components/BottomNav.tsx');
assert.ok(bottomNav.includes('export class UiMountBoundary'), 'UiMountBoundary defined in main-bundle BottomNav');
assert.ok(bottomNav.includes('getDerivedStateFromError'), 'boundary catches render/lazy-chunk errors');

const app = read('src/App.tsx');
for (const label of ['boody', 'prayer-card', 'bottom-nav', 'notifications']) {
  assert.ok(app.includes(`<UiMountBoundary label="${label}">`), `App wraps ${label} in UiMountBoundary`);
}
const desktop = read('src/components/desktop/DesktopDashboard.tsx');
assert.ok(desktop.includes('<UiMountBoundary label="prayer-card-desktop">'), 'desktop prayer card isolated');

// --- GSAP living character degrades, never throws ---
const living = read('src/components/boodyLiving.ts');
assert.ok(living.includes('try{mm=gsap.matchMedia();}catch{return;}'), 'gsap matchMedia guarded');
assert.ok(living.includes('try{mm.revert();}catch'), 'gsap revert guarded');

// --- snapshot over corrupt real-data shapes ---
const base: any = {
  students: [], groups: [], lessons: [], payments: [], todos: [],
  homeworkAssignments: [], financeAccounts: [], financeTransactions: [],
  lernstudioSets: [], certificates: [], notifications: [], recentlyDeleted: {},
  financeRecurring: [], financeInstallments: [], schoolNotes: [],
  hodStudents: [], hodComplaints: [], hodActionPlans: [], hodVisits: [],
  profile: {}, theme: 'dark', language: 'de',
};
for (const key of Object.keys(base)) {
  if (!Array.isArray(base[key])) continue;
  const d = { ...base, [key]: [null, 42, 'x'] };
  const snap = buildAssistantSnapshot(d);
  assert.ok(snap.today, `snapshot survives ${key}=[null,...]`);
  proactiveBriefing(snap);
  boodyCounts(d, snap.today);
}
// Non-array collections (corrupt sync/import shape).
const weird = buildAssistantSnapshot({
  ...base, lessons: { a: 1 }, students: 'nope', notifications: null,
  financeAccounts: [null], certificates: [null], inspirationMessages: [null],
  devicePresences: [null], pendingScheduledNotifications: [null],
  lernstudioSets: [{ id: 's', items: [null] }],
  groups: [{ id: 'g', schedules: 'x', scheduleDays: 'Friday' }],
  lessons2: undefined,
  students2: undefined,
} as any);
assert.ok(weird.today, 'snapshot survives non-array collections');
const groupHistory = buildAssistantSnapshot({
  ...base,
  lessons: [{ id: '1', date: weird.today, time: '10:00', groupId: 'g' }],
  students: [{ id: 's', groupId: 'g', groupHistory: 'x' }],
  groups: [{ id: 'g' }],
});
assert.ok(groupHistory.today, 'snapshot survives non-array groupHistory');
assert.deepEqual(boodyCounts({ lessons: {}, homeworkAssignments: null, payments: 'x' }, weird.today).totalToday, 0);

// --- stored Boody history/log shape guards (source pin) ---
const view = read('src/components/AiAssistantView.tsx');
assert.ok(view.includes('Array.isArray(h)?h:[]'), 'history load array-guarded');
assert.ok(view.includes("console.error('[boody snapshot]'"), 'snapshot memo has mount fallback');
assert.ok(view.includes("console.error('[boody bg check]'"), 'background check effect guarded');

// --- notifications / prayer card guards (source pin) ---
const notif = read('src/components/NotificationsModal.tsx');
assert.ok(notif.includes('Array.isArray(appCtx.notifications)'), 'notifications array-guarded');
const card = read('src/components/PrayerHomeCard.tsx');
assert.ok(card.includes('WEATHER_LABELS[weather.kind]?.ar'), 'weather label optional-chained');

// --- tour + qr + adhan-js first-render paths ---
assert.equal(buildPortalTourSteps('xx' as any).length, 3, 'tour unknown lang falls back');
assert.equal(generateQrSvg('x'.repeat(5000)), '', 'oversized QR payload returns empty, no throw');
assert.ok(generateQrSvg('{"app":"glueck"}').startsWith('<svg'), 'normal QR still renders');
const next = getNextPrayer(new Date(), { cityId: 'manial-shiha', asrMethod: 'shafi' } as any);
assert.ok(next.name && next.time instanceof Date, 'adhan-js next prayer computes');
assert.equal(getPrayerTimesForDate().list.length, 6, 'adhan-js day list computes');
assert.ok(getHijriDate().formattedAr.length > 0, 'hijri date computes');

console.log('uiMountCrash20261220 OK');
