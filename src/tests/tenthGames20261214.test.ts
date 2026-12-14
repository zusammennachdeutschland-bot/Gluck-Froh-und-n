import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createTemplateAttemptRecorder,
  isTemplateGamePassed
} from '../shared/components/games/useTemplateGameQuestions';
import { parseGrammarOptionsText, dedupeGrammarOptions } from '../shared/components/LernstudioSetEditorModal';
import { isTranscriptCacheable } from '../services/grainService';

// STREAM C (2026-12-14 review): template games double-counted wrong
// taps (team) and re-asked revealed questions after timeout (solo);
// grammar options could not be typed in the set editor and collapsed
// to one choice in ClassroomBoard/homework; ClassroomBoard peek-and-
// reopen + award-after-close; Grain draft not abortable, partial
// transcript cached, picker never recovering from not-connected;
// set kind/hasArticles/description uncorrectable; homework grammar
// exact-match dedupe; template questions regenerating mid-game.
// Run: npx tsx src/tests/tenthGames20261214.test.ts

console.log('--- Running Tenth Games/Grain/Homework (2026-12-14) Tests ---');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const TEAM = ['IslandCrossing', 'PitStop', 'PuzzleMasters', 'SpaceFleet', 'TargetAttack', 'TeamAuction', 'TowerArchitects'];
const SOLO = ['BridgeBuilder', 'ColorMaster', 'FactoryMachine', 'FollowClues', 'RobotRepair', 'RocketCountdown', 'Submarine', 'VendingMachine', 'WordRhythm', 'WordWash'];

// P1-12: one question counts once — 6 correct + 4 wrong = 60% passes.
check('P1-12 recorder dedupes repeat attempt key (6+4 = 60% pass)', () => {
  const r = createTemplateAttemptRecorder();
  for (let i = 0; i < 6; i++) assert.equal(r.record(true, i), true);
  for (let i = 6; i < 10; i++) {
    assert.equal(r.record(false, i), true);
    assert.equal(r.record(false, i), false, 'second record for same question ignored');
  }
  assert.equal(r.accuracy(), 60);
  assert.equal(isTemplateGamePassed(6, 10), true);
  r.reset();
  assert.equal(r.record(false, 6), true, 'reset clears the dedupe key');
});
check('P1-12 all 17 template games pass currentIndex as attempt key', () => {
  for (const name of [...TEAM, ...SOLO]) {
    const src = read(`src/shared/components/games/Lernstudio${name}Game.tsx`);
    assert.ok(!/recordAttempt\((false|choice\.isCorrect)\);/.test(src), `${name}: unkeyed recordAttempt remains`);
    assert.ok(src.includes('recordAttempt(false, currentIndex)'), `${name}: wrong/timeout keyed`);
    assert.ok(src.includes('recordAttempt(choice.isCorrect, currentIndex)'), `${name}: choice keyed`);
  }
});

// P1-13: solo timeout advances (question spent once revealed).
check('P1-13 solo timeout advances instead of re-asking revealed question', () => {
  for (const name of SOLO) {
    const src = read(`src/shared/components/games/Lernstudio${name}Game.tsx`);
    const start = src.indexOf('const handleTimeoutPenalty');
    const block = src.slice(start, src.indexOf('\n  };', start));
    assert.ok(block.includes('setCurrentIndex((prev) => prev + 1)'), `${name}: timeout must advance`);
    assert.ok(block.includes('currentIndex + 1 >= totalQuestions'), `${name}: timeout on last question ends game`);
  }
});

// P1-14: grammar options typing + one-choice elimination.
check('P1-14 options text parses separators and dedupes normalized', () => {
  assert.deepEqual(parseGrammarOptionsText('habe | hast | hat | haben'), ['habe', 'hast', 'hat', 'haben']);
  assert.deepEqual(parseGrammarOptionsText('habe | '), ['habe']);
  assert.deepEqual(dedupeGrammarOptions(['Habe', 'habe ', 'hast'], 'habe'), ['Habe', 'hast']);
  assert.deepEqual(dedupeGrammarOptions(['hast'], 'habe'), ['habe', 'hast']);
});
check('P1-14 editor keeps raw options text (separator not eaten)', () => {
  const src = read('src/shared/components/LernstudioSetEditorModal.tsx');
  assert.ok(src.includes('grammarOptionsText[ex.id] ?? (ex.options || []).join'));
  assert.ok(src.includes('setGrammarOptionsText((prev) => ({ ...prev, [ex.id]: raw }))'));
});
check('P1-14 ClassroomBoard grammar tiles: no repeat, no one-choice', () => {
  const src = read('src/shared/components/LernstudioClassroomBoard.tsx');
  assert.ok(src.includes('Math.min(tileCountToBuild, grammarPool.length)'), 'tiles capped at pool size');
  assert.ok(!src.includes('grammarPool[idx % grammarPool.length]'), 'no modulo repeat');
  assert.ok(src.includes('if (dedupedOpts.length < 2) return null;'), 'one-choice tile dropped');
});
check('P3 homework grammar dedupe is normalized, one-choice falls back', () => {
  const src = read('src/pages/HomeworkPlayerPage.tsx');
  assert.ok(src.includes('normalizeGermanGrammarAnswer(o)'), 'normalized dedupe key');
  assert.ok(!src.includes('Array.from(new Set(rawOpts))'), 'exact-match dedupe gone');
  assert.ok(src.includes('finalOptions = deduped.length > 1 ? deterministicShuffle(deduped, seed) : [];'));
});

// P2 ClassroomBoard peek/award.
check('P2 ClassroomBoard close cancels pending award and forfeits peeked tile', () => {
  const src = read('src/shared/components/LernstudioClassroomBoard.tsx');
  assert.ok(src.includes('const handleCloseTileModal'));
  assert.ok(src.includes('onClick={handleCloseTileModal}'));
  const start = src.indexOf('const handleCloseTileModal');
  const block = src.slice(start, src.indexOf('\n  };', start));
  assert.ok(block.includes('clearTimeout(pendingAwardTimerRef.current)'));
  assert.ok(block.includes("choiceFeedback === 'correct'") && block.includes('handleAwardQuestion(true)'));
  assert.ok(block.includes('showAnswer') && block.includes('handleAwardQuestion(false)'));
  // Any award cancels the pending auto-award (stale-closure re-award).
  const awardStart = src.indexOf('const handleAwardQuestion');
  const awardBlock = src.slice(awardStart, awardStart + 900);
  assert.ok(awardBlock.includes('clearTimeout(pendingAwardTimerRef.current)'));
});

// P2 Grain.
check('P2 partial transcript is not cached', () => {
  const now = 1_000_000_000_000;
  assert.equal(isTranscriptCacheable(now - 5 * 60 * 1000, now), false);
  assert.equal(isTranscriptCacheable(now + 60 * 1000, now), false, 'still recording');
  assert.equal(isTranscriptCacheable(now - 31 * 60 * 1000, now), true);
  assert.equal(isTranscriptCacheable(undefined, now), true);
});
check('P2 Grain draft is abortable and picker recovers from not-connected', () => {
  const svc = read('src/services/grainService.ts');
  assert.ok(svc.includes('signal?: AbortSignal;'));
  assert.ok(svc.includes("errorCode: 'ABORTED'"));
  assert.ok(svc.includes('recordingEndedAtMs: endedAtMs'));
  const picker = read('src/components/GrainTitlePicker.tsx');
  assert.ok(picker.includes('signal: abortController.signal'));
  const nc = picker.indexOf("setStatus('not-connected')");
  assert.ok(picker.slice(nc, nc + 300).includes("return 'sync-error';"), 'not-connected retries');
});

// P3 set editor correctable fields + frozen template questions.
check('P3 set kind/hasArticles/description are correctable', () => {
  const src = read('src/shared/components/LernstudioSetEditorModal.tsx');
  assert.ok(src.includes("if (!setToEdit && setKind === 'vocab'"), 'kind auto-derive only on creation');
  assert.ok(src.includes('hasArticles: allAreVerbs ? false : hasArticles,'));
  assert.ok(src.includes('value={description}'), 'description input exists');
  assert.ok(src.includes('description: description.trim() || undefined,'));
});
check('P3 template questions frozen per set id mid-game', () => {
  const src = read('src/shared/components/games/useTemplateGameQuestions.ts');
  assert.ok(src.includes('const freezeKey = `${gameMode}:${set.id}`;'));
  assert.ok(src.includes('const set = frozen.set;'));
  assert.ok(src.includes('}, [frozen, sessionSeed]);'));
});

console.log('All tenthGames20261214 tests passed.');
