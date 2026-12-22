/**
 * Phone blank-screen fix (2026-12-22): index.html #root was empty with
 * no fallback and main.tsx static imports evaluate before any handler
 * or ErrorBoundary registers, so any pre-mount module failure was a
 * silent blank page. Pins:
 *  (1) static boot fallback inside #root (inline styles,
 *      data-boot-fallback + data-loading-screen="true", Arabic loading
 *      text) plus a <noscript> message;
 *  (2) inline classic watchdog before the module entry: capture-phase
 *      entry-SCRIPT errors + early vite:preloadError, only while the
 *      boot fallback is still present, one guarded auto-reload via
 *      sessionStorage dl_boot_reload_once (no reload if storage
 *      throws), 20s timeout swaps the fallback for a message + manual
 *      reload button with NO auto-reload on timeout;
 *  (3) SHA-256 of EVERY inline script in index.html present in the
 *      script-src of all three CSPs (vite.config.ts META_CSP,
 *      vercel.json, server.ts), identical modulo frame-ancestors;
 *  (4) matchMedia guards: App.tsx mq.add/removeEventListener?. and
 *      BottomNav.tsx typeof window.matchMedia === 'function';
 *  (5) no CSS hiding #root, viewport meta present.
 * Unwired on purpose (collect-only): not added to package.json.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

let n = 0;
const check = (name: string, fn: () => void) => {
  fn();
  n += 1;
  console.log(`ok ${n} - ${name}`);
};
const read = (p: string) => readFileSync(p, 'utf8');

const html = read('index.html');
const inlineScripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)]
  .filter((m) => !/\bsrc=/.test(m[1]))
  .map((m) => ({ attrs: m[1], body: m[2] }));
const watchdog = inlineScripts.find((s) => s.body.includes('dl_boot_reload_once'));

check('static boot fallback inside #root with attrs, inline styles, Arabic text, noscript', () => {
  const root = /<div id="root">([\s\S]*?)<script/.exec(html);
  assert.ok(root, '#root present before first body script');
  const inner = root![1];
  const fallback = /<div[^>]*data-boot-fallback[^>]*>/.exec(inner);
  assert.ok(fallback, 'data-boot-fallback element inside #root');
  assert.ok(fallback![0].includes('data-loading-screen="true"'),
    'fallback marked data-loading-screen="true" (otaReady/back-nav treat it as loading)');
  assert.ok(/style="[^"]+"/.test(fallback![0]), 'fallback carries inline styles (paints before CSS bundle)');
  assert.ok(inner.includes('جارٍ تحميل البرنامج'), 'Arabic loading text');
  const noscript = /<noscript>([\s\S]*?)<\/noscript>/.exec(html);
  assert.ok(noscript, 'noscript present');
  assert.ok(/[\u0600-\u06FF]/.test(noscript![1]), 'noscript message is Arabic');
});

check('watchdog is a classic inline script before the module entry, after the fallback', () => {
  assert.ok(watchdog, 'watchdog inline script present');
  assert.ok(!/type\s*=\s*"module"/.test(watchdog!.attrs), 'watchdog is classic, not module');
  const fallbackAt = html.indexOf('data-boot-fallback');
  const watchdogAt = html.indexOf('dl_boot_reload_once');
  const moduleAt = html.indexOf('<script type="module"');
  assert.ok(fallbackAt >= 0 && fallbackAt < watchdogAt, 'fallback paints before watchdog runs');
  assert.ok(moduleAt > watchdogAt, 'watchdog registers before the module entry evaluates');
});

check('watchdog guards: capture entry-SCRIPT + preloadError, fallback-gated, guarded reload, 20s manual-only timeout', () => {
  const body = watchdog!.body;
  assert.ok(/addEventListener\('error',[\s\S]*?,\s*true\)/.test(body),
    'capture-phase error listener (script load errors do not bubble)');
  assert.ok(body.includes("target.tagName !== 'SCRIPT'"), 'only SCRIPT element failures');
  assert.ok(body.includes("target.type !== 'module'"), 'only the module entry script');
  assert.ok(body.includes("addEventListener('vite:preloadError'"), 'early vite:preloadError handled');
  assert.ok(body.includes("querySelector('[data-boot-fallback]')"),
    'handlers gated on the boot fallback still being present');
  assert.ok(body.includes('dl_boot_reload_once'), 'one-reload sessionStorage key');
  assert.ok(/try\s*\{[\s\S]*?sessionStorage\.getItem[\s\S]*?sessionStorage\.setItem[\s\S]*?\}\s*catch/.test(body),
    'storage read+write inside try/catch');
  assert.ok(/catch \(e\) \{ return false; \}/.test(body),
    'storage throwing returns false: no reload when it cannot be guarded');
  assert.ok(body.includes('}, 20000);'), '20s boot timeout');
  const timeoutPart = body.slice(body.indexOf('setTimeout'));
  assert.ok(!timeoutPart.includes('reloadOnce('), 'timeout never calls the auto-reload path');
  assert.ok(timeoutPart.includes("createElement('button')"), 'timeout adds a manual reload button');
  assert.ok(timeoutPart.includes('إعادة التحميل'), 'manual button is Arabic-labelled');
  assert.ok(timeoutPart.includes('تعذّر تحميل البرنامج'), 'timeout swaps in an Arabic failure message');
  assert.equal((body.match(/location\.reload\(\)/g) || []).length, 2,
    'exactly two reload sites: guarded auto-reload + manual button click');
});

check('SHA-256 of every inline script is in script-src of all three CSPs, identical modulo frame-ancestors', () => {
  assert.ok(inlineScripts.length >= 3, 'zoom + theme + watchdog inline scripts');
  const vercel = JSON.parse(read('vercel.json'));
  const vercelCsp: string = vercel.headers
    .flatMap((b: any) => b.headers)
    .find((h: any) => h.key === 'Content-Security-Policy').value;
  const serverCsp = /setHeader\('Content-Security-Policy',\s*"([^"]+)"\)/.exec(read('server.ts'))![1];
  const metaCsp = /const META_CSP =\s*"([^"]+)"/.exec(read('vite.config.ts'))![1];
  assert.equal(serverCsp, vercelCsp, 'server.ts CSP mirrors vercel.json exactly');
  assert.equal(metaCsp, vercelCsp.replace("frame-ancestors 'self'; ", ''),
    'vite META_CSP mirrors vercel minus frame-ancestors');
  const scriptSrc = (csp: string) =>
    csp.split(';').map((s) => s.trim()).find((s) => s.startsWith('script-src ')) || '';
  for (const { body } of inlineScripts) {
    const hash = 'sha256-' + createHash('sha256').update(body).digest('base64');
    for (const [label, csp] of [['vercel.json', vercelCsp], ['server.ts', serverCsp], ['vite META_CSP', metaCsp]] as const) {
      assert.ok(scriptSrc(csp).includes(`'${hash}'`),
        `${label} script-src missing inline-script hash ${hash} (recompute after editing index.html)`);
    }
  }
  assert.ok(!scriptSrc(vercelCsp).includes("'unsafe-inline'"), 'never unsafe-inline for scripts');
});

check('matchMedia guards in App.tsx and BottomNav.tsx', () => {
  const app = read('src/App.tsx');
  assert.ok(app.includes("mq.addEventListener?.('change', onChange)"), 'App mq.addEventListener?.');
  assert.ok(app.includes("mq.removeEventListener?.('change', onChange)"), 'App mq.removeEventListener?.');
  assert.ok(!/mq\.addEventListener\(/.test(app), 'no unguarded mq.addEventListener in App');
  assert.ok(!/mq\.removeEventListener\(/.test(app), 'no unguarded mq.removeEventListener in App');
  const nav = read('src/components/BottomNav.tsx');
  assert.ok(nav.includes("typeof window.matchMedia === 'function'"),
    'BottomNav initializer guards typeof window.matchMedia');
  assert.ok(nav.includes("typeof window.matchMedia !== 'function'"),
    'BottomNav effect guards typeof window.matchMedia');
});

check('no CSS hides #root and viewport meta is present', () => {
  const css = read('src/index.css');
  for (const m of css.matchAll(/([^{}]*#root[^{}]*)\{([^{}]*)\}/g)) {
    assert.ok(!/display\s*:\s*none/.test(m[2]), `#root rule must not display:none (${m[1].trim()})`);
    assert.ok(!/visibility\s*:\s*hidden/.test(m[2]), `#root rule must not visibility:hidden (${m[1].trim()})`);
    assert.ok(!/opacity\s*:\s*0(\s|;|$)/.test(m[2]), `#root rule must not opacity:0 (${m[1].trim()})`);
  }
  assert.ok(!/#root[^{}]*\{[^}]*display\s*:\s*none/.test(html), 'index.html does not hide #root');
  const viewport = /<meta name="viewport" content="([^"]+)"/.exec(html);
  assert.ok(viewport, 'viewport meta present');
  assert.ok(viewport![1].includes('width=device-width'), 'viewport width=device-width');
});

// --- Behavioural simulation of the watchdog in a vm sandbox ---
type FakeEl = {
  tagName: string; type: string; textContent: string;
  style: Record<string, string>; children: FakeEl[];
  listeners: Record<string, () => void>;
  appendChild: (c: FakeEl) => void;
  addEventListener: (t: string, f: () => void) => void;
};
const fakeEl = (tagName: string): FakeEl => ({
  tagName: tagName.toUpperCase(), type: '', textContent: '',
  style: {}, children: [], listeners: {},
  appendChild(c) { this.children.push(c); },
  addEventListener(t, f) { this.listeners[t] = f; },
});

function runWatchdog(opts: { fallback: boolean; storageThrows?: boolean; preset?: boolean }) {
  const store = new Map<string, string>();
  if (opts.preset) store.set('dl_boot_reload_once', '1');
  const fallbackEl = fakeEl('div');
  const handlers: Record<string, { fn: (e: any) => void; capture?: boolean }> = {};
  let reloads = 0;
  let timeoutCb: (() => void) | null = null;
  let timeoutMs = -1;
  const storage = {
    getItem(k: string) {
      if (opts.storageThrows) throw new Error('denied');
      return store.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      if (opts.storageThrows) throw new Error('denied');
      store.set(k, v);
    },
  };
  const windowStub = {
    addEventListener: (t: string, fn: (e: any) => void, capture?: boolean) => {
      handlers[t] = { fn, capture };
    },
    sessionStorage: storage,
    location: { reload: () => { reloads += 1; } },
    setTimeout: (cb: () => void, ms: number) => { timeoutCb = cb; timeoutMs = ms; return 1; },
  };
  const documentStub = {
    querySelector: (sel: string) =>
      sel.includes('data-boot-fallback') && opts.fallback ? fallbackEl : null,
    createElement: (tag: string) => fakeEl(tag),
  };
  vm.runInNewContext(watchdog!.body, { window: windowStub, document: documentStub, console });
  return {
    handlers, store, fallbackEl,
    get reloads() { return reloads; },
    get timeoutMs() { return timeoutMs; },
    fireTimeout: () => timeoutCb && timeoutCb(),
  };
}
const entryError = { target: { tagName: 'SCRIPT', type: 'module' } };

check('behaviour: entry-script failure while fallback present reloads exactly once', () => {
  const w = runWatchdog({ fallback: true });
  assert.equal(w.handlers['error'].capture, true, 'error listener is capture-phase');
  w.handlers['error'].fn(entryError);
  assert.equal(w.reloads, 1, 'first entry failure reloads');
  assert.equal(w.store.get('dl_boot_reload_once'), '1', 'guard flag set before reload');
  w.handlers['error'].fn(entryError);
  w.handlers['vite:preloadError'].fn({ preventDefault() {} });
  assert.equal(w.reloads, 1, 'no second auto-reload in the same session');
});

check('behaviour: non-entry failures and post-mount failures never reload', () => {
  const w = runWatchdog({ fallback: true });
  w.handlers['error'].fn({ target: { tagName: 'SCRIPT', type: '' } });
  w.handlers['error'].fn({ target: { tagName: 'IMG', type: '' } });
  w.handlers['error'].fn({ target: null });
  w.handlers['error'].fn({});
  assert.equal(w.reloads, 0, 'only module entry SCRIPT failures reload');
  const mounted = runWatchdog({ fallback: false });
  mounted.handlers['error'].fn(entryError);
  mounted.handlers['vite:preloadError'].fn({ preventDefault() {} });
  assert.equal(mounted.reloads, 0, 'fallback gone (app mounted): no reload');
});

check('behaviour: storage throwing or guard already set means no reload', () => {
  const denied = runWatchdog({ fallback: true, storageThrows: true });
  denied.handlers['error'].fn(entryError);
  denied.handlers['vite:preloadError'].fn({ preventDefault() {} });
  assert.equal(denied.reloads, 0, 'unguarded reload is refused when storage throws');
  const preset = runWatchdog({ fallback: true, preset: true });
  preset.handlers['error'].fn(entryError);
  assert.equal(preset.reloads, 0, 'dl_boot_reload_once already set: no reload');
});

check('behaviour: early vite:preloadError reloads once and preventDefaults', () => {
  const w = runWatchdog({ fallback: true });
  let prevented = 0;
  w.handlers['vite:preloadError'].fn({ preventDefault: () => { prevented += 1; } });
  assert.equal(w.reloads, 1, 'preload error before mount reloads');
  assert.equal(prevented, 1, 'default preload-error throw suppressed when reloading');
});

check('behaviour: 20s timeout swaps fallback to message + manual button, no auto-reload', () => {
  const w = runWatchdog({ fallback: true });
  assert.equal(w.timeoutMs, 20000, 'timeout is 20s');
  w.fireTimeout();
  assert.equal(w.reloads, 0, 'timeout itself never auto-reloads');
  assert.equal(w.fallbackEl.children.length, 2, 'message + button swapped in');
  assert.ok(w.fallbackEl.children[0].textContent.includes('تعذّر تحميل البرنامج'), 'Arabic failure message');
  const button = w.fallbackEl.children[1];
  assert.equal(button.tagName, 'BUTTON');
  assert.ok(button.textContent.includes('إعادة التحميل'), 'Arabic manual reload label');
  button.listeners['click']();
  assert.equal(w.reloads, 1, 'manual button reloads on tap');
  const mounted = runWatchdog({ fallback: false });
  mounted.fireTimeout();
  assert.equal(mounted.fallbackEl.children.length, 0, 'mounted app: timeout is a no-op');
  assert.equal(mounted.reloads, 0);
});

console.log(`phoneBlankScreen20261222: ${n} checks passed`);
