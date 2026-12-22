import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAndParseLernstudioJson } from '../shared/lernstudioAiUtils';
import { isSafeWorksheetImageUrl } from '../shared/lernstudioWorksheetBuilder';
import { buildMissingLetterMask } from '../shared/lernstudioVocabularyAdapter';
import {
  applySetItemGermanEdit,
  resolveSetTranslationUpdates
} from '../shared/components/LernstudioSetEditorModal';
import {
  buildChoicesForItem,
  classroomAccuracy,
  classroomPassed,
  classroomQuestionCount,
  mergeClassroomTeamScores
} from '../shared/components/LernstudioClassroomBoard';

/**
 * Review20 fix — sets/learning (army23 summary + army-learning),
 * games excluded (hearts-out = Team24 handoff).
 * Run: npx tsx src/tests/review20FixSets.test.ts
 * NOTE: not registered in package.json (integrator owns that).
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const src = (rel: string) => fs.readFileSync(path.join(here, '..', rel), 'utf8');
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

// Army-learning #3: fingerprint mismatch alone invalidates resume.
check('homework resume fingerprint mismatch alone invalidates', () => {
  const page = src('pages/HomeworkPlayerPage.tsx');
  // CrossA P3-2: pin the current implementation, not the pre-fix string.
  assert.ok(page.includes('!matchesHomeworkContentFingerprint(saved.contentFingerprint, quizQuestions)'));
  assert.ok(page.includes('(!saved.contentFingerprint && hasStaleResponses)'));
  assert.ok(!page.includes('currentFingerprint && hasStaleResponses'));
});

// Army-learning #1: classroom mount records completion.
check('classroom mount passes onGameComplete', () => {
  const view = src('shared/components/LernstudioView.tsx');
  const mount = view.slice(view.indexOf('<LernstudioClassroomBoard'));
  assert.ok(mount.slice(0, 400).includes('onGameComplete={handleGameCompletion}'));
});

// Army-learning #4: strict worksheet image URL + escaped + words modal guard.
check('worksheet imageUrl strict + escaped, words modal safe check', () => {
  assert.equal(isSafeWorksheetImageUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeWorksheetImageUrl('data:image/png" onerror="alert(1)'), false);
  assert.equal(isSafeWorksheetImageUrl('https://tracker.example/x.png'), false);
  assert.ok(src('shared/lernstudioWorksheetBuilder.ts').includes('escapeHtml(p.imageUrl)'));
  assert.ok(src('shared/components/LernstudioWordsModal.tsx').includes('isSafePublicImageUrl(item.imageUrl)'));
});

// Army-learning #5 + army23 copy/paste round-trip fields.
check('paste parser preserves category/translations/verb linkage fields', () => {
  const parsed = validateAndParseLernstudioJson(JSON.stringify({
    title: 'Tiere', topic: 'Tiere', category: 'Wohnen', series: 'dabei', edition: 'A1.2',
    titleTranslations: { ar: 'حيوانات', de: 'Tiere' },
    topicTranslations: { ar: 'حيوانات' },
    descriptionTranslations: { ar: 'وصف' },
    sentenceBuilderSupported: false,
    verbIds: ['v_haben'], basedOnBuiltinGroupId: 'vgrp_builtin_x',
    items: [{ german: 'die Schule', arabic: 'المدرسة', category: 'Ort', syllables: ['Schu', 'le'], example: 'Die Schule ist groß.' }]
  }));
  assert.equal(parsed.success, true);
  assert.equal(parsed.data?.category, 'Wohnen');
  assert.equal(parsed.data?.sentenceBuilderSupported, false);
  assert.equal(parsed.data?.descriptionTranslations?.ar, 'وصف');
  assert.deepEqual(parsed.data?.verbIds, ['v_haben']);
  assert.equal(parsed.data?.basedOnBuiltinGroupId, 'vgrp_builtin_x');
  assert.equal(parsed.data?.items?.[0]?.example, 'Die Schule ist groß.');
  // CrossA P3-2: syllables round-trip is actually pinned now.
  assert.deepEqual(parsed.data?.items?.[0]?.syllables, ['Schu', 'le']);
  const modal = src('shared/components/LernstudioAiModal.tsx');
  for (const f of ['titleTranslations', 'topicTranslations', 'verbIds', 'basedOnBuiltinGroupId']) {
    assert.ok(modal.includes(`targetPreview.${f}`), `AiModal confirm keeps ${f}`);
  }
  const view = src('shared/components/LernstudioView.tsx');
  for (const f of ['cleanedSet.series', 'cleanedSet.edition', 'cleanedSet.category', 'cleanedSet.basedOnBuiltinGroupId', 'it.category', 'it.syllables']) {
    assert.ok(view.includes(f), `copy-code exports ${f}`);
  }
});

// Army-learning #6: teach progress write-only removed.
check('teach page no longer writes orphan progress keys', () => {
  const teach = src('shared/components/LernstudioTeachPage.tsx');
  assert.ok(!teach.includes('saveProgress('));
  assert.ok(!teach.includes('localStorage.setItem(\n        STORAGE_KEY'));
});

// Army-learning #7: missing-letter mask is consonant via shared builder.
check('set-editor German edit masks a consonant, not a vowel', () => {
  const edited = applySetItemGermanEdit(
    { id: 'i1', german: 'der Hund', arabic: 'الكلب' } as any,
    { german: 'die Schule' }
  );
  assert.equal(edited.missingLetterWord, buildMissingLetterMask('die Schule'));
  assert.ok(!/^Sch_le$/.test(edited.missingLetterWord || ''));
});

// Army-learning #8: worksheet failures visible + close guarded.
check('worksheet modal surfaces errors and guards close while generating', () => {
  const modal = src('shared/components/LernstudioWorksheetModal.tsx');
  assert.ok(modal.includes('setGenerationError('));
  assert.ok(modal.includes('disabled={isGenerating}'));
});

// Army-learning #9: nameless backfill silent + provably mine only; no claim.
check('backfill silent/uid-match only, existing unattributed not claimed', () => {
  const view = src('shared/components/LernstudioView.tsx');
  assert.ok(view.includes('onSaveSet(stamped, { silent: true })'));
  assert.ok(view.includes('s.createdByUid !== activeAuthUid'));
  assert.ok(view.includes('isExistingUnattributed'));
});

// Army-learning #10: fallback distractor never duplicates correct answer.
check('classroom fallback distractor excludes semantic duplicate', () => {
  const target = { id: 't1', german: 'der Hund', arabic: 'الكلب', emoji: '🐶' } as any;
  const choices = buildChoicesForItem(target, [target], 'de_to_ar', 'ar', () => 0.5);
  assert.ok(!choices.some((c) => !c.isCorrect && c.label.includes('كلب')));
  const target2 = { id: 't2', german: 'Hund', arabic: 'كلب', emoji: '🐶' } as any;
  const choices2 = buildChoicesForItem(target2, [target2], 'ar_to_de', 'ar', () => 0.5);
  assert.ok(!choices2.some((c) => !c.isCorrect && c.label === 'der Hund'));
});

// Army23: non-owned verb groups fork-only; fork clears command stamp.
check('non-owned verb group fork-only and forks clear createdByCommandId', () => {
  const view = src('shared/components/LernstudioView.tsx');
  assert.ok(view.includes('isNonOwnedGrp'));
  assert.ok(view.includes('createdByCommandId: undefined'));
  assert.ok(src('shared/components/LernstudioSetEditorModal.tsx').includes('createdByCommandId: undefined'));
});

// Army23: AI modal clipboard honesty + discard confirm.
check('AI modal clipboard awaited and discard confirmed', () => {
  const modal = src('shared/components/LernstudioAiModal.tsx');
  assert.ok(modal.includes('await navigator.clipboard.writeText(generatedPrompt)'));
  assert.ok(modal.includes('handleRequestClose'));
  assert.ok(modal.includes('clipboardError'));
});

// Army23: team names stale + assignedGroupId roster.
check('team names rebuild on roster change; assigned group preselected/guarded', () => {
  const prev = [{ id: 'team_1', name: 'Old, Names', score: 30, streak: 2 }];
  const rebuilt = [{ id: 'team_1', name: 'New, Names', score: 0, streak: 0 }];
  assert.equal(mergeClassroomTeamScores(prev, rebuilt, false)[0].name, 'New, Names');
  assert.equal(mergeClassroomTeamScores(prev, rebuilt, false)[0].score, 30);
  assert.equal(mergeClassroomTeamScores(prev, rebuilt, true)[0].name, 'Old, Names');
  assert.ok(src('shared/components/LernstudioGameSetupScreen.tsx').includes('set.assignedGroupId'));
  // Pin updated (R36): isLiveActiveRecord excludes deleted +
  // status-archived + legacy-flag groups, stronger than status alone.
  assert.ok(src('shared/components/LernstudioClassroomBoard.tsx').includes('g.id === selectedGroupId && isLiveActiveRecord(g)'));
});

// Army23: category filter matches its own option list (عام fallback).
check('category filter uses topic/category/عام on both sides', () => {
  const view = src('shared/components/LernstudioView.tsx');
  assert.ok(view.includes("s.topic?.trim() || s.category?.trim() || 'عام'"));
  assert.ok(view.includes("set.topic?.trim() || set.category?.trim() || 'عام'"));
});

// CrossA P2-1: classroom early-end uses the whole deck as denominator.
check('classroom early-end is not an answered-only pass', () => {
  const tiles = [
    ...Array.from({ length: 20 }, () => ({ isPowerCard: false })),
    { isPowerCard: true },
    { isPowerCard: true }
  ] as any;
  assert.equal(classroomQuestionCount(tiles), 20);
  // 1 correct of 1 answered, 19 unanswered: 5%, not a pass.
  assert.equal(classroomAccuracy(1, classroomQuestionCount(tiles)), 5);
  assert.equal(classroomPassed(1, classroomQuestionCount(tiles)), false);
  assert.equal(classroomPassed(12, classroomQuestionCount(tiles)), true);
  const board = src('shared/components/LernstudioClassroomBoard.tsx');
  assert.ok(board.includes('Math.max(classroomQuestionCount(tiles), totalRef.current)'));
  assert.ok(!board.includes('classroomPassed(correctRef.current, totalRef.current)'));
  assert.ok(!board.includes('classroomAccuracy(correctRef.current, totalRef.current)'));
  // 0-answered early end records no attempt.
  assert.ok(board.includes('onGameComplete && totalRef.current > 0'));
});

// CrossA P3-1: editor rename/fork does not leave stale translations.
check('set-editor rename drops stale translations, fork suffixes them', () => {
  const original = {
    title: 'Tiere', topic: 'Tiere', description: 'Alt',
    titleTranslations: { ar: 'حيوانات', de: 'Tiere' },
    topicTranslations: { ar: 'حيوانات' },
    descriptionTranslations: { ar: 'وصف قديم' }
  } as any;
  const renamed = resolveSetTranslationUpdates(original, {
    title: 'Berufe', topic: 'Berufe', description: 'Neu',
    isNonOwnedFork: false, copySuffix: ' (Copy)'
  });
  assert.equal('titleTranslations' in renamed && renamed.titleTranslations, undefined);
  assert.equal('topicTranslations' in renamed && renamed.topicTranslations, undefined);
  assert.equal('descriptionTranslations' in renamed && renamed.descriptionTranslations, undefined);
  const forked = resolveSetTranslationUpdates(original, {
    title: 'Tiere (Copy)', topic: 'Tiere', description: 'Alt',
    isNonOwnedFork: true, copySuffix: ' (Copy)'
  });
  assert.equal(forked.titleTranslations?.ar, 'حيوانات (Copy)');
  assert.equal(forked.titleTranslations?.de, 'Tiere (Copy)');
  assert.ok(!('topicTranslations' in forked));
  const untouched = resolveSetTranslationUpdates(original, {
    title: 'Tiere', topic: 'Tiere', description: 'Alt',
    isNonOwnedFork: false, copySuffix: ' (Copy)'
  });
  assert.deepEqual(untouched, {});
  assert.ok(src('shared/components/LernstudioSetEditorModal.tsx').includes('...resolveSetTranslationUpdates(setToEdit,'));
});

// CrossA P3-3: fallback top-up must not duplicate a pool distractor.
check('classroom fallback excludes pool-distractor semantic duplicate', () => {
  // Pool distractor is Hund/كلب; target is Katze. Fallback der Hund /
  // كلب 🐶 would be a second identical-looking wrong option.
  const target = { id: 't1', german: 'die Katze', arabic: 'القطة', emoji: '🐱' } as any;
  const pool = { id: 'p1', german: 'Hund', arabic: 'كلب', emoji: '🐶' } as any;
  const choicesAr = buildChoicesForItem(target, [target, pool], 'de_to_ar', 'ar', () => 0.5);
  const wrongAr = choicesAr.filter((c) => !c.isCorrect).map((c) => c.label);
  assert.equal(wrongAr.filter((l) => l.includes('كلب')).length, 1, wrongAr.join('|'));
  const choicesDe = buildChoicesForItem(target, [target, pool], 'ar_to_de', 'ar', () => 0.5);
  const wrongDe = choicesDe.filter((c) => !c.isCorrect).map((c) => c.label);
  assert.equal(wrongDe.filter((l) => l.includes('Hund')).length, 1, wrongDe.join('|'));
});

// Army23 #5 uncovered sub-point: fork/duplicate starts unassigned.
check('duplicate and non-owned fork clear assignedGroupId', () => {
  assert.ok(src('shared/components/LernstudioView.tsx').includes('assignedGroupId: undefined,'));
  const editor = src('shared/components/LernstudioSetEditorModal.tsx');
  assert.ok(editor.includes('!isNonOwned &&\n      setToEdit?.assignedGroupId'));
  // Army23 #2: mid-extraction close is guarded explicitly.
  assert.ok(src('shared/components/LernstudioAiModal.tsx').includes('isExtractingImages;'));
});

console.log(`\nreview20FixSets: ${passed} checks passed`);
