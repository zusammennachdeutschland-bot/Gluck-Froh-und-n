import { checkOverlap, checkOverlapIncludingSameGroup, isEffectivelyOnlineLesson, normalizeTime } from "../utils/lessonUtils";
import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { isRedundantScreenHidden } from '../utils/boodyFeatureRegistry';
import { useLocalToast } from '../shared/useLocalToast';
import { Lesson, Group, Student } from '../types';
import { parseLocalDate, formatLocalDate, normalizeDateToISO, parseTimeForSort, parseTime, formatTime, icsDateTimeRange } from '../utils/timeUtils';
import { useLocalDateKey } from '../utils/dailyLessonUtils';
import { getProjectedLessonsForRange, getCurrentAlternatingWeek, getAlternatingWeek, getRecurrenceLabel, addMonthsClamped, isPhantomLesson } from '../utils/scheduleUtils';
import { 
  Calendar as CalendarIcon, Clock, ChevronLeft, ChevronRight, ChevronDown,
  Video, MapPin, CheckCircle2, AlertTriangle, Trash2, ArrowLeftRight, 
  Download, X, Check, Zap, RefreshCw, Play, Send, BookOpen, Plus, Repeat, MessageCircle, Phone, Flame
} from 'lucide-react';
import { buildWhatsAppUrl, openWhatsAppUrl, buildWhatsAppGroupUrl, resolveGroupInviteLink, resolveStudentWhatsAppContact, cleanPhoneNumberForTel } from '../utils/phoneUtils';
import { StartLessonNowModal } from './StartLessonNowModal';
import { LessonReminderModal } from './LessonReminderModal';
import { ExportMonthlyCalendarModal } from './ExportMonthlyCalendarModal';
import { DeleteSessionConfirmModal } from './DeleteSessionConfirmModal';
import { GroupProfileModal } from './GroupProfileModal';
import { SelectParentCallModal } from './SelectParentCallModal';
import { WhatsAppDispatchQueueModal } from './WhatsAppDispatchQueueModal';
import { getSchoolSettings, calculatePeriodsTimings } from '../utils/schoolUtils';
import { DAY_KEY_TO_RRULE_BYDAY, getUpcomingDateForDayKey, formatIcsEventBlock, SchoolIcsEventItem, AFRICA_CAIRO_VTIMEZONE_LINES } from '../utils/schoolScheduleIcsUtils';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { shareFileNative } from '../services/downloadedFilesService';
import { resolveActiveMeetingLinkForLesson, resolveActiveWeeklySessionForLesson, resolveCanonicalZoomLinkStatus } from '../services/zoomSessionStandardizer';
import { patchZoomMeetingForLessonReschedule } from '../services/zoomService';
import { isMeetGroup } from '../utils/groupPlatformUtils';
import { escapeIcsText, foldIcsLine, ICS_TIMEZONE } from '../utils/exportUtils';

// Review23 round21: variant stored tokens / flag spellings / boolean
// money must read as canonical (boolean is not 1 EGP).
const TOK35: Record<string, string> = { 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'مكتملة': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', canceled: 'cancelled' };
const normTok21 = (v: unknown): string => { const t = typeof v === 'string' ? v.trim().toLowerCase() : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
const boolish21 = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
const stamp21 = (v: unknown): boolean => (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== '' && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
// R32: ONE gone-row reading — raw/boolish .deleted alone hid live
// deleted:'false' rows and let isDeleted/deletedAt/archivedAt/
// Arabic-status tombstones bill, count and export.
const isGone21 = (x: any): boolean => !!x && (boolish21(x.deleted) || boolish21(x.isDeleted)
  || stamp21(x.deletedAt) || stamp21(x.archivedAt)
  || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normTok21(x.status))
  || boolish21(x.archived) || boolish21(x.isArchived));
const isDeletedRecord21 = isGone21; // R32: ICS tombstone = gone row
const isArchived21 = (x: any): boolean => !!x
  && (['archived', 'مؤرشف'].includes(normTok21(x.status)) || boolish21(x.archived) || boolish21(x.isArchived) || stamp21(x.archivedAt));
const isActive21 = (v: unknown): boolean =>
  !(v === false || v === 0
    || (typeof v === 'string' && ['false', 'no', 'off', 'n', '0'].includes(v.trim().toLowerCase())));
const money21 = (v: unknown): number => {
  // R32: Arabic-Indic/grouped/currency money is real; boolean is 0.
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v !== 'string') return 0;
  const t = v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/٬/g, ',').replace(/٫/g, '.').replace(/[\s\u00a0\u202f]/g, '')
    .replace(/(EGP|LE|جنيه|ج\.?م\.?)/gi, '');
  if (!t) return 0;
  const norm = /^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '')
    : /^[-+]?\d+,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '');
  const n = Number(norm);
  return Number.isFinite(n) ? n : 0;
};


export const SCHEDULE_ICS_TIMEZONE = ICS_TIMEZONE;

/**
 * X-P2-5 — Pure ICS VEVENT builder for one tutoring lesson.
 * Returns null for cancelled lessons: they are never exported.
 * The UID is built from the stable lesson id only — never the date — so a
 * rescheduled lesson keeps the same UID and does not duplicate in the
 * calendar on re-import. DTSTART/DTEND carry TZID=Africa/Cairo: the old
 * floating times were read in whatever zone the importing calendar assumed.
 */
export function buildTutoringLessonIcsEvent(params: {
  lesson: Lesson;
  groupName: string;
  grade: string;
  location: string;
}): string[] | null {
  const l = params.lesson;
  // Review19 #31: a soft-deleted lesson must not resurrect in the
  // exported calendar (cancelled already returned null).
  if (isDeletedRecord21(l) || normTok21(l.status) === 'cancelled') return null; // R23R23
  // Review21: an impossible/dateless lesson exported NaNNaN DTSTART
  // and corrupted the whole .ics import — skip it instead.
  if (!normalizeDateToISO(l.date || '')) return null;

  // Review16 #17: 12-hour stored times ("5:00 PM") must export as 170000,
  // not "500 PM00" with a NaN DTEND.
  const { startDT, endDT } = icsDateTimeRange(l.date, l.time, money21(l.durationMinutes) || 60);
  // Review23 round5: corrupt/missing time -> empty pair; skip the
  // event instead of exporting an invented 17:00 with alarms.
  if (!startDT || !endDT) return null;

  const lines: string[] = [
    'BEGIN:VEVENT',
    `UID:lesson_${String(l.id).trim()}@teacherassistant`, // R35 padded id
    // calendar #10: advancing SEQUENCE (from updatedAt, like the
    // monthly export) so a re-imported reschedule is not ignored.
    `SEQUENCE:${Number.isFinite(Number((l as any).updatedAt || 0)) ? Math.min(Math.floor(Date.now() / 1000), Math.max(0, Math.floor(Number((l as any).updatedAt || 0) / 1000))) : 0}`, // R35 future stamp poisoned SEQUENCE forever
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,
    `SUMMARY:${escapeIcsText(`🇩🇪 German - ${params.groupName} (${params.grade})`)}`,
    `DESCRIPTION:${escapeIcsText(`Lesson ${money21(l.sessionNumber) || 1}/${money21(l.totalSessionsInPackage) || 8} - Type: ${normTok21(l.type).toUpperCase()}`)}`,
    `DTSTART;TZID=${SCHEDULE_ICS_TIMEZONE}:${startDT}`,
    `DTEND;TZID=${SCHEDULE_ICS_TIMEZONE}:${endDT}`
  ];
  if (params.location) lines.push(`LOCATION:${escapeIcsText(params.location)}`);

  // Alarms
  lines.push(
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Reminder: German Lesson with ${params.groupName} in 30 minutes`)}`,
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:-PT10M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Reminder: German Lesson with ${params.groupName} in 10 minutes`)}`,
    'END:VALARM',
    'END:VEVENT'
  );
  // Review16: 75-octet UTF-8-safe folding (Arabic group names).
  return lines.map(foldIcsLine);
}

/**
 * Review16 #18: "Export all appointments" must include the projected
 * recurring lessons, not only materialized rows. Union by id — the
 * explicit row wins over its projected twin (same id), projected-only
 * rows (l_auto_*) are added. Pure/exported for tests.
 */
export function mergeExportLessons(explicit: Lesson[], projected: Lesson[]): Lesson[] {
  const byId = new Map<string, Lesson>();
  const trimId21 = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
  for (const l of explicit || []) if (l && trimId21(l.id) && !byId.has(trimId21(l.id))) byId.set(trimId21(l.id), l); // R32 padded dup
  for (const l of projected || []) if (l && trimId21(l.id) && !byId.has(trimId21(l.id))) byId.set(trimId21(l.id), l);
  // Review19 #31: deleted rows stay in the map only as tombstones
  // suppressing their projected twin — they never export themselves.
  return Array.from(byId.values()).filter((l) => !isDeletedRecord21(l) && normTok21(l.status) !== 'cancelled'); // R35 ملغاة twin suppresses projected, never exports
}

export const ScheduleView: React.FC = () => {
  const { lessons, getFullLessonsSnapshot, groups, students, groupWeeklySessions, profile, openLessonControl, setIsAddLessonModalOpen, setIsAddQuickLessonModalOpen, updateLesson, deleteLesson, refreshCalendarAndDashboard, t, language, _t } = useApp();

  // Review21: today must roll over at Cairo midnight while the
  // calendar stays open (isToday / Today button went stale).
  const todayStr = useLocalDateKey();
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [calendarView, setCalendarView] = useState<'day' | 'week' | 'month'>('day');
  const { toastMsg: refreshToastMsg, showToast: showRefreshToast } = useLocalToast(2500); // pass8 P3-2
  const { toastMsg: exportToastMessage, showToast: showExportToast } = useLocalToast(4000);
  const [showStartLessonNowModal, setShowStartLessonNowModal] = useState(false);
  const [isExportMonthlyModalOpen, setIsExportMonthlyModalOpen] = useState(false);
  const [reminderLesson, setReminderLesson] = useState<Lesson | null>(null);
  const [lessonToDelete, setLessonToDelete] = useState<Lesson | null>(null);
  const [selectedGroupForModal, setSelectedGroupForModal] = useState<Group | null>(null);
  const [expandedLessonIds, setExpandedLessonIds] = useState<string[]>([]);
  const [collapsedLessonIds, setCollapsedLessonIds] = useState<string[]>([]);
  const [touchStartPos, setTouchStartPos] = useState<{ x: number; y: number; id: string } | null>(null);
  const [queueLesson, setQueueLesson] = useState<Lesson | null>(null);
  const [selectParentModalData, setSelectParentModalData] = useState<{
    isOpen: boolean;
    title: string;
    students: Student[];
    lesson?: Lesson;
  }>({
    isOpen: false,
    title: '',
    students: [],
  });

  const handleCardTouchStart = (e: React.TouchEvent, lessonId: string) => {
    if (e.touches.length === 1) {
      setTouchStartPos({
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        id: lessonId
      });
    }
  };

  const handleCardTouchEnd = (e: React.TouchEvent, lessonId: string) => {
    if (!touchStartPos || touchStartPos.id !== lessonId || e.changedTouches.length === 0) {
      setTouchStartPos(null);
      return;
    }

    const deltaX = e.changedTouches[0].clientX - touchStartPos.x;
    const deltaY = e.changedTouches[0].clientY - touchStartPos.y;

    if (Math.abs(deltaX) > 35 && Math.abs(deltaY) < 45) {
      if (deltaX > 35) {
        setCollapsedLessonIds(prev => prev.filter(id => id !== lessonId));
        setExpandedLessonIds(prev => prev.includes(lessonId) ? prev : [...prev, lessonId]);
      } else if (deltaX < -35) {
        setExpandedLessonIds(prev => prev.filter(id => id !== lessonId));
        setCollapsedLessonIds(prev => prev.includes(lessonId) ? prev : [...prev, lessonId]);
      }
    }

    setTouchStartPos(null);
  };

  // Unified Menu States
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const addMenuRef = React.useRef<HTMLDivElement>(null);
  const toolsMenuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setIsAddMenuOpen(false);
      }
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(e.target as Node)) {
        setIsToolsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleRefreshCalendar = () => {
    refreshCalendarAndDashboard();
    showRefreshToast(t('dataRefreshed'));
  };

  // Reschedule Modal State
  const [rescheduleLesson, setRescheduleLesson] = useState<Lesson | null>(null);
  const [newDate, setNewDate] = useState<string>('');
  const [newTime, setNewTime] = useState<string>('');
  const [rescheduleSuccess, setRescheduleSuccess] = useState<string>('');
  const [rescheduleZoomWarning, setRescheduleZoomWarning] = useState<string>('');

  // Working hours from profile
  const workingStart = profile.workingHours?.startTime || '09:00';
  const workingEnd = profile.workingHours?.endTime || '21:30';

  // CONFLICT DETECTION & INFINITE RECURRING CALENDAR PROJECTION
  const activeLessons = useMemo(() => {
    // Project recurring lessons for active groups around the viewed date window (-2 months to +4 months around selectedDate)
    // S7-4: clamp via addMonthsClamped — setMonth on day 31 overflows.
    const startRange = parseLocalDate(addMonthsClamped(selectedDate, -2));
    startRange.setDate(1);

    const endRange = parseLocalDate(addMonthsClamped(selectedDate, 4));
    endRange.setDate(0);

    const startDateStr = formatLocalDate(startRange);
    const endDateStr = formatLocalDate(endRange);

    // CROSS165-X1 (neighbour of FIX165-A 21-P2): the calendar never
    // dropped phantom lessons — an archived student's unstarted 1:1
    // showed, badged conflicts, and blocked reschedules onto its
    // slot. History (report/payment) stays, per the shared rule.
    return getProjectedLessonsForRange(startDateStr, endDateStr, groups, lessons, profile.defaultZoomLink, groupWeeklySessions, getFullLessonsSnapshot())
      .filter((l) => !isPhantomLesson(l, students, groups));
  }, [lessons, getFullLessonsSnapshot, groups, students, selectedDate, profile.defaultZoomLink, groupWeeklySessions]);

  const conflictsMap = useMemo(() => {
    const map: Record<string, Lesson[]> = {};
    activeLessons.forEach((l) => {
      if (normTok21(l.status) === 'cancelled' || normTok21(l.status) === 'completed') return;
      const key = `${l.date}_${l.time}`;
      if (!map[key]) map[key] = [];
      map[key].push(l);
    });
    return map;
  }, [activeLessons]);

  const allConflicts = useMemo(() => {
    const conflicts: string[] = [];
    // Only active, uncompleted, non-cancelled sessions participate in schedule conflicts
    const activeUnfinished = activeLessons.filter(l => normTok21(l.status) !== 'cancelled' && normTok21(l.status) !== 'completed');
    
    // Group by date first to avoid O(N^2) across the entire dataset
    const lessonsByDate: Record<string, Lesson[]> = {};
    activeUnfinished.forEach(l => {
      if (!lessonsByDate[l.date]) lessonsByDate[l.date] = [];
      lessonsByDate[l.date].push(l);
    });

    Object.values(lessonsByDate).forEach(dayLessonsList => {
      for (let i = 0; i < dayLessonsList.length; i++) {
        for (let j = i + 1; j < dayLessonsList.length; j++) {
          // Pass10 #3: display probes include same-group pairs (exact-slot
          // duplicates stay exempt inside) — an existing same-group
          // double-booking must badge like a cross-group one.
          if (checkOverlapIncludingSameGroup(dayLessonsList[i], dayLessonsList[j])) {
            if (!conflicts.includes(dayLessonsList[i].id)) conflicts.push(dayLessonsList[i].id);
            if (!conflicts.includes(dayLessonsList[j].id)) conflicts.push(dayLessonsList[j].id);
          }
        }
      }
    });
    
    return conflicts;
  }, [activeLessons]);

  const hasConflict = (lessonId: string) => {
    const target = activeLessons.find(l => l.id === lessonId);
    if (!target || normTok21(target.status) === 'completed' || normTok21(target.status) === 'cancelled') return false;
    return allConflicts.includes(lessonId);
  };

  const getConflictingLessonsForLesson = (lesson: Lesson) => {
    if (normTok21(lesson.status) === 'cancelled' || normTok21(lesson.status) === 'completed') return [];
    return dayLessons.filter(l => l.id !== lesson.id && normTok21(l.status) !== 'cancelled' && normTok21(l.status) !== 'completed' && checkOverlapIncludingSameGroup(lesson, l));
  };

  const findConflictingLesson = (date: string, time: string, excludeLessonId?: string, durationMinutes?: number, targetGroupId?: string) => {
    const dummy = { id: 'dummy', date, time, durationMinutes: money21(durationMinutes) || 60, groupId: targetGroupId };
    // Review21: rescheduling onto the SAME group's overlapping (or
    // exact-slot) lesson is a real double-booking — plain
    // checkOverlap exempted every same-group pair.
    const conflictsWith = (l: Lesson) => l.id !== excludeLessonId && !isGone21(l)
      && normTok21(l.status) !== 'cancelled' && normTok21(l.status) !== 'completed'
      && (checkOverlapIncludingSameGroup(dummy, l)
        || Boolean(targetGroupId && l.groupId === targetGroupId
          && (normalizeDateToISO(l.date) || l.date) === (normalizeDateToISO(date) || date)
          && normalizeTime(l.time) === normalizeTime(time)));
    const inWindow = activeLessons.find(conflictsWith);
    if (inWindow || !date) return inWindow;
    // Review19 #32: activeLessons only projects -2..+4 months around
    // the viewed date, so rescheduling 6 months out onto another
    // group's weekly slot showed no conflict and enabled save.
    // Project the target date itself, however far out it is.
    const projectedOnDate = getProjectedLessonsForRange(
      date,
      date,
      groups,
      lessons,
      profile.defaultZoomLink,
      groupWeeklySessions,
      getFullLessonsSnapshot()
    );
    return projectedOnDate.find(l => conflictsWith(l) && !isPhantomLesson(l, students, groups));
  };

  // Review19 #32: one memoized conflict for the reschedule modal
  // (the far-date projection above must not run 3× per render).
  const rescheduleConflict = useMemo(
    () => (rescheduleLesson && newDate && newTime
      ? findConflictingLesson(newDate, newTime, rescheduleLesson.id, rescheduleLesson.durationMinutes, rescheduleLesson.groupId)
      : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rescheduleLesson, newDate, newTime, activeLessons, groups, lessons, groupWeeklySessions]
  );

  // DAY VIEW CALCULATIONS
  const dayLessons = useMemo(() => {
    return activeLessons
      .filter((l) => l.date === selectedDate)
      .sort((a, b) => parseTimeForSort(a.time) - parseTimeForSort(b.time));
  }, [activeLessons, selectedDate]);

  // Specific conflicts for the currently selected day only
  const selectedDayConflicts = useMemo(() => {
    return dayLessons.filter((l) => normTok21(l.status) !== 'cancelled' && normTok21(l.status) !== 'completed' && allConflicts.includes(l.id));
  }, [dayLessons, allConflicts]);

  // Exact conflicting pairs for the selected day
  const dayConflictPairs = useMemo(() => {
    const pairs: { lessonA: Lesson; lessonB: Lesson }[] = [];
    for (let i = 0; i < dayLessons.length; i++) {
      for (let j = i + 1; j < dayLessons.length; j++) {
        if (
          normTok21(dayLessons[i].status) !== 'cancelled' && normTok21(dayLessons[i].status) !== 'completed' &&
          normTok21(dayLessons[j].status) !== 'cancelled' && normTok21(dayLessons[j].status) !== 'completed' &&
          checkOverlapIncludingSameGroup(dayLessons[i], dayLessons[j])
        ) {
          pairs.push({ lessonA: dayLessons[i], lessonB: dayLessons[j] });
        }
      }
    }
    return pairs;
  }, [dayLessons]);

  // WEEK VIEW CALCULATIONS
  const weekDays = useMemo(() => {
    const current = parseLocalDate(selectedDate);
    const dayOfWeek = current.getDay();
    const distanceToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    
    const monday = new Date(current);
    monday.setDate(current.getDate() + distanceToMonday);

    const days = [];
    const dayNames = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const dateStr = formatLocalDate(d);
      const lessonsOnDay = activeLessons.filter((l) => l.date === dateStr).sort((a, b) => parseTimeForSort(a.time) - parseTimeForSort(b.time));

      days.push({
        dateStr,
        dayName: dayNames[i],
        dayNumber: d.getDate(),
        monthName: d.toLocaleDateString(undefined, { month: 'short' }),
        isToday: dateStr === todayStr,
        isSelected: dateStr === selectedDate,
        lessons: lessonsOnDay,
      });
    }
    return days;
  }, [selectedDate, activeLessons, todayStr]);

  // MONTH VIEW CALCULATIONS
  const monthData = useMemo(() => {
    const current = parseLocalDate(selectedDate);
    const year = current.getFullYear();
    const month = current.getMonth();

    const firstDayOfMonth = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    let startDayOfWeek = firstDayOfMonth.getDay() - 1;
    if (startDayOfWeek === -1) startDayOfWeek = 6;

    const monthName = firstDayOfMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

    const gridDays = [];
    for (let i = 0; i < startDayOfWeek; i++) {
      gridDays.push(null);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const lessonsOnDay = activeLessons.filter((l) => l.date === dateStr);

      gridDays.push({
        dayNumber: day,
        dateStr,
        isToday: dateStr === todayStr,
        isSelected: dateStr === selectedDate,
        lessons: lessonsOnDay,
        hasConflict: lessonsOnDay.some((l) => hasConflict(l.id)),
      });
    }

    return { monthName, gridDays };
  }, [selectedDate, activeLessons, todayStr]);

  // RESCHEDULE ACTION
  const openReschedule = (lesson: Lesson) => {
    setRescheduleLesson(lesson);
    setNewDate(lesson.date);
    setNewTime(lesson.time);
    setRescheduleSuccess('');
    setRescheduleZoomWarning('');
  };

  const handleSaveReschedule = async () => {
    if (!rescheduleLesson || !newDate || !newTime) return;
    // Review19 #32: never save into a known conflict, even if the
    // disabled button state was somehow bypassed.
    if (rescheduleConflict) {
      setRescheduleZoomWarning(t('schedule_conflict_alert'));
      return;
    }

    const lessonBefore = rescheduleLesson;
    const dateChanged = newDate !== lessonBefore.date;
    const timeChanged = newTime !== lessonBefore.time;

    // S7-1: pass the shown lesson as snapshot (a projected l_auto lesson
    // has no stored row) and AWAIT the write — Zoom moves and the success
    // message happen only after the lesson actually moved.
    try {
      await updateLesson(rescheduleLesson.id, {
        date: newDate,
        time: newTime,
      }, lessonBefore);
    } catch (err) {
      console.error('Reschedule write failed:', err);
      setRescheduleZoomWarning(_t(
        'تعذّر حفظ الموعد الجديد — الحصة لم تتحرك. حاول مجددًا.',
        'Could not save the new time — the lesson did not move. Please try again.',
        'Die neue Zeit konnte nicht gespeichert werden – die Lektion wurde nicht verschoben. Bitte erneut versuchen.'
      ));
      return;
    }

    // X-P2-6: an online lesson's date/time change must also move the meeting
    // inside Zoom itself — same meeting, same join link, never a new meeting.
    // The session is resolved from the lesson's ORIGINAL slot (before the move).
    let zoomWarning = '';
    // Team10 2026-12-21: correcting the date of a cancelled/completed
    // lesson is a record edit — never move the group's Zoom meeting
    // for it (the executor already refuses rescheduling those).
    if ((dateChanged || timeChanged)
      && normTok21(lessonBefore.status) !== 'cancelled'
      && normTok21(lessonBefore.status) !== 'completed') {
      const targetGroup = groups.find(g => g.id === lessonBefore.groupId)
        || (lessonBefore.groupName
          ? groups.find(g => g.name && g.name.trim().toLowerCase() === lessonBefore.groupName!.trim().toLowerCase())
          : undefined);
      // P21 (fifth-pass): N22's shared helper — a lesson mistyped 'online'
      // for an offline group must not move a Zoom meeting that does not exist.
      const isOnlineLesson = isEffectivelyOnlineLesson(lessonBefore, targetGroup);
      if (isOnlineLesson && !isMeetGroup(targetGroup)) {
        const session = resolveActiveWeeklySessionForLesson({
          group: targetGroup,
          lesson: lessonBefore,
          groupWeeklySessions
        });
        if (session) {
          const zoomRes = await patchZoomMeetingForLessonReschedule({
            session,
            newDate,
            newTime,
            // X-P1-12: the lesson's real duration, never an assumed 60 minutes.
            durationMinutes: money21(lessonBefore.durationMinutes) || money21(targetGroup?.lessonDurationMinutes) || 60,
            timezone: session.timezone,
            originalDate: lessonBefore.date,
            originalTime: lessonBefore.time
          });
          if (!zoomRes.ok && !zoomRes.skipped) {
            // No API-managed meeting (skipped) needs no warning: there is
            // nothing in Zoom to move. A real PATCH failure is shown so the
            // teacher knows the link still points at the old time.
            zoomWarning = _t(
              'تعذّر نقل اجتماع Zoom — الرابط ما زال على الموعد القديم. انقل الاجتماع يدويًا من Zoom.',
              'Could not move the Zoom meeting — the link still points to the old time. Please move the meeting manually in Zoom.',
              'Das Zoom-Meeting konnte nicht verschoben werden — der Link zeigt noch auf die alte Zeit. Bitte verschiebe das Meeting manuell in Zoom.'
            );
          }
        }
      }
    }

    setRescheduleZoomWarning(zoomWarning);
    setRescheduleSuccess(t('schedule_reschedule_success'));
    setTimeout(() => {
      setRescheduleLesson(null);
      setRescheduleSuccess('');
      setRescheduleZoomWarning('');
    }, 1200);
  };

  const handleOpenCall = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    const targetGroup = targetLesson.groupId
      ? (groups.find(g => g.id === targetLesson.groupId) || groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupId.trim().toLowerCase()))
      : (targetLesson.groupName ? groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupName!.trim().toLowerCase()) : undefined);

    const groupSts = targetGroup
      ? students.filter(s => !isGone21(s) && !isArchived21(s) && s.groupId === targetGroup.id)
      : [];

    const targetStudent = students.find(s =>
      !isGone21(s) && !isArchived21(s) && (
        (targetLesson.studentId && s.id === targetLesson.studentId) ||
        (targetLesson.studentName && s.name.trim().toLowerCase() === targetLesson.studentName.trim().toLowerCase())
      )
    );

    const effectiveStudents = groupSts.length > 0 ? groupSts : (targetStudent ? [targetStudent] : []);

    if (effectiveStudents.length > 1) {
      setSelectParentModalData({
        isOpen: true,
        title: targetGroup?.name || targetLesson.title || _t('اختيار ولي الأمر للاتصال', 'Select Parent to Call', 'Elternteil anrufen'),
        students: effectiveStudents,
      });
    } else if (effectiveStudents.length === 1) {
      const st = effectiveStudents[0];
      const phone = st.parentPhone || st.phone;
      if (phone) {
        const clean = cleanPhoneNumberForTel(phone);
        if (clean) {
          window.open(`tel:${clean}`, '_self');
          return;
        }
      }
      setSelectParentModalData({
        isOpen: true,
        title: st.name,
        students: effectiveStudents,
      });
    }
  };

  const handleOpenWhatsApp = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    const targetGroup = targetLesson.groupId
      ? (groups.find(g => g.id === targetLesson.groupId) || groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupId.trim().toLowerCase()))
      : (targetLesson.groupName ? groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupName!.trim().toLowerCase()) : undefined);

    const groupSts = targetGroup
      ? students.filter(s => !isGone21(s) && !isArchived21(s) && s.groupId === targetGroup.id)
      : [];

    const targetStudent = students.find(s =>
      !isGone21(s) && !isArchived21(s) && (
        (targetLesson.studentId && s.id === targetLesson.studentId) ||
        (targetLesson.studentName && s.name.trim().toLowerCase() === targetLesson.studentName.trim().toLowerCase())
      )
    );

    const effectiveStudents = groupSts.length > 0 ? groupSts : (targetStudent ? [targetStudent] : []);

    if (effectiveStudents.length > 1) {
      if (resolveGroupInviteLink(targetGroup?.whatsAppGroupLink)) {
        openWhatsAppUrl(buildWhatsAppGroupUrl(targetGroup.whatsAppGroupLink));
      } else {
        setSelectParentModalData({
          isOpen: true,
          title: targetGroup?.name || targetLesson.title || _t('اختيار ولي الأمر', 'Select Parent', 'Elternteil auswählen'),
          students: effectiveStudents,
          lesson: targetLesson,
        });
      }
    } else if (effectiveStudents.length === 1) {
      const st = effectiveStudents[0];
      const contact = resolveStudentWhatsAppContact(st);
      const rawPhone = contact.cleanForUrl || st.parentPhone || st.studentPhone;
      if (rawPhone) {
        openWhatsAppUrl(buildWhatsAppUrl(rawPhone));
      } else {
        openWhatsAppUrl(buildWhatsAppUrl(''));
      }
    } else {
      openWhatsAppUrl(buildWhatsAppUrl(''));
    }
  };

  // GOOGLE CALENDAR ICS EXPORT (TUTORING LESSONS + SCHOOL SCHEDULE)
  const handleExportICS = async () => {
    const schoolSettings = getSchoolSettings(profile);
    const periodsTimings = calculatePeriodsTimings(schoolSettings.periodSettings);
    const timingMap = new Map();
    periodsTimings.forEach(p => timingMap.set(p.periodNumber, p));

    let icsContent = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Glück//Teacher Assistant Complete Calendar//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      foldIcsLine('X-WR-CALNAME:Glück Schedule & School Calendar'),
      // calendar #10: events reference TZID=Africa/Cairo — ship the
      // VTIMEZONE definition like the monthly/sessions exports.
      ...AFRICA_CAIRO_VTIMEZONE_LINES
    ];

    // 1. Export Private / Group Tutoring Lessons
    // Review16 #18: include projected recurring lessons for the next
    // 12 months (recurrence is indefinite, so the export is bounded);
    // explicit rows keep exporting exactly as before, past ones included.
    const exportTodayStr = formatLocalDate(new Date());
    const projectedForExport = getProjectedLessonsForRange(
      exportTodayStr,
      addMonthsClamped(exportTodayStr, 12),
      groups,
      lessons,
      profile.defaultZoomLink,
      groupWeeklySessions,
      getFullLessonsSnapshot()
    );
    let tutoringLessonsCount = 0;
    // Review21: an archived student's unstarted lesson (phantom)
    // must not resurrect in the exported calendar; history stays.
    mergeExportLessons(lessons, projectedForExport)
      .filter((l) => !isPhantomLesson(l, students, groups))
      .forEach((l) => {
      const targetGroup = groups.find(g => g.id === l.groupId);
      const groupName = l.groupName || targetGroup?.name || 'Group';
      const grade = l.grade || targetGroup?.grade || 'General';
      // P21 (fifth-pass): N22's shared helper — a lesson mistyped 'online'
      // for an offline group must not get a Zoom link in its ICS event.
      const isOnlineLesson = isEffectivelyOnlineLesson(l, targetGroup);
      const resolvedOnlineLink = isOnlineLesson
        ? resolveActiveMeetingLinkForLesson({
            group: targetGroup,
            lesson: l,
            groupWeeklySessions
          })
        : '';
      const location = isOnlineLesson
        ? resolvedOnlineLink
        : (l.locationAddress || targetGroup?.address || '');

      // X-P2-5: cancelled lessons are skipped (null) and never counted.
      const eventLines = buildTutoringLessonIcsEvent({ lesson: l, groupName, grade, location });
      if (!eventLines) return;
      tutoringLessonsCount++;
      icsContent.push(...eventLines);
    });

    // 2. Export Recurring Weekly School Schedule Periods
    let weeklySchoolClassesCount = 0;
    const now = new Date();

    Object.entries(schoolSettings.presence).forEach(([dayKey, presence]) => {
      if (!presence.active) return;
      const byDay = DAY_KEY_TO_RRULE_BYDAY[dayKey] || 'MO';
      const firstOccurDate = getUpcomingDateForDayKey(dayKey, now);
      const cleanDate = firstOccurDate.replace(/-/g, '');

      const daySchedule = schoolSettings.schedule[dayKey] || [];
      daySchedule.forEach((record) => {
        if (!record.subjectName && !record.className) return;
        const timing = timingMap.get(record.periodNumber);
        if (!timing) return;

        weeklySchoolClassesCount++;
        const cleanStartTime = formatTime(parseTime(timing.startTime)).replace(':', '') + '00';
        const cleanEndTime = formatTime(parseTime(timing.endTime)).replace(':', '') + '00';
        const startDT = `${cleanDate}T${cleanStartTime}`;
        const endDT = `${cleanDate}T${cleanEndTime}`;

        const subject = record.subjectName || (language === 'ar' ? 'حصة مدرسية' : 'School Lesson');
        const cls = record.className ? `(${record.className})` : '';
        const summary = `🏫 ${subject} ${cls}`.trim();

        const descLines = [
          `School Period: ${record.periodNumber} (${timing.startTime} - ${timing.endTime})`,
          record.className ? `Class / Stage: ${record.className}` : '',
          record.subjectName ? `Subject: ${record.subjectName}` : '',
          record.notes ? `Notes / Room: ${record.notes}` : ''
        ].filter(Boolean);

        const periodEvt: SchoolIcsEventItem = {
          uid: `school_period_rrule_d${dayKey}_p${record.periodNumber}@teacherassistant`,
          summary,
          description: descLines.join('\n'),
          location: record.notes ? `School - ${record.notes}` : 'School',
          startDT,
          endDT,
          rrule: `FREQ=WEEKLY;BYDAY=${byDay}`,
          type: 'period',
          periodNumber: record.periodNumber,
          dayKey
        };

        icsContent.push(...formatIcsEventBlock(periodEvt, 15));
      });
    });

    icsContent.push('END:VCALENDAR');

    const icsContentStr = icsContent.join('\r\n');
    const filename = `Schedule_${formatLocalDate(new Date())}.ics`;

    const summaryToast = language === 'ar'
      ? `تم تصدير ${tutoringLessonsCount} درس خصوصي و ${weeklySchoolClassesCount} حصة مدرسية أسبوعية إلى ملف التقويم`
      : `Exported ${tutoringLessonsCount} lessons & ${weeklySchoolClassesCount} weekly school classes to calendar`;
    showExportToast(summaryToast);

    if (Capacitor.isNativePlatform()) {
      try {
        const savedFile = await Filesystem.writeFile({
          path: filename,
          data: icsContentStr,
          directory: Directory.Documents,
          encoding: Encoding.UTF8
        });
        const shareResult = await shareFileNative(savedFile.uri, filename, 'Save Schedule Calendar File');
        // 'shared'/'cancelled': done. 'failed': the helper already showed a
        // clear error toast — fall through to the web download below.
        if (shareResult !== 'failed') {
          return;
        }
      } catch (err) {
        console.warn('Capacitor schedule save/share failed, fallback to web:', err);
      }
    }

    const blob = new Blob([icsContentStr], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const goToPrevious = () => {
    if (calendarView === 'month') { setSelectedDate(addMonthsClamped(selectedDate, -1)); return; }
    const current = parseLocalDate(selectedDate);
    if (calendarView === 'day') current.setDate(current.getDate() - 1);
    else current.setDate(current.getDate() - 7);
    setSelectedDate(formatLocalDate(current));
  };

  const goToNext = () => {
    if (calendarView === 'month') { setSelectedDate(addMonthsClamped(selectedDate, 1)); return; }
    const current = parseLocalDate(selectedDate);
    if (calendarView === 'day') current.setDate(current.getDate() + 1);
    else current.setDate(current.getDate() + 7);
    setSelectedDate(formatLocalDate(current));
  };

  const isSelectedToday = selectedDate === todayStr;

  return (
    <div className="space-y-2 font-sans">
      {/* 1. TOP HEADER: Title & Consolidated Actions */}
      <div className="flex items-center justify-between gap-2.5">
        <div>
          <h2 className="text-sm sm:text-base font-black text-text-main flex items-center gap-1.5 sm:gap-2">
            <CalendarIcon className="w-4 h-4 sm:w-5 sm:h-5 text-primary shrink-0" />
            <span>{t('schedule_title')}</span>
          </h2>
          <p className="text-[10px] sm:text-[11px] font-semibold text-text-muted">
            {t('schedule_working_hours')}: {workingStart} - {workingEnd}
          </p>
        </div>

        {/* Action Group: Tools & Primary + Lesson */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Calendar Tools Menu (Export / Refresh) */}
          <div className="relative" ref={toolsMenuRef}>
            <button
              onClick={() => {
                setIsToolsMenuOpen(!isToolsMenuOpen);
                setIsAddMenuOpen(false);
              }}
              title={_t('أدوات وتصدير التقويم', 'Calendar Tools & Export', 'Kalender-Tools')}
              className="px-2 h-8 bg-surface hover:bg-surface-hover text-text-main border border-surface-border rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-2xs active:scale-95"
            >
              <Download className="w-3.5 h-3.5 text-text-muted" />
              <span className="hidden sm:inline">{_t('تصدير وأدوات', 'Export', 'Exportieren')}</span>
              <ChevronDown className="w-3 h-3 text-text-muted opacity-70" />
            </button>

            {isToolsMenuOpen && (
              <div className="absolute end-0 mt-1.5 w-56 bg-surface border border-surface-border rounded-xl shadow-xl z-30 p-1.5 space-y-1 animate-scale-up">
                {!isRedundantScreenHidden('export_screens') && (
                <button
                  onClick={() => {
                    setIsExportMonthlyModalOpen(true);
                    setIsToolsMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 h-9 text-start rounded-lg hover:bg-surface-hover text-xs font-bold text-text-main transition cursor-pointer"
                >
                  <CalendarIcon className="w-4 h-4 text-primary shrink-0" />
                  <div>
                    <div>{_t('تصدير تقويم الشهر (.ics)', 'Export Monthly (.ics)', 'Monatskalender exportieren')}</div>
                    <div className="text-[10px] text-text-muted font-normal">{_t('لتقويم جوجل وآبل للشهر المختار', 'For Google & Apple Calendar', 'Für Kalender-App')}</div>
                  </div>
                </button>
                )}

                <button
                  onClick={() => {
                    handleExportICS();
                    setIsToolsMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 h-9 text-start rounded-lg hover:bg-surface-hover text-xs font-bold text-text-main transition cursor-pointer"
                >
                  <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <div>{_t('تصدير كل المواعيد والحصص', 'Export All Lessons (.ics)', 'Alle Termine exportieren')}</div>
                    <div className="text-[10px] text-text-muted font-normal">{_t('يشمل الدروس الخصوصية وجدول المدرسة', 'Includes tutoring & school', 'Inkl. Schulplan')}</div>
                  </div>
                </button>

                <div className="border-t border-surface-border/60 my-1" />

                <button
                  onClick={() => {
                    handleRefreshCalendar();
                    setIsToolsMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 h-9 text-start rounded-lg hover:bg-surface-hover text-xs font-bold text-text-main transition cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>{_t('تحديث ومزامنة التقويم', 'Refresh & Sync', 'Aktualisieren')}</span>
                </button>
              </div>
            )}
          </div>

          {/* Unified Primary "+ حصة" Dropdown Button */}
          <div className="relative" ref={addMenuRef}>
            <button
              onClick={() => {
                setIsAddMenuOpen(!isAddMenuOpen);
                setIsToolsMenuOpen(false);
              }}
              className="px-2.5 h-8 bg-primary hover:bg-primary-hover active:scale-95 text-white font-bold text-xs rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-sm shadow-primary/20"
            >
              <Plus className="w-4 h-4" />
              <span>{_t('حصة', 'Lesson', 'Unterricht')}</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isAddMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {isAddMenuOpen && (
              <div className="absolute end-0 mt-1.5 w-60 sm:w-64 bg-surface border border-surface-border rounded-xl shadow-xl z-30 p-1.5 space-y-1 animate-scale-up">
                {/* Option 1: Scheduled New Lesson */}
                <button
                  onClick={() => {
                    setIsAddLessonModalOpen(true);
                    setIsAddMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 h-9 text-start rounded-lg hover:bg-surface-hover text-xs font-bold text-text-main transition cursor-pointer group"
                >
                  <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <CalendarIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-text-main">{_t('حصة جديدة مجدولة', 'New Scheduled Lesson', 'Neuer Unterricht')}</div>
                    <div className="text-[10px] text-text-muted font-normal">{_t('تحديد موعد مع طالب أو مجموعة', 'Schedule with student/group', 'Mit Schüler/Gruppe planen')}</div>
                  </div>
                </button>

                {/* Option 2: Quick Lesson */}
                <button
                  onClick={() => {
                    setIsAddQuickLessonModalOpen(true);
                    setIsAddMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 h-9 text-start rounded-lg hover:bg-surface-hover text-xs font-bold text-text-main transition cursor-pointer group"
                >
                  <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <Zap className="w-4 h-4 fill-amber-500" />
                  </div>
                  <div>
                    <div className="text-text-main">{_t('حصة سريعة', 'Quick Lesson', 'Schnellunterricht')}</div>
                    <div className="text-[10px] text-text-muted font-normal">{_t('تسجيل فوري بدون تفاصيل معقدة', 'Instant quick setup', 'Sofort ohne Aufwand')}</div>
                  </div>
                </button>

                {/* Option 3: Start Lesson Now */}
                <button
                  onClick={() => {
                    setShowStartLessonNowModal(true);
                    setIsAddMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 h-9 text-start rounded-lg bg-primary/5 hover:bg-primary/10 text-xs font-bold text-primary transition cursor-pointer group border border-primary/20"
                >
                  <div className="w-7 h-7 rounded-lg bg-primary text-white flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform shadow-2xs">
                    <Play className="w-3.5 h-3.5 fill-white" />
                  </div>
                  <div>
                    <div className="text-primary font-black">{_t('بدء الحصة الآن', 'Start Lesson Now', 'Jetzt unterrichten')}</div>
                    <div className="text-[10px] text-text-muted font-normal">{_t('تشغيل المؤقت والغياب فوراً', 'Live timer & attendance', 'Live-Timer & Anwesenheit')}</div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* REFRESH TOAST BANNER — pass8 P3-2 live region */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{refreshToastMsg ?? ''}</div>
      {refreshToastMsg && (
        <div aria-hidden="true" className="bg-primary text-white text-xs font-bold p-2.5 rounded-lg flex items-center justify-center gap-2 shadow-md animate-scale-up">
          <CheckCircle2 className="w-4 h-4" />
          <span>✓ {refreshToastMsg}</span>
        </div>
      )}

      {/* EXPORT TOAST BANNER — pass8 P3-2 live region */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{exportToastMessage ?? ''}</div>
      {exportToastMessage && (
        <div aria-hidden="true" className="bg-primary text-white text-xs font-bold p-2.5 rounded-lg flex items-center justify-center gap-2 shadow-md animate-scale-up">
          <CheckCircle2 className="w-4 h-4" />
          <span>{exportToastMessage}</span>
        </div>
      )}

      {/* CONFLICT ALERT BANNER */}
      {selectedDayConflicts.length > 0 && calendarView === 'day' && (
        <div className="bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/30 rounded-lg p-2 flex items-center justify-between gap-2 animate-pulse">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 text-xs font-bold">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              {t('schedule_conflict_alert')}: {selectedDate} ({selectedDayConflicts.length} {selectedDayConflicts.length === 1 ? 'حصة متداخلة' : 'حصص متداخلة'})
            </span>
          </div>
        </div>
      )}

      {/* 2. UNIFIED COMPACT CALENDAR TOOLBAR (Date Navigation & View Switcher) */}
      <div className="bg-surface border border-surface-border rounded-xl p-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-1.5">
        {/* Date Navigation Cluster: (Previous Arrow -> Formatted Date Picker -> Next Arrow -> Today Button) */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Previous Arrow (RTL aware: points to previous date) */}
          <button
            onClick={goToPrevious}
            title={calendarView === 'day' ? _t('اليوم السابق', 'Previous Day', 'Vorheriger Tag') : _t('السابق', 'Previous', 'Zurück')}
            className="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg bg-surface-hover hover:bg-surface-border/60 text-text-main transition cursor-pointer active:scale-95 border border-surface-border/50"
          >
            <ChevronLeft className="w-4 h-4 rtl:rotate-180 text-text-main" />
          </button>

          {/* Interactive Date Picker & Formatted Label */}
          <div className="relative flex items-center">
            {calendarView === 'day' ? (
              <label className="flex items-center gap-1.5 px-2 h-8 bg-surface-hover/80 hover:bg-surface-hover border border-surface-border rounded-lg cursor-pointer transition text-xs font-extrabold text-text-main select-none shadow-2xs">
                <CalendarIcon className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>
                  {parseLocalDate(selectedDate).toLocaleDateString(language === 'ar' ? 'ar-EG' : undefined, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short'
                  })}
                </span>
                {isSelectedToday && (
                  <span className="text-[10px] font-black text-primary bg-primary/10 px-1.5 py-0.2 rounded">
                    {_t('اليوم', 'Today', 'Heute')}
                  </span>
                )}
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="sr-only"
                />
              </label>
            ) : calendarView === 'week' ? (
              <div className="flex items-center gap-1.5 px-2 h-8 bg-surface-hover/80 border border-surface-border rounded-lg text-xs font-mono font-extrabold text-text-main shadow-2xs">
                <CalendarIcon className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>{weekDays[0].dateStr.substring(5)} — {weekDays[6].dateStr.substring(5)}</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 px-2 h-8 bg-surface-hover/80 border border-surface-border rounded-lg text-xs font-extrabold text-text-main shadow-2xs">
                <CalendarIcon className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>{monthData.monthName}</span>
              </div>
            )}
          </div>

          {/* Next Arrow (RTL aware: points to next date) */}
          <button
            onClick={goToNext}
            title={calendarView === 'day' ? _t('اليوم التالي', 'Next Day', 'Nächster Tag') : _t('التالي', 'Next', 'Weiter')}
            className="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg bg-surface-hover hover:bg-surface-border/60 text-text-main transition cursor-pointer active:scale-95 border border-surface-border/50"
          >
            <ChevronRight className="w-4 h-4 rtl:rotate-180 text-text-main" />
          </button>

          {/* Today Shortcut Button */}
          {!isSelectedToday && (
            <button
              onClick={() => setSelectedDate(todayStr)}
              className="text-[11px] font-bold text-primary hover:text-primary-hover bg-primary-soft hover:bg-primary-soft/80 px-2.5 h-8 rounded-lg border border-primary-border transition cursor-pointer shadow-2xs active:scale-95"
            >
              {t('schedule_today')}
            </button>
          )}
        </div>

        {/* Current Alternating Week Indicator & View Switcher Tabs (Day / Week / Month) */}
        <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
          <div className="flex items-center gap-1 px-1.5 h-8 rounded-lg bg-primary-soft text-primary border border-primary-border/60 text-[10.5px] font-black shrink-0 shadow-2xs">
            <Repeat className="w-3 h-3 shrink-0 text-primary" />
            <span>{_t('هذا الأسبوع:', 'This week:', 'Diese Woche:')}</span>
            <span className="font-mono bg-primary text-white px-1.5 py-0.2 rounded text-[9.5px]">
              {_t('أسبوع', 'Week', 'Woche')} {getCurrentAlternatingWeek()}
            </span>
          </div>

          <div className="flex items-center bg-surface-hover p-0.5 rounded-lg text-xs font-bold gap-0.5 border border-surface-border/60">
          <button
            onClick={() => setCalendarView('day')}
            className={`px-2 h-8 rounded-md transition-all cursor-pointer whitespace-nowrap text-[11px] sm:text-xs font-extrabold ${
              calendarView === 'day' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted hover:text-text-main'
            }`}
          >
            {t('schedule_day_view')}
          </button>
          <button
            onClick={() => setCalendarView('week')}
            className={`px-2 h-8 rounded-md transition-all cursor-pointer whitespace-nowrap text-[11px] sm:text-xs font-extrabold ${
              calendarView === 'week' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted hover:text-text-main'
            }`}
          >
            {t('schedule_week_view')}
          </button>
          <button
            onClick={() => setCalendarView('month')}
            className={`px-2 h-8 rounded-md transition-all cursor-pointer whitespace-nowrap text-[11px] sm:text-xs font-extrabold ${
              calendarView === 'month' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted hover:text-text-main'
            }`}
          >
            {t('schedule_month_view')}
          </button>
        </div>
      </div>
      </div>

      {/* 1. DAY VIEW */}
      {calendarView === 'day' && (
        <div className="bg-surface border border-surface-border rounded-lg p-2 sm:p-2.5 shadow-2xs space-y-2">
          <div className="flex items-center justify-between text-xs font-bold border-b border-surface-border pb-1.5">
            <span className="text-text-muted uppercase text-[11px]">({dayLessons.length}) {t('schedule_title')}</span>
            {selectedDayConflicts.length === 0 ? (
              <span className="text-primary flex items-center gap-1 text-[10px] font-bold">
                <CheckCircle2 className="w-3 h-3" /> {t('schedule_no_conflicts')}
              </span>
            ) : (
              <span className="text-primary flex items-center gap-1 text-[10px] font-bold">
                <AlertTriangle className="w-3.5 h-3.5 animate-pulse text-primary" /> {t('schedule_conflict')} ({selectedDayConflicts.length})
              </span>
            )}
          </div>

          {/* Interactive Conflict Resolution Banner for Day View */}
          {dayConflictPairs.length > 0 && (
            <div className="bg-primary-soft border border-primary-border rounded-xl p-2.5 sm:p-3 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-primary shrink-0 animate-bounce" />
                  <span className="text-xs font-black text-text-main">
                    {_t(`يوجد تعارض في مواعيد اليوم (${dayConflictPairs.length})`, `Schedule Conflicts on this day (${dayConflictPairs.length})`, `Terminkonflikte an diesem Tag (${dayConflictPairs.length})`)}
                  </span>
                </div>
                <span className="text-[10px] font-bold text-primary bg-surface px-2 py-0.5 rounded-full border border-primary-border/40 shrink-0">
                  {_t('يتطلب التدخل', 'Needs attention', 'Aktion erforderlich')}
                </span>
              </div>

              <div className="space-y-1">
                {dayConflictPairs.map((pair, idx) => (
                  <div 
                    key={idx} 
                    className="bg-surface border border-primary-border/40 rounded-lg p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openLessonControl(pair.lessonA)}
                          className="font-black text-text-main hover:text-primary hover:underline text-start cursor-pointer"
                        >
                          {pair.lessonA.studentName || pair.lessonA.groupName || pair.lessonA.title}
                        </button>
                        <span className="font-mono text-primary font-bold bg-primary-soft px-1.5 py-0.2 rounded text-[11px] border border-primary-border/30">
                          {pair.lessonA.time}
                        </span>
                      </div>

                      <span className="text-primary font-bold text-[11px]">
                        ⚡ {_t('يتعارض مع', 'conflicts with', 'kollidiert mit')}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openLessonControl(pair.lessonB)}
                          className="font-black text-text-main hover:text-primary hover:underline text-start cursor-pointer"
                        >
                          {pair.lessonB.studentName || pair.lessonB.groupName || pair.lessonB.title}
                        </button>
                        <span className="font-mono text-primary font-bold bg-primary-soft px-1.5 py-0.2 rounded text-[11px] border border-primary-border/30">
                          {pair.lessonB.time}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => openReschedule(pair.lessonB)}
                        className="h-9 px-3 py-1 text-[11px] font-bold bg-primary hover:bg-primary-hover text-white rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                        title={_t('تغيير موعد الحصة لحل التعارض', 'Reschedule to resolve conflict', 'Termin ändern')}
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                        <span>{_t('تغيير الموعد', 'Reschedule', 'Verschieben')}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* School Presence Block in Day View */}
          {(() => {
            const currentDayNum = parseLocalDate(selectedDate).getDay();
            const schoolSettings = getSchoolSettings(profile);
            const dayKey = String(currentDayNum);
            const presence = schoolSettings.presence[dayKey];
            
            if (!presence || !presence.active) return null;
            
            const periods = calculatePeriodsTimings(schoolSettings.periodSettings);
            const schedule = schoolSettings.schedule[dayKey] || [];
            const scheduledPeriods = periods
              .map(p => {
                const rec = schedule.find(s => s.periodNumber === p.periodNumber);
                const hasContent = Boolean(rec && (rec.subjectName || rec.className));
                return { period: p, record: rec, hasContent };
              })
              .filter(item => item.hasContent);

            return (
              <div className="p-2.5 sm:p-3 rounded-xl bg-primary-soft/30 border border-primary-border/40 space-y-2 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-5 h-5 text-primary shrink-0" />
                    <div>
                      <h4 className="text-xs font-black text-text-main">
                        {_t('فترة التواجد بالمدرسة', 'School Presence Block', 'Schulpräsenzzeit')}
                      </h4>
                      <p className="text-[10px] text-text-muted font-mono">
                        {presence.arrivalTime} ← {presence.departureTime}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10.5px] font-bold text-primary">
                    {_t('يوم عمل مدرسة', 'School Day', 'Schultag')}
                  </span>
                </div>

                {scheduledPeriods.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-primary-border/30">
                    <div className="text-[10px] font-black text-text-muted uppercase tracking-wider">
                      {_t('الحصص والنشاط المدرسي اليوم', 'Periods & School Activities Today', 'Tägliche Schulstunden')}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {scheduledPeriods.map(({ period: p, record: rec }) => (
                        <div 
                          key={p.periodNumber}
                          className="p-2 rounded-lg border flex items-center justify-between gap-2 text-[11px] bg-primary-soft/30 dark:bg-primary-soft/15 border-primary-border/40"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-4 h-4 rounded bg-primary-soft text-primary flex items-center justify-center font-black text-[9px]">
                              {p.periodNumber}
                            </span>
                            <div className="min-w-0">
                              <div className="font-bold text-text-main font-mono tracking-wider">
                                {p.startTime}-{p.endTime}
                              </div>
                              <div className="font-semibold text-text-muted truncate text-[10px]">
                                {rec?.className ? (
                                  <span>
                                    <strong className="font-black text-text-main text-[11px]">{rec.className}</strong>
                                    {rec.subjectName && (
                                      <span className="text-[9px] font-bold text-primary ms-1 uppercase">
                                        ({rec.subjectName})
                                      </span>
                                    )}
                                  </span>
                                ) : (
                                  rec?.subjectName
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {dayLessons.length === 0 ? (
            <div className="text-center py-10 space-y-2">
              <Clock className="w-8 h-8 text-text-muted/40 mx-auto" />
              <p className="text-xs font-bold text-text-muted">{t('schedule_no_lessons_day')}</p>
              <button
                onClick={() => setIsAddLessonModalOpen(true)}
                className="h-9 px-3 inline-flex items-center text-xs font-bold text-primary hover:underline cursor-pointer"
              >
                + {t('schedule_add_lesson_for')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-1.5 sm:gap-2 items-start">
              {dayLessons.map((lesson) => {
                const isCompleted = normTok21(lesson.status) === 'completed';
                const isCancelled = normTok21(lesson.status) === 'cancelled';
                const conflict = !isCompleted && !isCancelled && hasConflict(lesson.id);

                return (
                  <div
                    key={lesson.id}
                    className="flex items-start gap-2 sm:gap-3 relative group"
                  >
                    {/* Time Column on Timeline */}
                    <div
                      className={`w-11 sm:w-12 text-end text-xs font-black font-mono shrink-0 pt-2 ${
                        isCompleted ? 'text-text-muted' : 'text-primary'
                      }`}
                    >
                      <span className="block">{lesson.time}</span>
                    </div>

                    {/* Timeline Rail: Dot + Connecting Line */}
                    <div className="flex flex-col items-center shrink-0 self-stretch relative">
                      <div className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 z-10 mt-2 transition-all ${
                        conflict
                          ? 'border-primary bg-primary/20 ring-2 ring-primary/40 animate-bounce'
                          : isCompleted
                          ? 'border-surface-border bg-surface-hover ring-2 ring-surface-border'
                          : isCancelled
                          ? 'border-text-muted bg-surface-hover ring-2 ring-surface-border'
                          : 'border-primary bg-primary/20 ring-2 ring-primary/20'
                      }`} />
                      <div className="w-0.5 bg-surface-border flex-1 -mt-0.5 min-h-[24px] group-last:hidden" />
                    </div>

                    {/* Compact Session Card (72-80px Height) */}
                    <div 
                      onTouchStart={(e) => handleCardTouchStart(e, lesson.id)}
                      onTouchEnd={(e) => handleCardTouchEnd(e, lesson.id)}
                      className={`flex-1 min-w-0 border rounded-xl p-2 sm:p-2.5 transition-all shadow-2xs ${
                      conflict
                        ? 'border-primary/40 bg-primary-soft/30'
                        : isCompleted
                        ? 'bg-surface-hover/50 border-surface-border'
                        : isCancelled
                        ? 'bg-surface-hover/30 border-surface-border opacity-70'
                        : 'bg-surface hover:bg-surface-hover/60 border-surface-border hover:border-primary/40'
                    }`}>
                      <div className="space-y-1.5">
                        {/* Row 1: Student/Group Name + Actions */}
                        <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 min-w-0">
                          <div
                            onClick={() => openLessonControl(lesson)}
                            className="min-w-0 w-full cursor-pointer"
                          >
                            <div className="flex items-baseline gap-1.5 min-w-0">
                              <h4
                                dir="auto"
                                title={groups.find(g => g.id === lesson.groupId)?.name || lesson.studentName || lesson.groupName || lesson.title}
                                className={`text-sm sm:text-[15px] font-black line-clamp-2 break-words text-start transition-colors ${
                                isCompleted
                                  ? 'text-text-muted'
                                  : isCancelled
                                  ? 'line-through text-text-muted'
                                  : 'text-text-main group-hover:text-primary'
                              }`}>
                                {groups.find(g => g.id === lesson.groupId)?.name || lesson.studentName || lesson.groupName || lesson.title}
                              </h4>
                              {lesson.groupId && groups.find(g => g.id === lesson.groupId) && lesson.studentName && lesson.studentName !== groups.find(g => g.id === lesson.groupId)?.name && (
                                <span className="text-xs text-text-muted truncate shrink-0">
                                  ({lesson.studentName})
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Action Buttons (Quiet Calm Theme Colors) */}
                          <div className="flex flex-nowrap items-center justify-end gap-0 ms-auto w-full">
                            <button
                              type="button"
                              onClick={(e) => handleOpenCall(e, lesson)}
                              title={_t('اتصال بولي الأمر', 'Call Parent', 'Elternteil anrufen')}
                              className="w-7 h-7 shrink-0 flex items-center justify-center text-text-muted hover:text-primary hover:bg-primary-soft rounded-lg transition-all cursor-pointer"
                              aria-label="Call Parent"
                            >
                              <Phone className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={(e) => handleOpenWhatsApp(e, lesson)}
                              title={
                                (() => {
                                  const targetGroup = lesson.groupId ? (groups.find(g => g.id === lesson.groupId) || groups.find(g => g.name && g.name.trim().toLowerCase() === lesson.groupId.trim().toLowerCase())) : undefined;
                                  const groupSts = targetGroup ? students.filter(s => !isGone21(s) && !isArchived21(s) && s.groupId === targetGroup.id) : [];
                                  return groupSts.length > 1 ? _t('فتح مجموعة الواتساب / اختيار ولي الأمر', 'Open WhatsApp Group / Select Parent', 'WhatsApp-Gruppe / Elternteil auswählen') : _t('إرسال واتساب لولي الأمر', 'Send WhatsApp to Parent', 'WhatsApp an Eltern senden');
                                })()
                              }
                              className="w-7 h-7 shrink-0 flex items-center justify-center text-text-muted hover:text-primary hover:bg-primary-soft rounded-lg transition-all cursor-pointer"
                              aria-label="Open WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </button>

                            {(() => {
                              const targetGroup = lesson.groupId ? (groups.find(g => g.id === lesson.groupId) || groups.find(g => g.name && g.name.trim().toLowerCase() === lesson.groupId.trim().toLowerCase())) : undefined;
                              const groupSts = targetGroup ? students.filter(s => !isGone21(s) && !isArchived21(s) && s.groupId === targetGroup.id) : [];
                              if (groupSts.length > 1) {
                                return (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setQueueLesson(lesson);
                                    }}
                                    title={_t(`طابور إرسال الواتساب السريع (${groupSts.length} طلاب)`, `WhatsApp Dispatch Queue (${groupSts.length} students)`, `WhatsApp-Warteschlange (${groupSts.length} Schüler)`)}
                                    className="w-7 h-7 shrink-0 flex items-center justify-center text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg transition-all cursor-pointer"
                                    aria-label="WhatsApp Queue"
                                  >
                                    <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                  </button>
                                );
                              }
                              return null;
                            })()}

                            <button
                              type="button"
                              onClick={() => setReminderLesson(lesson)}
                              title="إرسال تذكير الحصة"
                              className="w-7 h-7 shrink-0 flex items-center justify-center text-primary hover:text-primary-hover hover:bg-primary-soft/80 rounded-lg transition-all cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => openReschedule(lesson)}
                              title="إعادة جدولة الحصة"
                              className="w-7 h-7 shrink-0 flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-hover rounded-lg transition-all cursor-pointer"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => setLessonToDelete(lesson)}
                              title="حذف الحصة"
                              className="w-7 h-7 shrink-0 flex items-center justify-center text-text-muted hover:text-primary hover:bg-primary-soft rounded-lg transition-all cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Row 2: Badges & Details (Group, Location, Grade, Session, Recurrence, Status) */}
                        <div
                          onClick={() => openLessonControl(lesson)}
                          className="flex items-center gap-1.5 text-xs text-text-muted font-medium cursor-pointer flex-wrap"
                        >
                          {/* Group / Private Badge */}
                          {lesson.groupId && groups.find(g => g.id === lesson.groupId) && (
                            <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-primary-soft text-primary border border-primary-border shrink-0">
                              {_t('مجموعة', 'Group', 'Gruppe')}
                            </span>
                          )}

                          {/* Location Badge */}
                          {/* P21 (fifth-pass): N22's shared helper — a lesson mistyped
                              'online' for an offline group showed a Zoom
                              "missing/needs update" warning on an in-person lesson. */}
                          {isEffectivelyOnlineLesson(lesson, lesson.groupId ? groups.find(g => g.id === lesson.groupId) : null) ? (() => {
                            const lessonGroup = lesson.groupId ? groups.find(g => g.id === lesson.groupId) : null;
                            const zoomStatus = resolveCanonicalZoomLinkStatus({
                              group: lessonGroup,
                              lesson,
                              groupWeeklySessions
                            });
                            const showSlotWarn =
                              normTok21(zoomStatus.status) === 'needs_update' || normTok21(zoomStatus.status) === 'error';
                            return (
                              <span
                                className={`text-[9.5px] sm:text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1 shrink-0 border ${
                                  normTok21(zoomStatus.status) === 'error'
                                    ? 'text-rose-700 dark:text-rose-300 bg-rose-500/10 border-rose-500/30'
                                    : normTok21(zoomStatus.status) === 'needs_update'
                                    ? 'text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/30'
                                    : 'text-primary bg-primary-soft dark:bg-primary-soft/80 border-primary-border/60'
                                }`}
                                title={
                                  normTok21(zoomStatus.status) === 'error'
                                    ? _t('خطأ في مزامنة Zoom لهذه الحصة', 'Zoom sync error for this slot', 'Zoom-Synchronisierungsfehler für diesen Termin')
                                    : normTok21(zoomStatus.status) === 'needs_update'
                                    ? _t('اجتماع Zoom لهذه الحصة يحتاج تحديث', 'Zoom meeting needs update for this slot', 'Zoom-Meeting für diesen Termin muss aktualisiert werden')
                                    : undefined
                                }
                              >
                                {showSlotWarn ? <AlertTriangle className="w-3 h-3" /> : <Video className="w-3 h-3" />}
                                <span>
                                  {normTok21(zoomStatus.status) === 'error'
                                    ? _t('خطأ Zoom', 'Zoom Error', 'Zoom-Fehler')
                                    : normTok21(zoomStatus.status) === 'needs_update'
                                    ? _t('تحديث Zoom', 'Update Zoom', 'Zoom aktualisieren')
                                    : t('next_action_online')}
                                </span>
                              </span>
                            );
                          })() : (
                            <span className="text-[9.5px] sm:text-[10px] font-bold text-primary bg-primary-soft dark:bg-primary-soft/80 border border-primary-border/60 px-2 py-0.5 rounded-md flex items-center gap-1 shrink-0">
                              <MapPin className="w-3 h-3" />
                              <span>{t('next_action_offline')}</span>
                            </span>
                          )}

                          {/* Grade */}
                          {lesson.grade && (
                            <>
                              <span className="text-text-muted/40 text-[10px]">•</span>
                              <span className="text-[11px] font-semibold text-text-main">{lesson.grade}</span>
                            </>
                          )}

                          {/* Session Progress */}
                          {(money21(lesson.totalSessionsInPackage) > 1) ? (
                            <>
                              <span className="text-text-muted/40 text-[10px]">•</span>
                              <span className="text-[11px] font-bold text-primary">
                                Session {money21(lesson.sessionNumber) || 1}/{money21(lesson.totalSessionsInPackage)}
                              </span>
                            </>
                          ) : null}

                          {/* Recurrence Badge */}
                          <span className="text-text-muted/40 text-[10px]">•</span>
                          {(() => {
                            const grp = groups.find(g => g.id === lesson.groupId);
                            const rec = lesson.scheduleRecurrence || grp?.scheduleRecurrence || 'weekly';
                            const isBiweeklyA = rec === 'biweekly_a';
                            const isBiweeklyB = rec === 'biweekly_b';
                            return (
                              <span className={`text-[11px] font-semibold flex items-center gap-1 ${
                                isBiweeklyA 
                                  ? 'text-primary font-bold' 
                                  : isBiweeklyB 
                                    ? 'text-primary font-bold' 
                                    : 'text-text-muted'
                              }`}>
                                {isBiweeklyA && <span className="text-[10px]">🅰️</span>}
                                {isBiweeklyB && <span className="text-[10px]">🅱️</span>}
                                {!isBiweeklyA && !isBiweeklyB && <Repeat className="w-2.5 h-2.5 opacity-60" />}
                                <span>{getRecurrenceLabel(rec, language)}</span>
                              </span>
                            );
                          })()}

                          {/* Status Badges */}
                          {isCompleted && (
                            <span className="text-[9px] font-bold uppercase bg-surface-border text-text-muted px-1.5 py-0.5 rounded-md flex items-center gap-0.5 shrink-0">
                              <CheckCircle2 className="w-2.5 h-2.5 text-text-muted" />
                              {t('status_completed')}
                            </span>
                          )}

                          {isCancelled && (
                            <span className="text-[9px] font-bold uppercase bg-surface-hover text-text-muted px-1.5 py-0.5 rounded-md shrink-0">
                              {t('status_cancelled')}
                            </span>
                          )}

                          {conflict && (
                            <span className="text-[9px] font-bold uppercase bg-primary text-white px-1.5 py-0.5 rounded-md shrink-0 flex items-center gap-1">
                              <AlertTriangle className="w-2.5 h-2.5" />
                              {t('schedule_conflict')}
                            </span>
                          )}
                        </div>

                        {/* Conflict Detail Notification Box on Card */}
                        {conflict && (() => {
                          const conflictingLessons = getConflictingLessonsForLesson(lesson);
                          if (conflictingLessons.length === 0) return null;
                          return (
                            <div 
                              onClick={(e) => e.stopPropagation()}
                              className="bg-primary-soft border border-primary-border/40 rounded-lg p-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <AlertTriangle className="w-3.5 h-3.5 text-primary shrink-0" />
                                <div className="text-[11px] text-text-main truncate">
                                  <span className="font-bold">{_t('يتعارض مع:', 'Conflicts with:', 'Konflikt mit:')}</span>{' '}
                                  {conflictingLessons.map((cl, i) => (
                                    <span key={cl.id}>
                                      {i > 0 && '، '}
                                      <strong className="font-black underline cursor-pointer text-primary" onClick={() => openLessonControl(cl)}>
                                        {cl.studentName || cl.groupName || cl.title}
                                      </strong> ({cl.time})
                                    </span>
                                  ))}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => openReschedule(lesson)}
                                className="px-3 h-9 text-[11px] font-bold bg-primary hover:bg-primary-hover text-white rounded-md transition-colors shrink-0 cursor-pointer"
                              >
                                {_t('حل التعارض', 'Resolve', 'Beheben')}
                              </button>
                            </div>
                          );
                        })()}

                        {/* Row 3: Custom Notes or Specific Topic (ONLY if distinct notes exist) */}
                        {(() => {
                          const targetGroupName = groups.find(g => g.id === lesson.groupId)?.name || lesson.groupName;
                          const hasCustomNote = lesson.notes && 
                            lesson.notes.trim() !== '' && 
                            lesson.notes.trim() !== targetGroupName && 
                            lesson.notes.trim() !== lesson.title;
                          if (!hasCustomNote) return null;
                          return (
                            <div
                              onClick={() => openLessonControl(lesson)}
                              className="cursor-pointer text-[11px] text-text-muted font-normal leading-tight pt-0.5 truncate"
                            >
                              📝 {lesson.notes}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Add Lesson Button at Bottom of Day List */}
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setIsAddLessonModalOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:text-primary-hover hover:bg-primary-soft/60 px-4 h-9 rounded-xl transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('schedule_add_lesson_for')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. WEEK VIEW */}
      {calendarView === 'week' && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 md:grid-cols-7 gap-1.5 sm:gap-2">
            {weekDays.map((day) => (
              <div
                key={day.dateStr}
                className={`bg-surface border rounded-lg p-2 sm:p-2.5 shadow-2xs space-y-1.5 transition-all ${
                  day.isToday
                    ? 'border-primary dark:border-primary ring-2 ring-primary dark:ring-primary'
                    : 'border-surface-border/90 dark:border-surface-border'
                }`}
              >
                <div className="flex items-center justify-between border-b border-surface-border pb-1.5">
                  <div>
                    <span className="text-[11px] font-black text-text-muted uppercase block">
                      {day.dayName}
                    </span>
                    <span className={`text-sm font-black font-mono ${day.isToday ? 'text-primary' : 'text-text-main'}`}>
                      <span dir="ltr" className="inline-flex items-baseline gap-1"><span>{day.dayNumber}.</span><span dir="auto" className="font-sans">{day.monthName}</span></span>
                    </span>
                  </div>

                  <span className="text-[10px] font-extrabold bg-surface-hover text-text-main px-2 py-0.5 rounded-full border border-surface-border">
                    {day.lessons.length}
                  </span>
                </div>

                {/* School Presence Block inside weekly cell */}
                {(() => {
                  const dayNum = parseLocalDate(day.dateStr).getDay();
                  const schoolSettings = getSchoolSettings(profile);
                  const dayKey = String(dayNum);
                  const presence = schoolSettings.presence[dayKey];
                  if (!presence || !presence.active) return null;
                  
                  const schedule = schoolSettings.schedule[dayKey] || [];
                  const activePeriodsCount = schedule.filter(s => s.subjectName || s.className).length;

                  return (
                    <div className="p-1.5 rounded-lg bg-primary-soft/50 border border-primary-border/40 text-[10px] space-y-1">
                      <div className="flex items-center justify-between font-black text-primary">
                        <span className="flex items-center gap-1 font-bold">
                          <BookOpen className="w-3 h-3 shrink-0" />
                          <span>{_t('مدرسة', 'School', 'Schule')}</span>
                        </span>
                        <span className="text-[9px] font-mono shrink-0">{presence.arrivalTime}-{presence.departureTime}</span>
                      </div>
                      {activePeriodsCount > 0 && (
                        <div className="text-[9px] text-text-muted font-bold">
                          🏫 {activePeriodsCount} {_t('حصص', 'periods', 'Stunden')}
                        </div>
                      )}
                    </div>
                  );
                })() || null}

                <div className="space-y-1 min-h-[64px]">
                  {day.lessons.length === 0 ? (
                    <p className="text-[10px] text-text-muted text-center py-4 font-semibold">
                      {t('schedule_no_lessons')}
                    </p>
                  ) : (
                    day.lessons.map((l) => {
                      const conflict = hasConflict(l.id);
                      return (
                        <div
                          key={l.id}
                          onClick={() => openLessonControl(l)}
                          className={`p-2 h-9 rounded-lg border text-xs cursor-pointer transition-all hover:scale-[1.02] ${
                            conflict
                              ? 'bg-primary-soft border-primary-border/60 text-primary'
                              // P21 (fifth-pass): dead ternary removed — both
                              // branches were the identical class string.
                              : 'bg-primary-soft border-primary-border text-primary'
                          }`}
                        >
                          <div className="flex items-center justify-between font-mono font-bold text-[10px]">
                            <span>{l.time}</span>
                            {conflict ? (
                              <span className="inline-flex items-center gap-0.5 text-primary text-[9px] font-black uppercase">
                                <AlertTriangle className="w-2.5 h-2.5" />
                                <span>{t('schedule_conflict')}</span>
                              </span>
                            ) : (
                              <span className="uppercase text-[9px] font-black">{l.type}</span>
                            )}
                          </div>
                          <p className="font-bold text-[11px] truncate mt-0.5">{l.title}</p>
                        </div>
                      );
                    })
                  )}
                </div>

                <button
                  onClick={() => {
                    setSelectedDate(day.dateStr);
                    setIsAddLessonModalOpen(true);
                  }}
                  className="w-full text-xs font-bold text-text-muted hover:text-primary bg-surface-hover hover:bg-primary-soft h-9 p-1.5 rounded-xl border border-dashed border-surface-border transition-all cursor-pointer text-center"
                >
                  + {t('add')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. MONTH VIEW */}
      {calendarView === 'month' && (
        <div className="bg-surface border border-surface-border rounded-lg p-1.5 sm:p-3 shadow-2xs space-y-2">
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-black text-text-muted/70 uppercase tracking-wider border-b border-surface-border pb-2">
            <span>Mon</span>
            <span>Tue</span>
            <span>Wed</span>
            <span>Thu</span>
            <span>Fri</span>
            <span>Sat</span>
            <span>Sun</span>
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {monthData.gridDays.map((cell, index) => {
              if (!cell) {
                return <div key={`empty_${index}`} className="min-h-[52px] bg-surface-hover/30 rounded-xl" />;
              }

              const isSelected = cell.dateStr === selectedDate;

              return (
                <div
                  key={cell.dateStr}
                  onClick={() => {
                    setSelectedDate(cell.dateStr);
                    setCalendarView('day');
                  }}
                  className={`min-h-[52px] p-1 sm:p-1.5 rounded-xl border transition-all cursor-pointer active:scale-95 active:bg-surface-hover flex flex-col justify-between ${
                    cell.hasConflict
                      ? 'border-primary/50 bg-primary-soft/40'
                      : cell.isToday
                      ? 'bg-primary-soft border-primary font-bold'
                      : isSelected
                      ? 'bg-primary-soft border-primary-border'
                      : 'bg-surface border-surface-border hover:border-primary'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-mono font-bold ${cell.isToday ? 'text-primary font-black' : 'text-text-main'}`}>
                      {cell.dayNumber}
                    </span>

                    {cell.lessons.length > 0 && (
                      <span className={`text-[9px] font-black px-1 py-0.2 min-w-[18px] justify-center rounded-full flex items-center gap-0.5 shrink-0 ${
                        cell.hasConflict ? 'bg-primary text-white animate-pulse' : 'bg-primary text-white'
                      }`}>
                        {cell.hasConflict && <AlertTriangle className="w-2.5 h-2.5" />}
                        <span>{cell.lessons.length}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 flex-wrap mt-1">
                    {cell.lessons.slice(0, 3).map((l) => (
                      <span
                        key={l.id}
                        className="w-2 h-2 rounded-full bg-primary"
                        title={`${l.time} - ${l.title}`}
                      />
                    ))}
                    {cell.lessons.length > 3 && (
                      <span className="text-[8px] font-bold text-text-muted/70">+{cell.lessons.length - 3}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* RESCHEDULE MODAL */}
      {rescheduleLesson && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 pb-0">
          <div className="bg-surface border border-surface-border rounded-t-[28px] sm:rounded-xl pb-safe-bottom sm:pb-0 mb-0 px-5 pb-5 pt-2 sm:p-5 max-w-sm w-full max-h-[92dvh] overflow-y-auto overscroll-contain shadow-2xl space-y-4 font-sans">
        <div data-sheet-handle className="w-12 h-1.5 bg-surface-border rounded-full mx-auto mt-1 mb-1 sm:hidden shrink-0" />
            <div className="flex items-center justify-between border-b border-surface-border pb-3">
              <h3 className="text-sm font-black text-text-main flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-primary" />
                <span>{t('schedule_reschedule')}</span>
              </h3>
              <button
                onClick={() => setRescheduleLesson(null)}
                aria-label={t('close')}
                className="min-h-[44px] min-w-[44px] p-2 flex items-center justify-center hover:bg-surface-hover rounded-lg text-text-muted/70 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-surface-hover/60 p-3 rounded-lg border border-surface-border/80 dark:border-surface-border-soft/80 space-y-1">
              <span className="text-[10px] font-bold text-text-muted/70 uppercase">{rescheduleLesson.title}</span>
              <p className="text-[11px] text-text-muted">{rescheduleLesson.date} • {rescheduleLesson.time}</p>
            </div>

            {rescheduleSuccess && (
              <div className="bg-primary-soft text-primary text-xs font-bold p-3 rounded-lg flex items-center gap-2">
                <Check className="w-4 h-4 text-primary" />
                <span>{rescheduleSuccess}</span>
              </div>
            )}

            {rescheduleZoomWarning && (
              <div className="bg-amber-500/10 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 text-xs font-bold p-3 rounded-xl border border-amber-500/30 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>{rescheduleZoomWarning}</span>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-text-main block mb-1">
                  {t('schedule_new_date')}
                </label>
                <input
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full bg-surface-hover text-text-main text-xs font-mono font-bold p-2.5 h-9 rounded-xl border border-surface-border dark:border-surface-border-soft focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-text-main block mb-1">
                  {t('schedule_new_time')}
                </label>
                <input
                  type="time"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="w-full bg-surface-hover text-text-main text-xs font-mono font-bold p-2.5 h-9 rounded-xl border border-surface-border dark:border-surface-border-soft focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              {(() => {
                const conflictingWith = rescheduleConflict;
                if (!conflictingWith) return null;
                return (
                  <div className="bg-amber-500/10 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 text-xs font-bold p-3 rounded-xl border border-amber-500/30 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-black">{t('schedule_conflict_alert')}</p>
                      <p className="text-[11px] font-normal text-amber-800 dark:text-amber-300">
                        {_t('يتعارض مع حصة:', 'Conflicts with session:', 'Kollidiert mit:')}{' '}
                        <strong className="font-bold underline">{conflictingWith.studentName || conflictingWith.groupName || conflictingWith.title}</strong> ({conflictingWith.time})
                      </p>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setRescheduleLesson(null)}
                className="px-4 py-2 h-9 min-w-11 inline-flex items-center justify-center text-xs font-bold text-text-muted hover:text-text-main hover:bg-surface-hover rounded-xl cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                onClick={handleSaveReschedule}
                disabled={!!rescheduleConflict}
                className={`px-4 py-2 h-9 flex-1 inline-flex items-center justify-center text-xs font-bold rounded-xl transition-all shadow-xs ${rescheduleConflict ? 'bg-surface-border text-text-muted cursor-not-allowed' : 'bg-primary hover:bg-primary-hover text-white cursor-pointer active:scale-95'}`}
              >
                {t('save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* START LESSON NOW MODAL */}
      {showStartLessonNowModal && (
        <StartLessonNowModal onClose={() => setShowStartLessonNowModal(false)} />
      )}

      {/* LESSON REMINDER MODAL */}
      {reminderLesson && (
        <LessonReminderModal
          lesson={reminderLesson}
          onClose={() => setReminderLesson(null)}
        />
      )}

      {/* EXPORT MONTHLY CALENDAR MODAL */}
      {isExportMonthlyModalOpen && (
        <ExportMonthlyCalendarModal onClose={() => setIsExportMonthlyModalOpen(false)} />
      )}

      {/* DELETE SESSION CONFIRMATION MODAL */}
      {lessonToDelete && (
        <DeleteSessionConfirmModal
          lesson={lessonToDelete}
          onClose={() => setLessonToDelete(null)}
        />
      )}

      {/* GROUP PROFILE MODAL */}
      {selectedGroupForModal && (
        <GroupProfileModal
          group={selectedGroupForModal}
          onClose={() => setSelectedGroupForModal(null)}
        />
      )}

      {/* SELECT PARENT CALL/WHATSAPP MODAL */}
      <SelectParentCallModal
        isOpen={selectParentModalData.isOpen}
        onClose={() => setSelectParentModalData({ isOpen: false, title: '', students: [] })}
        title={selectParentModalData.title}
        students={selectParentModalData.students}
        _t={_t}
        onStartWhatsAppQueue={() => setQueueLesson(selectParentModalData.lesson || null)}
      />

      {/* WHATSAPP DISPATCH QUEUE MODAL */}
      {queueLesson && (
        <WhatsAppDispatchQueueModal
          isOpen={Boolean(queueLesson)}
          onClose={() => setQueueLesson(null)}
          lesson={queueLesson}
        />
      )}
    </div>
  );
};
