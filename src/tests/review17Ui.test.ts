/**
 * Review 17 stream D — homework/Grain/UI/games: items 16, 38–48.
 * Behavioral where a pure seam exists; source pins for React wiring.
 * Run: npx tsx src/tests/review17Ui.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isHomeworkClosedByDate } from '../shared/homeworkDeadline';
import { getHomeworkFollowUpRoster } from '../shared/homeworkStorageSync';
import { filterGrainLibraryEntries } from '../services/grainRecordingStatus';
import { buildLernstudioDraftFromGrainEducationalDraft } from '../services/grainService';
import { normalizeLernstudioSet, normalizeGrammarContent } from '../shared/grammarEngine';
import { getWheelMaxPointsPerTurn, getWheelSegments } from '../shared/lernstudioTranslations';
import { partitionSaveableSetItems } from '../shared/lernstudioVocabularyAdapter';
import { validateAndParseLernstudioJson } from '../shared/lernstudioAiUtils';
import { isValidMissingLetterMask } from '../shared/lernstudioQuestionAdapter';

(globalThis as any).__TEST_ENV__ = true;
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// 16 — deadline edit after a manual reopen re-arms the close
check('16 reopened homework with past deadline stays open only while stamp survives', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  // Reopened after the old close: exempt (the M34 rule).
  assert.equal(
    isHomeworkClosedByDate({ deadline: '2026-12-10', manualReopenedAt: now - 1000 }, now),
    false
  );
  // After a deadline edit clears the stamp, the past date closes it.
  assert.equal(isHomeworkClosedByDate({ deadline: '2026-12-10' }, now), true);
  const src = read('src/shared/homeworkStorageSync.ts');
  const fn = src.slice(src.indexOf('export async function updateHomeworkAssignmentMetadata'));
  assert.ok(fn.slice(0, 2000).includes('delete updated.manualReopenedAt'));
});

// 38 — Grain student filter is date-bounded by membership
check('38 recordings before joining / after leaving are not attributed', () => {
  const entry = (dateYmd: string, lesson: any = null): any => ({
    id: `e_${dateYmd}`,
    title: 'Gruppe',
    startDatetime: `${dateYmd}T15:00:00.000Z`,
    dateYmd,
    segments: [],
    lifecycleStatus: 'lesson_extraction_completed',
    participantNames: [],
    recognition: { group: { id: 'g1', name: 'G1' }, groupName: 'G1', lesson }
  });
  const joiner: any = { id: 's1', name: 'Joiner', groupId: 'g1', joinedDate: '2026-12-01' };
  assert.equal(filterGrainLibraryEntries([entry('2026-11-20')], { studentFilter: 's1', students: [joiner] }).length, 0);
  assert.equal(filterGrainLibraryEntries([entry('2026-12-05')], { studentFilter: 's1', students: [joiner] }).length, 1);
  const leaver: any = {
    id: 's2', name: 'Leaver', groupId: 'g2', previousGroupIds: ['g1'],
    groupHistory: [{ groupId: 'g1', joinedDate: '2026-09-01', leftDate: '2026-11-30' }]
  };
  assert.equal(filterGrainLibraryEntries([entry('2026-11-20')], { studentFilter: 's2', students: [leaver] }).length, 1);
  assert.equal(filterGrainLibraryEntries([entry('2026-12-05')], { studentFilter: 's2', students: [leaver] }).length, 0);
  // Lesson records are direct evidence and override the dates.
  const attended = entry('2026-11-20', { id: 'l1', groupId: 'g1', report: { studentAttendance: { s1: 'present' } } });
  assert.equal(filterGrainLibraryEntries([attended], { studentFilter: 's1', students: [joiner] }).length, 1);
});

// 39 — follow-up roster = assigned snapshot / membership at creation
check('39 joiner after creation excluded, leaver kept, archived dropped', () => {
  const hw: any = {
    audienceMode: 'group', groupId: 'g1', createdAt: '2026-12-01T10:00:00Z',
    assignedStudents: [
      { id: 'old', name: 'Old', groupId: 'g1' },
      { id: 'gone', name: 'Gone', groupId: 'g1' }
    ]
  };
  const roster: any[] = [
    { id: 'old', name: 'Old', groupId: 'g2' }, // left after creation
    { id: 'gone', name: 'Gone', groupId: 'g1', status: 'archived' },
    { id: 'new', name: 'New', groupId: 'g1', joinedDate: '2026-12-10' } // joined later
  ];
  assert.deepEqual(getHomeworkFollowUpRoster(hw, roster).map((s) => s.id), ['old']);

  // Legacy assignment without a snapshot: membership at creation date.
  const legacy: any = { audienceMode: 'group', groupId: 'g1', createdAt: '2026-12-01T10:00:00Z' };
  const legacyRoster: any[] = [
    { id: 'member', name: 'Member', groupId: 'g1', joinedDate: '2026-09-01' },
    { id: 'late', name: 'Late', groupId: 'g1', joinedDate: '2026-12-10' },
    {
      id: 'former', name: 'Former', groupId: 'g2',
      groupHistory: [{ groupId: 'g1', joinedDate: '2026-09-01', leftDate: '2026-12-05' }]
    },
    {
      id: 'earlier', name: 'Earlier', groupId: 'g2',
      groupHistory: [{ groupId: 'g1', joinedDate: '2026-09-01', leftDate: '2026-11-01' }]
    }
  ];
  assert.deepEqual(
    getHomeworkFollowUpRoster(legacy, legacyRoster).map((s) => s.id).sort(),
    ['former', 'member']
  );
  const utils = read('src/utils/lessonHomeworkLinkUtils.ts');
  assert.ok(utils.includes('getHomeworkFollowUpRoster(assignment, rosterStudents)'));
});

// 40 — creating a set from a Grain draft cannot duplicate per tap
check('40 both Grain draft save paths claim synchronously', () => {
  const lib = read('src/components/GrainRecordingsLibraryView.tsx');
  assert.ok(lib.includes('approvedDraftRef'));
  assert.ok(lib.includes('if (approvedDraftRef.current === draftKey) return;'));
  const sheet = read('src/components/GrainRecordingDetailsSheet.tsx');
  assert.ok(sheet.includes('disabled={Boolean(draftApprovedMessage)}'));
  const panel = read('src/components/GrainLessonMatcherPanel.tsx');
  assert.ok(panel.includes('lernstudioSavingRef'));
  assert.ok(panel.includes('if (lernstudioSavingRef.current.has(activeDraft.recordingId)) return;'));
});

// 41 — Grain vocab set kind valid, level capped at A2
check('41 Grain draft set is vocab kind and never above A2', () => {
  const draft: any = {
    recordingId: 'r1',
    vocabulary: [{ german: 'Hund', article: 'der', arabic: 'كلب' }],
    grammar: [],
    importantExamples: [],
    mainLearningObjectives: ['Tiere'],
    whatWasCoveredAr: 'حيوانات'
  };
  const set = buildLernstudioDraftFromGrainEducationalDraft(draft, { level: 'B1' as any });
  assert.equal(set.setKind, 'vocab');
  assert.equal(set.level, 'A2');
  assert.equal(buildLernstudioDraftFromGrainEducationalDraft(draft, { level: 'A1' }).level, 'A1');
  // Already-saved 'vocabulary' sets are repaired on normalize.
  const repaired = normalizeLernstudioSet({ id: 'x', title: 'T', setKind: 'vocabulary', items: [] });
  assert.equal(repaired.setKind, 'vocab');
});

// 42 — clearing the German explanation saves
check('42 editor writes explicit undefined for cleared explanationDe', () => {
  const editor = read('src/shared/components/LernstudioSetEditorModal.tsx');
  assert.ok(editor.includes('explanationDe: explanationDe.trim() || undefined'));
  assert.ok(!editor.includes('...(explanationDe.trim() ? { explanationDe: explanationDe.trim() } : {})'));
  const gc = normalizeGrammarContent(
    { lessonTitle: 'L', grammarTopic: 'G', explanationAr: 'شرح', explanationDe: undefined, rules: [], examples: [], exercises: [] },
    'L', 'G', 'teacher_created'
  );
  assert.equal(gc?.explanationDe, undefined);
});

// 43 — random picker: no archived/deleted/fake, manual names survive
check('43 shared picker filters roster and keeps manual names apart', () => {
  const src = read('src/shared/RandomStudentPickerModal.tsx');
  // Pin updated (R38b): isRandomPickerCandidate excludes archived/
  // deleted variants (status spellings, flags, stamps) — stronger
  // than the old raw s.status/deleted checks.
  assert.ok(src.includes('isRandomPickerCandidate(s)'));
  assert.ok(src.includes("['archived', 'is_archived', 'deleted', 'is_deleted', 'inactive',"));
  assert.ok(src.includes('flag(s.archived) || flag(s.isArchived) || flag(s.deleted) || flag(s.isDeleted)'));
  assert.ok(!src.includes("'Max', 'Mia'"));
  assert.ok(src.includes('manualCandidates'));
  assert.ok(!src.includes('setCandidates(students.map'));
});

// 44 — wheel max covers the 250 challenge segment
check('44 wheel max per turn = 250 in every language', () => {
  for (const lang of ['ar', 'en', 'de']) {
    assert.equal(getWheelMaxPointsPerTurn(lang), 250);
    assert.ok(getWheelSegments(lang).some((s) => s.type === 'challenge' && s.value === 250));
  }
  const game = read('src/shared/components/games/LernstudioWheelGame.tsx');
  assert.ok(game.includes('maxScore: maxTurns * getWheelMaxPointsPerTurn(language)'));
});

// 45 — TTS generation claimed before the stop await
check('45 speak claims generation synchronously before stopping engines', () => {
  const src = read('src/shared/audioSpeechUtils.ts');
  assert.ok(src.includes('claimSpeechGeneration'));
  const claim = src.slice(src.indexOf('const claimSpeechGeneration'));
  assert.ok(claim.indexOf('speechGeneration += 1') < claim.indexOf('await stopSpeechEngines()'));
  assert.ok(!src.includes('await stopGermanSpeech();\n  const generation'));
  assert.ok(!src.includes('await stopGermanSpeech();\n    const generation'));
});

// 46 — copy success only after the clipboard write resolves
check('46 homework link and set code await clipboard before announcing', () => {
  const modal = read('src/shared/components/LernstudioHomeworkModal.tsx');
  assert.ok(modal.includes('await navigator.clipboard.writeText(linkText)'));
  assert.ok(!modal.includes('navigator.clipboard.writeText(msg)'));
  const view = read('src/shared/components/LernstudioView.tsx');
  assert.ok(view.includes('await navigator.clipboard.writeText(jsonString)'));
});

// 47 — photo-extracted draft cannot save empty / silently drop words
check('47 draft save partitions items, confirms drops, blocks empty', () => {
  const { validItems, droppedCount } = partitionSaveableSetItems([
    { id: '1', german: 'Hund', arabic: 'كلب' },
    { id: '2', german: 'Katze', arabic: '' },
    { id: '3', german: '', arabic: 'طائر' }
  ] as any);
  assert.equal(validItems.length, 1);
  assert.equal(droppedCount, 2);
  const modal = read('src/shared/components/LernstudioAiModal.tsx');
  const save = modal.slice(modal.indexOf('const handleSaveExtractedDraft'));
  assert.ok(save.slice(0, 3000).includes('partitionSaveableSetItems'));
  assert.ok(save.slice(0, 4500).includes('validItems.length === 0 && !hasGrammarContent'));
});

// 48 — two-letter word gets no fake mask; stored fakes are skipped
check('48 Ei gets no trailing-underscore mask', () => {
  const res = validateAndParseLernstudioJson(JSON.stringify({
    title: 'T', topic: 'T',
    items: [
      { german: 'das Ei', article: 'das', arabic: 'بيضة', wordType: 'noun' },
      { german: 'die Katze', article: 'die', arabic: 'قطة', wordType: 'noun' }
    ]
  }));
  assert.equal(res.success, true);
  const ei = res.data!.items!.find((i) => i.german.includes('Ei'));
  assert.ok(!ei?.missingLetterWord, `Ei mask must be empty, got ${ei?.missingLetterWord}`);
  assert.equal(isValidMissingLetterMask('das Ei', 'Ei_'), false);
  // Review20 pass2 #11: masked letter must be a consonant.
  assert.equal(isValidMissingLetterMask('das Ei', '_i'), false);
  assert.equal(isValidMissingLetterMask('die Katze', 'K_tze'), false);
  assert.equal(isValidMissingLetterMask('die Katze', 'Ka_ze'), true);
  const adapter = read('src/shared/lernstudioQuestionAdapter.ts');
  assert.ok(adapter.includes('isValidMissingLetterMask(item.german, item.missingLetterWord)'));
});

console.log(`\nreview17Ui: ${passed} checks passed`);
