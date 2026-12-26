import { isPendingStatus, isGroupPerLesson, calculateSequentialSessionNumber, getLessonSessionNumber, getLessonCycleDisplay, pickAuthoritativeLesson, normalizeTime, isEffectivelyOnlineLesson, isEffectivelyOfflineLesson } from "../utils/lessonUtils";
import { getStudentCyclePricing } from "../utils/paymentUtils";
import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { Lesson, Group, Student, LessonReport, AttendanceStatus, PaymentStatus } from '../types';
import { formatLocalDate, parseLocalDate, normalizeDateToISO } from '../utils/timeUtils';
import { getGroupScheduleSlots, getDayNumber, isStudentMatchingLessonWeek, isDateMatchingGroupRecurrence } from '../utils/scheduleUtils';
import { getLessonsForDate } from '../utils/dailyLessonUtils';
import { storage } from '../services/storageService';
import { 
  CheckCircle2, Clock, PlayCircle, ChevronRight, ChevronDown, ChevronUp, AlertCircle, XCircle, X, Video, MapPin, Users, Check, MessageCircle, Phone, User, Send
} from 'lucide-react';
import { buildWhatsAppUrl, openWhatsAppUrl, buildWhatsAppGroupUrl, resolveGroupInviteLink, resolveStudentWhatsAppContact, cleanPhoneNumberForTel, formatWhatsAppPhone } from '../utils/phoneUtils';
import { motion, AnimatePresence } from 'motion/react';
import { GroupProfileModal } from './GroupProfileModal';
import { SelectParentCallModal } from './SelectParentCallModal';
import { LessonReminderModal } from './LessonReminderModal';
import { MorningConfirmButton } from './MorningConfirmButton';
import { resolveCanonicalZoomLinkStatus } from '../services/zoomSessionStandardizer';
import { buildOfflineMapsUrl } from '../utils/timelineCardUtils';

const getLessonEndTime = (timeStr: string, durationMinutes: number = 60): string => {
  if (!timeStr) return '';
  const [h, m] = timeStr.split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return '';
  const total = h * 60 + m + (durationMinutes || 60);
  const endH = Math.floor(total / 60) % 24;
  const endM = total % 60;
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
};

export function resolveOfflineLessonDisplayLocation(
  lesson: Partial<Lesson>,
  group?: Partial<Group> | null,
  fallbackText: string = 'Offline'
): string {
  const isGeneric = (val?: string) => {
    if (!val) return true;
    const t = val.trim().toLowerCase();
    return t === '' || t === 'home' || t === 'center' || t === 'offline';
  };
  if (lesson.location && !isGeneric(lesson.location)) {
    return lesson.location.trim();
  }
  if (lesson.locationAddress && !isGeneric(lesson.locationAddress)) {
    return lesson.locationAddress.trim();
  }
  if (group?.address && !isGeneric(group.address)) {
    return group.address.trim();
  }
  if (lesson.location && lesson.location.trim()) {
    return lesson.location.trim();
  }
  return fallbackText;
}

export function getEffectiveStudentsForLesson(
  targetLesson: Partial<Lesson>,
  groups: Group[],
  students: Student[]
): Student[] {
  const targetGroup = targetLesson.groupId
    ? (groups.find(g => g.id === targetLesson.groupId) || groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupId!.trim().toLowerCase()))
    : (targetLesson.groupName ? groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupName!.trim().toLowerCase()) : undefined);

  const groupSts = targetGroup
    ? students.filter(s => !s.deleted && s.status !== 'archived' && s.groupId === targetGroup.id)
    : [];

  const targetStudent = students.find(s =>
    !s.deleted && s.status !== 'archived' && (
      (targetLesson.studentId && s.id === targetLesson.studentId) ||
      (targetLesson.studentName && s.name.trim().toLowerCase() === targetLesson.studentName.trim().toLowerCase())
    )
  );

  return groupSts.length > 0 ? groupSts : (targetStudent ? [targetStudent] : []);
}

export function getValidStudentContactsForLesson(
  targetLesson: Partial<Lesson>,
  groups: Group[],
  students: Student[]
): Student[] {
  return getEffectiveStudentsForLesson(targetLesson, groups, students).filter(st => {
    const raw = (st.studentPhone || st.studentUsername || '').trim();
    if (!raw || raw === '-' || raw === '—') return false;
    return Boolean(formatWhatsAppPhone(raw));
  });
}

export const TodaysProgressTimeline: React.FC = () => {
  const { lessons, getFullLessonsSnapshot, groups, students, groupWeeklySessions, profile, openLessonControl, saveLessonReport, cancelLesson, dismissedDashboardLessonIds, dismissLessonFromDashboard, t, _t, language, triggerToast } = useApp();
  const [now, setNow] = useState(new Date());
  const [isPastPendingExpanded, setIsPastPendingExpanded] = useState(false);
  const [showAllPastPending, setShowAllPastPending] = useState(false);
  const [showFinished, setShowFinished] = useState(false);
  const [selectedGroupForModal, setSelectedGroupForModal] = useState<Group | null>(null);
  // Boody: «اعرض الحصص اللي خلصت» opens home + this dropdown.
  useEffect(() => {
    const openFinished = () => setShowFinished(true);
    const onPending = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.tab === 'home' && d?.sub === 'finished-lessons') openFinished();
    };
    window.addEventListener('gluck-pending-sub', onPending);
    try {
      const raw = sessionStorage.getItem('gluck_pending_sub');
      const d = raw ? JSON.parse(raw) : null;
      if (d?.tab === 'home' && d?.sub === 'finished-lessons' && Date.now() - (d.at || 0) < 60000) openFinished();
    } catch {}
    return () => window.removeEventListener('gluck-pending-sub', onPending);
  }, []);
  const [reminderModalLesson, setReminderModalLesson] = useState<Lesson | null>(null);
  const [expandedLessonIds, setExpandedLessonIds] = useState<string[]>([]);
  const [collapsedLessonIds, setCollapsedLessonIds] = useState<string[]>([]);
  // Outside quick actions confirm in-app: window.confirm can be swallowed
  // in the Android WebView, which made the Home X look dead (2026-12-08).
  const [pendingQuickAction, setPendingQuickAction] = useState<{ type: 'complete' | 'cancel'; lesson: Lesson } | null>(null);
  const [touchStartPos, setTouchStartPos] = useState<{ x: number; y: number; id: string } | null>(null);
  const [selectParentModalData, setSelectParentModalData] = useState<{
    isOpen: boolean;
    title: string;
    students: Student[];
    contactMode?: 'parent' | 'student';
  }>({
    isOpen: false,
    title: '',
    students: [],
    contactMode: 'parent',
  });

  const isLessonExpanded = (lessonId: string, isLiveActive: boolean) => {
    if (collapsedLessonIds.includes(lessonId)) return false;
    if (expandedLessonIds.includes(lessonId)) return true;
    return isLiveActive;
  };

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

    // Detect horizontal swipe gesture (horizontal delta > 35px & vertical delta < 45px)
    if (Math.abs(deltaX) > 35 && Math.abs(deltaY) < 45) {
      if (deltaX > 35) {
        // Swipe Right -> Expand Card!
        setCollapsedLessonIds(prev => prev.filter(id => id !== lessonId));
        setExpandedLessonIds(prev => prev.includes(lessonId) ? prev : [...prev, lessonId]);
      } else if (deltaX < -35) {
        // Swipe Left -> Collapse Card!
        setExpandedLessonIds(prev => prev.filter(id => id !== lessonId));
        setCollapsedLessonIds(prev => prev.includes(lessonId) ? prev : [...prev, lessonId]);
      }
    }

    setTouchStartPos(null);
  };

  const handleQuickCompleteLesson = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    // BUG-08/I2 fix: quick-complete writes a real report — confirm first
    // (in-app; window.confirm can be swallowed on Android).
    setPendingQuickAction({ type: 'complete', lesson: targetLesson });
  };

  const executeQuickCompleteLesson = (targetLesson: Lesson) => {
    const targetGroup = targetLesson.groupId
      ? (groups.find(g => g.id === targetLesson.groupId) || groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupId.trim().toLowerCase()))
      : (targetLesson.groupName ? groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupName!.trim().toLowerCase()) : undefined);

    const targetStudent = students.find(s =>
      !s.deleted && s.status !== 'archived' && (
        (targetLesson.studentId && s.id === targetLesson.studentId) ||
        (targetLesson.studentName && s.name.trim().toLowerCase() === targetLesson.studentName.trim().toLowerCase())
      )
    );

    const groupSts = targetGroup
      ? students.filter(s => !s.deleted && s.status !== 'archived' && s.groupId === targetGroup.id)
      : [];
    const matchingWeekGroupSts = groupSts.filter(s => !targetLesson.date || isStudentMatchingLessonWeek(s.scheduleRecurrence, targetLesson.date));
    const activeLessonStudents = targetGroup
      ? (matchingWeekGroupSts.length > 0 ? matchingWeekGroupSts : groupSts)
      : (targetStudent ? [targetStudent] : []);

    const studentAttendanceMap: Record<string, AttendanceStatus> = { ...(targetLesson.report?.studentAttendance || {}) };
    const studentHomeworkDoneMap: Record<string, 'yes' | 'no' | 'none'> = { ...(targetLesson.report?.studentHomeworkDone || {}) };
    const studentDictationGradeMap: Record<string, number> = { ...(targetLesson.report?.studentDictationGrade || {}) };
    const studentExamGradeMap: Record<string, number> = { ...(targetLesson.report?.studentExamGrade || {}) };
    const studentNotesMap: Record<string, string> = { ...(targetLesson.report?.studentNotes || {}) };
    const studentPaymentsMap: Record<string, { status: PaymentStatus; amount: number }> = {};

    activeLessonStudents.forEach(st => {
      if (!studentAttendanceMap[st.id]) {
        studentAttendanceMap[st.id] = 'present';
      }
      studentHomeworkDoneMap[st.id] = 'none';
      // BUG-08 fix: NEVER write fake grades. An ungraded student stays
      // ungraded (no dictation/exam key) instead of getting a -1.
      if (studentNotesMap[st.id] === undefined) {
        studentNotesMap[st.id] = '';
      }
      const existingPay = (targetLesson.studentPayments as any)?.[st.id] || (targetLesson.report?.studentPayments as any)?.[st.id];
      if (existingPay) {
        studentPaymentsMap[st.id] = {
          status: existingPay?.paymentStatus || existingPay?.status || 'pending',
          amount: existingPay?.amountPaid ?? existingPay?.amount ?? 0
        };
      } else if (
        isEffectivelyOfflineLesson(targetLesson, targetGroup) &&
        studentAttendanceMap[st.id] !== 'absent'
      ) {
        // Offline auto-paid: quick-complete must not stamp a system
        // 'pending' entry that blocks the rule in Finance (2026-12-09).
        const fee = getStudentCyclePricing(st, targetGroup).pricePerSession || 0;
        if (fee > 0) studentPaymentsMap[st.id] = { status: 'paid', amount: fee };
      }
    });

    const isPerLessonGroup = Boolean(
      isGroupPerLesson(targetGroup) ||
      (targetStudent && (targetStudent.paymentPlan === 'per_lesson' || targetStudent.bundleSize === 1)) ||
      targetLesson.totalSessionsInPackage === 1
    );
    const cycleTotalSessions = isPerLessonGroup
      ? 1
      : ((targetGroup?.sessionCount && targetGroup.sessionCount > 1)
          ? targetGroup.sessionCount
          : (targetLesson.totalSessionsInPackage && targetLesson.totalSessionsInPackage > 1 ? targetLesson.totalSessionsInPackage : 4));

    // UNIFIED numbering (2026-12-11): show the STORED session number.
    const finalSessionNumber = isPerLessonGroup
      ? 1
      : getLessonSessionNumber(targetLesson, getFullLessonsSnapshot(), {
        group: targetGroup,
        student: targetStudent,
        students
      });

    // BUG-08 fix: leave empty fields empty. The spread above keeps whatever
    // the partial report already had; nothing here invents a homework
    // title/description, a "previous homework", or teacher notes. Only the
    // honest "no homework assigned" state ('none') is recorded.
    const reportData: LessonReport = {
      ...(targetLesson.report || {}),
      attendanceStatus: 'present',
      studentAttendance: studentAttendanceMap,
      homeworkStatus: 'none' as any,
      arabicHomeworkOption: 'none',
      studentHomeworkDone: studentHomeworkDoneMap,
      studentDictationGrade: studentDictationGradeMap,
      studentExamGrade: studentExamGradeMap,
      studentNotes: studentNotesMap,
      paymentStatus: Object.keys(studentPaymentsMap).length > 0
        ? (Object.values(studentPaymentsMap).every(sp => sp.status === 'paid')
            ? 'paid'
            : Object.values(studentPaymentsMap).some(sp => sp.status === 'paid') ? 'partial' : 'pending')
        : (targetLesson.paymentStatus || 'pending'),
      amountPaid: Object.keys(studentPaymentsMap).length > 0
        ? Object.values(studentPaymentsMap).reduce((sum, sp) => sum + (sp.status === 'paid' ? sp.amount || 0 : 0), 0)
        : (targetLesson.amountPaid || 0),
      ...(Object.keys(studentPaymentsMap).length > 0 ? { studentPayments: studentPaymentsMap } : {}),
      savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    saveLessonReport(targetLesson.id, reportData, cycleTotalSessions, finalSessionNumber, targetLesson);
    storage.removeItem(`dl_draft_report_${targetLesson.id}`);
  };

  const handleQuickCancelLesson = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    // BUG-08/I2 fix: cancelling a lesson is destructive — confirm first
    // (in-app; window.confirm can be swallowed on Android).
    setPendingQuickAction({ type: 'cancel', lesson: targetLesson });
  };

  const executeQuickCancelLesson = (targetLesson: Lesson) => {
    // Pass the shown lesson: Home may display a projected lesson with no
    // stored row yet; id-only cancel silently no-opped for those.
    cancelLesson(targetLesson.id, undefined, targetLesson);
    storage.removeItem(`dl_draft_report_${targetLesson.id}`);
  };

  const getIsMultiStudent = (targetLesson: Lesson) => {
    const tg = targetLesson.groupId
      ? (groups.find(g => g.id === targetLesson.groupId) || groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupId.trim().toLowerCase()))
      : (targetLesson.groupName ? groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupName!.trim().toLowerCase()) : undefined);

    const groupSts = tg
      ? students.filter(s => !s.deleted && s.status !== 'archived' && s.groupId === tg.id)
      : [];

    const targetStudent = students.find(s =>
      !s.deleted && s.status !== 'archived' && (
        (targetLesson.studentId && s.id === targetLesson.studentId) ||
        (targetLesson.studentName && s.name.trim().toLowerCase() === targetLesson.studentName.trim().toLowerCase())
      )
    );

    return (tg ? groupSts.length : (targetStudent ? 1 : 1)) > 1;
  };

  const handleOpenCall = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    const targetGroup = targetLesson.groupId
      ? (groups.find(g => g.id === targetLesson.groupId) || groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupId.trim().toLowerCase()))
      : (targetLesson.groupName ? groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupName!.trim().toLowerCase()) : undefined);

    const groupSts = targetGroup
      ? students.filter(s => !s.deleted && s.status !== 'archived' && s.groupId === targetGroup.id)
      : [];

    const targetStudent = students.find(s =>
      !s.deleted && s.status !== 'archived' && (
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
      ? students.filter(s => !s.deleted && s.status !== 'archived' && s.groupId === targetGroup.id)
      : [];

    const targetStudent = students.find(s =>
      !s.deleted && s.status !== 'archived' && (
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
          contactMode: 'parent',
        });
      }
    } else if (effectiveStudents.length === 1) {
      const st = effectiveStudents[0];
      const contact = resolveStudentWhatsAppContact(st, { targetRecipient: 'parent' });
      const rawPhone = contact.cleanForUrl || st.parentPhone || st.parentUsername || st.phone;
      if (rawPhone && formatWhatsAppPhone(rawPhone)) {
        const url = buildWhatsAppUrl(rawPhone);
        if (url && url !== 'https://wa.me/') {
          openWhatsAppUrl(url);
        }
      } else {
        setSelectParentModalData({
          isOpen: true,
          title: st.name,
          students: effectiveStudents,
          contactMode: 'parent',
        });
      }
    }
  };

  const handleOpenStudentWhatsApp = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    // Abdo (2026-12-10): group lesson must ask who to message. Decide
    // by ALL group students, not only those with a valid student
    // phone — otherwise a group where one student has a number opened
    // that student directly. Picker lists everyone; missing numbers
    // show disabled in SelectParentCallModal.
    const effectiveStudents = getEffectiveStudentsForLesson(targetLesson, groups, students);
    if (effectiveStudents.length === 0) return;

    if (effectiveStudents.length === 1) {
      const st = effectiveStudents[0];
      const rawPhone = (st.studentPhone || st.studentUsername || '').trim();
      if (rawPhone && formatWhatsAppPhone(rawPhone)) {
        const url = buildWhatsAppUrl(rawPhone);
        if (url && url !== 'https://wa.me/') {
          openWhatsAppUrl(url);
        }
      }
      return;
    }

    const targetGroup = targetLesson.groupId
      ? (groups.find(g => g.id === targetLesson.groupId) || groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupId!.trim().toLowerCase()))
      : (targetLesson.groupName ? groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupName!.trim().toLowerCase()) : undefined);

    setSelectParentModalData({
      isOpen: true,
      title: `${targetGroup?.name || targetLesson.title || ''} - ${_t('مراسلة الطالب', 'Message Student', 'Schüler schreiben')}`,
      students: effectiveStudents,
      contactMode: 'student',
    });
  };

  const handleOpenLessonReminder = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    setReminderModalLesson(targetLesson);
  };

  const handleOpenMaps = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    const targetGroup = targetLesson.groupId
      ? (groups.find(g => g.id === targetLesson.groupId) || groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupId.trim().toLowerCase()))
      : (targetLesson.groupName ? groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupName!.trim().toLowerCase()) : undefined);

    // S8-75: shared builder prefers the address and ignores the old
    // hardcoded central-Cairo placeholder coordinates.
    const mapsUrl = buildOfflineMapsUrl(targetLesson, targetGroup);
    if (mapsUrl !== 'https://www.google.com/maps') {
      window.open(mapsUrl, '_blank');
      return;
    }

    const resolvedLoc = resolveOfflineLessonDisplayLocation(targetLesson, targetGroup, '');
    if (resolvedLoc && resolvedLoc !== 'center' && resolvedLoc !== 'home' && resolvedLoc !== 'Offline') {
      window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(resolvedLoc)}`, '_blank');
      return;
    }

    const nameToSearch = targetGroup?.name || targetLesson.studentName || targetLesson.title || '';
    const searchString = `${nameToSearch} ${resolvedLoc || ''}`.trim();
    if (searchString) {
      window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(searchString)}`, '_blank');
    } else {
      window.open('https://www.google.com/maps', '_blank');
    }
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const todayStr = formatLocalDate(now);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  // 1. PAST PENDING LESSONS: Lessons from previous days with NO final status (neither completed nor cancelled), excluding deleted
  const pendingPastLessons = useMemo(() => {
    const resolvedSlotKeys = new Set<string>();
    lessons.forEach(l => {
      const isoDate = normalizeDateToISO(l.date);
      if (!l.deleted && !isPendingStatus(l.status) && l.groupId && l.groupId !== 'quick_group' && isoDate && l.time) {
        resolvedSlotKeys.add(`${l.groupId}_${isoDate}_${normalizeTime(l.time) || l.time}`);
      }
    });
    return lessons
      .filter(l => {
        const isoDate = normalizeDateToISO(l.date);
        if (l.deleted || !isoDate || isoDate >= todayStr || !isPendingStatus(l.status) || dismissedDashboardLessonIds.includes(l.id)) {
          return false;
        }
        if (l.groupId && l.groupId !== 'quick_group' && l.time) {
          const slotKey = `${l.groupId}_${isoDate}_${normalizeTime(l.time) || l.time}`;
          if (resolvedSlotKeys.has(slotKey)) return false;
        }
        return true;
      })
      .sort((a, b) => normalizeDateToISO(b.date).localeCompare(normalizeDateToISO(a.date)) || (normalizeTime(a.time) || a.time).localeCompare(normalizeTime(b.time) || b.time));
  }, [lessons, todayStr, dismissedDashboardLessonIds]);

  // 2. TODAY'S LESSONS: Resilient shared helper getLessonsForDate (projects recurring groups + normalizes dates/times)
  const todaysLessons = useMemo(() => {
    return getLessonsForDate(
      todayStr,
      getFullLessonsSnapshot(),
      groups,
      groupWeeklySessions,
      {
        includeCancelled: true,
        dismissedLessonIds: dismissedDashboardLessonIds,
        defaultZoomLink: profile.defaultZoomLink,
        // Review #26 (2026-12-06): unstarted 1:1 lessons of archived
        // students are dropped by the resolver (see dailyLessonUtils).
        students: students || [],
      }
    );
  }, [lessons, getFullLessonsSnapshot, groups, groupWeeklySessions, todayStr, dismissedDashboardLessonIds, profile.defaultZoomLink, students]);

  const getLessonState = (lesson: Lesson): 'completed' | 'cancelled' | 'active' | 'upcoming' => {
    if (lesson.status === 'completed') return 'completed';
    if (lesson.status === 'cancelled') return 'cancelled';
    if (lesson.status === 'in_progress') return 'active';
    
    const [h, m] = lesson.time.split(':').map(Number);
    if (isNaN(h) || isNaN(m)) {
      return 'upcoming';
    }

    const startMin = h * 60 + m;
    const duration = lesson.durationMinutes || 60;
    const endMin = startMin + duration;

    if (currentMinutes >= startMin && currentMinutes < endMin) return 'active';
    return 'upcoming';
  };

  const processedLessons = todaysLessons.map(lesson => ({
    lesson,
    state: getLessonState(lesson),
  }));

  // Abdo 2026-12-26: ALL finished lessons disappear from home;
  // they live only in the finished-lessons dropdown.
  const isFinished = (p: typeof processedLessons[number]) =>
    p.lesson.status === 'completed' || p.lesson.status === 'cancelled';
  const finishedLessons = processedLessons.filter(isFinished);
  const hiddenFinishedCount = finishedLessons.length;
  const visibleLessons = processedLessons.filter(p => !isFinished(p));
  const displayedLessons = showFinished ? [...finishedLessons, ...visibleLessons] : visibleLessons;

  const completedCount = processedLessons.filter(p => p.lesson.status === 'completed').length;
  const cancelledCount = processedLessons.filter(p => p.lesson.status === 'cancelled').length;
  const activeCount = processedLessons.filter(p => p.state === 'active').length;
  const upcomingCount = processedLessons.filter(p => isPendingStatus(p.lesson.status) && p.state !== 'active').length;
  const totalCount = processedLessons.length;

  // Closed lessons include completed and cancelled lessons (all scheduled items resolved for today)
  const closedCount = completedCount + cancelledCount;
  const progressPercent = totalCount > 0 ? Math.round((closedCount / totalCount) * 100) : 0;
  const filledUnits = completedCount + activeCount + cancelledCount;
  const filledPercent = totalCount > 0 ? Math.min(100, Math.round((filledUnits / totalCount) * 100)) : 0;

  // Helper to generate a seamless, fluid gradient transition without sharp borders (انسيابي بدون حد)
  // Palette according to user request:
  // - Completed (انشرح): لون الثيم العادي (Abdo 2026-12-12)
  // - Active / In-progress (جاري): الأزرق (Royal Blue)
  // - Cancelled (يتكنسل): أعمق لون من ثيم البرنامج (Abdo 2026-12-12)
  const getSmoothProgressBarGradient = (
    cCount: number,
    aCount: number,
    xCount: number
  ): string => {
    const total = cCount + aCount + xCount;
    if (total === 0) return 'transparent';

    const cRatio = (cCount / total) * 100;
    const aRatio = (aCount / total) * 100;
    const xRatio = (xCount / total) * 100;

    const green = 'var(--primary)';
    const greenDark = 'var(--primary-hover, var(--primary))';
    const blue = 'var(--primary, #ec4899)';
    const blueDark = 'var(--primary-hover, #db2777)';
    const red = 'var(--primary-deepest)';
    const redDark = 'color-mix(in srgb, var(--primary) 18%, #000000)';

    const segments: { color: string; colorDark: string; pct: number }[] = [];
    if (cRatio > 0) segments.push({ color: green, colorDark: greenDark, pct: cRatio });
    if (aRatio > 0) segments.push({ color: blue, colorDark: blueDark, pct: aRatio });
    if (xRatio > 0) segments.push({ color: red, colorDark: redDark, pct: xRatio });

    if (segments.length === 1) {
      return `linear-gradient(90deg, ${segments[0].color} 0%, ${segments[0].colorDark} 100%)`;
    }

    // Build smooth gradient stops with soft, organic blending zones (انسيابي)
    // to eliminate any sharp cutoff line ("حد") between different states
    const stops: string[] = [];
    let currentPos = 0;
    const blendRadius = 1.2; // sharp boundary so cancelled (deepest) reads clearly

    segments.forEach((seg, idx) => {
      const isFirst = idx === 0;
      const isLast = idx === segments.length - 1;
      const nextPos = currentPos + seg.pct;

      if (isFirst) {
        stops.push(`${seg.color} 0%`);
        const solidEnd = Math.max(0, nextPos - blendRadius);
        stops.push(`${seg.color} ${solidEnd.toFixed(1)}%`);
      } else if (isLast) {
        const solidStart = Math.min(100, currentPos + blendRadius);
        stops.push(`${seg.color} ${solidStart.toFixed(1)}%`);
        stops.push(`${seg.colorDark} 100%`);
      } else {
        const solidStart = Math.min(100, currentPos + blendRadius);
        const solidEnd = Math.max(solidStart, nextPos - blendRadius);
        stops.push(`${seg.color} ${solidStart.toFixed(1)}%`);
        stops.push(`${seg.color} ${solidEnd.toFixed(1)}%`);
      }

      currentPos = nextPos;
    });

    return `linear-gradient(90deg, ${stops.join(', ')})`;
  };

  return (
    <div className="space-y-2.5">
      {/* SECTION 2: PAST PENDING LESSONS (Collapsible by default) */}
      {pendingPastLessons.length > 0 && (
        <div className="bg-primary-soft dark:bg-primary-soft border border-primary-border dark:border-primary-border rounded-xl shadow-2xs overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => setIsPastPendingExpanded(prev => !prev)}
            aria-expanded={isPastPendingExpanded}
            className="w-full px-2.5 py-2 flex items-center justify-between gap-1.5 text-left cursor-pointer hover:bg-primary/5 dark:hover:bg-primary/10 transition-colors"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-black uppercase text-primary dark:text-primary tracking-wider flex items-center gap-1.5 truncate">
                <AlertCircle className="w-3.5 h-3.5 text-primary dark:text-primary shrink-0" />
                <span className="truncate">{t('past_pending_lessons_title')} ({pendingPastLessons.length})</span>
              </span>
              <span className="text-[9px] font-extrabold text-primary dark:text-primary bg-primary/15 dark:bg-primary/20 px-1.5 py-0.5 rounded-md shrink-0">
                {t('timeline_requires_action')}
              </span>
            </div>

            <div className="flex items-center gap-1 text-primary shrink-0">
              {isPastPendingExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </div>
          </button>

          <AnimatePresence initial={false}>
            {isPastPendingExpanded && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.18, ease: 'easeInOut' }}
                className="overflow-hidden"
              >
                <div className="px-2 sm:px-2.5 pb-2 pt-0.5 border-t border-primary-border/60 dark:border-primary-border/60">
                  <div className="max-h-60 overflow-y-auto divide-y divide-primary-border/60 dark:divide-primary-border/60 pr-1">
                    {(showAllPastPending ? pendingPastLessons : pendingPastLessons.slice(0, 3)).map((pLesson) => {
                      const pGroup = pLesson.groupId ? groups.find(g => g.id === pLesson.groupId) : undefined;
                      const isPExpanded = isLessonExpanded(pLesson.id, false);

                      if (isPExpanded) {
                        return (
                          <div
                            key={pLesson.id}
                            onClick={() => openLessonControl(pLesson)}
                            onTouchStart={(e) => handleCardTouchStart(e, pLesson.id)}
                            onTouchEnd={(e) => handleCardTouchEnd(e, pLesson.id)}
                            className="p-2 sm:p-2.5 my-1.5 rounded-xl border border-primary-border/80 bg-surface shadow-2xs cursor-pointer space-y-1.5 transition-all hover:border-primary"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[9.5px] font-bold text-primary bg-primary/10 px-1.5 py-0.2 rounded border border-primary/20">
                                  {pLesson.date}
                                </span>
                                {pGroup && (
                                  <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-primary-soft text-primary border border-primary-border/40">
                                    {_t('مجموعة', 'Group', 'Gruppe')}
                                  </span>
                                )}
                              </div>

                              <div className="text-xs font-black font-mono text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20 flex items-center gap-1">
                                <span>{pLesson.time}</span>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <h4 className="text-xs sm:text-sm font-black text-text-main truncate leading-snug">
                                {pGroup ? pGroup.name : (pLesson.studentName || pLesson.groupName || pLesson.title)}
                              </h4>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={(e) => handleQuickCompleteLesson(e, pLesson)}
                                  className="w-7 h-7 rounded-lg bg-primary text-white hover:bg-primary-hover flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                                  title={_t('تمت الحصة (wiederholen + بدون واجب)', 'Mark Completed (wiederholen + no HW)', 'Erledigt (wiederholen + keine HA)')}
                                  aria-label="Mark completed with wiederholen and no homework"
                                >
                                  <Check className="w-4 h-4 stroke-[2.75]" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => handleQuickCancelLesson(e, pLesson)}
                                  className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                                  title={_t('إلغاء الحصة', 'Cancel Lesson', 'Lektion absagen')}
                                  aria-label="Cancel lesson"
                                >
                                  <X className="w-4 h-4 stroke-[2.75]" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExpandedLessonIds(prev => prev.filter(id => id !== pLesson.id));
                                    setCollapsedLessonIds(prev => prev.includes(pLesson.id) ? prev : [...prev, pLesson.id]);
                                  }}
                                  className="p-1 rounded bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border transition-colors cursor-pointer"
                                  title={_t('طي الكارت', 'Collapse Card', 'Einklappen')}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={pLesson.id}
                          onClick={() => openLessonControl(pLesson)}
                          onTouchStart={(e) => handleCardTouchStart(e, pLesson.id)}
                          onTouchEnd={(e) => handleCardTouchEnd(e, pLesson.id)}
                          className="py-1 flex items-center justify-between gap-1.5 cursor-pointer group transition-colors first:pt-0.5 last:pb-0 hover:bg-primary/5 rounded px-1"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[9px] font-bold text-primary dark:text-primary bg-primary-soft dark:bg-primary-soft px-1.5 py-0.2 rounded">
                                {pLesson.date}
                              </span>
                              <span className="text-[11px] font-mono font-bold text-primary">
                                {pLesson.time}
                              </span>
                            </div>

                            <h4 className="text-xs font-bold text-text-main group-hover:text-primary dark:group-hover:text-primary truncate leading-snug">
                              {pGroup ? pGroup.name : (pLesson.studentName || pLesson.groupName || pLesson.title)}
                            </h4>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => handleQuickCompleteLesson(e, pLesson)}
                              className="w-7 h-7 rounded-lg bg-primary/15 hover:bg-primary text-primary hover:text-white border border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                              title={_t('تمت الحصة (wiederholen + بدون واجب)', 'Mark Completed (wiederholen + no HW)', 'Erledigt (wiederholen + keine HA)')}
                              aria-label="Mark completed with wiederholen and no homework"
                            >
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => handleQuickCancelLesson(e, pLesson)}
                              className="w-7 h-7 rounded-lg bg-surface/80 hover:bg-primary/15 text-text-muted hover:text-primary border border-primary-border/60 flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                              title={_t('إلغاء الحصة', 'Cancel Lesson', 'Lektion absagen')}
                              aria-label="Cancel lesson"
                            >
                              <X className="w-4 h-4 stroke-[2.5]" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {pendingPastLessons.length > 3 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowAllPastPending(prev => !prev);
                      }}
                      className="w-full mt-1.5 pt-1.5 border-t border-primary-border/40 dark:border-primary-border/40 text-[10.5px] font-extrabold text-primary dark:text-primary flex items-center justify-center gap-1 hover:underline cursor-pointer transition-colors"
                    >
                      {showAllPastPending ? (
                        <>
                          <span>{_t('إظهار أول 3 حصص فقط', 'Show first 3 lessons only', 'Nur erste 3 Lektionen anzeigen')}</span>
                          <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          <span>
                            {_t(
                              `عرض باقي الحصص (${pendingPastLessons.length - 3} إضافية)`,
                              `Show remaining ${pendingPastLessons.length - 3} lessons`,
                              `Weitere ${pendingPastLessons.length - 3} Lektionen anzeigen`
                            )}
                          </span>
                          <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* SECTION 1: TODAY'S LESSONS */}
      {totalCount === 0 ? (
        <div className="bg-surface border border-surface-border rounded-xl p-2.5 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-text-main flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-primary" />
              <span>{t('todays_lessons_title')}</span>
            </span>
            <span className="text-[10px] font-mono text-text-muted/70">
              {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
          <p className="text-xs text-text-muted text-center py-1 italic">
            {t('timeline_no_lessons')}
          </p>
        </div>
      ) : (
        <div className="bg-surface border border-surface-border rounded-xl p-2.5 shadow-2xs space-y-1.5">
          {/* Timeline Header */}
          <div className="flex items-center justify-between gap-1.5 sm:gap-2">
            <button type="button" onClick={() => setShowFinished(prev => !prev)} aria-expanded={showFinished} aria-controls="finished-lessons-dropdown"
              className="flex items-center gap-1.5 sm:gap-2 min-w-0 cursor-pointer text-left"
              title={hiddenFinishedCount > 0 ? _t(`عرض كل الحصص (${hiddenFinishedCount} مخفية)`, `Show all lessons (${hiddenFinishedCount} hidden)`, `Alle Lektionen anzeigen (${hiddenFinishedCount} ausgeblendet)`) : undefined}>
              <Clock className="w-3.5 h-3.5 text-primary dark:text-primary shrink-0" />
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200 truncate">
                {t('todays_lessons_title')}
              </h3>
              {hiddenFinishedCount > 0 && (showFinished
                ? <ChevronUp className="w-3.5 h-3.5 text-primary shrink-0" />
                : <ChevronDown className="w-3.5 h-3.5 text-primary shrink-0" />)}
              <span 
                className={`text-[11px] font-bold font-mono transition-colors whitespace-nowrap ${
                  progressPercent === 100
                    ? 'text-primary'
                    : 'text-text-muted'
                }`}
                title={
                  cancelledCount > 0
                    ? `${completedCount} ${t('status_completed')} + ${cancelledCount} ${t('status_cancelled')}`
                    : undefined
                }
              >
                {closedCount}/{totalCount} ({progressPercent}%)
              </span>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {progressPercent === 100 && totalCount > 0 && (
                <span className="text-[10px] sm:text-[11px] font-bold text-primary flex items-center gap-1 shrink-0 whitespace-nowrap animate-in fade-in duration-300">
                  <span className="font-bold">✓</span>
                  <span>{_t('اكتمل اليوم', 'Day Completed', 'Tag abgeschlossen')}</span>
                </span>
              )}
              {/* Morning confirm icon (Abdo 2026-12-05): small 36px send icon
                  with the remaining-count badge. It hides itself once every
                  sendable parent is confirmed — same rule as the old bar. */}
              <MorningConfirmButton />
            </div>
          </div>

          {/* Progress Bar Visualizer */}
          <div className="space-y-0.5">
            <div className="w-full bg-slate-100 dark:bg-slate-800/80 h-1.5 rounded-full overflow-hidden flex relative">
              {filledUnits > 0 && (
                <div 
                  className="h-full rounded-full transition-all duration-700 ease-out shadow-xs relative overflow-hidden" 
                  style={{ 
                    width: `${filledPercent}%`,
                    background: getSmoothProgressBarGradient(completedCount, activeCount, cancelledCount)
                  }}
                  title={`${completedCount} ${t('status_completed')}, ${activeCount} ${t('status_in_progress')}, ${cancelledCount} ${t('status_cancelled')}`}
                >
                  {cancelledCount > 0 && filledUnits > 0 && (
                    <div aria-hidden className="absolute inset-y-0 right-0 border-l-2 border-white/70 dark:border-black/50" style={{ width: `${(cancelledCount / filledUnits) * 100}%`, background: 'repeating-linear-gradient(45deg, rgba(255,255,255,0.35) 0 2px, transparent 2px 5px)' }} />
                  )}
                </div>
              )}
            </div>

            {/* Status Count Summary Inline (Compact size) */}
            <div className="flex items-center justify-between text-[9.5px] sm:text-[10px] font-bold px-0.5 pt-0.5">
              {/* Completed (theme colour) */}
              <div 
                className={`flex items-center gap-1 transition-colors ${
                  completedCount > 0
                    ? 'text-primary font-bold'
                    : 'text-text-muted/60 font-medium'
                }`}
              >
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                <span>{completedCount} {t('status_completed')}</span>
              </div>

              {/* In Progress */}
              <div 
                className={`flex items-center gap-1 transition-colors ${
                  activeCount > 0
                    ? 'text-primary dark:text-primary-hover font-bold'
                    : 'text-text-muted/60 font-medium'
                }`}
              >
                <PlayCircle className="w-3 h-3 shrink-0" />
                <span>{activeCount} {t('status_in_progress')}</span>
              </div>

              {/* Upcoming (Neutral) */}
              <div 
                className={`flex items-center gap-1 transition-colors ${
                  upcomingCount > 0
                    ? 'text-slate-600 dark:text-slate-400 font-semibold'
                    : 'text-text-muted/60 font-medium'
                }`}
              >
                <Clock className="w-3 h-3 shrink-0" />
                <span>{upcomingCount} {t('timeline_upcoming')}</span>
              </div>

              {/* Cancelled (deepest theme colour) */}
              <div 
                className={`flex items-center gap-1 transition-colors ${
                  cancelledCount > 0
                    ? 'text-primary-deepest font-bold'
                    : 'text-text-muted/60 font-medium'
                }`}
              >
                <XCircle className="w-3 h-3 shrink-0" />
                <span>{cancelledCount} {t('status_cancelled')}</span>
              </div>
            </div>
          </div>

          {finishedLessons.length > 0 && (
            <button type="button" onClick={() => setShowFinished(prev => !prev)}
              aria-expanded={showFinished} aria-controls="finished-lessons-dropdown"
              className="w-full min-h-11 px-2.5 rounded-xl border border-surface-border bg-surface flex items-center justify-between gap-2 cursor-pointer text-xs font-black text-text-main">
              <span>{_t(`الحصص المنتهية (${finishedLessons.length})`, `Finished lessons (${finishedLessons.length})`, `Abgeschlossene Lektionen (${finishedLessons.length})`)}</span>
              {showFinished ? <ChevronUp className="w-4 h-4 text-primary shrink-0" /> : <ChevronDown className="w-4 h-4 text-primary shrink-0" />}
            </button>
          )}
          {/* Lessons List (Material 3 Compact Agenda Cards) */}
          <div className="space-y-1" id={showFinished ? 'finished-lessons-dropdown' : undefined} role={showFinished ? 'region' : undefined} aria-label={showFinished ? _t('الحصص المنتهية', 'Finished lessons', 'Abgeschlossene Lektionen') : undefined}>
            {displayedLessons.map(({ lesson, state }) => {
              const targetGroup = lesson.groupId 
                ? (groups.find(g => g.id === lesson.groupId) || groups.find(g => g.name && g.name.trim().toLowerCase() === lesson.groupId!.trim().toLowerCase()))
                : (lesson.groupName ? groups.find(g => g.name && g.name.trim().toLowerCase() === lesson.groupName!.trim().toLowerCase()) : null);
              const groupStudents = targetGroup && students ? students.filter(s => !s.deleted && s.status !== 'archived' && s.groupId === targetGroup.id) : [];
              const scheduledStudents = groupStudents.filter(s => !lesson.date || isStudentMatchingLessonWeek(s.scheduleRecurrence, lesson.date));
              const isCompletedState = lesson.status === 'completed';
              const isCancelledState = lesson.status === 'cancelled';
              const endTime = getLessonEndTime(lesson.time, lesson.durationMinutes || 60);
              const isOnlineLesson = isEffectivelyOnlineLesson(lesson, targetGroup);
              const offlineLocationText = !isOnlineLesson
                ? resolveOfflineLessonDisplayLocation(lesson, targetGroup, t('next_action_offline'))
                : '';
              const validStudentContacts = getValidStudentContactsForLesson(lesson, groups, students);
              const hasValidStudentPhone = validStudentContacts.length > 0;

              const isLiveActive = state === 'active' && !isCompletedState && !isCancelledState;
              const isExpanded = isLessonExpanded(lesson.id, isLiveActive);

              if (isExpanded) {
                const cardStyle = isLiveActive
                  ? 'border-2 border-primary/50 bg-gradient-to-br from-primary/[0.06] via-surface to-primary/[0.02] dark:from-primary/15 dark:to-surface shadow-md shadow-primary/10 ring-1 ring-primary/30'
                  : isCompletedState
                  ? 'border-2 border-primary/35 bg-gradient-to-br from-primary/[0.04] via-surface to-primary/[0.01] dark:from-primary/20 dark:to-surface shadow-xs'
                  : isCancelledState
                  ? 'border-2 border-primary-deepest/35 bg-gradient-to-br from-primary-deepest/[0.04] via-surface to-primary-deepest/[0.01] dark:from-primary-deepest/20 dark:to-surface opacity-90 shadow-xs'
                  : 'border-2 border-primary-border bg-surface hover:border-primary/50 shadow-xs';

                return (
                  <div 
                    key={lesson.id}
                    onClick={() => openLessonControl(lesson)}
                    onTouchStart={(e) => handleCardTouchStart(e, lesson.id)}
                    onTouchEnd={(e) => handleCardTouchEnd(e, lesson.id)}
                    className={`group relative flex flex-col p-3 sm:p-3.5 my-2 rounded-2xl cursor-pointer transition-all hover:shadow-md space-y-2 overflow-hidden ${cardStyle}`}
                  >
                    {/* 1. Header: Time Pill & Status/Session Badges */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 w-full">
                      {/* Time Range, Live/Status Badges & Session count */}
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        {/* Time Range Pill */}
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-primary/10 text-primary border border-primary/25 text-xs sm:text-sm font-black font-mono tracking-tight shrink-0 shadow-2xs">
                          <Clock className="w-3.5 h-3.5 text-primary stroke-[2.25]" />
                          <span>{lesson.time} – {endTime || `${lesson.durationMinutes || 60}m`}</span>
                        </div>

                        {/* Clear Online vs Offline Badge */}
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] sm:text-[10.5px] font-bold bg-primary-soft text-primary border border-primary-border shrink-0"
                          data-lesson-mode={isOnlineLesson ? 'online' : 'offline'}
                        >
                          {isOnlineLesson ? (
                            <>
                              <Video className="w-3 h-3 text-primary shrink-0 stroke-[2.25]" />
                              <span>{t('next_action_online')}</span>
                            </>
                          ) : (
                            <>
                              <MapPin className="w-3 h-3 text-primary shrink-0 stroke-[2.25]" />
                              <span>{t('next_action_offline')}</span>
                            </>
                          )}
                        </span>

                        {isCompletedState ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-primary/10 text-primary border border-primary/30 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5 text-primary stroke-[2.5]" />
                            <span>{_t('تمت الحصة ✓', 'Completed ✓', 'Abgeschlossen ✓')}</span>
                          </span>
                        ) : isCancelledState ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-primary-deepest/10 text-primary-deepest border border-primary-deepest/30 shrink-0">
                            <XCircle className="w-3.5 h-3.5 text-primary-deepest stroke-[2.5]" />
                            <span>{_t('ملغاة ✕', 'Cancelled ✕', 'Abgesagt ✕')}</span>
                          </span>
                        ) : null}

                        {lesson.totalSessionsInPackage && lesson.totalSessionsInPackage > 1 && !isGroupPerLesson(targetGroup) && (
                          <span className="text-[10px] sm:text-[11px] font-mono font-bold text-primary bg-primary/15 dark:bg-primary/25 px-2 py-0.5 rounded-md border border-primary/20 shrink-0">
                            {_t('حصة', 'Session', 'Std.')} {getLessonCycleDisplay(lesson, { group: targetGroup }).sessionNumber}/{getLessonCycleDisplay(lesson, { group: targetGroup }).totalSessions}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 2. Group / Student Main Title */}
                    <div className="pt-0.5">
                      <h4 dir="auto" title={targetGroup ? targetGroup.name : (lesson.studentName || lesson.groupName || lesson.title)} className="text-base sm:text-lg font-black text-text-main dark:text-white leading-snug line-clamp-2 break-words text-start">
                        {targetGroup ? targetGroup.name : (lesson.studentName || lesson.groupName || lesson.title)}
                      </h4>
                    </div>

                    {/* 3. Unboxed Metadata Strip (Grade · Location/Mode · Student Count & Names) */}
                    <div className="flex items-center gap-1.5 text-xs text-text-muted dark:text-slate-300 font-medium flex-wrap pt-0.5 border-t border-primary-border/40">
                      {lesson.grade && (
                        <span>{lesson.grade}</span>
                      )}
                      
                      {lesson.grade && <span className="opacity-40 select-none">·</span>}
                      
                      <span className="inline-flex items-center gap-1">
                        {isOnlineLesson ? (
                          <>
                            <Video className="w-3 h-3 text-primary shrink-0 stroke-[2.25]" />
                            <span>{t('next_action_online')}</span>
                          </>
                        ) : (
                          <>
                            <MapPin className="w-3 h-3 text-primary shrink-0 stroke-[2.25]" />
                            <span>{offlineLocationText}</span>
                          </>
                        )}
                      </span>

                      {(scheduledStudents.length > 0 || groupStudents.length > 0) && (
                        <>
                          <span className="opacity-40 select-none">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3 h-3 text-primary shrink-0 stroke-[2.25]" />
                            <span>{scheduledStudents.length > 0 ? scheduledStudents.length : groupStudents.length} {_t('طلاب', 'students', 'Schüler')}</span>
                          </span>
                        </>
                      )}

                      {/* Group student names preview if available */}
                      {groupStudents.length > 0 && (
                        <>
                          <span className="opacity-40 select-none">·</span>
                          <span className="truncate max-w-[220px] text-text-muted/80">
                            ({groupStudents.map(s => s.name.split(' ')[0]).join('، ')})
                          </span>
                        </>
                      )}
                    </div>

                    {/* 4. Notes / Topic Preview if available */}
                    {(lesson.notes || lesson.report?.teacherNotes || lesson.report?.homeworkTitle) && (
                      <div className="text-xs text-text-muted bg-surface/80 dark:bg-slate-900/50 p-2 rounded-xl border border-surface-border/80 flex items-start gap-1.5 line-clamp-2">
                        <span className="font-bold text-primary shrink-0">{_t('ملاحظة:', 'Note:', 'Hinweis:')}</span>
                        <span className="truncate">{lesson.notes || lesson.report?.teacherNotes || lesson.report?.homeworkTitle}</span>
                      </div>
                    )}

                    {/* 6. Bottom Action Controls Bar */}
                    <div className="pt-2 border-t border-primary-border/20 flex items-center justify-end gap-1.5 w-full flex-wrap">
                      {/* Join Online Video Meeting OR Open Google Maps Location Button */}
                      {(() => {
                        const zoomStatus = isOnlineLesson
                          ? resolveCanonicalZoomLinkStatus({
                              group: targetGroup,
                              lesson,
                              groupWeeklySessions
                            })
                          : null;

                        if (isOnlineLesson && zoomStatus?.url) {
                          return (
                            <a
                              href={zoomStatus.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                              title={_t('الانضمام للاجتماع أونلاين', 'Join Online Meeting', 'Online-Meeting beitreten')}
                              aria-label="Join Online Meeting"
                            >
                              <Video className="w-3.5 h-3.5 stroke-[2]" />
                            </a>
                          );
                        }

                        if (isOnlineLesson && zoomStatus?.shouldWarn) {
                          const warnText =
                            zoomStatus.status === 'needs_update'
                              ? _t('رابط Zoom لهذا الموعد يحتاج تحديث من إدارة Zoom', 'This slot’s Zoom link needs an update in Zoom Manager', 'Der Zoom-Link für diesen Termin muss im Zoom-Manager aktualisiert werden')
                              : zoomStatus.status === 'error'
                              ? _t('فشلت مزامنة Zoom لهذا الموعد — أعد المزامنة أولاً', 'Zoom sync failed for this slot — resync first', 'Zoom-Synchronisierung für diesen Termin fehlgeschlagen – zuerst erneut synchronisieren')
                              : _t('رابط Zoom غير متزامن لهذا الموعد — زامن من إدارة Zoom', 'Zoom link not synced for this slot — sync in Zoom Manager', 'Zoom-Link für diesen Termin nicht synchronisiert – im Zoom-Manager synchronisieren');
                          return (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerToast(warnText);
                              }}
                              className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs border ${
                                zoomStatus.status === 'error'
                                  ? 'bg-rose-500/10 border-rose-500/35 text-rose-600 dark:text-rose-400'
                                  : 'bg-amber-500/10 border-amber-500/35 text-amber-600 dark:text-amber-400'
                              }`}
                              title={warnText}
                              aria-label={warnText}
                            >
                              <AlertCircle className="w-3.5 h-3.5 stroke-[2]" />
                            </button>
                          );
                        }

                        if (!isOnlineLesson) {
                          return (
                            <button
                              type="button"
                              onClick={(e) => handleOpenMaps(e, lesson)}
                              className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                              title={_t('فتح الخرائط لعنوان البيت / المكان', 'Open Google Maps for Home Address', 'In Google Maps öffnen')}
                              aria-label="Open Location in Google Maps"
                            >
                              <MapPin className="w-3.5 h-3.5 stroke-[2]" />
                            </button>
                          );
                        }

                        return null;
                      })()}

                      {/* Online Lesson: Direct Send Lesson Reminder Button */}
                      {isOnlineLesson && (
                        <button
                          type="button"
                          onClick={(e) => handleOpenLessonReminder(e, lesson)}
                          className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                          title={_t('إرسال تذكرة بموعد الحصة', 'Send Lesson Reminder', 'Lektionserinnerung senden')}
                          aria-label="Send Lesson Reminder"
                        >
                          <Send className="w-3.5 h-3.5 stroke-[2]" />
                        </button>
                      )}

                      {/* Call Parent Button */}
                      <button
                        type="button"
                        onClick={(e) => handleOpenCall(e, lesson)}
                        className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                        title={_t('اتصال بولي الأمر', 'Call Parent', 'Elternteil anrufen')}
                        aria-label="Call Parent"
                      >
                        <Phone className="w-3.5 h-3.5 stroke-[2]" />
                      </button>

                      {/* WhatsApp Parent / Group Button */}
                      <button
                        type="button"
                        onClick={(e) => handleOpenWhatsApp(e, lesson)}
                        className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                        title={
                          getIsMultiStudent(lesson)
                            ? _t('فتح مجموعة الواتساب / اختيار ولي الأمر', 'Open WhatsApp Group / Select Parent', 'WhatsApp-Gruppe / Elternteil auswählen')
                            : _t('إرسال واتساب لولي الأمر', 'Send WhatsApp to Parent', 'WhatsApp an Eltern senden')
                        }
                        aria-label="Open WhatsApp"
                      >
                        <MessageCircle className="w-3.5 h-3.5 stroke-[2]" />
                      </button>

                      {/* Message Student Button (only if student has a valid saved phone number) */}
                      {hasValidStudentPhone && (
                        <button
                          type="button"
                          onClick={(e) => handleOpenStudentWhatsApp(e, lesson)}
                          className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                          title={_t('إرسال رسالة للطالب', 'Send Message to Student', 'Nachricht an Schüler senden')}
                          aria-label="Send Message to Student"
                        >
                          <User className="w-3.5 h-3.5 stroke-[2]" />
                        </button>
                      )}

                      {!isCompletedState && !isCancelledState && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => handleQuickCompleteLesson(e, lesson)}
                            className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                            title={_t('تمت الحصة (wiederholen + بدون واجب)', 'Mark Completed (wiederholen + no HW)', 'Erledigt (wiederholen + keine HA)')}
                            aria-label="Mark completed with wiederholen and no homework"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[2]" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleQuickCancelLesson(e, lesson)}
                            className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                            title={_t('إلغاء الحصة', 'Cancel Lesson', 'Lektion absagen')}
                            aria-label="Cancel lesson"
                          >
                            <X className="w-3.5 h-3.5 stroke-[2]" />
                          </button>
                        </>
                      )}
                      {(isCompletedState || isCancelledState) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            dismissLessonFromDashboard(lesson.id);
                          }}
                          className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                          title={t('dismiss_from_dashboard')}
                          aria-label="Hide from dashboard"
                        >
                          <X className="w-3.5 h-3.5 stroke-[2]" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <div 
                  key={lesson.id}
                  data-lesson-mode={isOnlineLesson ? 'online' : 'offline'}
                  onClick={() => openLessonControl(lesson)}
                  onTouchStart={(e) => handleCardTouchStart(e, lesson.id)}
                  onTouchEnd={(e) => handleCardTouchEnd(e, lesson.id)}
                  className={`group relative flex items-center gap-1.5 sm:gap-2 px-2 py-1 rounded-lg border transition-all cursor-pointer ${
                    isCompletedState
                      ? 'bg-slate-50/50 dark:bg-slate-900/30 border-slate-200/50 dark:border-slate-800/50'
                      : isCancelledState
                      ? 'bg-primary-deepest/[0.09] dark:bg-primary-deepest/25 border-primary-deepest/55 opacity-90 hover:opacity-100'
                      : 'bg-white dark:bg-slate-900/70 border-slate-200/70 dark:border-surface-border/70 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-2xs'
                  }`}
                >
                  {/* 1. Time Column */}
                  <div
                    className="flex flex-col justify-center shrink-0 min-w-[44px] sm:min-w-[46px] text-start tabular-nums select-none p-1 rounded-md"
                  >
                    <span className={`text-[11px] sm:text-xs font-bold tracking-tight leading-none ${
                      isCompletedState 
                        ? 'text-text-muted' 
                        : isCancelledState 
                        ? 'text-primary-deepest line-through' 
                        : state === 'active'
                        ? 'text-primary dark:text-primary-hover font-extrabold'
                        : 'text-primary font-black'
                    }`}>
                      {lesson.time}
                    </span>
                    <span className={`text-[9px] sm:text-[9.5px] font-medium leading-none mt-0.5 flex items-center gap-0.5 ${
                      state === 'active' ? 'text-primary/80 dark:text-primary/80 font-semibold' : 'text-text-muted/70'
                    }`}>
                      <span>{endTime || `${lesson.durationMinutes || 60}m`}</span>
                    </span>
                  </div>

                  {/* Hairline Divider between time & details */}
                  <div className="w-px h-6 bg-slate-200/60 dark:bg-slate-800 shrink-0 self-center" />

                  {/* 2. Compact Main Content (Name + Online badge if online; offline address shows only when expanded) */}
                  <div className="flex-1 min-w-0 py-0.5">
                    <div className="flex items-center justify-between gap-1.5 min-w-0">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isOnlineLesson && (
                            <span
                              className="inline-flex items-center p-0.5 rounded text-primary shrink-0"
                              data-lesson-mode="online"
                              title={t('next_action_online')}
                              aria-label={t('next_action_online')}
                            >
                              <Video className="w-3.5 h-3.5 shrink-0" />
                            </span>
                          )}
                          <h4 dir="auto" title={targetGroup ? targetGroup.name : (lesson.studentName || lesson.groupName || lesson.title)} className={`text-xs sm:text-[12.5px] font-bold line-clamp-2 break-words text-start leading-tight ${
                            isCompletedState
                              ? 'text-text-muted'
                              : isCancelledState
                              ? 'line-through text-primary-deepest'
                              : state === 'active'
                              ? 'text-slate-950 dark:text-white font-extrabold'
                              : 'text-text-main'
                          }`}>
                            {targetGroup ? targetGroup.name : (lesson.studentName || lesson.groupName || lesson.title)}
                          </h4>
                        </div>
                      </div>

                      {/* Compact Action Buttons & Quiet Status Badge */}
                      <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        {!isOnlineLesson ? (
                          <button
                            type="button"
                            onClick={(e) => handleOpenMaps(e, lesson)}
                            className="w-6 h-6 rounded-md bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95"
                            title={_t('فتح الخرائط لعنوان البيت / المكان', 'Open Google Maps for Home Address', 'In Google Maps öffnen')}
                            aria-label="Open Location in Google Maps"
                          >
                            <MapPin className="w-3 h-3 stroke-[2]" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => handleOpenLessonReminder(e, lesson)}
                            className="w-6 h-6 rounded-md bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95"
                            title={_t('إرسال تذكرة بموعد الحصة', 'Send Lesson Reminder', 'Lektionserinnerung senden')}
                            aria-label="Send Lesson Reminder"
                          >
                            <Send className="w-3 h-3 stroke-[2]" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => handleOpenCall(e, lesson)}
                          className="w-6 h-6 rounded-md bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95"
                          title={_t('اتصال بولي الأمر', 'Call Parent', 'Elternteil anrufen')}
                          aria-label="Call Parent"
                        >
                          <Phone className="w-3 h-3 stroke-[2]" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleOpenWhatsApp(e, lesson)}
                          className="w-6 h-6 rounded-md bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95"
                          title={
                            getIsMultiStudent(lesson)
                              ? _t('فتح مجموعة الواتساب / اختيار ولي الأمر', 'Open WhatsApp Group / Select Parent', 'WhatsApp-Gruppe / Elternteil auswählen')
                              : _t('إرسال واتساب لولي الأمر', 'Send WhatsApp to Parent', 'WhatsApp an Eltern senden')
                          }
                          aria-label="Open WhatsApp"
                        >
                          <MessageCircle className="w-3 h-3 stroke-[2]" />
                        </button>

                        {hasValidStudentPhone && (
                          <button
                            type="button"
                            onClick={(e) => handleOpenStudentWhatsApp(e, lesson)}
                            className="w-6 h-6 rounded-md bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95"
                            title={_t('إرسال رسالة للطالب', 'Send Message to Student', 'Nachricht an Schüler senden')}
                            aria-label="Send Message to Student"
                          >
                            <User className="w-3 h-3 stroke-[2]" />
                          </button>
                        )}

                        {isCompletedState && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0 opacity-80" />
                        )}

                        {isCancelledState && (
                          <span className="text-[9px] sm:text-[9.5px] font-semibold text-primary-deepest shrink-0">
                            ({t('status_cancelled')})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {pendingQuickAction && (
        <div
          data-testid="quick-action-confirm"
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => { e.stopPropagation(); setPendingQuickAction(null); }}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-surface border border-surface-border shadow-xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm font-bold text-text-main">
              {pendingQuickAction.type === 'cancel'
                ? _t('إلغاء هذه الحصة؟', 'Cancel this lesson?', 'Diese Stunde absagen?')
                : _t('إتمام هذه الحصة سريعاً وحفظ تقريرها؟ سيُحفظ الحضور والواجب الحالي فقط — بدون درجات أو ملاحظات.', 'Quick-complete this lesson and save its report? Only the current attendance and homework state will be saved — no grades or notes.', 'Diese Stunde schnell abschließen und den Bericht speichern? Nur Anwesenheit und Hausaufgaben-Status werden gespeichert – keine Noten oder Notizen.')}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingQuickAction(null)}
                className="px-3 py-2 rounded-lg bg-surface hover:bg-primary-soft text-text-main border border-surface-border text-xs font-bold cursor-pointer"
              >
                {_t('رجوع', 'Back', 'Zurück')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = pendingQuickAction;
                  setPendingQuickAction(null);
                  if (action.type === 'cancel') executeQuickCancelLesson(action.lesson);
                  else executeQuickCompleteLesson(action.lesson);
                }}
                className={`px-3 py-2 rounded-lg text-white text-xs font-black cursor-pointer active:scale-95 ${pendingQuickAction.type === 'cancel' ? 'bg-red-600 hover:bg-red-700' : 'bg-primary hover:bg-primary-hover'}`}
              >
                {pendingQuickAction.type === 'cancel'
                  ? _t('أيوه، إلغاء الحصة', 'Yes, cancel lesson', 'Ja, Stunde absagen')
                  : _t('أيوه، إتمام الحصة', 'Yes, complete lesson', 'Ja, Stunde abschließen')}
              </button>
            </div>
          </div>
        </div>
      )}
      {selectedGroupForModal && (
        <GroupProfileModal
          group={selectedGroupForModal}
          onClose={() => setSelectedGroupForModal(null)}
        />
      )}
      {reminderModalLesson && (
        <LessonReminderModal
          lesson={reminderModalLesson}
          group={
            reminderModalLesson.groupId
              ? groups.find(g => g.id === reminderModalLesson.groupId) || null
              : null
          }
          onClose={() => setReminderModalLesson(null)}
        />
      )}
      <SelectParentCallModal
        isOpen={selectParentModalData.isOpen}
        onClose={() => setSelectParentModalData({ isOpen: false, title: '', students: [], contactMode: 'parent' })}
        title={selectParentModalData.title}
        students={selectParentModalData.students}
        contactMode={selectParentModalData.contactMode}
        _t={_t}
      />
    </div>
  );
};
