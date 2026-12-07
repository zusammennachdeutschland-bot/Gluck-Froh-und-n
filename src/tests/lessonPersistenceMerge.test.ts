/**
 * M4 regression: cloud-sync lesson merge must not drop local-only data.
 * A newer incoming lesson that merely lacks a report / recording links /
 * student payments / grainMeta (because the other device never had them)
 * must not wipe the local copies — the old code returned `incoming`
 * wholesale in the non-both-completed newer-incoming case.
 */
import assert from 'node:assert/strict';
import { mergeLessonRecordMonotonically } from '../services/lessonPersistenceEngine';

function baseLesson(overrides: Record<string, any>): any {
  return {
    id: 'les_m4',
    groupId: 'g1',
    date: '2026-12-05',
    time: '21:00',
    status: 'scheduled',
    updatedAt: 1000,
    ...overrides
  };
}

async function runLessonPersistenceMergeTests() {
  console.log('--- Starting Lesson Persistence Merge (M4) Tests ---');

  // M4: newer incoming without report/links/payments preserves the local ones.
  const existing = baseLesson({
    status: 'completed',
    updatedAt: 5000,
    report: { teacherNotes: 'Local report', paymentStatus: 'paid' },
    recordingLink: 'https://grain.local/rec1',
    recordingLink2: 'https://grain.local/rec2',
    zoomMeetingLink: 'https://zoom.local/m1',
    paymentStatus: 'paid',
    amountPaid: 400,
    studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 400 } },
    grainMeta: { recordingId: 'gm1', recordingTitle: 'Grain 1', startTimestamp: '2026-12-05T19:00:00.000Z', durationMinutes: 40, recordingUrl: 'https://grain.local/rec1' }
  });
  // Newer (updatedAt 9000) but empty: the other device only touched the lesson.
  const incoming = baseLesson({ status: 'scheduled', updatedAt: 9000 });
  const merged = mergeLessonRecordMonotonically(existing, incoming, 'cloud_sync');
  assert.equal(merged.status, 'scheduled', 'M4: incoming status still wins');
  assert.equal(merged.report?.teacherNotes, 'Local report', 'M4: local report must survive a newer empty incoming');
  assert.equal(merged.recordingLink, 'https://grain.local/rec1', 'M4: local Grain link must survive');
  assert.equal(merged.recordingLink2, 'https://grain.local/rec2', 'M4: local Grain link 2 must survive');
  assert.equal(merged.zoomMeetingLink, 'https://zoom.local/m1', 'M4: local Zoom link must survive');
  assert.equal(merged.paymentStatus, 'paid', 'M4: locally recorded payment must stay paid');
  assert.equal(merged.amountPaid, 400, 'M4: locally recorded amountPaid must survive');
  assert.equal(merged.studentPayments?.s1?.paymentStatus, 'paid', 'M4: paid student stays paid');
  assert.equal(merged.grainMeta?.recordingId, 'gm1', 'M4: local grainMeta must survive');
  console.log('[PASS] M4: newer incoming without local-only data preserves report, links, payments and grainMeta');

  // M4: when the incoming record HAS its own data, its data wins.
  const incomingFull = baseLesson({
    status: 'scheduled',
    updatedAt: 9000,
    report: { teacherNotes: 'Remote report', paymentStatus: 'pending' },
    recordingLink: 'https://grain.remote/rec9',
    grainMeta: { recordingId: 'gm9', recordingTitle: 'Grain 9', startTimestamp: '2026-12-05T19:00:00.000Z', durationMinutes: 40, recordingUrl: 'https://grain.remote/rec9' }
  });
  const mergedFull = mergeLessonRecordMonotonically(existing, incomingFull, 'cloud_sync');
  assert.equal(mergedFull.report?.teacherNotes, 'Remote report', 'M4: incoming report wins when present');
  assert.equal(mergedFull.recordingLink, 'https://grain.remote/rec9', 'M4: incoming Grain link wins when present');
  assert.equal(mergedFull.grainMeta?.recordingId, 'gm9', 'M4: incoming grainMeta wins when present');
  assert.equal(mergedFull.paymentStatus, 'paid', 'M4: paid stays paid even when incoming has a report');
  console.log('[PASS] M4: incoming data wins when present; paid state stays sticky');

  // M4: amountDue is never carried from local (never invent/carry prices).
  const existingDue = baseLesson({ status: 'completed', updatedAt: 5000, amountDue: 1600 });
  const incomingNoDue = baseLesson({ status: 'scheduled', updatedAt: 9000 });
  const mergedDue = mergeLessonRecordMonotonically(existingDue, incomingNoDue, 'cloud_sync');
  assert.equal(mergedDue.amountDue, undefined, 'M4: amountDue must come from incoming only, never carried from local');
  console.log('[PASS] M4: amountDue is never carried from the local record');

  // M4: both-completed still goes through pickAuthoritativeLesson.
  const existingDone = baseLesson({ status: 'completed', updatedAt: 5000, report: { teacherNotes: 'Local done' } });
  const incomingDone = baseLesson({ status: 'completed', updatedAt: 9000, report: { teacherNotes: 'Remote done' } });
  const mergedDone = mergeLessonRecordMonotonically(existingDone, incomingDone, 'cloud_sync');
  assert.equal(mergedDone.report?.teacherNotes, 'Remote done', 'M4: both-completed keeps the authoritative (newer) survivor');
  console.log('[PASS] M4: both-completed still uses pickAuthoritativeLesson');

  // react_sync branch untouched: a stale render never reverts a newer stored lesson.
  const storedNewer = baseLesson({ status: 'completed', updatedAt: 9000, report: { teacherNotes: 'Stored' } });
  const staleRender = baseLesson({ status: 'scheduled', updatedAt: 5000 });
  const mergedReact = mergeLessonRecordMonotonically(storedNewer, staleRender, 'react_sync');
  assert.equal(mergedReact.status, 'completed', 'react_sync: stale render must not revert a newer stored lesson');
  console.log('[PASS] M4: react_sync branch unchanged');

  console.log('--- ALL LESSON PERSISTENCE MERGE (M4) TESTS PASSED ---');
}

runLessonPersistenceMergeTests().catch((err) => {
  console.error('Lesson Persistence Merge (M4) Test Failed:', err);
  process.exit(1);
});
