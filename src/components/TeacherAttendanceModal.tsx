import React, { useState, useEffect, useMemo, useRef } from 'react';
import { DrillInPageShell } from '../shared/components/DrillInPageShell';
import { 
  X, Calendar, Clock, AlertTriangle, UserCheck, CheckCircle2, 
  ArrowRight, ArrowLeft, Shield, Bell, FileText, UserMinus, LogOut,
  Copy, Check, MessageCircle, RefreshCw, Plus, Trash2, Sparkles, ExternalLink, Send
} from 'lucide-react';
import { 
  Teacher, 
  SchoolSettings, 
  StaffAttendanceRecord, 
  StaffAttendanceType, 
  AbsenceScope, 
  AbsenceStatus 
} from '../types';
import { 
  calculateDelayMinutes, 
  calculateLostMinutes, 
  getTeacherStageName, 
  getStageSecretary, 
  formatSecretaryNotification,
  formatAbsenceReplacementMessage,
  autoSuggestReplacements,
  absentTeachersOnDate,
  findStaffAttendanceConflict,
  isTeacherBusyInPeriod,
  ReplacementAssignment,
  SYSTEM_STAGES 
} from '../utils/staffAttendanceUtils';
import { formatLocalDate } from '../utils/timeUtils';
import { isHodRecordDeleted } from '../utils/hodRecordUtils'; // R23R35
import { buildWhatsAppUrl, openWhatsAppUrl, formatWhatsAppPhone } from '../utils/phoneUtils';
import { inAppToast } from '../shared/inAppDialog';

const WEEKDAY_NAMES_MAP: Record<string, string> = {
  '0': 'الأحد',
  '1': 'الإثنين',
  '2': 'الثلاثاء',
  '3': 'الأربعاء',
  '4': 'الخميس',
  '5': 'الجمعة',
  '6': 'السبت'
};

interface TeacherAttendanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (record: StaffAttendanceRecord, notificationMessage?: string) => void;
  teachers?: Teacher[];
  availableTeachers?: Teacher[];
  schoolSettings?: SchoolSettings;
  preselectedTeacherId?: string;
  initialTeacher?: any;
  stageManagers?: any[];
  editingRecord?: StaffAttendanceRecord | null;
  _t?: (ar: string, en: string, de?: string) => string;
  isRtl?: boolean;
}

export const TeacherAttendanceModal: React.FC<TeacherAttendanceModalProps> = ({
  isOpen,
  onClose,
  onSave,
  teachers: propTeachers,
  availableTeachers,
  schoolSettings: propSchoolSettings,
  preselectedTeacherId,
  initialTeacher,
  editingRecord,
  _t: propT,
  isRtl = true
}) => {
  const teachers = useMemo(() => {
    if (propTeachers && Array.isArray(propTeachers) && propTeachers.length > 0) {
      return propTeachers;
    }
    if (availableTeachers && Array.isArray(availableTeachers) && availableTeachers.length > 0) {
      return availableTeachers;
    }
    return [];
  }, [propTeachers, availableTeachers]);

  const schoolSettings = useMemo(() => {
    return propSchoolSettings || ({} as SchoolSettings);
  }, [propSchoolSettings]);

  const _t = useMemo(() => {
    return propT || ((ar: string, en: string, de?: string) => ar);
  }, [propT]);

  // Selected teacher
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(() => {
    return editingRecord?.teacherId || initialTeacher?.id || preselectedTeacherId || teachers?.[0]?.id || '';
  });

  const selectedTeacher = useMemo(() => {
    const found = teachers.find(t => t.id === selectedTeacherId);
    if (found) return found;
    // FIX165-D (28 P2): a requested/editing teacher missing from the
    // roster (deleted teacher's history) must NEVER silently become
    // teachers[0]. Preserve the historical identity instead.
    if (initialTeacher?.id && initialTeacher.id === selectedTeacherId) return initialTeacher;
    if (editingRecord?.teacherId && editingRecord.teacherId === selectedTeacherId) {
      return { id: editingRecord.teacherId, name: editingRecord.teacherName || editingRecord.teacherId, isActive: false } as Teacher;
    }
    const requestedId = editingRecord?.teacherId || initialTeacher?.id || preselectedTeacherId;
    if (requestedId) return null;
    return teachers?.[0] || null;
  }, [teachers, selectedTeacherId, initialTeacher, editingRecord, preselectedTeacherId]);

  // Tab: absence | late_arrival | early_leave
  const [attendanceType, setAttendanceType] = useState<StaffAttendanceType>(
    editingRecord?.type || 'absence'
  );

  // Date
  const [date, setDate] = useState<string>(
    editingRecord?.date || formatLocalDate()
  );

  // Absence state
  const [absenceScope, setAbsenceScope] = useState<AbsenceScope>(
    editingRecord?.absenceScope || 'full_day'
  );
  const [absenceStatus, setAbsenceStatus] = useState<AbsenceStatus>(
    editingRecord?.absenceStatus || 'excused'
  );
  const [periodNumber, setPeriodNumber] = useState<number>(
    editingRecord?.periodNumber || 1
  );
  const [lessonClass, setLessonClass] = useState<string>(
    editingRecord?.lessonClass || ''
  );
  const [replacementTeacherId, setReplacementTeacherId] = useState<string>(
    editingRecord?.replacementTeacherId || ''
  );

  // Default times from school presence settings. FIX165-D (28 P3):
  // the SELECTED DATE's weekday entry wins (per-day exceptions, e.g.
  // early Thursday departure), not the first active day in the map.
  const initialDayKey = (() => {
    const ds = editingRecord?.date || formatLocalDate();
    const parts = String(ds).split('-').map(Number);
    return parts.length === 3 && parts.every(n => !isNaN(n))
      ? new Date(parts[0], parts[1] - 1, parts[2]).getDay().toString()
      : new Date().getDay().toString();
  })();
  const defaultPresence = schoolSettings?.presence?.[initialDayKey]
    || (schoolSettings?.presence ? (Object.values(schoolSettings.presence) as any[]).find((p: any) => p?.active) : null);
  const defaultScheduledArrival = defaultPresence?.arrivalTime || '07:30';
  const defaultScheduledLeave = defaultPresence?.departureTime || '14:30';

  // Late arrival state
  const [scheduledArrivalTime, setScheduledArrivalTime] = useState<string>(
    editingRecord?.scheduledArrivalTime || defaultScheduledArrival
  );
  const [actualArrivalTime, setActualArrivalTime] = useState<string>(
    editingRecord?.actualArrivalTime || '07:50'
  );

  // Early leave state
  const [scheduledLeaveTime, setScheduledLeaveTime] = useState<string>(
    editingRecord?.scheduledLeaveTime || defaultScheduledLeave
  );
  const [actualLeaveTime, setActualLeaveTime] = useState<string>(
    editingRecord?.actualLeaveTime || '13:00'
  );

  // Reason & Notes
  const [reason, setReason] = useState<string>(editingRecord?.reason || '');
  const [notes, setNotes] = useState<string>(editingRecord?.notes || '');

  // Calculate live minutes
  const calculatedDelay = useMemo(() => {
    return calculateDelayMinutes(scheduledArrivalTime, actualArrivalTime);
  }, [scheduledArrivalTime, actualArrivalTime]);

  const calculatedLost = useMemo(() => {
    return calculateLostMinutes(scheduledLeaveTime, actualLeaveTime);
  }, [scheduledLeaveTime, actualLeaveTime]);

  // Target day key & day name derived from selected date
  const targetDayKey = useMemo(() => {
    if (!date) return new Date().getDay().toString();
    const parts = date.split('-').map(Number);
    if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
      const d = new Date(parts[0], parts[1] - 1, parts[2]);
      return d.getDay().toString();
    }
    return new Date().getDay().toString();
  }, [date]);

  const targetDayName = useMemo(() => {
    return WEEKDAY_NAMES_MAP[targetDayKey] || '';
  }, [targetDayKey]);

  // FIX165-D (28 P3): changing the date refreshes scheduled times from
  // that weekday's presence entry, unless the user edited them by hand.
  // Editing an existing record keeps its saved times.
  const scheduledArrivalManualRef = useRef(false);
  const scheduledLeaveManualRef = useRef(false);
  useEffect(() => {
    if (editingRecord) return;
    const presence = schoolSettings?.presence?.[targetDayKey];
    if (!presence) return;
    if (presence.arrivalTime && !scheduledArrivalManualRef.current) {
      setScheduledArrivalTime(presence.arrivalTime);
    }
    if (presence.departureTime && !scheduledLeaveManualRef.current) {
      setScheduledLeaveTime(presence.departureTime);
    }
  }, [targetDayKey, editingRecord, schoolSettings]);

  // Lessons scheduled for absent teacher on this day
  const teacherScheduledLessonsToday = useMemo(() => {
    if (!selectedTeacherId) return [];
    const schedules = selectedTeacherId === 'hod'
      ? schoolSettings?.schedule
      : schoolSettings?.teacherSchedules?.[selectedTeacherId];
    const daySchedule = schedules?.[targetDayKey] || [];
    return daySchedule
      .filter((l: any) => l && (l.className || l.subjectName))
      .sort((a: any, b: any) => Number(a.periodNumber) - Number(b.periodNumber));
  }, [selectedTeacherId, targetDayKey, schoolSettings]);

  // Replacement assignments for each class/period
  const [replacementAssignments, setReplacementAssignments] = useState<ReplacementAssignment[]>(() => {
    if (editingRecord?.replacementAssignments && editingRecord.replacementAssignments.length > 0) {
      return editingRecord.replacementAssignments;
    }
    return [];
  });

  // Review16: manual substitute choices belong to one absent-teacher+date;
  // regeneration for that same context must not wipe them.
  const manualContextRef = useRef<string>('');
  const replacementAssignmentsRef = useRef<ReplacementAssignment[]>([]);
  replacementAssignmentsRef.current = replacementAssignments;

  // Automatically suggest replacements when teacher, date, or schedule changes
  useEffect(() => {
    if (attendanceType !== 'absence') {
      return;
    }
    // Review20 fix2 (army25 #7): branch on scope FIRST. A lesson-based
    // absence used to fall into the full-day branch whenever the
    // teacher had any lessons that day, generating (and WhatsApping)
    // substitutes for every period. Editing keeps the saved
    // assignments ONLY while teacher/date/scope still match the
    // record; changing any of them regenerates (old code restored the
    // old teacher's periods — possibly naming the newly-absent
    // teacher as their own substitute).
    const editContextMatches = !!editingRecord &&
      selectedTeacherId === editingRecord.teacherId &&
      date === editingRecord.date &&
      absenceScope === (editingRecord.absenceScope || 'full_day') &&
      (absenceScope !== 'lesson_based' || periodNumber === (editingRecord.periodNumber || 1));
    if (editContextMatches && editingRecord?.replacementAssignments?.length) {
      setReplacementAssignments(editingRecord.replacementAssignments);
      return;
    }
    const periods = absenceScope === 'lesson_based'
      ? [{
          periodNumber,
          className: lessonClass ||
            teacherScheduledLessonsToday.find((l: any) => Number(l.periodNumber) === periodNumber)?.className ||
            `حصة ${periodNumber}`
        }]
      : teacherScheduledLessonsToday.map((l: any) => ({
          periodNumber: Number(l.periodNumber),
          className: l.className || l.subjectName || `حصة ${l.periodNumber}`
        }));
    if (periods.length === 0) {
      setReplacementAssignments([]);
      return;
    }
    setReplacementAssignments(autoSuggestReplacements(
      selectedTeacherId,
      targetDayKey,
      periods,
      teachers,
      schoolSettings,
      {
        date,
        excludeRecordId: editingRecord?.id,
        preserveManual: manualContextRef.current === `${selectedTeacherId}|${date}`
          ? replacementAssignmentsRef.current
          : []
      }
    ));
  }, [selectedTeacherId, targetDayKey, teacherScheduledLessonsToday, attendanceType, absenceScope, editingRecord, date, periodNumber, lessonClass, teachers, schoolSettings]);

  // Handler to re-run auto suggestion balancing
  const handleReAutoSuggest = () => {
    const periods = absenceScope === 'lesson_based'
      ? [{ periodNumber, className: lessonClass || `حصة ${periodNumber}` }]
      : replacementAssignments.length > 0
        ? replacementAssignments.map(r => ({ periodNumber: r.periodNumber, className: r.className }))
        : teacherScheduledLessonsToday.map((l: any) => ({
            periodNumber: Number(l.periodNumber),
            className: l.className || l.subjectName || `حصة ${l.periodNumber}`
          }));

    const suggested = autoSuggestReplacements(
      selectedTeacherId,
      targetDayKey,
      periods,
      teachers,
      schoolSettings,
      { date, excludeRecordId: editingRecord?.id, preserveManual: replacementAssignments }
    );
    setReplacementAssignments(suggested);
  };

  // Handler to modify a specific assignment
  const handleAssignmentChange = (index: number, field: 'periodNumber' | 'className' | 'teacherId', value: any) => {
    setReplacementAssignments(prev => {
      const updated = [...prev];
      if (field === 'teacherId') {
        // Review16: hand-picked (or hand-cleared) — regeneration keeps it.
        manualContextRef.current = `${selectedTeacherId}|${date}`;
        if (!value) {
          updated[index] = {
            ...updated[index],
            replacementTeacherId: '',
            replacementTeacherName: '',
            manual: true
          };
        } else {
          const t = teachers.find(item => item.id === value);
          updated[index] = {
            ...updated[index],
            replacementTeacherId: value,
            replacementTeacherName: t?.name || '',
            manual: true
          };
        }
      } else if (field === 'className') {
        updated[index] = { ...updated[index], className: value };
      } else if (field === 'periodNumber') {
        updated[index] = { ...updated[index], periodNumber: Number(value) };
      }
      // FIX165-D (28 P2): lesson-based absence — the row IS the period/
      // class selector. Sync the saved fields and mark the row manual
      // so regeneration keeps the hand-picked substitute (or blank).
      if (absenceScope === 'lesson_based' && (field === 'periodNumber' || field === 'className')) {
        manualContextRef.current = `${selectedTeacherId}|${date}`;
        updated[index] = { ...updated[index], manual: true };
        if (field === 'periodNumber') setPeriodNumber(Number(value));
        else setLessonClass(value);
      }
      return updated;
    });
  };

  // Review21: periods were hardcoded 1-8 while school settings allow
  // up to 16 — a period-9+ lesson rendered with no matching option.
  // CrossC: cap the derived count — a corrupt periodsCount/periodNumber
  // (e.g. 1e9 from an import) built a billion-option array and froze
  // the modal. Settings cap at 16; 32 leaves headroom for legacy rows.
  const maxPeriodNumber = Math.min(
    32,
    Math.max(
      8,
      Number(schoolSettings?.periodSettings?.periodsCount) || 0,
      ...teacherScheduledLessonsToday.map((l: any) => Number(l.periodNumber) || 0),
      ...replacementAssignments.map(r => Number(r.periodNumber) || 0)
    )
  );
  const periodOptions = Array.from({ length: maxPeriodNumber }, (_, i) => i + 1);

  const handleAddPeriod = () => {
    const existingPeriodNums = replacementAssignments.map(r => r.periodNumber);
    let nextNum = maxPeriodNumber + 1;
    for (let p = 1; p <= maxPeriodNumber; p++) {
      if (!existingPeriodNums.includes(p)) {
        nextNum = p;
        break;
      }
    }
    setReplacementAssignments(prev => [
      ...prev,
      {
        periodNumber: nextNum,
        className: '',
        replacementTeacherId: '',
        replacementTeacherName: ''
      }
    ]);
  };

  const handleRemovePeriod = (index: number) => {
    setReplacementAssignments(prev => prev.filter((_, idx) => idx !== index));
  };

  const handleClearAllReplacements = () => {
    manualContextRef.current = `${selectedTeacherId}|${date}`;
    setReplacementAssignments(prev => prev.map(r => ({
      ...r,
      replacementTeacherId: '',
      replacementTeacherName: '',
      manual: true
    })));
  };

  // Stage and Secretary identification
  const currentStageName = useMemo(() => {
    if (!selectedTeacher) return 'Primary';
    return getTeacherStageName(selectedTeacher, schoolSettings);
  }, [selectedTeacher, schoolSettings]);

  const linkedSecretary = useMemo(() => {
    return getStageSecretary(currentStageName, schoolSettings);
  }, [currentStageName, schoolSettings]);

  // WhatsApp formatted message for absence exactly matching user request
  const absenceWhatsAppMessage = useMemo(() => {
    return formatAbsenceReplacementMessage(
      selectedTeacher?.name || '',
      replacementAssignments
    );
  }, [selectedTeacher, replacementAssignments]);

  const secretaryPhone = useMemo(() => {
    // Review 14 #62: shared normalizer (local/Eastern-Arabic numbers).
    return formatWhatsAppPhone(linkedSecretary?.phone);
  }, [linkedSecretary]);

  const whatsAppShareUrl = useMemo(() => {
    const textToShare = attendanceType === 'absence'
      ? absenceWhatsAppMessage
      : formatSecretaryNotification(
          attendanceType, 
          selectedTeacher?.name || '', 
          date, 
          attendanceType === 'late_arrival' ? calculatedDelay : calculatedLost
        );
    
    return buildWhatsAppUrl(secretaryPhone, textToShare);
  }, [attendanceType, absenceWhatsAppMessage, selectedTeacher, date, calculatedDelay, calculatedLost, secretaryPhone]);

  // Success dialog state
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopyMessage = async () => {
    try {
      const textToCopy = attendanceType === 'absence'
        ? absenceWhatsAppMessage
        : formatSecretaryNotification(
            attendanceType, 
            selectedTeacher?.name || '', 
            date, 
            attendanceType === 'late_arrival' ? calculatedDelay : calculatedLost
          );
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      console.error('Failed to copy', err);
    }
  };

  // FIX165-D (28 P2): teachers absent on the selected date (null =
  // whole day, Set = lesson periods). The rendered dropdown partitions
  // with this; absent teachers are shown disabled, never "available".
  const absentThatDay = useMemo(
    () => absentTeachersOnDate(schoolSettings, date, editingRecord?.id),
    [schoolSettings, date, editingRecord]
  );

  // Suggested reasons
  const suggestedReasons: Record<StaffAttendanceType, string[]> = {
    absence: [
      'ظرف صحي / إجازة مرضية',
      'ظرف عائلي طارئ',
      'إذن رسمي معتمد',
      'غياب غير مبرر دون إخطار مسبق',
      'امتحان جامعي / دراسات عليا',
      'ارتباط بمأمورية مدرسية خارجية'
    ],
    late_arrival: [
      'ازدحام مروري شديد',
      'عطل مفاجئ في وسيلة المواصلات',
      'ظرف صحي طارئ صباحاً',
      'إذن تأخير معتمد من الإدارة',
      'تأخر دون إبداء سبب'
    ],
    early_leave: [
      'وعكة صحية طارئة أثناء اليوم الدراسي',
      'إذن رسمي لمراجعة مصلحة حكومية',
      'ظرف عائلي قاهر',
      'انصراف بدون إذن مسبق'
    ]
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeacher) {
      inAppToast(_t('المعلم المطلوب غير موجود في القائمة الحالية — لم يتم الحفظ', 'The requested teacher is not in the current roster — nothing saved', 'Lehrer nicht in der Liste — nicht gespeichert'));
      return;
    }

    // Review20 #11: zero minutes is not a violation — actual arrival at
    // or before the scheduled time (or leaving at/after it) must not be
    // saved as late/early, counted, or sent to the secretary as "0 دقيقة".
    if (attendanceType === 'late_arrival' && calculatedDelay <= 0) {
      inAppToast(_t('وقت الحضور الفعلي ليس بعد الموعد المقرر — لا يوجد تأخير لتسجيله', 'Actual arrival is not after the scheduled time — no delay to log', 'Keine Verspätung zu erfassen'));
      return;
    }
    if (attendanceType === 'early_leave' && calculatedLost <= 0) {
      inAppToast(_t('وقت الانصراف الفعلي ليس قبل الموعد المقرر — لا يوجد انصراف مبكر لتسجيله', 'Actual leave is not before the scheduled time — no early leave to log', 'Kein früher Feierabend zu erfassen'));
      return;
    }

    // FIX165-D (28 P2): lesson-based period/class come from the row.
    const lessonRow = absenceScope === 'lesson_based' ? replacementAssignments[0] : undefined;
    const effectivePeriodNumber = lessonRow ? Number(lessonRow.periodNumber) : periodNumber;
    const effectiveLessonClass = lessonRow ? (lessonRow.className || '') : lessonClass;

    // FIX165-D (28 P2): a substitute who is absent that day/period can
    // never be saved (manual pick, stale auto-suggest, date change...).
    if (attendanceType === 'absence') {
      const badAssignment = replacementAssignments.find(a => {
        if (!a.replacementTeacherId) return false;
        if (absenceScope === 'lesson_based' && Number(a.periodNumber) !== effectivePeriodNumber) return false;
        const blocked = absentThatDay.get(a.replacementTeacherId);
        return blocked === null || (!!blocked && blocked.has(Number(a.periodNumber)));
      });
      if (badAssignment) {
        inAppToast(_t(
          `المعلم البديل (${badAssignment.replacementTeacherName || ''}) مسجل غائباً في هذا اليوم/الحصة — اختر بديلاً آخر`,
          `Substitute (${badAssignment.replacementTeacherName || ''}) is recorded absent that day/period — pick another`,
          'Vertretung ist an diesem Tag abwesend — bitte andere wählen'));
        return;
      }
    }

    // Review21: one substitute cannot cover two classes in the same
    // period — neither two rows here nor another absent teacher's
    // record that day. Auto-suggest/manual pick only excluded the
    // substitute's own lessons, so double-cover saved silently.
    if (attendanceType === 'absence') {
      const mine = replacementAssignments.filter(a =>
        a.replacementTeacherId &&
        (absenceScope !== 'lesson_based' || Number(a.periodNumber) === effectivePeriodNumber));
      const seenCover = new Set<string>();
      let doubleCover = mine.find(a => {
        const key = `${Number(a.periodNumber)}|${a.replacementTeacherId}`;
        if (seenCover.has(key)) return true;
        seenCover.add(key);
        return false;
      });
      if (!doubleCover) {
        const others = (schoolSettings?.staffAttendanceRecords || []).filter((r: any) =>
          r && !isHodRecordDeleted(r) && r.date === date && r.id !== editingRecord?.id && r.teacherId !== selectedTeacher.id);
        doubleCover = mine.find(a => others.some((r: any) =>
          (r.replacementAssignments || []).some((x: any) =>
            x.replacementTeacherId === a.replacementTeacherId &&
            Number(x.periodNumber) === Number(a.periodNumber)) ||
          (!r.replacementAssignments?.length && r.replacementTeacherId === a.replacementTeacherId &&
            Number(r.periodNumber) === Number(a.periodNumber))));
      }
      // Duplicate period rows (two substitutes, one class) too.
      // CrossC: check ALL in-scope rows, not only rows with a
      // substitute — two blank-cover rows for one period saved too.
      const seenPeriods = new Set<number>();
      const dupPeriod = replacementAssignments
        .filter(a => absenceScope !== 'lesson_based' || Number(a.periodNumber) === effectivePeriodNumber)
        .find(a => {
        const p = Number(a.periodNumber);
        if (seenPeriods.has(p)) return true;
        seenPeriods.add(p);
        return false;
      });
      const clash = doubleCover || dupPeriod;
      if (clash) {
        inAppToast(_t(
          `تعارض في الحصة ${clash.periodNumber}: البديل/الحصة مسجل مرتين في نفس الوقت — عدّل التوزيع قبل الحفظ`,
          `Period ${clash.periodNumber} clash: substitute/period assigned twice at the same time — fix the assignments first`,
          `Konflikt in Stunde ${clash.periodNumber} — bitte Zuordnung korrigieren`));
        return;
      }
    }

    // FIX165-D (28 P3): no duplicate/contradictory same-day records.
    const conflict = findStaffAttendanceConflict(schoolSettings?.staffAttendanceRecords, {
      id: editingRecord?.id,
      teacherId: selectedTeacher.id,
      date,
      type: attendanceType,
      absenceScope: attendanceType === 'absence' ? absenceScope : undefined,
      periodNumber: attendanceType === 'absence' && absenceScope === 'lesson_based'
        ? effectivePeriodNumber : undefined
    });
    if (conflict) {
      inAppToast(_t(
        'يوجد سجل آخر لنفس المعلم في نفس التاريخ يتعارض مع هذا التسجيل — عدّل السجل الموجود بدلاً من إنشاء مكرر',
        'Another record for this teacher on this date conflicts — edit the existing record instead of duplicating it',
        'Konflikt mit vorhandenem Eintrag für diesen Tag'));
      return;
    }

    const teacherName = selectedTeacher.name;
    const now = Date.now();
    const record: StaffAttendanceRecord = {
      id: editingRecord?.id || `att_${now}_${Math.random().toString(36).substring(2, 7)}`,
      teacherId: selectedTeacher.id,
      teacherName: teacherName,
      date: date,
      type: attendanceType,
      reason: reason.trim() || _t('بدون تحديد', 'Unspecified', 'Nicht angegeben'),
      notes: notes.trim() || undefined,
      stageName: currentStageName,
      stageManagerId: linkedSecretary?.stageManagerId,
      stageSecretaryName: linkedSecretary?.name,
      // Review20 fix2 (army25 #7): only claim notified when a secretary
      // with a phone exists and this is a fresh save that actually
      // opens WhatsApp below; edits keep the original flag/time.
      notifiedSecretary: editingRecord
        ? !!editingRecord.notifiedSecretary
        : !!secretaryPhone,
      // FIX165-D (28 P2): an edit never fabricates a notification time.
      notifiedAt: editingRecord
        ? editingRecord.notifiedAt
        : (secretaryPhone ? new Date().toISOString() : undefined),
      updatedAt: now,
      originRevision: editingRecord?.originRevision || now,
      deleted: false
    };

    let finalNotificationMessage = '';

    if (attendanceType === 'absence') {
      record.absenceScope = absenceScope;
      record.absenceStatus = absenceStatus;
      record.replacementAssignments = replacementAssignments.filter(a =>
        a.replacementTeacherId !== selectedTeacher.id &&
        (absenceScope !== 'lesson_based' || Number(a.periodNumber) === effectivePeriodNumber));
      if (record.replacementAssignments.length > 0) {
        record.replacementTeacherId = record.replacementAssignments[0].replacementTeacherId;
        record.replacementTeacherName = record.replacementAssignments[0].replacementTeacherName;
        record.periodNumber = absenceScope === 'lesson_based' ? effectivePeriodNumber : record.replacementAssignments[0].periodNumber;
        record.lessonClass = record.replacementAssignments[0].className;
      } else if (absenceScope === 'lesson_based') {
        record.periodNumber = effectivePeriodNumber;
        record.lessonClass = effectiveLessonClass.trim() || undefined;
        if (replacementTeacherId) {
          record.replacementTeacherId = replacementTeacherId;
          record.replacementTeacherName = teachers.find(t => t.id === replacementTeacherId)?.name;
        }
      }
      finalNotificationMessage = absenceWhatsAppMessage;
    } else if (attendanceType === 'late_arrival') {
      record.scheduledArrivalTime = scheduledArrivalTime;
      record.actualArrivalTime = actualArrivalTime;
      record.delayMinutes = calculatedDelay;
      finalNotificationMessage = formatSecretaryNotification('late_arrival', teacherName, date, calculatedDelay);
    } else if (attendanceType === 'early_leave') {
      record.scheduledLeaveTime = scheduledLeaveTime;
      record.actualLeaveTime = actualLeaveTime;
      record.lostMinutes = calculatedLost;
      finalNotificationMessage = formatSecretaryNotification('early_leave', teacherName, date, calculatedLost);
    }

    onSave(record, finalNotificationMessage);

    // Review20 fix2 (army25 #7): auto-open WhatsApp only for a NEW
    // record with a secretary phone — edits re-sent the message, and
    // no-phone saves opened a bare share picker.
    if (!editingRecord && secretaryPhone) {
      try {
        openWhatsAppUrl(whatsAppShareUrl);
      } catch (err) {
        console.warn('WhatsApp window open warning:', err);
      }
    }

    if (attendanceType === 'absence') {
      setShowSuccessDialog(true);
    } else {
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <DrillInPageShell
      pageId="teacher-attendance"
      title={editingRecord ? _t('تعديل سجل الانضباط', 'Edit Record', 'Anwesenheit bearbeiten') : _t('تسجيل الحضور والانضباط', 'Log Teacher Attendance', 'Anwesenheit erfassen')}
      onBack={onClose}
      backLabel={_t('رجوع', 'Back', 'Zurück')}
      width="narrow"
    >
      <div 
        className="bg-surface w-full flex-1 min-h-0 flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-3.5 py-2.5 sm:p-4 border-b border-surface-border flex items-center justify-between bg-surface-hover/30">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className={`p-1.5 sm:p-2 rounded-lg sm:rounded-xl text-white shrink-0 ${
              attendanceType === 'absence' ? 'bg-rose-600' :
              attendanceType === 'late_arrival' ? 'bg-amber-600' : 'bg-orange-600'
            }`}>
              {attendanceType === 'absence' ? <UserMinus className="w-4 h-4 sm:w-5 sm:h-5" /> :
               attendanceType === 'late_arrival' ? <Clock className="w-4 h-4 sm:w-5 sm:h-5" /> : <LogOut className="w-4 h-4 sm:w-5 sm:h-5" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-base font-black text-text-main truncate">
                {editingRecord 
                  ? _t('تعديل سجل الانضباط', 'Edit Record', 'Anwesenheit bearbeiten')
                  : _t('تسجيل الحضور والانضباط', 'Log Teacher Attendance', 'Anwesenheit erfassen')}
              </h3>
              <p className="text-[10px] sm:text-xs text-text-muted truncate">
                {_t('تسجيل غياب أو تأخير مع إشعار فوري', 'Log absence or delay with instant alert', 'Sofortige Benachrichtigung')}
              </p>
            </div>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-3.5 sm:p-5 flex-1 min-h-0 overflow-y-auto space-y-3 sm:space-y-4 text-xs">
          
          {/* Teacher Selection & Stage Badge */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-black text-text-muted uppercase tracking-wider block">
              {_t('المعلم المعني', 'Teacher', 'Lehrer')} *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={selectedTeacherId}
                onChange={e => setSelectedTeacherId(e.target.value)}
                disabled={!!editingRecord}
                className="sm:col-span-2 px-3 py-2.5 bg-surface-hover border border-surface-border rounded-xl font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
              >
                {selectedTeacher && !teachers.some(t => t.id === selectedTeacher.id) && (
                  <option key={selectedTeacher.id} value={selectedTeacher.id}>
                    {selectedTeacher.name} ({_t('سجل تاريخي', 'historical record', 'historisch')})
                  </option>
                )}
                {teachers.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.isHod ? `(${_t('رئيس القسم', 'HOD', 'Fachleiter')})` : ''}
                  </option>
                ))}
              </select>

              {/* Stage Badge & Secretary Preview */}
              <div className="p-2 bg-primary/5 border border-primary/20 rounded-xl flex flex-col justify-center">
                <div className="flex items-center gap-1.5 text-[10px] font-black text-primary">
                  <Shield className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{currentStageName}</span>
                </div>
                {linkedSecretary && (
                  <span className="text-[9.5px] font-bold text-text-muted truncate mt-0.5">
                    {_t('السكرتيرة:', 'Sec:', 'Sekr:')} {linkedSecretary.name}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Event Type Tabs */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-black text-text-muted uppercase tracking-wider block">
              {_t('نوع الحدث / المخالفة', 'Event Type', 'Ereignistyp')} *
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setAttendanceType('absence')}
                className={`py-2.5 px-3 rounded-xl font-black text-xs flex flex-col items-center gap-1 transition-all cursor-pointer border ${
                  attendanceType === 'absence'
                    ? 'bg-rose-50 border-rose-400 text-rose-700 dark:bg-rose-950/40 dark:border-rose-700 dark:text-rose-300 shadow-xs'
                    : 'bg-surface-hover border-surface-border text-text-muted hover:text-text-main'
                }`}
              >
                <UserMinus className="w-4 h-4" />
                <span>{_t('غياب', 'Absence', 'Abwesenheit')}</span>
              </button>

              <button
                type="button"
                onClick={() => setAttendanceType('late_arrival')}
                className={`py-2.5 px-3 rounded-xl font-black text-xs flex flex-col items-center gap-1 transition-all cursor-pointer border ${
                  attendanceType === 'late_arrival'
                    ? 'bg-amber-50 border-amber-400 text-amber-700 dark:bg-amber-950/40 dark:border-amber-700 dark:text-amber-300 shadow-xs'
                    : 'bg-surface-hover border-surface-border text-text-muted hover:text-text-main'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>{_t('تأخير صباحي', 'Late Arrival', 'Verspätung')}</span>
              </button>

              <button
                type="button"
                onClick={() => setAttendanceType('early_leave')}
                className={`py-2.5 px-3 rounded-xl font-black text-xs flex flex-col items-center gap-1 transition-all cursor-pointer border ${
                  attendanceType === 'early_leave'
                    ? 'bg-orange-50 border-orange-400 text-orange-700 dark:bg-orange-950/40 dark:border-orange-700 dark:text-orange-300 shadow-xs'
                    : 'bg-surface-hover border-surface-border text-text-muted hover:text-text-main'
                }`}
              >
                <LogOut className="w-4 h-4" />
                <span>{_t('انصراف مبكر', 'Early Leave', 'Früher Feierabend')}</span>
              </button>
            </div>
          </div>

          {/* Date Picker */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-black text-text-muted uppercase tracking-wider block">
              {_t('التاريخ', 'Date', 'Datum')} *
            </label>
            <div className="relative">
              <input
                type="date"
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full px-3 py-2 bg-surface-hover border border-surface-border rounded-xl font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
                required
              />
            </div>
          </div>

          {/* ================= ABSENCE SECTION ================= */}
          {attendanceType === 'absence' && (
            <div className="p-3.5 bg-rose-500/5 border border-rose-500/20 rounded-2xl space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                {/* Full Day vs Lesson Based */}
                <div>
                  <label className="text-[10.5px] font-black text-text-muted uppercase tracking-wider block mb-1.5">
                    {_t('نطاق الغياب', 'Absence Scope', 'Umfang')}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAbsenceScope('full_day')}
                      className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                        absenceScope === 'full_day'
                          ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                          : 'bg-surface border-surface-border text-text-muted hover:text-text-main'
                      }`}
                    >
                      {_t('يوم كامل', 'Full Day', 'Ganzer Tag')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAbsenceScope('lesson_based')}
                      className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                        absenceScope === 'lesson_based'
                          ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                          : 'bg-surface border-surface-border text-text-muted hover:text-text-main'
                      }`}
                    >
                      {_t('بالحصة', 'Lesson Based', 'Stundenweise')}
                    </button>
                  </div>
                </div>

                {/* Excused vs Unexcused */}
                <div>
                  <label className="text-[10.5px] font-black text-text-muted uppercase tracking-wider block mb-1.5">
                    {_t('حالة العذر', 'Excuse Status', 'Entschuldigung')}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAbsenceStatus('excused')}
                      className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                        absenceStatus === 'excused'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-surface border-surface-border text-text-muted hover:text-text-main'
                      }`}
                    >
                      {_t('بعذر', 'Excused', 'Entschuldigt')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAbsenceStatus('unexcused')}
                      className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                        absenceStatus === 'unexcused'
                          ? 'bg-rose-700 text-white border-rose-700 shadow-xs'
                          : 'bg-surface border-surface-border text-text-muted hover:text-text-main'
                      }`}
                    >
                      {_t('بدون عذر', 'Unexcused', 'Unentschuldigt')}
                    </button>
                  </div>
                </div>
              </div>

              {/* SCHEDULE & REPLACEMENT COVERAGE SYSTEM */}
              <div className="p-3 bg-surface border border-rose-200/70 dark:border-rose-900/40 rounded-xl space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-surface-border">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-xs text-text-main">
                        {_t('جدول حصص المعلم اليوم وخطة الاحتياطي', "Teacher's Schedule & Substitution Plan", 'Heutige Stunden & Vertretungsplan')}
                      </span>
                      {targetDayName && (
                        <span className="px-1.5 py-0.5 bg-primary-soft text-primary rounded text-[10px] font-bold">
                          {targetDayName}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-text-muted mt-0.5">
                      {teacherScheduledLessonsToday.length > 0
                        ? _t(`عنده ${teacherScheduledLessonsToday.length} حصص مسجلة اليوم — تم اقتراح معلمين بدون تعارض مع جداولهم`, `Has ${teacherScheduledLessonsToday.length} classes today — substitutes suggested without timetable conflict`, `${teacherScheduledLessonsToday.length} Stunden heute`)
                        : _t('لم يتم العثور على حصص مجدولة للمعلم اليوم — يمكنك إضافة الحصص يدوياً', 'No scheduled classes found for this teacher today — you can add classes manually', 'Keine Stunden eingetragen')}
                    </p>
                  </div>

                  {/* Actions: Auto Suggest, Add class, Clear */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={handleReAutoSuggest}
                      className="px-2 py-1 bg-primary/10 hover:bg-primary/20 text-primary border border-primary/20 rounded-lg text-[10.5px] font-black flex items-center gap-1 cursor-pointer transition-colors"
                      title={_t('إعادة اقتراح وتوزيع المعلمين البدلاء بعدالة وبدون تعارض مع جداولهم', 'Re-suggest conflict-free replacements', 'Neu verteilen')}
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{_t('اقتراح ذكي للبدلاء', 'Smart Distribute', 'Auto-Vertretung')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddPeriod}
                      className="px-2 py-1 bg-surface-hover hover:bg-surface-border text-text-main border border-surface-border rounded-lg text-[10.5px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{_t('إضافة حصة', 'Add Period', '+ Stunde')}</span>
                    </button>
                    {replacementAssignments.some(r => r.replacementTeacherId) && (
                      <button
                        type="button"
                        onClick={handleClearAllReplacements}
                        className="px-2 py-1 text-text-muted hover:text-rose-600 text-[10px] font-bold cursor-pointer transition-colors"
                        title={_t('ترك جميع الحصص بدون تعويض (سيبها فاضية)', 'Leave all classes blank', 'Alle freilassen')}
                      >
                        {_t('سيبها فاضية للكل', 'Leave All Blank', 'Alle leeren')}
                      </button>
                    )}
                  </div>
                </div>

                {/* Classes list */}
                {replacementAssignments.length === 0 ? (
                  <div className="py-4 text-center border border-dashed border-surface-border rounded-xl bg-surface-hover/20">
                    <p className="text-[11px] font-bold text-text-muted mb-2">
                      {_t('لا توجد حصص مضافة لهذا اليوم بعد', 'No periods added for today yet', 'Keine Stunden')}
                    </p>
                    <button
                      type="button"
                      onClick={handleAddPeriod}
                      className="px-3 py-1.5 bg-primary hover:bg-primary-hover text-white text-[11px] font-black rounded-xl inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{_t('إضافة حصة وفصل لتعويضها', 'Add Class to Cover', 'Stunde hinzufügen')}</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {replacementAssignments.map((ra, idx) => {
                      // Partition other teachers into Available (no conflict) vs Busy (has class in that period)
                      const candidateTeachers = teachers.filter(t => t.id !== selectedTeacherId && t.isActive !== false);
                      const availableList: Teacher[] = [];
                      const busyList: Array<{ teacher: Teacher; busyClassName: string }> = [];
                      const absentList: Teacher[] = [];

                      candidateTeachers.forEach(t => {
                        // FIX165-D (28 P2): absent that day/period is
                        // never "available" — disabled group below.
                        const blocked = absentThatDay.get(t.id);
                        if (blocked === null || (blocked && blocked.has(Number(ra.periodNumber)))) {
                          absentList.push(t);
                          return;
                        }
                        const status = isTeacherBusyInPeriod(t.id, targetDayKey, ra.periodNumber, schoolSettings);
                        if (status.isBusy) {
                          busyList.push({ teacher: t, busyClassName: status.busyClassName || 'حصة مجدولة' });
                        } else {
                          availableList.push(t);
                        }
                      });

                      return (
                        <div 
                          key={idx} 
                          className="p-2.5 bg-surface-hover/60 border border-surface-border rounded-xl flex flex-col sm:flex-row items-start sm:items-center gap-2 text-xs"
                        >
                          {/* Period Selector & Class Name */}
                          <div className="flex items-center gap-1.5 w-full sm:w-auto">
                            <select
                              value={ra.periodNumber}
                              onChange={e => handleAssignmentChange(idx, 'periodNumber', e.target.value)}
                              className="px-2 py-1.5 bg-surface border border-surface-border rounded-lg font-black text-text-main text-[11px]"
                            >
                              {periodOptions.map(p => (
                                <option key={p} value={p}>{_t(`الحصة ${p}`, `Period ${p}`, `Std. ${p}`)}</option>
                              ))}
                            </select>

                            <input
                              type="text"
                              value={ra.className}
                              onChange={e => handleAssignmentChange(idx, 'className', e.target.value)}
                              placeholder={_t('الفصل مثلاً 5A', 'Class e.g. 5A', 'Klasse z.B. 5A')}
                              className="w-24 sm:w-28 px-2 py-1.5 bg-surface border border-surface-border rounded-lg font-bold text-text-main text-[11px]"
                            />
                          </div>

                          {/* Replacement Teacher Dropdown */}
                          <div className="flex-1 w-full sm:w-auto">
                            <select
                              value={ra.replacementTeacherId || ''}
                              onChange={e => handleAssignmentChange(idx, 'teacherId', e.target.value)}
                              className={`w-full px-2.5 py-1.5 rounded-lg font-bold text-[11px] border transition-colors ${
                                ra.replacementTeacherId
                                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                                  : 'bg-surface border-surface-border text-text-muted'
                              }`}
                            >
                              <option value="">
                                {_t('-- سيبها فاضية (لم يتم التعويض) --', '-- Leave Blank (No Substitute) --', '-- Freilassen --')}
                              </option>

                              {availableList.length > 0 && (
                                <optgroup label={_t('🟢 متاحون (لا يوجد تعارض مع جدولهم)', '🟢 Available (No Conflict)', '🟢 Verfügbare Lehrer')}>
                                  {availableList.map(t => (
                                    <option key={t.id} value={t.id}>
                                      🟢 {t.name}
                                    </option>
                                  ))}
                                </optgroup>
                              )}

                              {absentList.length > 0 && (
                                <optgroup label={_t('⛔ غائبون في هذا اليوم/الحصة (لا يمكن اختيارهم)', '⛔ Absent that day/period (cannot pick)', '⛔ Abwesend (nicht wählbar)')}>
                                  {absentList.map(t => (
                                    <option key={t.id} value={t.id} disabled>
                                      ⛔ {t.name}
                                    </option>
                                  ))}
                                </optgroup>
                              )}

                              {busyList.length > 0 && (
                                <optgroup label={_t('🔴 مشغولون (لديهم حصة أخرى في نفس الوقت)', '🔴 Busy (Has Class in This Period)', '🔴 Beschäftigt')}>
                                  {busyList.map(b => (
                                    <option key={b.teacher.id} value={b.teacher.id}>
                                      🔴 {b.teacher.name} ({b.busyClassName})
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>
                          </div>

                          {/* Remove period button */}
                          <button
                            type="button"
                            onClick={() => handleRemovePeriod(idx)}
                            className="p-1.5 text-text-muted hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors self-end sm:self-center"
                            title={_t('حذف هذه الحصة', 'Remove this class', 'Entfernen')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= LATE ARRIVAL SECTION ================= */}
          {attendanceType === 'late_arrival' && (
            <div className="p-3.5 bg-amber-500/5 border border-amber-500/20 rounded-2xl space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="fld-teacherattendancemodal-1" className="text-[10.5px] font-black text-text-muted uppercase tracking-wider block mb-1">
                    {_t('موعد الحضور المقرر', 'Scheduled Time', 'Soll-Zeit')}
                  </label>
                  <input id="fld-teacherattendancemodal-1"
                    type="time"
                    value={scheduledArrivalTime}
                    onChange={e => { scheduledArrivalManualRef.current = true; setScheduledArrivalTime(e.target.value); }}
                    className="w-full px-3 py-2 bg-surface border border-surface-border rounded-xl font-bold text-text-main"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="fld-teacherattendancemodal-2" className="text-[10.5px] font-black text-text-muted uppercase tracking-wider block mb-1">
                    {_t('موعد الحضور الفعلي', 'Actual Arrival Time', 'Ist-Zeit')}
                  </label>
                  <input id="fld-teacherattendancemodal-2"
                    type="time"
                    value={actualArrivalTime}
                    onChange={e => setActualArrivalTime(e.target.value)}
                    className="w-full px-3 py-2 bg-surface border border-surface-border rounded-xl font-bold text-text-main"
                    required
                  />
                </div>
              </div>

              {/* Auto Calculated Delay Display */}
              <div className="p-2.5 bg-amber-500/15 border border-amber-500/30 rounded-xl flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-600" />
                  <span className="font-bold text-text-main">
                    {_t('دقائق التأخير المحتسبة تلقائياً:', 'Calculated Delay Minutes:', 'Berechnete Verspätung:')}
                  </span>
                </div>
                <span className="text-base font-black text-amber-600 dark:text-amber-400">
                  {calculatedDelay} {_t('دقيقة', 'mins', 'Min.')}
                </span>
              </div>
            </div>
          )}

          {/* ================= EARLY LEAVE SECTION ================= */}
          {attendanceType === 'early_leave' && (
            <div className="p-3.5 bg-orange-500/5 border border-orange-500/20 rounded-2xl space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="fld-teacherattendancemodal-3" className="text-[10.5px] font-black text-text-muted uppercase tracking-wider block mb-1">
                    {_t('موعد الانصراف المقرر', 'Scheduled Leave Time', 'Soll-Feierabend')}
                  </label>
                  <input id="fld-teacherattendancemodal-3"
                    type="time"
                    value={scheduledLeaveTime}
                    onChange={e => { scheduledLeaveManualRef.current = true; setScheduledLeaveTime(e.target.value); }}
                    className="w-full px-3 py-2 bg-surface border border-surface-border rounded-xl font-bold text-text-main"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="fld-teacherattendancemodal-4" className="text-[10.5px] font-black text-text-muted uppercase tracking-wider block mb-1">
                    {_t('موعد الانصراف الفعلي', 'Actual Leave Time', 'Ist-Feierabend')}
                  </label>
                  <input id="fld-teacherattendancemodal-4"
                    type="time"
                    value={actualLeaveTime}
                    onChange={e => setActualLeaveTime(e.target.value)}
                    className="w-full px-3 py-2 bg-surface border border-surface-border rounded-xl font-bold text-text-main"
                    required
                  />
                </div>
              </div>

              {/* Auto Calculated Lost Minutes */}
              <div className="p-2.5 bg-orange-500/15 border border-orange-500/30 rounded-xl flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <LogOut className="w-4 h-4 text-orange-600" />
                  <span className="font-bold text-text-main">
                    {_t('الوقت المفقود المحتسب تلقائياً:', 'Calculated Lost Minutes:', 'Verlorene Zeit:')}
                  </span>
                </div>
                <span className="text-base font-black text-orange-600 dark:text-orange-400">
                  {calculatedLost} {_t('دقيقة', 'mins', 'Min.')}
                </span>
              </div>
            </div>
          )}

          {/* Reason Input with Preset Suggestions */}
          <div className="space-y-2">
            <label htmlFor="fld-teacherattendancemodal-5" className="text-[11px] font-black text-text-muted uppercase tracking-wider block">
              {_t('سبب المخالفة / الملاحظة', 'Reason', 'Grund')} *
            </label>
            <input id="fld-teacherattendancemodal-5"
              type="text"
              placeholder={_t('اكتب السبب هنا أو اختر من المقترحات أدناه...', 'Enter reason or choose below...', 'Grund angeben...')}
              value={reason}
              onChange={e => setReason(e.target.value)}
              className="w-full px-3 py-2 bg-surface-hover border border-surface-border rounded-xl font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
              required
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {suggestedReasons[attendanceType].map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setReason(s)}
                  className="px-2 py-1 bg-surface-hover hover:bg-surface-border text-text-muted hover:text-text-main border border-surface-border rounded-lg text-[10px] font-bold transition-all cursor-pointer text-right"
                >
                  + {s}
                </button>
              ))}
            </div>
          </div>

          {/* Notes (Optional) */}
          <div className="space-y-1.5">
            <label htmlFor="fld-teacherattendancemodal-6" className="text-[11px] font-black text-text-muted uppercase tracking-wider block">
              {_t('ملاحظات إضافية / إجراءات رئيس القسم', 'Notes / Measures', 'Notizen')}
            </label>
            <textarea id="fld-teacherattendancemodal-6"
              rows={2}
              placeholder={_t('أي توجيهات أو ملاحظات إدارية...', 'Administrative notes or directives...', 'Weitere Hinweise...')}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full px-3 py-2 bg-surface-hover border border-surface-border rounded-xl font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          {/* Secretary Notification Preview Box (User's Exact Format & Requirements) */}
          {attendanceType === 'absence' ? (
            <div className="p-3.5 bg-primary-soft/30 border border-primary-border/40 rounded-2xl space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-primary font-black text-xs">
                  <MessageCircle className="w-4 h-4" />
                  <span>{_t('رسالة الواتساب للسكرتيرة (توزيع الاحتياطي):', 'Secretary WhatsApp Message (Substitutes):', 'WhatsApp-Vertretungsplan:')}</span>
                </div>

                <button
                  type="button"
                  onClick={handleCopyMessage}
                  className="px-2 py-1 bg-surface border border-surface-border rounded-lg text-[10.5px] font-bold text-text-muted hover:text-text-main flex items-center gap-1 cursor-pointer transition-colors"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? _t('تم النسخ!', 'Copied!', 'Kopiert!') : _t('نسخ نص الرسالة', 'Copy Text', 'Kopieren')}</span>
                </button>
              </div>

              {/* Formatted Message Box */}
              <pre className="p-3 bg-surface border border-surface-border rounded-xl text-[11px] font-mono leading-relaxed text-text-main whitespace-pre-wrap select-all overflow-x-auto">
                {absenceWhatsAppMessage}
              </pre>

              {/* Recipient status */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[10.5px] pt-1 text-text-muted border-t border-primary-border/30">
                {linkedSecretary?.phone ? (
                  <div className="flex items-center gap-1.5 text-primary font-bold">
                    <UserCheck className="w-3.5 h-3.5 text-primary" />
                    <span>
                      {_t('المستلم المباشر:', 'Recipient:', 'Empfänger:')} {linkedSecretary.name} ({linkedSecretary.phone})
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-bold">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    <span>
                      {_t('لا توجد سكرتيرة مسجلة — سيتم فتح شاشة بحث واختيار المستلم في واتساب', 'No secretary registered — WhatsApp contact search will open', 'Keine Sekretärin registriert')}
                    </span>
                  </div>
                )}

                <a
                  href={whatsAppShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 bg-primary hover:bg-primary-hover text-white rounded-lg font-bold flex items-center gap-1 transition-colors self-end sm:self-auto shadow-xs"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>{_t('معاينة في واتساب', 'Preview WhatsApp', 'WhatsApp')}</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="p-3 bg-primary-soft/30 border border-primary-border/40 rounded-xl space-y-1.5">
              <div className="flex items-center gap-1.5 text-primary font-bold text-[11px]">
                <Bell className="w-3.5 h-3.5" />
                <span>{_t('إشعار سكرتارية المرحلة (يتم إرساله فور الحفظ):', 'Stage Secretary Alert (Sent automatically on save):', 'Sekretariatsbenachrichtigung:')}</span>
              </div>
              <p className="text-[11px] font-semibold text-text-main bg-surface p-2 rounded-lg border border-surface-border">
                {formatSecretaryNotification(
                  attendanceType, 
                  selectedTeacher?.name || '', 
                  date, 
                  attendanceType === 'late_arrival' ? calculatedDelay : calculatedLost
                )}
              </p>
            </div>
          )}

          {/* Action Buttons */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-surface-border">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-surface hover:bg-surface-hover border border-surface-border rounded-xl font-bold text-text-muted cursor-pointer transition-colors"
            >
              {_t('إلغاء', 'Cancel', 'Abbrechen')}
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-white bg-primary hover:bg-primary-hover rounded-xl font-black flex items-center gap-2 cursor-pointer shadow-md active:scale-95 transition-all"
            >
              {attendanceType === 'absence' ? <MessageCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>
                {attendanceType === 'absence'
                  ? _t('حفظ الغياب وخطة الاحتياطي والإرسال', 'Save Absence & Send Substitution', 'Speichern & Senden')
                  : _t('حفظ وتسجيل الإشعار', 'Save & Notify Secretary', 'Speichern & Benachrichtigen')}
              </span>
            </button>
          </div>
        </form>

        {/* SUCCESS & WHATSAPP SHARE DIALOG (Guaranteed access & copy) */}
        {showSuccessDialog && (
          <div className="fixed inset-0 z-[120] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in" onClick={e => e.stopPropagation()}>
            <div className="bg-surface border border-surface-border rounded-2xl w-full max-w-lg shadow-2xl p-3.5 sm:p-5 space-y-3 sm:space-y-4 animate-scale-up max-h-[92dvh] overflow-y-auto overscroll-contain" onClick={e => e.stopPropagation()}>
              <div className="flex items-center gap-2.5 sm:gap-3">
                <CheckCircle2 className="w-6 h-6 sm:w-7 sm:h-7 text-primary shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-xs sm:text-sm font-black text-text-main truncate">
                    {_t('تم تسجيل الغياب وحفظ خطة الاحتياطي بنجاح! 🎉', 'Saved Successfully! 🎉', 'Erfolgreich gespeichert! 🎉')}
                  </h3>
                  <p className="text-[10px] sm:text-[11px] font-bold text-text-muted truncate">
                    {linkedSecretary?.phone 
                      ? _t(`إرسال لسكرتيرة المرحلة: ${linkedSecretary.name}`, `Send to ${linkedSecretary.name}`, 'Bereit zum Senden')
                      : _t('تم تجهيز الرسالة للمشاركة عبر واتساب', 'Ready to share via WhatsApp', 'Bereit zum Senden')}
                  </p>
                </div>
              </div>

              {/* Message Quote */}
              <div className="space-y-1">
                <label className="text-[10.5px] font-black text-text-muted uppercase tracking-wider block">
                  {_t('نص الرسالة المرسلة:', 'Message Text:', 'Nachrichtentext:')}
                </label>
                <pre className="p-3.5 bg-surface-hover/80 border border-surface-border rounded-xl text-[11px] font-mono leading-relaxed text-text-main whitespace-pre-wrap select-all max-h-48 overflow-y-auto">
                  {absenceWhatsAppMessage}
                </pre>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 border-t border-surface-border">
                <button
                  type="button"
                  onClick={handleCopyMessage}
                  className="px-3.5 py-2 bg-surface hover:bg-surface-hover border border-surface-border rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 text-text-main cursor-pointer transition-colors"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? _t('تم النسخ!', 'Copied!', 'Kopiert!') : _t('نسخ نص الرسالة', 'Copy Text', 'Kopieren')}</span>
                </button>

                <a
                  href={whatsAppShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl font-black text-xs flex items-center justify-center gap-1.5 shadow-sm transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{_t('فتح محادثة واتساب الآن', 'Open WhatsApp Now', 'WhatsApp öffnen')}</span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    setShowSuccessDialog(false);
                    onClose();
                  }}
                  className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl font-black text-xs cursor-pointer shadow-sm transition-colors"
                >
                  {_t('إتمام وإغلاق', 'Done & Close', 'Fertig')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DrillInPageShell>
  );
};
