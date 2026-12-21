/**
 * Review23 ROUND5 — Boody + students/portal. NEW findings only,
 * cross-reviewing the round-1/2/3/4 fixes. Own file, NOT wired into
 * package.json (integrator wires it).
 * 1) Navigation held behind a danger card («فتح الصفحة اتأجل لحد ما
 *    تأكد») was never executed after confirming: the card holds only
 *    the danger subset, so the held open/navigate silently vanished.
 * 2) Boody merge_family keep token fell back only to ids[0] — when
 *    the named student AND ids[0] both failed token creation, it
 *    threw although a later sibling's token could carry the merge
 *    (the management page got the any-sibling fallback in round-4).
 * 3) Duplicate-card signature treated bulk id lists as ordered:
 *    the same bulk request rephrased with ids in another order
 *    replaced the waiting card instead of pointing at it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isSameBoodyRequest } from '../utils/aiAssistant';

// 3) *Ids arrays are sets; ordered payloads keep their order.
assert.equal(isSameBoodyRequest(
  [{ type: 'app_command', op: 'bulk_delete_students', studentIds: ['s1', 's2'] }],
  [{ type: 'app_command', op: 'bulk_delete_students', studentIds: ['s2', 's1'] }]), true,
  'bulk ids in another order = same request');
assert.equal(isSameBoodyRequest(
  [{ type: 'app_command', op: 'bulk_delete_students', studentIds: ['s1', 's2'] }],
  [{ type: 'app_command', op: 'bulk_delete_students', studentIds: ['s1', 's3'] }]), false,
  'different bulk ids still differ');
assert.equal(isSameBoodyRequest(
  [{ type: 'add_set_words', setId: 'A', words: [{ german: 'Hund' }, { german: 'Katze' }] }],
  [{ type: 'add_set_words', setId: 'A', words: [{ german: 'Katze' }, { german: 'Hund' }] }]), false,
  'ordered word payload keeps order');
console.log('ok duplicate signature id-list order');

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
{
  const view = read('../components/AiAssistantView.tsx');
  assert.ok(view.includes(
    "const heldNav=!todoArg&&batchAt?batchAt.filter((a:any)=>['navigate','open_modal','open_student','open_group','open_lesson','open_dictation_practice'].includes(a.type)):[];"),
    'held navigation recovered from the full batch behind the card');
  assert.ok(view.includes('if(heldNav.length&&labels.length===todo.length)await execute(heldNav);'),
    'held navigation runs after a fully successful confirm');
  assert.ok(view.includes('فتح الصفحة اللي كان متأجل ما اتنفذش عشان خطوة في الكارت فشلت'),
    'held navigation skipped honestly when a card step failed');
  console.log('ok held navigation executes after confirm');
}
{
  const view = read('../components/AiAssistantView.tsx');
  const merge = view.slice(view.indexOf("if(a.op==='merge_family')"), view.indexOf('// status/copy/whatsapp/open'));
  assert.ok(merge.includes(
    "const keep=tokens.get(student.id)||ids.map((id:string)=>tokens.get(id)).find(Boolean)||'';"),
    'keep token falls back to any sibling who has one');
  assert.ok(!merge.includes("tokens.get(ids[0])"),
    'ids[0]-only fallback gone');
  console.log('ok boody merge keep-token any-sibling fallback');
}

console.log('review23Round5BoodyStudentsPortal20261221: all passed');
