/**
 * Review20 pass7 fix team A (UI/modal/toast): 1 P2 + 2 P3.
 * P2-1 already-open modal/drawer/confirm inert over a drill-in page
 * (painted, tap-through to unseen page) — shell now also
 * visibility-hides background branches (toast-exempt), hidden-branch
 * overlays no longer count as dismissable (Back/Escape step the page
 * back and reveal the overlay/draft/pending confirm intact), and a
 * hidden inAppConfirm ignores Escape/Tab instead of resolving
 * invisibly. P3-1 persistent empty live regions (GlobalToast
 * component, inAppToast inert-strip, 11 local toasts). P3-2
 * aria-disabled + guards + 44px (AppUpdateCard, sidebar arrows).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getDismissableOverlays,
  overlayInHiddenBranch,
} from '../shared/backNavigation';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

// --- P2-1 behavioural: hidden-branch overlays are not dismissable ---
{
  const fake = (opts: {
    attrs?: string[]; inert?: boolean; visibility?: string;
    parent?: unknown; hasClose?: boolean;
  }) => ({
    hasAttribute: (a: string) => (opts.attrs ?? []).includes(a),
    getAttribute: (a: string) => (a === 'aria-hidden' && (opts.attrs ?? []).includes('aria-hidden') ? 'true' : null),
    classList: { contains: () => false },
    querySelector: () => (opts.hasClose === false ? null : {}),
    inert: opts.inert === true,
    style: { visibility: opts.visibility ?? '' },
    parentElement: opts.parent ?? null,
  });
  const visibleModal = fake({});
  const inertBranch = fake({ inert: true });
  const modalInInertBranch = fake({ parent: inertBranch });
  const hiddenBranch = fake({ visibility: 'hidden' });
  const confirmInHiddenBranch = fake({ attrs: ['data-dismissable'], parent: hiddenBranch });
  const ariaHiddenSelf = fake({ attrs: ['aria-hidden'] });
  const page = fake({ attrs: ['data-drill-in-page'] });

  assert.equal(overlayInHiddenBranch(visibleModal as never), false);
  assert.equal(overlayInHiddenBranch(modalInInertBranch as never), true, 'inert ancestor hides overlay');
  assert.equal(overlayInHiddenBranch(confirmInHiddenBranch as never), true, 'visibility:hidden ancestor hides confirm');
  assert.equal(overlayInHiddenBranch(ariaHiddenSelf as never), true);

  const doc = {
    querySelectorAll: () => [page, modalInInertBranch, confirmInHiddenBranch, visibleModal],
  } as unknown as Document;
  const overlays = getDismissableOverlays(doc);
  assert.deepEqual(overlays, [visibleModal as unknown as Element],
    'only the visible overlay over the page is dismissable; hidden modal/confirm survive Back');
}

// --- P2-1 shell: visibility hide + toast exemption + restore ---
{
  const shell = read('src/shared/components/DrillInPageShell.tsx');
  assert.ok(shell.includes("sibling.style.visibility = 'hidden'"), 'background branches visibility-hidden (inert alone paints)');
  assert.ok(shell.includes("sibling.matches('[data-global-toast], [data-inapp-toast]')"), 'toast live regions exempt from isolation');
  assert.ok(shell.includes('visibility: sibling.style.visibility'), 'previous visibility recorded');
  assert.ok(shell.includes('el.style.visibility = visibility'), 'visibility restored on page close (draft/confirm revealed)');
  assert.ok(shell.includes('inert = true'), 'inert isolation kept');
  const nav = read('src/shared/backNavigation.ts');
  assert.ok(nav.includes('!overlayInHiddenBranch(el)'), 'dismissable list excludes hidden-branch overlays');
  const dlg = read('src/shared/inAppDialog.ts');
  assert.ok(dlg.includes('hiddenBehindPage'), 'hidden confirm ignores Escape/Tab');
  assert.ok(dlg.includes("overlay.setAttribute('data-inapp-confirm', 'true')"));
  // Confirm still resolves only via its buttons / visible Escape.
  assert.ok(dlg.includes('confirmBtn.addEventListener(\'click\', () => done(true))'));
}

// --- P3-1 live regions ---
{
  const dlg = read('src/shared/inAppDialog.ts');
  assert.ok(dlg.includes("toastEl.setAttribute('data-inapp-toast', 'true')"), 'inAppToast marked for shell exemption');
  assert.ok(dlg.includes("toastEl.setAttribute('aria-live', 'polite')"));
  assert.ok(dlg.includes('requestAnimationFrame(show)'), 'text lands next frame into existing region');
  assert.ok(!dlg.includes("toastEl.style.display"), 'no display:none toggle (clear text instead)');
  assert.ok(dlg.includes('toastObserver'), 'inert-strip observer present');

  const gt = read('src/shared/components/GlobalToast.tsx');
  assert.ok(gt.includes('msg: string | null'), 'persistent component takes nullable msg');
  assert.ok(gt.includes("role=\"status\"") && gt.includes('aria-live="polite"'));
  assert.ok(gt.includes("data-global-toast=\"true\""), 'shell exemption marker kept');
  assert.ok(gt.includes("'sr-only'"), 'idle region mounted empty + visually hidden');
  assert.ok(gt.includes('requestAnimationFrame(show)'), 'text set next frame, not inserted with region');
  assert.ok(!gt.includes('INTEGRATION (AppContext.tsx'), 'integrator patch applied, doc block retired');
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes("import { GlobalToast } from '../shared/components/GlobalToast';")
    && ctx.includes('<GlobalToast msg={globalToastMsg} />')
    && !ctx.includes('{globalToastMsg && <GlobalToast')
    && !ctx.includes('function GlobalToast'),
    'AppContext renders shared GlobalToast unconditionally, local def gone');

  const locals = [
    'src/components/ActionPlansView.tsx',
    'src/components/ComplaintsSystemView.tsx',
    'src/components/HodFamiliesView.tsx',
    'src/components/HodHubView.tsx',
    'src/components/HodStudentsView.tsx',
    'src/components/SchoolScheduleView.tsx',
    'src/components/SchoolSettingsSection.tsx',
    'src/components/StageCommunicationView.tsx',
    'src/components/TermVisitPlannerView.tsx',
    'src/components/desktop/DesktopTopBar.tsx',
    'src/shared/components/LernstudioView.tsx',
  ];
  assert.equal(locals.length, 11);
  for (const f of locals) {
    const src = read(f);
    assert.ok(src.includes('Pass7 P3-1: persistent empty live region'), `${f} persistent region`);
    assert.ok(src.includes('role="status" aria-live="polite" aria-atomic="true" className="sr-only"'), `${f} live region attrs`);
  }
  // Lernstudio toast carries a focusable close button: never aria-hidden.
  assert.ok(!read('src/shared/components/LernstudioView.tsx')
    .includes('<div aria-hidden="true" className="fixed bottom-6'), 'focusable toast not aria-hidden');
}

// --- P3-2 aria-disabled residuals ---
{
  const card = read('src/components/AppUpdateCard.tsx');
  assert.ok(!/(?<!aria-)disabled=\{/.test(card), 'no disabled= left on update buttons');
  assert.ok(card.includes('aria-disabled={otaBusy}') && card.includes('aria-disabled={apkBusy}'));
  assert.ok(card.includes('if (otaBusy) return;') && card.includes('if (apkBusy) return;'), 'handler guards');
  assert.ok(card.includes('opacity-60 cursor-not-allowed'), 'busy affordance styling kept');

  const side = read('src/components/desktop/DesktopSidebar.tsx');
  assert.ok(!/(?<!aria-)disabled=\{index/.test(side), 'no disabled= left on reorder arrows');
  assert.ok(side.includes('aria-disabled={index === 0}'));
  assert.ok(side.includes('aria-disabled={index === navOrder.length - 1}'));
  assert.equal((side.match(/min-w-\[44px\] min-h-\[44px\]/g) || []).length >= 2, true, 'arrows are 44px targets');
  assert.ok(side.includes('if (targetIndex < 0 || targetIndex >= navOrder.length) return;'), 'edge guard in moveNavItem');
}

console.log('✅ review20Fix7Worship: hidden overlays reveal intact on Back, persistent live regions (global/inApp/11 local), aria-disabled update+sidebar.');
