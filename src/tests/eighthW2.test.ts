/**
 * Eighth-review W2 (components A) S8-9,10,76-89 — source-pin + one
 * functional check (move-to-no-group).
 * Run: ./node_modules/.bin/tsx src/tests/eighthW2.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMovedStudentRecord } from '../utils/paymentUtils';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
let n = 0;
const ok = (cond: unknown, msg: string) => { assert.ok(cond, msg); n++; };

// S8-78 functional: explicit move to no group clears groupId
{
  const student: any = { id: 's1', name: 'A', groupId: 'g1', grade: 'Grade 5', groupHistory: [], previousGroupIds: [] };
  const oldGroup: any = { id: 'g1', name: 'G1', grade: 'Grade 5' };
  const moved = buildMovedStudentRecord(student, oldGroup, undefined, '2026-12-10');
  ok(moved.groupId === '', '78 move to no group clears groupId');
  ok((moved.previousGroupIds || []).includes('g1'), '78 old group kept in history');
}

// S8-9 schedule import merges allowed fields only
{
  const s = read('src/components/SchoolScheduleView.tsx');
  const fn = s.slice(s.indexOf('const confirmImport'), s.indexOf('setImportText', s.indexOf('const confirmImport')));
  ok(fn.includes('...currentSettings'), '9 import merges over current settings');
  ok(fn.includes('presence: normalizedData.presence') && fn.includes('schedule: normalizedData.schedule'), '9 only schedule fields imported');
  ok(!fn.includes('schoolSettings: normalizedData'), '9 no wholesale replace');
}

// S8-10 persistHodData writes only edited fields
{
  const s = read('src/components/HodHubView.tsx');
  const fn = s.slice(s.indexOf('const persistHodData'), s.indexOf('};', s.indexOf('const persistHodData')));
  // Integrator: Team35 spreads the LATEST settings ref (falling back
  // to the render snapshot) so async handlers cannot revert newer data.
  ok(fn.includes('...(dashboardLatestRef.current?.schoolSettings || schoolSettings)') && fn.includes('...updates'), '10 edited fields over latest settings');
  ok(!/visitRecords,/.test(fn) && !/stageFollowUps,/.test(fn), '10 no stale local collections forced');
  ok(s.includes('hodActionPlans'), '76 HodHub reads hodActionPlans');
  // Pin updated: isActionPlanActive() filters ACTIVE/resolved/deleted variants — stronger.
  ok(s.includes('isActionPlanActive(p)'), '76 active-plan counter filters ACTIVE');
}

// S8-76 action plans single source + migration + mirror
{
  const s = read('src/components/ActionPlansView.tsx');
  ok(s.includes('setHodActionPlans(updated)'), '76 writes context source');
  ok(s.includes('schoolSettings.actionPlans'), '76 migrates/mirrors legacy schoolSettings plans');
  ok(s.includes('actionPlans: updated'), '76 mirrors to schoolSettings for stage readers');
}

// S8-77/80/82 group profile
{
  const s = read('src/components/GroupProfileModal.tsx');
  ok(s.includes('moveStudent(studentId, group.id)'), '77 add-existing via moveStudent');
  ok(s.includes("moveStudent(studentId, '')"), '77 remove via moveStudent no-group');
  ok(!s.includes('updateStudent(studentId, { groupId'), '77 no raw groupId write');
  // Pin updated: duplicate check via groupHasLiveStudentNamed over
  // selectGroupProfileMembers (live members only, primary + extra
  // group) — scoped to this group, stronger than a raw groupId trim.
  ok(s.includes('groupHasLiveStudentNamed(students, group.id, trimmedName)'), '80 duplicate scoped to group');
  ok(s.includes('selectGroupProfileMembers(students, groupId)') && s.includes('studentBelongsToGroup(s, groupId)'), '80 duplicate scope is live group members only');
  ok(s.includes('navigator.clipboard') && s.includes('الصقه في مجموعة واتساب'), '82 copy + paste toast for group link');
}

// S8-80 add student + student profile; S8-77/81 student profile
{
  // Integrator: shared findDuplicateNameInGroup helper (group-scoped).
  ok(read('src/components/AddStudentModal.tsx').includes('findDuplicateNameInGroup(students, name, groupId'), '80 add-student duplicate scoped');
  const s = read('src/components/StudentProfileModal.tsx');
  ok(s.includes('formSyncedStudentIdRef'), '81 form syncs on identity only');
  ok(s.includes('moveStudent(currentStudent.id, editGroupId'), '77 profile group change via moveStudent');
  // Integrator: shared helper, archived target scopes to ungrouped.
  ok(s.includes("findDuplicateNameInGroup(students, editName, editStatus === 'archived' ? ''"), '80 profile duplicate scoped to target');
}

// S8-78/79 students view
{
  const s = read('src/components/StudentsView.tsx');
  ok((s.match(/\{activeGroups\.map/g) || []).length >= 2, '78 move options active groups only');
  ok(s.includes("targetGroupIdForMove || ''") && s.includes("bulkMoveTargetGroupId || ''"), '78 explicit empty no-group');
  ok(!s.includes('|| null)'), '78 no null move target');
  ok(s.includes('handleRestoreStudent') && s.includes('archivedGroupId'), '79 student restore re-links');
  ok(s.includes('handleRestoreGroup') && s.includes('لم تُستعد'), '79 group restore + partial warning');
}

// S8-83 global search excludes deleted/archived
{
  const s = read('src/components/GlobalSearchModal.tsx');
  // Pin updated: isLiveActive/isDeleted/isArchived cover tombstone variants — stronger.
  ok(s.includes('isLiveActiveRecord(s)'), '83 students filtered');
  ok(s.includes('isLiveActiveRecord(g)'), '83 groups filtered');
  ok(s.includes('!isDeletedRecord(l) && !isArchivedRecord(l)') && s.includes('!isDeletedRecord(p) && !isArchivedRecord(p)'), '83 lessons/payments filtered');
}

// S8-84 contacts scan once + sequence guard
{
  const s = read('src/components/ContactsUnificationModal.tsx');
  ok(s.includes('scanSeqRef') && s.includes('hasScannedRef'), '84 sequence + first-scan guards');
  ok(!s.includes('}, [students]);'), '84 no rescan on students change');
}

// S8-85 phone sync atomic + username rejected
{
  const s = read('src/components/StudentPhoneSyncModal.tsx');
  ok(s.includes('isWhatsAppUsername(trimmed)'), '85 username rejected');
  ok(s.includes('clearedPhoneFields') && s.includes("studentUsername: ''"), '85 username cleared atomically');
  ok(!s.includes('studentPhone: rawInput'), '85 raw input never stored');
  ok(s.includes('studentPhone: formattedPhone'), '85 normalized phone stored');
}

// S8-86 random picker
{
  const s = read('src/components/RandomStudentPickerModal.tsx');
  // Pin updated: dedupeLive27/isLiveActiveRecord exclude deleted+archived, deduped — stronger.
  ok(s.includes('dedupeLive27(students)') && s.includes('!isLiveActiveRecord(r)'), '86 deleted excluded from counts/pool');
  ok(s.includes('includeCustomNames'), '86 manual names opt-in');
  ok(s.includes('spinTimeoutRef') && s.includes('cancelSpin'), '86 spin cancellable');
}

// S8-87 observation reset + completeness
{
  const s = read('src/components/ObservationFormModal.tsx');
  ok(s.includes('emptyForm()') && s.includes('setIsManualClass(false)'), '87 full reset on open');
  ok(s.includes('ratedCount < RATING_FIELDS.length'), '87 incomplete rating blocked');
}

// S8-88 bulk export
{
  const s = read('src/components/BulkObservationExportModal.tsx');
  ok(s.includes('setSelectedTeacherId(initialTeacherId'), '88 teacher re-synced on open');
  ok(s.includes('if (v.term !== selectedTerm) return false'), '88 strict term filter');
  ok(s.includes('res?.success && onMarkVisitsDownloaded'), '88 mark only on success');
  ok(!/shareObservationReportViaWhatsApp[\s\S]{0,200}onMarkVisitsDownloaded\(\[visit\.id\]/.test(s), '88 share does not mark');
}

// S8-89 complaints weekly stage scope + mark after print
{
  const s = read('src/components/ComplaintsSystemView.tsx');
  ok(s.includes('belongsToStage(c.gradeClass, targetManager)'), '89 stage-scoped complaints');
  ok(s.indexOf('generateStageManagerReportPrint({') < s.indexOf('weeklyReportSent: true'), '89 mark after generation');
  ok(!s.includes('matched.length > 0 ? matched : allVisits'), '89 no all-stage visit fallback');
}

console.log(`eighthW2: ${n} checks passed`);
