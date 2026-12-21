import React, { useState } from 'react';
import { Group, GradeLevel, LessonType, PaymentCycle, ScheduleRecurrence } from '../types';
import { PREDEFINED_GRADES, COURSE_LEVELS, SCHOOL_GRADES } from '../data/initialData';
import { useApp } from '../context/AppContext';
import { Video, MapPin, DollarSign, Calendar, Sparkles, Repeat, Check, Info } from 'lucide-react';
import { isGroupPerLesson, resolveDefaultGrade } from '../utils/lessonUtils';
import { getCurrentAlternatingWeek, biweeklyStartsThisWeek } from '../utils/scheduleUtils';
import { detectMeetingLinkPlatform, getGroupOnlinePlatform } from '../utils/groupPlatformUtils';
import { resolveGroupInviteLink } from '../utils/phoneUtils';

export interface GroupFormData {
  name: string;
  grade: GradeLevel;
  type: LessonType;
  paymentCycle: PaymentCycle;
  paymentModel?: 'per_session' | 'package';
  monthlyPackagePrice: number;
  pricePerSession: number;
  sessionCount: number;
  startingSessionNumber: number;
  defaultFinanceAccountId?: string;
  scheduleRecurrence: ScheduleRecurrence;
  scheduleDays: string[];
  scheduleTime: string;
  dayTimes: Record<string, string>;
  zoomLink: string;
  meetLink: string;
  onlinePlatform: 'zoom' | 'meet';
  address: string;
  color: string;
  lessonDurationMinutes: number;
  whatsAppGroupLink: string;
}

interface GroupFormProps {
  initialData?: Partial<Group>;
  onSubmit: (data: GroupFormData) => void;
  isEdit?: boolean;
  children?: React.ReactNode;
  className?: string;
}

// Round22: variant stored tokens seed canonical form state (an
// ' Offline ' group kept its address/link fields straight); boolean
// money/count is never 1, grouped-string money/count reads.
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

export const GroupForm: React.FC<GroupFormProps> = ({ initialData, onSubmit, isEdit, children, className }) => {
  const { profile, language, t, _t, groups } = useApp();

  
  const [name, setName] = useState(initialData?.name || '');
  const [grade, setGrade] = useState<GradeLevel>(initialData?.grade || resolveDefaultGrade(groups, profile.defaultGrade));
  const [type, setType] = useState<LessonType>(normTok22(initialData?.type) === 'offline' ? 'offline' : 'online');
  const isInitialPerLesson = isGroupPerLesson(initialData);
  // Review19 #28: a group stored with paymentCycle '4_lessons' /
  // '8_lessons' / '12_lessons' fell into the per-session branch (the
  // form only knew 'monthly' vs 'per_lesson'), hiding the package
  // price; saving then converted the cycle to monthly while the
  // visible per-session edit never touched the package amount. Every
  // non-per-lesson cycle is a package here — sessionCount (8/12/…)
  // carries the cycle length and the package price stays visible
  // and editable.
  const [paymentCycle, setPaymentCycle] = useState<PaymentCycle>(isInitialPerLesson ? 'per_lesson' : 'monthly');
  const [monthlyPackagePrice, setMonthlyPackagePrice] = useState(Math.max(0, money22(initialData?.monthlyPackagePrice)));
  const initialSessionCount = isInitialPerLesson
    ? 1
    : ((Math.floor(money22(initialData?.sessionCount)) > 1)
        ? Math.floor(money22(initialData?.sessionCount))
        // Review19 #28: cycle length may live only in paymentCycle.
        : normTok22(initialData?.paymentCycle) === '8_lessons' ? 8
        : normTok22(initialData?.paymentCycle) === '12_lessons' ? 12
        : 4);
  const [pricePerSession, setPricePerSession] = useState(money22(initialData?.pricePerSession) > 0 ? money22(initialData?.pricePerSession) : (money22(initialData?.monthlyPackagePrice) > 0 ? Math.round(money22(initialData?.monthlyPackagePrice) / Math.max(1, initialSessionCount)) : 0));
  const [sessionCount, setSessionCount] = useState<number>(initialSessionCount);
  const [startingSessionNumber, setStartingSessionNumber] = useState(Math.floor(money22(initialData?.startingSessionNumber)) > 0 ? Math.floor(money22(initialData?.startingSessionNumber)) : 1);
  const { financeAccounts } = useApp();
  // Review20 money F1: a suspended account cannot be a group's
  // default receiving account — seed only a live one (payment
  // surfaces resolve a suspended default away silently otherwise).
  const [defaultFinanceAccountId, setDefaultFinanceAccountId] = useState(
    (initialData?.defaultFinanceAccountId
      && financeAccounts?.some(a => a.id === initialData.defaultFinanceAccountId && !isGone22(a) && !(a.isActive === false || (a.isActive as any) === 0 || ['false','no','off','n','0'].includes(normTok22(a.isActive)))))
      ? initialData.defaultFinanceAccountId
      : (financeAccounts?.find(a => !isGone22(a) && !(a.isActive === false || (a.isActive as any) === 0 || ['false','no','off','n','0'].includes(normTok22(a.isActive))))?.id || '')
  );
  const [scheduleRecurrence, setScheduleRecurrence] = useState<ScheduleRecurrence>((['weekly', 'biweekly_a', 'biweekly_b'].includes(normTok22(initialData?.scheduleRecurrence)) ? normTok22(initialData?.scheduleRecurrence) : 'weekly') as ScheduleRecurrence);
  const [scheduleDays, setScheduleDays] = useState<string[]>(initialData?.scheduleDays || []);
  const [scheduleTime, setScheduleTime] = useState(initialData?.scheduleTime || '17:00');
  const [dayTimes, setDayTimes] = useState<Record<string, string>>(initialData?.scheduleDayTimes || {});
  // Mismatch (2026-12-10): a Meet link stored in the Zoom field opens as
  // Google Meet with that link shown, not as Zoom ignoring it.
  const [zoomLink, setZoomLink] = useState(
    detectMeetingLinkPlatform(initialData?.meetLink) === 'zoom' && !initialData?.zoomLink
      ? initialData?.meetLink || ''
      : initialData?.zoomLink || profile.defaultZoomLink || ''
  );
  const [meetLink, setMeetLink] = useState(
    detectMeetingLinkPlatform(initialData?.zoomLink) === 'meet' && !initialData?.meetLink
      ? initialData?.zoomLink || ''
      : initialData?.meetLink || profile.defaultMeetLink || ''
  );
  const [onlinePlatform, setOnlinePlatform] = useState<'zoom' | 'meet'>(
    initialData ? getGroupOnlinePlatform(initialData) : 'zoom'
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [noDaysAck, setNoDaysAck] = useState(false);
  const [address, setAddress] = useState(initialData?.address || '');
  const [color, setColor] = useState(initialData?.color || '#3B82F6');
  const [lessonDurationMinutes, setLessonDurationMinutes] = useState(money22(initialData?.lessonDurationMinutes) > 0 ? money22(initialData?.lessonDurationMinutes) : 60);
  const [whatsAppGroupLink, setWhatsAppGroupLink] = useState(initialData?.whatsAppGroupLink || '');

  const toggleScheduleDay = (day: string) => {
    setNoDaysAck(false); // Review21: re-warn if days are removed again
    setScheduleDays(prev => {
      if (prev.includes(day)) {
        return prev.filter(d => d !== day);
      } else {
        if (!dayTimes[day]) {
          setDayTimes(dt => ({ ...dt, [day]: scheduleTime || '17:00' }));
        }
        return [...prev, day];
      }
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError(_t('اكتب اسم المجموعة الأول', 'Please enter the group name first', 'Bitte zuerst den Gruppennamen eingeben'));
      return;
    }

    if (type === 'offline' && !address.trim()) {
      setFormError(t('auto_address_location_is_required'));
      return;
    }

    // Q38: a group with no days saves silently with no lessons — warn first, save only on confirmation.
    if (scheduleDays.length === 0 && !noDaysAck) {
      setFormError(_t(
        '⚠️ المجموعة دي من غير أيام — مش هيتولد لها أي حصص. دوس "حفظ" تاني لو متأكد.',
        '⚠️ This group has no days — no lessons will be generated. Press "Save" again if you are sure.',
        '⚠️ Diese Gruppe hat keine Tage — es werden keine Stunden erstellt. Zum Bestätigen erneut speichern.'
      ));
      setNoDaysAck(true);
      return;
    }
    // Review20 pass2 #3: a non-empty WhatsApp group link must be a real
    // chat.whatsapp.com invite — never save an arbitrary URL as the group.
    if (whatsAppGroupLink.trim() && !resolveGroupInviteLink(whatsAppGroupLink)) {
      setFormError(_t(
        'رابط جروب واتساب غير صالح — لازم يكون رابط دعوة chat.whatsapp.com. لم يُحفظ شيء.',
        'Invalid WhatsApp group link — it must be a chat.whatsapp.com invite link. Nothing was saved.',
        'Ungültiger WhatsApp-Gruppenlink – es muss ein chat.whatsapp.com-Einladungslink sein. Nichts wurde gespeichert.'
      ));
      return;
    }
    // Review21: a negative price/duration typed into the number
    // inputs saved as-is and produced negative debts/lesson ends.
    // CrossB: pricePerSession is submitted in BOTH cycles — a stale
    // negative typed under per-lesson then switched to monthly saved.
    const priceToCheck = paymentCycle === 'per_lesson' ? Number(pricePerSession) : Number(monthlyPackagePrice);
    if (!Number.isFinite(priceToCheck) || priceToCheck < 0 || !Number.isFinite(Number(pricePerSession)) || Number(pricePerSession) < 0 || !Number.isFinite(Number(lessonDurationMinutes)) || Number(lessonDurationMinutes) <= 0) {
      setFormError(_t('السعر ومدة الحصة لازم يكونوا أرقام صحيحة غير سالبة — لم يُحفظ شيء.', 'Price and lesson duration must be valid non-negative numbers — nothing was saved.', 'Preis und Dauer müssen gültige, nicht negative Zahlen sein — nichts gespeichert.'));
      return;
    }
    setFormError(null);

    const isPerLesson = paymentCycle === 'per_lesson';
    // DiscoveryA: fractional/huge counts (2.5 sessions, 9999) saved
    // as-is and broke cycle numbering/due math downstream.
    const effectiveSessionCount = isPerLesson ? 1
      : Math.min(100, Math.max(2, Math.floor(Number(sessionCount)) || 4));
    // Review21: store each permanent link in its own platform field
    // and prune day-times of deselected days (stale entries generated
    // lessons on days the teacher had removed).
    const zoomFieldPlatform = detectMeetingLinkPlatform(zoomLink);
    const meetFieldPlatform = detectMeetingLinkPlatform(meetLink);
    // CrossB: both fields holding the SAME platform means that
    // platform (two Meet links saved as Zoom left no usable link);
    // swapped fields (Meet in Zoom box + Zoom in Meet box) keep the
    // toggle — both platforms are genuinely present.
    const presentPlatforms = new Set([zoomFieldPlatform, meetFieldPlatform].filter(Boolean));
    const effectivePlatform: 'zoom' | 'meet' =
      presentPlatforms.size === 1 ? ([...presentPlatforms][0] as 'zoom' | 'meet') : onlinePlatform;
    const storedZoomLink = zoomFieldPlatform === 'zoom' ? zoomLink.trim()
      : meetFieldPlatform === 'zoom' ? meetLink.trim()
      : zoomFieldPlatform === 'meet' ? '' : zoomLink.trim();
    const storedMeetLink = meetFieldPlatform === 'meet' ? meetLink.trim()
      : zoomFieldPlatform === 'meet' ? zoomLink.trim()
      : meetFieldPlatform === 'zoom' ? '' : meetLink.trim();
    const prunedDayTimes = Object.fromEntries(
      Object.entries(dayTimes).filter(([day]) => scheduleDays.includes(day))
    );
    onSubmit({
      name: name.trim(),
      grade,
      type,
      paymentCycle: isPerLesson ? 'per_lesson' : 'monthly',
      paymentModel: isPerLesson ? 'per_session' : 'package',
      monthlyPackagePrice: isPerLesson ? Number(pricePerSession) : Number(monthlyPackagePrice),
      pricePerSession: Number(pricePerSession),
      sessionCount: effectiveSessionCount,
      // In edit mode the cycle anchor is not an editable form field: submit
      // the group's existing anchor unchanged so a routine save can never
      // silently reset it (the adjuster card owns next-lesson numbering).
      startingSessionNumber: isPerLesson
        ? 1
        : Math.min(effectiveSessionCount, Math.max(1, Math.floor(Number(isEdit ? (initialData?.startingSessionNumber ?? startingSessionNumber) : startingSessionNumber)) || 1)),
      defaultFinanceAccountId,
      scheduleRecurrence,
      scheduleDays,
      scheduleTime,
      dayTimes: prunedDayTimes,
      // Store the permanent link in its own platform's field only.
      zoomLink: storedZoomLink,
      meetLink: storedMeetLink,
      onlinePlatform: effectivePlatform,
      address,
      color,
      lessonDurationMinutes: Math.min(600, Math.max(1, Math.round(Number(lessonDurationMinutes)))),
      whatsAppGroupLink: resolveGroupInviteLink(whatsAppGroupLink)
    });
  };

  return (
    <form id="group-form" onSubmit={handleSubmit} className={className || "p-5 space-y-4 max-h-[75vh] overflow-y-auto"}>
      {formError && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl p-3 text-xs font-bold text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>{formError}</span>
        </div>
      )}
      {/* AI Import Shortcut is rendered outside by parent if needed */}

      {/* Group Name */}
      <div className="space-y-1">
        <label className="text-xs font-bold text-text-main">
          Gruppen Name (Group Name) *
        </label>
        <input
          type="text"
          required
          placeholder="z. B. Deutsch Gruppe A2"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="min-h-[44px] w-full px-3.5 py-2.5 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary"
        />
      </div>

      {/* Group Type Selector (Online / Offline) */}
      <div className="space-y-1">
        <label className="text-xs font-bold text-text-main">
          Unterrichtsform (Lesson Type) *
        </label>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <button
            type="button"
            onClick={() => setType('online')}
            className={`min-h-[44px] py-2.5 rounded-xl font-bold border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              type === 'online'
                ? 'bg-primary text-white border-primary shadow-xs'
                : 'bg-surface-hover text-text-main border-surface-border dark:border-surface-border-soft'
            }`}
          >
            <Video className="w-4 h-4" />
            <span>Online (Zoom / Meet)</span>
          </button>
          <button
            type="button"
            onClick={() => setType('offline')}
            className={`min-h-[44px] py-2.5 rounded-xl font-bold border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              type === 'offline'
                ? 'bg-primary text-white border-primary-border shadow-xs'
                : 'bg-surface-hover text-text-main border-surface-border dark:border-surface-border-soft'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>Offline (Vor Ort)</span>
          </button>
        </div>
      </div>

      {/* Predefined Grade / Course Level */}
      <div className="space-y-1">
        <label className="text-xs font-bold text-text-main">
          {_t('المستوى / الصف الدراسي', 'Grade / Course Level', 'Klassenstufe / Sprachniveau')}
        </label>
        <select
          value={grade}
          onChange={(e) => setGrade(e.target.value as GradeLevel)}
          className="min-h-[44px] w-full px-3.5 py-2.5 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-semibold focus:outline-none"
        >
          <optgroup label="مستويات الكورسات واللغات (Course Levels)">
            {COURSE_LEVELS.map(g => (
              <option key={g} value={g}>
                {g} - {_t(g === 'A1' ? 'A1 (مبتدئ أول)' : g === 'A2' ? 'A2 (مبتدئ متقدم)' : g === 'B1' ? 'B1 (متوسط أول)' : g === 'B2' ? 'B2 (متوسط متقدم)' : g === 'C1' ? 'C1 (متقدم)' : 'C2 (متقن)', g, g)}
              </option>
            ))}
          </optgroup>
          <optgroup label="الصفوف المدرسية (School Grades)">
            {SCHOOL_GRADES.map(g => (
              <option key={g} value={g}>{g}</option>
            ))}
          </optgroup>
        </select>
      </div>

      {/* Payment Model Selector */}
      <div className="space-y-1">
        <label className="text-xs font-bold text-text-main">
          {_t('نظام المحاسبة والدفع *', 'Payment Option *', 'Abrechnungsmodell *')}
        </label>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setPaymentCycle('monthly');
              if (sessionCount <= 1) setSessionCount(4);
            }}
            className={`min-h-[44px] py-2.5 px-2 rounded-xl font-bold border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              paymentCycle === 'monthly'
                ? 'bg-primary text-white border-primary-border shadow-xs'
                : 'bg-surface-hover text-text-main border-surface-border dark:border-surface-border-soft'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>{_t('باقة دورية (شهري)', 'Monthly Package', 'Monatspaket (Monthly)')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPaymentCycle('per_lesson');
              setSessionCount(1);
            }}
            className={`min-h-[44px] py-2.5 px-2 rounded-xl font-bold border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              paymentCycle === 'per_lesson'
                ? 'bg-primary text-white border-primary-border shadow-xs'
                : 'bg-surface-hover text-text-main border-surface-border dark:border-surface-border-soft'
            }`}
          >
            <DollarSign className="w-4 h-4" />
            <span>{_t('محاسبة بالحصة', 'Per Session', 'Pro Sitzung (Per Session)')}</span>
          </button>
        </div>
      </div>

      {/* Group Pricing & Cycle Settings */}
      <div className="space-y-3 bg-surface-hover/80 p-3 rounded-lg border border-surface-border dark:border-surface-border-soft">
        {paymentCycle === 'monthly' ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs font-bold text-text-main">
                Paket Preis ({profile.currency})
              </label>
              <input
                type="number"
                value={monthlyPackagePrice}
                onChange={(e) => setMonthlyPackagePrice(Number(e.target.value))}
                className="min-h-[44px] w-full px-3 py-2 bg-surface border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-bold"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-text-main">
                Zahlungs-Zyklus (Package)
              </label>
              <select
                value={sessionCount <= 1 ? 4 : sessionCount}
                onChange={(e) => setSessionCount(Number(e.target.value))}
                className="min-h-[44px] w-full px-3 py-2 bg-surface border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-bold"
              >
                {![4, 8, 10, 12, 16, 20, 24].includes(sessionCount) && sessionCount > 1 && (
                  <option value={sessionCount}>Alle {sessionCount} Lektionen (Every {sessionCount})</option>
                )}
                <option value={4}>Alle 4 Lektionen (Every 4)</option>
                <option value={8}>Alle 8 Lektionen (Every 8)</option>
                <option value={10}>Alle 10 Lektionen (Every 10)</option>
                <option value={12}>Alle 12 Lektionen (Every 12)</option>
                <option value={16}>Alle 16 Lektionen (Every 16)</option>
                <option value={20}>Alle 20 Lektionen (Every 20)</option>
                <option value={24}>Alle 24 Lektionen (Every 24)</option>
              </select>
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            <label className="text-xs font-bold text-text-main">
              Preis pro Sitzung ({profile.currency})
            </label>
            <input
              type="number"
              value={pricePerSession}
              onChange={(e) => setPricePerSession(Number(e.target.value))}
              className="min-h-[44px] w-full px-3 py-2 bg-surface border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-bold"
            />
          </div>
        )}

        {paymentCycle !== 'per_lesson' && (sessionCount > 1 || paymentCycle === 'monthly') ? (
          <div className={`grid grid-cols-1 ${isEdit ? '' : 'sm:grid-cols-2'} gap-2 pt-2 border-t border-surface-border dark:border-surface-border-soft`}>
            {!isEdit && (
              <div className="space-y-1">
                <label className="text-xs font-bold text-text-main flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span>{_t('رقم بداية السايكل', 'Cycle Start Number', 'Startnummer des Zyklus')}</span>
                </label>
                <select
                  value={Math.min(startingSessionNumber, Math.max(1, sessionCount || 4))}
                  onChange={(e) => setStartingSessionNumber(Number(e.target.value))}
                  className="min-h-[44px] w-full px-3 py-1.5 bg-surface border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-semibold"
                >
                  {Array.from({ length: Math.max(1, sessionCount || 4) }, (_, i) => i + 1).map((num) => (
                    <option key={num} value={num}>
                      {num === 1 ? `${num} (${_t('بداية السايكل', 'Start of Cycle', 'Start')})` : num}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-text-muted">
                  {_t('يحدد رقم أول حصة في تاريخ المجموعة', 'Sets the number of the group’s first lesson', 'Legt die Nummer der ersten Stunde der Gruppe fest')}
                </p>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-bold text-text-main">
                Standard Konto (Default Account):
              </label>
              <select
                value={defaultFinanceAccountId}
                onChange={(e) => setDefaultFinanceAccountId(e.target.value)}
                className="min-h-[44px] w-full px-3 py-1.5 bg-surface border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-semibold"
              >
                <option value="">{_t('اختر...', 'Choose...', 'Wählen...')}</option>
                {financeAccounts.filter(a => !isGone22(a) && !(a.isActive === false || (a.isActive as any) === 0 || ['false','no','off','n','0'].includes(normTok22(a.isActive)))).map(acc => (
                  <option key={acc.id} value={acc.id}>{acc.name}</option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="pt-2 border-t border-surface-border dark:border-surface-border-soft">
            <div className="space-y-1">
              <label className="text-xs font-bold text-text-main">
                Standard Konto (Default Account):
              </label>
              <select
                value={defaultFinanceAccountId}
                onChange={(e) => setDefaultFinanceAccountId(e.target.value)}
                className="min-h-[44px] w-full px-3 py-1.5 bg-surface border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-semibold"
              >
                <option value="">{_t('اختر...', 'Choose...', 'Wählen...')}</option>
                {financeAccounts.filter(a => !isGone22(a) && !(a.isActive === false || (a.isActive as any) === 0 || ['false','no','off','n','0'].includes(normTok22(a.isActive)))).map(acc => (
                  <option key={acc.id} value={acc.id}>{acc.name}</option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Schedule & Calendar Sync Settings */}
      <div className="space-y-3 p-3 bg-primary/5 border border-primary-border/30 rounded-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-24 h-24 bg-primary/10 rounded-full blur-2xl -mr-10 -mt-10 pointer-events-none" />

        <div className="space-y-2 relative z-10">
          <label className="text-xs font-bold text-primary-hover dark:text-primary-hover flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4" />
              Tage auswählen (Select Days) *
            </span>
          </label>
          <div className="flex flex-wrap gap-1.5">
            {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(day => (
              <button
                key={day}
                type="button"
                onClick={() => toggleScheduleDay(day)}
                className={`min-h-[44px] w-11 h-11 rounded-xl font-bold text-sm transition-all cursor-pointer ${
                  scheduleDays.includes(day)
                    ? 'bg-primary text-white shadow-xs'
                    : 'bg-surface border border-surface-border dark:border-surface-border-soft text-text-main hover:bg-surface-hover'
                }`}
              >
                {day}
              </button>
            ))}
          </div>
        </div>

        {/* Recurrence Mode: Weekly vs Bi-weekly (Alternating Weeks A / B) */}
        <div className="space-y-2 relative z-10 pt-2 border-t border-primary-border/20">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-primary-hover dark:text-primary-hover flex items-center gap-1.5">
              <Repeat className="w-3.5 h-3.5" />
              <span>{_t('نظام التكرار والمواعيد', 'Recurrence Pattern', 'Wiederholungsrhythmus')}</span>
            </label>
            <span className="text-[10px] font-bold text-text-muted">
              {_t('هذا الأسبوع:', 'This week:', 'Diese Woche:')} <span className="font-mono text-primary font-black">{_t('أسبوع', 'Week', 'Woche')} {getCurrentAlternatingWeek()}</span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setScheduleRecurrence('weekly')}
              className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-xl border text-start transition-all cursor-pointer ${
                scheduleRecurrence === 'weekly'
                  ? 'bg-primary text-white border-primary shadow-xs'
                  : 'bg-surface border-surface-border hover:bg-surface-hover text-text-main'
              }`}
            >
              <div className="text-xs font-black flex items-center justify-between">
                <span>🔄 {_t('كل أسبوع', 'Every Week', 'Jede Woche')}</span>
                {scheduleRecurrence === 'weekly' && <Check className="w-3.5 h-3.5" />}
              </div>
              <div className={`text-[10px] mt-0.5 ${scheduleRecurrence === 'weekly' ? 'text-white/80' : 'text-text-muted'}`}>
                {_t('حصة أسبوعية منتظمة', 'Regular weekly', 'Regelmäßig')}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setScheduleRecurrence('biweekly_a')}
              className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-xl border text-start transition-all cursor-pointer ${
                scheduleRecurrence === 'biweekly_a'
                  ? 'bg-primary text-white border-primary shadow-xs'
                  : 'bg-surface border-surface-border hover:bg-surface-hover text-text-main'
              }`}
            >
              <div className="text-xs font-black flex items-center justify-between">
                <span>🅰️ {_t('أسبوع وآسبوع (أ)', 'Bi-weekly (A)', 'Alle 2 Wochen (A)')}</span>
                {scheduleRecurrence === 'biweekly_a' && <Check className="w-3.5 h-3.5" />}
              </div>
              <div className={`text-[10px] mt-0.5 ${scheduleRecurrence === 'biweekly_a' ? 'text-white/80' : 'text-text-muted'}`}>
                {biweeklyStartsThisWeek('biweekly_a')
                  ? _t('هذا الأسبوع وكل أسبوعين', 'This week & every 2w', 'Diese Woche & alle 2W')
                  : _t('الأسبوع القادم وكل أسبوعين', 'Next week & every 2w', 'Nächste Woche & alle 2W')}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setScheduleRecurrence('biweekly_b')}
              className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-xl border text-start transition-all cursor-pointer ${
                scheduleRecurrence === 'biweekly_b'
                  ? 'bg-primary text-white border-primary shadow-xs'
                  : 'bg-surface border-surface-border hover:bg-surface-hover text-text-main'
              }`}
            >
              <div className="text-xs font-black flex items-center justify-between">
                <span>🅱️ {_t('أسبوع وآسبوع (ب)', 'Bi-weekly (B)', 'Alle 2 Wochen (B)')}</span>
                {scheduleRecurrence === 'biweekly_b' && <Check className="w-3.5 h-3.5" />}
              </div>
              <div className={`text-[10px] mt-0.5 ${scheduleRecurrence === 'biweekly_b' ? 'text-white/80' : 'text-text-muted'}`}>
                {biweeklyStartsThisWeek('biweekly_b')
                  ? _t('هذا الأسبوع وكل أسبوعين', 'This week & every 2w', 'Diese Woche & alle 2W')
                  : _t('الأسبوع القادم وكل أسبوعين', 'Next week & every 2w', 'Nächste Woche & alle 2W')}
              </div>
            </button>
          </div>

          {scheduleRecurrence !== 'weekly' && (
            <div className="p-2 rounded-lg bg-primary/10 border border-primary/20 text-[11px] font-semibold text-primary flex items-start gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-primary" />
              <span>
                {scheduleRecurrence === 'biweekly_a'
                  ? (biweeklyStartsThisWeek('biweekly_a')
                      ? _t('الحصص ستُجدول في أسبوع (أ) فقط (يبدأ هذا الأسبوع). يمكنك إضافة طالب أو مجموعة أخرى في أسبوع (ب) لنفس اليوم والساعة دون أي تعارض!', 'Lessons will occur on Week A only (starts this week). You can add another student or group on Week B for the same time slot without conflict!', 'Unterricht findet nur in Woche A statt (beginnt diese Woche). Sie können eine andere Gruppe für Woche B zur selben Zeit anlegen!')
                      : _t('الحصص ستُجدول في أسبوع (أ) فقط (يبدأ الأسبوع القادم). يمكنك إضافة طالب أو مجموعة أخرى في أسبوع (ب) لنفس اليوم والساعة دون أي تعارض!', 'Lessons will occur on Week A only (starts next week). You can add another student or group on Week B for the same time slot without conflict!', 'Unterricht findet nur in Woche A statt (beginnt nächste Woche). Sie können eine andere Gruppe für Woche B zur selben Zeit anlegen!'))
                  : (biweeklyStartsThisWeek('biweekly_b')
                      ? _t('الحصص ستُجدول في أسبوع (ب) فقط (يبدأ هذا الأسبوع). يتيح لك مشاركة نفس الوقت بالتناوب مع طالب أسبوع (أ)!', 'Lessons will occur on Week B only (starts this week). Allows sharing the exact same time slot alternately with Week A!', 'Unterricht findet nur in Woche B statt (beginnt diese Woche). Erlaubt das Teilen des Termins mit Woche A!')
                      : _t('الحصص ستُجدول في أسبوع (ب) فقط (يبدأ الأسبوع القادم). يتيح لك مشاركة نفس الوقت بالتناوب مع طالب أسبوع (أ)!', 'Lessons will occur on Week B only (starts next week). Allows sharing the exact same time slot alternately with Week A!', 'Unterricht findet nur in Woche B statt (beginnt nächste Woche). Erlaubt das Teilen des Termins mit Woche A!'))}
              </span>
            </div>
          )}
        </div>

        {scheduleDays.length > 0 && (
          <div className="space-y-2 relative z-10 pt-2 border-t border-primary-border/20">
            <label className="text-xs font-bold text-primary-hover dark:text-primary-hover">Uhrzeit pro Tag (Time per Day)</label>
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
              {scheduleDays.map(day => (
                <div key={day} className="flex items-center gap-2 bg-surface p-2 rounded-xl border border-primary-border/20">
                  <span className="text-xs font-bold text-primary shrink-0 truncate">{day}</span>
                  <input
                    type="time"
                    value={dayTimes[day] || scheduleTime || '17:00'}
                    onChange={(e) => setDayTimes(prev => ({ ...prev, [day]: e.target.value }))}
                    className="min-h-[44px] flex-1 min-w-0 bg-transparent text-xs font-mono font-bold focus:outline-none text-slate-800 dark:text-slate-200"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Lesson Duration per Group */}
        <div className="pt-2 border-t border-primary-border/60 dark:border-primary-border/60 space-y-1 relative z-10">
          <label className="text-xs font-bold text-primary-hover dark:text-primary/70 flex items-center gap-1.5">
            <span>{t('lesson_duration_label')}:</span>
          </label>
          <select
            value={lessonDurationMinutes}
            onChange={(e) => setLessonDurationMinutes(Number(e.target.value))}
            className="min-h-[44px] w-full px-3 py-2 bg-surface border border-primary-border dark:border-primary-border rounded-xl text-xs font-bold text-primary dark:text-primary/70"
          >
            <option value={60}>60 Min (1 Std / 1 Hour - Default)</option>
            <option value={75}>75 Min (1h 15m)</option>
            <option value={90}>90 Min (1.5 Std / 1.5 Hours)</option>
            <option value={105}>105 Min (1h 45m)</option>
            <option value={120}>120 Min (2 Std / 2 Hours)</option>
            <option value={150}>150 Min (2.5 Std / 2.5 Hours)</option>
            <option value={180}>180 Min (3 Std / 3 Hours)</option>
          </select>
        </div>
      </div>

      {/* Type specific links */}
      {type === 'online' ? (
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-bold text-text-main">
              {_t('منصة الحصة الأونلاين', 'Online lesson platform', 'Online-Plattform')}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setOnlinePlatform('zoom')}
                className={`min-h-[44px] py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  onlinePlatform === 'zoom'
                    ? 'bg-primary text-white border-primary shadow-2xs'
                    : 'bg-surface-hover text-text-main border-surface-border dark:border-surface-border-soft'
                }`}
              >
                Zoom
              </button>
              <button
                type="button"
                onClick={() => setOnlinePlatform('meet')}
                className={`min-h-[44px] py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  onlinePlatform === 'meet'
                    ? 'bg-primary text-white border-primary shadow-2xs'
                    : 'bg-surface-hover text-text-main border-surface-border dark:border-surface-border-soft'
                }`}
              >
                Google Meet
              </button>
            </div>
            <p className="text-[10px] text-text-muted font-medium">
              {onlinePlatform === 'meet'
                ? _t('الحصص هتستخدم رابط Google Meet، ومش هيتولد لها اجتماع Zoom.', 'Lessons will use the Google Meet link — no Zoom meeting will be generated.', 'Die Stunden nutzen den Google-Meet-Link — es wird kein Zoom-Meeting erstellt.')
                : _t('الحصص هتستخدم رابط Zoom.', 'Lessons will use the Zoom link.', 'Die Stunden nutzen den Zoom-Link.')}
            </p>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-text-main flex items-center justify-between">
              <span>
                {onlinePlatform === 'meet'
                  ? _t('رابط Google Meet الدائم (اختياري)', 'Permanent Google Meet Link (Optional)', 'Permanenter Google-Meet-Link (Optional)')
                  : _t('رابط زووم الدائم (اختياري)', 'Permanent Zoom Link (Optional)', 'Permanenter Zoom-Link (Optional)')}
              </span>
              <span className="text-[10px] text-text-muted font-normal">{_t('اختياري', 'Optional', 'Optional')}</span>
            </label>
            <input
              type="url"
              value={onlinePlatform === 'meet' ? meetLink : zoomLink}
              onChange={(e) => {
                const value = e.target.value;
                const detected = detectMeetingLinkPlatform(value);
                // Pasting a Meet link switches the platform (label follows),
                // and vice versa — the link domain is the truth.
                if (detected && detected !== onlinePlatform) {
                  setOnlinePlatform(detected);
                  if (detected === 'meet') setMeetLink(value); else setZoomLink(value);
                  return;
                }
                if (onlinePlatform === 'meet') setMeetLink(value); else setZoomLink(value);
              }}
              placeholder={onlinePlatform === 'meet' ? 'https://meet.google.com/...' : 'https://zoom.us/j/...'}
              className="min-h-[44px] w-full px-3 py-2 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-mono"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          <label className="text-xs font-bold text-text-main flex items-center justify-between">
            <span>Standort / Adresse (Location) *</span>
            <span className="text-[10px] text-text-muted font-normal">Required</span>
          </label>
          <textarea
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            rows={2}
            className="min-h-[44px] w-full px-3 py-2 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-semibold resize-none"
          />
        </div>
      )}

      <div className="pt-2 border-t border-surface-border dark:border-surface-border-soft">
        <div className="space-y-1">
          <label className="text-xs font-bold text-text-main">
            WhatsApp Group Link (Optional)
          </label>
          <input
            type="url"
            value={whatsAppGroupLink}
            onChange={(e) => setWhatsAppGroupLink(e.target.value)}
            placeholder="https://chat.whatsapp.com/..."
            className="min-h-[44px] w-full px-3 py-2 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-mono"
          />
        </div>
      </div>

      {children}
    </form>
  );
};
