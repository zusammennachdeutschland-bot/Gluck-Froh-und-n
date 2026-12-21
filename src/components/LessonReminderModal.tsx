import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Lesson, Group } from '../types';
import { buildWhatsAppUrl, openWhatsAppUrl, buildWhatsAppGroupUrl, copyTextThenOpenWhatsApp, formatWhatsAppPhone, resolveStudentWhatsAppContact, isWhatsAppUsername, cleanWhatsAppUsername } from '../utils/phoneUtils';
import { isStudentMatchingLessonWeek, resolveReminderSchedule, pickUpcomingGroupLesson } from '../utils/scheduleUtils';
import { getLocalDateStr, parseLocalDate, parseHumanNumber } from '../utils/timeUtils';
import { getGroupCycleInfo, calculateSequentialSessionNumber, resolveLessonCycleNumber, getLessonSessionNumber, computeStartingSessionNumberForTargetLesson, isEffectivelyOnlineLesson, normalizeTime } from '../utils/lessonUtils';
import { 
  X, Send, Copy, Check, MessageSquare, AlertTriangle, Clock, Link as LinkIcon, 
  MapPin, Video, Sparkles, Phone, Users, CheckCircle2, AtSign, Plus, Hash, BookOpen 
} from 'lucide-react';
import { ReportLanguageToggle } from './ReportLanguageToggle';
import { getTimeBasedGreeting } from '../utils/greetingUtils';
import { resolveCanonicalZoomLinkStatus } from '../services/zoomSessionStandardizer';
import { diagnoseZoomReminderResolution, logZoomReminderPipeline, resolveReminderGroupIdentity, shouldShowZoomSyncWarning } from '../utils/zoomReminderDiagnostics';
import { inAppToast } from '../shared/inAppDialog';
import { inAppConfirm } from '../shared/inAppDialog';
import { resolveGroupInviteLink } from '../utils/reportCardShare';

// Review23 round26: variant deleted/archived/cancelled spellings
// read canonically; archived/deleted = doesn't exist.
const TOK35: Record<string, string> = { 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', canceled: 'cancelled' };
const normTok26 = (v: unknown): string => { const t = typeof v === 'string' ? v.trim().toLowerCase() : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
// R32: 'on'/'y'/'1'/نعم flags + archivedAt/Arabic-status tombstones.
const flag26 = (v: unknown): boolean => v === true || v === 1 || ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(normTok26(v));
const trimId26 = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const text26 = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const isGone26 = (e: any): boolean => Boolean(e) && (
  flag26(e.deleted) || flag26(e.isDeleted)
  || (typeof e.deletedAt === 'string' && e.deletedAt.trim() !== '' && !['false', 'no', '0'].includes(normTok26(e.deletedAt)))
  || (typeof e.deletedAt === 'number' && e.deletedAt > 0)
  || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normTok26(e.status))
  || (typeof e.archivedAt === 'string' && e.archivedAt.trim() !== '' && !['false', 'no', '0'].includes(normTok26(e.archivedAt)))
  || (typeof e.archivedAt === 'number' && e.archivedAt > 0)
  || flag26(e.archived) || flag26(e.isArchived));
const isLive26 = (e: any): boolean => Boolean(e) && !isGone26(e);

interface LessonReminderModalProps {
  lesson?: Lesson | null;
  group?: Group | null;
  recipientPhone?: string;
  onClose: () => void;
}

// Helper to format time to 12-hour clock (e.g. 18:00 -> 6:00 PM, 09:00 -> 9:00 AM).
// X-P2-20: the period marker (AM/PM, or ص/م in Arabic) is part of the result:
// the reminder message text uses this value, and without it "6:00" is
// ambiguous (6 AM or 6 PM). `lang` picks the marker language.
export const formatTimeTo12Hour = (timeStr?: string, lang: 'ar' | 'en' = 'en'): string => {
  if (!timeStr || typeof timeStr !== 'string') return '';
  const clean = timeStr.trim();
  // Army09 #5: normalize first — stored 12-hour forms ('5:00 PM',
  // '٥:٠٠ م') and ranges ('17:00 - 18:00') must not flip to AM or
  // leak the range tail into the minutes.
  const startToken = clean.split(/\s*[-–—]\s*/)[0] || clean;
  const normalized = normalizeTime(startToken);
  const match = normalized.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return clean;
  let h = parseInt(match[1], 10);
  const mStr = match[2];
  if (isNaN(h) || h > 23) return clean;
  const isPm = h >= 12;
  h = h % 12;
  if (h === 0) h = 12;
  const period = lang === 'ar' ? (isPm ? 'م' : 'ص') : (isPm ? 'PM' : 'AM');
  return `${h}:${mStr} ${period}`;
};

// X-P2-16 — previous-homework detection for the reminder modal, pure and
// testable. Same rule as LessonControlModal.detectPreviousHomework: the
// fallback must be time-guarded (`lTime <= currentLessonTime`), or with no
// earlier lesson carrying homework it returns the newest lesson's homework —
// possibly from a lesson AFTER the current one.
export function findReminderPreviousHomework(
  lessons: Lesson[] | undefined | null,
  currentLesson: Lesson | null | undefined,
  groupId: string | undefined,
  studentId: string | undefined
): string {
  // 1. Direct from current lesson report if already noted
  if (text26(currentLesson?.report?.previousHomeworkDescription)) {
    return text26(currentLesson?.report?.previousHomeworkDescription);
  }
  if (text26(currentLesson?.report?.arabicPreviousHomework)) {
    return text26(currentLesson?.report?.arabicPreviousHomework);
  }

  // 2. Search previous lessons for this group or student.
  // Review21 integrator (CrossB partial): a classmate's private
  // lesson (studentId + groupId) is never this student's / the
  // group's previous homework. Group match counts group lessons
  // without studentId plus the specified student's own private
  // lessons; with no student specified (group send) private lessons
  // never count. The current lesson's own studentId constrains too,
  // so a mismatched explicit studentId cannot leak either way.
  const allowedStudentIds = new Set(
    [studentId, currentLesson?.studentId].map(id => trimId26(id)).filter(Boolean)
  );
  const realGroupId = trimId26(groupId) && normTok26(groupId) !== 'quick_group' ? trimId26(groupId) : undefined;
  const candidates = (lessons || []).filter(l => {
    if (!l) return false;
    if (currentLesson && trimId26(l.id) && trimId26(l.id) === trimId26(currentLesson.id)) return false;
    if (isGone26(l)) return false;
    if (normTok26(l.status) === 'cancelled') return false;

    const lStudentId = trimId26(l.studentId);
    if (lStudentId && !allowedStudentIds.has(lStudentId)) return false;
    // Both an explicit student and a different current-lesson student
    // named: only shared group lessons are safe for either.
    if (lStudentId && allowedStudentIds.size > 1) return false;

    const matchGroup = realGroupId && trimId26(l.groupId) === realGroupId;
    const attendanceKeys = l.report?.studentAttendance && typeof l.report.studentAttendance === 'object'
      ? Object.keys(l.report.studentAttendance).map(k => trimId26(k)) : [];
    const matchStudent = trimId26(studentId)
      && (lStudentId === trimId26(studentId) || attendanceKeys.includes(trimId26(studentId)));

    return Boolean(matchGroup || matchStudent);
  });

  if (candidates.length === 0) return '';

  // N9-L14: parse lesson starts the way getLessonStartMs does —
  // normalizeTime handles range times ('17:00 - 18:00') and Arabic
  // markers ('5:00 م'). The old `new Date(`${date}T${time}`)` was NaN
  // for those and isPrior defaulted to true, so a FUTURE lesson could
  // supply the "previous" homework. An unparseable time is "prior" only
  // when the DATE alone proves it (strictly earlier date).
  const reminderLessonStartMs = (l: Lesson): number | null => {
    if (!l.date) return null;
    try {
      const d = parseLocalDate(l.date);
      if (Number.isNaN(d.getTime())) return null;
      const token = normalizeTime((l.time || '').split('-')[0].trim());
      const m = token.match(/^(\d{1,2}):(\d{2})/);
      if (!m) return null;
      d.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
      return d.getTime();
    } catch {
      return null;
    }
  };
  const reminderLessonDateMs = (l: Lesson): number | null => {
    if (!l.date) return null;
    try {
      const d = parseLocalDate(l.date);
      return Number.isNaN(d.getTime()) ? null : d.getTime();
    } catch {
      return null;
    }
  };
  const isPriorLesson = (l: Lesson, currentMs: number | null, currentDateMs: number | null): boolean => {
    const lMs = reminderLessonStartMs(l);
    if (lMs !== null && currentMs !== null) return lMs <= currentMs;
    const lDateMs = reminderLessonDateMs(l);
    if (lDateMs !== null && currentDateMs !== null) return lDateMs < currentDateMs;
    return false;
  };

  // Sort descending by date/time
  candidates.sort((a, b) => {
    const timeA = reminderLessonStartMs(a);
    const timeB = reminderLessonStartMs(b);
    if (timeA !== null && timeB !== null && timeA !== timeB) {
      return timeB - timeA;
    }
    if (timeA !== null && timeB === null) return -1;
    if (timeA === null && timeB !== null) return 1;
    const num26 = (v: unknown) => { const n = parseHumanNumber(v); return Number.isFinite(n) ? n : 0; };
    return num26(b.sessionNumber) - num26(a.sessionNumber);
  });

  const currentLessonTime = currentLesson ? reminderLessonStartMs(currentLesson) : Date.now();
  const currentLessonDateMs = currentLesson
    ? reminderLessonDateMs(currentLesson)
    : reminderLessonDateMs({ date: getLocalDateStr() } as Lesson);

  const earlier = candidates.find(l => {
    const isPrior = isPriorLesson(l, currentLessonTime, currentLessonDateMs);
    const hw = text26(l.report?.arabicHomeworkRequired) || text26(l.report?.homeworkDescription) || text26(l.report?.homeworkTitle);
    return isPrior && Boolean(hw);
  });

  // X-P2-16: the fallback used to have NO time condition — same fix as above.
  const fallback = earlier || candidates.find(l => {
    const isPrior = isPriorLesson(l, currentLessonTime, currentLessonDateMs);
    const hw = text26(l.report?.arabicHomeworkRequired) || text26(l.report?.homeworkDescription) || text26(l.report?.homeworkTitle);
    return isPrior && Boolean(hw);
  });

  return text26(fallback?.report?.arabicHomeworkRequired)
    || text26(fallback?.report?.homeworkDescription)
    || text26(fallback?.report?.homeworkTitle);
}

export const LessonReminderModal: React.FC<LessonReminderModalProps> = ({
  lesson,
  group,
  recipientPhone,
  onClose,
}) => {
  const { groups, students, lessons, getFullLessonsSnapshot, setLessonSessionNumberAnchor, groupWeeklySessions, updateGroup, updateLesson, language, t, _t, reportLanguage, setReportLanguage, reportT } = useApp();

  const currentMsgLang = reportLanguage || 'ar';
  const msgT = (ar: string, en: string, de?: string) => {
    if (currentMsgLang === 'ar') return ar;
    if (currentMsgLang === 'de') return de || en;
    return en;
  };

  // Resolve the group from the lesson's stable ID first. If that ID is orphaned
  // by an import, accept the supplied group only when it is a known current group.
  const reminderGroupIdentity = resolveReminderGroupIdentity({
    lessonGroupId: lesson?.groupId,
    suppliedGroup: group,
    groups
  });
  const targetGroup = reminderGroupIdentity.group;
  // Find nearest upcoming lesson chronologically if lesson is not directly passed
  // S7-2: today-or-later only — a stale past scheduled row is not "next".
  const upcomingLesson = lesson || (targetGroup
    ? pickUpcomingGroupLesson(lessons || [], targetGroup.id, getLocalDateStr(), new Date())
    : null);
  
  const lessonDate = lesson?.date || upcomingLesson?.date;
  const groupStudents = targetGroup
    ? students.filter(s => isLive26(s) && trimId26(s.groupId) === trimId26(targetGroup.id) && (!lessonDate || isStudentMatchingLessonWeek(s.scheduleRecurrence, lessonDate)))
    : [];
  
  // Multi-student group flag
  const isMultiStudentGroup = Boolean(targetGroup && groupStudents.length > 1);
  const isSingleStudentGroup = Boolean(targetGroup && groupStudents.length <= 1);
  const groupWhatsAppLink = targetGroup?.whatsAppGroupLink || '';
  
  // S7-2: day/time come from the ACTUAL lesson (moved/biweekly lessons
  // announce their real slot); group upcoming slot is only the fallback.
  const upcomingSchedule = resolveReminderSchedule(lesson || upcomingLesson, targetGroup);
  const rawTime = upcomingSchedule?.time || '17:00';
  const displayDay = upcomingSchedule?.dayDisplay || '';

  // N22 (third pass): R1-7 — effective online-ness from the shared
  // helper. A lesson mistyped 'online' for an offline group is offline,
  // so the reminder never demands a Zoom link an in-person lesson must
  // never have, and never shows the false "Zoom link not registered"
  // warning. Uses lesson || upcomingLesson (the effective target lesson
  // the Zoom resolution below already uses).
  const isOnline = isEffectivelyOnlineLesson(lesson || upcomingLesson, targetGroup);

  // Only use the synced Zoom API link for the exact scheduled weekly session.
  // Legacy group, lesson and profile URLs are intentionally never used.
  const effectiveTargetLesson = lesson || upcomingLesson;
  const effectiveGroupId = reminderGroupIdentity.resolverGroupId || effectiveTargetLesson?.groupId || targetGroup?.id;
  const zoomReminderDiagnostics = React.useMemo(() => diagnoseZoomReminderResolution({
    targetGroup,
    lesson,
    effectiveLesson: effectiveTargetLesson,
    groupWeeklySessions,
    targetDay: upcomingSchedule?.day,
    targetTime: effectiveTargetLesson?.time || upcomingSchedule?.time,
    resolverGroupId: effectiveGroupId,
    identityReasonCode: reminderGroupIdentity.identityReasonCode
  }), [targetGroup, lesson, effectiveTargetLesson, groupWeeklySessions, upcomingSchedule?.day, upcomingSchedule?.time, effectiveGroupId, reminderGroupIdentity.identityReasonCode]);
  const canonicalZoomStatus = React.useMemo(() => {
    if (!isOnline) {
      return { url: '', session: null, slotSession: null, status: 'missing' as const, shouldWarn: false, warningKey: null };
    }
    return resolveCanonicalZoomLinkStatus({
      // Pass the actual group (by effective id) — passing null when ids
      // differed hid onlinePlatform/meetLink from the resolver, so a Meet
      // group fell through to its auto-created Zoom session (2026-12-10).
      group: groups.find(g => g.id === effectiveGroupId) || targetGroup || null,
      groupId: effectiveGroupId,
      lesson: effectiveTargetLesson,
      groupWeeklySessions,
      targetDay: upcomingSchedule?.day,
      targetTime: effectiveTargetLesson?.time || upcomingSchedule?.time
    });
  }, [
    isOnline,
    groups,
    targetGroup,
    effectiveGroupId,
    effectiveTargetLesson,
    groupWeeklySessions,
    upcomingSchedule?.day,
    upcomingSchedule?.time
  ]);
  const resolvedZoomLink = canonicalZoomStatus.url;

  React.useEffect(() => {
    logZoomReminderPipeline('LessonReminderModal resolver input/output', {
      targetGroupId: targetGroup?.id || null,
      lessonGroupId: lesson?.groupId || null,
      resolverGroupId: effectiveGroupId || null,
      identityReasonCode: reminderGroupIdentity.identityReasonCode,
      effectiveTargetLessonGroupId: effectiveTargetLesson?.groupId || null,
      targetLessonDate: effectiveTargetLesson?.date || null,
      targetLessonTime: effectiveTargetLesson?.time || null,
      normalizedTargetWeekday: zoomReminderDiagnostics.normalizedWeekday,
      normalizedTargetTime: zoomReminderDiagnostics.normalizedTime,
      reasonCode: zoomReminderDiagnostics.reasonCode,
      resolved: Boolean(resolvedZoomLink),
      resolvedSessionId: zoomReminderDiagnostics.resolvedSessionId,
      groupIdentityRows: groups.filter(candidate =>
        candidate && (
          candidate.id === lesson?.groupId ||
          candidate.id === targetGroup?.id ||
          (targetGroup?.name && String(candidate.name || '').trim().toLowerCase() === String(targetGroup.name).trim().toLowerCase())
        )
      ).map(candidate => ({
        id: candidate.id,
        name: candidate.name,
        deleted: isGone26(candidate),
        type: candidate.type
      })),
      groupWeeklySessionsForTargetId: zoomReminderDiagnostics.matchingGroupRows
    });
  }, [targetGroup?.id, lesson?.groupId, effectiveTargetLesson?.groupId, effectiveTargetLesson?.date, effectiveTargetLesson?.time, zoomReminderDiagnostics, resolvedZoomLink, effectiveGroupId, reminderGroupIdentity.identityReasonCode]);

  // Resolve first student and target student
  // Review #26 (2026-12-06): a 1:1 lesson of an archived student resolves
  // to no student — the reminder must not go to a parent whose child does
  // not exist right now. (groupStudents above is already archived-filtered.)
  const firstStudent = groupStudents.length > 0
    ? groupStudents[0]
    : (lesson?.studentId ? students.find(s => isLive26(s) && trimId26(s.id) === trimId26(lesson.studentId)) : null);

  // Resolve target student / parent contact for 1-on-1 lessons (including groups with only 1 student)
  const targetStudent = lesson?.studentId
    ? students.find(s => isLive26(s) && trimId26(s.id) === trimId26(lesson.studentId))
    : (groupStudents.length === 1 ? groupStudents[0] : (targetGroup && !isMultiStudentGroup ? groupStudents[0] : null));

  const resolvedContact = resolveStudentWhatsAppContact(targetStudent, {
    quickParentPhone: recipientPhone || lesson?.quickParentPhone,
    quickStudentPhone: lesson?.quickStudentPhone
  });
  const initialPhone = resolvedContact.contact;

  // The student's own WhatsApp contact (student number/username first).
  // Used by the "Schüler" tab, by the phone shown for that tab, and by the
  // "send to student" shortcut below the main button.
  const resolveStudentContact = () => resolveStudentWhatsAppContact(targetStudent, {
    quickParentPhone: recipientPhone || lesson?.quickParentPhone,
    quickStudentPhone: lesson?.quickStudentPhone || targetStudent?.studentPhone,
    targetRecipient: 'student'
  });
  const studentContact = resolveStudentContact();
  // The student has a usable WhatsApp contact of their own, different from the
  // parent's number. Compared in canonical wa.me form, so +20... and 01... count
  // as the same number and don't produce a duplicate button.
  const hasDistinctStudentContact = studentContact.type === 'student'
    && Boolean(studentContact.contact)
    && formatWhatsAppPhone(studentContact.contact) !== formatWhatsAppPhone(resolvedContact.contact);

  // Calculate Package Cycle information from the single authoritative numbering engine (full history)
  const fullLessonsForNumbering = getFullLessonsSnapshot();
  const cycleInfo = targetGroup ? getGroupCycleInfo(targetGroup, fullLessonsForNumbering) : null;
  const currentTargetLesson = lesson || upcomingLesson;
  const cycleResolution = resolveLessonCycleNumber(currentTargetLesson, fullLessonsForNumbering, {
    group: targetGroup,
    student: targetStudent,
    students
  });
  const sessionCount = cycleResolution.totalCycleSessions || targetGroup?.sessionCount || cycleInfo?.sessionCount || lesson?.totalSessionsInPackage || 4;
  const isPerLesson = cycleResolution.isPerLesson || targetGroup?.paymentCycle === 'per_lesson' || targetGroup?.paymentModel === 'per_session' || cycleInfo?.isPerLesson;
  const hasCycle = !isPerLesson && sessionCount > 1;
  // UNIFIED numbering (2026-12-11): show the STORED session number.
  const defaultSessionNumber = currentTargetLesson
    ? getLessonSessionNumber(currentTargetLesson, fullLessonsForNumbering, {
      group: targetGroup,
      student: targetStudent,
      students
    })
    : (cycleInfo?.currentSessionNumber || 1);

  // Detect previous homework from previous lessons
  // (pure logic in findReminderPreviousHomework above — X-P2-16: the
  // fallback is time-guarded so homework never comes from a later lesson).
  const detectedPreviousHomework = React.useMemo(() => {
    const currentLesson = lesson || upcomingLesson;
    return findReminderPreviousHomework(
      lessons,
      currentLesson,
      targetGroup?.id || currentLesson?.groupId,
      targetStudent?.id || currentLesson?.studentId
    );
  }, [lessons, lesson, upcomingLesson, targetGroup, targetStudent]);

  // States
  const [phone, setPhone] = useState(initialPhone);
  const [whatsAppGroupLinkInput, setWhatsAppGroupLinkInput] = useState(groupWhatsAppLink);
  const [isSavingWhatsAppLink, setIsSavingWhatsAppLink] = useState(false);
  const [whatsAppSaveSuccess, setWhatsAppSaveSuccess] = useState(false);
  const [showWhatsAppGroupSection, setShowWhatsAppGroupSection] = useState(Boolean(groupWhatsAppLink));
  
  // Mode selection for single-student groups or individual
  const [sendMode, setSendMode] = useState<'individual' | 'student' | 'group'>(
    isMultiStudentGroup ? 'group' : (groupWhatsAppLink ? 'group' : 'individual')
  );

  // Keep the displayed (and editable) phone in step with the chosen recipient:
  // the "Schüler" tab shows the student's own number, "ولي الأمر" the parent's.
  // Group mode uses the WhatsApp group link, so the phone field is untouched there.
  useEffect(() => {
    if (sendMode === 'student') {
      setPhone(studentContact.contact);
    } else if (sendMode === 'individual') {
      setPhone(resolvedContact.contact);
    }
  }, [sendMode, studentContact.contact, resolvedContact.contact]);

  const [selectedArrivalTime, setSelectedArrivalTime] = useState('15');
  const [copied, setCopied] = useState(false);
  const [customMessage, setCustomMessage] = useState<string | null>(null);

  const arrivalOptions = React.useMemo(() => [
    { value: '5', label: msgT('5 دقايق', '5 mins', '5 Min') },
    { value: '10', label: msgT('10 دقايق', '10 mins', '10 Min') },
    { value: '15', label: msgT('15 دقيقة', '15 mins', '15 Min') },
    { value: '20', label: msgT('20 دقيقة', '20 mins', '20 Min') },
    { value: '25', label: msgT('25 دقيقة', '25 mins', '25 Min') },
    { value: '30', label: msgT('نص ساعة', '30 mins', '30 Min') },
  ], [currentMsgLang]);

  // Cycle & Homework States
  const [includeCycle, setIncludeCycle] = useState<boolean>(hasCycle);
  const [sessionNumber, setSessionNumber] = useState<number>(defaultSessionNumber);
  const [totalCycleSessions, setTotalCycleSessions] = useState<number>(sessionCount);

  useEffect(() => {
    setSessionNumber(defaultSessionNumber);
    setTotalCycleSessions(sessionCount);
    setIncludeCycle(hasCycle);
  }, [currentTargetLesson?.id, defaultSessionNumber, sessionCount, hasCycle]);

  const handleAdjustSessionNumber = (nextNumber: number) => {
    const clamped = Math.min(totalCycleSessions, Math.max(1, nextNumber));
    setSessionNumber(clamped);
    setCustomMessage(null);

    if (currentTargetLesson) {
      setLessonSessionNumberAnchor(currentTargetLesson, clamped, targetGroup);
    }
  };

  const [includeHomework, setIncludeHomework] = useState<boolean>(Boolean(detectedPreviousHomework));
  const [previousHomework, setPreviousHomework] = useState<string>(detectedPreviousHomework);

  // Message Style: 'confirmation' (تأكيد ميعاد الحصة) vs 'immediate' (بدء الآن / في الطريق)
  const [reminderStyle, setReminderStyle] = useState<'confirmation' | 'immediate'>('confirmation');

  // Declutter UI toggles
  const [showRecipientSettings, setShowRecipientSettings] = useState<boolean>(false);
  const [showHomeworkInput, setShowHomeworkInput] = useState<boolean>(false);

  useEffect(() => {
    setWhatsAppGroupLinkInput(groupWhatsAppLink);
    if (groupWhatsAppLink) {
      setShowWhatsAppGroupSection(true);
    }
  }, [groupWhatsAppLink]);

  useEffect(() => {
    if (detectedPreviousHomework && !previousHomework) {
      setPreviousHomework(detectedPreviousHomework);
      setIncludeHomework(true);
    }
  }, [detectedPreviousHomework]);

  // Format lesson time cleanly for display
  const formattedLessonTime = React.useMemo(() => {
    if (!rawTime) return msgT('المحدد', 'Scheduled', 'Geplant');
    const [hStr, mStr] = rawTime.split(':');
    if (hStr && mStr) {
      let h = parseInt(hStr, 10);
      const isPm = h >= 12;
      if (h > 12) h -= 12;
      if (h === 0) h = 12;
      const period = isPm ? msgT('مساءً', 'PM', 'Uhr') : msgT('صباحاً', 'AM', 'Uhr');
      const timeDisplay = currentMsgLang === 'de' ? `${rawTime} Uhr` : `${h}:${mStr} ${period}`;
      return displayDay 
        ? `${msgT('يوم', 'Day', 'Am')} ${displayDay} ${msgT('الساعة', 'at', 'um')} ${timeDisplay}` 
        : timeDisplay;
    }
    return displayDay ? `${displayDay} ${rawTime}` : rawTime;
  }, [rawTime, displayDay, currentMsgLang]);

  // Generate template according to selected language (Arabic, English, German)
  const generatedMessage = React.useMemo(() => {
    // X-P2-20: the message time carries its AM/PM marker (ص/م in Arabic),
    // so "6:00" can no longer be read as either morning or evening.
    const time12 = formatTimeTo12Hour(rawTime, currentMsgLang === 'ar' ? 'ar' : 'en');
    const isGroup = isMultiStudentGroup || (targetGroup && sendMode === 'group');
    const arrivalLabel = arrivalOptions.find(o => o.value === selectedArrivalTime)?.label || `${selectedArrivalTime} ${msgT('دقيقة', 'mins', 'Min')}`;

    if (currentMsgLang === 'en') {
      const cycleLine = (hasCycle && includeCycle) 
        ? `\n\n🔢 Lesson Number: Session ${sessionNumber} of ${totalCycleSessions}`
        : '';
      const homeworkLine = (includeHomework && previousHomework.trim())
        ? `\n\n📝 Previous Homework to prepare:\n${previousHomework.trim()}`
        : '';
      const enGreeting = getTimeBasedGreeting('en', { isGroup });

      if (isOnline) {
        const intro = reminderStyle === 'immediate'
          ? `${enGreeting}\n\nWe are starting our lesson now.`
          : `${enGreeting}\n\nReminder and confirmation for our lesson scheduled at ${time12}.`;
        const zoomPart = resolvedZoomLink.trim() ? `\n\n🔗 Lesson Link:\n${resolvedZoomLink.trim()}` : '';
        return `${intro}${cycleLine}${homeworkLine}${zoomPart}`;
      } else {
        let intro = '';
        if (reminderStyle === 'immediate') {
          intro = isGroup
            ? `${enGreeting}\n\nI am on my way and will arrive at the group in ${arrivalLabel}.`
            : `${enGreeting}\n\nI am on my way and will arrive in ${arrivalLabel}.`;
        } else {
          intro = isGroup
            ? `${enGreeting}\n\nReminder and confirmation for our group lesson scheduled at ${time12}.`
            : `${enGreeting}\n\nReminder and confirmation for our lesson scheduled at ${time12}.`;
        }
        return `${intro}${cycleLine}${homeworkLine}`;
      }
    }

    if (currentMsgLang === 'de') {
      const cycleLine = (hasCycle && includeCycle) 
        ? `\n\n🔢 Unterrichtsstunde: Lektion ${sessionNumber} von ${totalCycleSessions}`
        : '';
      const homeworkLine = (includeHomework && previousHomework.trim())
        ? `\n\n📝 Hausaufgabe zur Vorbereitung:\n${previousHomework.trim()}`
        : '';
      const deGreeting = getTimeBasedGreeting('de', { isGroup });

      if (isOnline) {
        const intro = reminderStyle === 'immediate'
          ? `${deGreeting}\n\nwir beginnen jetzt mit unserer Unterrichtsstunde.`
          : `${deGreeting}\n\nErinnerung und Terminbestätigung für unsere Unterrichtsstunde um ${rawTime} Uhr.`;
        const zoomPart = resolvedZoomLink.trim() ? `\n\n🔗 Link zur Stunde:\n${resolvedZoomLink.trim()}` : '';
        return `${intro}${cycleLine}${homeworkLine}${zoomPart}`;
      } else {
        let intro = '';
        if (reminderStyle === 'immediate') {
          intro = isGroup
            ? `${deGreeting}\n\nich bin unterwegs und treffe in ${arrivalLabel} bei der Gruppe ein.`
            : `${deGreeting}\n\nich bin unterwegs und treffe in ${arrivalLabel} bei Ihnen ein.`;
        } else {
          intro = isGroup
            ? `${deGreeting}\n\nErinnerung und Terminbestätigung für die Gruppenstunde um ${rawTime} Uhr.`
            : `${deGreeting}\n\nErinnerung und Terminbestätigung für unsere Unterrichtsstunde um ${rawTime} Uhr.`;
        }
        return `${intro}${cycleLine}${homeworkLine}`;
      }
    }

    // Default: Arabic
    const cycleLine = (hasCycle && includeCycle) 
      ? `\n\n🔢 رقم الحصة: الحصة ${sessionNumber} من ${totalCycleSessions}`
      : '';
    const homeworkLine = (includeHomework && previousHomework.trim())
      ? `\n\n📝 واجب الحصة السابقة المطلوب تجهيزه:\n${previousHomework.trim()}`
      : '';
    const arGreeting = getTimeBasedGreeting('ar', { style: 'egyptian', isGroup });

    if (isOnline) {
      const intro = reminderStyle === 'immediate'
        ? `${arGreeting}\n\nهنبدأ الحصة الآن إن شاء الله.`
        : `${arGreeting}\n\nتذكير وتأكيد بموعد حصتنا إن شاء الله الساعة ${time12}.`;
      const zoomPart = resolvedZoomLink.trim() ? `\n\n🔗 لينك الحصة:\n${resolvedZoomLink.trim()}` : '';
      return `${intro}${cycleLine}${homeworkLine}${zoomPart}`;
    } else {
      let intro = '';
      if (reminderStyle === 'immediate') {
        intro = isGroup
          ? `${arGreeting}\n\nأنا في الطريق وهوصل للمجموعة خلال ${arrivalLabel} إن شاء الله.`
          : `${arGreeting}\n\nأنا في الطريق وهوصل لحضرتك خلال ${arrivalLabel} إن شاء الله.`;
      } else {
        intro = isGroup
          ? `${arGreeting}\n\nتذكير وتأكيد بموعد حصة المجموعة إن شاء الله الساعة ${time12}.`
          : `${arGreeting}\n\nتذكير وتأكيد بموعد حصتنا إن شاء الله الساعة ${time12}.`;
      }
      return `${intro}${cycleLine}${homeworkLine}`;
    }
  }, [
    currentMsgLang,
    isOnline, 
    rawTime, 
    resolvedZoomLink, 
    selectedArrivalTime, 
    isMultiStudentGroup, 
    targetGroup, 
    sendMode,
    hasCycle,
    includeCycle,
    sessionNumber,
    totalCycleSessions,
    includeHomework,
    previousHomework,
    reminderStyle,
    arrivalOptions
  ]);

  const activeMessage = customMessage !== null ? customMessage : generatedMessage;
  // Fix165-L: hand-edited message/fields must not vanish on backdrop/X/drag.
  const requestClose = async () => {
    const dirty = (customMessage !== null && customMessage !== generatedMessage)
      || phone !== initialPhone
      || whatsAppGroupLinkInput !== groupWhatsAppLink
      || previousHomework !== detectedPreviousHomework;
    if (!dirty || await inAppConfirm(_t('لديك تعديلات غير محفوظة على نص الرسالة. هل تريد الإغلاق وفقدانها؟', 'You have unsaved edits to the message. Close and discard them?', 'Ungespeicherte Änderungen an der Nachricht. Schließen und verwerfen?'))) onClose();
  };

  // Save WhatsApp group link
  const handleSaveWhatsAppGroupLink = () => {
    if (isSavingWhatsAppLink || !targetGroup || !whatsAppGroupLinkInput.trim()) return;
    // Review 13 #64: a wrong link must not save as success — validate
    // (and normalize) exactly like the send path does.
    const validLink = resolveGroupInviteLink(whatsAppGroupLinkInput.trim());
    if (!validLink) {
      setWhatsAppSaveSuccess(false);
      inAppToast(_t('رابط مجموعة واتساب غير صالح — يجب أن يكون رابط دعوة chat.whatsapp.com. لم يُحفظ شيء.', 'The WhatsApp group link is invalid — it must be a chat.whatsapp.com invite link. Nothing was saved.', 'Der WhatsApp-Gruppenlink ist ungültig — es muss ein chat.whatsapp.com-Einladungslink sein. Nichts wurde gespeichert.'));
      return;
    }
    setIsSavingWhatsAppLink(true);
    updateGroup(targetGroup.id, { whatsAppGroupLink: validLink });
    setTimeout(() => {
      setIsSavingWhatsAppLink(false);
      setWhatsAppSaveSuccess(true);
      setTimeout(() => setWhatsAppSaveSuccess(false), 2000);
    }, 400);
  };

  // Zoom links are read-only here; Zoom API sync is the sole source of truth.

  const handleCopyText = async () => {
    // Review 13 #64: 'copied' only after the clipboard write actually
    // succeeds — a rejected write used to report success.
    try {
      await navigator.clipboard.writeText(activeMessage);
    } catch {
      setCopied(false);
      inAppToast(_t('تعذّر النسخ — انسخ النص يدوياً.', 'Copy failed — please copy the text manually.', 'Kopieren fehlgeschlagen — bitte Text manuell kopieren.'));
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSendWhatsApp = async () => {
    if (isOnline && !resolvedZoomLink.trim()) {
      inAppToast(_t('برجاء إضافة رابط الزووم أولاً قبل إرسال التذكير.', 'Please add the Zoom link before sending the reminder.', 'Bitte fügen Sie zuerst den Zoom-Link hinzu.'));
      return;
    }

    if (sendMode === 'student') {
      // NOTE: targetRecipient 'student' is essential here — without it the
      // resolver prefers the (mandatory) parent phone and the student tab
      // would send to the parent instead of the student.
      const resolvedSt = resolveStudentContact();
      if (!resolvedSt.hasContact || resolvedSt.type !== 'student') {
        inAppToast(_t('رقم تليفون الطالب غير مسجل.', 'Student phone number is not registered.', 'Telefonnummer des Schülers ist nicht hinterlegt.'));
        return;
      }
      try {
        navigator.clipboard.writeText(activeMessage);
      } catch (e) {}
      const url = buildWhatsAppUrl(resolvedSt.contact, activeMessage);
      openWhatsAppUrl(url);
      return;
    }

    const isGroupMode = isMultiStudentGroup || (targetGroup && sendMode === 'group');

    if (isGroupMode) {
      // Review 12 #16: normalize (add https://) and validate the
      // invite link — a schemeless link opened a blank page. A stored
      // but invalid link fails honestly instead of opening blank;
      // no link keeps the wa.me picker fallback.
      const storedLink = (whatsAppGroupLinkInput.trim() || groupWhatsAppLink).trim();
      const activeLink = resolveGroupInviteLink(storedLink);
      if (storedLink && !activeLink) {
        inAppToast(_t('رابط مجموعة واتساب غير صالح — يجب أن يكون رابط دعوة chat.whatsapp.com. لم يُفتح شيء.', 'The WhatsApp group link is invalid — it must be a chat.whatsapp.com invite link. Nothing was opened.', 'Der WhatsApp-Gruppenlink ist ungültig — es muss ein chat.whatsapp.com-Einladungslink sein. Es wurde nichts geöffnet.'));
        return;
      }
      // Review20 #9: invite link carries no text — open only after
      // the copy actually succeeded, else stale clipboard gets pasted.
      const opened = await copyTextThenOpenWhatsApp(
        activeMessage,
        activeLink ? buildWhatsAppGroupUrl(activeLink) : buildWhatsAppUrl('', activeMessage)
      );
      if (!opened) {
        inAppToast(_t('تعذّر نسخ نص التذكير — انسخه يدوياً قبل فتح الجروب. لم يُفتح شيء.', 'Could not copy the reminder text — copy it manually before opening the group. Nothing was opened.', 'Erinnerungstext konnte nicht kopiert werden – bitte manuell kopieren. Nichts wurde geöffnet.'));
        return;
      }
      try {
        /* confetti removed */
      } catch (e) {
        // ignore
      }
      return;
    }

    const url = buildWhatsAppUrl(phone, activeMessage);
    openWhatsAppUrl(url);
    try {
      /* confetti removed */
    } catch (e) {
      // ignore
    }
  };

  // Send the same message to the student's own number (shortcut shown under
  // the main button in parent mode; in student mode the main button already
  // sends to the student). Same Zoom-link gate as the main send.
  const handleSendToStudent = () => {
    if (isOnline && !resolvedZoomLink.trim()) {
      inAppToast(_t('برجاء إضافة رابط الزووم أولاً قبل إرسال التذكير.', 'Please add the Zoom link before sending the reminder.', 'Bitte fügen Sie zuerst den Zoom-Link hinzu.'));
      return;
    }
    const resolvedSt = resolveStudentContact();
    if (!resolvedSt.hasContact || resolvedSt.type !== 'student') {
      inAppToast(_t('رقم تليفون الطالب غير مسجل.', 'Student phone number is not registered.', 'Telefonnummer des Schülers ist nicht hinterlegt.'));
      return;
    }
    try {
      navigator.clipboard.writeText(activeMessage);
    } catch (e) {}
    const url = buildWhatsAppUrl(resolvedSt.contact, activeMessage);
    openWhatsAppUrl(url);
  };

  const handleSendToFirstParent = (studentToTarget = firstStudent) => {
    if (!studentToTarget) {
      inAppToast(_t('لا يوجد طالب مسجل.', 'No student found.', 'Kein Schüler gefunden.'));
      return;
    }
    const resolved = resolveStudentWhatsAppContact(studentToTarget);
    if (!resolved.hasContact) {
      inAppToast(_t(`بيانات التواصل (رقم هاتف أو يوزر نيم واتساب) لولي أمر الطالب (${studentToTarget.name}) غير مسجلة في بيانات الطالب.`, `Contact information for parent of (${studentToTarget.name}) is missing.`, `Kontaktdaten für die Eltern von (${studentToTarget.name}) fehlen.`));
      return;
    }
    if (isOnline && !resolvedZoomLink.trim()) {
      inAppToast(_t('برجاء إضافة رابط الزووم أولاً قبل إرسال التذكير.', 'Please add the Zoom link before sending the reminder.', 'Bitte fügen Sie zuerst den Zoom-Link hinzu.'));
      return;
    }

    const finalMsg = activeMessage;
    const url = buildWhatsAppUrl(resolved.contact, finalMsg);
    openWhatsAppUrl(url);
    try {
      /* confetti removed */
    } catch (e) {
      // ignore
    }
  };

  return (
    <div 
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          void requestClose();
        }
      }}
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 pb-0 overflow-y-auto font-sans"
    >
      <div role="dialog" aria-modal="true" aria-label={_t('تأكيد موعد الحصة', 'Confirm Lesson Schedule', 'Terminbestätigung')} 
        onClick={(e) => e.stopPropagation()}
        className="bg-surface border border-surface-border rounded-t-[26px] sm:rounded-2xl mb-0 w-full max-w-lg shadow-2xl overflow-hidden animate-scale-up text-text-main flex flex-col max-h-[92dvh] sm:max-h-[85vh]"
      >
        <div data-sheet-handle className="w-12 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto mt-2 sm:hidden shrink-0" />

        {/* 1. Header - Clean & Compact */}
        <div className="bg-surface border-b border-surface-border px-4 py-3 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl shrink-0 bg-primary-soft text-primary border border-primary-border/60">
              {isOnline ? <Video className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="text-sm font-black text-text-main truncate">
                  {targetGroup?.name || targetStudent?.name || _t('تأكيد موعد الحصة', 'Confirm Lesson Schedule', 'Terminbestätigung')}
                </h3>
                <span className="text-[10px] font-bold bg-primary-soft text-primary border border-primary-border px-1.5 py-0.5 rounded-md shrink-0">
                  {isOnline ? _t('أونلاين', 'Online', 'Online') : _t('حضوري', 'In-Person', 'Präsenz')} • {formattedLessonTime}
                </span>
              </div>
              <p className="text-[11px] text-text-muted truncate mt-0.5">
                {_t('تأكيد الموعد والتذكير عبر واتساب', 'Schedule Confirmation & Reminder via WhatsApp', 'Terminbestätigung via WhatsApp')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ReportLanguageToggle
              showLabel={false}
              onLanguageChange={() => setCustomMessage(null)}
            />
            <button aria-label={_t('إغلاق', 'Close', 'Schließen')}
              type="button"
              onClick={requestClose}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-1.5 bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-800 text-text-muted hover:text-text-main rounded-full transition-colors cursor-pointer shrink-0"
              title={_t('إغلاق', 'Close', 'Schließen')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto min-h-0 overscroll-contain flex flex-col">

        {/* 2. Destination Strip - Clean & Expandable */}
        <div className="px-4 py-2 bg-slate-50 dark:bg-slate-900/40 border-b border-surface-border text-xs flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0 text-text-muted">
            <span className="text-text-main font-bold shrink-0 flex items-center gap-1">
              {isMultiStudentGroup || sendMode === 'group' ? (
                <>
                  <Users className="w-3.5 h-3.5 text-primary" />
                  <span>{_t('الجروب:', 'Group:', 'Gruppe:')}</span>
                </>
              ) : sendMode === 'student' ? (
                <>
                  <Phone className="w-3.5 h-3.5 text-primary" />
                  <span>{_t('الطالب:', 'Student:', 'Schüler:')}</span>
                </>
              ) : (
                <>
                  <Phone className="w-3.5 h-3.5 text-primary" />
                  <span>{_t('ولي الأمر:', 'Parent:', 'Eltern:')}</span>
                </>
              )}
            </span>
            <span className="font-semibold text-text-main truncate">
              {isMultiStudentGroup || sendMode === 'group' 
                ? (targetGroup?.name || _t('جروب الواتساب', 'WhatsApp Group', 'WhatsApp-Gruppe')) 
                : (targetStudent ? `${targetStudent.name} (${phone || _t('غير مسجل', 'Not set', 'Nicht hinterlegt')})` : phone)}
            </span>
            {isMultiStudentGroup && groupStudents.length > 0 && (
              <span className="text-[10px] font-bold bg-primary/10 text-primary px-1.5 py-0.2 rounded shrink-0">
                {groupStudents.length} {_t('طلاب', 'Students', 'Schüler')}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowRecipientSettings(!showRecipientSettings)}
            className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <span>{showRecipientSettings ? _t('إخفاء', 'Hide', 'Ausblenden') : _t('تعديل', 'Edit', 'Bearbeiten')}</span>
          </button>
        </div>

        {/* Collapsible Destination Settings (Only if clicked) */}
        {showRecipientSettings && (
          <div className="px-4 py-2.5 bg-surface-hover/60 border-b border-surface-border space-y-2 text-xs shrink-0 animate-fade-in">
            {(isSingleStudentGroup || targetStudent) && (
              <div className="flex bg-surface p-0.5 rounded-lg border border-surface-border gap-1 max-w-sm">
                <button
                  type="button"
                  onClick={() => setSendMode('individual')}
                  className={`flex-1 py-1 px-2 rounded-md text-[11px] font-bold transition-all ${
                    sendMode === 'individual' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted'
                  }`}
                >
                  {_t('ولي الأمر', 'Parent', 'Eltern')}
                </button>
                {targetStudent?.studentPhone && (
                  <button
                    type="button"
                    onClick={() => setSendMode('student')}
                    className={`flex-1 py-1 px-2 rounded-md text-[11px] font-bold transition-all ${
                      sendMode === 'student' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted'
                    }`}
                  >
                    {_t('الطالب نفسه', 'Student', 'Schüler')}
                  </button>
                )}
                {!isMultiStudentGroup && (
                  <button
                    type="button"
                    onClick={() => setSendMode('group')}
                    className={`flex-1 py-1 px-2 rounded-md text-[11px] font-bold transition-all ${
                      sendMode === 'group' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted'
                    }`}
                  >
                    {_t('جروب الواتساب', 'WhatsApp Group', 'Gruppe')}
                  </button>
                )}
              </div>
            )}

            {(isMultiStudentGroup || sendMode === 'group') ? (
              <div className="flex gap-2">
                <input
                  type="url"
                  value={whatsAppGroupLinkInput}
                  onChange={(e) => setWhatsAppGroupLinkInput(e.target.value)}
                  placeholder="https://chat.whatsapp.com/..."
                  className="flex-1 bg-background border border-surface-border rounded-xl px-3 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                  dir="ltr"
                />
                <button
                  type="button"
                  onClick={handleSaveWhatsAppGroupLink}
                  disabled={!whatsAppGroupLinkInput.trim()}
                  aria-disabled={isSavingWhatsAppLink}
                  className="bg-primary hover:bg-primary-hover text-white px-3 py-1.5 rounded-xl font-bold text-xs shrink-0 cursor-pointer aria-disabled:opacity-50 disabled:opacity-50"
                >
                  {whatsAppSaveSuccess ? _t('تم الحفظ', 'Saved', 'Gespeichert') : _t('حفظ', 'Save', 'Speichern')}
                </button>
              </div>
            ) : (
              <input inputMode="tel" autoComplete="tel"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={_t('010xxxxxxxx أو @username', 'Phone or @username', 'Telefon oder @username')}
                className="w-full bg-background border border-surface-border rounded-xl px-3 py-1.5 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-primary"
                dir="ltr"
              />
            )}
          </div>
        )}

        {/* 3. Quick Options Bar - Compact Chips in a Single Row */}
        <div className="px-4 pt-3 pb-2 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            {/* Style Switcher (Segmented Control) */}
            <div className="flex items-center bg-surface-hover p-0.5 rounded-xl border border-surface-border text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setReminderStyle('confirmation');
                  setCustomMessage(null);
                }}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  reminderStyle === 'confirmation'
                    ? 'bg-primary text-white shadow-2xs font-black'
                    : 'text-text-muted hover:text-text-main'
                }`}
              >
                {_t('تأكيد الميعاد', 'Confirm Time', 'Termin bestätigen')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setReminderStyle('immediate');
                  setCustomMessage(null);
                }}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  reminderStyle === 'immediate'
                    ? 'bg-primary text-white shadow-2xs font-black'
                    : 'text-text-muted hover:text-text-main'
                }`}
              >
                {isOnline ? _t('بدء الآن', 'Start Now', 'Jetzt starten') : _t('في الطريق', 'On My Way', 'Unterwegs')}
              </button>
            </div>

            {/* Feature Chips: Cycle & Homework */}
            <div className="flex items-center gap-1.5">
              {/* Cycle Chip */}
              {hasCycle && (
                <div className={`flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-bold transition-all select-none ${
                  includeCycle
                    ? 'bg-primary/10 border-primary/30 text-primary'
                    : 'bg-surface border-surface-border text-text-muted opacity-50'
                }`}>
                  <button
                    type="button"
                    onClick={() => {
                      setIncludeCycle(!includeCycle);
                      setCustomMessage(null);
                    }}
                    className="flex items-center gap-1 cursor-pointer"
                    title={_t('تضمين رقم الحصة في السايكل', 'Include session number in cycle', 'Lektionsnummer einbinden')}
                  >
                    <Hash className="w-3.5 h-3.5" />
                    <span>{_t('الحصة', 'Lesson', 'Lektion')} {sessionNumber}/{totalCycleSessions}</span>
                  </button>

                  {includeCycle && (
                    <div className="flex items-center border-r border-primary/25 pr-1 mr-0.5">
                      <button
                        type="button"
                        onClick={() => handleAdjustSessionNumber(sessionNumber - 1)}
                        disabled={sessionNumber <= 1}
                        className="min-h-11 min-w-11 rounded hover:bg-primary/20 flex items-center justify-center text-xs font-black disabled:opacity-30 cursor-pointer"
                        title={_t('الحصة السابقة', 'Previous Session', 'Vorherige Lektion')}
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAdjustSessionNumber(sessionNumber + 1)}
                        disabled={sessionNumber >= totalCycleSessions}
                        className="min-h-11 min-w-11 rounded hover:bg-primary/20 flex items-center justify-center text-xs font-black disabled:opacity-30 cursor-pointer"
                        title={_t('الحصة التالية', 'Next Session', 'Nächste Lektion')}
                      >
                        +
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Homework Chip */}
              <div className={`flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-bold transition-all select-none ${
                includeHomework
                  ? 'bg-primary-soft border-primary-border text-primary'
                  : 'bg-surface border-surface-border text-text-muted opacity-50'
              }`}>
                <button
                  type="button"
                  onClick={() => {
                    setIncludeHomework(!includeHomework);
                    setCustomMessage(null);
                  }}
                  className="flex items-center gap-1 cursor-pointer"
                  title={_t('تضمين واجب الحصة السابقة', 'Include previous homework', 'Hausaufgabe einbinden')}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{_t('الواجب', 'Homework', 'Hausaufgabe')}</span>
                </button>
                {includeHomework && (
                  <button
                    type="button"
                    onClick={() => setShowHomeworkInput(!showHomeworkInput)}
                    className="text-[10px] underline cursor-pointer pr-0.5 hover:opacity-80"
                    title={_t('تعديل نص الواجب', 'Edit Homework', 'Hausaufgabe bearbeiten')}
                  >
                    {previousHomework ? _t('تعديل', 'Edit', 'Bearbeiten') : _t('إضافة', 'Add', 'Hinzufügen')}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Conditional: Offline arrival times (only when 'في الطريق') */}
          {!isOnline && reminderStyle === 'immediate' && (
            <div className="flex items-center gap-1.5 overflow-x-auto py-1 text-xs">
              <span className="text-[11px] font-bold text-text-muted shrink-0">{_t('الوصول خلال:', 'Arrival in:', 'Ankunft in:')}</span>
              {arrivalOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setSelectedArrivalTime(opt.value);
                    setCustomMessage(null);
                  }}
                  className={`px-2 py-0.5 rounded-lg text-xs font-bold shrink-0 transition-all cursor-pointer border ${
                    selectedArrivalTime === opt.value
                      ? 'bg-primary text-white border-primary shadow-2xs font-black'
                      : 'bg-surface border-surface-border text-text-muted hover:text-text-main'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {/* Conditional: Homework inline edit drawer */}
          {includeHomework && showHomeworkInput && (
            <div className="space-y-1 bg-surface-hover/60 border border-surface-border p-2 rounded-xl text-xs">
              <div className="flex items-center justify-between text-[11px] text-text-muted">
                <span className="font-bold">{_t('نص واجب الحصة السابقة المطلوب تجهيزه:', 'Previous homework text:', 'Hausaufgabentext:')}</span>
                <button
                  type="button"
                  onClick={() => setShowHomeworkInput(false)}
                  className="text-primary hover:underline font-bold"
                >
                  {_t('تم', 'Done', 'Fertig')}
                </button>
              </div>
              <textarea
                value={previousHomework}
                onChange={(e) => {
                  setPreviousHomework(e.target.value);
                  setCustomMessage(null);
                }}
                rows={2}
                placeholder={_t('اكتب تفاصيل الواجب هنا...', 'Type homework details here...', 'Hausaufgabendetails eingeben...')}
                className="w-full bg-background border border-surface-border rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-primary resize-none text-text-main"
                dir="auto"
              />
            </div>
          )}

          {/* Conditional: Online missing / needs_update / error / pending Zoom link */}
          {shouldShowZoomSyncWarning({ isOnline, resolvedZoomLink }) && (
            <div className={`p-2 rounded-xl flex items-center justify-between gap-2 text-xs border ${
              canonicalZoomStatus.status === 'error'
                ? 'bg-rose-500/10 border-rose-500/25'
                : 'bg-amber-500/10 border-amber-500/25'
            }`}>
              <div className={`flex items-center gap-1.5 font-bold min-w-0 truncate ${
                canonicalZoomStatus.status === 'error'
                  ? 'text-rose-700 dark:text-rose-300'
                  : 'text-amber-700 dark:text-amber-300'
              }`}>
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {canonicalZoomStatus.status === 'needs_update'
                    ? _t('اجتماع Zoom يحتاج تحديث لهذا الموعد', 'Zoom meeting needs update for this slot', 'Zoom-Meeting für diesen Termin muss aktualisiert werden')
                    : canonicalZoomStatus.status === 'error'
                    ? _t('خطأ في مزامنة Zoom لهذا الموعد', 'Zoom sync error for this slot', 'Zoom-Synchronisierungsfehler für diesen Termin')
                    : canonicalZoomStatus.status === 'pending'
                    ? _t('جلسة Zoom بانتظار التحقق والربط', 'Zoom session pending verification', 'Zoom-Sitzung wartet auf Prüfung und Verknüpfung')
                    : _t('رابط الزووم غير مسجل', 'Zoom Link Not Set', 'Zoom-Link fehlt')}
                </span>
              </div>
              <span className={`text-[10px] font-medium shrink-0 ${
                canonicalZoomStatus.status === 'error'
                  ? 'text-rose-700 dark:text-rose-300'
                  : 'text-amber-700 dark:text-amber-300'
              }`}>
                {_t('زامن جلسة Zoom من إدارة Zoom أولاً', 'Sync the Zoom session from Zoom Manager first', 'Synchronisieren Sie die Zoom-Sitzung zuerst im Zoom-Manager')}
              </span>
            </div>
          )}
        </div>

        {/* 4. Message Box - The Hero View */}
        <div className="px-4 pb-3 flex-1 flex flex-col min-h-0">
          <div className="flex items-center justify-between text-[11px] text-text-muted mb-1 px-1">
            <span className="font-bold flex items-center gap-1 text-text-main">
              <MessageSquare className="w-3.5 h-3.5 text-primary" />
              <span>{_t('نص الرسالة (جاهز للإرسال على الواتساب):', 'Message text (ready for WhatsApp):', 'Nachrichtenvorschau für WhatsApp:')}</span>
            </span>
            {customMessage !== null && (
              <button
                type="button"
                onClick={() => setCustomMessage(null)}
                className="text-primary hover:underline font-bold cursor-pointer"
              >
                {_t('استعادة النص التلقائي', 'Reset to Auto Template', 'Zurücksetzen')}
              </button>
            )}
          </div>

          {/* Message Preview Bubble */}
          <div className="relative bg-primary-soft/20 border border-primary-border/40 rounded-2xl p-3 sm:p-3.5 shadow-2xs flex-1 flex flex-col min-h-[110px] sm:min-h-[140px]">
            <textarea
              value={activeMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              className="w-full flex-1 bg-transparent text-text-main font-medium text-xs sm:text-[13px] leading-relaxed resize-none focus:outline-none min-h-[80px]"
              dir="auto"
            />
            <div className="flex items-center justify-between border-t border-primary-border/30 pt-1.5 text-[10px] text-text-muted select-none">
              <span>{_t('يمكنك تعديل أي جزء من النص مباشرة ✍️', 'You can edit any part of the text directly ✍️', 'Text kann direkt bearbeitet werden ✍️')}</span>
              <span className="font-mono dir-ltr font-bold text-primary">
                {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ✓✓
              </span>
            </div>
          </div>
        </div>
        </div>

        {/* 5. Action Footer - Minimalist & Punchy */}
        <div className="p-3 sm:p-4 bg-slate-50 dark:bg-slate-900/60 border-t border-surface-border flex flex-col gap-2 shrink-0 pb-safe-bottom sm:pb-4">
          <div className="flex items-center gap-2">
            {/* Primary WhatsApp Action */}
            <button
              type="button"
              onClick={handleSendWhatsApp}
              className="flex-1 bg-primary hover:bg-primary-hover text-white font-black text-xs sm:text-sm py-2.5 sm:py-3 px-3 sm:px-4 rounded-xl shadow-lg shadow-primary/20 active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer min-h-[44px] min-w-0"
            >
              <Send className="w-4 h-4 fill-white shrink-0" />
              <span className="truncate">
                {isMultiStudentGroup || (targetGroup && sendMode === 'group')
                  ? ((whatsAppGroupLinkInput.trim() || groupWhatsAppLink)
                      ? _t(`إرسال لجروب الواتساب (${targetGroup?.name || 'الجروب'})`, `Send to WhatsApp Group (${targetGroup?.name || 'Group'})`, `An WhatsApp-Gruppe senden (${targetGroup?.name || 'Gruppe'})`)
                      : _t(`فتح واتساب (${targetGroup?.name || 'الجروب'})`, `Open WhatsApp (${targetGroup?.name || 'Group'})`, `WhatsApp öffnen (${targetGroup?.name || 'Gruppe'})`))
                  : sendMode === 'student'
                    ? _t(`إرسال للطالب عبر واتساب`, `Send to Student via WhatsApp`, `An Schüler per WhatsApp senden`)
                    : _t(`إرسال عبر واتساب`, `Send via WhatsApp`, `Über WhatsApp senden`)}
              </span>
            </button>

            {/* Quick Copy Button */}
            <button
              type="button"
              onClick={handleCopyText}
              className="bg-surface hover:bg-surface-hover border border-surface-border text-text-main font-bold text-xs py-2.5 sm:py-3 px-3.5 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0 min-h-[44px]"
              title={_t('نسخ نص الرسالة', 'Copy message text', 'Nachrichtentext kopieren')}
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-primary font-bold">{_t('تم النسخ', 'Copied', 'Kopiert')}</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-text-muted shrink-0" />
                  <span>{_t('نسخ', 'Copy', 'Kopieren')}</span>
                </>
              )}
            </button>
          </div>

          {/* Secondary parent send option if in group mode */}
          {targetGroup && (isMultiStudentGroup || sendMode === 'group') && firstStudent && (
            <div className="text-center pt-0.5">
              <button
                type="button"
                onClick={() => handleSendToFirstParent(firstStudent)}
                className="text-[11px] font-bold text-text-muted hover:text-primary transition-colors cursor-pointer inline-flex items-center gap-1 truncate max-w-full"
              >
                <span className="truncate">{_t(`أو إرسال فردي لولي أمر (${firstStudent.name})`, `Or send individually to parent of (${firstStudent.name})`, `Oder einzeln an Eltern von (${firstStudent.name}) senden`)}</span>
              </button>
            </div>
          )}

          {/* Secondary send-to-student option (parent mode only: in student mode
              the main button already sends to the student). Shown only when the
              student has their own WhatsApp contact, different from the parent's. */}
          {!isMultiStudentGroup && sendMode === 'individual' && targetStudent && hasDistinctStudentContact && (
            <div className="text-center pt-0.5">
              <button
                type="button"
                onClick={handleSendToStudent}
                className="text-[11px] font-bold text-text-muted hover:text-primary transition-colors cursor-pointer inline-flex items-center gap-1 truncate max-w-full"
              >
                <span className="truncate">{_t(`أو إرسال للطالب (${targetStudent.name}) عبر واتساب`, `Or send to the student (${targetStudent.name}) via WhatsApp`, `Oder an den Schüler (${targetStudent.name}) per WhatsApp senden`)}</span>
              </button>
            </div>
          )}
        </div>

      </div>
    </div>
  );
};
