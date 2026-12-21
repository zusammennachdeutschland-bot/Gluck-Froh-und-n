import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isEffectivelyOnlineLesson } from '../utils/lessonUtils';
import {
  buildGroupReminderMessage,
  buildMorningReminderMessage,
  MorningReminderEntry
} from '../utils/whatsappQueueUtils';
import { Lesson, Student, TeacherProfile, Group } from '../types/index.js';

// N22 (third pass, MEDIUM): R1-7 residual — `isEffectivelyOnline` lives in
// one shared helper (lessonUtils.ts) and every surface gates Zoom UI on it,
// never on raw `lesson.type`. A lesson mistyped 'online' for an offline
// group is offline everywhere.
// N23 (third pass, MEDIUM): the dispatch-queue day projection is per-slot,
// not per-group — a second same-day slot still appears when only one slot
// has an explicit lesson. The queue's day builder lives inside the modal
// component, so N23 is pinned on the modal source (same style as the L11 /
// R1-9 source pins in whatsappQueue.test.ts).

const mockProfile = {
  name: 'Herr Abdul-rahman',
  phone: '01000000000',
  zoomLink: 'https://zoom.us/j/000000000'
} as unknown as TeacherProfile;

function runN22N23Tests() {
  console.log('=== N22/N23: shared isEffectivelyOnline + per-slot queue projection ===');

  // --- N22: the helper's truth table ---
  const onlineGroup = { id: 'g_on', name: 'Online Group', type: 'online' } as unknown as Group;
  const offlineGroup = { id: 'g_off', name: 'Offline Group', type: 'offline' } as unknown as Group;

  const onlineLesson = { id: 'l1', groupId: 'g_on', date: '2026-12-07', time: '17:00', type: 'online', status: 'scheduled' } as unknown as Lesson;
  const mistypedLesson = { ...onlineLesson, groupId: 'g_off' } as unknown as Lesson;
  const mistypedOneToOne = { ...mistypedLesson, studentId: 'st_1' } as unknown as Lesson;
  const offlineLesson = { ...onlineLesson, type: 'offline' } as unknown as Lesson;
  const typelessLesson = { ...onlineLesson, type: undefined } as unknown as Lesson;

  assert.equal(isEffectivelyOnlineLesson(onlineLesson, onlineGroup), true, 'online lesson + online group is online');
  assert.equal(isEffectivelyOnlineLesson(onlineLesson, undefined), true, 'online lesson with no group resolved is online');
  assert.equal(isEffectivelyOnlineLesson(mistypedLesson, offlineGroup), false, 'R1-7: online lesson mistyped for an offline group is offline');
  assert.equal(isEffectivelyOnlineLesson(mistypedOneToOne, offlineGroup), true, 'genuinely online 1:1 keeps online even for a student of an offline group');
  assert.equal(isEffectivelyOnlineLesson(offlineLesson, onlineGroup), false, 'offline lesson of an online group is offline');
  assert.equal(isEffectivelyOnlineLesson(typelessLesson, onlineGroup), false, 'typeless lesson is offline (the helper requires type online)');
  assert.equal(isEffectivelyOnlineLesson(null, onlineGroup), false, 'null lesson is offline');
  assert.equal(isEffectivelyOnlineLesson(undefined, onlineGroup), false, 'undefined lesson is offline');

  // --- N22: the message builders follow the helper ---
  const mkEntry = (lesson: Lesson, group: Group, meetingLink = ''): MorningReminderEntry => ({
    student: { id: 'st_1', name: 'تيم وائل', groupId: group.id, parentPhone: '01000000001' } as unknown as Student,
    lesson,
    group,
    meetingLink
  });

  // Mistyped lesson (online type, offline group), no link: no false
  // "link not available yet" line in either message shape.
  const mistypedEntries = [mkEntry(mistypedLesson, offlineGroup)];
  const mistypedGroupMsg = buildGroupReminderMessage(mistypedEntries, mockProfile, { language: 'ar' });
  assert.ok(!mistypedGroupMsg.includes('⚠️ لينك الحصة'), 'N22: mistyped group message must not warn about a missing Zoom link');
  assert.ok(!mistypedGroupMsg.includes('🔗 لينك الحصة'), 'N22: mistyped group message must not carry a link line');
  const mistypedMorningMsg = buildMorningReminderMessage(mistypedEntries, mockProfile, { language: 'ar' });
  assert.ok(!mistypedMorningMsg.includes('⚠️ لينك الحصة'), 'N22: mistyped morning message must not warn about a missing Zoom link');
  assert.ok(!mistypedMorningMsg.includes('🔗 لينك الحصة'), 'N22: mistyped morning message must not carry a link line');

  // Genuinely online lesson + online group, no link: the F-P2-1 warning stays.
  const onlineEntries = [mkEntry(onlineLesson, onlineGroup)];
  const onlineGroupMsg = buildGroupReminderMessage(onlineEntries, mockProfile, { language: 'ar' });
  assert.ok(onlineGroupMsg.includes('⚠️ لينك الحصة: غير متوفر بعد'), 'N22: genuinely online group without a link still warns (F-P2-1 unchanged)');
  const onlineMorningMsg = buildMorningReminderMessage(onlineEntries, mockProfile, { language: 'ar' });
  assert.ok(onlineMorningMsg.includes('⚠️ لينك الحصة: غير متوفر بعد'), 'N22: genuinely online morning message without a link still warns');

  // Genuinely online lesson + online group, with link: the link line stays.
  const linkedEntries = [mkEntry(onlineLesson, onlineGroup, 'https://us05web.zoom.us/j/111222333')];
  assert.ok(
    buildGroupReminderMessage(linkedEntries, mockProfile, { language: 'ar' }).includes('https://us05web.zoom.us/j/111222333'),
    'N22: genuinely online group message still carries the synced link'
  );

  // --- N23: the modal's day builder projects per slot, not per group ---
  const dqModalSrc = readFileSync(new URL('../components/WhatsAppDispatchQueueModal.tsx', import.meta.url), 'utf8');
  assert.ok(
    !dqModalSrc.includes('existingGroupIds.has(group.id)'),
    'N23: the group-level skip (existingGroupIds) must be gone from the day builder'
  );
  assert.ok(
    dqModalSrc.includes('occupiedSlotKeys'),
    'N23: the day builder must skip only slots that already have an explicit lesson (occupiedSlotKeys)'
  );
  const dayBuilderAt = dqModalSrc.indexOf('occupiedSlotKeys');
  assert.ok(dayBuilderAt >= 0, 'N23: occupiedSlotKeys exists in the modal');
  const dayBuilder = dqModalSrc.slice(dayBuilderAt, dayBuilderAt + 1200);
  // Pin updated: sessionTime is now derived via normalizeTime(rawTime)
  // (and stored times via normalizeTime(text26(l.time))) — same/stronger.
  assert.ok(
    dayBuilder.includes('normalizeTime(rawTime)') && dayBuilder.includes('normalizeTime(text26(l.time))'),
    'N23: the per-slot check must compare normalized times (12h/24h formats)'
  );

  console.log('ALL N22/N23 TESTS PASSED!');
}

try {
  runN22N23Tests();
} catch (err) {
  console.error('N22/N23 tests failed:', err);
  process.exit(1);
}
