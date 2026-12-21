/**
 * Review19 #45 (2026-12-17): a game completion screen must not show the
 * victory cup / praise below 60% — victory only at >=60%, in ALL games.
 *
 * The template games already gated their trophy on decideTemplateGameEnd;
 * the remaining unconditional cups were LernstudioGameRunner (the exact
 * checklist screen: trophy + "ممتاز! أكملت التدريب بنجاح" at 0-59%),
 * TugOfWar, Ultimate TicTacToe and the TicTacToe winner banner. Those
 * now follow the same >=60% decision as their fanfare/`passed` payload.
 *
 * Also pins the dock smooth-shrink fix (Abdo: "الشريط بيصغر ببطء" /
 * make it ناعم): uniform transform scale (width+height together,
 * 2026-12-18 device bug), never a width/layout transition.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeTemplateGameAccuracy,
  decideTemplateGameEnd,
  TEMPLATE_GAME_PASS_THRESHOLD,
} from '../shared/components/games/useTemplateGameQuestions';
import {
  DOCK_COMPACT_SCALE,
  DOCK_MORPH_SCROLL_PX,
} from '../utils/dockMorph';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => fs.readFileSync(path.join(here, rel), 'utf8');

// --- The shared decision itself: boundary is exactly 60% ---
assert.equal(TEMPLATE_GAME_PASS_THRESHOLD, 60);
for (const acc of [0, 1, 30, 59]) {
  assert.deepEqual(
    decideTemplateGameEnd(acc),
    { passed: false, showVictory: false },
    `${acc}%: no cup, no praise, not passed`
  );
}
for (const acc of [60, 61, 100]) {
  assert.deepEqual(
    decideTemplateGameEnd(acc),
    { passed: true, showVictory: true },
    `${acc}%: victory`
  );
}
assert.equal(decideTemplateGameEnd(computeTemplateGameAccuracy(5, 10)).showVictory, false, '5/10 no victory');
assert.equal(decideTemplateGameEnd(computeTemplateGameAccuracy(6, 10)).showVictory, true, '6/10 victory');
assert.equal(decideTemplateGameEnd(computeTemplateGameAccuracy(0, 0)).showVictory, false, '0/0 never victory');

// --- GameRunner (checklist screen): cup + praise follow finalResult ---
const runner = read('../shared/components/LernstudioGameRunner.tsx');
assert.ok(runner.includes('decideTemplateGameEnd(accuracy)'), 'runner uses shared decision');
assert.ok(runner.includes('setFinalResult({ accuracy, passed: end.passed })'), 'runner stores verdict for screen');
assert.ok(runner.includes('passed: end.passed'), 'payload passed = screen verdict');
assert.ok(
  /\{finalResult\?\.passed && \([\s\S]{0,300}SharedVictoryTrophyArt/.test(runner),
  'runner trophy only when passed'
);
assert.ok(
  runner.includes('finalResult?.passed\n              ? t.completedGameTitle'),
  'praise title only when passed'
);
assert.ok(runner.includes('أقل من 60%'), 'below-60 screen says so, no praise');

// --- TugOfWar / Ultimate / TicTacToe: same gate on their end screens ---
const tug = read('../shared/components/games/LernstudioTugOfWarGame.tsx');
assert.ok(/\{gamePassed && \([\s\S]{0,300}SharedVictoryTrophyArt/.test(tug), 'tug trophy only >=60%');
assert.ok(tug.includes("gamePassed ? ' 🎉' : ''"), 'tug party emoji only >=60%');
assert.ok(tug.includes('الدقة أقل من 60%'), 'tug below-60 line, no success praise');
assert.equal((tug.match(/setGamePassed\(passed\)/g) || []).length, 2, 'both tug end paths set verdict');

const ult = read('../shared/components/games/LernstudioUltimateTicTacToeGame.tsx');
assert.ok(/\{matchVictory && \([\s\S]{0,300}SharedVictoryTrophyArt/.test(ult), 'ultimate trophy only on victory');
assert.ok(ult.includes('setMatchVictory('), 'ultimate verdict set at match end');
assert.ok(
  // Integrator: winner/mode normalized first (padded/cased restore).
  ult.includes('decideUltimateTicTacToeMatchPassed({') && ult.includes("(mode === 'pvp' && winner !== null && winner !== undefined)"),
  'ultimate: AI win is never a victory, PvP either side can be'
);
assert.ok(!ult.includes('تعادل ملحمي'), 'draw is not praised as epic victory');

const ttt = read('../shared/components/games/LernstudioTicTacToeGame.tsx');
assert.ok(ttt.includes('{showVictory && <Trophy'), 'tictactoe trophy icon only on pass');
assert.ok(ttt.includes("showVictory ? ' 🎉' : ''"), 'tictactoe party emoji only on pass');
assert.ok((ttt.match(/markVictory\(/g) || []).length >= 4, 'every tictactoe end path marks verdict');

// --- Audit ALL games: no unconditional victory trophy anywhere ---
const gateTokens = [
  'isVictory',
  'gamePassed',
  'racePassed',
  'wheelPassed',
  'matchVictory',
  'finalResult?.passed',
  'passedGame',
];
const gameFiles = [
  ...fs
    .readdirSync(path.join(here, '../shared/components/games'))
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => `../shared/components/games/${f}`),
  '../shared/components/LernstudioGameRunner.tsx',
  '../shared/components/LernstudioClassroomBoard.tsx',
];
let trophyCount = 0;
for (const rel of gameFiles) {
  const src = read(rel);
  for (const m of src.matchAll(/<SharedVictoryTrophyArt/g)) {
    trophyCount += 1;
    const before = src.slice(Math.max(0, (m.index ?? 0) - 700), m.index);
    assert.ok(
      gateTokens.some((tok) => before.includes(tok)),
      `${rel}: trophy at ${m.index} must sit behind a >=60% victory gate`
    );
  }
}
assert.ok(trophyCount >= 25, `audited all game trophies (found ${trophyCount})`);

// --- Dock smooth shrink: transform only, icons undistorted ---
assert.ok(Math.abs(DOCK_COMPACT_SCALE - 70 / 92) < 1e-9, 'compact visual size = old 70% of 92%');
assert.ok(DOCK_COMPACT_SCALE < 1, 'compact scale shrinks both axes uniformly');
assert.equal(DOCK_MORPH_SCROLL_PX, 120, 'full shrink over 120px of scroll');
const nav = read('../components/BottomNav.tsx');
assert.ok(nav.includes('scale(${dockScaleForProgress(progress)'), 'dock shrinks via interpolated uniform scale');
assert.ok(!nav.includes('scaleX('), 'no scaleX-only shrink (height stayed full/distorted)');
assert.ok(!nav.includes('dockIconScaleForProgress'), 'icons shrink with dock, no counter-scale');
assert.ok(!/transition:[^}]*width/.test(nav), 'no width/layout transition (jank source)');
assert.ok(nav.includes('width: DOCK_FULL_WIDTH'), 'dock width never animates');
assert.ok(!nav.includes('backdrop-blur') && !nav.includes('BackdropFilter'), 'no backdrop blur over scroll');
assert.ok(!nav.includes('setDockCompact'), 'scroll never re-renders dock');

console.log('review19Games: all assertions passed');
