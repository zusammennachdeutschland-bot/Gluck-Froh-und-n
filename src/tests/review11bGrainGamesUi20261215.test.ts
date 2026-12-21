import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGrainRecordingUnlinkPatch } from '../services/grainService';
import { resolveGrainPartLinkUrls } from '../components/GrainTitlePicker';
import {
  getSavedQueueProgress,
  mergeDispatchedSentState
} from '../utils/whatsappQueueUtils.js';

// Review 2026-12-15 (11b): Grain/games/UI batch.
// P2-34 part-2 link empty while retries suppressed; P2-35 Grain quota
// eviction deletes the sets mirror the homework fallback reads; P2-36
// report modal backdrop/X discards manual edits, no dialog semantics;
// P3-46 lives-out game over always passed:false; P3-47 queue progress
// JSON unvalidated; P3-48 set editor Escape/X no unsaved guard; P3-49
// Grain unlink clears one slot when recording is in both; P3-50 Grain
// picker stuck loading if lesson un-cancelled in place; P3-51 hearts
// row hardcoded 3 vs maxLives 4/2; P3-52 icon-only game back buttons
// no aria-label, 40px.
// Run: npx tsx src/tests/review11bGrainGamesUi20261215.test.ts

console.log('--- Running Review 11b Grain/Games/UI (2026-12-15) Tests ---');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); }
};
if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = globalThis;
}

// P2-34: part2Known must require an actual part-2 URL (field or the URL
// the fill writes), never bare pairedRecordingId / detectedPartSlot /
// grainMeta presence; the paired recording's URL must fill link 2.
check('P2-34 part-2 known only with a real URL; paired URL fills link2', () => {
  const src = read('src/components/GrainTitlePicker.tsx');
  assert.ok(src.includes('export function resolveGrainPartLinkUrls'), 'pure part-link resolver exported');
  const knownBlock = src.slice(src.indexOf('const part2Known'), src.indexOf('const part2Pending'));
  assert.ok(!knownBlock.includes('pairedRecordingId'), 'pairedRecordingId alone must not suppress retries');
  assert.ok(!knownBlock.includes('detectedPartSlot'), 'detectedPartSlot alone must not suppress retries');
  assert.ok(knownBlock.includes('part2Url'), 'part2Known requires the resolved part-2 URL');
  assert.ok(src.includes('isPlaceholderGrainRecordingUrl'), 'placeholder URLs never fill/confirm a slot');
  // Behaviour: matched part 1 + paired part 2 fills BOTH links.
  const both = resolveGrainPartLinkUrls({
    matched: { recordingUrl: 'https://grain.com/share/recording/p1', detectedPartSlot: 'part1' },
    paired: { recordingUrl: 'https://grain.com/share/recording/p2', detectedPartSlot: 'part2' }
  });
  assert.equal(both.part1Url, 'https://grain.com/share/recording/p1');
  assert.equal(both.part2Url, 'https://grain.com/share/recording/p2');
  // No paired recording yet: part2Url undefined -> retries continue.
  const onlyP1 = resolveGrainPartLinkUrls({
    matched: { recordingUrl: 'https://grain.com/share/recording/p1', detectedPartSlot: 'part1' },
    paired: null
  });
  assert.equal(onlyP1.part2Url, undefined);
  // Placeholder part-2 URL never counts as known.
  const placeholder = resolveGrainPartLinkUrls({
    matched: { recordingUrl: 'https://grain.com/share/recording/p1', detectedPartSlot: 'part1' },
    paired: null,
    grainMetaPart2Url: 'https://grain.com/app/recordings'
  });
  assert.equal(placeholder.part2Url, undefined);
});

// P2-35: Grain quota eviction must not delete dl_lernstudio_sets, and
// the homework URL fallback must read sets through storage (primary DB
// + mirror), not the localStorage mirror alone.
check('P2-35 Grain eviction spares sets mirror; homework reads via storage', () => {
  const grain = read('src/services/grainService.ts');
  const evictBlock = grain.slice(grain.indexOf('Free the heavy evictable mirrors'));
  assert.ok(
    !evictBlock.slice(0, 600).includes("'dl_lernstudio_sets'"),
    'grain eviction list must not contain dl_lernstudio_sets'
  );
  const hw = read('src/pages/HomeworkPlayerPage.tsx');
  assert.ok(!hw.includes("localStorage.getItem('dl_lernstudio_sets')"), 'homework fallback must not read mirror only');
  assert.ok(hw.includes("storage.getItem('dl_lernstudio_sets')"), 'homework fallback reads through storage');
});

// P2-36: backdrop/X/Escape go through a guarded close that confirms
// discarding manual edits; panel carries dialog semantics; X labelled.
check('P2-36 report modal guarded close + dialog semantics', () => {
  const src = read('src/components/ArabicParentReportModal.tsx');
  assert.ok(src.includes('handleRequestClose'), 'guarded close handler exists');
  // Cards-to-pages: dialog semantics live in DrillInPageShell,
  // back/Escape route through the guarded close (no backdrop).
  assert.ok(src.includes('<DrillInPageShell'), 'report is a drill-in page');
  assert.ok(read('src/shared/components/DrillInPageShell.tsx').includes('aria-modal="true"'), 'dialog semantics in shell');
  assert.ok(/isManualEdited[\s\S]{0,400}inAppConfirm/.test(src), 'manual edits confirm before discard');
  assert.ok(src.includes('onBack={() => void handleRequestClose()}'), 'back uses guarded close');
});

// P3-46: lives-out ends report passed from >=60% accuracy, like the
// last-question ends — no hardcoded passed:false in template games.
check('P3-46 no lives-out passed:false in template games', () => {
  const solo = ['BridgeBuilder', 'ColorMaster', 'FactoryMachine', 'FollowClues', 'RobotRepair', 'RocketCountdown', 'Submarine', 'VendingMachine', 'WordRhythm', 'WordWash'];
  for (const name of solo) {
    const src = read(`src/shared/components/games/Lernstudio${name}Game.tsx`);
    assert.ok(!src.includes('passed: false'), `${name}: hardcoded passed:false remains`);
    // Review16 #24: outcome is bound to a variable first so the end
    // screen follows `passed`; still accuracy-derived, never hardcoded.
    assert.ok(/decideTemplateGameEnd\(getAccuracy\(\)\)/.test(src) && /passed: (end|endOutcome)\.passed/.test(src), `${name}: accuracy-based passed`);
  }
});

// P3-47: malformed queue-progress JSON normalizes instead of crashing
// dispatch (sentStudentIds.forEach on a string/object/null).
check('P3-47 queue progress JSON validated', () => {
  store.set('gluck_queue_bad1', JSON.stringify({ sentStudentIds: 'st_a', skippedStudentIds: null, timestamps: 'x' }));
  assert.deepEqual(getSavedQueueProgress('bad1'), { sentStudentIds: [], skippedStudentIds: [], timestamps: {} });
  store.set('gluck_queue_bad2', JSON.stringify(['st_a']));
  assert.deepEqual(getSavedQueueProgress('bad2').sentStudentIds, []);
  store.set('gluck_queue_bad3', JSON.stringify({ sentStudentIds: ['st_a', 7, null, 'st_b'], skippedStudentIds: ['st_c'], timestamps: { st_a: '10:00', st_b: 5 }, lastActiveStudentId: 9 }));
  const ok = getSavedQueueProgress('bad3');
  assert.deepEqual(ok.sentStudentIds, ['st_a', 'st_b']);
  assert.deepEqual(ok.skippedStudentIds, ['st_c']);
  assert.deepEqual(ok.timestamps, { st_a: '10:00' });
  assert.equal(ok.lastActiveStudentId, undefined);
  store.set('gluck_queue_bad4', '"just a string"');
  assert.deepEqual(getSavedQueueProgress('bad4').sentStudentIds, []);
  // Backup merge must not throw on non-array lists either.
  const merged = mergeDispatchedSentState(
    { gluck_queue_k: JSON.stringify({ sentStudentIds: 42, skippedStudentIds: 'x', timestamps: null }) },
    { gluck_queue_k: JSON.stringify({ sentStudentIds: ['st_a'], skippedStudentIds: [], timestamps: {} }) }
  );
  assert.deepEqual(JSON.parse(merged.gluck_queue_k).sentStudentIds, ['st_a']);
});

// P3-48: set editor Escape/X/Cancel confirm when dirty.
check('P3-48 set editor unsaved guard', () => {
  const src = read('src/shared/components/LernstudioSetEditorModal.tsx');
  assert.ok(src.includes('handleRequestClose'), 'guarded close exists');
  assert.ok(/isDirty[\s\S]{0,300}inAppConfirm/.test(src), 'dirty close confirms');
  assert.ok(!src.includes("if (e.key === 'Escape') onClose();"), 'Escape must not close unguarded');
});

// P3-49: same recording in both slots -> unlink clears BOTH.
check('P3-49 unlink clears both slots when recording in both', () => {
  const lesson: any = {
    id: 'les1',
    recordingLink: 'https://grain.com/share/recording/abc',
    recordingLink2: 'https://grain.com/share/recording/abc',
    grainMeta: {
      source: 'grain', matchingStatus: 'confirmed', confirmedLessonId: 'les1',
      lastSyncedAt: '2026-12-15T00:00:00.000Z',
      recordingId: 'rec1', recordingTitle: 'T', startTimestamp: 'x', durationMinutes: 40,
      recordingUrl: 'https://grain.com/share/recording/abc',
      recordingIdPart2: 'rec1', recordingTitlePart2: 'T', startTimestampPart2: 'y',
      durationMinutesPart2: 20, recordingUrlPart2: 'https://grain.com/share/recording/abc',
      workflowStatuses: ['part1_detected', 'part2_detected']
    },
    report: {
      recordingLink: 'https://grain.com/share/recording/abc',
      recordingLink2: 'https://grain.com/share/recording/abc'
    }
  };
  const patch: any = buildGrainRecordingUnlinkPatch(lesson, 'rec1', 'https://grain.com/share/recording/abc');
  assert.ok(patch, 'patch exists');
  assert.equal(patch.recordingLink, '', 'part1 link cleared');
  assert.equal(patch.recordingLink2, '', 'part2 link cleared');
  assert.equal(patch.report.recordingLink, '');
  assert.equal(patch.report.recordingLink2, '');
  assert.equal(patch.grainMeta.recordingId, '');
  assert.equal(patch.grainMeta.recordingIdPart2, '');
  assert.deepEqual(patch.grainMeta.workflowStatuses, []);
  // Single-slot unlink still leaves the other slot untouched.
  const lesson2: any = JSON.parse(JSON.stringify(lesson));
  lesson2.grainMeta.recordingIdPart2 = 'rec2';
  lesson2.recordingLink2 = 'https://grain.com/share/recording/def';
  lesson2.report.recordingLink2 = 'https://grain.com/share/recording/def';
  lesson2.grainMeta.recordingUrlPart2 = 'https://grain.com/share/recording/def';
  const patch2: any = buildGrainRecordingUnlinkPatch(lesson2, 'rec1');
  assert.equal(patch2.recordingLink, '');
  assert.equal(patch2.recordingLink2, undefined, 'other slot untouched');
});

// P3-50: un-cancelling in place re-runs the picker effect.
check('P3-50 picker effect depends on cancelled state', () => {
  const src = read('src/components/GrainTitlePicker.tsx');
  // Stale pin updated: cancelled is now detected via
  // normalizeModeToken(...) === 'cancelled' (variant/Arabic spellings
  // also count) — same guard, stronger; dep array unchanged.
  assert.ok(
    src.includes("normalizeModeToken(selectedLesson.status) === 'cancelled'") &&
      /\}, \[selectedLesson\.id, isCancelledLesson\]\)/.test(src),
    'effect re-runs when cancelled flips'
  );
  assert.ok(src.includes('ranForLessonRef.current = null'), 'cancelled lesson does not latch ranFor');
});

// P3-51: hearts rows render maxLives hearts.
check('P3-51 hearts row uses maxLives', () => {
  for (const name of ['BalloonPop', 'WhackAMole', 'Sorting', 'WordNinja']) {
    const src = read(`src/shared/components/games/Lernstudio${name}Game.tsx`);
    assert.ok(!src.includes('Array.from({ length: 3 })'), `${name}: hardcoded 3 hearts`);
    assert.ok(!src.includes('[1, 2, 3].map((heart)'), `${name}: hardcoded [1,2,3] hearts`);
    assert.ok(src.includes('length: maxLives'), `${name}: hearts from maxLives`);
  }
});

// P3-52: icon-only back buttons: aria-label + 44px target (p-3 = 12px
// padding + 20px icon), no p-2.5 icon-only back button left.
check('P3-52 icon-only game back buttons labelled, 44px', () => {
  const games = ['BridgeBuilder', 'ColorMaster', 'FactoryMachine', 'FollowClues', 'IslandCrossing', 'PitStop', 'PuzzleMasters', 'RobotRepair', 'RocketCountdown', 'SpaceFleet', 'Submarine', 'TargetAttack', 'TeamAuction', 'TowerArchitects', 'VendingMachine', 'WhatsInTheBox', 'WordRhythm', 'WordWash', 'Sentence'];
  for (const name of games) {
    const src = read(`src/shared/components/games/Lernstudio${name}Game.tsx`);
    assert.ok(!/onClick=\{onBack\} className="p-2\.5/.test(src), `${name}: 40px icon-only back remains`);
    assert.ok(!/onClick=\{onBack\}\s*\n\s*className="p-2\.5/.test(src), `${name}: 40px icon-only back remains (multiline)`);
    assert.ok(/aria-label=/.test(src), `${name}: aria-label present`);
    assert.ok(src.includes('min-w-[44px] min-h-[44px]'), `${name}: 44px target`);
  }
});

console.log('✅ All Review 11b Grain/Games/UI Tests Passed Successfully!');
