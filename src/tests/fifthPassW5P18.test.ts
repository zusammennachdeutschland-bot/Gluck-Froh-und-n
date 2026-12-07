/**
 * Fifth-pass W5: P18 — set editor can never clear removed grammar content
 * or verb links.
 *
 * The modal builds the saved set as `{...setToEdit, ...}` plus conditional
 * spreads that only overwrite grammarContent / verbIds when NEW content
 * exists — so deleting all grammar (or all verbs) and saving silently kept
 * the old values. The fix adds explicit `grammarContent: undefined` /
 * `verbIds: undefined` spreads when the editor shows no grammar content /
 * no verbs remain.
 *
 * Pin scope (honest): the modal's save path is component-internal and this
 * repo has no DOM/render harness, so the modal spread itself is verified
 * by inspection. What this file pins is the half the fix RELIES on: the
 * exact object the fixed modal produces — old set spread plus the explicit
 * undefined clears — must come out of the real save pipeline
 * (stripHeavyGrammarMediaForSync -> normalizeLernstudioSet -> the JSON
 * storage round-trip) with grammarContent / verbIds actually gone, while
 * the OLD shape (no explicit clears) keeps them. If the pipeline ever
 * resurrected an explicitly-cleared field, the modal fix would silently
 * fail and this test catches it.
 */
import assert from 'node:assert/strict';
import {
  normalizeLernstudioSet,
  stripHeavyGrammarMediaForSync
} from '../shared/grammarEngine';

console.log('--- Running Fifth-Pass W5 P18 Tests (set editor clear) ---');

// A set as it exists before the edit: grammar section + two verb links.
function oldSet(): Record<string, any> {
  return {
    id: 'set_p18',
    title: 'Verben & Regeln',
    topic: 'Verben',
    level: 'A1',
    setKind: 'mixed',
    difficulty: 'medium',
    contentOrigin: 'teacher_created',
    createdAt: '2026-11-20T10:00:00.000Z',
    updatedAt: 1000,
    items: [
      { id: 'i1', german: 'gehen', arabic: 'يذهب', wordType: 'verb', verbId: 'v1' },
      { id: 'i2', german: 'Haus', arabic: 'بيت', article: 'das' }
    ],
    verbIds: ['v1', 'v2'],
    grammarContent: {
      lessonTitle: 'Verben & Regeln',
      grammarTopic: 'Verben',
      explanationAr: 'شرح القاعدة',
      rules: [{ id: 'r1', title: 'Regel 1', summaryAr: 'ملخص' }],
      examples: [{ id: 'e1', german: 'Ich gehe.', arabic: 'أنا أذهب.' }],
      exercises: []
    }
  };
}

// The save pipeline the modal feeds: onSaveSet -> saveLernstudioSet ->
// stripHeavyGrammarMediaForSync -> normalizeLernstudioSet -> JSON storage.
function runSavePipeline(saved: Record<string, any>): Record<string, any> {
  const cleaned = normalizeLernstudioSet(stripHeavyGrammarMediaForSync({ ...saved }));
  return JSON.parse(JSON.stringify(cleaned));
}

// ==========================================================================
// P18: FIXED SHAPE — teacher deleted all grammar and all verbs; the modal
// now spreads explicit undefineds. The saved set must have neither field.
// ==========================================================================
{
  const edited = oldSet();
  // Simulate the fixed modal save exactly: all grammar deleted
  // (nextGrammarContent undefined, grammar editor shown) and all verbs
  // removed (derivedVerbIds empty). Items keep one non-verb word, so the
  // set itself still saves.
  const derivedVerbIds: string[] = [];
  const nextGrammarContent = undefined;
  const showGrammarEditor = true;
  const savedSet = {
    ...edited,
    ...(derivedVerbIds.length > 0 ? { verbIds: derivedVerbIds } : {}),
    items: [{ id: 'i2', german: 'Haus', arabic: 'بيت', article: 'das' }],
    ...(nextGrammarContent ? { grammarContent: nextGrammarContent } : {}),
    // P18 fix — the explicit clears:
    ...(derivedVerbIds.length === 0 ? { verbIds: undefined } : {}),
    ...(showGrammarEditor && !nextGrammarContent ? { grammarContent: undefined } : {}),
    updatedAt: Date.now()
  };
  const finalSet = runSavePipeline(savedSet);
  assert.equal(finalSet.grammarContent, undefined, 'P18: cleared grammarContent must be gone after save');
  assert.equal(finalSet.verbIds, undefined, 'P18: cleared verbIds must be gone after save');
  assert.equal('grammarContent' in finalSet, false, 'P18: grammarContent key must not survive the JSON round-trip');
  assert.equal('verbIds' in finalSet, false, 'P18: verbIds key must not survive the JSON round-trip');
  assert.equal(finalSet.items.length, 1, 'P18: remaining items still save');
  assert.equal(finalSet.title, 'Verben & Regeln', 'P18: title still saves');
  console.log('[PASS] P18: explicit-undefined clears drop grammarContent + verbIds through the save pipeline');
}

// ==========================================================================
// P18: CONTROL — the OLD shape (old set spread, no explicit clears) keeps
// both fields, i.e. the bug mechanism. If this ever stops holding, the
// fixed-shape test above stops proving anything.
// ==========================================================================
{
  const edited = oldSet();
  const savedSet = {
    ...edited,
    items: [{ id: 'i2', german: 'Haus', arabic: 'بيت', article: 'das' }],
    updatedAt: Date.now()
  };
  const finalSet = runSavePipeline(savedSet);
  assert.ok(finalSet.grammarContent, 'P18 control: old shape keeps grammarContent (the bug)');
  assert.deepEqual(finalSet.verbIds, ['v1', 'v2'], 'P18 control: old shape keeps verbIds (the bug)');
  console.log('[PASS] P18 control: old shape without explicit clears keeps both fields (bug mechanism)');
}

// ==========================================================================
// P18: clearing grammar must NOT clear verbs that remain, and vice versa.
// ==========================================================================
{
  const edited = oldSet();
  const savedSet = {
    ...edited,
    items: [{ id: 'i1', german: 'gehen', arabic: 'يذهب', wordType: 'verb', verbId: 'v1' }],
    verbIds: ['v1'],
    grammarContent: undefined,
    updatedAt: Date.now()
  };
  const finalSet = runSavePipeline(savedSet);
  assert.equal(finalSet.grammarContent, undefined, 'P18: grammar cleared while verbs remain');
  assert.deepEqual(finalSet.verbIds, ['v1'], 'P18: remaining verbIds survive a grammar clear');
  console.log('[PASS] P18: grammar clear does not touch remaining verbIds');
}

console.log('--- ALL FIFTH-PASS W5 P18 TESTS PASSED ---');
