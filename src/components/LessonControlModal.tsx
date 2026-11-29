import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { storage } from '../services/storageService';
import { Lesson, Student, AttendanceStatus, HomeworkStatus, PaymentStatus, LessonReport, StudentSessionPerformance, GrainLessonMetadata } from '../types';
import { 
  X, Play, Pause, Square, Video, MapPin, Send, Phone, CheckCircle2, Check,
  Clock, AlertCircle, Sparkles, FileText, Award, DollarSign, ExternalLink, Navigation,
  Zap, UserPlus, XCircle, Ban, Edit2, Plus, Minus, ClipboardCheck, Wallet, Landmark,
  MessageCircle, Users, Copy, Trash2, RefreshCw, BookOpen, Link2
} from 'lucide-react';
import { ParentSummaryModal } from './ParentSummaryModal';
import { StudentSessionPerformanceSelector } from './StudentSessionPerformanceSelector';
import { ArabicParentReportModal } from './ArabicParentReportModal';
import { LessonReminderModal } from './LessonReminderModal';
import { HomeworkFollowUpModal } from './HomeworkFollowUpModal';
import { GroupProfileModal } from './GroupProfileModal';
import { GrainLessonMatcherPanel } from './GrainLessonMatcherPanel';
import { GrainTitlePicker } from './GrainTitlePicker';
import {
  ReportPresetPicker,
  HOMEWORK_REPORT_PRESETS,
  EXPLANATION_REPORT_PRESETS,
} from './ReportPresetPicker';
import { LernstudioHomeworkModal } from '../shared/components/LernstudioHomeworkModal';
import { useSyncedHomeworkData } from '../hooks/useSyncedHomeworkData';
import { resolveLinkedOnlineHomeworkForLesson } from '../utils/lessonHomeworkLinkUtils';
import { getPendingHomeworkFollowUps } from '../utils/homeworkFollowUpUtils';
import { buildWhatsAppUrl, formatWhatsAppPhone, resolveStudentWhatsAppContact } from '../utils/phoneUtils';
import { getTeacherArabicName, getTeacherEnglishName } from '../utils/teacherUtils';
import { calculateSequentialSessionNumber, resolveLessonCycleNumber, computeStartingSessionNumberForTargetLesson, isGroupPerLesson, shouldShowLessonPaymentCollection, findStudentsMissingGrades, resolveEffectiveLessonPaid } from '../utils/lessonUtils';
import { getStudentCyclePricing } from '../utils/paymentUtils';
import { isStudentMatchingLessonWeek } from '../utils/scheduleUtils';
import { resolveCanonicalZoomLinkStatus } from '../services/zoomSessionStandardizer';

export const LessonControlModal: React.FC = () => {
  const { 
    selectedLesson, 
    closeLessonControl, 
    saveLessonReport, 
    cancelLesson, 
    updateLesson, 
    updateGroup,
    students, 
    profile, 
    groups, 
    lessons,
    getFullLessonsSnapshot,
    setLessonSessionNumberAnchor,
    groupWeeklySessions,
    convertQuickLessonToStudent,
    activeLessonSession,
    startActiveLessonTimer,
    pauseActiveLessonTimer,
    resumeActiveLessonTimer,
    endActiveLessonTimer,
    t,
    _t,
    triggerToast,
    financeAccounts,
    markCyclePaymentPaid,
    updateLessonPaymentStatus,
    payments,
    lernstudioSets
  } = useApp();

  const { assignments: syncedHomeworkAssignments, currentOwnerUid: homeworkOwnerUid } = useSyncedHomeworkData();

  // Cancel Lesson state
  const [showCancelPrompt, setShowCancelPrompt] = useState(false);
  const [cancelReasonNote, setCancelReasonNote] = useState('');

  // Background & Stopwatch persistent timer state

  const [timerSeconds, setTimerSeconds] = useState(0);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [showReportForm, setShowReportForm] = useState(false);
  const [isEditingReport, setIsEditingReport] = useState(false);
  const [showParentSummaryModal, setShowParentSummaryModal] = useState(false);
  const [showArabicParentReportModal, setShowArabicParentReportModal] = useState(false);
  const [showGroupProfile, setShowGroupProfile] = useState(false);

  // Form state for lesson report
  const [attendance, setAttendance] = useState<AttendanceStatus>('present');
  const [studentAttendance, setStudentAttendance] = useState<Record<string, AttendanceStatus>>({});
  
  // Brand new Session Report Fields (Unifying lesson & student details)
  const [lessonWhatWasTaught, setLessonWhatWasTaught] = useState('');
  const [lessonNextHomework, setLessonNextHomework] = useState('');
  const [onlineHomeworkAssignmentId, setOnlineHomeworkAssignmentId] = useState('');
  const [onlineHomeworkShortId, setOnlineHomeworkShortId] = useState('');
  const [onlineHomeworkTitle, setOnlineHomeworkTitle] = useState('');
  const [showOnlineHomeworkModal, setShowOnlineHomeworkModal] = useState(false);
  const [copiedOnlineHwLink, setCopiedOnlineHwLink] = useState(false);
  const [lessonPreviousHomework, setLessonPreviousHomework] = useState('');
  const [lessonRecordingLink, setLessonRecordingLink] = useState('');
  const [lessonRecordingLink2, setLessonRecordingLink2] = useState('');
  const [showRecordingLink2, setShowRecordingLink2] = useState(false);
  const [lessonZoomMeetingLink, setLessonZoomMeetingLink] = useState('');
  const [lessonGrainMeta, setLessonGrainMeta] = useState<GrainLessonMetadata | undefined>(undefined);
  const [studentHomeworkDone, setStudentHomeworkDone] = useState<Record<string, 'yes' | 'no' | 'none'>>({});
  const [studentDictationGrade, setStudentDictationGrade] = useState<Record<string, number>>({});
  const [studentExamGrade, setStudentExamGrade] = useState<Record<string, number>>({});
  const [studentHomeworkGrade, setStudentHomeworkGrade] = useState<Record<string, number>>({});
  const [studentNotes, setStudentNotes] = useState<Record<string, string>>({});
  const [studentPerformance, setStudentPerformance] = useState<Record<string, StudentSessionPerformance>>({});
  // Grades/level nudge: shown once per save attempt when present students
  // have no grades/rating at all. Never blocks saving — "تخطي" saves now.
  const [gradesNudge, setGradesNudge] = useState<{ students: { studentId: string; studentName: string }[] } | null>(null);
  const gradesNudgeSkippedRef = useRef(false);

  // Helper to find previous homework from earlier lesson
  const detectedPreviousHomework = React.useMemo(() => {
    if (!selectedLesson) return '';
    if (selectedLesson.report?.arabicPreviousHomework?.trim()) {
      return selectedLesson.report.arabicPreviousHomework.trim();
    }
    if (selectedLesson.report?.previousHomeworkDescription?.trim()) {
      return selectedLesson.report.previousHomeworkDescription.trim();
    }

    const groupId = selectedLesson.groupId;
    const studentId = selectedLesson.studentId;
    const studentName = (selectedLesson.studentName || '').trim().toLowerCase();

    const candidateLessons = (lessons || []).filter(l => {
      if (l.id === selectedLesson.id) return false;
      if (l.deleted) return false;
      if (l.status === 'cancelled') return false;

      const matchGroup = groupId && l.groupId === groupId;
      const matchStudent = (studentId && (l.studentId === studentId || l.report?.studentAttendance?.[studentId] !== undefined)) ||
        (studentName && l.studentName && l.studentName.trim().toLowerCase() === studentName);

      return Boolean(matchGroup || matchStudent);
    });

    if (candidateLessons.length === 0) return '';

    candidateLessons.sort((a, b) => {
      const timeA = new Date(`${a.date}T${a.time || '00:00'}`).getTime();
      const timeB = new Date(`${b.date}T${b.time || '00:00'}`).getTime();
      if (!isNaN(timeA) && !isNaN(timeB) && timeA !== timeB) {
        return timeB - timeA;
      }
      return (b.sessionNumber || 0) - (a.sessionNumber || 0);
    });

    const currentLessonTime = new Date(`${selectedLesson.date}T${selectedLesson.time || '00:00'}`).getTime();

    const earlierLesson = candidateLessons.find(l => {
      const lTime = new Date(`${l.date}T${l.time || '00:00'}`).getTime();
      const isPrior = !isNaN(currentLessonTime) && !isNaN(lTime) ? lTime <= currentLessonTime : true;
      const hw = l.report?.arabicHomeworkRequired || l.report?.homeworkDescription || l.report?.homeworkTitle || l.homeworkDescription || l.homeworkTitle;
      return isPrior && Boolean(hw && hw.trim());
    });

    const targetPrevLesson = earlierLesson || candidateLessons.find(l => {
      const hw = l.report?.arabicHomeworkRequired || l.report?.homeworkDescription || l.report?.homeworkTitle || l.homeworkDescription || l.homeworkTitle;
      return Boolean(hw && hw.trim());
    });

    if (targetPrevLesson) {
      return (
        targetPrevLesson.report?.arabicHomeworkRequired ||
        targetPrevLesson.report?.homeworkDescription ||
        targetPrevLesson.report?.homeworkTitle ||
        targetPrevLesson.homeworkDescription ||
        targetPrevLesson.homeworkTitle ||
        ''
      ).trim();
    }
    return '';
  }, [lessons, selectedLesson]);

  const [homeworkStatus, setHomeworkStatus] = useState<HomeworkStatus>('assigned');
  const [homeworkTitle, setHomeworkTitle] = useState('');
  const [homeworkDescription, setHomeworkDescription] = useState('');
  const [quizScore, setQuizScore] = useState<number>(0);
  const [examScore, setExamScore] = useState<number>(0);
  const [participationScore, setParticipationScore] = useState<number>(0);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('paid');
  const [amountPaid, setAmountPaid] = useState<number>(0);
  const [packageChoice, setPackageChoice] = useState<number>(selectedLesson?.totalSessionsInPackage || 4);
  const [teacherNotes, setTeacherNotes] = useState('');
  const [studentPayments, setStudentPayments] = useState<Record<string, { status: PaymentStatus; amount: number }>>({});
  const [reminderCopied, setReminderCopied] = useState(false);
  const [showLessonReminderModal, setShowLessonReminderModal] = useState(false);
  const [showFollowUpModal, setShowFollowUpModal] = useState(false);
  const [dismissFollowUpBanner, setDismissFollowUpBanner] = useState(false);

  // Cycle session override state
  const [isEditingSessionNumber, setIsEditingSessionNumber] = useState(false);
  const [customSessionNumber, setCustomSessionNumber] = useState<number | null>(null);
  const [cycleSaveToast, setCycleSaveToast] = useState<string | null>(null);

  // Payment Status & Receiving Account Controls (Integrated with Finance System)
  const [isLessonPaid, setIsLessonPaid] = useState<boolean>(selectedLesson?.paymentStatus === 'paid');
  const [paymentAmountInput, setPaymentAmountInput] = useState<number>(() => {
    return selectedLesson?.amountPaid || selectedLesson?.amountDue || 200;
  });
  const [selectedReceivingAccountId, setSelectedReceivingAccountId] = useState<string>(() => {
    return financeAccounts.find(a => !a.deleted)?.id || 'acc_main_cash';
  });
  const [paymentToastMessage, setPaymentToastMessage] = useState<string | null>(null);

  useEffect(() => {
    setCustomSessionNumber(null);
    setIsEditingSessionNumber(false);
    setCycleSaveToast(null);
  }, [selectedLesson?.id]);

  // Check pending follow-ups for this group
  const pendingFollowUps = getPendingHomeworkFollowUps(lessons, groups);
  const groupPendingFollowUp = selectedLesson?.groupId 
    ? pendingFollowUps.find(p => p.groupId === selectedLesson.groupId)
    : null;

  // Group students for bulk/individual attendance
  const groupStudents = selectedLesson?.groupId 
    ? students.filter(s => s.groupId === selectedLesson.groupId && !s.deleted && s.status !== 'archived')
    : [];

  const lastInitializedLessonIdRef = useRef<string | null>(null);

  // Offline (in-person) lessons are paid on the spot, so the group student
  // payment map defaults to 'paid' for them. A SAVED status always wins: if
  // Abdo previously marked a student unpaid, that stays unpaid. Students
  // with no saved entry at all also default to paid for offline lessons
  // (they can still be marked unpaid from the payment card).
  // Lesson type is 'online' | 'offline' (LessonType); there is no
  // `type === 'offline'` check in the payment logic anywhere else.
  const buildInitialStudentPayments = (
    saved: Record<string, any> | undefined
  ): Record<string, { status: PaymentStatus; amount: number }> => {
    const isOfflineLesson = selectedLesson?.type === 'offline' && selectedLesson?.status !== 'cancelled';
    const initialMap: Record<string, { status: PaymentStatus; amount: number }> = {};
    if (saved) {
      Object.entries(saved).forEach(([stId, pDetail]: [string, any]) => {
        if (pDetail) {
          // Saved entries come in two shapes: the toggle writes
          // `paymentStatus`, the report map writes `status`. Read both —
          // reading only `status` silently dropped toggle-written entries
          // and the offline default overwrote an explicit unpaid mark.
          initialMap[stId] = {
            status: pDetail.status || pDetail.paymentStatus || (isOfflineLesson ? 'paid' : 'pending'),
            amount: typeof pDetail.amount === 'number' ? pDetail.amount : (typeof pDetail.amountPaid === 'number' ? pDetail.amountPaid : 0)
          };
        }
      });
    }
    if (isOfflineLesson) {
      activeLessonStudents.forEach(st => {
        if (!initialMap[st.id]) {
          initialMap[st.id] = { status: 'paid', amount: 0 };
        }
      });
    }
    return initialMap;
  };

  // Initialize report form strictly when a NEW lesson is opened
  useEffect(() => {
    if (!selectedLesson) {
      lastInitializedLessonIdRef.current = null;
      return;
    }

    // Guard: Only initialize form state when opening a new/different lesson!
    // If the modal is already open for this lesson, NEVER reset or wipe user input
    // when updating properties on the same lesson (e.g. editing session number, toggling payments, etc.)
    if (lastInitializedLessonIdRef.current === selectedLesson.id) {
      return;
    }
    lastInitializedLessonIdRef.current = selectedLesson.id;

    if (selectedLesson.report) {
      setAttendance(selectedLesson.report.attendanceStatus || 'present');
      setLessonWhatWasTaught(selectedLesson.report.teacherNotes || '');
      setLessonNextHomework(selectedLesson.report.homeworkDescription || '');
      setOnlineHomeworkAssignmentId(selectedLesson.report.onlineHomeworkAssignmentId || '');
      setOnlineHomeworkShortId(selectedLesson.report.onlineHomeworkShortId || '');
      setOnlineHomeworkTitle(selectedLesson.report.onlineHomeworkTitle || '');
      setLessonPreviousHomework(
        selectedLesson.report.arabicPreviousHomework || 
        selectedLesson.report.previousHomeworkDescription || 
        detectedPreviousHomework || 
        ''
      );
      setLessonRecordingLink(selectedLesson.report.recordingLink || selectedLesson.recordingLink || '');
      setLessonRecordingLink2(selectedLesson.report.recordingLink2 || selectedLesson.recordingLink2 || '');
      setLessonZoomMeetingLink(selectedLesson.report.zoomMeetingLink || selectedLesson.zoomMeetingLink || '');
      setLessonGrainMeta(selectedLesson.report.grainMeta || selectedLesson.grainMeta);
      if (selectedLesson.report?.recordingLink2 || selectedLesson.recordingLink2) {
        setShowRecordingLink2(true);
      }
      
      if (selectedLesson.report.studentAttendance) {
        setStudentAttendance(selectedLesson.report.studentAttendance);
      } else if (selectedLesson.groupId) {
        const initialAtt: Record<string, AttendanceStatus> = {};
        const groupSts = students.filter(s => !s.deleted && s.status !== 'archived' && s.groupId === selectedLesson.groupId && (!selectedLesson.date || isStudentMatchingLessonWeek(s.scheduleRecurrence, selectedLesson.date)));
        groupSts.forEach(st => {
          initialAtt[st.id] = selectedLesson.report?.attendanceStatus || 'present';
        });
        setStudentAttendance(initialAtt);
      }

      if (selectedLesson.report.studentHomeworkDone) {
        setStudentHomeworkDone(selectedLesson.report.studentHomeworkDone);
      } else {
        setStudentHomeworkDone({});
      }

      if (selectedLesson.report.studentDictationGrade) {
        setStudentDictationGrade(selectedLesson.report.studentDictationGrade);
      } else {
        setStudentDictationGrade({});
      }

      if (selectedLesson.report.studentExamGrade) {
        setStudentExamGrade(selectedLesson.report.studentExamGrade);
      } else {
        setStudentExamGrade({});
      }

      if (selectedLesson.report.studentHomeworkGrade) {
        setStudentHomeworkGrade(selectedLesson.report.studentHomeworkGrade);
      } else {
        setStudentHomeworkGrade({});
      }

      if (selectedLesson.report.studentPerformance) setStudentPerformance(selectedLesson.report.studentPerformance);
      if (selectedLesson.report.studentNotes) {
        setStudentNotes(selectedLesson.report.studentNotes);
      } else {
        setStudentNotes({});
      }

      setHomeworkStatus(selectedLesson.report.homeworkStatus || 'assigned');
      setHomeworkTitle(selectedLesson.report.homeworkTitle || '');
      setHomeworkDescription(selectedLesson.report.homeworkDescription || '');
      setQuizScore(selectedLesson.report.quizScore || 0);
      setExamScore(selectedLesson.report.examScore || 0);
      setParticipationScore(selectedLesson.report.participationScore || 0);
      // Payment state follows the effective paid state (offline auto-paid
      // rule): a system-stamped 'pending' on the report is not a decision.
      setPaymentStatus(resolveEffectiveLessonPaid(selectedLesson, groupStudents.map((st) => st.id)) ? 'paid' : 'pending');
      setAmountPaid(selectedLesson.report.amountPaid || selectedLesson.amountDue);
      setTeacherNotes(selectedLesson.report.teacherNotes || '');
      setPackageChoice(selectedLesson.totalSessionsInPackage || 4);
      setStudentPayments(buildInitialStudentPayments(selectedLesson.studentPayments));
      setShowReportForm(true);
      setIsEditingReport(true);
    } else if (selectedLesson) {
      setAmountPaid(selectedLesson.amountDue);
      // Same effective-status rule as the report branch above: a fresh
      // offline lesson defaults to paid even though creation stamped it
      // 'pending'; an explicit unpaid mark still wins.
      setPaymentStatus(resolveEffectiveLessonPaid(selectedLesson, groupStudents.map((st) => st.id)) ? 'paid' : 'pending');
      setPackageChoice(selectedLesson.totalSessionsInPackage || 4);
      setLessonWhatWasTaught('');
      setLessonNextHomework('');
      setOnlineHomeworkAssignmentId('');
      setOnlineHomeworkShortId('');
      setOnlineHomeworkTitle('');
      setLessonPreviousHomework(detectedPreviousHomework || '');
      setLessonRecordingLink(selectedLesson.recordingLink || '');
      setLessonRecordingLink2(selectedLesson.recordingLink2 || '');
      setLessonZoomMeetingLink(selectedLesson.zoomMeetingLink || '');
      setLessonGrainMeta(selectedLesson.grainMeta);
      setShowRecordingLink2(!!selectedLesson.recordingLink2);
      setStudentHomeworkDone({});
      setStudentDictationGrade({});
      setStudentExamGrade({});
      setStudentHomeworkGrade({});
      setStudentNotes({});

      if (isQuick) {
        const qId = targetStudent?.id || selectedLesson.studentId || selectedLesson.id || 'quick_student';
        setStudentAttendance({ [qId]: 'present' });
        setStudentHomeworkDone({});
        setStudentDictationGrade({});
        setStudentExamGrade({});
        setStudentHomeworkGrade({});
      } else if (selectedLesson.groupId) {
        const initialAtt: Record<string, AttendanceStatus> = {};
        const groupSts = students.filter(s => !s.deleted && s.status !== 'archived' && s.groupId === selectedLesson.groupId && (!selectedLesson.date || isStudentMatchingLessonWeek(s.scheduleRecurrence, selectedLesson.date)));
        groupSts.forEach(st => {
          initialAtt[st.id] = 'present';
        });
        setStudentAttendance(initialAtt);
      } else {
        // Individual lesson - initialize for single student
        const targetSt = students.find(s => 
          (selectedLesson.studentId && s.id === selectedLesson.studentId) || 
          (selectedLesson.studentName && typeof s.name === 'string' && s.name.trim().toLowerCase() === selectedLesson.studentName.trim().toLowerCase())
        );
        if (targetSt) {
          setStudentAttendance({ [targetSt.id]: 'present' });
        }
      }

      setStudentPayments(buildInitialStudentPayments(selectedLesson.studentPayments));
      setShowReportForm(false);
      setIsEditingReport(false);

      // Check for report draft if no finalized report yet
      async function checkDraft() {
        if (selectedLesson) {
          const draft = await storage.getItem<any>(`dl_draft_report_${selectedLesson.id}`);
          if (draft) {
            if (draft.attendance) setAttendance(draft.attendance);
            if (draft.studentAttendance) setStudentAttendance(draft.studentAttendance);
            if (draft.homeworkStatus) setHomeworkStatus(draft.homeworkStatus);
            if (draft.homeworkTitle) setHomeworkTitle(draft.homeworkTitle);
            if (draft.homeworkDescription) setHomeworkDescription(draft.homeworkDescription);
            if (draft.quizScore !== undefined) setQuizScore(draft.quizScore);
            if (draft.examScore !== undefined) setExamScore(draft.examScore);
            if (draft.participationScore !== undefined) setParticipationScore(draft.participationScore);
            if (draft.teacherNotes) setTeacherNotes(draft.teacherNotes);
            if (draft.lessonWhatWasTaught) setLessonWhatWasTaught(draft.lessonWhatWasTaught);
            if (draft.lessonNextHomework) setLessonNextHomework(draft.lessonNextHomework);
            if (draft.onlineHomeworkAssignmentId) setOnlineHomeworkAssignmentId(draft.onlineHomeworkAssignmentId);
            if (draft.onlineHomeworkShortId) setOnlineHomeworkShortId(draft.onlineHomeworkShortId);
            if (draft.onlineHomeworkTitle) setOnlineHomeworkTitle(draft.onlineHomeworkTitle);
            if (draft.lessonPreviousHomework) setLessonPreviousHomework(draft.lessonPreviousHomework);
            if (draft.lessonRecordingLink) setLessonRecordingLink(draft.lessonRecordingLink);
            if (draft.lessonRecordingLink2) {
              setLessonRecordingLink2(draft.lessonRecordingLink2);
              setShowRecordingLink2(true);
            }
            if (draft.studentHomeworkDone) setStudentHomeworkDone(draft.studentHomeworkDone);
            if (draft.studentDictationGrade) setStudentDictationGrade(draft.studentDictationGrade);
            if (draft.studentExamGrade) setStudentExamGrade(draft.studentExamGrade);
            if (draft.studentHomeworkGrade) setStudentHomeworkGrade(draft.studentHomeworkGrade);
            if (draft.studentNotes) setStudentNotes(draft.studentNotes);
            if (draft.studentPerformance) setStudentPerformance(draft.studentPerformance);
            setShowReportForm(true);
            setIsEditingReport(true);
          }
        }
      }
      checkDraft();
    }
  }, [selectedLesson?.id]);

  // Auto-save report draft as teacher types
  useEffect(() => {
    if (selectedLesson && (lessonWhatWasTaught || lessonNextHomework || onlineHomeworkAssignmentId || lessonPreviousHomework || lessonRecordingLink || lessonRecordingLink2 || teacherNotes || homeworkTitle || homeworkDescription)) {
      storage.setItem(`dl_draft_report_${selectedLesson.id}`, {
        attendance, studentAttendance, homeworkStatus, homeworkTitle, homeworkDescription,
        quizScore, examScore, participationScore, teacherNotes,
        lessonWhatWasTaught, lessonNextHomework, onlineHomeworkAssignmentId, onlineHomeworkShortId, onlineHomeworkTitle,
        lessonPreviousHomework, lessonRecordingLink, lessonRecordingLink2, studentHomeworkDone, studentDictationGrade, studentExamGrade, studentHomeworkGrade, studentNotes, studentPerformance
      });
    }
  }, [selectedLesson?.id, attendance, studentAttendance, homeworkStatus, homeworkTitle, homeworkDescription, quizScore, examScore, participationScore, teacherNotes, lessonWhatWasTaught, lessonNextHomework, onlineHomeworkAssignmentId, onlineHomeworkShortId, onlineHomeworkTitle, lessonPreviousHomework, lessonRecordingLink, lessonRecordingLink2, studentHomeworkDone, studentDictationGrade, studentExamGrade, studentHomeworkGrade, studentNotes, studentPerformance]);

  const handleSendPaymentReminder = () => {
    const teacherAr = getTeacherArabicName(profile, 'المعلم');
    const teacherSig = teacherAr.startsWith('أ.') || teacherAr.startsWith('الأستاذ') ? teacherAr : `أ. ${teacherAr}`;
    const text = `السلام عليكم ورحمة الله وبركاته.\nتم الانتهاء من عدد الحصص المتفق عليها. برجاء تحويل الرسوم المستحقة.\n\nبيانات التحويل:\n📱 رقم الهاتف: ${profile.phone || '01012345678'}\n💳 InstaPay: ${profile.instaPayId || 'abdulrahman@instapay'}\n\nمع الشكر والتقدير\n${teacherSig}`;
    navigator.clipboard.writeText(text);
    setReminderCopied(true);
    /* confetti removed */
    setTimeout(() => setReminderCopied(false), 3000);
  };

    // Use activeLessonSession from Context for global robust state
  useEffect(() => {
    if (!selectedLesson) return;
    
    // If the active global lesson is the current lesson, use its state
    if (activeLessonSession && activeLessonSession.lessonId === selectedLesson.id) {
      if (activeLessonSession.isRunning) {
        const elapsed = Math.max(0, Math.floor((Date.now() - activeLessonSession.startedAt) / 1000));
        setTimerSeconds(activeLessonSession.accumulatedSeconds + elapsed);
        setIsTimerRunning(true);
      } else {
        setTimerSeconds(activeLessonSession.accumulatedSeconds);
        setIsTimerRunning(false);
      }
    } else if (selectedLesson.status === 'in_progress' && !activeLessonSession) {
      // Auto-start active global timer if lesson is in_progress
      startActiveLessonTimer(selectedLesson);
    } else {
      setTimerSeconds(0);
      setIsTimerRunning(false);
    }
  }, [selectedLesson?.id, selectedLesson?.status, activeLessonSession?.startedAt, activeLessonSession?.isRunning, activeLessonSession?.accumulatedSeconds, activeLessonSession?.lessonId]);

  // Stopwatch interval timer with Date.now() delta calculation
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;

    const updateElapsedTime = () => {
      if (activeLessonSession && activeLessonSession.lessonId === selectedLesson?.id && activeLessonSession.isRunning) {
        const elapsed = Math.max(0, Math.floor((Date.now() - activeLessonSession.startedAt) / 1000));
        setTimerSeconds(activeLessonSession.accumulatedSeconds + elapsed);
      }
    };

    if (isTimerRunning) {
      updateElapsedTime();
      interval = setInterval(updateElapsedTime, 1000);
      window.addEventListener('visibilitychange', updateElapsedTime);
      window.addEventListener('focus', updateElapsedTime);
    } else if (interval) {
      clearInterval(interval);
    }

    return () => {
      if (interval) clearInterval(interval);
      window.removeEventListener('visibilitychange', updateElapsedTime);
      window.removeEventListener('focus', updateElapsedTime);
    };
  }, [isTimerRunning, activeLessonSession, selectedLesson?.id]);

  if (!selectedLesson) return null;

  const isQuick = Boolean(selectedLesson.isQuickLesson || selectedLesson.groupId === 'quick_group');

  const targetStudent = students.find(s => 
    (selectedLesson.studentId && s.id === selectedLesson.studentId) || 
    (selectedLesson.studentName && typeof s.name === 'string' && s.name.trim().toLowerCase() === selectedLesson.studentName.trim().toLowerCase())
  ) || (!isQuick && selectedLesson.groupId ? students.find(s => s.groupId === selectedLesson.groupId) : undefined);
  
  const quickStudentSynthetic: Student = {
    id: selectedLesson.studentId || selectedLesson.id || 'quick_student',
    name: selectedLesson.studentName || 'طالب تجريبي (Quick Lesson)',
    parentName: selectedLesson.quickParentName || selectedLesson.studentName || 'ولي الأمر',
    groupId: 'quick_group',
    studentPhone: selectedLesson.quickStudentPhone || '',
    parentPhone: selectedLesson.quickParentPhone || '',
    grade: selectedLesson.grade || 'Grade 9',
    notes: selectedLesson.quickNotes || '',
    documents: [],
    joinedDate: selectedLesson.date || new Date().toISOString()
  };

  const activeLessonStudents = isQuick
    ? [targetStudent || quickStudentSynthetic]
    : (selectedLesson.groupId 
        ? students.filter(s => !s.deleted && s.status !== 'archived' && s.groupId === selectedLesson.groupId && (!selectedLesson.date || isStudentMatchingLessonWeek(s.scheduleRecurrence, selectedLesson.date) || selectedLesson.report?.studentAttendance?.[s.id] !== undefined))
        : (targetStudent && !targetStudent.deleted && targetStudent.status !== 'archived' ? [targetStudent] : []));
  
  const safeLessonTitle = typeof selectedLesson.title === 'string' ? selectedLesson.title : '';
  const safeLessonTitleLower = safeLessonTitle.toLowerCase();
  const safeCleanLessonTitleLower = safeLessonTitle.replace(/Lektion|حصة|درس/gi, '').trim().toLowerCase();
  const targetGroup = groups.find(g => g.id === selectedLesson.groupId)
    || (targetStudent?.groupId ? groups.find(g => g.id === targetStudent.groupId) : undefined)
    || (selectedLesson.groupName ? groups.find(g => typeof g.name === 'string' && g.name.trim().toLowerCase() === selectedLesson.groupName.trim().toLowerCase()) : undefined)
    || (safeLessonTitleLower ? groups.find(g => typeof g.name === 'string' && g.name.trim() && safeLessonTitleLower.includes(g.name.toLowerCase())) : undefined)
    || (safeCleanLessonTitleLower ? groups.find(g => typeof g.name === 'string' && g.name.trim() && g.name.toLowerCase().includes(safeCleanLessonTitleLower)) : undefined);
  const isPerLessonGroup = Boolean(
    // P2-N6: a quick/trial lesson is always a single paid session, never part
    // of a billing cycle — so it stays per-lesson (its report always shows
    // payment collection, matching the isQuick rule in lessonUtils).
    isQuick ||
    isGroupPerLesson(targetGroup) ||
    (!targetGroup && targetStudent && (targetStudent.paymentPlan === 'per_lesson' || targetStudent.bundleSize === 1)) ||
    (!targetGroup && !targetStudent && selectedLesson.totalSessionsInPackage === 1)
  );
  // Each group already has its cycle session count recorded in its settings!
  const cycleTotalSessions = isPerLessonGroup
    ? 1
    : ((targetGroup?.sessionCount && targetGroup.sessionCount > 1) 
        ? targetGroup.sessionCount 
        : (selectedLesson?.totalSessionsInPackage && selectedLesson.totalSessionsInPackage > 1 ? selectedLesson.totalSessionsInPackage : 4));
  const hasCycle = Boolean(selectedLesson && !isPerLessonGroup && cycleTotalSessions > 1);
  
  // Dynamically compute the sequential session number against full history (immune to 60-day RAM window pruning)
  const autoComputedSessionNumber = useMemo(() => {
    const fullLessons = getFullLessonsSnapshot();
    return resolveLessonCycleNumber(selectedLesson, fullLessons, {
      group: targetGroup,
      student: targetStudent,
      students
    }).sessionNumber || 1;
  }, [selectedLesson, lessons, getFullLessonsSnapshot, targetGroup, targetStudent, students]);

  // Normalize session number strictly within 1 .. cycleTotalSessions
  const rawSessionNumber = customSessionNumber !== null
    ? customSessionNumber
    : autoComputedSessionNumber;
  const currentSessionNumber = rawSessionNumber > cycleTotalSessions
    ? (((rawSessionNumber - 1) % cycleTotalSessions) + 1)
    : Math.max(1, rawSessionNumber);

  const shouldShowPaymentCollection = shouldShowLessonPaymentCollection({
    isQuick,
    isPerLessonGroup,
    currentSessionNumber,
    cycleTotalSessions
  });

  const getCollectionFeeForStudent = (st?: Student): number => {
    if (!st) return selectedLesson.amountDue || 200;
    const stPricing = getStudentCyclePricing(st, targetGroup);
    if (isPerLessonGroup || stPricing.cycleLength <= 1) {
      return stPricing.pricePerSession || 200;
    }
    return stPricing.amountDue || (stPricing.pricePerSession ? stPricing.pricePerSession * cycleTotalSessions : 200);
  };

  const handleUpdateSessionNumber = (newNumber: number) => {
    if (!selectedLesson || newNumber < 1) return;
    const clampedNumber = Math.min(newNumber, cycleTotalSessions);
    setCustomSessionNumber(clampedNumber);

    // Save in-progress draft immediately so user inputs are never lost
    if (lessonWhatWasTaught || lessonNextHomework || onlineHomeworkAssignmentId || lessonPreviousHomework) {
      storage.setItem(`dl_draft_report_${selectedLesson.id}`, {
        attendance, studentAttendance, homeworkStatus, homeworkTitle, homeworkDescription,
        quizScore, examScore, participationScore, teacherNotes: lessonWhatWasTaught || teacherNotes,
        lessonWhatWasTaught, lessonNextHomework, onlineHomeworkAssignmentId, onlineHomeworkShortId, onlineHomeworkTitle,
        lessonPreviousHomework, lessonRecordingLink, lessonRecordingLink2,
        studentHomeworkDone, studentDictationGrade, studentExamGrade, studentHomeworkGrade, studentNotes, studentPerformance
      });
    }

    setLessonSessionNumberAnchor(selectedLesson, clampedNumber, targetGroup);

    if (selectedLesson.report) {
      updateLesson(selectedLesson.id, {
        sessionNumber: clampedNumber,
        totalSessionsInPackage: cycleTotalSessions,
        report: { ...selectedLesson.report }
      });
    }

    setCycleSaveToast(_t(
      `✓ تم حفظ تعديل الحصة (${clampedNumber} من ${cycleTotalSessions}) وتطبيق التسلسل على جميع الحصص بنجاح`,
      `✓ Saved session (${clampedNumber}/${cycleTotalSessions}) & applied sequence to all lessons`,
      `✓ Sitzungsnummer (${clampedNumber}/${cycleTotalSessions}) gespeichert`
    ));
  };

  // Synchronize payment details with current lesson & student pricing
  useEffect(() => {
    if (selectedLesson) {
      // Offline auto-paid rule: a bare system-stamped 'pending' (lesson
      // creation stamps it on every lesson) is NOT a decision — see
      // resolveEffectiveLessonPaid. An explicit unpaid mark (a
      // studentPayments entry written by the toggle/save path) still wins.
      setIsLessonPaid(resolveEffectiveLessonPaid(selectedLesson, activeLessonStudents.map((st) => st.id)));
      const pricing = targetStudent ? getStudentCyclePricing(targetStudent, targetGroup) : null;
      const defaultAmt = selectedLesson.amountPaid || selectedLesson.amountDue || pricing?.amountDue || pricing?.pricePerSession || 200;
      setPaymentAmountInput(defaultAmt);
      if (targetGroup?.defaultFinanceAccountId && financeAccounts.some(a => a.id === targetGroup.defaultFinanceAccountId && !a.deleted)) {
        setSelectedReceivingAccountId(targetGroup.defaultFinanceAccountId);
      } else {
        setSelectedReceivingAccountId(financeAccounts.find(a => !a.deleted)?.id || 'acc_main_cash');
      }
    }
  }, [selectedLesson?.id]);

  const handleTogglePaymentPaid = (markPaid: boolean, stId?: string) => {
    if (stId) {
      const targetSt = students.find(s => s.id === stId);
      const fee = getCollectionFeeForStudent(targetSt);
      setStudentPayments(prev => ({
        ...prev,
        [stId]: {
          status: markPaid ? 'paid' : 'pending',
          amount: markPaid ? fee : 0
        }
      }));
      const targetAcc = selectedReceivingAccountId || financeAccounts.find(a => !a.deleted)?.id || 'acc_main_cash';
      if (selectedLesson) {
        updateLessonPaymentStatus(selectedLesson.id, markPaid ? 'paid' : 'pending', markPaid ? fee : 0, targetAcc, stId);
      }
      setPaymentToastMessage(_t(
        markPaid ? `تم تسجيل سداد الطالب (${targetSt?.name}) بنجاح! ✓` : `تم تحويل حالة الطالب (${targetSt?.name}) إلى معلقة`,
        markPaid ? `Recorded payment for ${targetSt?.name}! ✓` : `Payment marked pending for ${targetSt?.name}`,
        markPaid ? `Zahlung für ${targetSt?.name} erfasst! ✓` : `Zahlung für ${targetSt?.name} ausstehend`
      ));
      setTimeout(() => setPaymentToastMessage(null), 3000);
      return;
    }

    setIsLessonPaid(markPaid);
    if (!selectedLesson) return;

    const targetAcc = selectedReceivingAccountId || financeAccounts.find(a => !a.deleted)?.id || 'acc_main_cash';
    const amount = paymentAmountInput > 0 ? paymentAmountInput : (selectedLesson.amountDue || 200);

    const isGroup = Boolean(selectedLesson.groupId && activeLessonStudents.length > 1);
    if (isGroup) {
      const newMap: Record<string, { status: PaymentStatus; amount: number }> = {};
      activeLessonStudents.forEach(st => {
        const fee = getCollectionFeeForStudent(st);
        newMap[st.id] = {
          status: markPaid ? 'paid' : 'pending',
          amount: markPaid ? fee : 0
        };
        updateLessonPaymentStatus(selectedLesson.id, markPaid ? 'paid' : 'pending', markPaid ? fee : 0, targetAcc, st.id);
      });
      setStudentPayments(newMap);
    } else {
      const targetStId = selectedLesson.studentId || targetStudent?.id;
      if (targetStId) {
        // P1-N6: mirror the toggle into the studentPayments map so the save
        // path can derive the single student's status from the map alone.
        setStudentPayments((prev) => ({
          ...prev,
          [targetStId]: { status: markPaid ? 'paid' : 'pending', amount: markPaid ? amount : 0 }
        }));
      }
      if (markPaid) {
        updateLessonPaymentStatus(selectedLesson.id, 'paid', amount, targetAcc, targetStId);
      } else {
        updateLessonPaymentStatus(selectedLesson.id, 'pending', 0, undefined, targetStId);
      }
    }

    setPaymentToastMessage(_t(
      markPaid ? `تم تسجيل سداد ${amount} EGP في المالية بنجاح! ✓` : 'تم تحويل حالة السداد إلى معلقة (لم تسدد)',
      markPaid ? `Recorded payment of ${amount} EGP in Finance! ✓` : 'Payment marked as pending',
      markPaid ? `Zahlung von ${amount} EGP in Finanzen erfasst! ✓` : 'Zahlung als ausstehend markiert'
    ));
    setTimeout(() => setPaymentToastMessage(null), 3500);
    if (markPaid) {
      try {
        /* confetti removed */
      } catch {}
    }
  };

  // Recipient Contact Resolution (Parent Phone/Username > Student Phone/Username > Quick Lesson Contact)
  const resolvedRecipient = resolveStudentWhatsAppContact(targetStudent, {
    quickParentPhone: selectedLesson?.quickParentPhone,
    quickStudentPhone: selectedLesson?.quickStudentPhone
  });
  const recipientPhone = resolvedRecipient.contact;

  const isGroupLesson = Boolean(
    targetGroup && (
      students.filter(s => !s.deleted && s.status !== 'archived' && s.groupId === targetGroup.id).length > 1 ||
      activeLessonStudents.length > 1 ||
      !selectedLesson.studentId
    )
  );
  const groupWhatsAppLink = targetGroup?.whatsAppGroupLink || '';

  const [showGroupWhatsAppModal, setShowGroupWhatsAppModal] = useState<boolean>(false);
  const [groupWhatsAppLinkInput, setGroupWhatsAppLinkInput] = useState<string>('');

  useEffect(() => {
    if (targetGroup?.whatsAppGroupLink) {
      setGroupWhatsAppLinkInput(targetGroup.whatsAppGroupLink);
    } else {
      setGroupWhatsAppLinkInput('');
    }
  }, [targetGroup?.whatsAppGroupLink]);

  const handleWhatsAppClick = () => {
    if (isGroupLesson) {
      if (groupWhatsAppLink) {
        let link = groupWhatsAppLink.trim();
        if (!link.startsWith('http://') && !link.startsWith('https://')) {
          link = `https://${link}`;
        }
        window.open(link, '_blank');
      } else {
        setShowGroupWhatsAppModal(true);
      }
    } else {
      // Single student / 1-on-1 private lesson
      if (recipientPhone) {
        const url = buildWhatsAppUrl(recipientPhone);
        window.open(url, '_blank');
      } else {
        alert(
          _t(
            'لا يوجد رقم هاتف مسجل لولي الأمر لإرسال رسالة واتساب',
            'No parent phone number registered to send a WhatsApp message',
            'Keine Telefonnummer der Eltern für WhatsApp hinterlegt'
          )
        );
      }
    }
  };

  const handleParentWhatsAppClick = () => {
    if (isGroupLesson && activeLessonStudents.length > 1) {
      setShowGroupWhatsAppModal(true);
    } else {
      if (recipientPhone) {
        const url = buildWhatsAppUrl(recipientPhone);
        window.open(url, '_blank');
      } else {
        alert(
          _t(
            'لا يوجد رقم هاتف مسجل لولي الأمر لإرسال رسالة واتساب',
            'No parent phone number registered to send a WhatsApp message',
            'Keine Telefonnummer der Eltern für WhatsApp hinterlegt'
          )
        );
      }
    }
  };

  const handleSaveAndOpenGroupWhatsApp = () => {
    let link = groupWhatsAppLinkInput.trim();
    if (link && !link.startsWith('http://') && !link.startsWith('https://')) {
      link = `https://${link}`;
    }
    if (targetGroup?.id) {
      updateGroup(targetGroup.id, { whatsAppGroupLink: link });
    }
    if (link) {
      window.open(link, '_blank');
    }
    setShowGroupWhatsAppModal(false);
  };

  const sendWhatsAppWithGroupCheck = (text: string) => {
    if (isGroupLesson) {
      try {
        navigator.clipboard.writeText(text);
      } catch (e) {
        console.warn('Clipboard write failed:', e);
      }

      if (groupWhatsAppLink) {
        window.open(groupWhatsAppLink, '_blank');
        return;
      } else {
        // Even if no group WhatsApp link is registered:
        // Text is copied, and open WhatsApp so teacher can select the chat manually!
        const url = buildWhatsAppUrl('', text);
        window.open(url, '_blank');
        return;
      }
    }
    const url = buildWhatsAppUrl(recipientPhone, text);
    window.open(url, '_blank');
  };

  const formatTimer = (totalSecs: number) => {
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleStartLesson = () => {
    setIsTimerRunning(true);
    if (selectedLesson) {
      if (selectedLesson.status !== 'completed') {
        updateLesson(selectedLesson.id, { status: 'in_progress' });
      }
      if (activeLessonSession && activeLessonSession.lessonId === selectedLesson.id) {
         resumeActiveLessonTimer();
      } else {
         startActiveLessonTimer(selectedLesson);
      }
    }
  };

  const handlePauseLesson = () => {
    setIsTimerRunning(false);
    pauseActiveLessonTimer();
  };

  const handleEndLesson = () => {
    setIsTimerRunning(false);
    endActiveLessonTimer();
    if (selectedLesson) {
      updateLesson(selectedLesson.id, { status: 'completed' });
    }
    setShowReportForm(true);
    try {
      /* confetti removed */
    } catch {}
  };

  // Shared by GrainLessonMatcherPanel and the compact GrainTitlePicker: adopt an
  // approved Grain summary into "ما تم شرحه" (appended when the field already has text).
  // Also sets the lesson title from the extracted thema — but ONLY when the
  // current title is empty or the auto-generated "{Group} Lektion": a
  // hand-written title is never overwritten.
  const handleApplyApprovedEducationalSummary = ({ summaryTextAr, updatedGrainMeta }: { summaryTextAr: string; updatedGrainMeta: GrainLessonMetadata }) => {
    setLessonWhatWasTaught((prev) =>
      prev.trim() ? `${prev.trim()}\n${summaryTextAr}` : summaryTextAr
    );
    setLessonGrainMeta(updatedGrainMeta);
    const patch: Partial<Lesson> = { grainMeta: updatedGrainMeta };
    const thema = updatedGrainMeta.extractedLessonContent?.themaDerStunde?.trim();
    if (thema) {
      const currentTitle = (selectedLesson.title || '').trim();
      const lessonGroup = groups.find((g) => g.id === selectedLesson.groupId);
      const autoTitle = lessonGroup ? `${lessonGroup.name} Lektion` : '';
      if (!currentTitle || currentTitle === autoTitle) {
        patch.title = thema;
      }
    }
    updateLesson(selectedLesson.id, patch);
  };

  // Report quick-insert presets: the lesson title used to fill the
  // "(عنوان الدرس)" placeholder — the title picked in the Grain title picker
  // first, then the first line of "ما تم شرحه", then the scheduled lesson title.
  const reportLessonTitle = useMemo(() => {
    const approved = lessonGrainMeta?.approvedSummary?.trim();
    if (approved) return approved;
    const firstLine = lessonWhatWasTaught
      .split('\n')
      .map((line) => line.trim())
      .find(Boolean);
    if (firstLine) return firstLine;
    return (selectedLesson.title || '').trim();
  }, [lessonGrainMeta?.approvedSummary, lessonWhatWasTaught, selectedLesson.title]);

  const appendReportPresetLine = (
    setter: React.Dispatch<React.SetStateAction<string>>,
    line: string
  ) => {
    setter((prev) => (prev.trim() ? `${prev.trimEnd()}\n${line}` : line));
  };

  const handleSaveReport = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const qId = targetStudent?.id || quickStudentSynthetic.id;
    const defaultTaught = lessonWhatWasTaught.trim() || (isQuick ? `حصة تجريبية / سريعة: ${selectedLesson.studentName || selectedLesson.title}` : 'تم شرح درس اليوم ومراجعته');
    const hasAttachedOnlineHw = Boolean(onlineHomeworkAssignmentId.trim());
    const defaultHw = lessonNextHomework.trim()
      ? lessonNextHomework.trim()
      : (hasAttachedOnlineHw ? '' : (isQuick ? 'متابعة ما تم شرحه والتطبيقات' : 'مراجعة وحل التدريبات'));

    const finalStudentAttendance = { ...studentAttendance };
    const finalStudentHomeworkDone = { ...studentHomeworkDone };
    const finalStudentDictationGrade = { ...studentDictationGrade };
    const finalStudentExamGrade = { ...studentExamGrade };
    const finalStudentHomeworkGrade = { ...studentHomeworkGrade };
    const finalStudentNotes = { ...studentNotes };

    activeLessonStudents.forEach(st => {
      if (!finalStudentAttendance[st.id]) {
        finalStudentAttendance[st.id] = 'present';
      }
      if (finalStudentAttendance[st.id] === 'absent') {
        // If absent: strictly REMOVE any homework done or grades!
        delete finalStudentHomeworkDone[st.id];
        delete finalStudentDictationGrade[st.id];
        delete finalStudentExamGrade[st.id];
        delete finalStudentHomeworkGrade[st.id];
      }
      // A homework grade only means something when the homework was done.
      if (finalStudentHomeworkDone[st.id] !== 'yes') {
        delete finalStudentHomeworkGrade[st.id];
      }
      if (finalStudentNotes[st.id] === undefined) {
        finalStudentNotes[st.id] = '';
      }
    });

    const isSingleStudentAbsent = isQuick
      ? (studentAttendance[qId] === 'absent')
      : (activeLessonStudents.length === 1 && finalStudentAttendance[activeLessonStudents[0].id] === 'absent');

    // Grades/level nudge (NON-BLOCKING): a present student with no dictation
    // grade, no exam grade and no performance rating leaves the parent
    // portal's Grades + Level sections empty. Show the one-line reminder
    // with a Skip button and stop this save attempt only — "تخطي" saves.
    if (!gradesNudgeSkippedRef.current) {
      const gaps = findStudentsMissingGrades(
        activeLessonStudents,
        finalStudentAttendance,
        studentDictationGrade,
        studentExamGrade,
        studentPerformance
      );
      if (gaps.length > 0) {
        setGradesNudge({ students: gaps });
        return;
      }
    }

    const calculatedAttendanceStatus = isSingleStudentAbsent ? 'absent' : (attendance || 'present');

    // P1-N6: single-student source of truth — the studentPayments map (which
    // already defaults offline lessons to 'paid' and mirrors the paid toggle).
    // isLessonPaid is only a fallback when the map has no entry at all, so the
    // top-level paymentStatus can never contradict studentPayments[student].
    const singleStudentIdForPayment = selectedLesson.studentId || targetStudent?.id;
    const singleMapPayment = singleStudentIdForPayment
      ? studentPayments[singleStudentIdForPayment]
      : undefined;
    const singleEffectivePaid = singleMapPayment
      ? singleMapPayment.status === 'paid'
      : isLessonPaid;
    const singleEffectiveAmount = singleMapPayment?.status === 'paid'
      ? (singleMapPayment.amount || paymentAmountInput)
      : paymentAmountInput;

    const reportData: LessonReport = {
      attendanceStatus: calculatedAttendanceStatus,
      studentAttendance: isQuick ? (Object.keys(studentAttendance).length > 0 ? studentAttendance : { [qId]: calculatedAttendanceStatus }) : finalStudentAttendance,
      homeworkStatus: 'assigned',
      homeworkTitle: defaultHw,
      homeworkDescription: defaultHw,
      onlineHomeworkAssignmentId: onlineHomeworkAssignmentId.trim() || undefined,
      onlineHomeworkShortId: onlineHomeworkShortId.trim() || undefined,
      onlineHomeworkTitle: onlineHomeworkTitle.trim() || undefined,
      teacherNotes: defaultTaught,
      arabicTopicsExplained: defaultTaught,
      arabicHomeworkRequired: defaultHw,
      arabicPreviousHomework: (lessonPreviousHomework || detectedPreviousHomework || '').trim() || undefined,
      previousHomeworkDescription: (lessonPreviousHomework || detectedPreviousHomework || '').trim() || undefined,
      recordingLink: lessonRecordingLink.trim() || undefined,
      recordingLink2: lessonRecordingLink2.trim() || undefined,
      zoomMeetingLink: lessonZoomMeetingLink.trim() || undefined,
      grainMeta: lessonGrainMeta,
      studentHomeworkDone: isSingleStudentAbsent ? {} : finalStudentHomeworkDone,
      studentDictationGrade: isSingleStudentAbsent ? {} : finalStudentDictationGrade,
      studentExamGrade: isSingleStudentAbsent ? {} : finalStudentExamGrade,
      studentHomeworkGrade: isSingleStudentAbsent ? {} : finalStudentHomeworkGrade,
      studentNotes: isQuick ? (Object.keys(studentNotes).length > 0 ? studentNotes : { [qId]: selectedLesson.quickNotes || '' }) : finalStudentNotes,
      studentPerformance,
      paymentStatus: !shouldShowPaymentCollection
        ? (selectedLesson.paymentStatus || 'pending')
        : (activeLessonStudents.length > 1)
          ? (activeLessonStudents.every(st => studentPayments[st.id]?.status === 'paid') ? 'paid' : (activeLessonStudents.some(st => studentPayments[st.id]?.status === 'paid') ? 'partial' : 'pending'))
          : (singleEffectivePaid ? 'paid' : (selectedLesson.paymentStatus || 'pending')),
      amountPaid: !shouldShowPaymentCollection
        ? (selectedLesson.amountPaid || 0)
        : (activeLessonStudents.length > 1)
          ? Object.values(studentPayments).reduce((sum, sp: any) => sum + (sp?.status === 'paid' ? (sp.amount || 0) : 0), 0)
          : (singleEffectivePaid ? singleEffectiveAmount : (selectedLesson.amountPaid || 0)),
      studentPayments: !shouldShowPaymentCollection
        ? undefined
        : (activeLessonStudents.length > 1)
          ? (() => {
              const finalMap: Record<string, { status: PaymentStatus; amount: number }> = {};
              activeLessonStudents.forEach(st => {
                const p = studentPayments[st.id];
                const fee = getCollectionFeeForStudent(st);
                // Offline lessons default to paid (same rule as the report
                // open path); a status Abdo set always wins. The amount
                // follows the effective status so a default-paid student is
                // recorded with the fee, not with 0.
                const effectiveStatus = p?.status || (selectedLesson.type === 'offline' ? 'paid' : 'pending');
                finalMap[st.id] = {
                  status: effectiveStatus,
                  amount: effectiveStatus === 'paid' ? (p?.amount || fee) : 0
                };
              });
              return finalMap;
            })()
          : (Object.keys(studentPayments).length > 0
              ? studentPayments
              : (singleEffectivePaid && selectedLesson.studentId ? {
                  [selectedLesson.studentId]: {
                    status: 'paid' as PaymentStatus,
                    amount: singleEffectiveAmount
                  }
                } : undefined)),
      savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    saveLessonReport(selectedLesson.id, reportData, cycleTotalSessions, currentSessionNumber, selectedLesson);
    updateLesson(selectedLesson.id, { 
      status: 'completed',
      sessionNumber: currentSessionNumber,
      totalSessionsInPackage: cycleTotalSessions,
      paymentStatus: reportData.paymentStatus,
      amountPaid: reportData.amountPaid,
      recordingLink: lessonRecordingLink.trim() || undefined,
      recordingLink2: lessonRecordingLink2.trim() || undefined,
      zoomMeetingLink: lessonZoomMeetingLink.trim() || undefined,
      grainMeta: lessonGrainMeta,
      report: reportData
    }, selectedLesson);

    if (shouldShowPaymentCollection) {
      const targetAcc = selectedReceivingAccountId || financeAccounts.find(a => !a.deleted)?.id || 'acc_main_cash';
      if (activeLessonStudents.length > 1) {
        // In group lesson, update individual student payments safely
        activeLessonStudents.forEach(st => {
          const sp = reportData.studentPayments?.[st.id];
          if (sp?.status === 'paid' && sp.amount > 0) {
            updateLessonPaymentStatus(selectedLesson.id, 'paid', sp.amount, targetAcc, st.id);
          } else if (sp?.status === 'pending') {
            // P1-N5: un-marking a student paid must reach Finance too —
            // otherwise the Finance record stays 'paid' while the report
            // says 'pending'. Only un-pay when the lesson previously had
            // this student paid, so untouched students are left alone.
            const prevEntry: any =
              selectedLesson.studentPayments?.[st.id] ||
              selectedLesson.report?.studentPayments?.[st.id];
            const prevStatus = prevEntry?.paymentStatus || prevEntry?.status;
            if (prevStatus === 'paid') {
              updateLessonPaymentStatus(selectedLesson.id, 'pending', 0, undefined, st.id);
            }
          }
        });
      } else {
        if (singleEffectivePaid && singleEffectiveAmount > 0) {
          updateLessonPaymentStatus(selectedLesson.id, 'paid', singleEffectiveAmount, targetAcc, selectedLesson.studentId || targetStudent?.id);
        } else if (!singleEffectivePaid && selectedLesson.paymentStatus === 'paid') {
          updateLessonPaymentStatus(selectedLesson.id, 'pending', 0, undefined, selectedLesson.studentId || targetStudent?.id);
        }
      }
    }
    // The save went through: clear any nudge and re-arm it for next time.
    setGradesNudge(null);
    gradesNudgeSkippedRef.current = false;
    endActiveLessonTimer();
    storage.removeItem(`dl_draft_report_${selectedLesson.id}`);
    setIsEditingReport(false);
    setShowArabicParentReportModal(true); // Automatically open Arabic parent report to make sharing incredibly easy!
    try {
      /* confetti removed */
    } catch {}
  };

  // Communication Handlers with Recipient Validation & Teacher Name
  const handleSendConfirmationMessage = () => {
    const teacherEn = getTeacherEnglishName(profile, 'Lehrkraft');
    const teacherSig = teacherEn.startsWith('Herr ') || teacherEn.startsWith('Frau ') ? teacherEn : `Herr ${teacherEn}`;
    const text = `Hallo! Erinnerung an die Deutschstunde (${selectedLesson.title}) heute um ${selectedLesson.time} Uhr.\nMit freundlichen Grüßen,\n${teacherSig}`;
    sendWhatsAppWithGroupCheck(text);
  };

  const handleSendPaymentRequestMessage = () => {
    const teacherAr = getTeacherArabicName(profile, 'المعلم');
    const teacherSig = teacherAr.startsWith('أ.') || teacherAr.startsWith('الأستاذ') ? teacherAr : `أ. ${teacherAr}`;
    const text = `السلام عليكم ورحمة الله وبركاته\n\nتم الانتهاء من عدد الحصص المتفق عليها.\nبرجاء تحويل الرسوم المستحقة.\n\nمع تحيات\n${teacherSig}`;
    sendWhatsAppWithGroupCheck(text);
  };

  const handleStartTrip = () => {
    const teacherAr = getTeacherArabicName(profile, 'المعلم');
    const teacherSig = teacherAr.startsWith('أ.') || teacherAr.startsWith('الأستاذ') ? teacherAr : `أ. ${teacherAr}`;
    const text = `السلام عليكم ورحمة الله وبركاته\n\n${teacherSig} في الطريق الآن للحصة (${selectedLesson.title}). الوصول المتوقع خلال 20-30 دقيقة إن شاء الله. 🚗`;
    sendWhatsAppWithGroupCheck(text);
  };

  const handleOpenMaps = () => {
    const address = selectedLesson.locationAddress || targetGroup?.address || 'Cairo, Egypt';
    const encoded = encodeURIComponent(address);
    window.open(`https://www.google.com/maps/search/?api=1&query=${encoded}`, '_blank');
  };

  return (
    <div 
      role="dialog"
      data-modal="true"
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      style={{ overscrollBehaviorY: 'contain' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          closeLessonControl();
        }
      }} 
      className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 pb-0 overflow-hidden overscroll-contain"
    >
      <div 
        onClick={(e) => e.stopPropagation()} 
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        className="bg-surface border border-surface-border rounded-t-[20px] sm:rounded-xl mb-0 w-full max-w-xl shadow-xl overflow-hidden animate-scale-up overscroll-contain flex flex-col max-h-[94dvh] sm:max-h-[90vh]"
      >
        <div className="w-8 h-1 bg-slate-200 dark:bg-slate-800 rounded-full mx-auto mt-1.5 mb-0.5 sm:hidden shrink-0" />
        {/* Top Header */}
        <div className="bg-surface border-b border-surface-border px-3 py-1.5 sm:p-2.5 flex items-center justify-between relative shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 bg-primary-soft text-primary rounded-lg shrink-0">
              {selectedLesson.type === 'online' ? <Video className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="bg-primary-soft text-primary font-mono text-[9px] font-black px-1.5 py-0.2 rounded border border-primary-border">
                  {(selectedLesson.type || '').toUpperCase()}
                </span>
                {selectedLesson.grade && (
                  <span className="text-[10px] text-text-muted font-bold truncate">{selectedLesson.grade}</span>
                )}
                {hasCycle && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowReportForm(true);
                      setIsEditingSessionNumber(prev => !prev);
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-primary bg-primary-soft hover:bg-primary/20 px-1.5 py-0.2 rounded-md border border-primary-border transition-colors cursor-pointer"
                    title={_t('انقر لتعديل رقم الحصة في السايكل', 'Click to edit cycle session number', 'Klicken zum Ändern der Sitzungsnummer')}
                  >
                    <span>{_t(`الحصة ${currentSessionNumber} من ${cycleTotalSessions}`, `Session ${currentSessionNumber} of ${cycleTotalSessions}`, `Sitzung ${currentSessionNumber}/${cycleTotalSessions}`)}</span>
                    <Edit2 className="w-2.5 h-2.5 opacity-70" />
                  </button>
                )}
              </div>
              {targetGroup ? (
                <button
                  type="button"
                  onClick={() => setShowGroupProfile(true)}
                  className="group/grouplink flex items-center gap-1 mt-0.5 max-w-full text-start cursor-pointer hover:opacity-95 active:scale-[0.99] transition-all"
                  title={_t('انقر لفتح قائمة وبيانات المجموعة', 'Click to open group details & profile', 'Klicken, um Gruppendetails zu öffnen')}
                >
                  <h2 className="text-xs sm:text-sm font-black tracking-tight text-text-main group-hover/grouplink:text-primary transition-colors truncate">
                    {selectedLesson.title}
                  </h2>
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-md bg-primary/10 text-primary shrink-0 opacity-80 group-hover/grouplink:opacity-100 group-hover/grouplink:bg-primary group-hover/grouplink:text-white transition-all">
                    <ExternalLink className="w-2.5 h-2.5" />
                  </span>
                </button>
              ) : (
                <h2 className="text-xs sm:text-sm font-black tracking-tight text-text-main mt-0.5 truncate">{selectedLesson.title}</h2>
              )}
            </div>
          </div>

          <button
            onClick={closeLessonControl}
            className="p-1 bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-800 text-text-muted hover:text-text-main rounded-full transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-2.5 sm:p-3.5 space-y-2 sm:space-y-2.5 flex-1 min-h-0 overflow-y-auto font-sans pb-[max(16px,env(safe-area-inset-bottom,16px))]">
          {/* Homework Follow-Up Pending Banner */}
          {groupPendingFollowUp && !dismissFollowUpBanner && (
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-2.5 rounded-lg flex items-center justify-between gap-2.5 mb-1.5">
              <div className="flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                <span className="text-xs font-bold text-amber-800 dark:text-amber-400">Homework Follow-Up Pending</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowFollowUpModal(true)}
                  className="bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                >
                  Send Now
                </button>
                <button
                  onClick={() => setDismissFollowUpBanner(true)}
                  className="bg-amber-100 dark:bg-amber-900/40 hover:bg-amber-200 dark:hover:bg-amber-800 text-amber-700 dark:text-amber-300 text-[11px] font-bold px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Quick Lesson Banner & Convert Action */}
          {selectedLesson.isQuickLesson && (
            <div className="p-2.5 bg-primary-soft dark:bg-primary-soft border border-primary-border dark:border-primary-border rounded-lg flex items-center justify-between gap-2.5">
              <div className="space-y-0.5">
                <span className="text-xs font-black text-primary dark:text-primary flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5 text-primary fill-primary" />
                  <span>⚡ Quick Lesson</span>
                </span>
                <p className="text-[10px] text-primary dark:text-primary">
                  {selectedLesson.studentName} {selectedLesson.quickStudentPhone && `• Tel: ${selectedLesson.quickStudentPhone}`}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  const newStudent = convertQuickLessonToStudent(selectedLesson.id);
                  if (newStudent) {
                    closeLessonControl();
                  }
                }}
                className="bg-primary hover:bg-primary-hover text-white font-black text-[11px] px-2.5 py-1.5 rounded-lg shadow-2xs transition-all flex items-center gap-1 shrink-0 cursor-pointer active:scale-95"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Convert to Student</span>
              </button>
            </div>
          )}

          {/* SAVED REPORT QUICK REVIEW OR ACTIVE FORM */}
          {selectedLesson.report && !isEditingReport ? (
            /* QUICK REVIEW SUMMARY CARD */
            <div className="bg-surface-hover/80 border border-surface-border dark:border-surface-border-soft/80 rounded-lg p-3 space-y-2.5 shadow-2xs">
              <div className="flex items-center justify-between pb-1.5 border-b border-surface-border/80 dark:border-surface-border-soft/80">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-primary dark:text-primary" />
                  <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                    {t('auto_quick_review')}
                  </span>
                </div>
                <span className="text-[10px] font-bold text-primary dark:text-primary bg-primary-soft dark:bg-primary-soft px-2 py-0.5 rounded-md border border-primary-border dark:border-primary-border">
                  {t('auto_report_saved')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {/* Attendance Summary */}
                <div className="p-2.5 bg-surface rounded-lg border border-surface-border/80 dark:border-surface-border space-y-0.5">
                  <span className="block text-[9.5px] font-black uppercase text-text-muted/70">{t('auto_1_attendance')}</span>
                  <span className={`font-black flex items-center gap-1 ${
                    selectedLesson.report.attendanceStatus === 'present' ? 'text-primary dark:text-primary' :
                    selectedLesson.report.attendanceStatus === 'late' ? 'text-primary dark:text-primary' :
                    'text-primary dark:text-primary'
                  }`}>
                    {selectedLesson.report.attendanceStatus === 'present' && t('auto_present')}
                    {selectedLesson.report.attendanceStatus === 'late' && t('auto_late')}
                    {selectedLesson.report.attendanceStatus === 'absent' && t('auto_absent')}
                  </span>
                </div>

                {/* Homework Summary */}
                <div className="p-2.5 bg-surface rounded-lg border border-surface-border/80 dark:border-surface-border space-y-0.5">
                  <span className="block text-[9.5px] font-black uppercase text-text-muted/70">{t('auto_2_homework')}</span>
                  <div className="space-y-0.5">
                    <span className={`font-black text-xs ${
                      selectedLesson.report.homeworkStatus === 'completed' ? 'text-primary dark:text-primary' :
                      selectedLesson.report.homeworkStatus === 'assigned' ? 'text-primary dark:text-primary' :
                      'text-primary dark:text-primary'
                    }`}>
                      {selectedLesson.report.homeworkStatus === 'completed' && t('auto_completed')}
                      {selectedLesson.report.homeworkStatus === 'assigned' && t('auto_assigned')}
                      {selectedLesson.report.homeworkStatus === 'not_completed' && t('auto_not_completed')}
                    </span>
                    {selectedLesson.report.homeworkTitle && (
                      <p className="text-[10px] font-medium text-slate-600 dark:text-slate-300 truncate">
                        {selectedLesson.report.homeworkTitle}
                      </p>
                    )}
                    {(() => {
                      const linkedQuickInfo = resolveLinkedOnlineHomeworkForLesson(selectedLesson, syncedHomeworkAssignments, {
                        currentOwnerUid: homeworkOwnerUid
                      });
                      if (!linkedQuickInfo) return null;
                      return (
                        <div className="mt-1 pt-1 border-t border-surface-border/60 flex items-center justify-between gap-1.5">
                          <span className="text-[10px] font-bold text-primary truncate">
                            🎮 {linkedQuickInfo.title}
                          </span>
                          <span className={`text-[9px] font-black px-1.5 py-0.5 rounded shrink-0 ${
                            linkedQuickInfo.isValid
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                          }`}>
                            {linkedQuickInfo.isValid ? _t('نشط', 'Active', 'Aktiv') : linkedQuickInfo.statusLabelAr}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {/* Teacher Notes Summary */}
              {selectedLesson.report.teacherNotes && (
                <div className="p-2.5 bg-surface rounded-lg border border-surface-border/80 dark:border-surface-border space-y-0.5 text-xs">
                  <span className="block text-[9.5px] font-black uppercase text-text-muted/70">{t('auto_3_teacher_notes')}</span>
                  <p className="text-[11px] font-medium text-text-main italic">
                    "{selectedLesson.report.teacherNotes}"
                  </p>
                </div>
              )}

              {/* Cycle Session Number Summary Row */}
              {hasCycle && (
                <div className="p-2.5 bg-surface rounded-lg border border-surface-border/80 dark:border-surface-border flex items-center justify-between text-xs">
                  <div className="space-y-0.5">
                    <span className="block text-[9.5px] font-black uppercase text-text-muted/70">
                      {_t('رقم الحصة في السايكل', 'Session in Cycle', 'Sitzungsnummer')}
                    </span>
                    <span className="font-extrabold text-primary flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-md bg-primary text-white flex items-center justify-center text-[10px] font-black">
                        {currentSessionNumber}
                      </span>
                      <span>{_t(`الحصة ${currentSessionNumber} من إجمالي ${cycleTotalSessions} حصص`, `Session ${currentSessionNumber} of ${cycleTotalSessions}`, `Sitzung ${currentSessionNumber} von ${cycleTotalSessions}`)}</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowReportForm(true);
                      setIsEditingSessionNumber(true);
                    }}
                    className="px-2.5 py-1 bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-800 border border-surface-border rounded-lg text-xs font-bold text-primary flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                  >
                    <Edit2 className="w-3 h-3" />
                    <span>{_t('تعديل', 'Edit', 'Bearbeiten')}</span>
                  </button>
                </div>
              )}

              {/* Edit Report Toggle */}
              <div className="flex justify-end pt-0.5">
                <button
                  type="button"
                  onClick={() => setIsEditingReport(true)}
                  className="text-xs font-bold text-primary dark:text-primary hover:text-primary dark:hover:text-primary underline cursor-pointer"
                >
                  {t('auto_edit_report')}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* QUICK PRE-LESSON ACTIONS */}
              <div className="grid grid-cols-2 gap-1.5 pb-1.5 border-b border-surface-border">
                {/* Main Send Lesson Reminder Button */}
                <button
                  type="button"
                  onClick={() => setShowLessonReminderModal(true)}
                  className="bg-primary hover:bg-primary-hover active:scale-95 text-white font-bold text-xs py-2 px-2.5 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs min-w-0"
                >
                  <Send className="w-3.5 h-3.5 fill-white shrink-0" />
                  <span className="truncate">{t('auto_send_lesson_reminder')}</span>
                </button>

                {selectedLesson.type === 'online' ? (() => {
                  const zoomStatus = resolveCanonicalZoomLinkStatus({
                    group: targetGroup,
                    lesson: selectedLesson,
                    groupWeeklySessions
                  });
                  if (zoomStatus.url) {
                    return (
                      <a
                        href={zoomStatus.url}
                        target="_blank"
                        rel="noreferrer"
                        className="bg-primary hover:bg-primary-hover text-white font-bold text-xs py-2 px-2.5 rounded-lg transition-all flex items-center justify-center gap-1 shadow-2xs active:scale-95 min-w-0"
                      >
                        <Video className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{t('auto_open_zoom_link')}</span>
                        <ExternalLink className="w-3 h-3 shrink-0 opacity-80" />
                      </a>
                    );
                  }
                  const warningMsg =
                    zoomStatus.status === 'needs_update'
                      ? _t('اجتماع Zoom لهذه الحصة يحتاج تحديث أولاً من إدارة Zoom أو صفحة المجموعة', 'This slot’s Zoom meeting needs an update in Zoom Manager or Group profile first')
                      : zoomStatus.status === 'error'
                      ? _t('فشلت مزامنة Zoom لهذه الحصة — أعد المزامنة لاعتماد الرابط', 'Zoom sync failed for this slot — resync to approve its link')
                      : zoomStatus.status === 'pending'
                      ? _t('رابط Zoom لهذه الحصة بانتظار التحقق والمزامنة أولاً', 'This slot’s Zoom link is pending verification and sync')
                      : _t('لا يوجد رابط Zoom معتمد لهذا الموعد — زامن الجلسة من إدارة Zoom أولاً', 'No approved Zoom link for this slot — sync the session in Zoom Manager first');
                  const buttonLabel =
                    zoomStatus.status === 'needs_update'
                      ? _t('Zoom يحتاج تحديث', 'Zoom needs update')
                      : zoomStatus.status === 'error'
                      ? _t('خطأ في Zoom', 'Zoom sync error')
                      : _t('Zoom غير متزامن', 'Zoom not synced');
                  return (
                    <button
                      type="button"
                      onClick={() => triggerToast(warningMsg)}
                      className={`font-bold text-xs py-2 px-2.5 rounded-lg transition-all flex items-center justify-center gap-1 shadow-2xs active:scale-95 min-w-0 cursor-pointer border ${
                        zoomStatus.status === 'error'
                          ? 'bg-rose-500/15 border-rose-500/35 text-rose-700 dark:text-rose-300'
                          : 'bg-amber-500/15 border-amber-500/35 text-amber-800 dark:text-amber-300'
                      }`}
                      title={warningMsg}
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{buttonLabel}</span>
                    </button>
                  );
                })() : null}
              </div>

              {/* SECTION 2 – SESSION TIMER */}
              <div className="bg-surface border border-surface-border rounded-xl p-2.5 sm:p-3 shadow-2xs space-y-1.5 sm:space-y-2 text-center relative overflow-hidden">
                {/* Background ambient glow when timer is running */}
                {isTimerRunning && (
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 bg-primary/20 rounded-full blur-[40px] pointer-events-none animate-pulse" />
                )}
                
                <div className="flex items-center justify-between relative z-10 text-[10px]">
                  <span className="font-black uppercase tracking-wider text-text-muted flex items-center gap-1">
                    <Clock className={`w-3.5 h-3.5 ${isTimerRunning ? 'text-primary animate-pulse' : 'text-text-muted/70'}`} />
                    <span className="hidden sm:inline">{t('auto_live_lesson_timer')}</span>
                    <span className="sm:hidden">{_t('المؤقت', 'Timer', 'Timer')}</span>
                  </span>

                  <div className="flex items-center gap-1">
                    <span className="font-bold text-primary dark:text-primary bg-primary-soft dark:bg-primary-soft px-1.5 py-0.2 rounded border border-primary-border/30">
                      {selectedLesson.status === 'completed' ? t('auto_completed_9') :
                       selectedLesson.status === 'cancelled' ? t('auto_cancelled') :
                       isTimerRunning ? t('auto_in_progress') :
                       timerSeconds > 0 ? t('auto_paused') :
                       t('auto_scheduled')}
                    </span>
                    <span className="font-bold text-slate-500 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.2 rounded border border-slate-200 dark:border-slate-700">
                      {_t(
                        `${selectedLesson.durationMinutes || 60} د`,
                        `${selectedLesson.durationMinutes || 60} min`,
                        `${selectedLesson.durationMinutes || 60} Min`
                      )}
                    </span>
                  </div>
                </div>

                {/* Stopwatch Display */}
                <div className="py-0.5 sm:py-1 relative z-10">
                  <div className="flex justify-center">
                    <div className="relative flex flex-col items-center w-full max-w-xs">
                      <span className={`text-3xl sm:text-4xl font-black font-mono tracking-tight transition-all duration-300 ${isTimerRunning ? 'text-primary drop-shadow-[0_0_15px_rgba(var(--color-primary-rgb),0.4)]' : 'text-slate-700 dark:text-slate-300'}`}>
                        {formatTimer(timerSeconds)}
                      </span>
                      
                      {/* Sleek Minimal Progress Bar (No text, strictly visual progress) */}
                      <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden mt-1.5">
                        <div 
                          className={`h-full transition-all duration-500 rounded-full ${
                            (timerSeconds / ((selectedLesson.durationMinutes || 60) * 60)) >= 1
                              ? 'bg-amber-500'
                              : 'bg-primary'
                          }`}
                          style={{ 
                            width: `${Math.min(100, Math.max(0, (timerSeconds / ((selectedLesson.durationMinutes || 60) * 60)) * 100))}%` 
                          }}
                        />
                      </div>

                      {timerSeconds > 0 && (
                        <span className="text-[9px] text-text-muted mt-0.5 font-bold">
                          {t('auto_elapsed_time')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Timer & Main Action Buttons */}
                <div className="flex flex-col gap-1.5 relative z-10">
                  {selectedLesson.status !== 'completed' && selectedLesson.status !== 'cancelled' && (
                    <div className="grid grid-cols-2 gap-1.5">
                      {/* If lesson has NOT started yet */}
                      {selectedLesson.status === 'scheduled' && timerSeconds === 0 ? (
                        <>
                          <button
                            type="button"
                            onClick={handleStartLesson}
                            className="bg-primary hover:bg-primary-hover active:scale-95 text-white font-black text-xs py-2 px-3 rounded-lg shadow-2xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-white animate-pulse" />
                            <span>{t('auto_start_session')}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSaveReport()}
                            className="bg-primary hover:bg-primary-hover active:scale-95 text-white font-black text-xs py-2 px-3 rounded-lg shadow-2xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>{t('auto_end_session')}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setShowCancelPrompt(true)}
                            className="col-span-2 bg-red-50/70 hover:bg-red-100 dark:bg-red-950/20 text-red-600 dark:text-red-400 font-bold text-[11px] py-1.5 px-2 rounded-lg border border-red-200/60 dark:border-red-900/40 transition-all flex items-center justify-center gap-1 cursor-pointer active:scale-95"
                          >
                            <Ban className="w-3 h-3 text-red-500" />
                            <span>{t('auto_cancel_session')}</span>
                          </button>
                        </>
                      ) : (
                        /* If lesson is in progress or timer is active */
                        <>
                          {!isTimerRunning ? (
                            <button
                              type="button"
                              onClick={handleStartLesson}
                              className="bg-primary hover:bg-primary-hover active:scale-95 text-white font-black text-xs py-2 px-3 rounded-lg shadow-2xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5 fill-white" />
                              <span>{t('auto_resume_session')}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={handlePauseLesson}
                              className="bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-black text-xs py-2 px-3 rounded-lg shadow-2xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Pause className="w-3.5 h-3.5 fill-white" />
                              <span>{t('auto_pause')}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleSaveReport()}
                            className="bg-primary hover:bg-primary-hover active:scale-95 text-white font-black text-xs py-2 px-3 rounded-lg shadow-2xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>{t('auto_end_session')}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setShowCancelPrompt(true)}
                            className="col-span-2 bg-red-50/70 hover:bg-red-100 dark:bg-red-950/20 text-red-600 dark:text-red-400 font-bold text-[11px] py-1.5 px-2 rounded-lg border border-red-200/60 dark:border-red-900/40 transition-all flex items-center justify-center gap-1 cursor-pointer active:scale-95"
                          >
                            <Ban className="w-3 h-3 text-red-500" />
                            <span>{t('auto_cancel_session')}</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* CANCELLATION PROMPT BOX */}
                {showCancelPrompt && (
                  <div className="mt-2.5 p-3 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50 rounded-xl space-y-2 animate-fade-in">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase text-red-600 dark:text-red-400 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>{t('auto_confirm_lesson_cancellation')}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowCancelPrompt(false)}
                        className="text-red-600/70 hover:text-red-600 dark:text-red-400/70 dark:hover:text-red-400 p-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <p className="text-[11px] text-red-800 dark:text-red-300">
                      {t('auto_are_you_sure_you_want_to_cance')}
                    </p>

                    <textarea
                      rows={2}
                      value={cancelReasonNote}
                      onChange={(e) => setCancelReasonNote(e.target.value)}
                      placeholder={t('auto_enter_cancellation_reason_opt')}
                      className="w-full p-2 bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/50 rounded-lg text-xs text-text-main placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-red-500/20"
                    />

                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowCancelPrompt(false)}
                        className="px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        {t('auto_back')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsTimerRunning(false);
                          endActiveLessonTimer();
                          storage.removeItem(`dl_draft_report_${selectedLesson.id}`);
                          cancelLesson(selectedLesson.id, cancelReasonNote);
                          setShowCancelPrompt(false);
                        }}
                        className="px-3 py-1.5 bg-red-600 hover:bg-red-700 active:scale-95 text-white font-black text-xs rounded-lg shadow-2xs cursor-pointer flex items-center gap-1 transition-all"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{t('auto_yes_cancel_lesson')}</span>
                      </button>
                    </div>
                  </div>
                )}

              {/* SECTION 3 – MANDATORY SESSION REPORT */}
              {(showReportForm || timerSeconds > 0 || selectedLesson.status === 'in_progress' || selectedLesson.status === 'completed') && (() => {
                const isReportFormValid = (() => {
                  if (isQuick) return true; // Quick lesson can always be completed with instant defaults
                  if (!lessonWhatWasTaught.trim()) return false;
                  if (!lessonNextHomework.trim() && !onlineHomeworkAssignmentId.trim()) return false;
                  return true;
                })();

                return (
                  <form onSubmit={(e) => { e.preventDefault(); if (isReportFormValid) handleSaveReport(); }} className="space-y-3 pt-2.5 border-t border-surface-border">
                    {gradesNudge ? (
                      <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl space-y-2 animate-fade-in">
                        <p className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          {_t('تنبيه: درجات ناقصة', 'Reminder: missing grades', 'Hinweis: Noten fehlen')}
                        </p>
                        <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400 leading-relaxed">
                          {_t(
                            `${gradesNudge.students.map((s) => s.studentName).join('، ')} — مفيش درجة إملاء ولا امتحان ولا تقييم أداء. من غيرهم قسم الدرجات والمستوى في بوابة ولي الأمر هيفضل فاضي.`,
                            `${gradesNudge.students.map((s) => s.studentName).join(', ')} — no dictation grade, no exam grade and no performance rating. Without them the Grades and Level sections in the parent portal stay empty.`,
                            `${gradesNudge.students.map((s) => s.studentName).join(', ')} — keine Diktatnote, keine Prüfungsnote und keine Leistungsbewertung. Ohne sie bleiben die Noten und das Niveau im Elternportal leer.`
                          )}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => { gradesNudgeSkippedRef.current = true; setGradesNudge(null); handleSaveReport(); }}
                            className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black cursor-pointer"
                          >
                            {_t('تخطي — احفظ من غير درجات', 'Skip — save without grades', 'Überspringen — ohne Noten speichern')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setGradesNudge(null)}
                            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-black cursor-pointer border border-slate-200 dark:border-slate-700"
                          >
                            {_t('أضف الدرجات', 'Add the grades', 'Noten ergänzen')}
                          </button>
                        </div>
                      </div>
                    ) : null}
                    <div className="flex items-center justify-between bg-primary-soft/50 p-2 rounded-lg border border-primary-border/40">
                      <h3 className="text-xs font-black text-primary flex items-center gap-1.5 font-mono">
                        <FileText className="w-3.5 h-3.5 text-primary" />
                        <span>{t('auto_unified_session_report')}</span>
                      </h3>
                      <div className="flex items-center gap-2">
                        {/* Quick Checkmark Save button in header */}
                        <button
                          type="button"
                          onClick={() => handleSaveReport()}
                          className="px-2.5 py-1 bg-primary hover:bg-primary-hover active:scale-95 text-white font-black text-xs rounded-lg transition-all flex items-center gap-1 cursor-pointer shadow-2xs"
                          title={_t('حفظ البيانات والتعديلات فوراً (زر الصح)', 'Save Changes Now (Checkmark)', 'Speichern')}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                          <span>{_t('حفظ', 'Save', 'Speichern')}</span>
                        </button>
                        {selectedLesson.status !== 'in_progress' && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowReportForm(false);
                              setIsEditingReport(false);
                            }}
                            className="text-[10px] text-text-muted hover:text-text-main font-bold hover:underline cursor-pointer"
                          >
                            {t('auto_hide_report')}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Cycle Session Number Banner & Edit Button */}
                    {hasCycle && (
                      <div className="space-y-2">
                        <div className="bg-primary-soft/30 dark:bg-primary-soft/10 border border-primary-border/60 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-primary text-white flex items-center justify-center font-black text-sm shadow-2xs shrink-0">
                              {currentSessionNumber}
                            </div>
                            <div>
                              <div className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                                {_t('رقم الحصة في السايكل', 'Session in Cycle', 'Sitzungsnummer')}
                              </div>
                              <div className="text-xs font-bold text-text-main">
                                {_t(`الحصة ${currentSessionNumber} من إجمالي ${cycleTotalSessions} حصص`, `Session ${currentSessionNumber} of ${cycleTotalSessions} total`, `Sitzung ${currentSessionNumber} von ${cycleTotalSessions}`)}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setIsEditingSessionNumber(prev => !prev)}
                            className="px-3 py-1.5 bg-surface hover:bg-surface-hover border border-primary-border text-primary font-bold text-xs rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs active:scale-95 shrink-0"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>{isEditingSessionNumber ? _t('إخفاء خيارات التعديل', 'Hide Edit', 'Ausblenden') : _t('تعديل رقم الحصة', 'Edit Session Number', 'Sitzungsnummer bearbeiten')}</span>
                          </button>
                        </div>

                        {/* Inline Session Number Editor */}
                        {isEditingSessionNumber && (
                          <div className="p-3 bg-surface border border-primary-border rounded-xl space-y-2.5 animate-fade-in shadow-xs">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-black text-text-main flex items-center gap-1.5">
                                <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
                                <span>{_t('اختر رقم الحصة في السايكل:', 'Select session in cycle:', 'Sitzung wählen:')}</span>
                              </span>
                              <span className="text-[11px] text-text-muted font-bold">
                                {_t(`سايكل المجموعة: ${cycleTotalSessions} حصص`, `Group cycle: ${cycleTotalSessions} sessions`, `Gruppenzyklus: ${cycleTotalSessions}`)}
                              </span>
                            </div>

                            {/* Dynamic Quick Number Pills strictly matching cycleTotalSessions */}
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {Array.from({ length: cycleTotalSessions }, (_, i) => i + 1).map(num => (
                                <button
                                  key={num}
                                  type="button"
                                  onClick={() => handleUpdateSessionNumber(num)}
                                  className={`min-w-[38px] h-8 px-2.5 text-xs font-black rounded-lg transition-all cursor-pointer flex items-center justify-center ${
                                    currentSessionNumber === num
                                      ? 'bg-primary text-white shadow-2xs scale-105 ring-2 ring-primary/30'
                                      : 'bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-800 text-text-main border border-surface-border'
                                  }`}
                                >
                                  {num}
                                </button>
                              ))}
                            </div>

                            {/* Manual Stepper & Input */}
                            <div className="flex items-center gap-2 pt-1.5 border-t border-surface-border/60">
                              <span className="text-xs text-text-muted font-bold">{_t('أو اكتب الرقم:', 'Or enter number:', 'Oder Eingabe:')}</span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateSessionNumber(Math.max(1, currentSessionNumber - 1))}
                                  className="w-7 h-7 rounded-md bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-800 border border-surface-border flex items-center justify-center text-xs font-black cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <input
                                  type="number"
                                  min={1}
                                  max={cycleTotalSessions}
                                  value={currentSessionNumber}
                                  onChange={(e) => {
                                    const val = parseInt(e.target.value, 10);
                                    if (!isNaN(val) && val >= 1 && val <= cycleTotalSessions) {
                                      handleUpdateSessionNumber(val);
                                    }
                                  }}
                                  className="w-14 text-center py-1 bg-surface border border-surface-border rounded-md text-xs font-black focus:ring-2 focus:ring-primary/20 outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleUpdateSessionNumber(Math.min(cycleTotalSessions, currentSessionNumber + 1))}
                                  className="w-7 h-7 rounded-md bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-800 border border-surface-border flex items-center justify-center text-xs font-black cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            {/* Explicit Save Cycle Edit Button & Feedback */}
                            <div className="pt-2 border-t border-surface-border/60 space-y-2">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleUpdateSessionNumber(currentSessionNumber);
                                    setIsEditingSessionNumber(false);
                                  }}
                                  className="flex-1 py-2 px-3 bg-primary hover:bg-primary-hover text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-98"
                                >
                                  <Check className="w-4 h-4" />
                                  <span>{_t('💾 حفظ تعديل السايكل وتطبيق التسلسل', 'Save Cycle Edit & Apply Sequence', 'Zyklusänderung speichern')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setIsEditingSessionNumber(false)}
                                  className="py-2 px-2.5 bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-800 text-text-muted text-xs font-bold rounded-xl border border-surface-border transition-all cursor-pointer"
                                >
                                  {_t('إغلاق', 'Close', 'Schließen')}
                                </button>
                              </div>

                              {cycleSaveToast && (
                                <div className="p-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-lg border border-emerald-200/60 dark:border-emerald-800/60 flex items-center gap-1.5 animate-scale-up">
                                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  <span>{cycleSaveToast}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Grain Assistant: Zoom Link Verification, Recording Matcher & Educational Drafts */}
                    <GrainLessonMatcherPanel
                      selectedLesson={selectedLesson}
                      lessons={lessons}
                      groups={groups}
                      students={students}
                      lessonRecordingLink={lessonRecordingLink}
                      lessonRecordingLink2={lessonRecordingLink2}
                      lessonZoomMeetingLink={lessonZoomMeetingLink}
                      grainMeta={lessonGrainMeta}
                      onChangeZoomMeetingLink={setLessonZoomMeetingLink}
                      onApplyConfirmedMatch={({ targetSlot, recordingUrl, updatedGrainMeta, targetLessonId }) => {
                        if (targetLessonId === selectedLesson.id) {
                          if (targetSlot === 'part2') {
                            setShowRecordingLink2(true);
                            setLessonRecordingLink2(recordingUrl);
                          } else {
                            setLessonRecordingLink(recordingUrl);
                          }
                          setLessonGrainMeta(updatedGrainMeta);
                          updateLesson(selectedLesson.id, {
                            ...(targetSlot === 'part2' ? { recordingLink2: recordingUrl } : { recordingLink: recordingUrl }),
                            zoomMeetingLink: lessonZoomMeetingLink.trim() || undefined,
                            grainMeta: updatedGrainMeta
                          });
                        } else {
                          // Teacher explicitly chose another candidate lesson
                          updateLesson(targetLessonId, {
                            ...(targetSlot === 'part2' ? { recordingLink2: recordingUrl } : { recordingLink: recordingUrl }),
                            grainMeta: updatedGrainMeta
                          });
                        }
                      }}
                      onApplyApprovedEducationalSummary={handleApplyApprovedEducationalSummary}
                      onApplyApprovedHomework={(homeworkText) => {
                        setLessonNextHomework(homeworkText);
                      }}
                      onUpdateLesson={(lessonId, patch) => {
                        updateLesson(lessonId, patch);
                        if (lessonId === selectedLesson.id) {
                          if (patch.recordingLink !== undefined) {
                            setLessonRecordingLink(patch.recordingLink || '');
                          }
                          if (patch.recordingLink2 !== undefined) {
                            if (patch.recordingLink2) setShowRecordingLink2(true);
                            setLessonRecordingLink2(patch.recordingLink2 || '');
                          }
                          if (patch.grainMeta !== undefined) {
                            setLessonGrainMeta(patch.grainMeta);
                          }
                          if (typeof patch.whatWasTaught === 'string' && patch.whatWasTaught.trim()) {
                            setLessonWhatWasTaught(patch.whatWasTaught);
                          }
                        }
                      }}
                      _t={_t}
                    />

                    {/* Subject Taught */}
                    <div className="space-y-1">
                      <label className="text-xs font-black text-text-main flex items-center gap-1">
                        <span className="text-primary">*</span>
                        <span>{t('auto_subject_taught_content_less')}</span>
                      </label>
                      <textarea
                        rows={2}
                        value={lessonWhatWasTaught}
                        onChange={(e) => setLessonWhatWasTaught(e.target.value)}
                        className="w-full px-3 py-1.5 bg-surface-hover hover:bg-slate-50 focus:bg-white border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/60"
                        placeholder={t('auto_enter_topics_taught_new_gramm')}
                      />
                      {/* Q14: Grain title picker — auto-fetches the matched recording when the report opens (online lessons only, never cancelled lessons). */}
                      {selectedLesson.type === 'online' && selectedLesson.status !== 'cancelled' && (
                        <GrainTitlePicker
                          selectedLesson={selectedLesson}
                          lessons={lessons}
                          groups={groups}
                          students={students}
                          grainMeta={lessonGrainMeta}
                          onApplyTitle={handleApplyApprovedEducationalSummary}
                          onUpdateLesson={(lessonId, patch) => updateLesson(lessonId, patch)}
                          onRecordingLinkFound={({ recordingLink, recordingLink2 }) => {
                            if (recordingLink) setLessonRecordingLink(recordingLink);
                            if (recordingLink2) {
                              setShowRecordingLink2(true);
                              setLessonRecordingLink2(recordingLink2);
                            }
                          }}
                          currentRecordingLink={lessonRecordingLink}
                          currentRecordingLink2={lessonRecordingLink2}
                          _t={_t}
                          triggerToast={triggerToast}
                        />
                      )}
                      {/* Quick-insert presets for "ما تم شرحه" */}
                      <ReportPresetPicker
                        presets={EXPLANATION_REPORT_PRESETS}
                        lessonTitle={reportLessonTitle}
                        onInsert={(line) => appendReportPresetLine(setLessonWhatWasTaught, line)}
                      />
                    </div>

                    {/* Previous Homework Description */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-black text-text-main flex items-center gap-1">
                          <ClipboardCheck className="w-3.5 h-3.5 text-primary" />
                          <span>{_t('الواجب السابق (الذي تمت مراجعته في الحصة)', 'Previous Homework (Checked in Session)', 'Vorherige Hausaufgabe')}</span>
                        </label>
                        {detectedPreviousHomework && (
                          <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded border border-emerald-200/50">
                            {_t('تم جلبه من الحصة السابقة', 'Loaded from previous lesson', 'Aus vorheriger Stunde')}
                          </span>
                        )}
                      </div>
                      <textarea
                        rows={2}
                        value={lessonPreviousHomework}
                        onChange={(e) => setLessonPreviousHomework(e.target.value)}
                        className="w-full px-3 py-1.5 bg-surface-hover hover:bg-slate-50 focus:bg-white border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/60"
                        placeholder={_t('اكتب تفاصيل الواجب السابق هنا (يُملأ تلقائياً من الحصة السابقة إن وُجد)...', 'Enter previous homework details...', 'Vorherige Hausaufgabe hier eingeben...')}
                      />
                    </div>

                    {/* Next Homework Description */}
                    <div className="space-y-1">
                      <label className="text-xs font-black text-text-main flex items-center gap-1">
                        <span className="text-primary">*</span>
                        <span>{t('auto_next_homework_assigned_to_stud')}</span>
                      </label>
                      <textarea
                        rows={2}
                        value={lessonNextHomework}
                        onChange={(e) => setLessonNextHomework(e.target.value)}
                        className="w-full px-3 py-1.5 bg-surface-hover hover:bg-slate-50 focus:bg-white border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/60"
                        placeholder={t('auto_enter_details_of_homework_pag')}
                      />
                      {/* Quick-insert presets for the next homework */}
                      <ReportPresetPicker
                        presets={HOMEWORK_REPORT_PRESETS}
                        lessonTitle={reportLessonTitle}
                        onInsert={(line) => appendReportPresetLine(setLessonNextHomework, line)}
                      />
                    </div>

                    {/* Optional Online Homework Attachment (Full Existing Homework Creation Flow) */}
                    {(() => {
                      const attachedValidation = onlineHomeworkAssignmentId.trim()
                        ? resolveLinkedOnlineHomeworkForLesson(
                            {
                              ...selectedLesson,
                              report: {
                                ...(selectedLesson.report || {}),
                                attendanceStatus: attendance,
                                homeworkStatus,
                                homeworkTitle,
                                homeworkDescription,
                                onlineHomeworkAssignmentId: onlineHomeworkAssignmentId.trim(),
                                onlineHomeworkShortId: onlineHomeworkShortId.trim() || undefined,
                                onlineHomeworkTitle: onlineHomeworkTitle.trim() || undefined,
                                quizScore,
                                examScore,
                                participationScore,
                                paymentStatus,
                                amountPaid,
                                teacherNotes
                              }
                            },
                            syncedHomeworkAssignments,
                            { currentOwnerUid: homeworkOwnerUid }
                          )
                        : null;

                      return (
                        <div className="bg-surface p-3 rounded-xl border border-surface-border space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5">
                              <BookOpen className="w-4 h-4 text-primary shrink-0" />
                              <span className="text-xs font-black text-text-main">
                                {_t('Online Homework (اختياري)', 'Online Homework (Optional)', 'Online-Hausaufgabe (Optional)')}
                              </span>
                            </div>

                            {!attachedValidation ? (
                              <button
                                type="button"
                                onClick={() => setShowOnlineHomeworkModal(true)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black bg-primary hover:bg-primary-hover text-white transition-all shadow-2xs active:scale-95 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>{_t('إضافة Homework', 'Add Homework', 'Hausaufgabe hinzufügen')}</span>
                              </button>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setShowOnlineHomeworkModal(true)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-primary-soft hover:bg-primary/15 text-primary border border-primary-border/60 transition-all cursor-pointer"
                                  title={_t('استبدال الواجب الأونلاين بواجب جديد', 'Replace Online Homework', 'Online-Hausaufgabe ersetzen')}
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  <span>{_t('استبدال', 'Replace', 'Ersetzen')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOnlineHomeworkAssignmentId('');
                                    setOnlineHomeworkShortId('');
                                    setOnlineHomeworkTitle('');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-950/30 dark:hover:bg-red-950/50 dark:text-red-400 border border-red-200 dark:border-red-900/50 transition-all cursor-pointer"
                                  title={_t('إزالة الربط من التقرير دون حذف الواجب', 'Detach from report without deleting assignment', 'Verknüpfung entfernen')}
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>{_t('إزالة', 'Remove', 'Entfernen')}</span>
                                </button>
                              </div>
                            )}
                          </div>

                          {attachedValidation ? (
                            <div className="p-2.5 rounded-lg bg-surface-hover/80 border border-surface-border space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-extrabold text-text-main truncate">
                                  🎯 {attachedValidation.title}
                                </span>
                                <span
                                  className={`text-[10px] font-black px-2 py-0.5 rounded-md shrink-0 ${
                                    attachedValidation.isValid
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                      : attachedValidation.isPendingSync
                                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                                      : 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                                  }`}
                                >
                                  {_t(attachedValidation.statusLabelAr, attachedValidation.statusLabelEn, attachedValidation.statusLabelDe)}
                                </span>
                              </div>

                              {attachedValidation.isValid && attachedValidation.shareUrl ? (
                                <div className="flex items-center justify-between gap-2 bg-surface px-2.5 py-1.5 rounded-lg border border-surface-border/80" dir="ltr">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <Link2 className="w-3.5 h-3.5 text-primary shrink-0" />
                                    <span className="text-[11px] font-mono text-primary truncate">
                                      {attachedValidation.shareUrl}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard.writeText(attachedValidation.shareUrl!);
                                        setCopiedOnlineHwLink(true);
                                        setTimeout(() => setCopiedOnlineHwLink(false), 2000);
                                      }}
                                      className="px-2 py-1 text-[10px] font-bold bg-primary-soft text-primary hover:bg-primary/20 rounded-md flex items-center gap-1 cursor-pointer"
                                    >
                                      {copiedOnlineHwLink ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                      <span>{copiedOnlineHwLink ? _t('تم النسخ', 'Copied', 'Kopiert') : _t('نسخ', 'Copy', 'Kopieren')}</span>
                                    </button>
                                    <a
                                      href={attachedValidation.shareUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="p-1 text-primary hover:bg-primary-soft rounded-md"
                                      title={_t('فتح الرابط', 'Open link', 'Link öffnen')}
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                  </div>
                                </div>
                              ) : (
                                <p className="text-[11px] text-text-muted font-medium">
                                  {attachedValidation.isPendingSync
                                    ? _t('سيتم تفعيل الرابط تلقائياً فور اكتمال الحفظ السحابي.', 'Link will become shareable as soon as cloud sync completes.', 'Link wird nach der Cloud-Synchronisierung aktiv.')
                                    : _t('لن يتم إظهار هذا الرابط للطلاب أو أولياء الأمور لعدم صلاحيته.', 'This invalid/deleted link will not be shared with students or parents.', 'Dieser ungültige Link wird nicht geteilt.')}
                                </p>
                              )}
                            </div>
                          ) : (
                            <p className="text-[11px] text-text-muted">
                              {_t(
                                'يمكنك إرفاق واجب تفاعلي أونلاين داخل التقرير بجانب الواجب النصي أو بدلاً منه.',
                                'Optionally create and attach an interactive online homework right inside this report.',
                                'Optional eine interaktive Online-Hausaufgabe erstellen und direkt anfügen.'
                              )}
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    {/* Lecture / Session Recording Links */}
                    <div className="space-y-2 bg-surface p-3 sm:p-3.5 rounded-xl border border-surface-border">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-1.5">
                          <Video className="w-4 h-4 text-primary" />
                          <span className="text-xs font-black text-text-main">
                            {_t('روابط تسجيل الحصة', 'Session Recordings', 'Aufnahmelinks der Lektion')}
                          </span>
                        </div>

                        {/* Open Grain Button */}
                        <a
                          href="https://grain.com/app/meetings"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-black bg-purple-50 hover:bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:hover:bg-purple-900/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60 transition-all shadow-2xs active:scale-95 cursor-pointer"
                          title="Open Grain Meetings"
                        >
                          <ExternalLink className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                          <span>Open Grain</span>
                        </a>
                      </div>

                      {/* Part 1 Recording Input */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-bold text-text-muted">
                          <span>{_t('التسجيل الأول (الجزء 1)', 'Recording 1 (Part 1)', 'Aufnahme 1 (Teil 1)')}</span>
                          {!showRecordingLink2 && !lessonRecordingLink2 && (
                            <button
                              type="button"
                              onClick={() => setShowRecordingLink2(true)}
                              className="text-[10px] font-black text-primary hover:underline flex items-center gap-0.5 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>{_t('+ إضافة تسجيل ثانٍ للحصة', '+ Add Part 2 Recording', '+ Teil 2 hinzufügen')}</span>
                            </button>
                          )}
                        </div>
                        <div className="relative flex items-center">
                          <input
                            type="url"
                            value={lessonRecordingLink}
                            onChange={(e) => setLessonRecordingLink(e.target.value)}
                            className="w-full pl-3 pr-16 py-2 bg-surface-hover hover:bg-slate-50 focus:bg-white border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/50 font-mono text-left"
                            placeholder="https://... (Grain, Zoom, YouTube, Drive)"
                            dir="ltr"
                          />
                          {lessonRecordingLink.trim() && (
                            <div className="absolute right-2 flex items-center gap-1">
                              <a
                                href={lessonRecordingLink.trim()}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1 text-primary hover:text-primary-hover hover:bg-primary-soft rounded transition-colors"
                                title={_t('فتح الرابط والتأكد منه', 'Open & Test Link', 'Link testen')}
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                              <button
                                type="button"
                                onClick={() => setLessonRecordingLink('')}
                                className="p-1 text-text-muted hover:text-red-500 rounded transition-colors"
                                title={_t('مسح', 'Clear', 'Löschen')}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Part 2 Recording Input */}
                      {(showRecordingLink2 || lessonRecordingLink2.trim()) && (
                        <div className="space-y-1 pt-1.5 border-t border-slate-100 dark:border-surface-border">
                          <div className="flex items-center justify-between text-[11px] font-bold text-text-muted">
                            <span>{_t('التسجيل الثاني (الجزء 2)', 'Recording 2 (Part 2)', 'Aufnahme 2 (Teil 2)')}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setLessonRecordingLink2('');
                                setShowRecordingLink2(false);
                              }}
                              className="text-[10px] font-bold text-red-500 hover:underline flex items-center gap-0.5 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                              <span>{_t('إلغاء الجزء الثاني', 'Remove Part 2', 'Teil 2 entfernen')}</span>
                            </button>
                          </div>
                          <div className="relative flex items-center">
                            <input
                              type="url"
                              value={lessonRecordingLink2}
                              onChange={(e) => setLessonRecordingLink2(e.target.value)}
                              className="w-full pl-3 pr-16 py-2 bg-surface-hover hover:bg-slate-50 focus:bg-white border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/50 font-mono text-left"
                              placeholder="https://... (Grain, Zoom, YouTube, Drive - Part 2)"
                              dir="ltr"
                            />
                            {lessonRecordingLink2.trim() && (
                              <div className="absolute right-2 flex items-center gap-1">
                                <a
                                  href={lessonRecordingLink2.trim()}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1 text-primary hover:text-primary-hover hover:bg-primary-soft rounded transition-colors"
                                  title={_t('فتح الرابط والتأكد منه', 'Open & Test Link', 'Link testen')}
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                                <button
                                  type="button"
                                  onClick={() => setLessonRecordingLink2('')}
                                  className="p-1 text-text-muted hover:text-red-500 rounded transition-colors"
                                  title={_t('مسح', 'Clear', 'Löschen')}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                    </div>

                    {/* Individual Students Performance and Scores */}
                    <div className="space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                        <h4 className="text-[11px] font-black text-slate-500 uppercase flex items-center gap-1">
                          {t('auto_status_performance_of_eac')}
                        </h4>
                        {activeLessonStudents.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1 text-[10px]">
                            <span className="text-text-muted font-bold">{_t('الكل:', 'All:', 'Alle:')}</span>
                            <button
                              type="button"
                              onClick={() => {
                                const updates: Record<string, 'yes'> = {};
                                activeLessonStudents.forEach(s => { updates[s.id] = 'yes'; });
                                setStudentHomeworkDone(prev => ({ ...prev, ...updates }));
                              }}
                              className="px-1.5 py-0.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 rounded text-[9.5px] font-bold hover:bg-emerald-100 transition-colors cursor-pointer"
                            >
                              {_t('حل الواجب 👍', 'HW Done', 'HA erledigt')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const updates: Record<string, number> = {};
                                activeLessonStudents.forEach(s => { updates[s.id] = -1; });
                                setStudentDictationGrade(prev => ({ ...prev, ...updates }));
                              }}
                              className="px-1.5 py-0.5 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50 rounded text-[9.5px] font-bold hover:bg-amber-100 transition-colors cursor-pointer"
                            >
                              {_t('إملاء مكانش فيه', 'No Dictation', 'Kein Diktat')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const updates: Record<string, number> = {};
                                activeLessonStudents.forEach(s => { updates[s.id] = -1; });
                                setStudentExamGrade(prev => ({ ...prev, ...updates }));
                              }}
                              className="px-1.5 py-0.5 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50 rounded text-[9.5px] font-bold hover:bg-amber-100 transition-colors cursor-pointer"
                            >
                              {_t('امتحان مكانش فيه', 'No Exam', 'Keine Prüfung')}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="space-y-2.5">
                        {activeLessonStudents.map(st => {
                          const stAtt = studentAttendance[st.id] || 'present';
                          const stHw = studentHomeworkDone[st.id];
                          const stDict = studentDictationGrade[st.id];
                          const stHwGrade = studentHomeworkGrade[st.id];
                          const stExam = studentExamGrade[st.id];

                          // Resolve the student's homework status from their last completed session
                          const lastSessionHwStatus = (() => {
                            const studentLessons = lessons.filter(l => 
                              l.status === 'completed' && l.report && 
                              (l.groupId === st.groupId || l.studentId === st.id || (typeof st.name === 'string' && l.studentName?.trim().toLowerCase() === st.name.trim().toLowerCase()))
                            );
                            const completedLessons = [...studentLessons].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
                            const lastLessonWithReport = completedLessons.find(l => l.id !== selectedLesson.id && l.report);
                            return lastLessonWithReport?.report?.studentHomeworkDone?.[st.id];
                          })();

                          return (
                            <div 
                              key={st.id} 
                              className={`p-2.5 rounded-xl border transition-all ${
                                stAtt === 'absent' 
                                  ? 'bg-red-50/10 border-red-200/50 dark:border-red-950/30' 
                                  : 'bg-surface border-surface-border hover:shadow-2xs'
                              }`}
                            >
                              {/* Student Header */}
                              <div className="flex items-center justify-between pb-2 border-b border-surface-border/60">
                                <div className="flex flex-col gap-0.5">
                                  <span className="font-extrabold text-xs text-text-main flex items-center gap-1.5">
                                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                                    <span>{st.name}</span>
                                  </span>
                                  {lastSessionHwStatus && (
                                    <span className="text-[9.5px] text-text-muted mt-0.5 bg-slate-50 dark:bg-slate-800/50 px-1.5 py-0.5 rounded border border-slate-100 dark:border-slate-800/30 inline-block font-extrabold">
                                      {_t(
                                        `🎒 واجب سابق: ${lastSessionHwStatus === 'yes' ? 'تم الحل 👍' : lastSessionHwStatus === 'no' ? 'لم يتم 👎' : 'لا يوجد'}`,
                                        `🎒 Prev HW: ${lastSessionHwStatus === 'yes' ? 'Done 👍' : lastSessionHwStatus === 'no' ? 'Not Done 👎' : 'None'}`,
                                        `🎒 Letzte HA: ${lastSessionHwStatus === 'yes' ? 'Erledigt 👍' : lastSessionHwStatus === 'no' ? 'Nicht erledigt 👎' : 'Keine'}`
                                      )}
                                    </span>
                                  )}
                                </div>
                                
                                {/* Attendance toggle */}
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setStudentAttendance(prev => ({ ...prev, [st.id]: 'present' }));
                                      if (activeLessonStudents.length === 1) {
                                        setAttendance('present');
                                      }
                                    }}
                                    className={`px-2.5 py-0.5 rounded-md text-[10px] font-black cursor-pointer transition-all ${
                                      stAtt === 'present'
                                        ? 'bg-primary text-white border border-primary shadow-2xs'
                                        : 'bg-surface-hover text-text-muted border border-surface-border'
                                    }`}
                                  >
                                    {t('auto_present_10')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setStudentAttendance(prev => ({ ...prev, [st.id]: 'absent' }));
                                      setStudentHomeworkDone(prev => { const n = { ...prev }; delete n[st.id]; return n; });
                                      setStudentDictationGrade(prev => { const n = { ...prev }; delete n[st.id]; return n; });
                                      setStudentExamGrade(prev => { const n = { ...prev }; delete n[st.id]; return n; });
                                      if (activeLessonStudents.length === 1) {
                                        setAttendance('absent');
                                      }
                                    }}
                                    className={`px-2.5 py-0.5 rounded-md text-[10px] font-black cursor-pointer transition-all ${
                                      stAtt === 'absent'
                                        ? 'bg-red-600 text-white border border-red-700 shadow-2xs'
                                        : 'bg-surface-hover text-text-muted border border-surface-border'
                                    }`}
                                  >
                                    {t('auto_absent_11')}
                                  </button>
                                </div>
                              </div>

                              {stAtt !== 'absent' ? (
                                <div className="mt-2 space-y-2.5 animate-fade-in">
                                  {/* Homework completed toggle */}
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="text-[10.5px] font-black text-text-main block">{t('auto_previous_homework_performance')}</span>
                                      {(lessonPreviousHomework || detectedPreviousHomework) && (
                                        <span className="text-[9.5px] font-bold text-primary truncate max-w-[190px]" title={lessonPreviousHomework || detectedPreviousHomework}>
                                          📋 كان: {lessonPreviousHomework || detectedPreviousHomework}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex gap-1.5">
                                      <button
                                        key={`hw-yes-${st.id}`}
                                        type="button"
                                        onClick={() => {
                                          if (stHw === 'yes') {
                                            // Un-setting "done" also clears the homework grade.
                                            setStudentHomeworkGrade(prev => {
                                              const next = { ...prev };
                                              delete next[st.id];
                                              return next;
                                            });
                                          }
                                          setStudentHomeworkDone(prev => {
                                            const next = { ...prev };
                                            if (next[st.id] === 'yes') {
                                              delete next[st.id];
                                            } else {
                                              next[st.id] = 'yes';
                                            }
                                            return next;
                                          });
                                        }}
                                        className={`flex-1 py-1 rounded-md text-[10px] font-black cursor-pointer transition-all border ${
                                          stHw === 'yes'
                                            ? 'bg-primary-soft text-primary border-primary-border shadow-2xs font-extrabold'
                                            : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200 dark:hover:bg-slate-700'
                                        }`}
                                      >
                                        {_t('اتحل 👍', 'Completed 👍', 'Erledigt 👍')}
                                      </button>
                                      <button
                                        key={`hw-no-${st.id}`}
                                        type="button"
                                        onClick={() => {
                                          // Not done → no homework grade.
                                          setStudentHomeworkGrade(prev => {
                                            const next = { ...prev };
                                            delete next[st.id];
                                            return next;
                                          });
                                          setStudentHomeworkDone(prev => {
                                            const next = { ...prev };
                                            if (next[st.id] === 'no') {
                                              delete next[st.id];
                                            } else {
                                              next[st.id] = 'no';
                                            }
                                            return next;
                                          });
                                        }}
                                        className={`flex-1 py-1 rounded-md text-[10px] font-black cursor-pointer transition-all border ${
                                          stHw === 'no'
                                            ? 'bg-red-50 text-red-600 border-red-100 shadow-2xs dark:bg-red-950/20 dark:border-red-900/50 font-extrabold'
                                            : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200 dark:hover:bg-slate-700'
                                        }`}
                                      >
                                        {_t('متحلش 👎', 'Not Completed 👎', 'Nicht erledigt 👎')}
                                      </button>
                                      <button
                                        key={`hw-none-${st.id}`}
                                        type="button"
                                        onClick={() => {
                                          // No homework → no homework grade.
                                          setStudentHomeworkGrade(prev => {
                                            const next = { ...prev };
                                            delete next[st.id];
                                            return next;
                                          });
                                          setStudentHomeworkDone(prev => {
                                            const next = { ...prev };
                                            if (next[st.id] === 'none') {
                                              delete next[st.id];
                                            } else {
                                              next[st.id] = 'none';
                                            }
                                            return next;
                                          });
                                        }}
                                        className={`flex-1 py-1 rounded-md text-[10px] font-black cursor-pointer transition-all border ${
                                          stHw === 'none'
                                            ? 'bg-amber-500 text-white border-amber-500 shadow-2xs font-extrabold'
                                            : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200 dark:hover:bg-slate-700'
                                        }`}
                                      >
                                        {_t('لا يوجد', 'None', 'Keine')}
                                      </button>
                                    </div>
                                  </div>

                                  {/* Homework grade (out of 10) — only when the previous homework was done */}
                                  {stHw === 'yes' && (
                                    <div className="space-y-1">
                                      <span className="text-[10.5px] font-black text-text-main block">{_t('تقييم الواجب (من 10)', 'Homework grade (out of 10)', 'Hausaufgabennote (von 10)')}</span>
                                      <div className="flex flex-wrap items-center gap-1">
                                        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(score => (
                                          <button
                                            key={`hwg-${st.id}-${score}`}
                                            type="button"
                                            onClick={() => {
                                              setStudentHomeworkGrade(prev => {
                                                const next = { ...prev };
                                                if (next[st.id] === score) {
                                                  delete next[st.id];
                                                } else {
                                                  next[st.id] = score;
                                                }
                                                return next;
                                              });
                                            }}
                                            className={`w-7 h-7 sm:w-6 sm:h-6 rounded-lg sm:rounded-md text-xs sm:text-[10px] font-black flex items-center justify-center border transition-all cursor-pointer ${
                                              stHwGrade === score
                                                ? 'bg-primary text-white border-primary shadow-2xs scale-105'
                                                : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200'
                                            }`}
                                          >
                                            {score}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {/* Dictation Score (مكانش فيه + 0 to 10 pills) */}
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[10.5px] font-black text-text-main block">{t('auto_dictation_grade_out_of_10')}</span>
                                      {stDict === -1 && (
                                        <span className="text-[9.5px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded">
                                          {_t('مكانش فيه إملاء', 'No Dictation', 'Kein Diktat')}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1">
                                      <button
                                        key={`dict-${st.id}-none`}
                                        type="button"
                                        onClick={() => {
                                          setStudentDictationGrade(prev => {
                                            const next = { ...prev };
                                            if (next[st.id] === -1) {
                                              delete next[st.id];
                                            } else {
                                              next[st.id] = -1;
                                            }
                                            return next;
                                          });
                                        }}
                                        className={`px-2 h-7 sm:h-6 rounded-lg sm:rounded-md text-[10.5px] sm:text-[9.5px] font-black flex items-center justify-center border transition-all cursor-pointer ${
                                          stDict === -1
                                            ? 'bg-amber-600 text-white border-amber-600 shadow-2xs scale-105'
                                            : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200 dark:hover:bg-slate-700'
                                        }`}
                                        title={_t('لم يُعقد إملاء في هذه الحصة (انقر للإلغاء)', 'No dictation held in this lesson (Click to deselect)', 'Kein Diktat')}
                                      >
                                        {_t('مكانش فيه', 'None', 'Keins')}
                                      </button>
                                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(score => (
                                        <button
                                          key={`dict-${st.id}-${score}`}
                                          type="button"
                                          onClick={() => {
                                            setStudentDictationGrade(prev => {
                                              const next = { ...prev };
                                              if (next[st.id] === score) {
                                                delete next[st.id];
                                              } else {
                                                next[st.id] = score;
                                              }
                                              return next;
                                            });
                                          }}
                                          className={`w-7 h-7 sm:w-6 sm:h-6 rounded-lg sm:rounded-md text-xs sm:text-[10px] font-black flex items-center justify-center border transition-all cursor-pointer ${
                                            stDict === score
                                              ? 'bg-primary text-white border-primary shadow-2xs scale-105'
                                              : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200'
                                          }`}
                                        >
                                          {score}
                                        </button>
                                      ))}
                                    </div>
                                  </div>

                                  {/* Exam Score (مكانش فيه + 0 to 10 pills) */}
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[10.5px] font-black text-text-main block">{t('auto_exam_quiz_grade_out_of_10')}</span>
                                      {stExam === -1 && (
                                        <span className="text-[9.5px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded">
                                          {_t('مكانش فيه امتحان', 'No Exam', 'Keine Prüfung')}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1">
                                      <button
                                        key={`exam-${st.id}-none`}
                                        type="button"
                                        onClick={() => {
                                          setStudentExamGrade(prev => {
                                            const next = { ...prev };
                                            if (next[st.id] === -1) {
                                              delete next[st.id];
                                            } else {
                                              next[st.id] = -1;
                                            }
                                            return next;
                                          });
                                        }}
                                        className={`px-2 h-7 sm:h-6 rounded-lg sm:rounded-md text-[10.5px] sm:text-[9.5px] font-black flex items-center justify-center border transition-all cursor-pointer ${
                                          stExam === -1
                                            ? 'bg-amber-600 text-white border-amber-600 shadow-2xs scale-105'
                                            : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200 dark:hover:bg-slate-700'
                                        }`}
                                        title={_t('لم يُعقد امتحان أو كويز في هذه الحصة (انقر للإلغاء)', 'No exam held in this lesson (Click to deselect)', 'Keine Prüfung')}
                                      >
                                        {_t('مكانش فيه', 'None', 'Keins')}
                                      </button>
                                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(score => (
                                        <button
                                          key={`exam-${st.id}-${score}`}
                                          type="button"
                                          onClick={() => {
                                            setStudentExamGrade(prev => {
                                              const next = { ...prev };
                                              if (next[st.id] === score) {
                                                delete next[st.id];
                                              } else {
                                                next[st.id] = score;
                                              }
                                              return next;
                                            });
                                          }}
                                          className={`w-7 h-7 sm:w-6 sm:h-6 rounded-lg sm:rounded-md text-xs sm:text-[10px] font-black flex items-center justify-center border transition-all cursor-pointer ${
                                            stExam === score
                                              ? 'bg-primary text-white border-primary shadow-2xs scale-105'
                                              : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200'
                                          }`}
                                        >
                                          {score}
                                        </button>
                                      ))}
                                    </div>
                                  </div>

                                  {/* Student-Specific Notes */}
                                  <div className="space-y-1">
                                    <span className="text-[10.5px] font-black text-text-main block">{t('auto_parent_student_notes_option')}</span>
                                    <input
                                      type="text"
                                      value={studentNotes[st.id] || ''}
                                      onChange={(e) => {
                                        setStudentNotes(prev => ({ ...prev, [st.id]: e.target.value }));
                                      }}
                                      className="w-full px-2.5 py-1.5 bg-surface-hover hover:bg-slate-50 focus:bg-white border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-text-muted/50"
                                      placeholder={t('auto_e_g_excellent_listening_skill')}
                                    />
                                  </div>
                                  <StudentSessionPerformanceSelector 
                                    performance={studentPerformance[st.id]}
                                    onChange={(perf) => setStudentPerformance(prev => ({ ...prev, [st.id]: perf }))}
                                    language='ar'
                                    student={st}
                                  />
                                </div>
                              ) : (
                                <div className="mt-2 py-1.5 px-2 bg-red-50/50 dark:bg-red-950/20 border border-red-100 dark:border-red-900/40 rounded-lg text-center animate-fade-in">
                                  <span className="text-[10px] font-black text-red-600 dark:text-red-400">
                                    {t('auto_absent_exempt_from_grades')}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* PAYMENT COLLECTION & FINANCE RECORDING CARD */}
                    {shouldShowPaymentCollection && (
                    <div className="p-3 bg-surface-hover/80 dark:bg-slate-800/60 border border-surface-border rounded-xl space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                            <Wallet className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-xs font-black text-text-main">
                              {activeLessonStudents.length > 1
                                ? _t('سداد رسوم طلاب المجموعة', 'Group Students Payment', 'Gruppenzahlungsstatus')
                                : _t('حالة السداد والرسوم المالية', 'Payment & Finance Status', 'Zahlungsstatus & Honorar')}
                            </h4>
                            <span className="text-[10.5px] text-text-muted font-bold">
                              {activeLessonStudents.length > 1
                                ? _t(
                                    `مسدد: ${activeLessonStudents.filter(s => studentPayments[s.id]?.status === 'paid').length} من ${activeLessonStudents.length} طلاب`,
                                    `Paid: ${activeLessonStudents.filter(s => studentPayments[s.id]?.status === 'paid').length}/${activeLessonStudents.length} students`,
                                    `Bezahlt: ${activeLessonStudents.filter(s => studentPayments[s.id]?.status === 'paid').length}/${activeLessonStudents.length}`
                                  )
                                : `${_t('المبلغ المقدر:', 'Calculated Fee:', 'Berechneter Betrag:')} ${paymentAmountInput} ${profile.currency || 'EGP'}`}
                            </span>
                          </div>
                        </div>

                        {activeLessonStudents.length > 1 ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleTogglePaymentPaid(true)}
                              className="px-2 py-1 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 hover:bg-emerald-100 transition-colors cursor-pointer"
                            >
                              {_t('الكل دفع ✓', 'All Paid', 'Alle bezahlt')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTogglePaymentPaid(false)}
                              className="px-2 py-1 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50 hover:bg-amber-100 transition-colors cursor-pointer"
                            >
                              {_t('الكل معلق ⏳', 'All Pending', 'Alle offen')}
                            </button>
                          </div>
                        ) : (
                          <span className={`text-[10.5px] font-black px-2 py-0.5 rounded-full ${
                            isLessonPaid 
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30' 
                              : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                          }`}>
                            {isLessonPaid ? _t('تم الدفع في المالية ✓', 'Paid ✓', 'Bezahlt ✓') : _t('معلق (لم يسدد) ⏳', 'Pending ⏳', 'Ausstehend ⏳')}
                          </span>
                        )}
                      </div>

                      {/* If Multi-student Group Lesson: Show Per-Student Payment Controls */}
                      {activeLessonStudents.length > 1 ? (
                        <div className="space-y-1.5 pt-1">
                          {activeLessonStudents.map(st => {
                            const stFee = getCollectionFeeForStudent(st);
                            const isPaid = studentPayments[st.id]?.status === 'paid';
                            return (
                              <div
                                key={st.id}
                                className="flex items-center justify-between gap-2 p-2 bg-surface rounded-lg border border-surface-border"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs font-black text-text-main truncate">
                                      {st.name}
                                    </span>
                                    <span className={`text-[9.5px] font-bold px-1.5 py-0.2 rounded ${
                                      isPaid 
                                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' 
                                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                    }`}>
                                      {isPaid ? _t('مسدد ✓', 'Paid', 'Bezahlt') : _t('معلق ⏳', 'Pending', 'Offen')}
                                    </span>
                                  </div>
                                  <span className="text-[10px] text-text-muted font-bold font-mono">
                                    {stFee} {profile.currency || 'EGP'}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleTogglePaymentPaid(true, st.id)}
                                    className={`px-2 py-1 rounded-md text-[10.5px] font-black transition-all cursor-pointer flex items-center gap-1 ${
                                      isPaid
                                        ? 'bg-emerald-600 text-white shadow-2xs'
                                        : 'bg-surface-hover text-text-muted hover:text-text-main border border-surface-border'
                                    }`}
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>{_t('دفع ✓', 'Paid', 'Bezahlt')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleTogglePaymentPaid(false, st.id)}
                                    className={`px-2 py-1 rounded-md text-[10.5px] font-black transition-all cursor-pointer flex items-center gap-1 ${
                                      !isPaid
                                        ? 'bg-amber-600 text-white shadow-2xs'
                                        : 'bg-surface-hover text-text-muted hover:text-text-main border border-surface-border'
                                    }`}
                                  >
                                    <Clock className="w-3 h-3" />
                                    <span>{_t('معلق ⏳', 'Pending', 'Offen')}</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        /* Single Student Lesson Controls */
                        <div className="grid grid-cols-2 gap-1.5 p-1 bg-surface rounded-lg border border-surface-border">
                          <button
                            type="button"
                            onClick={() => handleTogglePaymentPaid(true)}
                            className={`py-2 px-2 rounded-md text-xs font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                              isLessonPaid
                                ? 'bg-emerald-600 text-white shadow-2xs scale-[1.02]'
                                : 'text-text-muted hover:bg-surface-hover hover:text-text-main'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{_t('تم دفع الحصة (تسجيل بالمالية)', 'Mark as Paid (Finance)', 'Als bezahlt markieren')}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleTogglePaymentPaid(false)}
                            className={`py-2 px-2 rounded-md text-xs font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                              !isLessonPaid
                                ? 'bg-amber-600 text-white shadow-2xs scale-[1.02]'
                                : 'text-text-muted hover:bg-surface-hover hover:text-text-main'
                            }`}
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>{_t('لم تسدد بعد (معلقة)', 'Pending (Not Paid)', 'Noch ausstehend')}</span>
                          </button>
                        </div>
                      )}

                      {/* Feedback Toast Notice */}
                      {paymentToastMessage && (
                        <div className="py-1 px-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-lg text-[11px] font-black text-center animate-in fade-in">
                          {paymentToastMessage}
                        </div>
                      )}

                      {/* When Paid: Options for Receiving Account & Amount */}
                      {isLessonPaid && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1.5 border-t border-surface-border/60 animate-in fade-in duration-200">
                          <div className="space-y-1">
                            <label className="text-[10.5px] font-bold text-text-muted flex items-center gap-1">
                              <Landmark className="w-3 h-3 text-primary" />
                              <span>{_t('حساب الإيداع في المالية:', 'Receiving Account:', 'Konto für Einzahlung:')}</span>
                            </label>
                            <select
                              value={selectedReceivingAccountId}
                              onChange={(e) => {
                                setSelectedReceivingAccountId(e.target.value);
                                if (isLessonPaid) {
                                  // Re-sync with new account without creating a duplicate payment or income transaction
                                  const studentId = targetStudent?.id || selectedLesson.studentId || selectedLesson.id || 'quick_student';
                                  const studentName = targetStudent?.name || selectedLesson.studentName || selectedLesson.title;
                                  const groupId = targetGroup?.id || selectedLesson.groupId || '';
                                  const groupName = targetGroup?.name || selectedLesson.groupName || 'Gruppe';
                                  const existingPaymentRecord = payments.find(p =>
                                    !p.deleted &&
                                    (p.studentId === studentId || !p.studentId) &&
                                    (p.lessonId === selectedLesson.id || (Array.isArray(p.lessonIds) && p.lessonIds.includes(selectedLesson.id)))
                                  );
                                  markCyclePaymentPaid({
                                    studentId,
                                    studentName,
                                    groupId,
                                    groupName,
                                    amountDue: paymentAmountInput,
                                    amountPaid: paymentAmountInput,
                                    lessonDates: [selectedLesson.date],
                                    lessonIds: [selectedLesson.id],
                                    existingPaymentRecordId: existingPaymentRecord?.id,
                                    accountId: e.target.value,
                                    notes: `سداد حصة: ${studentName} (${selectedLesson.date})`
                                  });
                                }
                              }}
                              className="w-full px-2.5 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-bold text-text-main focus:ring-1 focus:ring-primary focus:outline-none"
                            >
                              {financeAccounts.filter(a => !a.deleted).map(acc => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.name} ({acc.currentBalance.toLocaleString()} {acc.currency || 'EGP'})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10.5px] font-bold text-text-muted flex items-center gap-1">
                              <DollarSign className="w-3 h-3 text-emerald-600" />
                              <span>{_t('المبلغ المحصل:', 'Amount Collected:', 'Eingenommener Betrag:')}</span>
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                value={paymentAmountInput}
                                onChange={(e) => {
                                  const val = Math.max(0, Number(e.target.value) || 0);
                                  setPaymentAmountInput(val);
                                }}
                                className="flex-1 px-2.5 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-mono font-black text-text-main focus:ring-1 focus:ring-primary focus:outline-none"
                                placeholder="0"
                              />
                              <span className="text-xs font-bold text-text-muted">{profile.currency || 'EGP'}</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                    )}

                    {/* Validation Alerts */}
                    {!isReportFormValid && (
                      <div className="p-2.5 bg-amber-50 dark:bg-amber-950/20 border border-dashed border-amber-300 dark:border-amber-900/50 rounded-xl space-y-2 text-xs text-amber-800 dark:text-amber-300">
                        <div className="flex items-center gap-1 font-extrabold text-amber-950 dark:text-amber-200">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>{t('auto_please_complete_the_following')}</span>
                        </div>
                        <ul className="list-disc list-inside space-y-0.5 text-[10px] font-black pr-1">
                          {!lessonWhatWasTaught.trim() && <li>{t('auto_subject_taught_field')}</li>}
                          {!lessonNextHomework.trim() && !onlineHomeworkAssignmentId.trim() && <li>{t('auto_next_homework_field')}</li>}
                        </ul>
                      </div>
                    )}

                    {/* Action Buttons: Save Edits / End Session */}
                    <div className="flex items-center gap-2">
                      {isEditingReport && (
                        <button
                          type="button"
                          onClick={() => setIsEditingReport(false)}
                          className="px-3 py-2.5 bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-800 text-text-muted font-bold text-xs rounded-xl border border-surface-border transition-all cursor-pointer"
                        >
                          {_t('إلغاء التعديل', 'Cancel', 'Abbrechen')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSaveReport()}
                        className="flex-1 font-black text-xs py-2.5 rounded-xl shadow-2xs transition-all flex items-center justify-center gap-1.5 cursor-pointer bg-primary hover:bg-primary-hover active:scale-95 text-white"
                      >
                        <Check className="w-4 h-4 stroke-[3]" />
                        <span>
                          {isEditingReport
                            ? _t('حفظ التعديلات في التقرير (زر الصح)', 'Save Edits (Checkmark)', 'Änderungen speichern')
                            : (isReportFormValid
                              ? t('auto_end_session_save_report')
                              : _t('حفظ البيانات الحالية وإنهاء (زر الصح)', 'Save Current Data & Finish (Checkmark)', 'Daten speichern'))
                          }
                        </span>
                      </button>
                    </div>
                  </form>
                );
              })()}
            </>
          )}


        </div>
      </div>

      {/* Unified Parent Report Modal overlay */}
      {showArabicParentReportModal && (
        <ArabicParentReportModal
          lesson={{
            ...selectedLesson,
            recordingLink: lessonRecordingLink.trim() || selectedLesson.recordingLink,
            recordingLink2: lessonRecordingLink2.trim() || selectedLesson.recordingLink2,
            sessionNumber: currentSessionNumber || selectedLesson.sessionNumber || 1,
            totalSessionsInPackage: cycleTotalSessions || selectedLesson.totalSessionsInPackage || 4,
            report: {
              ...(selectedLesson.report || {}),
              attendanceStatus: (activeLessonStudents.length === 1 && (studentAttendance[activeLessonStudents[0].id] === 'absent' || (isQuick && studentAttendance[targetStudent?.id || selectedLesson.studentId || selectedLesson.id || 'quick_student'] === 'absent'))) 
                ? 'absent' 
                : (selectedLesson.report?.attendanceStatus || attendance || 'present'),
              studentAttendance: Object.keys(studentAttendance).length > 0 ? studentAttendance : (selectedLesson.report?.studentAttendance || {}),
              studentHomeworkDone: (showReportForm || isEditingReport) ? studentHomeworkDone : (selectedLesson.report?.studentHomeworkDone || studentHomeworkDone),
              studentDictationGrade: (showReportForm || isEditingReport) ? studentDictationGrade : (selectedLesson.report?.studentDictationGrade || studentDictationGrade),
              studentExamGrade: (showReportForm || isEditingReport) ? studentExamGrade : (selectedLesson.report?.studentExamGrade || studentExamGrade),
              studentNotes: (showReportForm || isEditingReport) ? studentNotes : (selectedLesson.report?.studentNotes || studentNotes),
              homeworkStatus,
              homeworkTitle: lessonNextHomework || homeworkTitle,
              homeworkDescription: lessonNextHomework || homeworkDescription,
              onlineHomeworkAssignmentId: (showReportForm || isEditingReport) ? (onlineHomeworkAssignmentId.trim() || undefined) : selectedLesson.report?.onlineHomeworkAssignmentId,
              onlineHomeworkShortId: (showReportForm || isEditingReport) ? (onlineHomeworkShortId.trim() || undefined) : selectedLesson.report?.onlineHomeworkShortId,
              onlineHomeworkTitle: (showReportForm || isEditingReport) ? (onlineHomeworkTitle.trim() || undefined) : selectedLesson.report?.onlineHomeworkTitle,
              teacherNotes: lessonWhatWasTaught || teacherNotes,
              arabicTopicsExplained: lessonWhatWasTaught || teacherNotes,
              arabicHomeworkRequired: lessonNextHomework || homeworkDescription,
              arabicPreviousHomework: (lessonPreviousHomework || detectedPreviousHomework || '').trim() || undefined,
              previousHomeworkDescription: (lessonPreviousHomework || detectedPreviousHomework || '').trim() || undefined,
              recordingLink: lessonRecordingLink.trim() || selectedLesson.report?.recordingLink,
              recordingLink2: lessonRecordingLink2.trim() || selectedLesson.report?.recordingLink2,
              paymentStatus,
              amountPaid: Number(amountPaid),
            }
          }}
          student={targetStudent || (isQuick ? quickStudentSynthetic : undefined)}
          profile={profile}
          onClose={() => setShowArabicParentReportModal(false)}
          onSaveReport={(arabicReportText, extraFields) => {
            if (extraFields?.recordingLink !== undefined) {
              setLessonRecordingLink(extraFields.recordingLink);
            }
            if (extraFields?.recordingLink2 !== undefined) {
              setLessonRecordingLink2(extraFields.recordingLink2);
            }
            if (extraFields?.arabicPreviousHomework !== undefined) {
              setLessonPreviousHomework(extraFields.arabicPreviousHomework);
            }
            saveLessonReport(selectedLesson.id, {
              ...(selectedLesson.report || {}),
              onlineHomeworkAssignmentId: (showReportForm || isEditingReport) ? (onlineHomeworkAssignmentId.trim() || undefined) : selectedLesson.report?.onlineHomeworkAssignmentId,
              onlineHomeworkShortId: (showReportForm || isEditingReport) ? (onlineHomeworkShortId.trim() || undefined) : selectedLesson.report?.onlineHomeworkShortId,
              onlineHomeworkTitle: (showReportForm || isEditingReport) ? (onlineHomeworkTitle.trim() || undefined) : selectedLesson.report?.onlineHomeworkTitle,
              recordingLink: extraFields?.recordingLink !== undefined ? extraFields.recordingLink : (lessonRecordingLink.trim() || undefined),
              recordingLink2: extraFields?.recordingLink2 !== undefined ? extraFields.recordingLink2 : (lessonRecordingLink2.trim() || undefined),
              arabicFullGeneratedReport: arabicReportText,
              arabicPreviousHomework: extraFields?.arabicPreviousHomework !== undefined ? extraFields.arabicPreviousHomework : ((lessonPreviousHomework || detectedPreviousHomework || '').trim() || undefined),
              previousHomeworkDescription: extraFields?.previousHomeworkDescription !== undefined ? extraFields.previousHomeworkDescription : ((lessonPreviousHomework || detectedPreviousHomework || '').trim() || undefined),
              ...(extraFields || {})
            });
            updateLesson(selectedLesson.id, {
              recordingLink: extraFields?.recordingLink !== undefined ? extraFields.recordingLink : (lessonRecordingLink.trim() || undefined),
              recordingLink2: extraFields?.recordingLink2 !== undefined ? extraFields.recordingLink2 : (lessonRecordingLink2.trim() || undefined)
            });
          }}
        />
      )}

      {/* Full Online Homework Creation Overlay (returns directly to this open report with all inputs preserved) */}
      {showOnlineHomeworkModal && (
        <LernstudioHomeworkModal
          isOpen={showOnlineHomeworkModal}
          onClose={() => setShowOnlineHomeworkModal(false)}
          sets={lernstudioSets}
          initialTab="create"
          initialAudienceMode={targetGroup ? 'group' : 'open'}
          initialGroupId={targetGroup?.id}
          initialTitle={
            lessonWhatWasTaught.trim()
              ? `${targetGroup?.name || selectedLesson.studentName || selectedLesson.title} — ${lessonWhatWasTaught.trim().slice(0, 40)}`
              : `${targetGroup?.name || selectedLesson.studentName || selectedLesson.title}`
          }
          autoCloseOnCreate={true}
          onAssignmentConfirmed={(assignment) => {
            setOnlineHomeworkAssignmentId(assignment.id);
            setOnlineHomeworkShortId(assignment.shortId || '');
            setOnlineHomeworkTitle(assignment.title || '');
            setShowReportForm(true);
            setShowOnlineHomeworkModal(false);
          }}
        />
      )}

      {/* Lesson Reminder Modal overlay */}
      {showLessonReminderModal && (
        <LessonReminderModal
          lesson={selectedLesson}
          group={targetGroup}
          recipientPhone={recipientPhone}
          onClose={() => setShowLessonReminderModal(false)}
        />
      )}

      {/* Homework Follow-Up Modal */}
      {showFollowUpModal && pendingFollowUps.length > 0 && (
        <HomeworkFollowUpModal
          pendingFollowUps={pendingFollowUps}
          initialGroupId={selectedLesson?.groupId}
          onClose={() => setShowFollowUpModal(false)}
        />
      )}

      {/* Group Profile Modal overlay */}
      {showGroupProfile && targetGroup && (
        <GroupProfileModal
          group={targetGroup}
          onClose={() => setShowGroupProfile(false)}
        />
      )}

      {/* Group WhatsApp & Parents Contacts Modal */}
      {showGroupWhatsAppModal && targetGroup && (
        <div 
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs animate-in fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGroupWhatsAppModal(false);
          }}
        >
          <div className="bg-surface border border-surface-border rounded-2xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            {/* Header */}
            <div className="p-3.5 border-b border-surface-border flex items-center justify-between bg-surface-hover/50">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-primary-soft text-primary">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-text-main flex items-center gap-1.5">
                    <span>{_t('تواصل واتساب المجموعة', 'Group WhatsApp Communication', 'WhatsApp-Gruppenkommunikation')}</span>
                  </h3>
                  <p className="text-[11px] text-text-muted font-bold truncate max-w-[220px]">
                    {targetGroup.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGroupWhatsAppModal(false)}
                className="p-1.5 text-text-muted hover:text-text-main rounded-lg hover:bg-surface-hover cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 space-y-4 overflow-y-auto">
              {/* Section 1: WhatsApp Group Link */}
              <div className="p-3 rounded-xl bg-primary-soft/40 border border-primary-border/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-text-main flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-primary" />
                    {_t('رابط جروب الواتساب الرسمي', 'Official WhatsApp Group Link', 'Offizieller WhatsApp-Gruppenlink')}
                  </span>
                  {targetGroup.whatsAppGroupLink && (
                    <span className="text-[10px] font-bold text-text-muted">
                      • {_t('مسجل', 'Registered', 'Hinterlegt')}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={groupWhatsAppLinkInput}
                    onChange={(e) => setGroupWhatsAppLinkInput(e.target.value)}
                    placeholder="https://chat.whatsapp.com/..."
                    className="flex-1 bg-surface border border-surface-border rounded-lg px-2.5 py-1.5 text-xs text-text-main focus:outline-none focus:ring-1 focus:ring-primary font-sans"
                    dir="ltr"
                  />
                  <button
                    type="button"
                    onClick={handleSaveAndOpenGroupWhatsApp}
                    className="px-3 py-1.5 bg-primary hover:bg-primary-hover active:scale-95 text-white font-bold text-xs rounded-lg transition-all flex items-center gap-1 shrink-0 cursor-pointer shadow-2xs"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{_t('حفظ وفتح', 'Save & Open', 'Speichern & Öffnen')}</span>
                  </button>
                </div>
                <p className="text-[10px] text-text-muted">
                  {_t('يتم حفظ الرابط تلقائياً لفتحه بنقرة واحدة لاحقاً', 'Link is saved in group settings to open in 1-click', 'Wird für 1-Klick-Zugriff gespeichert')}
                </p>
              </div>

              {/* Section 2: Individual Parent WhatsApp & Phone Contacts */}
              <div className="space-y-2">
                <h4 className="text-xs font-black text-text-main flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-primary" />
                  {_t('أولياء أمور طلاب المجموعة', 'Group Students Parents', 'Eltern der Gruppenmitglieder')}
                  <span className="text-[10px] text-text-muted font-normal">({activeLessonStudents.length})</span>
                </h4>

                {activeLessonStudents.length === 0 ? (
                  <p className="text-xs text-text-muted text-center py-4">
                    {_t('لا يوجد طلاب مسجلين في هذه المجموعة حالياً', 'No students registered in this group yet', 'Keine Schüler in dieser Gruppe')}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {activeLessonStudents.map(st => {
                      const resolved = resolveStudentWhatsAppContact(st);
                      const parentPhone = st.parentPhone || '';
                      const studentPhone = st.studentPhone || st.phone || '';

                      return (
                        <div
                          key={st.id}
                          className="p-2.5 rounded-xl border border-surface-border bg-surface hover:bg-surface-hover/50 transition-colors flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-xs text-text-main truncate">
                              {st.name}
                            </div>
                            <div className="text-[10px] text-text-muted truncate">
                              {st.parentName ? `${st.parentName} • ` : ''}
                              {parentPhone || studentPhone || _t('بدون هاتف', 'No phone', 'Kein Telefon')}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {(parentPhone || resolved.hasContact) && (
                              <a
                                href={buildWhatsAppUrl(resolved.contact || parentPhone)}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1.5 rounded-lg bg-primary-soft text-primary hover:bg-primary/20 transition-colors cursor-pointer"
                                title={_t('إرسال واتساب لولي الأمر', 'WhatsApp Parent', 'WhatsApp Eltern')}
                              >
                                <MessageCircle className="w-4 h-4" />
                              </a>
                            )}

                            {parentPhone && (
                              <a
                                href={`tel:${parentPhone.replace(/[^0-9+]/g, '')}`}
                                className="p-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-colors cursor-pointer"
                                title={_t('اتصال بولي الأمر', 'Call Parent', 'Anruf Eltern')}
                              >
                                <Phone className="w-4 h-4" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
