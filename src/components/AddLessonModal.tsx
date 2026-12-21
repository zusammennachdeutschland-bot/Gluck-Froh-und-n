import React, { useState, useEffect, useRef } from 'react';
import { getFreePeriodsForDate, getBookableSlots, formatTimeDisplay, formatLocalDate, parseLocalDate } from '../utils/timeUtils';
import { checkOverlapIncludingSameGroup, filterSelectableGroups, isSelectableGroup } from '../utils/lessonUtils';
import { getLessonsForDate } from '../utils/dailyLessonUtils';
import { useApp } from '../context/AppContext';
import { storage } from '../services/storageService';
import { PREDEFINED_GRADES } from '../data/initialData';
import { GradeLevel, LessonType } from '../types';
import { resolveDefaultGrade } from '../utils/lessonUtils';
import { X, Calendar, Clock, AlertTriangle, Sparkles, Check, Video, MapPin, Repeat, ExternalLink, Plus } from 'lucide-react';

interface AddLessonModalProps {
  onClose: () => void;
}

// Round22: variant tokens equal canonical; boolean money/count is
// never 1 (EGP or session), grouped-string money/count reads;
// archived (any spelling) = doesn't exist.
const TOK35: Record<string, string> = { 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', canceled: 'cancelled' };
const normTok22 = (v: unknown): string => { const t = typeof v === 'string' ? v.trim().toLowerCase() : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
const boolish22 = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
const money22 = (v: unknown): number => {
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
const stamp22 = (v: unknown): boolean => (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== '' && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
// R32: isDeleted/deletedAt/archivedAt/Arabic-status tombstones were
// live here; deleted:'false' stays live (boolish, never truthiness).
const isGone22 = (x: any): boolean => !!x
  && (boolish22(x.deleted) || boolish22(x.isDeleted) || stamp22(x.deletedAt) || stamp22(x.archivedAt)
    || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normTok22(x.status))
    || boolish22(x.archived) || boolish22(x.isArchived));
export function resolveAddLessonAmountDue(group: any): number {
  if (!group) return 0;
  const cycleTok = (v: unknown): string => normTok22(v).replace(/[\s-]+/g, '_'); // R32 'Per-Lesson'
  const perLesson = ['per_lesson', 'per_session'].includes(cycleTok(group.paymentCycle))
    || ['per_lesson', 'per_session'].includes(cycleTok(group.paymentModel));
  if (perLesson) return Math.max(0, money22(group.pricePerSession));
  const countRaw = Math.floor(money22(group.sessionCount));
  const count = countRaw > 0 ? countRaw : 4;
  return Math.round(Math.max(0, money22(group.monthlyPackagePrice)) / count);
}

export const AddLessonModal: React.FC<AddLessonModalProps> = ({ onClose }) => {
  const { groups, students, lessons, profile, addLesson, t, _t, groupWeeklySessions, getFullLessonsSnapshot } = useApp();

  const todayStr = formatLocalDate();

  // Review18 #14: archived/deleted groups are never selectable here.
  const selectableGroups = filterSelectableGroups(groups);
  const [groupId, setGroupId] = useState(selectableGroups[0]?.id || '');
  const [studentId, setStudentId] = useState('');
  const [date, setDate] = useState(todayStr);
  const [time, setTime] = useState('17:00');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [type, setType] = useState<LessonType>('online');
  const [grade, setGrade] = useState<GradeLevel>(() => selectableGroups[0]?.grade || resolveDefaultGrade(selectableGroups, profile.defaultGrade));
  const [recordingLink, setRecordingLink] = useState('');
  const [recordingLink2, setRecordingLink2] = useState('');
  const [showRecordingLink2, setShowRecordingLink2] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  
  // Weekly Recurring States (Default: True)
  const [isWeeklyRecurring, setIsWeeklyRecurring] = useState(true);
  const [repeatWeeks, setRepeatWeeks] = useState(4);

  const selectedGroup = selectableGroups.find(g => g.id === groupId);
  const groupStudents = students.filter(s => s.groupId === groupId && !isGone22(s));

  // CONFLICT DETECTION ALGORITHM:
  // Check if chosen date + time overlaps with any existing lesson.
  // Pass9 #2: including-same-group — adding 17:30 over the SAME
  // group's 17:00-18:00 lesson is a real double-booking (plain
  // checkOverlap exempted same-group pairs; only the exact same
  // slot stays exempt inside the including variant).
  const findConflict = (checkTime: string): { conflictingLesson: typeof lessons[0]; conflictDate: string } | null => {
    // S8-69: stored lessons PLUS the projected weekly-schedule lessons
    // for that date — a slot that only exists as a projection still
    // conflicts. getLessonsForDate already drops deleted/cancelled.
    const lessonsOn = (dateStr: string) =>
      getLessonsForDate(dateStr, getFullLessonsSnapshot(), groups, groupWeeklySessions, {
        defaultZoomLink: profile.defaultZoomLink,
        // CROSS165-X1: phantom lessons must not block the slot.
        students,
      });
    const rec = normTok22(selectedGroup?.scheduleRecurrence) || 'weekly';
    const weekStep = rec === 'weekly' ? 1 : 2;
    if (isWeeklyRecurring) {
      for (let i = 0; i < repeatWeeks; i++) {
        // Review21: parse as a local calendar date — new Date(iso)
        // is UTC midnight and shifts the weekday west of Cairo.
        const d = parseLocalDate(date);
        d.setDate(d.getDate() + (i * 7 * weekStep));
        const dateStr = formatLocalDate(d);
        const dummyLesson = { 
          id: 'dummy', 
          date: dateStr, 
          time: checkTime, 
          durationMinutes,
          groupId,
          scheduleRecurrence: rec
        };
        const found = lessonsOn(dateStr).find(l => normTok22(l.status) !== 'cancelled' && !isGone22(l) && checkOverlapIncludingSameGroup(dummyLesson, l));
        if (found) return { conflictingLesson: found, conflictDate: dateStr };
      }
      return null;
    } else {
      const dummyLesson = { 
        id: 'dummy', 
        date, 
        time: checkTime, 
        durationMinutes,
        groupId,
        scheduleRecurrence: rec
      };
      const found = lessonsOn(date).find(l => normTok22(l.status) !== 'cancelled' && !isGone22(l) && checkOverlapIncludingSameGroup(dummyLesson, l));
      return found ? { conflictingLesson: found, conflictDate: date } : null;
    }
  };

  const conflictInfo = findConflict(time);
  const hasConflict = !!conflictInfo;

  // SUGGEST AVAILABLE SLOTS based on Working Hours & existing schedule
  const availableSlots = React.useMemo(() => {
    if (!profile.weeklyWorkingHours) return [];
    // Review16 #46: suggested free times must see projected recurring
    // lessons too (same source as conflict detection above) — passing
    // only materialized `lessons` suggested slots already taken by a
    // group's weekly projection.
    const lessonsOnDate = getLessonsForDate(date, getFullLessonsSnapshot(), groups, groupWeeklySessions, {
      defaultZoomLink: profile.defaultZoomLink,
      students,
    });
    const freePeriods = getFreePeriodsForDate(date, lessonsOnDate, groups, profile.weeklyWorkingHours, profile);
    const bookable = getBookableSlots(freePeriods, durationMinutes);
    return bookable.map(b => b.start);
  }, [date, lessons, groups, students, profile.weeklyWorkingHours, profile, durationMinutes, groupWeeklySessions, getFullLessonsSnapshot]);

  // Review16 #20: the save effect below must not run before the async
  // draft load finishes — it overwrote the stored draft with the form
  // defaults on mount, so the load then read the defaults back and the
  // draft was never restored.
  const draftLoadedRef = useRef(false);

  // Load draft on mount
  useEffect(() => {
    let cancelled = false;
    async function loadDraft() {
      const draft = await storage.getItem<any>('dl_draft_add_lesson').catch(() => null);
      if (cancelled) return;
      if (draft) {
        // Review18 #14: a draft naming an archived/deleted group must
        // not resurrect it as the selection.
        const draftGroupSelectable =
          draft.groupId && isSelectableGroup(groups.find(g => g.id === draft.groupId));
        if (draftGroupSelectable) setGroupId(draft.groupId);
        // Review16 #19: only restore a student who belongs to the
        // draft's group — a stale pairing must not ride along.
        // Review18 #14: nor a student of a rejected archived/deleted
        // draft group (the selection stays on the default group).
        if (draft.studentId) {
          const draftStudent = students.find(s => s.id === draft.studentId);
          const effectiveDraftGroupId = draftGroupSelectable ? draft.groupId : groupId;
          // Review21: an archived/deleted student does not exist —
          // a stale draft must not re-attach them to a new lesson.
          if (draftStudent && !isGone22(draftStudent)
            && draftStudent.groupId === effectiveDraftGroupId) {
            setStudentId(draft.studentId);
          }
        }
        if (draft.date) setDate(draft.date);
        if (draft.time) setTime(draft.time);
        if (draft.durationMinutes) setDurationMinutes(draft.durationMinutes);
        if (draft.type) setType(draft.type);
        if (draft.grade) setGrade(draft.grade);
        if (draft.recordingLink) setRecordingLink(draft.recordingLink);
        if (draft.recordingLink2) {
          setRecordingLink2(draft.recordingLink2);
          setShowRecordingLink2(true);
        }
        if (typeof draft.isWeeklyRecurring === 'boolean') setIsWeeklyRecurring(draft.isWeeklyRecurring);
        if (draft.repeatWeeks) setRepeatWeeks(draft.repeatWeeks);
      }
      draftLoadedRef.current = true;
    }
    loadDraft();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save draft on changes (only after the stored draft was read, #20)
  useEffect(() => {
    if (!draftLoadedRef.current) return;
    storage.setItem('dl_draft_add_lesson', {
      groupId, studentId, date, time, durationMinutes, type, grade, isWeeklyRecurring, repeatWeeks, recordingLink, recordingLink2
    });
  }, [groupId, studentId, date, time, durationMinutes, type, grade, isWeeklyRecurring, repeatWeeks, recordingLink, recordingLink2]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupId || !selectedGroup) {
      setFormError(_t('مفيش مجموعات أصلاً — اعمل مجموعة الأول وبعدين ضيف الحصة.', 'No groups yet — create a group first, then add the lesson.', 'Keine Gruppen vorhanden — bitte zuerst eine Gruppe erstellen.'));
      return;
    }
    if (hasConflict) return;
    setFormError(null);

    // Review16 #19: never attach a student from another group.
    const targetStudent = students.find(s => s.id === studentId && s.groupId === groupId
      && !isGone22(s));

    addLesson({
      groupId,
      groupName: selectedGroup?.name || 'Deutsch Gruppe',
      studentId: targetStudent?.id || undefined,
      studentName: targetStudent?.name || undefined,
      title: targetStudent?.name || selectedGroup?.name || 'Deutsch Lektion',
      date,
      time,
      durationMinutes: Number(durationMinutes),
      type,
      grade: selectedGroup?.grade || grade,
      status: 'scheduled',
      paymentStatus: type === 'offline' ? undefined : 'pending',
      amountDue: resolveAddLessonAmountDue(selectedGroup),
      amountPaid: 0,
      recordingLink: recordingLink.trim() || undefined,
      recordingLink2: recordingLink2.trim() || undefined,
    }, isWeeklyRecurring ? Number(repeatWeeks) : 1);

    storage.removeItem('dl_draft_add_lesson');
    /* confetti removed */
    onClose();
  };

  return (
    <div 
      onClick={onClose} 
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center pt-[max(24px,env(safe-area-inset-top,24px))] overflow-y-auto p-0 sm:p-4 pb-0"
    >
      <div role="dialog" aria-modal="true" aria-label={t('schedule_lesson_title')} 
        onClick={(e) => e.stopPropagation()} 
        className="bg-surface border border-surface-border rounded-t-[28px] sm:rounded-xl pb-safe-bottom sm:pb-0 mb-0 max-h-[calc(100dvh-max(24px,env(safe-area-inset-top,24px)))] overflow-y-auto overscroll-contain w-full max-w-md shadow-xl overflow-x-hidden animate-scale-up font-sans"
      >
        <div data-sheet-handle className="w-10 h-1 bg-slate-200 dark:bg-slate-800 rounded-full mx-auto mt-2 mb-1 sm:hidden shrink-0" />
        {/* Header */}
        <div className="bg-surface-hover/30 border-b border-surface-border px-3.5 py-2.5 sm:p-3.5 text-text-main flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-primary-soft rounded-lg">
              <Calendar className="w-4 h-4 text-primary" />
            </div>
            <h2 className="text-xs sm:text-sm font-black">{t('schedule_lesson_title')}</h2>
          </div>
          <button onClick={onClose} aria-label={t('close')} className="min-w-11 min-h-11 flex items-center justify-center hover:bg-primary-soft rounded-lg transition-colors cursor-pointer shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-3.5 space-y-2.5 max-h-[75vh] overflow-y-auto">
          {formError && (
            <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl p-3 text-xs font-bold text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}
          {/* Select Group */}
          <div className="space-y-0.5">
            <label htmlFor="fld-addlessonmodal-1" className="text-xs font-bold text-text-main">
              {_t('المجموعة / الكورس *', 'Group / Course *', 'Gruppe / Kurs *')}
            </label>
            <select id="fld-addlessonmodal-1"
              value={groupId}
              onChange={(e) => {
                setGroupId(e.target.value);
                // Review16 #19: the picked student belongs to the old
                // group — clear it unless they are in the new group too.
                setStudentId((prev) => {
                  const prevStudent = students.find(s => s.id === prev);
                  return prevStudent && prevStudent.groupId === e.target.value ? prev : '';
                });
                const g = selectableGroups.find(item => item.id === e.target.value);
                if (g) {
                  setType(g.type);
                  setGrade(g.grade);
                  if (g.lessonDurationMinutes) setDurationMinutes(g.lessonDurationMinutes);
                }
              }}
              className="w-full px-3 min-h-11 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-lg text-xs font-semibold focus:outline-none truncate"
            >
              {selectableGroups.map(g => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.grade} • {(g.type || '').toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          {/* Individual Student (Optional if group lesson) */}
          <div className="space-y-0.5">
            <label htmlFor="fld-addlessonmodal-2" className="text-xs font-bold text-text-main">
              {_t('طالب محدد (اختياري)', 'Individual Student (Optional)', 'Einzelner Schüler (Optional)')}
            </label>
            <select id="fld-addlessonmodal-2"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="w-full px-3 min-h-11 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-lg text-xs font-semibold focus:outline-none truncate"
            >
              <option value="">{_t(`-- المجموعة كلها (${selectedGroup?.name}) --`, `-- Whole group (${selectedGroup?.name}) --`, `-- Gesamte Gruppe (${selectedGroup?.name}) --`)}</option>
              {groupStudents.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-0.5">
              <label htmlFor="fld-addlessonmodal-3" className="text-xs font-bold text-text-main">{_t('تاريخ البدء', 'Start Date', 'Startdatum')}</label>
              <input id="fld-addlessonmodal-3"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-2.5 min-h-11 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-lg text-xs font-mono font-bold"
              />
            </div>

            <div className="space-y-0.5">
              <label htmlFor="fld-addlessonmodal-4" className="text-xs font-bold text-text-main">{_t('الوقت', 'Time', 'Uhrzeit')}</label>
              <input id="fld-addlessonmodal-4"
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full px-2.5 min-h-11 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-lg text-xs font-mono font-bold"
              />
            </div>
          </div>

          {/* WEEKLY RECURRING PANEL */}
          <div className="p-2.5 bg-primary-soft dark:bg-primary-soft border border-primary-border dark:border-primary-border rounded-lg space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-primary dark:text-primary flex items-center gap-1.5">
                <Repeat className="w-3.5 h-3.5 text-primary dark:text-primary" />
                <span>{_t('تكرار أسبوعي', 'Repeat Weekly', 'Wöchentlich Wiederholen')}</span>
              </span>

              <label className="flex items-center gap-1.5 cursor-pointer text-xs font-bold text-primary dark:text-primary min-h-11 px-1">
                <input
                  type="checkbox"
                  checked={isWeeklyRecurring}
                  onChange={(e) => setIsWeeklyRecurring(e.target.checked)}
                  className="rounded text-primary focus:ring-primary w-5 h-5 shrink-0"
                />
                <span>{_t('مفعّل', 'Active', 'Aktiv')}</span>
              </label>
            </div>

            {isWeeklyRecurring && (
              <div className="space-y-1 pt-0.5">
                <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 block">
                  {_t('عدد الأسابيع:', 'Number of weeks:', 'Anzahl der Wochen:')}
                </label>
                <div className="grid grid-cols-3 gap-1">
                  {[4, 8, 12].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setRepeatWeeks(num)}
                      className={`min-h-11 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                        repeatWeeks === num
                          ? 'bg-primary text-white shadow-2xs'
                          : 'bg-surface dark:bg-slate-800 text-text-main border border-surface-border dark:border-surface-border-soft'
                      }`}
                    >
                      {_t(`${num} أسابيع`, `${num} weeks`, `${num} W`)}
                    </button>
                  ))}
                </div>
                <p className="text-[9.5px] text-primary dark:text-primary font-semibold italic mt-0.5 break-words leading-relaxed">
                  ✓ {_t(`كل ${parseLocalDate(date).toLocaleDateString('ar-EG', { weekday: 'long' })} الساعة ${time}`, `Every ${parseLocalDate(date).toLocaleDateString('en-GB', { weekday: 'long' })} at ${time}`, `Jeden ${parseLocalDate(date).toLocaleDateString('de-DE', { weekday: 'short' })} um ${time} Uhr.`)}
                </p>
              </div>
            )}
          </div>

          {/* CONFLICT DETECTION WARNING */}
          {hasConflict && conflictInfo && (
            <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl p-3 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-black">
                  {_t('تنبيه: يوجد تعارض في هذا الموعد!', 'Alert: Time conflict detected!', 'Achtung: Terminkonflikt erkannt!')}
                </p>
                <p className="text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                  {_t('يتعارض مع حصة:', 'Conflicts with session:', 'Kollidiert mit:')}{' '}
                  <strong className="font-bold underline">
                    {conflictInfo.conflictingLesson.studentName || conflictInfo.conflictingLesson.groupName || conflictInfo.conflictingLesson.title}
                  </strong>{' '}
                  ({conflictInfo.conflictingLesson.time}) {isWeeklyRecurring && conflictInfo.conflictDate !== date ? `[${conflictInfo.conflictDate}]` : ''}
                </p>
              </div>
            </div>
          )}

          {/* SUGGESTED TIME SLOTS */}
          <div className="space-y-1">
            <label className="text-xs font-bold text-text-main flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-primary" />
              <span>{_t('الأوقات الفاضية:', 'Free time slots:', 'Freie Zeitfenster:')}</span>
            </label>
            <div className="flex flex-wrap gap-1">
              {availableSlots.map(slot => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setTime(slot)}
                  className={`px-2.5 min-h-11 rounded-md text-[11px] font-mono font-bold border transition-all cursor-pointer ${
                    time === slot
                      ? 'bg-primary text-white border-primary shadow-2xs'
                      : 'bg-surface-hover text-text-main hover:bg-surface border-surface-border'
                  }`}
                >
                  {formatTimeDisplay(slot, profile.language || 'de')}
                </button>
              ))}
            </div>
          </div>

          {/* Type selector */}
          <div className="space-y-1">
            <label className="text-xs font-bold text-text-main">{_t('نوع الحصة', 'Lesson Type', 'Unterrichtsart')}</label>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setType('online')}
                className={`min-h-11 rounded-lg font-bold border ${
                  type === 'online' ? 'bg-primary text-white' : 'bg-background text-slate-700'
                }`}
              >
                Online
              </button>
              <button
                type="button"
                onClick={() => setType('offline')}
                className={`min-h-11 rounded-lg font-bold border ${
                  type === 'offline' ? 'bg-primary text-white' : 'bg-background text-slate-700'
                }`}
              >
                Offline
              </button>
            </div>
          </div>

          {/* Optional Session Recording Links */}
          <div className="space-y-2 bg-surface p-2.5 sm:p-3 rounded-xl border border-surface-border">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-1.5">
                <Video className="w-3.5 h-3.5 text-primary" />
                <span className="text-xs font-bold text-text-main">
                  {_t('روابط تسجيل الحصة (اختياري)', 'Session Recordings (Optional)', 'Lektionsaufnahmen (Optional)')}
                </span>
              </div>

              {/* Open Grain Button */}
              <a
                href="https://grain.com/app/meetings"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 min-h-11 rounded-md text-[10px] font-black bg-purple-50 hover:bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:hover:bg-purple-900/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60 transition-all shadow-2xs active:scale-95 cursor-pointer"
                title="Open Grain Meetings"
              >
                <ExternalLink className="w-2.5 h-2.5 text-purple-600 dark:text-purple-400" />
                <span>Open Grain</span>
              </a>
            </div>

            {/* Part 1 */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-bold text-text-muted">
                <span>{_t('التسجيل الأول (الجزء 1)', 'Recording 1 (Part 1)', 'Aufnahme 1 (Teil 1)')}</span>
                {!showRecordingLink2 && !recordingLink2 && (
                  <button
                    type="button"
                    onClick={() => setShowRecordingLink2(true)}
                    className="text-[10px] font-bold text-primary hover:underline flex items-center gap-0.5 cursor-pointer min-h-11 px-1"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    <span>{_t('+ إضافة جزء ثانٍ', '+ Add Part 2', '+ Teil 2 hinzufügen')}</span>
                  </button>
                )}
              </div>
              <input
                type="url"
                value={recordingLink}
                onChange={(e) => setRecordingLink(e.target.value)}
                className="w-full px-2.5 min-h-11 bg-surface-hover hover:bg-surface focus:bg-surface text-text-main border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/50 font-mono text-left"
                placeholder="https://... (Grain, Zoom, Drive)"
                dir="ltr"
              />
            </div>

            {/* Part 2 */}
            {(showRecordingLink2 || recordingLink2.trim()) && (
              <div className="space-y-1 pt-1 border-t border-slate-100 dark:border-surface-border">
                <div className="flex items-center justify-between text-[10px] font-bold text-text-muted">
                  <span>{_t('التسجيل الثاني (الجزء 2)', 'Recording 2 (Part 2)', 'Aufnahme 2 (Teil 2)')}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setRecordingLink2('');
                      setShowRecordingLink2(false);
                    }}
                    className="text-[10px] font-bold text-red-500 hover:underline flex items-center gap-0.5 cursor-pointer min-h-11 px-1"
                  >
                    <X className="w-2.5 h-2.5" />
                    <span>{_t('إلغاء', 'Remove', 'Entfernen')}</span>
                  </button>
                </div>
                <input
                  type="url"
                  value={recordingLink2}
                  onChange={(e) => setRecordingLink2(e.target.value)}
                  className="w-full px-2.5 min-h-11 bg-surface-hover hover:bg-surface focus:bg-surface text-text-main border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/50 font-mono text-left"
                  placeholder="https://... (Grain, Zoom, Drive - Part 2)"
                  dir="ltr"
                />
              </div>
            )}
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={hasConflict}
            className={`w-full font-bold text-xs min-h-11 rounded-lg shadow-2xs transition-all cursor-pointer ${
              hasConflict
                ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                : 'bg-primary hover:bg-primary-hover text-white'
            }`}
          >
            {hasConflict ? _t('حل التعارض', 'Resolve conflict', 'Konflikt beheben') : isWeeklyRecurring ? _t(`حفظ ${repeatWeeks} حصص أسبوعية`, `Save ${repeatWeeks} weekly lessons`, `${repeatWeeks} wöchentliche Lektionen speichern`) : t('save_lesson_btn')}
          </button>
        </form>
      </div>
    </div>
  );
};
