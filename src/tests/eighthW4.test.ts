/**
 * Eighth-review W4 (shared utils + lessons/Lernstudio) regression tests.
 * Run: tsx src/tests/eighthW4.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { pickNewerRestorePoint } from '../utils/restorePointUtils';
import { buildOfflineMapsUrl, resolveLessonCommunicationTargets } from '../utils/timelineCardUtils';
import { getFreePeriodsForDate } from '../utils/timeUtils';
import { transliterateArabicNameToEnglish } from '../utils/nameUtils';
import { normalizeClassCode } from '../utils/classNormalizer';
import { generateMonthlySchoolScheduleIcsEvents } from '../utils/schoolScheduleIcsUtils';
import { getSchoolSettings } from '../utils/schoolUtils';
import { getPhoneMatchKey } from '../utils/contactsStandardizer';
import { getStageSecretary } from '../utils/staffAttendanceUtils';
import { countStudentAttendanceForCertificate } from '../utils/certificateUtils';
import { findCancelledLessonForRecording, evaluateRecordingMatchAgainstLessons } from '../services/grainService';
import { findExistingLessonForStart } from '../components/StartLessonNowModal';
import { computeClassroomMaxScore, classroomPassed } from '../shared/components/LernstudioClassroomBoard';
import { detectCurrentScheduledGroup } from '../utils/groupScheduleUtils';
import { getAlternatingWeek } from '../utils/scheduleUtils';
import { isSoundMuted as mutedShared, setSoundMuted as setMutedShared } from '../shared/lernstudioAudioUtils';
import { isSoundMuted as mutedUtils } from '../utils/lernstudioAudioUtils';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
let passed = 0;
const ok = (cond: boolean, msg: string) => { assert.ok(cond, msg); passed++; };

// S8-74 newest restore point wins
{
  const oldP: any = { timestamp: '2026-12-01T10:00:00.000Z', students: [] };
  const newP: any = { timestamp: '2026-12-02T10:00:00.000Z', students: [] };
  assert.equal(pickNewerRestorePoint(oldP, newP), newP); passed++;
  assert.equal(pickNewerRestorePoint(newP, oldP), newP); passed++;
  assert.equal(pickNewerRestorePoint(newP, null), newP); passed++;
  assert.equal(pickNewerRestorePoint(null, oldP), oldP); passed++;
}

// S8-75 address beats coordinates; Cairo placeholder ignored
{
  const group: any = { name: 'G', address: 'Nasr City, Cairo', coordinates: { lat: 30.0444, lng: 31.2357 } };
  ok(buildOfflineMapsUrl({}, group).includes(encodeURIComponent('Nasr City, Cairo')), 'S8-75 address preferred');
  ok(!buildOfflineMapsUrl({}, { name: 'G', coordinates: { lat: 30.0444, lng: 31.2357 } } as any).includes('30.0444'), 'S8-75 placeholder coords ignored');
  ok(buildOfflineMapsUrl({}, { name: 'G', coordinates: { lat: 30.1, lng: 31.2 } } as any).includes('30.1,31.2'), 'S8-75 real coords still used');
  ok(!read('src/components/AddGroupModal.tsx').includes('30.0444'), 'S8-75 no hardcoded coords on create');
}

// S8-147 free periods clipped at work end
{
  const hours: any = {};
  for (let d = 0; d < 7; d++) hours[d] = { isOff: false, startTime: '09:00', endTime: '18:00' };
  const lessons: any[] = [
    { id: 'a', date: '2026-12-11', time: '10:00', durationMinutes: 60, status: 'scheduled' },
    { id: 'b', date: '2026-12-11', time: '20:00', durationMinutes: 60, status: 'scheduled' },
  ];
  const free = getFreePeriodsForDate('2026-12-11', lessons, [], hours);
  ok(free.length > 0 && free.every((f) => f.endMin <= 18 * 60), `S8-147 clipped: ${JSON.stringify(free)}`);
}

// S8-148 one mute state
{
  setMutedShared(true);
  ok(mutedUtils() === true && mutedShared() === true, 'S8-148 shared mute state');
  setMutedShared(false);
}

// S8-149 compound transliteration
{
  assert.equal(transliterateArabicNameToEnglish('عبد الرحمن محمد'), 'Abdelrahman Mohamed'); passed++;
  assert.equal(transliterateArabicNameToEnglish('عبد الله أحمد'), 'Abdallah Ahmed'); passed++;
}

// S8-150 class codes
{
  assert.equal(normalizeClassCode('KG1'), 'KG1A'); passed++;
  assert.equal(normalizeClassCode('KG2B'), 'KG2B'); passed++;
  assert.equal(normalizeClassCode('1st Secondary B'), '1'.replace('1', '10') + 'B'); passed++;
  assert.equal(normalizeClassCode('2nd Prep A'), '8A'); passed++;
  assert.equal(normalizeClassCode('10A'), '10A'); passed++;
}

// S8-151 monthly ICS custom sessions
{
  const base = getSchoolSettings(null) as any;
  const presence: any = {};
  for (let d = 0; d < 7; d++) presence[String(d)] = { active: true, arrivalTime: '07:30', departureTime: '14:30' };
  const settings = {
    ...base,
    presence,
    schedule: {},
    customTimedSessions: [
      { id: 'cs1', teacherId: 'hod', dayKey: '5', subjectName: 'Deutsch', className: '5C', startTime: '15:00', endTime: '16:00' },
    ],
  };
  const out = generateMonthlySchoolScheduleIcsEvents(settings, 2026, 11, {});
  // December 2026 Fridays: 4, 11, 18, 25
  assert.equal(out.events.length, 4, `S8-151 custom events: ${out.events.length}`); passed++;
  assert.equal(out.totalPeriodsCount, 4); passed++;
  ok(read('src/components/ExportMonthlyCalendarModal.tsx').includes('hodOwnCustomSessions(schoolSettings, profile)'), 'S8-151 modal gate counts own custom (pass3 learning #1)');
}

// S8-152 phone key keeps country code outside Egyptian format
{
  assert.notEqual(getPhoneMatchKey('+49 171 2345678'), getPhoneMatchKey('+20 171 2345678')); passed++;
  assert.equal(getPhoneMatchKey('01012345678'), getPhoneMatchKey('+20 101 234 5678')); passed++;
}

// S8-153 nobody scheduled this week -> no targets
{
  const date = '2026-12-11';
  const offWeek = getAlternatingWeek(date) === 'A' ? 'biweekly_b' : 'biweekly_a';
  const group: any = { id: 'g1', name: 'G1' };
  const students: any[] = [
    { id: 's1', name: 'A', groupId: 'g1', parentPhone: '01012345678', scheduleRecurrence: offWeek },
    { id: 's2', name: 'B', groupId: 'g1', parentPhone: '01012345679', scheduleRecurrence: offWeek },
  ];
  const res = resolveLessonCommunicationTargets({
    lesson: { groupId: 'g1', date } as any,
    groups: [group],
    students,
  });
  assert.equal(res.effectiveStudents.length, 0); passed++;
  ok(res.parentWhatsApp.canOpen === false, 'S8-153 no WhatsApp target in off week');
  const res2 = resolveLessonCommunicationTargets({
    lesson: { groupId: 'g1', date } as any,
    groups: [group],
    students: students.map((s) => ({ ...s, scheduleRecurrence: 'weekly' })),
  });
  assert.equal(res2.effectiveStudents.length, 2); passed++;
}

// S8-154 secretary: no match -> null
{
  const settings: any = {
    stageSecretaries: [{ id: 'sec1', stageManagerId: 'mgr-primary', phone: '0100' }],
    stageManagers: [{ id: 'mgr-primary', gradeBand: 'Primary 1-3' }],
  };
  assert.equal(getStageSecretary('Secondary', settings), null); passed++;
  assert.equal(getStageSecretary('Primary', settings)?.id, 'sec1'); passed++;
}

// S8-155 certificate attendance requires map membership + explicit present
{
  const lessons: any[] = [
    { id: 'l1', groupId: 'g1', studentId: 's1', status: 'completed', report: { attendanceStatus: 'present', studentAttendance: { s2: 'present' } } },
    { id: 'l2', groupId: 'g1', status: 'completed', report: { attendanceStatus: 'present', studentAttendance: { s1: 'present' } } },
    { id: 'l3', groupId: 'g1', status: 'completed', report: { studentAttendance: { s1: 'excused' } } },
  ];
  const counts = countStudentAttendanceForCertificate(lessons, 's1', 'g1', null, null);
  assert.deepEqual(counts, { presentCount: 1, lateCount: 0, absentCount: 0 }); passed++;
}

// S8-156/157 source pins
{
  const audio = read('src/shared/audioSpeechUtils.ts');
  ok(audio.includes('speechGeneration') && audio.includes('activeFallbackResolve'), 'S8-156 generation + settle');
  const dialog = read('src/shared/inAppDialog.ts');
  ok(dialog.includes('var(--primary-fg') && !dialog.includes('color:#ffffff'), 'S8-157 primary-fg text');
}

// S8-66 cancelled part 2 detected; S8-67 title time required
{
  const group: any = { id: 'g1', name: 'Klasse 4 Gruppe A', type: 'online' };
  const cancelled: any = {
    id: 'lc', groupId: 'g1', groupName: group.name, title: group.name,
    date: '2026-11-18', time: '17:30', durationMinutes: 60, type: 'online',
    status: 'cancelled', meetingLink: 'https://meet.google.com/abc-defg-hij',
  };
  const iso = (h: number, m: number) => new Date(2026, 10, 18, h, m).toISOString();
  const part2 = findCancelledLessonForRecording(
    { startDatetime: iso(18, 10), title: 'Wednesday - 17:30 - Klasse 4 Gruppe A', meetCode: 'abc-defg-hij' },
    [cancelled], [group], [], []
  );
  assert.equal(part2?.id, 'lc', 'S8-66 cancelled part2 (+40m) flagged'); passed++;

  const lesson: any = { ...cancelled, id: 'l9', time: '09:00', status: 'scheduled', meetingLink: undefined };
  const rec = (title: string): any => ({
    id: 'r1', title, startDatetime: iso(9, 5), durationSeconds: 2400,
    recordingUrl: 'https://grain.com/share/recording/r1', sourcePlatform: 'zoom',
  });
  const wrongSlot = evaluateRecordingMatchAgainstLessons(
    rec('Wednesday - 17:00 - Klasse 4 Gruppe A'), [lesson], [group], [], [], undefined, [], []
  );
  assert.equal(wrongSlot.candidates.length, 0, 'S8-67 wrong-slot title gives no candidate'); passed++;
  const rightSlot = evaluateRecordingMatchAgainstLessons(
    rec('Wednesday - 09:00 - Klasse 4 Gruppe A'), [lesson], [group], [], [], undefined, [], []
  );
  assert.equal(rightSlot.candidates.length, 1, 'S8-67 right-slot title matches'); passed++;
  assert.equal(rightSlot.candidates[0].matchTier, 'standardized_topic'); passed++;
}

// S8-68/69/71 source pins
{
  const lcm = read('src/components/LessonControlModal.tsx');
  ok(lcm.includes('initializedLessonId === selectedLesson.id'), 'S8-68 autosave guard');
  ok(lcm.includes('lastInitializedLessonIdRef.current === draftLessonId'), 'S8-68 draft-load guard');
  const alm = read('src/components/AddLessonModal.tsx');
  ok(alm.includes('getLessonsForDate') && alm.includes('lessonsOn(dateStr)'), 'S8-69 projected conflict check');
  const rem = read('src/hooks/useLessonReminders.ts');
  // Integrator: the 15-minute default now comes from a clamped
  // finite check (corrupt values cannot silence/fire-early reminders).
  ok(rem.includes('getLessonsForDate') && rem.includes('Math.min(720, Math.max(1, Math.round(rawMinutesBefore))) : 15') && rem.includes('l.deleted'), 'S8-71 projected + deleted + clamped 15 default');
}

// S8-70 start-now materializes projected slot near its time
{
  const slot: any = {
    id: 'l_auto_g1_2026-12-11_1700', groupId: 'g1', date: '2026-12-11', time: '17:00',
    durationMinutes: 60, status: 'scheduled', type: 'online',
  };
  const found = findExistingLessonForStart({
    lessonsForDate: [slot],
    candidate: { groupId: 'g1', date: '2026-12-11', time: '17:05', durationMinutes: 60 },
    students: [],
    isGroupTarget: true,
  });
  assert.equal(found?.id, slot.id); passed++;
  const far = findExistingLessonForStart({
    lessonsForDate: [slot],
    candidate: { groupId: 'g1', date: '2026-12-11', time: '10:00', durationMinutes: 60 },
    students: [],
    isGroupTarget: true,
  });
  assert.equal(far, undefined, 'S8-70 far extra lesson stays separate'); passed++;
}

// S8-135 classroom passed + cap
{
  ok(classroomPassed(6, 10) && !classroomPassed(5, 10) && !classroomPassed(0, 0), 'S8-135 60% gate');
  const tiles: any[] = [
    { points: 45, isPowerCard: false },
    { points: 45, isPowerCard: true, powerType: 'gift_25' },
    { points: 45, isPowerCard: true, powerType: 'double_score' },
  ];
  ok(computeClassroomMaxScore(tiles, 0) >= (45 + 25) * 2, 'S8-135 cap includes power cards');
  ok(computeClassroomMaxScore(tiles, 999) >= 999, 'S8-135 cap never below best score');
  ok(!read('src/shared/components/LernstudioClassroomBoard.tsx').includes('passed: true'), 'S8-135 no unconditional passed');
}

// S8-136 grammar score first-answer only (source pin: score inside firstAnswer)
{
  const teach = read('src/shared/components/LernstudioTeachPage.tsx');
  const idx = teach.indexOf('S8-136');
  ok(idx > 0 && teach.slice(idx, idx + 400).includes('decision.firstAnswer'), 'S8-136 firstAnswer gate');
}

// S8-137 current group: second slot, deleted, off-week
{
  const now = new Date(2026, 11, 11, 17, 5); // Friday 2026-12-11 17:05 local
  const group: any = {
    id: 'g1', name: 'G1', lessonDurationMinutes: 60,
    schedules: [{ day: 'Friday', time: '09:00' }, { day: 'Friday', time: '17:00' }],
    scheduleDays: ['Friday'], scheduleTime: '09:00',
  };
  assert.equal(detectCurrentScheduledGroup([group], now).group?.id, 'g1', 'S8-137 second slot'); passed++;
  assert.equal(detectCurrentScheduledGroup([{ ...group, deleted: true }], now).group, null); passed++;
  const offWeek = getAlternatingWeek(now) === 'A' ? 'biweekly_b' : 'biweekly_a';
  assert.equal(detectCurrentScheduledGroup([{ ...group, scheduleRecurrence: offWeek }], now).group, null); passed++;
}

console.log(`eighthW4: ${passed} assertions passed`);
