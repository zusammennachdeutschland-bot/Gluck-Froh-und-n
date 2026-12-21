/**
 * Review23 ROUND4 — Boody + students/portal. NEW findings only,
 * cross-reviewing the round-1/2/3 fixes. Own file, NOT wired into
 * package.json (integrator wires it).
 * 1) Publisher: an archived-sweep failure armed the 60s retry via
 *    earliestRetryAt but left retryAfter empty, so the end-of-pass
 *    "nothing left to retry" cleanup cleared the just-scheduled
 *    retry — the archived student's link stayed live until the next
 *    unrelated save/cancel.
 * 2) Boody create/regenerate portal link: a failed snapshot publish
 *    pushed "publish deferred" AND the caller still claimed "data
 *    published" in the same reply.
 * 3) Management sibling merge: keep token was ids[0] only — when
 *    just the first sibling's token create failed, the merge threw
 *    although the other siblings' tokens could carry it (Boody's
 *    merge already fell back; the page did not).
 * 4) AddStudent "clear everything": group/grade/rhythm from the
 *    draft (or a manual pick) and the stale form error survived
 *    the clear, so the fresh form targeted the cleared group.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

{
  const hook = read('../hooks/useParentPortalSnapshotPublisher.ts');
  assert.ok(
    hook.includes('if (!anyFailed && earliestRetryAt === 0 && retryAfterRef.current.size === 0) clearRetryTimer();'),
    'retry timer only cleared when nothing failed and no retry is armed');
  assert.ok(
    !hook.includes('if (retryAfterRef.current.size === 0) clearRetryTimer();'),
    'size-only retry cleanup gone');
  console.log('ok archived-sweep retry survives end-of-pass cleanup');
}

{
  const view = read('../components/AiAssistantView.tsx');
  assert.ok(view.includes('const published=await publish(token);'),
    'publish result captured');
  assert.ok(view.includes('رابط بوابة ${name} جاهز، بس نشر البيانات اتأجل'),
    'deferred publish reported without a published claim');
  assert.ok(
    !view.includes('notes.push(`رابط ${name} جاهز، بس نشر البيانات اتأجل وهيتعاد تلقائيًا`);}};'),
    'publish helper no longer pushes its own contradictory note');
  console.log('ok boody portal publish honesty');
}

{
  const mgmt = read('../pages/ParentPortalManagementPage.tsx');
  assert.ok(mgmt.includes('const keepOwnerId = ids.find((id) => tokensById.get(id));'),
    'kept token falls back to the first sibling who has one');
  assert.ok(mgmt.includes('if (ids[i] === keepOwnerId) continue;'),
    'merge loop skips the keep owner, not blindly ids[0]');
  assert.ok(mgmt.includes('familyMergeLanded || id === keepOwnerId ? keepToken : tokensById.get(id)'),
    'snapshot stamp follows the keep owner');
  assert.ok(!mgmt.includes('const keepToken = tokensById.get(ids[0]);'),
    'ids[0]-only keep token gone');
  console.log('ok management merge keep-token fallback');
}

{
  const add = read('../components/AddStudentModal.tsx');
  const clear = add.slice(add.indexOf('const handleClearForm'), add.indexOf('// Draft load/save coordination'));
  assert.ok(clear.includes("setGroupId(initialSelectableGroup?.id || '');"),
    'clear resets the group');
  assert.ok(clear.includes('setGrade(initialSelectableGroup?.grade || resolveDefaultGrade(groups, profile.defaultGrade));'),
    'clear resets the grade');
  assert.ok(clear.includes('setScheduleRecurrence('), 'clear resets the rhythm');
  assert.ok(clear.includes('setFormError(null);'), 'clear drops the stale error');
  console.log('ok add-student clear resets group/grade/rhythm/error');
}

console.log('review23Round4BoodyStudentsPortal20261221: all passed');
