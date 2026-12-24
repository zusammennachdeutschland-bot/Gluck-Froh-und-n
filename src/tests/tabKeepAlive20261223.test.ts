/**
 * Tab keep-alive (2026-12-23, Abdo: every page loads separately long
 * every entry). Cause: App.tsx rendered only the active tab inside a
 * key={activeTab} wrapper — every entry remounted the page, reset its
 * local state and re-ran every render/useMemo recompute (dues,
 * projections, lists), even with the lazy chunk already cached. No
 * artificial skeleton minimum existed (LoadingScreen has no timer).
 *
 * Fix: visited tabs stay mounted under React <Activity mode="hidden">
 * (state/memos survive, effects unmount while hidden, hidden
 * re-renders defer), bounded by an LRU cap with Home pinned. Hidden
 * wrappers are inert + aria-hidden so Back/Escape/deferred-switch
 * logic ignores their modals and drill-in pages; media in hidden
 * tabs is silenced; Settings/Worship one-shot intents are consumed
 * in an effect (reruns on re-show), not only in mount initializers.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  KEEP_ALIVE_TAB_LIMIT,
  initialKeptAliveTabs,
  updateKeptAliveTabs,
  silenceHiddenTabMedia,
  restoreShownTabMedia,
} from '../shared/tabKeepAlive.js';
import { drillInPagesOpen } from '../shared/deferredTabSwitch.js';
import { topVisibleOverlayOverPage } from '../shared/backNavigation.js';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const KNOWN = ['home', 'schedule', 'students', 'payments', 'reports', 'settings', 'worship', 'hod'];

// --- LRU policy -------------------------------------------------------
let state = initialKeptAliveTabs('home');
assert.deepEqual(state, { mounted: ['home'], recent: ['home'] });
assert.equal(updateKeptAliveTabs(state, 'home', KNOWN), state,
  're-showing the current tab is a no-op (same object, no render loop)');
assert.equal(updateKeptAliveTabs(state, 'finance', KNOWN), state,
  'legacy unknown tab id renders nothing and keeps state');
assert.equal(updateKeptAliveTabs(state, '', KNOWN), state);

for (const tab of ['schedule', 'students', 'payments', 'reports']) {
  state = updateKeptAliveTabs(state, tab, KNOWN);
}
assert.equal(state.mounted.length, KEEP_ALIVE_TAB_LIMIT, 'cap reached, nothing evicted yet');
assert.deepEqual(state.mounted, ['home', 'schedule', 'students', 'payments', 'reports'],
  'mount order preserved (DOM order never churns)');

state = updateKeptAliveTabs(state, 'settings', KNOWN);
assert.ok(!state.mounted.includes('schedule'), 'least-recently-used tab evicted beyond cap');
assert.ok(state.mounted.includes('home'), 'Home pinned, never evicted');
assert.ok(state.mounted.includes('settings'), 'active tab mounted');
assert.equal(state.mounted.length, KEEP_ALIVE_TAB_LIMIT);

// Re-visiting a kept tab refreshes its recency without remounting it.
state = updateKeptAliveTabs(state, 'students', KNOWN);
const mountedBefore = [...state.mounted];
state = updateKeptAliveTabs(state, 'worship', KNOWN);
assert.ok(state.mounted.includes('students'), 'recently re-shown tab survives eviction');
assert.ok(!state.mounted.includes('payments'), 'next-oldest evicted instead');
assert.deepEqual(
  state.mounted.filter((t) => mountedBefore.includes(t)),
  mountedBefore.filter((t) => t !== 'payments'),
  'survivors keep mount order',
);

// --- Hidden-tab media silencing --------------------------------------
const paused: string[] = [];
const frame: any = {
  attrs: { src: 'https://www.youtube.com/embed/abc?autoplay=1' } as Record<string, string>,
  dataset: {} as Record<string, string | undefined>,
  getAttribute(name: string) { return this.attrs[name] ?? null; },
  setAttribute(name: string, value: string) { this.attrs[name] = value; },
};
const root: any = {
  querySelectorAll(sel: string) {
    if (sel.includes('video')) return [{ pause: () => paused.push('video') }, { pause: () => paused.push('audio') }];
    if (sel === 'iframe') return [frame];
    return [];
  },
};
silenceHiddenTabMedia(root);
assert.deepEqual(paused, ['video', 'audio'], 'hidden tab media paused');
assert.equal(frame.attrs.src, 'about:blank', 'embed blanked while hidden (cannot pause cross-origin)');
assert.equal(frame.dataset.keptAliveSrc, 'https://www.youtube.com/embed/abc?autoplay=1');
silenceHiddenTabMedia(root);
assert.equal(frame.dataset.keptAliveSrc, 'https://www.youtube.com/embed/abc?autoplay=1',
  'double-silence does not stash about:blank over the real src');
restoreShownTabMedia(root);
assert.equal(frame.attrs.src, 'https://www.youtube.com/embed/abc?autoplay=1', 'embed restored on re-show');
assert.equal(frame.dataset.keptAliveSrc, undefined);
silenceHiddenTabMedia(null);
restoreShownTabMedia(undefined);

// --- Hidden drill-in pages do not count as open -----------------------
const hiddenPage: any = {
  getAttribute: (n: string) => (n === 'aria-hidden' ? 'true' : null),
  parentElement: null,
};
const visiblePage: any = { getAttribute: () => null, parentElement: null };
assert.equal(
  drillInPagesOpen({ querySelectorAll: () => [hiddenPage] as any }),
  false,
  'drill-in page inside a hidden kept tab does not defer tab switches',
);
assert.equal(
  drillInPagesOpen({ querySelectorAll: () => [hiddenPage, visiblePage] as any }),
  true,
  'a visible drill-in page still counts',
);
assert.equal(
  drillInPagesOpen({ querySelectorAll: () => ({ length: 1 }) as any }),
  true,
  'length-only test fakes keep the old behaviour',
);
const fakeDoc: any = {
  querySelectorAll: (sel: string) => (sel.includes('drill-in') ? [hiddenPage] : []),
};
assert.equal(topVisibleOverlayOverPage(fakeDoc), null,
  'hidden kept-tab page does not claim Escape');

// --- App.tsx wiring pins ----------------------------------------------
const app = read('../App.tsx');
assert.ok(!app.includes('key={activeTab}'), 'remount-per-entry wrapper gone');
assert.ok(app.includes('<React.Activity mode={isActiveTab ? \'visible\' : \'hidden\'}>'),
  'kept tabs hide via Activity (effects off, state kept)');
assert.ok(app.includes('data-kept-alive-tab={tab}'), 'kept tab wrappers marked');
assert.ok(app.includes('hidden={!isActiveTab}'), 'inactive kept tab display:none');
assert.ok(app.includes('inert={!isActiveTab}'), 'inactive kept tab inert (no focus/taps)');
assert.ok(app.includes('aria-hidden={!isActiveTab || undefined}'),
  'inactive kept tab aria-hidden (hidden-branch exclusion)');
assert.ok(app.includes('keptAliveTabs.mounted.map'), 'all kept tabs rendered, one visible');
assert.ok(app.includes('updateKeptAliveTabs(keptAliveTabs, activeTab, KNOWN_TAB_IDS)'),
  'bounded LRU drives mounting');
// Hang hunt 2026-12-24: only the tab that just hid / just showed is
// scanned, not all 5 kept trees on every switch.
assert.ok(app.includes('silenceHiddenTabMedia(prevEl)'), 'hidden tab media silenced on switch');
assert.ok(app.includes('restoreShownTabMedia(activeEl)'), 'shown tab embed restored');
assert.ok(app.includes(".filter((el) => !overlayInHiddenBranch(el))"),
  'Android Back ignores drill-in pages in hidden kept tabs');
// Every renderable tab still has exactly one content branch.
for (const view of ['<ScheduleView />', '<StudentsView />', '<FinanceView />',
  '<ReportsView />', '<SettingsView />', '<WorshipView />']) {
  assert.equal((app.match(new RegExp(view.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length, 1,
    `${view} rendered once (kept-alive, not duplicated per layout)`);
}

// No artificial skeleton minimum was hiding anywhere in the tab path.
const loading = read('../components/LoadingScreen.tsx');
assert.ok(!loading.includes('setTimeout'), 'LoadingScreen has no minimum display timer');

// --- One-shot intents survive keep-alive -------------------------------
const settings = read('../components/SettingsView.tsx');
assert.ok(settings.includes('__glueckPendingSettingsCategory'),
  'settings pending category still honoured');
assert.ok(/useEffect\(\(\) => \{\s*\n\s*try \{\s*\n\s*const pending = \(window as any\)\.__glueckPendingSettingsCategory;/.test(settings),
  'settings consumes pending category in an effect (reruns on Activity re-show)');
const worship = read('../components/WorshipView.tsx');
assert.ok(/useEffect\(\(\) => \{\s*\n\s*const intent = consumeWorshipSection\(\);/.test(worship),
  'worship consumes section intent in an effect (reruns on Activity re-show)');

const deferred = read('../shared/deferredTabSwitch.ts');
assert.ok(deferred.includes("attributeFilter: ['aria-hidden', 'hidden', 'inert']"),
  'deferred-switch observer sees keep-alive hide/show attribute flips');

console.log('✅ tabKeepAlive20261223: LRU keep-alive, hidden media/drill-in exclusion, intent re-consume.');
