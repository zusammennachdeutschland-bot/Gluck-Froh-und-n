import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  isPlausiblePhoneNumber,
  buildStandardizedContactProposal,
  buildStudentContactProposal,
} from '../utils/contactsStandardizer';
import {
  parseAiImportText,
  normalizeGrade,
  matchImportGroupsToExisting,
} from '../utils/aiImportParser';
import { detectMeetingLinkPlatform, getGroupMeetingLink } from '../utils/groupPlatformUtils';
import { contactsSyncService } from '../services/contactsSyncService';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
let n = 0;
const ok = (name: string) => { n++; console.log(`✓ ${name}`); };

const S = (id: string, name: string, extra: any = {}) =>
  ({ id, name, grade: 'Grade 5', status: 'active', ...extra });

// --- Phones are never invented -------------------------------------------
{
  assert.equal(isPlausiblePhoneNumber('01012345678'), true);
  assert.equal(isPlausiblePhoneNumber('+201012345678'), true);
  assert.equal(isPlausiblePhoneNumber('00201012345678'), true);
  assert.equal(isPlausiblePhoneNumber('+4915123456789'), true, 'explicit international');
  assert.equal(isPlausiblePhoneNumber('123'), false, 'short garbage');
  assert.equal(isPlausiblePhoneNumber('01312345678'), false, 'invalid Egyptian prefix');
  assert.equal(isPlausiblePhoneNumber('9876543210'), false, 'bare digits, no country code assumed');
  assert.equal(isPlausiblePhoneNumber('01001234567a'), false, 'stray letter');
  assert.equal(isPlausiblePhoneNumber('@parent_user'), false, 'username is not a phone');
  assert.equal(isPlausiblePhoneNumber('+20212345678'), false, 'Egyptian landline is not a mobile');
  ok('isPlausiblePhoneNumber');
}

// --- Contact proposal ambiguity ------------------------------------------
{
  const judy1 = S('1', 'جودي محمد', { certificateName: 'Judy' });
  const judy2 = S('2', 'جودي حسام', { certificateName: 'Judy' });
  const amb = buildStandardizedContactProposal([judy1, judy2] as any, '01012345678');
  assert.equal(amb.hasAmbiguity, true, 'two distinct Judys on one phone = ambiguous');

  const dup = buildStandardizedContactProposal([judy1, judy1] as any, '01012345678');
  assert.equal(dup.isSiblingConsolidation, false, 'same student twice is not siblings');
  assert.equal(dup.hasAmbiguity, false);

  const noGrade = buildStandardizedContactProposal([S('3', 'عمر', { certificateName: 'Omar', grade: '' })] as any, '01012345678');
  assert.equal(noGrade.hasAmbiguity, true, 'missing grade flagged');

  const stu = buildStudentContactProposal(S('4', 'عمر', { certificateName: 'Omar', grade: '' }) as any);
  assert.equal(stu.standardizedName, 'Omar', 'no dangling Klasse suffix');
  ok('contact proposal ambiguity/dedupe');
}

// --- Meeting link platform by host ---------------------------------------
{
  assert.equal(detectMeetingLinkPlatform('https://zoom.us/j/123'), 'zoom');
  assert.equal(detectMeetingLinkPlatform('https://us02web.zoom.us/j/123'), 'zoom');
  assert.equal(detectMeetingLinkPlatform('https://meet.google.com/abc-defg-hij'), 'meet');
  assert.equal(detectMeetingLinkPlatform('https://evil.com/zoom.us/j/123'), null, 'substring spoof');
  assert.equal(detectMeetingLinkPlatform('https://evil.com/meet.google.com/x'), null, 'substring spoof');
  assert.equal(
    getGroupMeetingLink({ onlinePlatform: 'zoom', zoomLink: '', meetLink: 'https://meet.google.com/abc' } as any),
    '',
    'zoom group never falls back to stale Meet link'
  );
  ok('meeting link host detection');
}

// --- Import parser ---------------------------------------------------------
const block = (students: string, extra = '') => `[GROUP]
name=Grade 5 Group
grade=Grade 5
type=online
lesson_price=100
payment_type=every_4_lessons
payment_amount=400
whatsapp_link=https://chat.whatsapp.com/AbCdEfGh12345678
${extra}
[SCHEDULE]
Sunday|17:00
[STUDENTS]
${students}`;

{
  assert.equal(normalizeGrade('الصف الثاني الثانوي'), 'Grade 11');
  assert.equal(normalizeGrade('الثالث الإعدادي'), 'Grade 9');
  assert.equal(normalizeGrade('الأول الثانوي'), 'Grade 10');
  assert.equal(normalizeGrade('Grade 5'), 'Grade 5');
  ok('stage-qualified Arabic grades');

  const badPhone = parseAiImportText(block('عمر|Omar|123|'));
  assert.equal(badPhone.isValid, false, 'garbage parent phone rejected');
  assert.ok(badPhone.errors.some(e => e.includes('غير صالح')));

  const letterPhone = parseAiImportText(block('عمر|Omar|01001234567a|'));
  assert.equal(letterPhone.isValid, false, 'phone with stray letter is not a username');

  // Two distinct Judys, same name, different identity: allowed + warned.
  const twoJudys = parseAiImportText(block(
    'جودي|Judy Mohamed|01012345678|\nجودي|Judy Hossam|01112345678|'
  ));
  assert.equal(twoJudys.isValid, true, 'distinct Judys in one group import');
  assert.equal(twoJudys.totalStudentsCount, 2);
  assert.ok(twoJudys.warnings.some(w => w.includes('مختلفين')));

  const trueDup = parseAiImportText(block(
    'جودي|Judy Mohamed|01012345678|\nجودي|Judy Mohamed|01012345678|'
  ));
  assert.equal(trueDup.isValid, false, 'same name + same identity is a duplicate');

  const dupDay = parseAiImportText(block('عمر|Omar|01012345678|').replace(
    'Sunday|17:00', 'Sunday|17:00\nSunday|19:00'));
  assert.equal(dupDay.isValid, false, 'duplicate schedule day rejected');

  const badWa = parseAiImportText(block('عمر|Omar|01012345678|\nعلي|Ali|01112345678|')
    .replace('https://chat.whatsapp.com/AbCdEfGh12345678', 'https://example.com/group'));
  assert.equal(badWa.isValid, false, 'non-invite WhatsApp link rejected');

  const monthly = parseAiImportText(`[GROUP]
name=Monthly Group
grade=Grade 5
type=online
lesson_price=100
payment_type=monthly
[SCHEDULE]
Sunday|17:00
[STUDENTS]
عمر|Omar|01012345678|`);
  assert.equal(monthly.isValid, false, 'monthly price never invented as lesson x8');

  const badTime = parseAiImportText(block('عمر|Omar|01012345678|').replace('Sunday|17:00', 'Sunday|19:00 PM'));
  assert.equal(badTime.isValid, false, '19:00 PM is a contradiction');
  ok('import parser validation');
}

// --- Ambiguous existing-group match ---------------------------------------
{
  const parsed = parseAiImportText(block('عمر|Omar|01012345678|')).groups;
  const one = matchImportGroupsToExisting(parsed, [{ id: 'g1', name: 'Grade 5 Group' }]);
  assert.equal(one[0].existingGroupId, 'g1');
  const two = matchImportGroupsToExisting(parsed, [
    { id: 'g1', name: 'Grade 5 Group' },
    { id: 'g2', name: 'grade 5 group' },
  ]);
  assert.equal(two[0].existingGroupId, null, 'two same-named live groups: never guess');
  const archivedOnly = matchImportGroupsToExisting(parsed, [
    { id: 'g1', name: 'Grade 5 Group', status: 'archived' },
  ]);
  assert.equal(archivedOnly[0].existingGroupId, null, 'archived group never matched');
  ok('import group matching');
}

// --- Contacts service guards ----------------------------------------------
{
  const run = async () => {
    const bad = await contactsSyncService.createContact({ displayName: 'X', phoneNumber: '123' });
    assert.equal(bad.success, false, 'no contact for garbage phone');
    const blank = await contactsSyncService.createContact({ displayName: '  ', phoneNumber: '01012345678' });
    assert.equal(blank.success, false, 'no contact for blank name');
    const batch = await contactsSyncService.batchCreateContacts([
      { displayName: 'X', phoneNumber: '@username' },
    ]);
    assert.equal(batch.failedCount, 1, 'batch rejects username as phone');
    const exec = await contactsSyncService.executeUpdates([{
      id: 'c1', currentName: 'Old', proposedName: '  ', phone: '01012345678',
      normalizedPhone: '', isGoogleAccount: false, isReadOnly: false,
      status: 'NEEDS_UPDATE', statusLabelAr: '', statusLabelDe: '',
      statusDescriptionAr: '', students: [], selectedForUpdate: true,
    } as any]);
    assert.equal(exec.updatedCount, 0, 'empty proposed name never renames');
    assert.equal(exec.failedCount, 1);
  };
  await run();
  ok('contacts service guards');
}

// --- Source pins for component wiring --------------------------------------
{
  const profile = src('../components/StudentProfileModal.tsx');
  // Integrator: effective-archived (wasArchived, incl. legacy
  // archived:true) replaced the status-only check.
  assert.ok(profile.includes("wasArchived && editStatus === 'archived'"),
    'archived re-save does not re-send status (group-restore batch preserved)');
  // Stale pin updated: profile lessons come from
  // selectStudentProfileLessons — isGone26 (deleted AND archived
  // variants) plus normalized cancelled — same exclusion, stronger.
  assert.ok(profile.includes('if (!l || isGone26(l) || normTok26(l.status) === \'cancelled\') return false;'),
    'deleted lessons excluded from profile');
  const groupProfile = src('../components/GroupProfileModal.tsx');
  assert.ok(groupProfile.includes('refuseArchivedGroup'), 'archived group enrolment/edit refused');
  assert.ok(groupProfile.includes('hasManualGender ? newStudentGender'), 'manual gender wins');
  const aiImport = src('../components/AiImportModal.tsx');
  assert.ok(aiImport.includes('confirmingRef'), 'double-confirm import guard');
  assert.ok(!aiImport.includes('monthlyPackagePrice = pricePerSession * 4'), 'per-lesson price not x4');
  const cascade = src('../components/CascadeDeleteGroupModal.tsx');
  assert.ok(cascade.includes("useEffect(() => { setConfirmText('')"), 'cascade confirm resets per group');
  const studentsView = src('../components/StudentsView.tsx');
  assert.ok(studentsView.includes('restoredCount'), 'restore toast counts actual restores');
  const addGroup = src('../components/AddGroupModal.tsx');
  assert.ok(!addGroup.includes('findDuplicateStudentByName'), 'no global name block for new group');
  ok('component wiring pins');
}

// --- CrossB neighbours -----------------------------------------------------
{
  // Absolute grade already in the text must not get the stage base added.
  assert.equal(normalizeGrade('الصف 11 الثانوي'), 'Grade 11');
  assert.equal(normalizeGrade('الثاني عشر الثانوي'), 'Grade 12');
  assert.equal(normalizeGrade('الصف 9 الإعدادي'), 'Grade 9');
  assert.equal(normalizeGrade('الثاني الثانوي'), 'Grade 11', 'stage-relative still works');
  assert.equal(normalizeGrade('السادس الثانوي'), null, 'contradictory stage ordinal rejected');

  // Bare hosts carry no invite/meeting code.
  const bareWa = parseAiImportText(block('عمر|Omar|01012345678|\nعلي|Ali|01112345678|')
    .replace('https://chat.whatsapp.com/AbCdEfGh12345678', 'https://chat.whatsapp.com/'));
  assert.equal(bareWa.isValid, false, 'bare WhatsApp host is not an invite');
  const zoomRoot = parseAiImportText(block('عمر|Omar|01012345678|', 'zoom_link=https://zoom.us/\n'));
  assert.equal(zoomRoot.isValid, false, 'bare Zoom host is not a meeting link');

  // No grade = no dangling "- Klasse" in the parent proposal either.
  const noGrade = buildStandardizedContactProposal([S('9', 'عمر', { certificateName: 'Omar', grade: '' })] as any, '01012345678');
  assert.equal(noGrade.standardizedName, "Omar's Mom");

  // Hooks order: confirmingRef must precede the isOpen early return.
  const aiImport = src('../components/AiImportModal.tsx');
  assert.ok(aiImport.indexOf('const confirmingRef = useRef') < aiImport.indexOf('if (!isOpen) return null'),
    'CrossB: AiImportModal hook above early return');
  const groupForm = src('../components/GroupForm.tsx');
  assert.ok(groupForm.includes('Number(pricePerSession) < 0'), 'CrossB: stale negative per-session price blocked');
  assert.ok(groupForm.includes('storedZoomLink') && groupForm.includes('presentPlatforms'),
    'CrossB: swapped/same-platform meeting links stored correctly');
  const studentProfile = src('../components/StudentProfileModal.tsx');
  // Stale pins updated: ids are trimmed (trimId26) in
  // selectStudentProfileLessons / selectGroupProfileLessons, so a
  // padded classmate studentId cannot slip through — stronger.
  assert.ok(studentProfile.includes('(!trimId26(l.studentId) || trimId26(l.studentId) === trimId26(student?.id))'),
    'CrossB: classmate private lesson not in student profile');
  const groupProfile = src('../components/GroupProfileModal.tsx');
  assert.ok(groupProfile.includes('trimId26(l.groupId) === trimId26(groupId)')
    && groupProfile.includes('&& !trimId26(l.studentId)'),
    'CrossB: private recordings not shared as group recordings');
  ok('CrossB neighbours');
}

console.log(`\nreview21Students: ${n} groups passed`);
