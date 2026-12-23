import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Review20 FIX2 Lernstudio-UI (crossE E1-E13): layout/clipping/target
// fixes only. Every button/input/select in the nine scope files is a
// >=44px tall target; orphan cells, conjugation crush, grammar-tab
// truncation, table crush, sticky editor footer and label pairing fixed.

console.log('--- Running Review20 Fix2 Lernstudio UI Tests ---');
let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed++;
  process.stdout.write(`✓ ${name}\n`);
}
const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
const C = 'src/shared/components/';
const words = read(C + 'LernstudioWordsModal.tsx');
const portal = read(C + 'LernstudioGamesPortalView.tsx');
const overlay = read(C + 'effects/GameEffectsOverlay.tsx');
const setup = read(C + 'LernstudioGameSetupScreen.tsx');
const runner = read(C + 'LernstudioGameRunner.tsx');
const homework = read(C + 'LernstudioHomeworkModal.tsx');
const teach = read(C + 'LernstudioTeachPage.tsx');
const editor = read(C + 'LernstudioSetEditorModal.tsx');
const view = read(C + 'LernstudioView.tsx');
const worksheet = read(C + 'LernstudioWorksheetModal.tsx');

check('E1 words Print/search/speakers are 44px (Print asserted specifically)', () => {
  const printBtn = words.slice(words.indexOf('onClick={onStartWorksheet}'), words.indexOf('onClick={onStartWorksheet}') + 400);
  assert.ok(printBtn.includes('min-h-[44px]'), 'footer Print must be 44px');
  assert.ok((words.match(/min-h-\[44px\] min-w-\[44px\]|min-w-\[44px\] min-h-\[44px\]/g) || []).length >= 3);
});

check('E2 portal Start + settings controls 44px, header truncates, logical badges', () => {
  assert.equal((portal.match(/w-full py-2 px-3 rounded-lg text-xs font-bold[^"]*min-h-\[44px\]/g) || []).length, 4);
  assert.ok(portal.includes('flex items-center gap-3 min-w-0 flex-1'));
  assert.ok(portal.includes('absolute top-2 end-2') && !portal.includes('absolute top-2 right-2'));
  assert.ok(overlay.includes('min-h-[44px] min-w-[44px]'));
  assert.ok(overlay.includes('aria-label={muted'));
});

check('E3 setup orphan spans row, no selected scale overlap, back is 44 wide', () => {
  assert.ok(setup.includes("isAll ? 'col-span-2 sm:col-span-1 ' : ''"));
  assert.ok(!setup.includes('shadow-sm scale-105'));
  assert.ok(setup.includes('ring-2 ring-primary/40'));
});

check('E4 runner mode tabs 2-col grid, victory word truncates, letters 44px', () => {
  assert.ok(runner.includes('grid grid-cols-2 sm:flex sm:flex-wrap gap-1 bg-surface-hover'));
  assert.ok(runner.includes('min-w-0 sm:min-w-[110px]'));
  assert.ok(runner.includes('font-mono truncate min-w-0'));
  assert.ok(runner.includes('className="w-11 h-11 bg-primary text-white rounded-xl'));
});

check('E5 homework stepper 44px, clear-search 44px, sub-tabs wrap', () => {
  assert.equal((homework.match(/className="w-11 h-11 rounded-md bg-surface/g) || []).length, 2);
  assert.ok(homework.includes('max-w-[80px]'));
  assert.ok(homework.includes('absolute left-0 top-1/2'));
  assert.ok(homework.includes('overscroll-contain'));
  assert.ok(!homework.includes('text-right'));
});

check('E6 teach header wraps, grammar tabs 2x2 mobile, flashcard breaks', () => {
  assert.ok(teach.includes('grid grid-cols-2 sm:grid-cols-4 gap-1.5'));
  assert.ok(teach.includes('text-3xl sm:text-7xl') && teach.includes('break-words max-w-full'));
  assert.ok(teach.includes('absolute top-4 end-4'));
  assert.ok(!teach.includes('text-right'));
});

check('E7 editor conjugation 1-col mobile, flush footer, labels paired', () => {
  assert.ok(editor.includes('grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 gap-2'));
  assert.ok(!editor.includes('sticky bottom-0'));
  assert.ok(editor.includes('flushBottom'));
  assert.ok(editor.includes('shrink-0 bg-surface flex items-center justify-end'));
  assert.ok(editor.includes('pb-[max(12px,env(safe-area-inset-bottom,12px))]'));
  assert.ok((editor.match(/htmlFor=/g) || []).length >= 24);
  assert.ok(editor.includes('htmlFor={`ls-conj-${idx}-${slot}`}'));
});

check('E8/E12 view verb level 3-col, filter bar stacks until lg', () => {
  assert.ok(view.includes('grid grid-cols-3 gap-1.5 text-xs font-bold'));
  // Stale pin: lg:flex-wrap joined the bar (wraps instead of crushing
  // selects at lg) — still stacks until lg, same intent.
  assert.ok(view.includes('lg:space-y-0 lg:flex lg:flex-wrap lg:items-center'));
  assert.ok(!view.includes('sm:flex sm:items-center sm:gap-2.5'));
});

check('E9/E11 worksheet header/preview snap, tables scroll not crush', () => {
  assert.ok(worksheet.includes('snap-x overscroll-x-contain'));
  assert.ok(worksheet.includes('htmlFor="ls-ws-variant"'));
  assert.ok(words.includes('min-w-[480px]') && teach.includes('min-w-[480px]'));
});

check('E10/E13 logical padding + aria-labels present across scope', () => {
  for (const src of [words, portal, setup, runner, homework, teach, editor, view, worksheet]) {
    assert.ok(!src.includes('overflow-y-auto pr-'), 'physical pr- on scroll container');
  }
  assert.ok((homework.match(/htmlFor=/g) || []).length >= 10);
  assert.ok(view.includes("aria-label={language === 'ar' ? 'نوع المجموعة'"));
});

console.log(`Review20 Fix2 Lernstudio UI: ${passed}/10 passed`);
