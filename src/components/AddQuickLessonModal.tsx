import React, { useState, useEffect } from 'react';
import { checkOverlap } from '../utils/lessonUtils';
import { getLessonsForDate } from '../utils/dailyLessonUtils';
import { useApp } from '../context/AppContext';
import { formatLocalDate, getNearestHourTime } from '../utils/timeUtils';
import { PREDEFINED_GRADES, COURSE_LEVELS, SCHOOL_GRADES } from '../data/initialData';
import { GradeLevel, LessonType, PaymentStatus } from '../types';
import { X, Calendar, Clock, Zap, Video, MapPin, DollarSign, User, Phone, FileText, AlertTriangle } from 'lucide-react';

interface AddQuickLessonModalProps {
  onClose: () => void;
}


/**
 * Review18 #39: the paid amount that matches the chosen status.
 * 'partial' used to have NO amount field: picking it directly saved
 * paid=0, and switching paid -> partial saved the full amount. Now
 * partial carries the teacher-entered amount and is only valid
 * strictly between 0 and the amount due (never an invented figure).
 */
// Round22: variant status equals canonical; boolean money is 0
// (never an invented 1 EGP), grouped-string money reads.
const TOK35: Record<string, string> = { 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', canceled: 'cancelled' };
const normTok22 = (v: unknown): string => { const t = typeof v === 'string' ? v.trim().toLowerCase() : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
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
const boolish22 = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
const stamp22 = (v: unknown): boolean => (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== '' && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
// R32: raw .deleted hid live deleted:'false' rows, missed variants.
const isGone22 = (x: any): boolean => !!x
  && (boolish22(x.deleted) || boolish22(x.isDeleted) || stamp22(x.deletedAt) || stamp22(x.archivedAt)
    || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normTok22(x.status))
    || boolish22(x.archived) || boolish22(x.isArchived));
export function resolveQuickLessonPayment(
  status: PaymentStatus,
  amountDue: number,
  amountPaid: number
): { amountPaid: number; valid: boolean } {
  const due = Math.max(0, money22(amountDue));
  const paid = Math.max(0, money22(amountPaid));
  const st = normTok22(status);
  if (st === 'paid') return { amountPaid: due, valid: true };
  if (st === 'partial') {
    return { amountPaid: paid, valid: paid > 0 && paid < due };
  }
  return { amountPaid: 0, valid: true };
}

export const AddQuickLessonModal: React.FC<AddQuickLessonModalProps> = ({ onClose }) => {
  const { addQuickLesson, profile, groups, students, groupWeeklySessions, getFullLessonsSnapshot, t, _t } = useApp();

  const todayStr = formatLocalDate();

  const [studentName, setStudentName] = useState('');
  const [quickStudentPhone, setQuickStudentPhone] = useState('');
  const [quickParentPhone, setQuickParentPhone] = useState('');
  const [date, setDate] = useState(todayStr);
  const [time, setTime] = useState(() => getNearestHourTime());
  const [type, setType] = useState<LessonType>('online');
  // Review21: never invent a price — 0 = no fee recorded yet.
  const [amountDue, setAmountDue] = useState(0);
  const [amountPaid, setAmountPaid] = useState(0);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('pending');
  const [quickNotes, setQuickNotes] = useState('');

  // Sync paid amount if amountDue changes while status is paid
  useEffect(() => {
    if (paymentStatus === 'paid') {
      setAmountPaid(amountDue);
    }
  }, [amountDue, paymentStatus]);

  const [grade, setGrade] = useState<GradeLevel>('Grade 9');
  const [locationAddress, setLocationAddress] = useState(profile.defaultLocation || '');
  const [meetingLink, setMeetingLink] = useState(profile.defaultZoomLink || '');

  
  const findConflict = (checkTime: string) => {
    const dummyLesson = { id: 'dummy', date, time: checkTime, durationMinutes: 60 };
    // Review18 #13: stored lessons PLUS projected weekly-schedule
    // lessons for that date (same source as AddLessonModal) — a slot
    // that only exists as a projection still conflicts, and deleted /
    // cancelled lessons never do (getLessonsForDate drops them;
    // checkOverlap also refuses deleted rows).
    const lessonsOnDate = getLessonsForDate(date, getFullLessonsSnapshot(), groups, groupWeeklySessions, {
      defaultZoomLink: profile.defaultZoomLink,
      // CROSS165-X1: phantom lessons must not block the slot.
      students,
    });
    return lessonsOnDate.find(l => normTok22(l.status) !== 'cancelled' && !isGone22(l) && checkOverlap(dummyLesson, l)); // R32
  };
  const conflictingLesson = findConflict(time);
  const hasConflict = !!conflictingLesson;

  const resolvedPayment = resolveQuickLessonPayment(paymentStatus, amountDue, amountPaid);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName.trim() || hasConflict || !resolvedPayment.valid) return;

    addQuickLesson({
      studentName: studentName.trim(),
      quickStudentPhone: quickStudentPhone.trim(),
      quickParentPhone: quickParentPhone.trim(),
      date,
      time,
      type,
      grade,
      amountDue: Math.max(0, money22(amountDue)),
      amountPaid: resolvedPayment.amountPaid,
      paymentStatus,
      durationMinutes: 60,
      status: 'scheduled',
      title: `⚡ Quick Lesson: ${studentName.trim()}`,
      quickNotes: quickNotes.trim(),
      locationAddress: type === 'offline' ? locationAddress : undefined,
      meetingLink: type === 'online' ? meetingLink : undefined,
    });

    onClose();
  };

  return (
    <div 
      onClick={onClose} 
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center pt-[max(24px,env(safe-area-inset-top,24px))] overflow-y-auto font-sans p-0 sm:p-4 pb-0"
    >
      <div role="dialog" aria-modal="true" aria-label={t('quick_lesson_modal_title')} 
        onClick={(e) => e.stopPropagation()} 
        className="bg-surface border border-surface-border rounded-t-[28px] sm:rounded-xl pb-safe-bottom sm:pb-0 mb-0 max-h-[calc(100dvh-max(24px,env(safe-area-inset-top,24px)))] overflow-y-auto overscroll-contain w-full max-w-md shadow-2xl overflow-x-hidden animate-scale-up"
      >
        <div data-sheet-handle className="w-12 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full mx-auto mt-2.5 mb-1 sm:hidden shrink-0" />
        {/* Header */}
        <div className="bg-surface border-b border-slate-100 dark:border-surface-border px-3.5 py-2.5 sm:p-4 flex items-center justify-between text-text-main shrink-0">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="p-1.5 sm:p-2 bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary rounded-lg border border-primary-border dark:border-primary-border shrink-0">
              <Zap className="w-4 h-4 text-primary dark:text-primary" />
            </div>
            <h2 className="text-xs sm:text-sm font-black text-text-main">{t('quick_lesson_modal_title')}</h2>
          </div>
          <button onClick={onClose} aria-label="Close" className="min-w-11 min-h-11 flex items-center justify-center shrink-0 text-text-muted/70 hover:text-slate-600 dark:hover:text-primary hover:bg-background dark:hover:bg-slate-800 rounded-lg transition-all cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-3.5 sm:p-5 space-y-3 sm:space-y-3.5 max-h-[78vh] overflow-y-auto">
          {/* Required: Student Name */}
          <div className="space-y-1">
            <label htmlFor="fld-addquicklessonmodal-1" className="text-xs font-bold text-text-main flex items-center gap-1">
              <User className="w-3.5 h-3.5 text-primary" />
              <span>{t('students_student_name')} *</span>
            </label>
            <input id="fld-addquicklessonmodal-1"
              type="text"
              required
              placeholder="e.g. Karim Ahmed"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              className="w-full bg-surface-hover text-text-main text-xs font-bold p-2.5 min-h-11 rounded-lg border border-surface-border/80 dark:border-surface-border-soft/80 focus:bg-surface dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/10 focus:border-primary-border transition-colors"
            />
          </div>

          {/* Optional Phones */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label htmlFor="fld-addquicklessonmodal-2" className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                <Phone className="w-3 h-3 text-text-muted/70" /> {t('students_student_phone')}
              </label>
              <input id="fld-addquicklessonmodal-2"
                type="tel"
                placeholder="+20 100 123 4567"
                value={quickStudentPhone}
                onChange={(e) => setQuickStudentPhone(e.target.value)}
                className="w-full bg-surface-hover text-text-main text-xs font-mono p-2 min-h-11 rounded-lg border border-surface-border/80 dark:border-surface-border-soft/80 focus:bg-surface dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/10 focus:border-primary-border transition-colors"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="fld-addquicklessonmodal-3" className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                <Phone className="w-3 h-3 text-text-muted/70" /> {t('students_parent_phone')}
              </label>
              <input id="fld-addquicklessonmodal-3"
                type="tel"
                placeholder="+20 101 987 6543"
                value={quickParentPhone}
                onChange={(e) => setQuickParentPhone(e.target.value)}
                className="w-full bg-surface-hover text-text-main text-xs font-mono p-2 min-h-11 rounded-lg border border-surface-border/80 dark:border-surface-border-soft/80 focus:bg-surface dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/10 focus:border-primary-border transition-colors"
              />
            </div>
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label htmlFor="fld-addquicklessonmodal-4" className="text-xs font-bold text-text-main flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-text-muted/70" /> {t('date')} *
              </label>
              <input id="fld-addquicklessonmodal-4"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-surface-hover text-text-main text-xs font-mono font-bold p-2 min-h-11 rounded-lg border border-surface-border/80 dark:border-surface-border-soft/80 focus:bg-surface dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/10 focus:border-primary-border transition-colors"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="fld-addquicklessonmodal-5" className="text-xs font-bold text-text-main flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-text-muted/70" /> {t('time')} *
              </label>
              <input id="fld-addquicklessonmodal-5"
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full bg-surface-hover text-text-main text-xs font-mono font-bold p-2 min-h-11 rounded-lg border border-surface-border/80 dark:border-surface-border-soft/80 focus:bg-surface dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/10 focus:border-primary-border transition-colors"
              />
            </div>
          </div>

          {/* CONFLICT DETECTION WARNING */}
          {hasConflict && conflictingLesson && (
            <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl p-3 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-black">
                  {_t('تنبيه: يوجد تعارض في هذا الموعد!', 'Alert: Schedule conflict detected!', 'Achtung: Terminkonflikt erkannt!')}
                </p>
                <p className="text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                  {_t('يتعارض مع حصة:', 'Conflicts with session:', 'Kollidiert mit:')}{' '}
                  <strong className="font-bold underline">
                    {conflictingLesson.studentName || conflictingLesson.groupName || conflictingLesson.title}
                  </strong>{' '}
                  ({conflictingLesson.time})
                </p>
              </div>
            </div>
          )}

          {/* Type Switcher */}
          <div className="space-y-1">
            <label className="text-xs font-bold text-text-main">{t('next_action_online')} / {t('next_action_offline')} *</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setType('online')}
                className={`min-h-11 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer border ${
                  type === 'online'
                    ? 'bg-slate-900 border-slate-900 text-white dark:bg-slate-100 dark:border-slate-100 dark:text-slate-900 shadow-2xs'
                    : 'bg-surface-hover border-surface-border/60 dark:border-surface-border-soft/60 text-text-muted hover:bg-slate-100 dark:hover:bg-slate-750'
                }`}
              >
                <Video className="w-3.5 h-3.5" /> {t('next_action_online')}
              </button>

              <button
                type="button"
                onClick={() => setType('offline')}
                className={`min-h-11 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer border ${
                  type === 'offline'
                    ? 'bg-slate-900 border-slate-900 text-white dark:bg-slate-100 dark:border-slate-100 dark:text-slate-900 shadow-2xs'
                    : 'bg-surface-hover border-surface-border/60 dark:border-surface-border-soft/60 text-text-muted hover:bg-slate-100 dark:hover:bg-slate-750'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" /> {t('next_action_offline')}
              </button>
            </div>
          </div>

          {/* Fee & Payment Status */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label htmlFor="fld-addquicklessonmodal-6" className="text-xs font-bold text-text-main flex items-center gap-1">
                <DollarSign className="w-3.5 h-3.5 text-primary" /> ({profile.currency}) *
              </label>
              <input id="fld-addquicklessonmodal-6"
                type="number"
                required
                min="0"
                value={amountDue}
                onChange={(e) => setAmountDue(Number(e.target.value))}
                className="w-full bg-surface-hover text-text-main text-xs font-mono font-bold p-2 min-h-11 rounded-lg border border-surface-border/80 dark:border-surface-border-soft/80 focus:bg-surface dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/10 focus:border-primary-border transition-colors"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="fld-addquicklessonmodal-7" className="text-xs font-bold text-text-main">{t('status')}</label>
              <select id="fld-addquicklessonmodal-7"
                value={paymentStatus}
                onChange={(e) => {
                  const val = e.target.value as PaymentStatus;
                  setPaymentStatus(val);
                  if (val === 'paid') setAmountPaid(amountDue);
                  else if (val === 'pending') setAmountPaid(0);
                }}
                className="w-full bg-surface-hover text-text-main text-xs font-bold p-2 min-h-11 rounded-lg border border-surface-border/80 dark:border-surface-border-soft/80 focus:bg-surface dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/10 focus:border-primary-border transition-colors cursor-pointer"
              >
                <option value="pending">{t('status_pending')}</option>
                <option value="paid">{t('payments_paid')}</option>
                <option value="partial">{t('payments_partial')}</option>
              </select>
            </div>
          </div>

          {/* Review18 #39: partial payment needs its paid-amount field. */}
          {paymentStatus === 'partial' && (
            <div className="space-y-1">
              <label htmlFor="fld-addquicklessonmodal-8" className="text-xs font-bold text-text-main flex items-center gap-1">
                <DollarSign className="w-3.5 h-3.5 text-primary" />
                {_t('المبلغ المدفوع', 'Amount paid', 'Bezahlter Betrag')} ({profile.currency}) *
              </label>
              <input id="fld-addquicklessonmodal-8"
                type="number"
                required
                min="1"
                max={Math.max(0, amountDue - 1)}
                value={amountPaid || ''}
                onChange={(e) => setAmountPaid(Number(e.target.value))}
                className="w-full bg-surface-hover text-text-main text-xs font-mono font-bold p-2 min-h-11 rounded-lg border border-surface-border/80 dark:border-surface-border-soft/80 focus:bg-surface dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/10 focus:border-primary-border transition-colors"
              />
              {!resolvedPayment.valid && (
                <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                  {_t('اكتب مبلغًا مدفوعًا أكبر من صفر وأقل من المبلغ المستحق.', 'Enter a paid amount above 0 and below the amount due.', 'Bezahlten Betrag über 0 und unter dem fälligen Betrag eingeben.')}
                </p>
              )}
            </div>
          )}

          {/* Grade / Course Level (Optional) */}
          <div className="space-y-1">
            <label htmlFor="fld-addquicklessonmodal-9" className="text-xs font-bold text-text-main">{t('students_grade')}</label>
            <select id="fld-addquicklessonmodal-9"
              value={grade}
              onChange={(e) => setGrade(e.target.value as GradeLevel)}
              className="w-full bg-surface-hover text-text-main text-xs font-bold p-2 min-h-11 rounded-lg border border-surface-border/80 dark:border-surface-border-soft/80 focus:bg-surface dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/10 focus:border-primary-border transition-colors cursor-pointer"
            >
              <optgroup label={_t('مستويات الكورسات واللغات (Courses)', 'Course & Language Levels', 'Sprachniveaus')}>
                {COURSE_LEVELS.map(g => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </optgroup>
              <optgroup label={_t('الصفوف المدرسية (School Grades)', 'School Grades', 'Schulklassen')}>
                {SCHOOL_GRADES.map(g => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Notes */}
          <div className="space-y-1">
            <label htmlFor="fld-addquicklessonmodal-10" className="text-xs font-bold text-text-main flex items-center gap-1">
              <FileText className="w-3.5 h-3.5 text-text-muted/70" /> {t('notes')}
            </label>
            <textarea id="fld-addquicklessonmodal-10"
              rows={2}
              placeholder=""
              value={quickNotes}
              onChange={(e) => setQuickNotes(e.target.value)}
              className="w-full bg-surface-hover text-text-main text-xs p-2 rounded-lg border border-surface-border/80 dark:border-surface-border-soft/80 focus:bg-surface dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/10 focus:border-primary-border transition-colors resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={hasConflict || !resolvedPayment.valid}
            className={`w-full text-white font-black text-xs min-h-11 rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer mt-2 border ${
              hasConflict || !resolvedPayment.valid
                ? 'bg-slate-300 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-500 cursor-not-allowed opacity-70' 
                : 'bg-primary border-primary-border hover:bg-primary text-white shadow-sm'
            }`}
          >
            <Zap className="w-3.5 h-3.5 fill-current" />
            <span>{hasConflict ? 'Konflikt beheben (Resolve Conflict)' : t('save')}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
