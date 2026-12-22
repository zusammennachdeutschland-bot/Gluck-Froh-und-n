import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateCertificateForm } from '../utils/certificateUtils';
import { resolveLectureParticipantNames } from '../services/grainSummaryComposer';
import { reconcileGroupWeeklySessions, reconcileOfflineGroupsWeeklySessions } from '../services/zoomSessionStandardizer';
import { mergeConcurrentEntityFields, mergeEntities } from '../services/sync/mergeEngine';
import { getMorningRemainingCount } from '../utils/whatsappQueueUtils';
import { sanitizeGrainGroupLearningRecord } from '../services/grainService';

/**
 * Review23 ROUND10 — legacy archived:true (status still 'active')
 * sweep across Grain/Zoom/certificates/dispatch/sync. Rounds 6-9
 * fixed students/portal/groups surfaces; these areas still derived
 * archived-ness from status alone, so a legacy-archived student or
 * group could receive certificates, dispatch/morning messages,
 * Grain auto-matches, Zoom meetings, and sync resurrection.
 */
async function main() {
  // 1) Certificate form: legacy flag is archived (editing existing ok).
  assert.equal(validateCertificateForm({
    language: 'de', student: { status: 'active', archived: true } as any,
    recipientName: 'Judy', issueDate: '2026-12-21', today: '2026-12-21',
  }), 'student_archived');
  assert.equal(validateCertificateForm({
    language: 'de', student: { status: 'active', archived: true } as any,
    recipientName: 'Judy', issueDate: '2026-12-21', today: '2026-12-21',
    isEditingExisting: true, originalStudentId: 's1', studentId: 's1',
  }), null);

  // 2) Grain composer participants exclude legacy-archived.
  assert.deepEqual(resolveLectureParticipantNames(
    { groupId: 'g1', studentName: '' } as any,
    [
      { id: 's1', name: 'Live', groupId: 'g1', status: 'active' },
      { id: 's2', name: 'Legacy', groupId: 'g1', status: 'active', archived: true },
    ] as any,
  ), ['Live']);

  // 3) Zoom standardizer: legacy-archived group sessions archive;
  // offline reconcile neither activates nor flags missing schedule.
  const group: any = {
    id: 'g1', name: 'G', type: 'online', status: 'active', archived: true,
    scheduleDays: ['Monday'], scheduleTime: '19:00',
  };
  const session: any = {
    id: 'sess1', groupId: 'g1', weekday: 1, startTime: '19:00',
    sessionMode: 'online', version: 1, updatedAt: 1,
  };
  const rec = reconcileGroupWeeklySessions({
    group, existingSessions: [session], timezone: 'Africa/Cairo', nowMs: 1000,
  } as any);
  assert.equal(rec.archivedSessions.length, 1, 'legacy-archived group sessions archived');
  assert.equal(rec.addedSessions.length, 0);
  const off = reconcileOfflineGroupsWeeklySessions({
    groups: [{ ...group, type: 'offline', scheduleDays: [], scheduleTime: '' }],
    existingSessions: [{ ...session, sessionMode: 'offline' }],
    timezone: 'Africa/Cairo', nowMs: 1000,
  } as any);
  assert.equal(off.offlineActiveSessions.length, 0);
  assert.equal(off.groupsMissingSchedule.length, 0);

  // 4) Morning/dispatch parent keys exclude legacy-archived (1:1+group).
  const legacyStudent: any = {
    id: 's9', name: 'Legacy', groupId: 'g1', status: 'active', archived: true,
    parentPhone: '01012345678', documents: [],
  };
  const lesson1: any = {
    id: 'l1', studentId: 's9', groupId: 'g1', date: '2026-12-21', time: '19:00',
    type: 'online', status: 'scheduled',
  };
  assert.equal(getMorningRemainingCount([lesson1], [legacyStudent], {}), 0, '1:1 legacy-archived not counted');
  assert.equal(getMorningRemainingCount([{ ...lesson1, studentId: undefined }], [legacyStudent], {}), 0,
    'group legacy-archived not counted');

  // 5) Sync merge: unstamped legacy archive stands either direction;
  // deliberate un-archive (newer status stamp, flag cleared) wins.
  const base: any = { id: 's1', name: 'Judy', status: 'active', updatedAt: 100 };
  const legacyArchived: any = { ...base, archived: true, updatedAt: 90 };
  const merged1 = mergeConcurrentEntityFields(legacyArchived, { ...base, name: 'Judy2' }, 'remote');
  assert.equal((merged1.merged as any).status, 'archived', 'local legacy archive not resurrected');
  assert.equal((merged1.merged as any).archived, true);
  const merged2 = mergeConcurrentEntityFields({ ...base, name: 'Judy2' }, legacyArchived, 'local');
  assert.equal((merged2.merged as any).status, 'archived', 'incoming legacy archive stands');
  assert.equal((merged2.merged as any).archived, true);
  // mergeEntities guard: local legacy-archived vs newer incoming active.
  const entities = mergeEntities(
    [{ ...legacyArchived, updatedAt: 100 }],
    [{ ...base, archived: false, updatedAt: 999999, name: 'Resurrected' }],
    'students' as any,
  ).merged as any[];
  assert.equal(entities[0].archived, true, 'mergeEntities keeps legacy archive');
  assert.notEqual(entities[0].name, 'Resurrected');

  // 5b) Grain learning: archived (either marker) group record is
  // obsolete even when caller passes a deleted-only group list.
  const learnRaw = { id: 'lr1', grainRecordingId: 'r1', lessonId: 'l1', groupId: 'g1' };
  assert.equal(sanitizeGrainGroupLearningRecord(learnRaw,
    [{ id: 'g1', status: 'active', archived: true }] as any)?.obsoleteGroup, true);
  assert.equal(sanitizeGrainGroupLearningRecord(learnRaw,
    [{ id: 'g1', status: 'archived' }] as any)?.obsoleteGroup, true);
  assert.notEqual(sanitizeGrainGroupLearningRecord(learnRaw,
    [{ id: 'g1', status: 'active' }] as any)?.obsoleteGroup, true);

  // 6) Source pins for component/service filters with no pure seam.
  // Stale-pin update (checkpoint fix): R32-R34 replaced the raw
  // status/archived!==true pairs with isLiveActiveRecord /
  // isGone32 / isCertificateRecordGone — same archived=does-not-
  // exist rule, stronger (variant flags/stamps/Arabic status,
  // deleted:'false' stays live). Pins now name the helpers.
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const pins: Array<[string, string[]]> = [
    ['../services/grainService.ts', [
      "isLiveActiveRecord(g) && g.id === groupId",
      "g.id === lesson.groupId && !isLiveActiveRecord(g)",
      "(!isLiveActiveRecord(g))",
    ]],
    ['../services/zoomService.ts', [
      "!params.includePausedOrArchived && !isLiveActiveRecord(g)",
      "isLiveActiveRecord(g) && normalizeModeToken(g.type) === 'online' && !isMeetGroup(g)",
    ]],
    // TEST-FIX2 stale pin: R36 replaced the raw pairs here with
    // isGoneEntityRow (archived flag/status variants + deleted
    // stamps; deleted:'false' stays live) — verified in lessonUtils.
    ['../services/aiMeetingExportService.ts', [
      "allGroups.filter((g) => g && !isGoneEntityRow(g))",
      "params.students.filter((s) => s && !isGoneEntityRow(s))",
      ".filter((s) => s && isGoneEntityRow(s))",
    ]],
    ['../components/ZoomIntegrationsManager.tsx', [
      "isLiveActiveRecord(g) && normalizeModeToken(g.type) === 'online'",
    ]],
    ['../components/GroupWeeklySessionsPanel.tsx', [
      "if (isGone32(group))",
    ]],
    // Integrator: normalized status token in dispatch modal.
    ['../components/WhatsAppDispatchQueueModal.tsx', [
      "if (known && !isDispatchQueueStudentLive(known)) return null;", // Round26
      "selectDispatchDayLessons(lessons || [], groups || [], effectiveDateStr)",
    ]],
    ['../components/certificates/BulkCertificateModal.tsx', [
      "if (isCertificateRecordGone(s)) return false;",
      "students.filter(s => !isCertificateRecordGone(s)",
    ]],
    ['../components/certificates/CertificateCenter.tsx', [
      "safeStudents.filter(s => !isCertificateRecordGone(s))",
      "if (isCertificateRecordGone(s)) return false;",
    ]],
    ['../components/certificates/CreateCertificateModal.tsx', [
      "students.filter(s => !isCertificateRecordGone(s))",
      "groups.filter(g => !isCertificateRecordGone(g))",
      "isCertificateRecordGone(selectedStudent)",
    ]],
    ['../components/certificates/AINameTransliterationModal.tsx', [
      "if (isCertificateRecordGone(s)) return false;",
    ]],
  ];
  for (const [path, needles] of pins) {
    const src = read(path);
    for (const needle of needles) {
      assert.ok(src.includes(needle), `${path} missing legacy-archived guard: ${needle}`);
    }
  }
  // No status-only archived filter remains in the swept files.
  const swept = [
    '../services/grainService.ts', '../services/grainSummaryComposer.ts',
    '../services/zoomService.ts', '../services/zoomSessionStandardizer.ts',
    '../services/aiMeetingExportService.ts',
    '../components/ZoomIntegrationsManager.tsx', '../components/GroupWeeklySessionsPanel.tsx',
    '../components/WhatsAppDispatchQueueModal.tsx', '../utils/whatsappQueueUtils.ts',
    '../components/certificates/AINameTransliterationModal.tsx',
    '../components/certificates/BulkCertificateModal.tsx',
    '../components/certificates/CertificateCenter.tsx',
    '../components/certificates/CreateCertificateModal.tsx',
    '../utils/certificateUtils.ts',
  ];
  for (const path of swept) {
    for (const line of read(path).split('\n')) {
      if (/status (===|!==) 'archived'/.test(line) && !line.includes('archived')) continue;
      if (/status (===|!==) 'archived'/.test(line)) {
        assert.ok(/archived (===|!==) true|!\(?\w*\.?archived|archived\?:/.test(line),
          `${path} status-only archived line: ${line.trim()}`);
      }
    }
  }
  console.log('review23 round10 grain/zoom/sync/ota/storage: ok');
}
main().catch((err) => { console.error(err); process.exit(1); });
