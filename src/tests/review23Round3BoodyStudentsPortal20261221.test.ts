/**
 * Review23 ROUND3 — Boody + students/portal. NEW findings only,
 * cross-reviewing the round-1/2 fixes. Own file, NOT wired into
 * package.json (integrator wires it).
 * 1) Publisher archived-clean mark went stale: archive (clean) ->
 *    restore -> new link -> re-archive with no publish pass while
 *    active meant the sweep skipped revoking the NEW live link.
 * 2) AddStudent draft: changing ONLY a non-text field (gender,
 *    group, grade, timing…) before the async draft load landed was
 *    overwritten by the draft; clearing the form before load could
 *    resurrect it; a failed draft read blocked draft saving all
 *    session.
 * 3) Boody merge_family: no 8-student pre-check (tokens created/
 *    duplicates revoked before dying on the cap), and one sibling's
 *    non-partial merge failure after an earlier merge landed threw
 *    as if nothing merged.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

{
  const hook = read('../hooks/useParentPortalSnapshotPublisher.ts');
  assert.ok(
    hook.includes('archivedCleanRef.current.has(student.id) && getLocalParentPortalToken(student.id)'),
    'stale archived-clean mark yields to a live local token');
  assert.ok(
    hook.indexOf('archivedCleanRef.current.delete(student.id);\n            }\n            if (!archivedCleanRef.current.has(student.id))')
      > hook.indexOf('getLocalParentPortalToken(student.id)) {'),
    'clean mark cleared before the sweep decision');
  console.log('ok archived-clean stale mark');
}

{
  const add = read('../components/AddStudentModal.tsx');
  assert.ok(add.includes('const initialDraftFieldsRef = useRef({ groupId, grade, scheduleRecurrence });'),
    'initial non-text fields captured');
  assert.ok(add.includes("gender !== 'male' || hasManualGender"),
    'gender-only change before draft load counts as touched');
  assert.ok(add.includes('groupId !== init.groupId || grade !== init.grade'),
    'group/grade-only change counts as touched');
  assert.ok(add.includes('draftTouchedRef.current = true;\n    await storage.removeItem'),
    'clearing before draft load wins over the stored draft');
  assert.ok(add.includes('draft = null; // unreadable draft: start fresh, saving still works'),
    'failed draft read does not block draft saving');
  console.log('ok add-student draft touched/clear/load-failure');
}

{
  const view = read('../components/AiAssistantView.tsx');
  const merge = view.slice(view.indexOf("if(a.op==='merge_family')"), view.indexOf('// status/copy/whatsapp/open'));
  assert.ok(merge.indexOf('if(ids.length>8)') > -1
    && merge.indexOf('if(ids.length>8)') < merge.indexOf('createParentPortalToken'),
    'family cap checked before creating any token');
  assert.ok(merge.includes('let mergeLanded=ids.every((id:string)=>tokens.get(id)===keep);'),
    'already-one-family counts as landed');
  assert.ok(merge.includes("if(!mergeLanded)throw new Error(mergeWarnings[0]"),
    'only a merge where nothing landed throws');
  assert.ok(merge.includes('الدمج تم جزئياً'),
    'partial merge reported honestly, not as total failure/success');
  console.log('ok boody merge_family cap + partial honesty');
}

console.log('review23Round3BoodyStudentsPortal20261221: all passed');
