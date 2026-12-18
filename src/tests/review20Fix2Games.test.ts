/**
 * Review20 Fix2 — crossB games-pause findings.
 * P2-1 Classroom turn timer self-cover; P3-1 Wheel spin covered;
 * P3-2 bot/AI turns covered (Tug/TTT/Ultimate); P3-3 setup 44px.
 * Behavioural tests for the two new helpers + pins that the games
 * actually use them (mobile08's string pin passed while the timer
 * was dead — the helper behaviour is what matters).
 *
 * Run: ./node_modules/.bin/tsx src/tests/review20Fix2Games.test.ts
 * (Needs package.json test registration by the integrator.)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  gameCoveredIgnoringOwnOverlays,
  scheduleWhenGameUncovered
} from '../shared/components/games/useTemplateGameQuestions';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => fs.readFileSync(path.join(rootDir, p), 'utf8');

// --- P2-1: own overlay is not a cover; another layer is ---
type FakeEl = {
  classList: { contains: (c: string) => boolean };
  hasAttribute: (a: string) => boolean;
  getAttribute: (a: string) => string | null;
  parentElement: null;
  style: { visibility?: string };
  inert?: boolean;
};
const fakeEl = (opts: { own?: boolean; pointerNone?: boolean; inert?: boolean } = {}): FakeEl => ({
  classList: { contains: (c) => c === 'pointer-events-none' && Boolean(opts.pointerNone) },
  hasAttribute: (a) => a === 'data-game-own-overlay' && Boolean(opts.own),
  getAttribute: () => null,
  parentElement: null,
  style: {},
  inert: Boolean(opts.inert)
});
const fakeDoc = (overlays: FakeEl[], hidden = false) =>
  ({ hidden, querySelectorAll: () => overlays }) as unknown as Document;

assert.equal(gameCoveredIgnoringOwnOverlays(fakeDoc([fakeEl({ own: true })])), false,
  'own tile modal alone must not pause the Classroom timer');
assert.equal(gameCoveredIgnoringOwnOverlays(fakeDoc([fakeEl({ own: true }), fakeEl()])), true,
  'another modal over the tile modal must pause');
assert.equal(gameCoveredIgnoringOwnOverlays(fakeDoc([fakeEl()])), true,
  'a foreign overlay alone must pause');
assert.equal(gameCoveredIgnoringOwnOverlays(fakeDoc([], true)), true,
  'hidden tab must pause');
assert.equal(gameCoveredIgnoringOwnOverlays(fakeDoc([fakeEl({ own: true }), fakeEl({ pointerNone: true })])), false,
  'pointer-events-none effect layer must not pause');
assert.equal(gameCoveredIgnoringOwnOverlays(fakeDoc([fakeEl({ own: true }), fakeEl({ inert: true })])), false,
  'hidden-branch overlay must not pause');

// --- P3-1/P3-2 helper: defer while covered, fire once on reveal ---
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
{
  let covered = true;
  let fired = 0;
  scheduleWhenGameUncovered(() => { fired += 1; }, 5, { retryMs: 5, isCovered: () => covered });
  await sleep(30);
  assert.equal(fired, 0, 'must not fire while covered');
  covered = false;
  await sleep(30);
  assert.equal(fired, 1, 'must fire once after reveal');
}
{
  let fired = 0;
  const cancel = scheduleWhenGameUncovered(() => { fired += 1; }, 5, { retryMs: 5, isCovered: () => true });
  await sleep(15);
  cancel();
  await sleep(20);
  assert.equal(fired, 0, 'cancelled deferred timeout must never fire');
}

// --- Pins: games use the helpers; no plain setTimeout left in them ---
const classroom = read('src/shared/components/LernstudioClassroomBoard.tsx');
assert.ok(classroom.includes('if (gameCoveredIgnoringOwnOverlays()) return;'));
assert.ok(classroom.includes('data-game-own-overlay'));

const wheel = read('src/shared/components/games/LernstudioWheelGame.tsx');
assert.ok(wheel.includes('createGameCoveredCache(200, gameCoveredIgnoringOwnOverlays)'),
  'Wheel spin must use the cached covered check');
assert.ok(wheel.includes('activeMs += Math.min(time - lastFrameAt, 64)'),
  'Wheel spin must accumulate only uncovered, capped frame time');
assert.ok(!wheel.includes('const elapsed = time - start'),
  'Wheel spin must not use elapsed-from-start progress');

for (const f of [
  'LernstudioWheelGame.tsx',
  'LernstudioTugOfWarGame.tsx',
  'LernstudioTicTacToeGame.tsx',
  'LernstudioUltimateTicTacToeGame.tsx'
]) {
  const src = read(`src/shared/components/games/${f}`);
  assert.ok(src.includes('scheduleWhenGameUncovered'), `${f} must defer timeouts while covered`);
  assert.ok(!/\bsetTimeout\(/.test(src), `${f} must have no plain setTimeout left`);
}
for (const f of ['LernstudioWheelGame.tsx', 'LernstudioTicTacToeGame.tsx', 'LernstudioUltimateTicTacToeGame.tsx']) {
  const src = read(`src/shared/components/games/${f}`);
  assert.ok(src.includes('data-game-own-overlay'), `${f} question modal must be marked own overlay`);
}

// --- P3-3: setup targets 44px ---
const setup = read('src/shared/components/LernstudioGameSetupScreen.tsx');
assert.ok((setup.match(/py-2\.5 px-3 rounded-2xl[\s\S]{0,400}?min-h-\[44px\]/g) || []).length >= 2,
  'question-count + difficulty buttons need 44px');
assert.ok(/py-2 px-2\.5 rounded-xl[\s\S]{0,400}?min-h-\[44px\]/.test(setup),
  'timer buttons need 44px');
assert.equal((setup.match(/justify-between p-2 rounded-xl[^"]*min-h-\[44px\]/g) || []).length, 2,
  'sound/voice toggle labels need 44px');

console.log('review20Fix2Games: all checks passed');
