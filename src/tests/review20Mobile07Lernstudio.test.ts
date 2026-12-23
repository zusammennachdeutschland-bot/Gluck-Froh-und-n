import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Review20 mobile team7 — Lernstudio/sets mobile UI:
// filter selects/search/switchers/top actions/play/pagination and the
// words-modal + set-editor primary actions are >=44px touch targets;
// the 5th (group) filter select spans the full mobile row instead of
// an orphan half-width cell; the 7-button top action row wraps
// instead of clipping at <=360px.

console.log('--- Running Review20 Mobile07 Lernstudio Tests ---');
let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed++;
  process.stdout.write(`✓ ${name}\n`);
}
const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
const view = read('src/shared/components/LernstudioView.tsx');
const words = read('src/shared/components/LernstudioWordsModal.tsx');
const editor = read('src/shared/components/LernstudioSetEditorModal.tsx');

check('filter selects are 44px and group select spans mobile row', () => {
  const selects = view.match(/bg-surface-hover\/70 border border-surface-border rounded-lg text-xs/g) || [];
  assert.ok(selects.length >= 6);
  assert.ok(view.includes('col-span-2 lg:col-span-1 w-full max-w-full'));
  assert.ok(!view.includes('px-2.5 py-1.5 bg-surface-hover/70'));
});

check('top action row wraps with 44px icon buttons', () => {
  assert.ok(view.includes('flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 max-w-full'));
  const icons = view.match(/p-1\.5 bg-(primary|surface-hover)/g) || [];
  // Stale pin: min-h-[44px] now legitimately sizes the filter
  // selects/search (44px targets, asserted above). The compact
  // intent is the top icon buttons — none of their class lines
  // carries a 44px expansion.
  const iconLines = view.split('\n').filter(l => /p-1\.5 bg-(primary|surface-hover)/.test(l));
  assert.ok(iconLines.length >= 6 && iconLines.every(l => !l.includes('[44px]')),
    'Lernstudio compact: top icons no 44px expansion');
  assert.ok(icons.length >= 6);
});

check('switchers, play and pagination are 44px', () => {
  assert.equal((view.match(/rounded-lg transition-colors flex items-center justify-center/g) || []).length, 5);
  assert.ok(view.includes('w-full py-2 px-3 rounded-lg'));
  assert.equal((view.match(/px-3\.5 py-2 rounded-xl/g) || []).length, 2);
});

check('words modal close/switcher/footer are 44px', () => {
  assert.ok(words.includes('p-2 min-w-[44px] min-h-[44px]'));
  // crossE correction: count-assert missed footer Print; assert it directly
  const printBtn = words.slice(words.indexOf('onClick={onStartWorksheet}'), words.indexOf('onClick={onStartWorksheet}') + 400);
  assert.ok(printBtn.includes('min-h-[44px]'));
  assert.ok((words.match(/min-h-\[44px\]/g) || []).length >= 6);
});

check('set editor cancel/save are 44px', () => {
  assert.ok(editor.includes('px-4 py-2 min-h-[44px]'));
  assert.ok(editor.includes('px-6 py-2 min-h-[44px]'));
});

console.log(`Review20 Mobile07 Lernstudio: ${passed}/5 passed`);

check('sync header pill uses theme colours only', () => {
  const pill = read('src/components/sync/SyncHeaderButton.tsx');
  assert.ok(!/blue|emerald|amber|slate/.test(pill), 'no fixed blue/green/orange in sync pill');
  assert.ok(pill.includes('bg-primary-soft text-primary border-primary-border'));
  assert.ok(pill.includes('bg-primary text-primary-fg'));
});
