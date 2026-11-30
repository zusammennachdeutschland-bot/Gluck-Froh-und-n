import { Lesson, Student, TeacherProfile, Group } from '../types';
import { getTeacherArabicName, getTeacherEnglishName } from './teacherUtils';
import { formatTimeDisplay, parseLocalDate, getLocalDateStr, formatLocalDate } from './timeUtils';
import { isLikelyFemaleStudent } from './genderUtils';
import { resolveTaughtTodayTopic, resolveReportHomework, resolvePreviousHomeworkStatusText, resolveStudentReportAttendance } from './lessonUtils';
import { getCairoHour, getTimeBasedGreeting } from './greetingUtils';
import { resolveStudentWhatsAppContact, isWhatsAppUsername, cleanWhatsAppUsername } from './phoneUtils';

export type QueueTemplateType = 'egyptian' | 'streamlined' | 'standard' | 'reminder' | 'custom';

export interface QueueProgressState {
  sentStudentIds: string[];
  skippedStudentIds: string[];
  timestamps: Record<string, string>; // studentId -> '10:35 ص'
  lastActiveStudentId?: string;
}

const ARABIC_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export function getArabicDayFromDate(dateStr?: string, fallbackDay?: string): string {
  if (dateStr) {
    try {
      const d = parseLocalDate(dateStr);
      const dayIdx = d.getDay();
      if (dayIdx >= 0 && dayIdx < 7) {
        return ARABIC_DAYS[dayIdx];
      }
    } catch {}
  }
  if (fallbackDay) {
    const map: Record<string, string> = {
      sunday: 'الأحد', monday: 'الإثنين', tuesday: 'الثلاثاء', wednesday: 'الأربعاء',
      thursday: 'الخميس', friday: 'الجمعة', saturday: 'السبت',
      sonntag: 'الأحد', montag: 'الإثنين', dienstag: 'الثلاثاء', mittwoch: 'الأربعاء',
      donnerstag: 'الخميس', freitag: 'الجمعة', samstag: 'السبت'
    };
    const clean = fallbackDay.toLowerCase().trim();
    if (map[clean]) return map[clean];
  }
  return '';
}

export function formatArabicDateDisplay(dateStr?: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`; // DD/MM/YYYY
  }
  return dateStr;
}

export function formatArabicTimeDisplay(timeStr?: string): string {
  if (!timeStr) return '';
  if (timeStr.includes('م') || timeStr.includes('ص')) return timeStr;
  if (timeStr.includes('-')) {
    const parts = timeStr.split('-').map(s => s.trim());
    return parts.map(p => formatTimeDisplay(p, 'ar')).join(' - ');
  }
  return formatTimeDisplay(timeStr, 'ar');
}

export interface MorningReminderEntry {
  student: Student;
  lesson: Lesson;
  group?: Group;
  /** Canonical meeting link (Zoom / Meet) — shown for online lessons only. */
  meetingLink?: string;
  onlineHomeworkTitle?: string;
  onlineHomeworkShareUrl?: string | null;
}

/**
 * Builds a lesson-time confirmation ("morning reminder") message.
 * One entry = exactly the queue's "reminder" template (+ the Zoom/Meet link
 * line for online lessons). Multiple entries (siblings sharing one parent
 * contact) merge into ONE message: a single greeting, one block per child
 * (name, date, time, group, link, homework), a single signature.
 */
export function buildMorningReminderMessage(
  entries: MorningReminderEntry[],
  profile: TeacherProfile,
  options?: { language?: 'ar' | 'en' | 'de' }
): string {
  const language = options?.language || 'ar';
  const isMorning = getCairoHour() < 12;
  const greeting = `السلام عليكم ورحمة الله وبركاته، ${isMorning ? 'صباح الخير يا فندم 👋' : 'مساء الخير يا فندم 👋'}`;

  const teacherArName = getTeacherArabicName(profile, 'المعلم');
  const hasPrefix = /^(أ\.|أ\/|أستاذ|الأستاذ|د\.|د\/|دكتور|م\.|م\/|مهندس)/.test(teacherArName);
  const teacherSig = hasPrefix ? teacherArName : `أ. ${teacherArName}`;
  const closing = `\nمع أطيب التمنيات بالتفوق والتوفيق 🌟\n*${teacherSig}*`;

  const blocks = entries.map((entry) => {
    const { student, lesson, group, meetingLink } = entry;
    const dayName = getArabicDayFromDate(lesson.date, (lesson as any).dayOfWeek);
    const dateFormatted = formatArabicDateDisplay(lesson.date);
    const timeFormatted = formatArabicTimeDisplay(lesson.time);

    const rawStudent = student as any;
    const englishStudentName = student.certificateName || rawStudent.displayNameEn || rawStudent.nameEn;
    const studentDisplayName = (language === 'de' || language === 'en')
      ? (englishStudentName || student.name || 'Student')
      : (rawStudent.displayNameAr || rawStudent.nameAr || student.name || 'الطالب');

    const explicitGender = student.gender || lesson.report?.studentPerformance?.[student.id]?.gender;
    const isFemale = isLikelyFemaleStudent(studentDisplayName, explicitGender);
    const studentRoleLabel = isFemale ? 'الطالبة' : 'الطالب';

    const homeworkInfo = resolveReportHomework(lesson.report, lesson.report, language === 'en' || language === 'de' ? language : 'ar');
    const rawReport = (lesson.report || {}) as any;
    const baseNextHomework = homeworkInfo.text || rawReport?.homeworkRequired || rawReport?.homeworkDescription || rawReport?.homeworkTitle || '';
    const onlineHwPart = entry.onlineHomeworkShareUrl
      ? `🎯 واجب أونلاين${entry.onlineHomeworkTitle ? `: ${entry.onlineHomeworkTitle}` : ''}\n🔗 رابط الواجب: ${entry.onlineHomeworkShareUrl}`
      : '';
    const nextHomework = [baseNextHomework.trim(), onlineHwPart].filter(Boolean).join('\n');

    const zoomLine = (lesson.type === 'online' && meetingLink?.trim())
      ? `\n🔗 لينك الحصة:\n${meetingLink.trim()}`
      : '';

    return [
      `🔔 تذكير بموعد حصة الألماني لـ ${studentRoleLabel} *${studentDisplayName}* 🇩🇪`,
      dayName && dateFormatted ? `📅 الموعد: ${dayName} (${dateFormatted})` : dateFormatted ? `📅 التاريخ: ${dateFormatted}` : '',
      timeFormatted ? `⏰ الساعة: ${timeFormatted}` : '',
      group?.name ? `👥 المجموعة: ${group.name}` : '',
      zoomLine,
      nextHomework ? `\n📝 برجاء التأكيد على حل الواجب:\n${nextHomework}` : ''
    ].filter(Boolean).join('\n');
  });

  if (blocks.length === 0) return [greeting, closing].join('\n');
  return [greeting, blocks.join('\n\n'), closing].join('\n');
}

/**
 * Builds the exact personalized message for a student in the WhatsApp dispatch queue.
 */
export function buildQueueMessageForStudent(
  student: Student,
  lesson: Lesson,
  profile: TeacherProfile,
  options: {
    templateType: QueueTemplateType;
    customTemplate?: string;
    language?: 'ar' | 'en' | 'de';
    group?: Group;
    currentSessionNumber?: number;
    totalCycleSessions?: number;
    targetRecipient?: 'parent' | 'student';
    onlineHomeworkTitle?: string;
    onlineHomeworkShareUrl?: string | null;
    previousOnlineResultLines?: string[];
    /** Canonical meeting link (Zoom / Meet) for the lesson — shown in the
     *  reminder template for online lessons only. Resolved by the caller via
     *  resolveCanonicalZoomLinkStatus (same resolver as LessonReminderModal). */
    meetingLink?: string;
  }
): string {
  const {
    templateType,
    customTemplate = '',
    language = 'ar',
    group,
    currentSessionNumber = lesson.sessionNumber || 1,
    totalCycleSessions = 4,
    targetRecipient = 'parent',
    onlineHomeworkTitle = '',
    onlineHomeworkShareUrl = null,
    previousOnlineResultLines = [],
    meetingLink = ''
  } = options;

  const isMorning = getCairoHour() < 12;
  const isLessonToday = Boolean(lesson.date && lesson.date === getLocalDateStr());
  const dayName = getArabicDayFromDate(lesson.date, (lesson as any).dayOfWeek);
  const dateFormatted = formatArabicDateDisplay(lesson.date);
  const timeFormatted = formatArabicTimeDisplay(lesson.time);

  const teacherArName = getTeacherArabicName(profile, 'المعلم');
  const hasPrefix = /^(أ\.|أ\/|أستاذ|الأستاذ|د\.|د\/|دكتور|م\.|م\/|مهندس)/.test(teacherArName);
  const teacherSig = hasPrefix ? teacherArName : `أ. ${teacherArName}`;

  const rawStudent = student as any;
  const englishStudentName = student.certificateName || rawStudent.displayNameEn || rawStudent.nameEn;
  const studentDisplayName = (language === 'de' || language === 'en')
    ? (englishStudentName || student.name || 'Student')
    : (rawStudent.displayNameAr || rawStudent.nameAr || student.name || 'الطالب');
  
  const explicitGender = student.gender || lesson.report?.studentPerformance?.[student.id]?.gender;
  const isFemale = isLikelyFemaleStudent(studentDisplayName, explicitGender);
  const studentRoleLabel = isFemale ? 'الطالبة' : 'الطالب';
  const parentName = student.parentName || 'ولي الأمر المحترم';

  const rawReport = (lesson.report || {}) as any;
  const taughtTodayInfo = resolveTaughtTodayTopic(lesson, lesson.report);
  const taughtToday = taughtTodayInfo.text || rawReport?.topicCovered || rawReport?.topicsExplained || (lesson as any)?.topicCovered || '';
  const homeworkInfo = resolveReportHomework(lesson.report, lesson.report, language === 'en' || language === 'de' ? language : 'ar');
  const baseNextHomework = homeworkInfo.text || rawReport?.homeworkRequired || rawReport?.homeworkDescription || rawReport?.homeworkTitle || '';
  const onlineHwPart = onlineHomeworkShareUrl
    ? `🎯 واجب أونلاين${onlineHomeworkTitle ? `: ${onlineHomeworkTitle}` : ''}\n🔗 رابط الواجب: ${onlineHomeworkShareUrl}`
    : '';
  const nextHomework = [baseNextHomework.trim(), onlineHwPart].filter(Boolean).join('\n');

  // Attendance & grades
  const attStatus = resolveStudentReportAttendance(student.id, lesson, lesson.report?.studentAttendance || {}, lesson.report || {}, true);
  const isAbsent = attStatus === 'absent';
  const isLate = attStatus === 'late';

  const hwDone = lesson.report?.studentHomeworkDone?.[student.id];
  const dictationGrade = lesson.report?.studentDictationGrade?.[student.id];
  const examGrade = lesson.report?.studentExamGrade?.[student.id];
  const studentNote = lesson.report?.studentNotes?.[student.id]?.trim();
  const perfFeedback = lesson.report?.studentPerformance?.[student.id]?.generatedFeedback?.parent?.trim();

  // 1. STREAMLINED REPORT (المنقح: اليوم والتاريخ + اللي اتشرح + الهومورك الجاي فقط)
  if (templateType === 'streamlined') {
    const dayDateLine = dayName && dateFormatted
      ? `📅 اليوم والتاريخ: ${dayName} (${dateFormatted})`
      : dayName
        ? `📅 اليوم: ${dayName}`
        : dateFormatted
          ? `📅 التاريخ: ${dateFormatted}`
          : '';

    const lines: string[] = [];
    if (targetRecipient === 'parent') {
      lines.push(`تقرير حصة ${studentRoleLabel} *${studentDisplayName}* 🇩🇪`);
    } else {
      lines.push(`ملخص حصة الألماني يا *${studentDisplayName}* 🇩🇪`);
    }
    if (dayDateLine) lines.push(dayDateLine);
    if (taughtToday) lines.push(`📖 اللي اتشرح:\n${taughtToday}`);
    if (nextHomework) lines.push(`📝 الهومورك الجاي:\n${nextHomework}`);
    lines.push(`مع تحيات: *${teacherSig}* 🇩🇪`);

    return lines.join('\n\n');
  }

  // 2. NEXT SESSION REMINDER (تذكير بالحصة القادمة)
  // Single-entry case of the shared morning-reminder builder below, so the
  // report queue and the morning button always produce the same text.
  if (templateType === 'reminder') {
    return buildMorningReminderMessage(
      [{
        student,
        lesson,
        group,
        meetingLink,
        onlineHomeworkTitle,
        onlineHomeworkShareUrl
      }],
      profile,
      { language }
    );
  }

  // 3. CUSTOM TEMPLATE (رسالة مخصصة مع المتغيرات)
  if (templateType === 'custom' && customTemplate.trim()) {
    let text = customTemplate;
    text = text.replace(/\{اسم_الطالب\}/g, studentDisplayName);
    text = text.replace(/\{اسم_ولي_الأمر\}/g, parentName);
    text = text.replace(/\{المجموعة\}/g, group?.name || lesson.title || 'مجموعة الألماني');
    text = text.replace(/\{اسم_المعلم\}/g, teacherSig);
    text = text.replace(/\{التاريخ\}/g, dateFormatted || '');
    text = text.replace(/\{اليوم\}/g, dayName || '');
    text = text.replace(/\{الساعة\}/g, timeFormatted || '');
    text = text.replace(/\{الشرح\}/g, taughtToday || '—');
    text = text.replace(/\{الواجب\}/g, nextHomework || '—');
    text = text.replace(/\{الحالة\}/g, isAbsent ? 'غائب ❌' : isLate ? 'متأخر ⚠️' : 'حاضر ✅');
    return text;
  }

  // 4. STANDARD ARABIC FORMULA (فصيح)
  if (templateType === 'standard') {
    const greeting = isMorning ? 'السلام عليكم ورحمة الله وبركاته، صباح الخير يا فندم 👋' : 'السلام عليكم ورحمة الله وبركاته، مساء الخير يا فندم 👋';
    const intro = `📊 تقرير حصة اللغة الألمانية لـ ${studentRoleLabel}: *${studentDisplayName}* 🇩🇪`;
    const dayDateLine = dayName && dateFormatted ? `📅 تاريخ الحصة: ${dayName} (${dateFormatted})` : dateFormatted ? `📅 التاريخ: ${dateFormatted}` : '';
    const timeLine = timeFormatted ? `⏰ التوقيت: ${timeFormatted}` : '';

    let body = `${greeting}\n${intro}\n${[dayDateLine, timeLine].filter(Boolean).join('\n')}\n`;
    if (isAbsent) {
      body += `\n❌ تنبيه: غياب عن الحصة اليوم.`;
    } else {
      if (isLate) body += `\n⚠️ ملاحظة: حضور متأخر.`;
      if (hwDone) body += `\n📝 الواجب السابق: ${resolvePreviousHomeworkStatusText(hwDone, 'ar')}`;
      if (previousOnlineResultLines.length > 0) body += `\n${previousOnlineResultLines.join('\n')}`;
      if (dictationGrade !== undefined && dictationGrade !== null && dictationGrade !== -1) body += `\n✍️ درجة التسميع / الكويز: ${dictationGrade}/10`;
      if (examGrade !== undefined && examGrade !== null && examGrade !== -1) body += `\n🏆 درجة الامتحان: ${examGrade}/10`;
    }
    if (taughtToday) body += `\n\n📖 ما تم شرحه في الحصة:\n${taughtToday}`;
    if (nextHomework) body += `\n\n📝 الواجب المقرر:\n${nextHomework}`;
    if (studentNote) body += `\n\n📌 ملاحظات المعلم:\n• ${studentNote}`;
    if (perfFeedback) body += `\n\n🌟 تقييم المشاركة:\n${perfFeedback}`;
    body += `\n\nمع خالص التقدير،\n*${teacherSig}* 🇩🇪`;

    return body;
  }

  // 5. EGYPTIAN FRIENDLY FORMULA (الصيغة المصرية المعتمدة المحبوبة)
  const egyptianGreeting = isMorning
    ? 'السلام عليكم ورحمة الله وبركاته، صباح الخير يا فندم 👋'
    : 'السلام عليكم ورحمة الله وبركاته، مساء الخير يا فندم 👋';
  const dayDateLine = dayName && dateFormatted ? `📅 موعد الحصة: ${dayName} (${dateFormatted})` : dateFormatted ? `📅 التاريخ: ${dateFormatted}` : '';
  const timeLine = timeFormatted ? `⏰ الساعة: ${timeFormatted}` : '';

  let body = `${egyptianGreeting}\n📊 تقرير حصة الألماني لـ ${studentRoleLabel} *${studentDisplayName}* 🇩🇪\n`;
  const metaLines = [dayDateLine, timeLine].filter(Boolean);
  if (metaLines.length > 0) body += `${metaLines.join('\n')}\n`;

  if (isAbsent) {
    body += `\n❌ تنبيه: ${studentRoleLabel} كان${isFemale ? 'ت' : ''} غائب${isFemale ? 'ة' : ''} عن الحصة.`;
  } else {
    if (isLate) body += `\n⚠️ تنبيه: حضور متأخر للحصة.`;
    if (hwDone) {
      const hwText = resolvePreviousHomeworkStatusText(hwDone, 'ar');
      body += `\n📝 الهومورك السابق: ${hwText}`;
    }
    if (previousOnlineResultLines.length > 0) {
      body += `\n${previousOnlineResultLines.join('\n')}`;
    }
    if (dictationGrade !== undefined && dictationGrade !== null && dictationGrade !== -1) {
      body += `\n✍️ تسميع الكلمات: ${dictationGrade} من 10`;
    }
    if (examGrade !== undefined && examGrade !== null && examGrade !== -1) {
      body += `\n🏆 امتحان الحصة: ${examGrade} من 10`;
    }
  }

  if (taughtToday) {
    body += `\n\n📖 ${isLessonToday ? 'اللي اتشرح النهارده في الحصة' : 'اللي اتشرح في الحصة'}:\n${taughtToday}`;
  }
  if (nextHomework) {
    body += `\n\n📝 الهومورك المطلوب للحصة الجاية:\n${nextHomework}`;
  }
  if (studentNote) {
    body += `\n\n📌 ملاحظة المعلم:\n• ${studentNote}`;
  }
  if (perfFeedback) {
    body += `\n\n🌟 تقييم أداء ${studentRoleLabel} في الحصة:\n${perfFeedback}`;
  }

  body += `\n\nمع تحيات: *${teacherSig}* 🇩🇪`;
  return body;
}

/**
 * Loads saved queue state from localStorage
 */
export function getSavedQueueProgress(queueKey: string): QueueProgressState {
  try {
    const raw = localStorage.getItem(`gluck_queue_${queueKey}`);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch {}
  return { sentStudentIds: [], skippedStudentIds: [], timestamps: {} };
}

/**
 * Persists queue state to localStorage
 */
export function saveQueueProgress(queueKey: string, state: QueueProgressState): void {
  try {
    localStorage.setItem(`gluck_queue_${queueKey}`, JSON.stringify(state));
  } catch {}
}

/**
 * Clears saved queue state
 */
export function clearQueueProgress(queueKey: string): void {
  try {
    localStorage.removeItem(`gluck_queue_${queueKey}`);
  } catch {}
}

/**
 * Date helper: Yesterday in local YYYY-MM-DD
 */
export function getYesterdayLocalDateStr(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return formatLocalDate(d);
}

/**
 * Date helper: 2 days ago in local YYYY-MM-DD
 */
export function getBeforeYesterdayLocalDateStr(): string {
  const d = new Date();
  d.setDate(d.getDate() - 2);
  return formatLocalDate(d);
}

export interface DispatchedRecord {
  time: string; // e.g. '12:30 م'
  lessonId?: string;
  dateStr?: string;
  target?: 'parent' | 'student' | 'group';
  source: 'queue' | 'session_modal';
  timestamp: number;
}

/**
 * Records that a student's report was dispatched (sent via WhatsApp),
 * synchronizing across the session report modal, the dispatch queue, and localStorage.
 */
export function recordStudentReportDispatched(
  lessonId: string | undefined,
  studentId: string,
  dateStr?: string,
  target: 'parent' | 'student' | 'group' = 'parent',
  source: 'queue' | 'session_modal' = 'session_modal',
  customTimeStr?: string
): void {
  const now = new Date();
  const timeStr = customTimeStr || now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const effectiveDate = dateStr || getLocalDateStr();

  const record: DispatchedRecord = {
    time: timeStr,
    lessonId,
    dateStr: effectiveDate,
    target,
    source,
    timestamp: now.getTime()
  };

  try {
    // 1. By student & date (direct index)
    localStorage.setItem(`gluck_dispatched_student_${studentId}_${effectiveDate}`, JSON.stringify(record));

    // 2. By date index
    const dateMapRaw = localStorage.getItem(`gluck_date_dispatched_${effectiveDate}`);
    const dateMap: Record<string, DispatchedRecord> = dateMapRaw ? JSON.parse(dateMapRaw) : {};
    dateMap[studentId] = record;
    localStorage.setItem(`gluck_date_dispatched_${effectiveDate}`, JSON.stringify(dateMap));

    // 3. By lesson index (if lessonId present)
    if (lessonId) {
      const lessonMapRaw = localStorage.getItem(`gluck_lesson_dispatched_${lessonId}`);
      const lessonMap: Record<string, DispatchedRecord> = lessonMapRaw ? JSON.parse(lessonMapRaw) : {};
      lessonMap[studentId] = record;
      localStorage.setItem(`gluck_lesson_dispatched_${lessonId}`, JSON.stringify(lessonMap));

      // Also update standard queue progress for this lesson
      const qState = getSavedQueueProgress(lessonId);
      if (!qState.sentStudentIds.includes(studentId)) {
        qState.sentStudentIds.push(studentId);
      }
      qState.skippedStudentIds = qState.skippedStudentIds.filter(id => id !== studentId);
      qState.timestamps[studentId] = timeStr;
      saveQueueProgress(lessonId, qState);
    }

    // 4. Broadcast window event for live two-way reactive UI updates
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('gluck_whatsapp_dispatched', {
          detail: { lessonId, studentId, dateStr: effectiveDate, target, timeStr, source }
        })
      );
    }
  } catch (err) {
    console.warn('Error saving dispatched report status:', err);
  }
}

/**
 * Checks whether a student's report was already dispatched for a given lesson or date.
 */
export function isStudentReportDispatched(
  studentId: string,
  context?: {
    lessonId?: string;
    dateStr?: string;
    lessonDispatchedStudents?: Record<string, string>;
  }
): { isSent: boolean; time?: string; source?: 'queue' | 'session_modal'; target?: string } {
  // 1. Check lessonDispatchedStudents on lesson object itself
  if (context?.lessonDispatchedStudents && context.lessonDispatchedStudents[studentId]) {
    return {
      isSent: true,
      time: context.lessonDispatchedStudents[studentId],
      source: 'session_modal'
    };
  }

  const effectiveDate = context?.dateStr || getLocalDateStr();

  // 2. Check lesson dispatched map
  if (context?.lessonId) {
    try {
      const lessonMapRaw = localStorage.getItem(`gluck_lesson_dispatched_${context.lessonId}`);
      if (lessonMapRaw) {
        const lessonMap: Record<string, DispatchedRecord> = JSON.parse(lessonMapRaw);
        if (lessonMap[studentId]) {
          return {
            isSent: true,
            time: lessonMap[studentId].time,
            source: lessonMap[studentId].source,
            target: lessonMap[studentId].target
          };
        }
      }

      // Check saved queue progress for this lesson
      const qState = getSavedQueueProgress(context.lessonId);
      if (qState.sentStudentIds.includes(studentId)) {
        return {
          isSent: true,
          time: qState.timestamps[studentId] || 'سابقاً',
          source: 'queue'
        };
      }
    } catch {}
  }

  // 3. Check date dispatched index
  try {
    const dateMapRaw = localStorage.getItem(`gluck_date_dispatched_${effectiveDate}`);
    if (dateMapRaw) {
      const dateMap: Record<string, DispatchedRecord> = JSON.parse(dateMapRaw);
      if (dateMap[studentId]) {
        return {
          isSent: true,
          time: dateMap[studentId].time,
          source: dateMap[studentId].source,
          target: dateMap[studentId].target
        };
      }
    }

    // 4. Direct student date key
    const directRaw = localStorage.getItem(`gluck_dispatched_student_${studentId}_${effectiveDate}`);
    if (directRaw) {
      const rec: DispatchedRecord = JSON.parse(directRaw);
      return {
        isSent: true,
        time: rec.time,
        source: rec.source,
        target: rec.target
      };
    }
  } catch {}

  return { isSent: false };
}

/**
 * Returns all dispatched students with their send times for a specific date
 */
export function getAllDispatchedStudentsForDate(dateStr: string): Record<string, string> {
  const result: Record<string, string> = {};
  try {
    const raw = localStorage.getItem(`gluck_date_dispatched_${dateStr}`);
    if (raw) {
      const map: Record<string, DispatchedRecord> = JSON.parse(raw);
      Object.keys(map).forEach(stId => {
        result[stId] = map[stId].time;
      });
    }
  } catch {}
  return result;
}

/**
 * Returns all dispatched students with their send times for a specific lesson
 */
export function getAllDispatchedStudentsForLesson(lessonId: string): Record<string, string> {
  const result: Record<string, string> = {};
  try {
    const raw = localStorage.getItem(`gluck_lesson_dispatched_${lessonId}`);
    if (raw) {
      const map: Record<string, DispatchedRecord> = JSON.parse(raw);
      Object.keys(map).forEach(stId => {
        result[stId] = map[stId].time;
      });
    }
    const qState = getSavedQueueProgress(lessonId);
    qState.sentStudentIds.forEach(stId => {
      if (!result[stId]) {
        result[stId] = qState.timestamps[stId] || 'سابقاً';
      }
    });
  } catch {}
  return result;
}

// ============================================================================
// MORNING BUTTON — lesson-time confirmations (separate from parent reports)
// ============================================================================

/**
 * Start timestamp (ms) of a lesson from its date + time ("HH:mm", first part
 * when a range like "17:00 - 18:00" is stored). Null when unparseable.
 */
export function getLessonStartMs(lesson: Pick<Lesson, 'date' | 'time'>): number | null {
  if (!lesson.date) return null;
  try {
    const d = parseLocalDate(lesson.date);
    if (Number.isNaN(d.getTime())) return null;
    const timeToken = (lesson.time || '').split('-')[0].trim();
    const m = timeToken.match(/(\d{1,2}):(\d{2})/);
    if (!m) return null;
    d.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
    return d.getTime();
  } catch {
    return null;
  }
}

/**
 * Morning queue: a lesson still counts when it is in progress, or when its
 * start time has not passed yet. Lessons without a parseable start time are
 * kept (better to show than to silently hide).
 */
export function isLessonUpcoming(lesson: Lesson, nowMs: number = Date.now()): boolean {
  if (lesson.status === 'in_progress') return true;
  const startMs = getLessonStartMs(lesson);
  if (startMs === null) return true;
  return startMs >= nowMs;
}

/**
 * Morning-queue lesson filter. The caller passes the day's lessons; this
 * drops deleted / cancelled / already-completed ones and ones whose start
 * time already passed. (The cancelled filter also fixes the parent-report
 * queue, which previously listed cancelled lessons for the day.)
 */
export function filterMorningLessons(lessons: Lesson[], nowMs: number = Date.now()): Lesson[] {
  return (lessons || []).filter(
    (l) => !l.deleted && l.status !== 'cancelled' && l.status !== 'completed' && isLessonUpcoming(l, nowMs)
  );
}

/**
 * Canonical key for morning-mode grouping: siblings sharing one resolved
 * WhatsApp contact collapse into a single merged message. Uses the exact
 * same contact resolution as the queue's send flow (parent first, falling
 * back to the student's own number), so the key always matches where the
 * message will actually go. Students with no usable contact get their own
 * key (send stays disabled, as today).
 */
export function getMorningParentKey(
  student: Student,
  targetRecipient: 'parent' | 'student' = 'parent'
): string {
  const contact = targetRecipient === 'student'
    ? resolveStudentWhatsAppContact(student, {
        quickStudentPhone: (student.studentPhone || '').trim(),
        preferStudent: true,
        targetRecipient: 'student'
      })
    : resolveStudentWhatsAppContact(student);
  const clean = (contact.cleanForUrl || contact.contact || '').trim();
  if (clean) return `${targetRecipient}:${clean}`;
  return `none:${student.id}`;
}

export function groupMorningEntriesByParent<T extends { student: Student }>(
  entries: T[],
  targetRecipient: 'parent' | 'student' = 'parent'
): Array<{ parentKey: string; entries: T[] }> {
  const map = new Map<string, T[]>();
  entries.forEach((entry) => {
    const key = getMorningParentKey(entry.student, targetRecipient);
    const list = map.get(key) || [];
    list.push(entry);
    map.set(key, list);
  });
  return Array.from(map.entries()).map(([parentKey, list]) => ({ parentKey, entries: list }));
}

export interface MorningSentRecord {
  time: string; // e.g. '08:15 ص'
  studentIds: string[];
  timestamp: number;
}

/**
 * Morning-reminder sent record — DELIBERATELY separate from
 * recordStudentReportDispatched. A morning confirmation must never mark a
 * parent report as sent (and vice versa). Stored per day, keyed by the
 * parent contact key, so a merged sibling message is one record.
 */
export function recordMorningReminderSent(
  parentKey: string,
  studentIds: string[],
  dateStr?: string,
  timeStr?: string
): void {
  const effectiveDate = dateStr || getLocalDateStr();
  const now = new Date();
  const record: MorningSentRecord = {
    time: timeStr || now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    studentIds: [...studentIds],
    timestamp: now.getTime()
  };
  try {
    const raw = localStorage.getItem(`gluck_morning_date_${effectiveDate}`);
    const map: Record<string, MorningSentRecord> = raw ? JSON.parse(raw) : {};
    map[parentKey] = record;
    localStorage.setItem(`gluck_morning_date_${effectiveDate}`, JSON.stringify(map));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('gluck_morning_reminder_sent', {
          detail: { parentKey, studentIds, dateStr: effectiveDate, timeStr: record.time }
        })
      );
    }
  } catch (err) {
    console.warn('Error saving morning reminder sent status:', err);
  }
}

export function getMorningSentForDate(dateStr: string): Record<string, MorningSentRecord> {
  try {
    const raw = localStorage.getItem(`gluck_morning_date_${dateStr}`);
    if (raw) return JSON.parse(raw);
  } catch {}
  return {};
}

export function isMorningReminderSent(
  parentKey: string,
  dateStr?: string
): { isSent: boolean; time?: string; studentIds?: string[] } {
  const map = getMorningSentForDate(dateStr || getLocalDateStr());
  const rec = map[parentKey];
  if (!rec) return { isSent: false };
  return { isSent: true, time: rec.time, studentIds: rec.studentIds };
}

/**
 * Morning-button visibility: is there anything left to confirm today?
 * Takes the day's ELIGIBLE morning lessons (already through
 * filterMorningLessons) and today's sent map, and returns true when the
 * button should hide:
 * - no eligible lessons left at all (everything sent, cancelled,
 *   completed, or already past), or
 * - every parent who CAN be messaged (a real WhatsApp contact — keys
 *   starting with `none:` have no usable number, so they can never be
 *   sent and must not keep the button alive) already has a sent record
 *   for today.
 * Student resolution mirrors the dispatch queue exactly (groupId, then
 * studentId, then studentName), so the button and the queue can never
 * disagree about who still needs a confirmation.
 */
export function isMorningConfirmDone(
  eligibleLessons: Lesson[],
  students: Student[],
  sentForDate: Record<string, MorningSentRecord>,
  targetRecipient: 'parent' | 'student' = 'parent'
): boolean {
  const seenStudentIds = new Set<string>();
  const parentKeys = new Set<string>();
  for (const ls of eligibleLessons || []) {
    let lessonStudents: Student[] = [];
    if (ls.groupId) {
      lessonStudents = (students || []).filter(
        (s) => !s.deleted && s.status !== 'archived' && s.groupId === ls.groupId
      );
    } else if (ls.studentId) {
      const st = (students || []).find((s) => s.id === ls.studentId);
      if (st) lessonStudents = [st];
    } else if (ls.studentName) {
      const st = (students || []).find(
        (s) => typeof s.name === 'string' && s.name.trim().toLowerCase() === ls.studentName!.trim().toLowerCase()
      );
      if (st) lessonStudents = [st];
    }
    for (const st of lessonStudents) {
      if (seenStudentIds.has(st.id)) continue;
      seenStudentIds.add(st.id);
      parentKeys.add(getMorningParentKey(st, targetRecipient));
    }
  }
  const sendableKeys = [...parentKeys].filter((k) => !k.startsWith('none:'));
  if (sendableKeys.length === 0) return true;
  return sendableKeys.every((k) => Boolean(sentForDate[k]));
}

