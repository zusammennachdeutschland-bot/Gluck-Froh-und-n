import assert from 'node:assert/strict';
import {
  mergeGrainSummaryIntoExplanation,
  GRAIN_SUMMARY_SEPARATOR
} from '../utils/grainSummaryInsert.js';

console.log('--- Running Grain Summary → Report Unit Tests ---');

const SUMMARY = 'تم شرح قاعدة Akkusativ مع أدوات التعريف der die das.';
const EXISTING = 'شرحنا أدوات التعريف.';

// Test 1: Empty field → filled with the summary
const filled = mergeGrainSummaryIntoExplanation('', SUMMARY);
assert.equal(filled.action, 'filled', 'Empty field should be filled');
assert.equal(filled.text, SUMMARY, 'Filled text must equal the summary');

// Test 2: Whitespace-only field counts as empty → filled
const filledBlank = mergeGrainSummaryIntoExplanation('   \n  ', SUMMARY);
assert.equal(filledBlank.action, 'filled', 'Whitespace-only field should be filled');
assert.equal(filledBlank.text, SUMMARY, 'Filled text must equal the summary');

// Test 3: Non-empty field → summary appended, teacher text kept first
const appended = mergeGrainSummaryIntoExplanation(EXISTING, SUMMARY);
assert.equal(appended.action, 'appended', 'Non-empty field should append');
assert.ok(appended.text.startsWith(EXISTING), 'Teacher text must stay at the start');
assert.ok(appended.text.endsWith(SUMMARY), 'Summary must be at the end');
assert.equal(
  appended.text,
  `${EXISTING}${GRAIN_SUMMARY_SEPARATOR}${SUMMARY}`,
  'Appended text must be existing + separator + summary'
);
assert.equal(GRAIN_SUMMARY_SEPARATOR, '\n\n', 'Separator must be a blank line');

// Test 4: Empty summary → unchanged (never wipes the field)
const emptySummary = mergeGrainSummaryIntoExplanation(EXISTING, '');
assert.equal(emptySummary.action, 'unchanged', 'Empty summary must leave the field unchanged');
assert.equal(emptySummary.text, EXISTING, 'Field text must be untouched when the summary is empty');

// Test 5: Whitespace-only summary → unchanged
const blankSummary = mergeGrainSummaryIntoExplanation(EXISTING, '  \n ');
assert.equal(blankSummary.action, 'unchanged', 'Whitespace-only summary must leave the field unchanged');
assert.equal(blankSummary.text, EXISTING, 'Field text must be untouched when the summary is blank');

// Test 6: Summary already in the field (double-tap) → unchanged, no duplicate
const alreadyThere = mergeGrainSummaryIntoExplanation(`${EXISTING}\n\n${SUMMARY}`, SUMMARY);
assert.equal(alreadyThere.action, 'unchanged', 'Re-inserting the same summary must be a no-op');
assert.equal(
  (alreadyThere.text.match(new RegExp(SUMMARY.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length,
  1,
  'Summary must appear exactly once after a double insert'
);

// Test 7: Field already equals the summary → unchanged
const identical = mergeGrainSummaryIntoExplanation(SUMMARY, SUMMARY);
assert.equal(identical.action, 'unchanged', 'Field equal to the summary must stay unchanged');
assert.equal(identical.text, SUMMARY, 'Identical text must be untouched');

// Test 8: Summary with surrounding whitespace is trimmed on fill
const padded = mergeGrainSummaryIntoExplanation('', `  ${SUMMARY} \n`);
assert.equal(padded.action, 'filled', 'Padded summary should still fill');
assert.equal(padded.text, SUMMARY, 'Filled text must be trimmed');

// Test 9: Appended summary is trimmed, existing text keeps its content
const appendedPadded = mergeGrainSummaryIntoExplanation(EXISTING, ` ${SUMMARY} `);
assert.equal(appendedPadded.action, 'appended', 'Padded summary should still append');
assert.equal(
  appendedPadded.text,
  `${EXISTING}${GRAIN_SUMMARY_SEPARATOR}${SUMMARY}`,
  'Appended text must use the trimmed summary'
);

// Test 10: Both empty → unchanged with empty text
const bothEmpty = mergeGrainSummaryIntoExplanation('', '');
assert.equal(bothEmpty.action, 'unchanged', 'Both empty must be unchanged');
assert.equal(bothEmpty.text, '', 'Both empty must stay empty');

console.log('✅ All Grain Summary → Report Unit Tests Passed Successfully!');
