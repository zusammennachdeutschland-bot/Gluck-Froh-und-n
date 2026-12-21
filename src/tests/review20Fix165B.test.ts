import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// FIX165 team B — final teams 02/03 findings:
// 02-P2 session-confirmed sends ignore recipient/template scope
// 02-P3 legacy morning record loses coverage on new-format union
// 03-P2 re-archiving destroys restore batch
// 03-P2 profile group picker offers archived/deleted, partial-saves

if (typeof (globalThis as any).localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => { store[k] = v; },
    removeItem: (k: string) => { delete store[k]; },
  };
}

const {
  sessionConfirmedKey,
  isMorningCoverageComplete,
  recordMorningReminderSent,
  getMorningSentForDate,
  clearMorningSentForStudents,
  morningLessonKey,
} = await import('../utils/whatsappQueueUtils.js');

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
let n = 0;
const ok = (name: string) => { n++; console.log(`✓ ${name}`); };

// 02-P2: key is scoped by recipient AND template
{
  const base = sessionConfirmedKey('s1', 'l1', 'parent', 'egyptian');
  assert.notEqual(base, sessionConfirmedKey('s1', 'l1', 'student', 'egyptian'), 'recipient switch re-offers');
  assert.notEqual(base, sessionConfirmedKey('s1', 'l1', 'parent', 'standard'), 'template switch re-offers');
  assert.notEqual(base, sessionConfirmedKey('s1', 'l1', 'parent', 'reminder'));
  assert.notEqual(base, sessionConfirmedKey('s1', 'l2', 'parent', 'egyptian'));
  assert.equal(base, sessionConfirmedKey('s1', 'l1', 'parent', 'egyptian'));
  const modal = src('../components/WhatsAppDispatchQueueModal.tsx');
  assert.ok(modal.includes('sessionConfirmedKey(st.id, ls.id, scopeRecipient, scopeTemplate)'), 'check scoped');
  assert.ok(modal.includes('sessionConfirmedKey(studentId, lessonId, recipient, sentTemplate)'), 'confirm uses captured scope');
  assert.ok(modal.includes('sessionConfirmedKey(st.id, stLesson.id, recipientTarget, templateType)'), 'mark-all scoped');
  assert.ok(!modal.includes('sessionConfirmedLessonIdsRef.current.add(`${'), 'no unscoped add left');
  assert.ok(modal.includes("k.startsWith(prefix)"), 'reset clears all scope variants');
  ok('02-P2 session-confirmed scope');
}

// 02-P3: legacy sibling coverage survives a new-format union send
{
  const date = '2026-12-18';
  // Pre-update legacy record: siblings A+B, no lessonKeys.
  localStorage.setItem(`gluck_morning_date_${date}`, JSON.stringify({
    parent1: { time: '07:00', studentIds: ['A', 'B'], timestamp: 1 },
  }));
  assert.equal(isMorningCoverageComplete(getMorningSentForDate(date), [morningLessonKey('B', 'lb1')]), true, 'legacy covers B');
  // New-format send covering only A's new lesson unions into the record.
  recordMorningReminderSent('parent1', ['A'], date, '08:00', [morningLessonKey('A', 'la2')]);
  const rec = getMorningSentForDate(date)['parent1'];
  assert.deepEqual([...(rec.legacyStudentIds || [])].sort(), ['A', 'B'], 'legacy coverage preserved explicitly');
  assert.equal(isMorningCoverageComplete(getMorningSentForDate(date), [morningLessonKey('B', 'lb1')]), true, 'B still covered after union');
  assert.equal(isMorningCoverageComplete(getMorningSentForDate(date), [morningLessonKey('A', 'la2'), morningLessonKey('B', 'lb1')]), true);
  assert.equal(isMorningCoverageComplete(getMorningSentForDate(date), [morningLessonKey('C', 'lc1')]), false, 'unrelated student not covered');
  // A further new-format send keeps legacy coverage.
  recordMorningReminderSent('parent1', ['A'], date, '09:00', [morningLessonKey('A', 'la3')]);
  assert.equal(isMorningCoverageComplete(getMorningSentForDate(date), [morningLessonKey('B', 'lb1')]), true);
  // Reset clearing B removes B's legacy coverage but keeps A.
  clearMorningSentForStudents(['B'], date);
  assert.equal(isMorningCoverageComplete(getMorningSentForDate(date), [morningLessonKey('B', 'lb1')]), false, 'reset uncovers B');
  assert.equal(isMorningCoverageComplete(getMorningSentForDate(date), [morningLessonKey('A', 'la2')]), true, 'A kept');
  // Legacy-style send (no lessonKeys) into a new-format record also covers.
  recordMorningReminderSent('parent1', ['D'], date, '10:00');
  assert.equal(isMorningCoverageComplete(getMorningSentForDate(date), [morningLessonKey('D', 'ld1')]), true);
  ok('02-P3 legacy morning coverage union');
}

// 03-P2a: re-archive is a no-op (batch stamps preserved) + UI hides option
{
  const ctx = src('../context/AppContext.tsx');
  // Integrator: effective-archived isArchivedRecord (legacy flag too).
  assert.ok(ctx.includes("if (!targetGroup || targetGroup.deleted || isArchivedRecord(targetGroup)) return;"), 'archiveGroup guard');
  assert.ok(ctx.includes("if (!targetStudent || targetStudent.deleted || isArchivedRecord(targetStudent)) return;"), 'archiveStudent guard');
  assert.ok(ctx.includes("g.id === id && !g.deleted && !isArchivedRecord(g)"), 'inner group guard');
  assert.ok(ctx.includes("s.id === id && !s.deleted && !isArchivedRecord(s)"), 'inner student guard');
  const del = src('../components/DeleteConfirmModal.tsx');
  assert.ok(del.includes('alreadyArchived?: boolean') && del.includes('{!alreadyArchived && ('), 'archive option hidden when archived');
  for (const f of ['../components/StudentsView.tsx', '../components/GroupProfileModal.tsx', '../components/StudentProfileModal.tsx']) {
    assert.ok(src(f).includes('alreadyArchived='), `${f} passes alreadyArchived`);
  }
  ok('03-P2 re-archive no-op');
}

// 03-P2b: profile picker selectable-only + no-group + validate-before-write
{
  const profile = src('../components/StudentProfileModal.tsx');
  assert.ok(profile.includes('filterSelectableGroups(groups).map'), 'picker filters archived/deleted');
  assert.ok(!profile.includes('{groups.map(g => ('), 'no unfiltered picker');
  assert.ok(profile.includes('<option value="">'), 'explicit no-group option');
  assert.ok(profile.includes('disabled>') || profile.includes('disabled\n'), 'current archived group visible disabled');
  const validateAt = profile.indexOf('FIX165-B: validate the target group BEFORE any write');
  const saveAt = profile.indexOf('const saved = updateStudent(');
  assert.ok(validateAt > -1 && saveAt > validateAt, 'validation precedes updateStudent');
  assert.ok(profile.includes('groupChanged && !restoring ? {} : { groupId: editGroupId }'), 'restore writes groupId directly');
  assert.ok(profile.includes('if (groupChanged && !restoring && !moveStudent('), 'moveStudent only for active-student moves');
  ok('03-P2 profile group picker + atomic save');
}

console.log(`review20Fix165B: ${n} groups passed`);
