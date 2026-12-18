/**
 * Old-review small items (2026-12-01 batch) — F-P2-16, F-P2-17, OLD-C6.
 *
 * - F-P2-16: CSP must allow the Firebase App Check / reCAPTCHA Enterprise
 *   flow (script + challenge iframe + token exchange) so photo extraction
 *   would not be CSP-blocked if it is ever re-enabled. Photo extraction
 *   itself stays OFF by Abdo's decision — this file only pins the CSP.
 * - F-P2-17: dismissTopmostOverlay() must not swallow a back press on an
 *   overlay with no close path — getDismissableOverlays() now only lists
 *   overlays App.tsx can actually close (close button or data-dismissable
 *   opt-in), never pointer-events-none decoration.
 * - OLD-C6: the updater must see builds older than the latest 10 releases
 *   — per_page=100 + paging through the releases list.
 *
 * Pure-function / structural tests (node:assert, tsx). No jsdom in this
 * repo — the overlay tests use minimal fake-DOM shims.
 *
 * Run: tsx src/tests/oldMiscSmallFixes.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  OVERLAY_CLOSE_BUTTON_SELECTOR,
  getDismissableOverlays,
  getTopmostDismissableOverlay,
  overlayHasDismissPath
} from '../shared/backNavigation';
import {
  APK_ASSET_NAME,
  checkForAppUpdate,
  GITHUB_RELEASES_API_URL,
  MAX_RELEASE_PAGES,
  RELEASES_PAGE_SIZE,
  VERSION_CODE_BASE,
  type GitHubRelease
} from '../shared/appUpdate';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function release(tag: string, overrides: Partial<GitHubRelease> = {}): GitHubRelease {
  return {
    tag_name: tag,
    prerelease: true,
    published_at: '2026-11-28T20:00:00Z',
    assets: [
      {
        name: APK_ASSET_NAME,
        browser_download_url: `https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/${tag}/${APK_ASSET_NAME}`
      }
    ],
    ...overrides
  };
}

/** Paged stub fetch: `pages` maps page number -> release list (or error). */
function pagedFetch(
  pages: Map<number, { ok: boolean; data: unknown }>,
  calls: string[]
) {
  return (async (input: string) => {
    calls.push(input);
    const page = Number(new URL(input).searchParams.get('page') || '1');
    const entry = pages.get(page) ?? { ok: true, data: [] };
    return { ok: entry.ok, status: entry.ok ? 200 : 500, json: async () => entry.data };
  }) as never;
}

type FakeElOpts = {
  id: string;
  loading?: boolean;
  closeBtn?: boolean;
  pointerNone?: boolean;
  dismissable?: boolean;
};

function makeFakeEl(opts: FakeElOpts): any {
  return {
    id: opts.id,
    loading: !!opts.loading,
    querySelector: (_selector: string) => (opts.closeBtn ? { tagName: 'BUTTON' } : null),
    hasAttribute: (name: string) => name === 'data-dismissable' && !!opts.dismissable,
    classList: { contains: (name: string) => name === 'pointer-events-none' && !!opts.pointerNone }
  };
}

function makeFakeDoc(els: any[], seenSelectors: string[] = []): any {
  return {
    querySelectorAll: (selector: string) => {
      seenSelectors.push(selector);
      // The loading-screen exclusion lives in the selector, as before.
      assert.equal(
        selector,
        '.fixed.inset-0:not([data-loading-screen])',
        'helper must exclude loading screens in the selector'
      );
      return els.filter((el) => !el.loading);
    }
  } as unknown as Document;
}

function cspDirective(csp: string, name: string): string {
  const m = new RegExp(`(?:^|;\\s*)${name}\\s+([^;]+)`).exec(csp);
  assert.ok(m, `CSP must define ${name}`);
  return m[1];
}

// ---------------------------------------------------------------------------
// F-P2-16 — CSP allows the App Check / reCAPTCHA Enterprise flow
// ---------------------------------------------------------------------------

function testCspAllowsAppCheck(): void {
  console.log('--- [F-P2-16] CSP allows the App Check / reCAPTCHA flow ---');
  const vercelJson = JSON.parse(readFileSync(join(repoRoot, 'vercel.json'), 'utf8'));
  const allHeaders = vercelJson.headers.flatMap((entry: any) => entry.headers || []);
  const byKey = new Map(allHeaders.map((h: any) => [h.key, h.value]));
  const csp = String(byKey.get('Content-Security-Policy') || '');
  assert.ok(csp.length > 0, 'vercel.json must define a Content-Security-Policy');

  // The App Check script itself: firebase/app-check loads
  // https://www.google.com/recaptcha/enterprise.js, which pulls further
  // scripts from www.gstatic.com.
  const scriptSrc = cspDirective(csp, 'script-src');
  assert.ok(scriptSrc.includes('https://www.google.com'), 'script-src must allow www.google.com (reCAPTCHA Enterprise script)');
  assert.ok(scriptSrc.includes('https://www.gstatic.com'), 'script-src must allow www.gstatic.com (reCAPTCHA loader scripts)');
  assert.ok(scriptSrc.includes("'self'"), 'script-src must keep self');

  // The token exchange (firebaseappcheck.googleapis.com) and the
  // reCAPTCHA client requests (www.google.com / www.gstatic.com).
  const connectSrc = cspDirective(csp, 'connect-src');
  assert.ok(connectSrc.includes('https://www.google.com'), 'connect-src must allow www.google.com (reCAPTCHA API calls)');
  assert.ok(connectSrc.includes('https://www.gstatic.com'), 'connect-src must allow www.gstatic.com');
  assert.ok(
    connectSrc.includes('https://firebaseappcheck.googleapis.com'),
    'connect-src must allow firebaseappcheck.googleapis.com (App Check token exchange)'
  );

  // The reCAPTCHA challenge renders in an iframe from www.google.com;
  // without frame-src it would fall back to default-src 'self' and be blocked.
  const frameSrc = cspDirective(csp, 'frame-src');
  assert.ok(frameSrc.includes('https://www.google.com'), 'frame-src must allow www.google.com (reCAPTCHA challenge iframe)');

  // Pre-existing allowances must survive the edit.
  assert.ok(connectSrc.includes('https://firestore.googleapis.com'), 'connect-src must still allow Firestore');
  assert.ok(connectSrc.includes('https://api.github.com'), 'connect-src must still allow the GitHub releases API');
  assert.ok(connectSrc.includes('wss://0.peerjs.com'), 'connect-src must still allow PeerJS');
  assert.ok(csp.includes("frame-ancestors 'self'"), 'frame-ancestors must stay self');
  assert.ok(csp.includes("default-src 'self'"), 'default-src must stay self');

  // The CSP lives ONLY in vercel.json — index.html carries no CSP meta
  // that could silently override or duplicate it.
  const indexHtml = readFileSync(join(repoRoot, 'index.html'), 'utf8');
  assert.ok(
    !/http-equiv\s*=\s*["']Content-Security-Policy["']/i.test(indexHtml),
    'index.html must not carry its own CSP meta tag'
  );

  // Photo extraction stays OFF: aiLogicService still gates on the env site
  // key and still uses ReCaptchaEnterpriseProvider — this fix changes the
  // CSP only and re-enables nothing.
  const aiLogic = readFileSync(join(repoRoot, 'src', 'services', 'aiLogicService.ts'), 'utf8');
  assert.ok(aiLogic.includes('ReCaptchaEnterpriseProvider'), 'aiLogicService still uses ReCaptchaEnterpriseProvider');
  assert.ok(aiLogic.includes('VITE_RECAPTCHA_ENTERPRISE_SITE_KEY'), 'aiLogicService still gates on the env site key');
  console.log('✓ [F-P2-16] CSP allows script + iframe + token exchange; photo extraction still gated');
}

// ---------------------------------------------------------------------------
// F-P2-17 — only overlays with a real close path count as dismissable
// ---------------------------------------------------------------------------

function testOverlayDismissPaths(): void {
  console.log('--- [F-P2-17] only overlays with a close path are dismissable ---');

  // A modal with an X close button is dismissable.
  const withX = makeFakeEl({ id: 'modal-x', closeBtn: true });
  assert.equal(overlayHasDismissPath(withX), true, 'overlay with a close button is dismissable');

  // A modal with only text buttons (Cancel/Save/إغلاق/إلغاء/Continue) has no
  // button matching the close selector — it closed nothing on back press.
  const textButtonsOnly = makeFakeEl({ id: 'modal-text' });
  assert.equal(overlayHasDismissPath(textButtonsOnly), false, 'overlay with text buttons only has no dismiss path');

  // Decorative pointer-events-none layers (confetti/effects) can never be
  // interacted with — even if a close button somehow sat inside one.
  const confetti = makeFakeEl({ id: 'confetti', pointerNone: true, closeBtn: true });
  assert.equal(overlayHasDismissPath(confetti), false, 'pointer-events-none layer is never dismissable');

  // Opt-in: an Escape-only overlay marked data-dismissable counts.
  const escapeOnly = makeFakeEl({ id: 'escape-only', dismissable: true });
  assert.equal(overlayHasDismissPath(escapeOnly), true, 'data-dismissable opt-in counts as a close path');

  // Plain-object shims without querySelector (the old BB-9 fake docs) keep
  // the old behaviour instead of crashing.
  assert.equal(
    overlayHasDismissPath({ id: 'plain-shim' } as unknown as Element),
    true,
    'non-Element shim falls back to dismissable (old behaviour)'
  );

  // List behaviour: loading screens excluded (selector), no-close-path
  // overlays excluded (filter), last dismissable in DOM order is topmost.
  const modalA = makeFakeEl({ id: 'modal-a', closeBtn: true });
  const loadingScreen = makeFakeEl({ id: 'loading', loading: true, closeBtn: true });
  const noCloseTop = makeFakeEl({ id: 'no-close-top' });
  const modalB = makeFakeEl({ id: 'modal-b', closeBtn: true });
  const doc = makeFakeDoc([modalA, loadingScreen, noCloseTop, modalB]);
  assert.deepEqual(
    getDismissableOverlays(doc).map((el: any) => el.id),
    ['modal-a', 'modal-b'],
    'loading screen and no-close-path overlay must not be listed'
  );
  assert.equal(
    (getTopmostDismissableOverlay(doc) as any)?.id,
    'modal-b',
    'topmost is the last dismissable overlay in DOM order'
  );

  // The F-P2-17 case: a no-close-path overlay stacked ON TOP of a real
  // modal must not hijack the count — the press must fall through to the
  // underlying modal instead of being swallowed.
  const stackDoc = makeFakeDoc([modalA, noCloseTop]);
  assert.deepEqual(
    getDismissableOverlays(stackDoc).map((el: any) => el.id),
    ['modal-a'],
    'a no-close overlay on top must not inflate the nested-overlay count'
  );
  assert.equal(
    (getTopmostDismissableOverlay(stackDoc) as any)?.id,
    'modal-a',
    'topmost skips the no-close overlay and reports the real modal'
  );

  // A lone no-close-path overlay leaves zero dismissable overlays, so the
  // press falls through (tab / step-back / double-tap exit).
  const loneDoc = makeFakeDoc([noCloseTop]);
  assert.deepEqual(getDismissableOverlays(loneDoc), [], 'a lone no-close overlay leaves zero dismissable overlays');
  assert.equal(getTopmostDismissableOverlay(loneDoc), null, 'no dismissable overlay → null, press falls through');
  assert.equal(getTopmostDismissableOverlay(makeFakeDoc([])), null, 'empty document → null');

  // Pin: the selector App.tsx clicks must stay identical to this module's
  // copy, or the filter and the closer disagree about what is closable.
  const appSrc = readFileSync(join(repoRoot, 'src', 'App.tsx'), 'utf8');
  assert.ok(
    appSrc.includes(`topModal.querySelector('${OVERLAY_CLOSE_BUTTON_SELECTOR}')`),
    'App.tsx dismissTopmostOverlay must click the same close-button selector as backNavigation'
  );
  assert.ok(appSrc.includes('getTopmostDismissableOverlay(document)'), 'App.tsx still uses the topmost helper');
  console.log('✓ [F-P2-17] no-close-path overlays no longer count; selector pinned to App.tsx');
}

// ---------------------------------------------------------------------------
// OLD-C6 — updater pages through releases past the latest 10
// ---------------------------------------------------------------------------

async function testUpdaterPaging(): Promise<void> {
  console.log('--- [OLD-C6] updater pages through releases past the latest 10 ---');
  assert.equal(RELEASES_PAGE_SIZE, 100, 'page size must be GitHub maximum (100)');
  assert.ok(MAX_RELEASE_PAGES >= 2, 'paging must allow more than one page');
  assert.equal(
    new URL(GITHUB_RELEASES_API_URL).searchParams.get('per_page'),
    '100',
    'the shared releases URL must request 100 per page (was 10)'
  );

  // The newest usable APK build sits on page 2, past a full page of
  // non-APK releases on page 1 — the old per_page=10 check could
  // never have seen it. (Page 1 must be FULL: a short page is the
  // last page under GitHub pagination, fix3 broad-sync #8.)
  {
    const calls: string[] = [];
    const pages = new Map([
      [1, { ok: true, data: Array.from({ length: 100 }, (_, i) => release(`v9.${i}.0`)) }],
      [2, { ok: true, data: [release('apk-450')] }]
    ]);
    const res = await checkForAppUpdate(743, pagedFetch(pages, calls));
    assert.equal(res.status, 'update-available', 'APK release on page 2 must be found');
    if (res.status === 'update-available') {
      assert.equal(res.latest.runNumber, 450, 'newest usable build is apk-450');
      assert.equal(res.latest.versionCode, VERSION_CODE_BASE + 450);
    }
    assert.equal(calls.length, 2, 'check stops once a newer build is found');
    assert.ok(calls[0].includes('per_page=100&page=1'), 'page 1 requested with per_page=100');
    assert.ok(calls[1].includes('per_page=100&page=2'), 'page 2 requested with per_page=100');
  }

  // A full first page (100 releases, none usable) must continue to page 2.
  {
    const calls: string[] = [];
    const pages = new Map([
      [1, { ok: true, data: Array.from({ length: 100 }, (_, i) => release(`v8.${i}.0`)) }],
      [2, { ok: true, data: [release('apk-455')] }]
    ]);
    const res = await checkForAppUpdate(743, pagedFetch(pages, calls));
    assert.equal(res.status, 'update-available');
    if (res.status === 'update-available') assert.equal(res.latest.runNumber, 455);
    assert.equal(calls.length, 2, 'a full page with no usable release must page on');
  }

  // Usable release on page 1: exactly one fetch, no paging.
  {
    const calls: string[] = [];
    const pages = new Map([[1, { ok: true, data: [release('apk-447')] }]]);
    const res = await checkForAppUpdate(743, pagedFetch(pages, calls));
    assert.equal(res.status, 'update-available');
    assert.equal(calls.length, 1, 'a usable release on page 1 must not page further');
  }

  // Short page with no usable release: that IS the last page
  // (GitHub pagination), so up-to-date is proven in one fetch.
  {
    const calls: string[] = [];
    const pages = new Map([[1, { ok: true, data: [release('v1.0.0'), release('v1.0.1')] }]]);
    const res = await checkForAppUpdate(743, pagedFetch(pages, calls));
    assert.deepEqual(res, { status: 'up-to-date', latest: null });
    assert.equal(calls.length, 1, 'a short page ends the walk (last page)');
  }

  // Empty first page: up-to-date, one fetch.
  {
    const calls: string[] = [];
    const res = await checkForAppUpdate(743, pagedFetch(new Map(), calls));
    assert.deepEqual(res, { status: 'up-to-date', latest: null });
    assert.equal(calls.length, 1, 'an empty first page ends the walk');
  }

  // HTTP error on a later page is still a plain network error, never a throw.
  {
    const calls: string[] = [];
    const pages = new Map([
      [1, { ok: true, data: Array.from({ length: 100 }, (_, i) => release(`v6.${i}.0`)) }],
      [2, { ok: false, data: [] }]
    ]);
    const res = await checkForAppUpdate(743, pagedFetch(pages, calls));
    assert.deepEqual(res, { status: 'error', message: 'network' });
    assert.equal(calls.length, 2, 'error surfaces on the page that failed');
  }

  // The walk is capped: endless full pages of unusable releases stop at
  // MAX_RELEASE_PAGES and report check-incomplete (cross-fix P3-8:
  // cap exhaustion is not proof of up-to-date), never looping forever.
  {
    const calls: string[] = [];
    const neverEnding = (async (input: string) => {
      calls.push(input);
      return {
        ok: true,
        status: 200,
        json: async () => Array.from({ length: 100 }, (_, i) => release(`v7.${i}.0`))
      };
    }) as never;
    const res = await checkForAppUpdate(743, neverEnding);
    assert.deepEqual(res, { status: 'check-incomplete', latest: null });
    assert.equal(calls.length, MAX_RELEASE_PAGES, 'walk must stop at the page cap');
  }
  console.log('✓ [OLD-C6] updater finds builds past page 1 and stops at the page cap');
}

async function runOldMiscSmallFixesTests(): Promise<void> {
  console.log('================================================================================');
  console.log('TEST SUITE: OLD-REVIEW SMALL ITEMS (F-P2-16 CSP, F-P2-17 overlay, OLD-C6 updater)');
  console.log('================================================================================');
  testCspAllowsAppCheck();
  testOverlayDismissPaths();
  await testUpdaterPaging();
  console.log('================================================================================');
  console.log('🎉 ALL OLD-MISC-SMALL TESTS PASSED!');
  console.log('================================================================================');
}

runOldMiscSmallFixesTests().catch((err) => {
  console.error('Old-misc-small test failed:', err);
  process.exit(1);
});
