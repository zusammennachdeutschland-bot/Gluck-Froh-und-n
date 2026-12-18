/**
 * Review20 FIX165 team N — mobile M05-M08 (report/Teilen, homework HUD,
 * Lernstudio, games). Source guards for every fixed finding.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => fs.readFileSync(path.join(rootDir, p), 'utf8');
const game = (f: string) => read(`src/shared/components/games/${f}`);

// M05: pending-send confirm cards bounded; footer cannot be pushed off-screen.
const report = read('src/components/ArabicParentReportModal.tsx');
assert.ok(report.includes('max-h-[38dvh] overflow-y-auto overscroll-contain shrink min-h-0'),
  'pending confirm cards must live in a bounded scroll region');
assert.ok(report.includes('data-parent-report-action-bar') && report.includes('bg-surface border-t'),
  'Teilen footer stays opaque/flush');

// M06: HUD wraps between chips, chips never wrap internally, mute/finish 44px.
const hud = read('src/pages/HomeworkPlayerPage.tsx');
assert.equal((hud.match(/flex flex-wrap items-center gap-1\.5 sm:gap-2 min-w-0/g) || []).length, 2,
  'both HUD inner groups wrap');
assert.ok((hud.match(/whitespace-nowrap/g) || []).length >= 7, 'HUD chips are nowrap');
assert.ok(hud.includes('min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border text-xs'),
  'HUD mute is a 44px target');
assert.ok(hud.includes('whitespace-nowrap min-h-[44px] px-2.5 py-1.5'), 'HUD finish is 44px + nowrap');

// M07: grammar header wraps/shrinks, badge dark variant, toast above dock,
// no double bottom padding, realistic intrinsic size, words modal footer.
const editor = read('src/shared/components/LernstudioSetEditorModal.tsx');
assert.ok(editor.includes('flex flex-wrap items-center gap-1.5 min-w-0 max-w-full'),
  'grammar exercise header inner group wraps');
assert.equal((editor.match(/min-h-\[44px\] min-w-0 max-w-full/g) || []).length, 2,
  'both grammar selects can shrink');
assert.ok(editor.includes('bg-amber-500/15 text-amber-700 dark:text-amber-300'),
  'uncertain badge has dark variant');
const view = read('src/shared/components/LernstudioView.tsx');
assert.ok(view.includes('bottom-[calc(84px+env(safe-area-inset-bottom,0px))] sm:bottom-6'),
  'copy-code toast clears the dock on mobile');
assert.ok(!view.includes('pb-24 sm:pb-32'), 'no double dock bottom padding');
assert.ok(view.includes('[contain-intrinsic-size:auto_300px]'), 'set card intrinsic size realistic');
const words = read('src/shared/components/LernstudioWordsModal.tsx');
assert.ok(words.includes('max-h-[90dvh]') && words.includes('flex-1 min-h-0') && !words.includes('min-h-[250px]'),
  'words modal body can shrink so footer stays reachable');

// M08-1/2: light-mode contrast.
const sorting = game('LernstudioSortingGame.tsx');
for (const c of ['blue', 'rose', 'emerald']) {
  assert.ok(sorting.includes(`text-${c}-800 dark:text-${c}-200`), `sorting ${c} bin readable in light mode`);
  assert.ok(sorting.includes(`text-${c}-700 dark:text-${c}-300`), `sorting ${c} label readable in light mode`);
}
const sentence = game('LernstudioSentenceGame.tsx');
assert.ok(sentence.includes('text-amber-700 dark:text-amber-300'), 'sentence hint readable in light mode');
assert.ok(sentence.includes('text-emerald-700 dark:text-emerald-300/80'), 'sentence correct banner readable');
assert.ok(sentence.includes('text-rose-900 dark:text-white'), 'sentence correction readable in light mode');

// M08-3: Memory/Race/Sorting headers wrap, set title hidden on mobile,
// duplicate local sound button removed where GameSettingsControls exists.
for (const f of ['LernstudioMemoryGame.tsx', 'LernstudioRaceGame.tsx', 'LernstudioSortingGame.tsx']) {
  const src = game(f);
  assert.ok(src.includes('min-h-16') && src.includes('flex flex-wrap items-center justify-between gap-2'),
    `${f} header wraps instead of clipping`);
  assert.ok(src.includes('hidden sm:inline text-xs font-normal text-slate-400'),
    `${f} set title hidden on mobile`);
  assert.ok(!src.includes('className="h-16 border-b'), `${f} header no longer fixed h-16`);
}
for (const f of ['LernstudioMemoryGame.tsx', 'LernstudioSortingGame.tsx']) {
  assert.ok(!game(f).includes('setSoundEnabled'), `${f} duplicate sound toggle removed`);
}

// M08-4: Ultimate mobile zoom panel (44px+) + WordDetective keys wrap at 44px.
const ultimate = game('LernstudioUltimateTicTacToeGame.tsx');
assert.ok(ultimate.includes('Mobile zoom panel') && ultimate.includes('sm:hidden rounded-2xl border border-amber-400/40'),
  'ultimate has a mobile zoom panel');
assert.ok(ultimate.includes('min-h-[64px] min-w-[44px]'), 'zoom cells exceed 44px');
assert.ok(ultimate.includes('onClick={() => handleCellClick(bIdx, cellIdx)}'),
  'zoom cells use the same move handler');
const detective = game('LernstudioWordDetectiveGame.tsx');
assert.ok(detective.includes('flex flex-wrap items-center justify-center gap-1 sm:gap-1.5'),
  'detective keyboard rows wrap');
assert.ok(detective.includes('basis-[44px] min-w-[44px]'), 'detective keys are at least 44px wide');

// M08-5: cited sub-44 controls now carry the floor (spot-check each file).
const floorFiles: Array<[string, number]> = [
  ['LernstudioMemoryGame.tsx', 1], ['LernstudioRaceGame.tsx', 5],
  ['LernstudioSentenceGame.tsx', 8], ['LernstudioSpaceDefenseGame.tsx', 2],
  ['LernstudioTicTacToeGame.tsx', 3], ['LernstudioTugOfWarGame.tsx', 3],
  ['LernstudioWheelGame.tsx', 4], ['LernstudioTeamAuctionGame.tsx', 1],
  ['LernstudioWhatsInTheBoxGame.tsx', 2], ['LernstudioWordDetectiveGame.tsx', 1],
];
for (const [f, min] of floorFiles) {
  const n = (game(f).match(/min-h-\[44px\]/g) || []).length;
  assert.ok(n >= min, `${f} has >=${min} 44px floors (got ${n})`);
}
const classroom = read('src/shared/components/LernstudioClassroomBoard.tsx');
assert.equal((classroom.match(/w-11 h-11 min-w-\[44px\] min-h-\[44px\]/g) || []).length, 2,
  'classroom score steppers are 44px');
assert.ok((classroom.match(/min-h-\[44px\]/g) || []).length >= 10, 'classroom cited controls floored');
assert.ok((ultimate.match(/min-h-\[44px\]/g) || []).length >= 9, 'ultimate cited controls floored');

// M08-6: speaker is a sibling 44px button, never nested in the answer button.
const ttt = game('LernstudioTicTacToeGame.tsx');
assert.ok(!ttt.includes('hover:text-primary shrink-0"\n                    onClick'),
  'tic-tac-toe speaker no longer nested in choice button');
assert.ok(ttt.includes("aria-label={isRtl ? 'استمع للنطق' : 'Listen'}"), 'tic-tac-toe speaker is its own button');
assert.ok(!ultimate.includes('role="button"'), 'ultimate speaker no longer a nested role=button span');

// M08-7: fixed overlays scroll on short viewports.
for (const f of ['LernstudioWheelGame.tsx', 'LernstudioTicTacToeGame.tsx',
  'LernstudioUltimateTicTacToeGame.tsx', 'LernstudioMemoryGame.tsx']) {
  assert.ok(game(f).includes('overflow-y-auto'), `${f} overlay scrolls`);
}
assert.equal((game('LernstudioWheelGame.tsx').match(/overflow-y-auto/g) || []).length >= 2, true,
  'wheel question + victory overlays both scroll');

// M08-8: arena targets clamped away from edges.
assert.ok(game('LernstudioBalloonPopGame.tsx').includes('Math.min(82, Math.max(18, 12 + idx * 22'),
  'balloons clamped 18-82%');
const ninja = game('LernstudioWordNinjaGame.tsx');
assert.ok(ninja.includes('Math.max(18, Math.min(82, nextX))') && ninja.includes('x: 20 + rng() * 60'),
  'ninja fruit clamped 18-82%');
assert.ok(game('LernstudioSpaceDefenseGame.tsx').includes('Math.min(82, Math.max(18, 14 + idx * 24'),
  'space-defense ships clamped 18-82%');

console.log('review20Fix165MobileN: all assertions passed');
