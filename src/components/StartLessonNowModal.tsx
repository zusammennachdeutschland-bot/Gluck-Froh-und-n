import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Group, Student, LessonType, AttendanceStatus, HomeworkStatus, PaymentStatus } from '../types';
import { getDayNumber, getGroupScheduleSlots } from '../utils/scheduleUtils';
import { formatLocalDate, normalizeDateToISO, parseHumanNumber } from '../utils/timeUtils';
import { isDeletedRecord, isLiveActiveRecord } from '../utils/studentGroupGuards';
import { areDuplicateLessons, getGroupCycleInfo, filterSelectableGroups, normalizeTime } from '../utils/lessonUtils';
import { getStudentCyclePricing } from '../utils/paymentUtils';
import { 
  X, Play, Users, User, Clock, Calendar as CalendarIcon, Video, MapPin, 
  CheckCircle2, Sparkles, BookOpen, Award, FileText, Zap, ChevronRight, ArrowLeft
} from 'lucide-react';
import { resolveActiveMeetingLinkForLesson } from '../services/zoomSessionStandardizer';
import { getLessonsForDate } from '../utils/dailyLessonUtils';
import { Lesson } from '../types';

interface StartLessonNowModalProps {
  onClose: () => void;
}

// Review23 round27: variant stored tokens/flags must read as
// canonical here too — archived-variant students were selectable,
// deleted:'false' vanished, variant absent was paid offline, a
// variant completed lesson was reopened, boolean money was due.
const TOK35: Record<string, string> = { 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', canceled: 'cancelled' };
const normTok27 = (v: unknown): string => { const t = typeof v === 'string' ? v.trim().toLowerCase() : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
const idKey27 = (v: unknown): string => typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
const money27 = (v: unknown): number => {
  const n = parseHumanNumber(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const dedupeLive27 = <T extends { id?: unknown }>(rows: T[] | null | undefined): T[] => {
  const seen = new Set<string>();
  return (rows || []).filter((r) => {
    if (!r || !isLiveActiveRecord(r)) return false;
    const key = idKey27(r.id);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** Live selectable students: archived/deleted do not exist,
 *  deleted:'false' is live, duplicate sync rows count once. */
export function selectStartLessonStudents(students: Student[] | null | undefined): Student[] {
  return dedupeLive27(students);
}

/** Recorded amount due for the started lesson. Group target reads
 *  package then per-session; 1:1 reads per-session then package.
 *  Boolean/missing money is 0 — never an invented price. */
export function startLessonAmountDue(
  group: Pick<Group, 'monthlyPackagePrice' | 'pricePerSession'> | null | undefined,
  isStudentTarget: boolean
): number {
  if (!group) return 0;
  const pkg = money27((group as any).monthlyPackagePrice);
  const per = money27((group as any).pricePerSession);
  return isStudentTarget ? (per || pkg) : (pkg || per);
}

/** Offline instant-pay fee for one present student, from recorded
 *  pricing only. A boolean sessionCount/money invents nothing. */
export function resolveStartLessonInstantFee(
  pricing: { cycleLength?: unknown; pricePerSession?: unknown; amountDue?: unknown } | null | undefined,
  group: Pick<Group, 'sessionCount'> | null | undefined,
  fallbackAmountDue: unknown
): number {
  if (!pricing) return money27(fallbackAmountDue);
  const cycleRaw = parseHumanNumber(pricing.cycleLength);
  const cycleLength = Number.isFinite(cycleRaw) && cycleRaw >= 1 ? Math.floor(cycleRaw) : 1;
  const per = money27(pricing.pricePerSession);
  if (cycleLength <= 1) return per;
  const due = money27(pricing.amountDue);
  if (due > 0) return due;
  const countRaw = parseHumanNumber((group as any)?.sessionCount);
  const count = Number.isFinite(countRaw) && countRaw >= 1 ? Math.floor(countRaw) : cycleLength;
  return per * count;
}

/**
 * X-P2-24: which students get the direct-recording attendance control.
 * Groups show their members; an individual ("student" target) shows the
 * one selected student — previously `groupStudents` was empty for a
 * student target, so the attendance section never rendered and an
 * individual lesson was always recorded "present".
 */
export function getDirectRecordingAttendanceStudents(
  targetType: 'group' | 'student',
  groupStudents: Student[],
  selectedStudent: Student | undefined
): Student[] {
  if (targetType === 'student') return dedupeLive27(selectedStudent ? [selectedStudent] : []);
  return dedupeLive27(groupStudents);
}

/**
 * R1-7 (2026-12-06): the lesson type follows the target — a group's own
 * type (offline groups start offline lessons), a 1-on-1 student's group
 * type, 'online' when no target is known. The modal used to hardcode
 * 'online' until the teacher tapped a group, so the pre-selected first
 * group (if offline) silently created an ONLINE lesson — and
 * LessonControl then asked for a Zoom link to link it to Grain.
 */
/**
 * Review18 #12: the attendance actually saved for a directly recorded
 * lesson. The UI shows every listed student as present until tapped,
 * but the map only gained entries when the teacher re-tapped the
 * pre-selected group — recording a completed lesson for that group
 * saved an EMPTY attendance map and (offline) no paid entries, so the
 * lesson read unpaid. Unmarked listed students are present, exactly
 * as shown; explicit marks win; stale ids not in the list are dropped.
 */
export function resolveEffectiveStudentAttendance(
  attendanceStudents: Array<{ id: string }>,
  marked: Record<string, AttendanceStatus>
): Record<string, AttendanceStatus> {
  const effective: Record<string, AttendanceStatus> = {};
  const markedByKey = new Map<string, unknown>();
  for (const [k, v] of Object.entries(marked || {})) markedByKey.set(idKey27(k), v);
  for (const st of attendanceStudents || []) {
    const key = idKey27(st?.id);
    if (!key || key in effective) continue;
    const tok = normTok27(markedByKey.get(key));
    effective[key] = tok === 'absent' || tok === 'late' ? tok : 'present';
  }
  return effective;
}

export function resolveStartLessonTypeForTarget(args: {
  group?: Pick<Group, 'type'> | null;
  studentGroup?: Pick<Group, 'type'> | null;
  fallback?: LessonType;
}): LessonType {
  for (const raw of [args.group?.type, args.studentGroup?.type, args.fallback]) {
    const tok = normTok27(raw);
    if (tok === 'offline' || tok === 'online') return tok;
  }
  return 'online';
}

/**
 * S8-70: the lesson "start now" should open — a stored duplicate, or
 * today's projected weekly slot for the group when starting near it
 * (within one lesson length of its start). The old stored-only search
 * with a "now" start time never matched the projected slot (and
 * areDuplicateLessons' same-group overlap exemption hid stored ones a
 * few minutes off), so a second lesson was created beside the slot.
 * A far-off extra lesson the same day still creates its own row.
 */
export function findExistingLessonForStart(args: {
  lessonsForDate: Lesson[];
  candidate: { groupId?: string; studentId?: string; studentName?: string; title?: string; date: string; time: string; durationMinutes?: number };
  students: Student[];
  isGroupTarget: boolean;
}): Lesson | undefined {
  const { lessonsForDate, candidate, students, isGroupTarget } = args;
  // Review21: a COMPLETED lesson at the exact slot is history, not
  // the lesson to start — returning it flipped it back to
  // in_progress (start_live) or overwrote its report
  // (record_completed). An extra lesson at that time is a new row.
  const candidateDate = normalizeDateToISO(candidate.date) || candidate.date;
  const live = (lessonsForDate || []).filter(
    // CROSS A: a report-completed lesson still carrying status
    // 'scheduled' is history too — reopening it overwrites the report.
    (l) => l && !isDeletedRecord(l) && normTok27(l.status) !== 'cancelled' && normTok27(l.status) !== 'completed'
      && normTok27(l.report?.attendanceStatus) !== 'completed'
      && (normalizeDateToISO(l.date) || l.date) === candidateDate
  );
  const duplicate = live.find((l) => areDuplicateLessons(l, candidate, students));
  if (duplicate) return duplicate;
  if (!isGroupTarget || !candidate.groupId) return undefined;
  const toMins = (t?: string) => {
    // Review21: "5:00 PM" must read 17:00, not 05:00 (duplicate slot).
    const [h, m] = normalizeTime(t).split(':').map(Number);
    // CROSS A: an invalid stored time must not read as ~midnight and
    // get picked as the nearest slot.
    return Number.isInteger(h) && Number.isInteger(m) && h >= 0 && h < 24 && m >= 0 && m < 60
      ? h * 60 + m : -1;
  };
  const candMins = toMins(candidate.time);
  if (candMins < 0) return undefined;
  const slot = live
    .filter(
      (l) =>
        idKey27(l.groupId) === idKey27(candidate.groupId) && toMins(l.time) >= 0 &&
        (normTok27(l.status) === 'scheduled' || normTok27(l.status) === 'in_progress')
    )
    .sort((a, b) => Math.abs(toMins(a.time) - candMins) - Math.abs(toMins(b.time) - candMins))[0];
  if (!slot) return undefined;
  const dur27 = (v: unknown) => {
    const d = parseHumanNumber(v);
    return Number.isFinite(d) && d > 0 ? d : 60;
  };
  const window = Math.max(dur27(candidate.durationMinutes), dur27(slot.durationMinutes));
  return Math.abs(toMins(slot.time) - candMins) <= window ? slot : undefined;
}

/**
 * Review21: day filter reads the canonical standing slots
 * (schedules > scheduleDays), not scheduleDays alone — a group
 * defined only via `schedules` never matched "today".
 */
export function matchGroupDayForStart(
  group: Pick<Group, 'schedules' | 'scheduleDays' | 'scheduleDayTimes' | 'scheduleTime'>,
  dayFilter: string,
  todayDayNum: number
): boolean {
  if (!dayFilter || dayFilter === 'all') return true;
  const targetDayNum = dayFilter === 'today' ? todayDayNum : getDayNumber(dayFilter);
  if (targetDayNum === -1) return true;
  const slots = getGroupScheduleSlots(group as Group);
  if (slots.length > 0) return slots.some((slot) => getDayNumber(slot.day) === targetDayNum);
  if (group.scheduleDayTimes) {
    return Object.keys(group.scheduleDayTimes).some((d) => getDayNumber(d) === targetDayNum);
  }
  return false;
}

export const StartLessonNowModal: React.FC<StartLessonNowModalProps> = ({ onClose }) => {
  const { groups, students, profile, lessons, getFullLessonsSnapshot, groupWeeklySessions, addLesson, updateLesson, openLessonControl, saveLessonReport, startActiveLessonTimer, triggerToast, t, language, _t } = useApp();

  const now = new Date();
  const todayStr = formatLocalDate(now);
  const currentTimeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  // Review18 #14: archived AND soft-deleted groups/students are never selectable.
  const activeGroups = filterSelectableGroups(groups);
  const activeStudents = selectStartLessonStudents(students);

  const [selectedGroupId, setSelectedGroupId] = useState<string>(activeGroups[0]?.id || '');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(''); // For 1-on-1 individual
  const [targetType, setTargetType] = useState<'group' | 'student'>('group');
  const [selectedDayFilter, setSelectedDayFilter] = useState<string>('all');

  const GERMAN_WEEKDAYS = [
    { short: 'Mo', full: 'Montag', dayNum: 1 },
    { short: 'Di', full: 'Dienstag', dayNum: 2 },
    { short: 'Mi', full: 'Mittwoch', dayNum: 3 },
    { short: 'Do', full: 'Donnerstag', dayNum: 4 },
    { short: 'Fr', full: 'Freitag', dayNum: 5 },
    { short: 'Sa', full: 'Samstag', dayNum: 6 },
    { short: 'So', full: 'Sonntag', dayNum: 0 },
  ];

  const matchGroupDay = (group: Group, dayFilter: string): boolean =>
    matchGroupDayForStart(group, dayFilter, new Date().getDay());

  const filteredGroups = activeGroups.filter(g => matchGroupDay(g, selectedDayFilter));

  const [lessonDate, setLessonDate] = useState<string>(todayStr);
  const [startTime, setStartTime] = useState<string>(currentTimeStr);
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  // R1-7: the type starts from the pre-selected first group, not a hardcoded
  // 'online' — an offline first group starts an offline lesson.
  const [lessonType, setLessonType] = useState<LessonType>(
    resolveStartLessonTypeForTarget({ group: activeGroups[0] })
  );

  // Mode: Start Live Stopwatch vs Record Completed Lesson directly
  const [mode, setMode] = useState<'start_live' | 'record_completed'>('start_live');

  // Completion Form State (if recording directly)
  // X-P1-1: direct-recording defaults are 100% on every item, and the
  // homework is vocab memorization / exercise solving — never invented
  // partial grades. There are no score inputs in this modal, so these
  // defaults are saved verbatim.
  // Review18 #12: seed the map for the pre-selected first group so the
  // shown "all present" is what gets saved even without re-tapping it.
  const [studentAttendance, setStudentAttendance] = useState<Record<string, AttendanceStatus>>(() =>
    resolveEffectiveStudentAttendance(
      activeStudents.filter(s => idKey27(s.groupId) === idKey27(activeGroups[0]?.id)),
      {}
    )
  );
  const [homeworkStatus, setHomeworkStatus] = useState<HomeworkStatus>('assigned');
  const [homeworkTitle, setHomeworkTitle] = useState('Wortschatz lernen & Übungen lösen');
  const [homeworkDescription, setHomeworkDescription] = useState('Neue Wörter lernen und Übungen lösen');
  const [quizScore, setQuizScore] = useState<number>(100);
  const [examScore, setExamScore] = useState<number>(100);
  const [teacherNotes, setTeacherNotes] = useState('Spontane Lektion erfolgreich gestartet und durchgeführt.');

  const selectedGroup = activeGroups.find(g => idKey27(g.id) === idKey27(selectedGroupId));
  const selectedStudent = activeStudents.find(s => idKey27(s.id) === idKey27(selectedStudentId));

  const groupStudents = selectedGroupId 
    ? activeStudents.filter(s => idKey27(s.groupId) === idKey27(selectedGroupId))
    : [];

  // X-P2-24: the attendance control also covers an individual student
  // target — groupStudents is empty for a "student" target, so without
  // this the section never rendered for 1-on-1 lessons.
  const attendanceStudents = getDirectRecordingAttendanceStudents(targetType, groupStudents, selectedStudent);

  // Initialize attendance map when group changes
  const handleSelectGroup = (groupId: string) => {
    setSelectedGroupId(groupId);
    setSelectedStudentId('');
    const groupSts = activeStudents.filter(s => idKey27(s.groupId) === idKey27(groupId));
    const initialAtt: Record<string, AttendanceStatus> = {};
    groupSts.forEach(s => {
      initialAtt[s.id] = 'present';
    });
    setStudentAttendance(initialAtt);

    const targetG = activeGroups.find(g => idKey27(g.id) === idKey27(groupId));
    if (targetG) {
      setLessonType(resolveStartLessonTypeForTarget({ group: targetG }));
    }
  };

  const handleSelectStudent = (studentId: string) => {
    setSelectedStudentId(studentId);
    setSelectedGroupId('');
    const st = activeStudents.find(s => idKey27(s.id) === idKey27(studentId));
    if (st) {
      setStudentAttendance({ [st.id]: 'present' });
      // R1-7: a 1-on-1 inherits its student's group type, like a group
      // selection does — picking a student of an offline group must not
      // leave an 'online' lesson behind.
      const studentGroup = st.groupId ? activeGroups.find(g => idKey27(g.id) === idKey27(st.groupId)) : undefined;
      setLessonType(resolveStartLessonTypeForTarget({ studentGroup }));
    }
  };

  const handleStartLesson = (e: React.FormEvent) => {
    e.preventDefault();

    let targetTitle = '';
    let targetGroupId = '';
    let targetGroupName = '';
    let targetStudentId = '';
    let targetStudentName = '';
    let amountDue = 0;
    let grade = selectedGroup?.grade || selectedStudent?.grade || 'Grade 10';

    if (targetType === 'group') {
      if (!selectedGroup) return;
      targetTitle = selectedGroup.name;
      targetGroupId = selectedGroup.id;
      targetGroupName = selectedGroup.name;
      amountDue = startLessonAmountDue(selectedGroup, false);
    } else {
      if (!selectedStudent) return;
      targetTitle = `Einzelunterricht - ${selectedStudent.name}`;
      targetStudentId = selectedStudent.id;
      targetStudentName = selectedStudent.name;
      targetGroupId = selectedStudent.groupId;
      const grp = activeGroups.find(g => idKey27(g.id) === idKey27(selectedStudent.groupId));
      targetGroupName = grp?.name || 'Einzelunterricht';
      amountDue = startLessonAmountDue(grp, true);
    }

    // 1. Check if a lesson already exists on this date & time for the same group/student
    const candidateProbe = {
      id: 'candidate_check',
      groupId: targetGroupId,
      studentId: targetStudentId || undefined,
      studentName: targetStudentName || undefined,
      title: targetTitle,
      date: lessonDate,
      time: startTime,
      durationMinutes: Number(durationMinutes)
    };

    const existingLesson = findExistingLessonForStart({
      lessonsForDate: getLessonsForDate(lessonDate, getFullLessonsSnapshot(), groups, groupWeeklySessions, {
        defaultZoomLink: profile.defaultZoomLink,
        // CROSS165-X1: a phantom lesson is not a startable duplicate.
        students,
      }),
      candidate: candidateProbe,
      students,
      isGroupTarget: targetType === 'group',
    });

    // Review18 #12: save what the UI shows — unmarked listed students
    // are present (pre-selected group never re-tapped included).
    const effectiveStudentAttendance = resolveEffectiveStudentAttendance(
      attendanceStudents,
      studentAttendance
    );

    // P1-5: an offline lesson is paid by rule (cash collected on the spot).
    // The instant save must carry paid studentPayments entries — without
    // them Finance and the portal read the lesson as pending while this
    // modal shows it paid. Absent students are never defaulted to paid.
    // The per-student fee follows the same pricing as the report modal
    // (getStudentCyclePricing): per-lesson fee for per-lesson groups,
    // cycle amount otherwise.
    const instantStudentPayments = (() => {
      if (lessonType !== 'offline') return undefined;
      const entries: Record<string, { status: PaymentStatus; amount: number }> = {};
      for (const [stId, att] of Object.entries(effectiveStudentAttendance)) {
        if (att === 'absent') continue;
        const st = activeStudents.find((s) => idKey27(s.id) === idKey27(stId));
        const grp = selectedGroup || activeGroups.find((g) => idKey27(g.id) === idKey27(st?.groupId));
        const pricing = st ? getStudentCyclePricing(st, grp) : null;
        const fee = resolveStartLessonInstantFee(pricing, grp, amountDue);
        // Round27: no recorded price = no paid entry (missing money
        // is 0, never paid); the lesson stays pending for pricing.
        if (fee > 0) entries[stId] = { status: 'paid', amount: fee };
      }
      return Object.keys(entries).length > 0 ? entries : undefined;
    })();
    const instantPaidCount = instantStudentPayments ? Object.keys(instantStudentPayments).length : 0;
    const instantTotalCount = Object.keys(effectiveStudentAttendance).length;
    const instantPaymentStatus: PaymentStatus =
      instantPaidCount === 0 ? 'pending' : (instantPaidCount >= instantTotalCount ? 'paid' : 'partial');
    const instantAmountPaid = instantStudentPayments
      ? Object.values(instantStudentPayments).reduce((sum, e) => sum + (e.amount || 0), 0)
      : 0;

    // X-P1-1: the saved top-level attendance must follow the per-student
    // map — a group where everyone is marked absent must not be saved
    // as 'present'. An empty map means nobody was marked (the UI shows
    // that as present), so it stays 'present'.
    const recordedAttendance: AttendanceStatus =
      Object.keys(effectiveStudentAttendance).length > 0 &&
      Object.values(effectiveStudentAttendance).every((att) => att === 'absent')
        ? 'absent'
        : 'present';

    if (existingLesson) {
      if (mode === 'start_live') {
        /* confetti removed */
        updateLesson(existingLesson.id, { status: 'in_progress' }, existingLesson);
        // G8: a second live timer is refused while another lesson's timer
        // runs — the lesson still opens (in_progress, 0:00 timer) but the
        // teacher must be told why its timer did not start.
        if (!startActiveLessonTimer(existingLesson)) {
          triggerToast(_t('في حصة تانية شغالة دلوقتي — مؤقتها لسه شغال. خلّصها أو وقّفها الأول وبعدين ابدأ دي.', 'Another lesson timer is still running — finish or pause it first, then start this one.', 'Ein anderer Lektionstimer läuft noch — bitte zuerst beenden oder pausieren.'));
        }
        openLessonControl(existingLesson);
        onClose();
        return;
      } else {
        // Save report to the existing lesson instead of creating duplicate
        saveLessonReport(existingLesson.id, {
          attendanceStatus: recordedAttendance,
          studentAttendance: effectiveStudentAttendance,
          homeworkStatus,
          homeworkTitle,
          homeworkDescription,
          quizScore,
          examScore,
          // R1-11 (2026-12-06): no participation input exists in this modal —
          // a fabricated 100/100 must never be saved. Omitted = no score.
          paymentStatus: instantPaymentStatus,
          amountPaid: instantAmountPaid,
          studentPayments: instantStudentPayments,
          teacherNotes,
          savedAt: new Date().toISOString()
        }, undefined, undefined, existingLesson);
        updateLesson(existingLesson.id, { status: 'completed' }, existingLesson);
        /* confetti removed */
        onClose();
        return;
      }
    }

    // 2. No duplicate exists, create new Lesson object in context with a collision-proof ID
    const randomSuffix = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).substring(2, 8);
    const newLessonId = `l_spont_${Date.now()}_${randomSuffix}`;
    const selectedGroupCycle = selectedGroup ? getGroupCycleInfo(selectedGroup, getFullLessonsSnapshot(), language) : null;

    const newLessonData = {
      id: newLessonId,
      groupId: targetGroupId,
      groupName: targetGroupName,
      studentId: targetStudentId || undefined,
      studentName: targetStudentName || undefined,
      title: targetTitle,
      date: lessonDate,
      time: startTime,
      durationMinutes: Number(durationMinutes),
      type: lessonType,
      grade,
      sessionNumber: selectedGroupCycle ? selectedGroupCycle.currentSessionNumber : 1,
      totalSessionsInPackage: selectedGroupCycle ? selectedGroupCycle.sessionCount : (selectedGroup?.sessionCount || 4),
      status: (mode === 'start_live' ? 'in_progress' : 'completed') as any,
      paymentStatus: 'unpaid' as PaymentStatus,
      amountDue,
      amountPaid: 0,
      meetingLink: lessonType === 'online'
        ? resolveActiveMeetingLinkForLesson({
            group: selectedGroup,
            lesson: { groupId: targetGroupId, date: lessonDate, time: startTime },
            groupWeeklySessions,
            defaultZoomLink: profile.defaultZoomLink
          })
        : undefined,
      locationAddress: lessonType === 'offline' ? (selectedGroup?.address || '') : undefined
    };

    // Add directly using custom context dispatch via addLesson logic or custom trigger
    const addedLessons = addLesson(newLessonData, 1);
    const addedLesson = addedLessons[0] || newLessonData;

    if (mode === 'start_live') {
      // Launch live timer & control modal immediately
      /* confetti removed */
      // G8: see the existing-lesson branch above — a refused second timer
      // still opens the lesson, with a toast explaining the timer stayed off.
      if (!startActiveLessonTimer(addedLesson)) {
        triggerToast(_t('في حصة تانية شغالة دلوقتي — مؤقتها لسه شغال. خلّصها أو وقّفها الأول وبعدين ابدأ دي.', 'Another lesson timer is still running — finish or pause it first, then start this one.', 'Ein anderer Lektionstimer läuft noch — bitte zuerst beenden oder pausieren.'));
      }
      openLessonControl(addedLesson);
      onClose();
    } else {
      // Save completed report immediately
      // P2 (fifth-pass 2026-12-07): pass the just-created lesson as the
      // 5th `lessonSnapshot` argument. addLesson persists through the
      // queued updateFullLessonsStorage, so in this same tick the lesson
      // is not yet in fullLessonsRef/lessons state and saveLessonReport
      // would resolve no target and silently drop the whole report. Every
      // other create-then-save call site passes the snapshot
      // (LessonControlModal, TodaysProgressTimeline,
      // teacherCommandExecutors); this was the only one that omitted it.
      saveLessonReport(addedLesson.id, {
        attendanceStatus: recordedAttendance,
        studentAttendance: effectiveStudentAttendance,
        homeworkStatus,
        homeworkTitle,
        homeworkDescription,
        quizScore,
        examScore,
        // R1-11 (2026-12-06): no participation input exists in this modal —
        // a fabricated 100/100 must never be saved. Omitted = no score.
        paymentStatus: instantPaymentStatus,
        amountPaid: instantAmountPaid,
        studentPayments: instantStudentPayments,
        teacherNotes,
        savedAt: new Date().toISOString()
      }, undefined, undefined, addedLesson);

      /* confetti removed */
      onClose();
    }
  };

  return (
    <div 
      onClick={onClose} 
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center pt-[max(24px,env(safe-area-inset-top,24px))] overflow-y-auto p-0 sm:p-4 pb-0"
    >
      <div role="dialog" aria-modal="true" aria-label={t('sofort_title')} 
        onClick={(e) => e.stopPropagation()} 
        className="bg-surface border border-surface-border rounded-t-[28px] sm:rounded-2xl pb-safe-bottom sm:pb-0 mb-0 max-h-[calc(100dvh-max(24px,env(safe-area-inset-top,24px)))] overflow-y-auto overscroll-contain w-full max-w-xl shadow-2xl overflow-x-hidden animate-scale-up space-y-0"
      >
        <div data-sheet-handle className="w-10 h-1 bg-surface-border rounded-full mx-auto mt-2.5 mb-1 sm:hidden shrink-0" />
        
        {/* Header */}
        <div className="bg-surface border-b border-surface-border px-4 py-3 sm:px-5 sm:py-3.5 flex items-center justify-between text-text-main shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-primary-soft text-primary rounded-xl border border-primary-border/60 flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4" />
            </div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-text-main">{t('sofort_title')}</h2>
              <span className="text-[11px] font-semibold text-primary">
                · {t('sofort_badge')}
              </span>
            </div>
          </div>

          <button aria-label={_t('إغلاق', 'Close', 'Schließen')}
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-hover rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleStartLesson} className="p-4 sm:p-5 space-y-3.5 sm:space-y-4 max-h-[78vh] overflow-y-auto">
          {/* Target Selector: Group vs Student */}
          <div className="grid grid-cols-2 gap-1 bg-surface-hover p-1 rounded-xl border border-surface-border text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setTargetType('group');
                if (filteredGroups[0]) handleSelectGroup(filteredGroups[0].id);
                else if (activeGroups[0]) handleSelectGroup(activeGroups[0].id);
              }}
              className={`min-h-[44px] py-1.5 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer border ${
                targetType === 'group' 
                  ? 'bg-surface border-surface-border text-primary shadow-2xs' 
                  : 'border-transparent text-text-muted hover:text-text-main hover:bg-surface/50'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>{t('students_group')} ({activeGroups.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTargetType('student');
                if (activeStudents[0]) handleSelectStudent(activeStudents[0].id);
              }}
              className={`min-h-[44px] py-1.5 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer border ${
                targetType === 'student' 
                  ? 'bg-surface border-surface-border text-primary shadow-2xs' 
                  : 'border-transparent text-text-muted hover:text-text-main hover:bg-surface/50'
              }`}
            >
              <User className="w-4 h-4" />
              <span>{t('students_individual')} ({activeStudents.length})</span>
            </button>
          </div>

          {/* List of Groups / Students */}
          {targetType === 'group' ? (
            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <label className="text-xs font-bold text-text-main">
                  {_t('اختر المجموعة:', 'Select Group:', 'Gruppe auswählen:')}
                </label>
                <span className="text-[11px] text-primary font-bold tabular-nums">
                  {filteredGroups.length} {_t(`من ${activeGroups.length} مجموعة`, `of ${activeGroups.length} groups`, `von ${activeGroups.length} Gruppen`)}
                </span>
              </div>

              {/* DAILY FILTER FOR GROUPS IN MODAL */}
              <div className="flex items-center gap-1 bg-surface-hover p-1 rounded-xl border border-surface-border overflow-x-auto no-scrollbar text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setSelectedDayFilter('all')}
                  className={`min-h-[44px] px-2.5 py-1 rounded-lg text-[11px] transition-all cursor-pointer shrink-0 border ${
                    selectedDayFilter === 'all'
                      ? 'bg-surface border-surface-border text-primary shadow-2xs'
                      : 'border-transparent text-text-muted hover:text-text-main hover:bg-surface/50'
                  }`}
                >
                  {_t('كل الأيام', 'All Days', 'Alle Tage')}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDayFilter('today')}
                  className={`min-h-[44px] px-2.5 py-1 rounded-lg text-[11px] transition-all cursor-pointer shrink-0 flex items-center gap-1 border ${
                    selectedDayFilter === 'today'
                      ? 'bg-surface border-surface-border text-primary shadow-2xs'
                      : 'border-transparent text-primary/90 hover:bg-surface/50'
                  }`}
                >
                  <span>{_t('اليوم', 'Today', 'Heute')}</span>
                  <span className="text-[10px] font-mono opacity-80">({GERMAN_WEEKDAYS.find(w => w.dayNum === new Date().getDay())?.short})</span>
                </button>
                {GERMAN_WEEKDAYS.map(w => (
                  <button
                    key={w.short}
                    type="button"
                    onClick={() => setSelectedDayFilter(w.short)}
                    className={`min-h-[44px] px-2.5 py-1 rounded-lg text-[11px] transition-all cursor-pointer shrink-0 border ${
                      selectedDayFilter === w.short || selectedDayFilter === w.full
                        ? 'bg-surface border-surface-border text-primary shadow-2xs'
                        : 'border-transparent text-text-muted hover:text-text-main hover:bg-surface/50'
                    }`}
                  >
                    {w.short}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                {filteredGroups.length === 0 ? (
                  <div className="col-span-2 p-4 text-center text-xs text-text-muted bg-surface-hover/50 rounded-xl border border-surface-border">
                    {_t('لا توجد مجموعات لهذا اليوم المحدد.', 'No groups found for the selected day.', 'Keine Gruppen für den ausgewählten Tag gefunden.')}
                  </div>
                ) : (
                  filteredGroups.map((g) => {
                    const isSelected = selectedGroupId === g.id;
                    const groupStsCount = activeStudents.filter(s => idKey27(s.groupId) === idKey27(g.id)).length;
                    const cycleInfo = getGroupCycleInfo(g, getFullLessonsSnapshot(), language);

                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => handleSelectGroup(g.id)}
                        className={`p-3 rounded-xl border text-start transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          isSelected 
                            ? 'bg-primary-soft border-primary-border shadow-2xs' 
                            : 'bg-surface-hover/60 border-surface-border hover:border-primary/40'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <span className="text-xs font-bold text-text-main block truncate">
                            {g.name}
                          </span>
                          <span className="text-[11px] text-text-muted font-medium block mt-0.5 truncate">
                            {g.grade} · {groupStsCount} {language === 'ar' ? 'طلاب' : language === 'de' ? 'Schüler' : 'Students'}
                            {!cycleInfo.isPerLesson ? ` · ${cycleInfo.label}` : ` · ${_t('محاسبة بالحصة', 'Per Session', 'Pro Sitzung')}`}
                          </span>
                        </div>

                        {isSelected && (
                          <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-text-main">
                Wählen Sie den Schüler für Einzelunterricht:
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                {activeStudents.map((s) => {
                  const isSelected = selectedStudentId === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectStudent(s.id)}
                      className={`p-3 rounded-xl border text-start transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        isSelected 
                          ? 'bg-primary-soft border-primary-border shadow-2xs' 
                          : 'bg-surface-hover/60 border-surface-border hover:border-primary/40'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-text-main block truncate">
                          {s.name}
                        </span>
                        <span className="text-[11px] text-text-muted font-medium block">
                          {s.grade}
                        </span>
                      </div>

                      {isSelected && (
                        <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Time & Configuration Card */}
          <div className="bg-surface-hover/40 p-3.5 rounded-xl border border-surface-border space-y-2.5">
            <h4 className="text-xs font-bold text-text-main flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-primary" />
              <span>Lektions-Einstellungen</span>
            </h4>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div>
                <label htmlFor="fld-startlessonnowmodal-1" className="block text-[11px] font-semibold text-text-muted mb-1">Datum</label>
                <input id="fld-startlessonnowmodal-1"
                  type="date"
                  value={lessonDate}
                  onChange={(e) => setLessonDate(e.target.value)}
                  className="w-full min-h-[44px] p-2 bg-surface border border-surface-border rounded-xl font-semibold text-text-main"
                />
              </div>

              <div>
                <label htmlFor="fld-startlessonnowmodal-2" className="block text-[11px] font-semibold text-text-muted mb-1">Startzeit</label>
                <input id="fld-startlessonnowmodal-2"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full min-h-[44px] p-2 bg-surface border border-surface-border rounded-xl font-semibold text-text-main"
                />
              </div>

              <div>
                <label htmlFor="fld-startlessonnowmodal-3" className="block text-[11px] font-semibold text-text-muted mb-1">Dauer (Min)</label>
                <select id="fld-startlessonnowmodal-3"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full min-h-[44px] p-2 bg-surface border border-surface-border rounded-xl font-semibold text-text-main"
                >
                  <option value={30}>30 Min</option>
                  <option value={45}>45 Min</option>
                  <option value={60}>60 Min (1 Std)</option>
                  <option value={90}>90 Min (1.5 Std)</option>
                  <option value={120}>120 Min (2 Std)</option>
                </select>
              </div>

              <div>
                <label htmlFor="fld-startlessonnowmodal-4" className="block text-[11px] font-semibold text-text-muted mb-1">Typ</label>
                <select id="fld-startlessonnowmodal-4"
                  value={lessonType}
                  onChange={(e) => setLessonType(e.target.value as LessonType)}
                  className="w-full min-h-[44px] p-2 bg-surface border border-surface-border rounded-xl font-semibold text-text-main"
                >
                  <option value="online">Online (Zoom/Meet)</option>
                  <option value="offline">Präsenz (Offline)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Mode Selector: Live Timer vs Record Directly */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-text-main">
              Aktion ausführen:
            </label>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('start_live')}
                className={`p-3 rounded-xl border text-start transition-colors cursor-pointer ${
                  mode === 'start_live'
                    ? 'bg-primary-soft border-primary-border text-text-main shadow-2xs'
                    : 'bg-surface-hover/40 border-surface-border text-text-muted hover:text-text-main'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Play className="w-3.5 h-3.5 text-primary fill-current" />
                  <span>Jetzt Live starten</span>
                </div>
                <p className="text-[11px] text-text-muted mt-1 leading-normal">
                  Öffnet die Live-Stoppuhr und das Lektions-Steuerungscenter.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMode('record_completed')}
                className={`p-3 rounded-xl border text-start transition-colors cursor-pointer ${
                  mode === 'record_completed'
                    ? 'bg-primary-soft border-primary-border text-text-main shadow-2xs'
                    : 'bg-surface-hover/40 border-surface-border text-text-muted hover:text-text-main'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
                  <span>Direkt Eintragen</span>
                </div>
                <p className="text-[11px] text-text-muted mt-1 leading-normal">
                  Erfasst die Anwesenheit & Noten direkt in der Historie & Finanzen.
                </p>
              </button>
            </div>
          </div>

          {/* Additional attendance checkboxes if Recording Completed Directly */}
          {mode === 'record_completed' && attendanceStudents.length > 0 && (
            <div className="bg-surface-hover/40 p-3 rounded-xl border border-surface-border space-y-2">
              <span className="text-xs font-bold text-text-main block">
                Anwesenheit der Schüler markieren:
              </span>

              <div className="divide-y divide-surface-border rounded-xl border border-surface-border bg-surface max-h-36 overflow-y-auto">
                {attendanceStudents.map(st => {
                  const currentAtt = studentAttendance[st.id] || 'present';

                  return (
                    <div key={st.id} className="flex items-center justify-between text-xs px-3 py-2">
                      <span className="font-semibold text-text-main">{st.name}</span>

                      <div className="flex items-center gap-1 bg-surface-hover p-0.5 rounded-lg border border-surface-border">
                        <button
                          type="button"
                          onClick={() => setStudentAttendance(prev => ({ ...prev, [st.id]: 'present' }))}
                          className={`min-h-[44px] px-2.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                            currentAtt === 'present' 
                              ? 'bg-surface text-primary shadow-2xs' 
                              : 'text-text-muted hover:text-text-main'
                          }`}
                        >
                          Anwesend
                        </button>

                        <button
                          type="button"
                          onClick={() => setStudentAttendance(prev => ({ ...prev, [st.id]: 'absent' }))}
                          className={`min-h-[44px] px-2.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                            currentAtt === 'absent' 
                              ? 'bg-surface text-rose-600 dark:text-rose-400 shadow-2xs' 
                              : 'text-text-muted hover:text-text-main'
                          }`}
                        >
                          Abwesend
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Action Button */}
          <button
            type="submit"
            className="w-full min-h-[44px] py-2.5 bg-primary hover:bg-primary-hover text-primary-fg font-bold text-xs rounded-xl shadow-2xs transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
          >
            <Zap className="w-3.5 h-3.5 fill-current" />
            <span>
              {mode === 'start_live' ? 'Lektion Jetzt Live Starten' : 'Lektion Speichern & in Finanzen/Historie Buchen'}
            </span>
          </button>
        </form>

      </div>
    </div>
  );
};
