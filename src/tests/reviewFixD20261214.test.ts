import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { findPairedGrainRecording } from '../components/GrainTitlePicker';
import { buildGrainSummaryCacheKey } from '../services/grainService';
import { applySetItemGermanEdit } from '../shared/components/LernstudioSetEditorModal';
import {
  classroomAccuracy,
  classroomPassed
} from '../shared/components/LernstudioClassroomBoard';
import {
  isFallbackDistractorSafe,
  normalizeArabicMeaning
} from '../pages/HomeworkPlayerPage';
import { isPlayableTemplateQuestion } from '../shared/components/games/useTemplateGameQuestions';

// Stream D review fixes 2026-12-14 (problems 8,9,10,21,22,23,24,25,26,36,38).
const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), 'utf8');

// 8: paired part of a two-part lesson is found identifier-backed only.
const rec = (over: any) => ({ id: 'r1', title: 'x', ...over });
const part1 = rec({ id: 'p1', pairedRecordingId: 'p2', detectedPartSlot: 'part1', startDatetime: '2026-12-18T10:00:00' });
const part2 = rec({ id: 'p2', detectedPartSlot: 'part2', startDatetime: '2026-12-18T10:45:00' });
assert.equal(findPairedGrainRecording([part1, part2], part1, { id: 'L1' })?.id, 'p2');
assert.equal(findPairedGrainRecording([part1, part2], part2, { id: 'L1' })?.id, 'p1');
const sameLessonPart2 = rec({
  id: 'p2',
  detectedPartSlot: 'part2',
  suggestedLessonId: 'L1',
  matchStatus: 'strong_match'
});
assert.equal(
  findPairedGrainRecording([rec({ id: 'p1', detectedPartSlot: 'part1' }), sameLessonPart2], rec({ id: 'p1', detectedPartSlot: 'part1' }), { id: 'L1' })?.id,
  'p2'
);
// Weak suggestion / same-slot duplicate never pairs.
assert.equal(
  findPairedGrainRecording(
    [part1, rec({ id: 'w', detectedPartSlot: 'part2', suggestedLessonId: 'L1', matchStatus: 'suggested_match' })],
    rec({ id: 'p1', detectedPartSlot: 'part1' }),
    { id: 'L1' }
  ),
  undefined
);
const picker = read('src/components/GrainTitlePicker.tsx');
assert.ok(picker.includes('pairedRecording: paired || null'), 'picker passes paired part to draft');
const grain = read('src/services/grainService.ts');
assert.ok(grain.includes('orderedRecordings.map(fetchMaterial)'), 'draft fetches both parts');

// 22: cache key changes when a transcript arrives after the summary.
const keyBase = {
  recordingIds: ['p1'],
  aiSummary: 'summary',
  transcript: '',
  templateSections: [],
  participants: ['Ali'],
  evaluations: []
};
assert.notEqual(
  buildGrainSummaryCacheKey(keyBase),
  buildGrainSummaryCacheKey({ ...keyBase, transcript: 'later transcript with homework' })
);
assert.notEqual(
  buildGrainSummaryCacheKey(keyBase),
  buildGrainSummaryCacheKey({ ...keyBase, recordingIds: ['p1', 'p2'] })
);
assert.equal(buildGrainSummaryCacheKey(keyBase), buildGrainSummaryCacheKey({ ...keyBase }));

// 23: selections keyed by options, not generatedAt; dropped options re-sync report.
assert.ok(!picker.includes('${draft.recordingId}:${draft.generatedAt}'));
assert.ok(picker.includes('keptTitles') && picker.includes('combineLectureTitleSelection(titleOptions, keptTitles)'));

// 9: editing the German word regenerates/clears derived fields.
const noun: any = {
  id: 'i1',
  german: 'die Katze',
  arabic: 'القطة',
  article: 'die',
  missingLetterWord: 'K_tze',
  syllables: ['Kat', 'ze'],
  wordType: 'noun'
};
const editedNoun = applySetItemGermanEdit(noun, { german: 'der Hund' });
assert.equal(editedNoun.article, 'der');
assert.equal(editedNoun.missingLetterWord, 'Hu_d');
assert.equal(editedNoun.syllables, undefined);
const noArticle = applySetItemGermanEdit(noun, { german: 'Hund' });
assert.equal(noArticle.article, undefined, 'stale article cleared');
const verb: any = {
  id: 'i2',
  german: 'gehen',
  arabic: 'يذهب',
  wordType: 'verb',
  verbId: 'gehen',
  conjugation: { ich: 'gehe', du: 'gehst', er_sie_es: 'geht', wir: 'gehen', ihr: 'geht', sie_Sie: 'gehen' },
  missingLetterWord: 'ge_en',
  syllables: ['ge', 'hen']
};
const editedVerb = applySetItemGermanEdit(verb, { german: 'machen' });
assert.notEqual(editedVerb.conjugation?.ich, 'gehe', 'old conjugation not kept');
assert.equal(editedVerb.missingLetterWord, 'mac_en');
const unknownVerb = applySetItemGermanEdit(verb, { german: 'xyzabc' });
assert.equal(unknownVerb.verbId, undefined);
assert.equal(unknownVerb.conjugation?.ich, '');
// Explicit auto-fill fields in the same update win over derived clearing.
const autofilled = applySetItemGermanEdit(verb, {
  german: 'machen',
  conjugation: { ich: 'mache', du: 'machst', er_sie_es: 'macht', wir: 'machen', ihr: 'macht', sie_Sie: 'machen' }
});
assert.equal(autofilled.conjugation?.ich, 'mache');
// Non-german edits untouched.
assert.equal(applySetItemGermanEdit(noun, { arabic: 'x' }).missingLetterWord, 'K_tze');

// 10: no focus:bg-white inputs left (white-on-white in dark).
for (const f of [
  'src/components/AddLessonModal.tsx',
  'src/components/ArabicParentReportModal.tsx',
  'src/components/LessonControlModal.tsx'
]) {
  assert.ok(!read(f).includes('focus:bg-white'), f);
  assert.ok(read(f).includes('focus:bg-surface text-text-main'), f);
}

// 21+25: undo restores accuracy counters; unanswered = 0%, no victory <60.
assert.equal(classroomAccuracy(0, 0), 0);
assert.equal(classroomAccuracy(1, 1), 100);
assert.equal(classroomPassed(0, 0), false);
assert.equal(classroomPassed(1, 2), false);
const board = read('src/shared/components/LernstudioClassroomBoard.tsx');
assert.ok(board.includes('correct: correctRef.current') && board.includes('correctRef.current = lastState.correct'));
assert.ok(board.includes('if (passed) {') && board.includes('passedGame ? BEAR_ASSETS.champion'));

// 24: fallback distractors never duplicate the correct meaning.
assert.equal(isFallbackDistractorSafe('das Buch', 'الكتاب'), false);
assert.equal(isFallbackDistractorSafe('das Buch', 'كتاب'), true); // known-meaning map is exact; listen path also dedupes german
assert.equal(isFallbackDistractorSafe('die Schule', 'المدرسه'), false, 'normalized meaning match');
assert.equal(normalizeArabicMeaning('المدرسة'), normalizeArabicMeaning('المدرسه'));
const hw = read('src/pages/HomeworkPlayerPage.tsx');
assert.ok(hw.includes('isFallbackDistractorSafe(fbGerman, item.arabic)'));
assert.ok(hw.includes('seenArabicOptions.has(key)'));

// 36: one-choice / no-correct dynamic questions are not playable.
assert.equal(isPlayableTemplateQuestion({ choices: [{ isCorrect: true }] }), false);
assert.equal(
  isPlayableTemplateQuestion({ choices: [{ isCorrect: false }, { isCorrect: false }] }),
  false
);
assert.equal(
  isPlayableTemplateQuestion({ choices: [{ isCorrect: true }, { isCorrect: false }] }),
  true
);
assert.ok(read('src/shared/components/games/useTemplateGameQuestions.ts').includes('.filter(isPlayableTemplateQuestion)'));

// 26: header buttons compact 36px visual (Abdo 2026-12-15) with 44px hit area via -inset-1; owned modals dialog + Escape.
const header = read('src/components/Header.tsx');
assert.ok((header.match(/w-9 h-9 min-w-9 min-h-9/g) || []).length >= 2);
assert.ok((header.match(/before:-inset-1/g) || []).length >= 2);
// Pass9 P3-2: Escape guard inverted (early return) + hidden-branch
// guard so Escape over a hidden drawer steps the page back instead.
assert.ok(header.includes('role="dialog"') && header.includes("e.key !== 'Escape'"));
assert.ok(header.includes('overlayInHiddenBranch(drawerRef.current)'), 'hidden drawer Escape guard');
const syncBtn = read('src/components/sync/SyncHeaderButton.tsx');
assert.ok(syncBtn.includes('min-h-9') && syncBtn.includes('before:-inset-1'));
for (const f of ['src/components/LessonControlModal.tsx', 'src/shared/components/LernstudioSetEditorModal.tsx']) {
  const src = read(f);
  // Cards-to-pages: aria-modal lives in DrillInPageShell; each page
  // keeps its own guarded Escape handler.
  assert.ok(src.includes('<DrillInPageShell'), f);
  assert.ok(src.includes("e.key === 'Escape'"), f);
}
assert.ok(read('src/shared/components/DrillInPageShell.tsx').includes('aria-modal="true"'), 'shell is aria-modal');

// 38: homework full-area loading is a skeleton, not a spinner.
assert.ok(hw.includes('animate-pulse') && !hw.includes('border-t-transparent rounded-full animate-spin'));

console.log('reviewFixD20261214: all assertions passed');
