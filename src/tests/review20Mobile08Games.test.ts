/**
 * Review20 Mobile UI team 8 — games (pass11-fix tree).
 * - Remaining interval games pause while covered/hidden (BalloonPop,
 *   WhackAMole, WordNinja, Memory elapsed timer, Classroom turn timer):
 *   a lesson page/modal over the game or a hidden tab must not float
 *   balloons off, spawn moles, drift fruit, inflate elapsed time, or
 *   time out a classroom turn invisibly. 40ms loops use the cached
 *   check (pass12 P3-8: no 25x/sec full-DOM scan).
 * - Game setup selects/buttons and runner mode tabs meet the 44px
 *   touch floor; setup filter selects can shrink (min-w-0).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => fs.readFileSync(path.join(rootDir, p), 'utf8');

const hook = read('src/shared/components/games/useTemplateGameQuestions.ts');
assert.ok(hook.includes('export function createGameCoveredCache'),
  'cached covered check must exist for 40ms loops');
assert.ok(hook.includes('lastValue = isCovered()'),
  'cache must delegate to its covered check (default documentCoveredForGame)');

for (const f of ['LernstudioBalloonPopGame.tsx', 'LernstudioWordNinjaGame.tsx']) {
  const src = read(`src/shared/components/games/${f}`);
  assert.ok(src.includes('createGameCoveredCache'), `${f} must import the cached check`);
  const tick = src.indexOf('const interval = setInterval');
  assert.ok(tick >= 0 && src.indexOf('if (covered()) return;', tick) > tick,
    `${f} interval must skip covered ticks`);
}

const whack = read('src/shared/components/games/LernstudioWhackAMoleGame.tsx');
assert.ok(!whack.includes('setInterval(spawnWave, moleIntervalMs)'),
  'WhackAMole must not spawn waves unguarded');
assert.ok(whack.includes('if (templateGameTimerCovered()) return;'),
  'WhackAMole spawn must yield while covered');

const memory = read('src/shared/components/games/LernstudioMemoryGame.tsx');
assert.ok(memory.includes('if (templateGameTimerCovered()) return;'),
  'Memory elapsed timer must pause while covered');

const classroom = read('src/shared/components/LernstudioClassroomBoard.tsx');
// Fix2 crossB P2-1: documentCoveredForGame counted the game's own
// tile modal as a cover and froze the turn timer forever; the check
// must ignore the marked own overlay.
assert.ok(classroom.includes('gameCoveredIgnoringOwnOverlays'),
  'Classroom must import the own-overlay-aware covered check');
assert.ok(classroom.includes('if (gameCoveredIgnoringOwnOverlays()) return;'),
  'Classroom turn timer must pause while covered by another layer');
assert.ok(classroom.includes('data-game-own-overlay'),
  'Classroom tile modal must be marked as the game own overlay');

const setup = read('src/shared/components/LernstudioGameSetupScreen.tsx');
assert.equal((setup.match(/flex-1 min-w-0 min-h-\[44px\] px-2\.5 py-1\.5 rounded-xl border/g) || []).length, 2,
  'both setup filter selects need min-w-0 + 44px');
assert.ok(setup.includes('px-3 py-1.5 min-h-[44px] rounded-xl text-[11px]'),
  'mixed-verbs button needs 44px');
assert.ok(setup.includes('px-3.5 py-1.5 min-h-[44px] bg-primary'),
  'current-class button needs 44px');

const runner = read('src/shared/components/LernstudioGameRunner.tsx');
assert.equal((runner.match(/flex-1 min-w-0 sm:min-w-\[\d+px\] min-h-\[44px\] py-1\.5/g) || []).length, 8,
  'all 8 runner mode tabs need 44px');
assert.ok(!/flex-1 min-w-0 sm:min-w-\[\d+px\] py-1\.5/.test(runner),
  'no sub-44px runner tab remains');

console.log('review20Mobile08Games: all checks passed');
