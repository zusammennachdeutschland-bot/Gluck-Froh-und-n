/**
 * Review23 ROUND2 — Boody + students/portal. NEW findings only,
 * cross-reviewing the round-1 fixes. Own file, NOT wired into
 * package.json (integrator wires it).
 * 1) Duplicate-card signature was type+ids only: delete_set A vs B,
 *    add_student X vs Y, add_todo a vs b all read as "same request"
 *    and the second was blocked behind the waiting card.
 * 2) Mixed safe+danger batch: pending holds only the danger subset,
 *    so repeating the request re-executed the safe parts; and any
 *    safe execution cleared a waiting danger card silently.
 * 3) nextWeekdayOffset: «الجاية» anywhere forced +7 — «الحصة الجاية
 *    يوم الجمعة» on Friday and «السبت الجاي ولا الجمعة؟» both
 *    pushed Friday a week out.
 * 4) Sibling merge: one sibling already on the kept token marked
 *    the merge "landed", so a third sibling whose merge failed got
 *    a snapshot stamped with a token that does not cover them.
 * 5) AddStudent draft: typing before the async draft load landed
 *    overwrote the stored draft with defaults for all other fields.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isSameBoodyRequest, nextWeekdayOffset } from '../utils/aiAssistant';

// 1) Full-action signature: different targets/text are NOT duplicates.
assert.equal(isSameBoodyRequest(
  [{ type: 'delete_set', setId: 'A', label: 'x' }],
  [{ type: 'delete_set', setId: 'B', label: 'y' }]), false, 'delete_set A != B');
assert.equal(isSameBoodyRequest(
  [{ type: 'add_student', name: 'X', groupId: 'g1' }],
  [{ type: 'add_student', name: 'Y', groupId: 'g1' }]), false, 'add_student X != Y');
assert.equal(isSameBoodyRequest(
  [{ type: 'add_todo', text: 'a' }], [{ type: 'add_todo', text: 'b' }]), false, 'add_todo a != b');
assert.equal(isSameBoodyRequest(
  [{ type: 'record_payment', paymentId: 'p1', amount: 100, method: 'cash' }],
  [{ type: 'record_payment', paymentId: 'p1', amount: 100, method: 'instapay' }]), false,
  'payment method differs');
assert.equal(isSameBoodyRequest(
  [{ type: 'app_command', op: 'bulk_delete_students', studentIds: ['s1'] }],
  [{ type: 'app_command', op: 'bulk_delete_students', studentIds: ['s2'] }]), false,
  'app_command args differ');
// Same action, rephrased label / key order: still a duplicate.
assert.equal(isSameBoodyRequest(
  [{ type: 'cancel_lesson', lessonId: 'l1', label: 'الغي حصة جودي' }],
  [{ label: 'إلغاء حصة', lessonId: 'l1', type: 'cancel_lesson' }]), true, 'label ignored');
assert.equal(isSameBoodyRequest(
  [{ type: 'add_todo', text: 'a' }, { type: 'delete_group', groupId: 'g1' }],
  [{ type: 'delete_group', groupId: 'g1' }, { type: 'add_todo', text: 'a' }]), true,
  'mixed batch matches its full original, any order');
console.log('ok duplicate signature is the whole action');

// 3) «الجاية» must modify the target weekday itself.
assert.equal(nextWeekdayOffset('الجمعة الجاية', 5, 5), 7, 'الجمعة الجاية on Friday = +7');
assert.equal(nextWeekdayOffset('يوم الجمعة اللي جاي', 5, 5), 7, 'اللي جاي after weekday = +7');
assert.equal(nextWeekdayOffset('الحصة الجاية يوم الجمعة', 5, 5), 0,
  'next LESSON on Friday, said Friday, is today');
assert.equal(nextWeekdayOffset('السبت الجاي ولا الجمعة؟', 5, 5), 0,
  'الجاي modifying Saturday does not move Friday');
assert.equal(nextWeekdayOffset('السبت الجاي', 6, 5), 1, 'tomorrow Saturday stays +1');
assert.equal(nextWeekdayOffset('الجمعة', 5, 5), 0, 'bare Friday = today');
console.log('ok weekday modifier attachment');

// 2/4/5) Source pins for the view/page/modal fixes.
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
{
  const view = read('../components/AiAssistantView.tsx');
  assert.ok(view.includes('pendingBatchRef'), 'full batch remembered behind the card');
  assert.ok(view.includes('isSameBoodyRequest(parsed.actions,pendingBatchRef.current||pending)'),
    'local repeat compares against the full batch');
  assert.ok(view.includes('isSameBoodyRequest(r.actions,pendingBatchRef.current||pending)'),
    'model repeat compares against the full batch');
  assert.ok(view.includes('if(!todoArg)setPendingBoth(null);'),
    'safe-subset execution never clears a waiting card');
  assert.ok(view.includes('اتشال وحل محله الكارت الجديد'),
    'replacing a waiting card is announced, never silent');
  console.log('ok mixed-batch duplicate + card survival');
}
{
  const mgmt = read('../pages/ParentPortalManagementPage.tsx');
  assert.ok(mgmt.includes('let familyMergeLanded = ids.every((id) => tokensById.get(id) === keepToken);'),
    'merge coverage only when every child is on the kept token or a merge lands now');
  console.log('ok sibling merge stamp coverage');
}
{
  const add = read('../components/AddStudentModal.tsx');
  assert.ok(add.includes('const [draftReady, setDraftReady] = useState(false);'),
    'draft-ready state present');
  assert.ok(add.includes('if (!draftLoadedRef.current) {'),
    'no draft write before the stored draft loads');
  assert.ok(add.includes('}, [draftReady, name,'),
    'save effect re-runs once the draft lands');
  console.log('ok add-student draft load race');
}

console.log('review23Round2BoodyStudentsPortal20261221: all passed');
