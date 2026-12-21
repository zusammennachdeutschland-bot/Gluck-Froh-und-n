import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { PaymentRecord, Student, Group, Lesson } from '../../types';
import { getStudentCyclePricing, calculateDuePaymentCycles, DuePaymentCycle, applyAdvanceCreditCoverage, calculateEstimatedPastDate, extractLessonLabelIsoDate, getRealPricePerSession, isLessonBeforeStudentJoinedGroup, ESTIMATED_LESSON_DATE_MARKER, freshShareBundleSize, whatsappNoticeLessonCount, whatsappNoticeLessonDates, isGrouplessPaidOnZeroLesson } from '../../utils/paymentUtils';
import { computeStudentPaymentGains, resolveFinanceAccountId, resolveGroupDefaultFinanceAccountId } from '../../services/financeService';
import { isLessonEffectivelyPaidForStudent } from '../../utils/lessonUtils';
import { getAdvanceBadgeInfo, isDueCycleOverdue, selectUnpaidSingleLessons, summarizeDueCyclesForBanner } from '../../utils/moneyUi20261215';
import { formatLocalDate, formatLocalTimeCompact, normalizeDateToISO } from '../../utils/timeUtils';
import { buildWhatsAppUrl, openWhatsAppUrl, resolveStudentWhatsAppContact, isWhatsAppUsername, cleanWhatsAppUsername } from '../../utils/phoneUtils';
import { getTimeBasedGreeting } from '../../utils/greetingUtils';
import { normalizeSearchText } from '../../utils/nameUtils';
import { copyText } from '../../shared/clipboard';
import { 
  DollarSign, CheckCircle2, Clock, Send, Search,
  Check, CheckCheck, X, Sparkles, History, Calendar, AlertCircle, TrendingUp, ChevronRight,
  Landmark, Wallet, CreditCard, Layers, BookOpen, ChevronDown, Coins, ShieldX, ShieldCheck, Minus, Plus,
  Users, Filter, AtSign, Globe
} from 'lucide-react';
import { Pagination } from '../common/Pagination';
import { GroupProfileModal } from '../GroupProfileModal';
import { AutoPaymentDetectionCard } from './AutoPaymentDetectionCard';
import { saveToPhoneSubfolderAndRegister } from '../../services/downloadedFilesService';
import { releaseDeferredSingleton } from '../../shared/deferredTabSwitch';

// Review23 round21: variant stored tokens / flag spellings / boolean
// money must read as canonical (boolean is not 1 EGP).
const TOK35: Record<string, string> = { 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', canceled: 'cancelled' };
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


export const FinanceStudentPayments: React.FC = () => {
  const { 
    students, groups, lessons, payments, profile, 
    markCyclePaymentPaid, markCyclePaymentNotYet, updateLessonPaymentStatus,
    recordAdvancePayment, exemptCyclePayment, exemptSingleLesson,
    t, _t, financeAccounts, reportLanguage, setReportLanguage, triggerToast,
    globalSearchTarget, setGlobalSearchTarget
  } = useApp();

  const [selectedGroupForProfile, setSelectedGroupForProfile] = useState<Group | null>(null);
  const openStudentGroup = (studentId?: string, groupId?: string, groupName?: string) => {
    const foundGrp = groups.find(g => g && !isGone21(g) && !isArchived21(g) && (
      (groupId && g.id === groupId) ||
      (studentId && g.students?.includes(studentId)) ||
      (groupName && g.name === groupName)
    ));
    if (foundGrp) {
      setSelectedGroupForProfile(foundGrp);
    }
  };

  const [activeTab, setActiveTab] = useState<'cycles' | 'single_lessons' | 'in_progress' | 'history'>('cycles');
  const [searchTerm, setSearchTerm] = useState('');

  // R15-36: surface the exact payment a global-search result pointed at:
  // paid ones live in history, open ones in due cycles; filter to its
  // student so the payment itself is on screen.
  useEffect(() => {
    if (globalSearchTarget?.kind !== 'payment') return;
    const payment = payments.find((pay) => pay.id === globalSearchTarget.id && !isGone21(pay));
    if (payment) {
      setActiveTab(normTok21(payment.status) === 'paid' ? 'history' : normTok21(payment.status) === 'partial' ? 'in_progress' : 'cycles');
      setSelectedGroupId('all');
      setHistoryAccountId('all');
      setSearchTerm(payment.studentName || payment.groupName || '');
    }
    setGlobalSearchTarget(null);
    // Pass11 P3-1: a payment target only filters this list (no
    // modal to close), so consumption itself releases the search
    // singleton for the next queued tap.
    releaseDeferredSingleton('search');
  }, [globalSearchTarget, payments, setGlobalSearchTarget]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [historyAccountId, setHistoryAccountId] = useState<string>('all');

  // Pagination states (default 15 items per page)
  const [cyclesPage, setCyclesPage] = useState(1);
  const [cyclesPageSize, setCyclesPageSize] = useState(15);
  // Bulk "mark all as paid" (cycles tab): two-step confirm — first tap arms
  // the button, second tap executes. Armed state is reset by the effect
  // below whenever the filtered list (or its page) changes.
  const [markAllPaidArmed, setMarkAllPaidArmed] = useState(false);

  const [singleLessonsPage, setSingleLessonsPage] = useState(1);
  const [singleLessonsPageSize, setSingleLessonsPageSize] = useState(15);

  const [inProgressPage, setInProgressPage] = useState(1);
  const [inProgressPageSize, setInProgressPageSize] = useState(15);

  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(15);

  // Reset pagination on filter or search changes
  React.useEffect(() => {
    setCyclesPage(1);
    setSingleLessonsPage(1);
    setInProgressPage(1);
    setHistoryPage(1);
  }, [searchTerm, selectedGroupId, historyAccountId]);

  // Per-card selected receiving account mapping
  const [cardAccountMap, setCardAccountMap] = useState<Record<string, string>>({});

  // Advance Payment Modal State
  const [advanceModalOpen, setAdvanceModalOpen] = useState(false);
  const [advanceStudentId, setAdvanceStudentId] = useState('');
  const [advanceLessonsCount, setAdvanceLessonsCount] = useState(4);
  const [advanceCustomAmount, setAdvanceCustomAmount] = useState(0);
  const [advanceAccountId, setAdvanceAccountId] = useState('');
  const [advanceNotes, setAdvanceNotes] = useState('');

  // Exemption Modal State
  const [exemptModalCycle, setExemptModalCycle] = useState<DuePaymentCycle | null>(null);
  const [exemptModalLesson, setExemptModalLesson] = useState<Lesson | null>(null);
  const [exemptNotes, setExemptNotes] = useState('');

  // Set default account ID
  React.useEffect(() => {
    if (financeAccounts.length > 0 && !selectedAccountId) {
      // N9-F3: default to the DEFAULT cash account (M22), never the first
      // account in the list — the first live account may be a bank or
      // investment account, and cycle payments would land there.
      if (financeAccounts.some(a => !isGone21(a))) {
        setSelectedAccountId(resolveFinanceAccountId(undefined, financeAccounts));
      }
    }
  }, [financeAccounts, selectedAccountId]);

  // Helper to determine the target account for a cycle or lesson card
  const getCardAccountId = (itemId: string, groupId?: string) => {
    // Round21: a card/selected account that was since deleted or
    // suspended must not receive the money invisibly (the select
    // lists live accounts only, so it displayed one and booked another).
    const liveAccount = (id?: string) => !!id
      && financeAccounts.some(a => a.id === id && !isGone21(a) && isActive21(a.isActive));
    if (liveAccount(cardAccountMap[itemId])) return cardAccountMap[itemId];
    if (groupId) {
      const grp = groups.find(g => g.id === groupId);
      // Review20 money F1: a suspended group default must not be the
      // card's account (the select lists live accounts only, so it
      // displayed one account and booked another).
      if (grp?.defaultFinanceAccountId
        && financeAccounts.some(a => a.id === grp.defaultFinanceAccountId && !isGone21(a) && isActive21(a.isActive))) {
        return grp.defaultFinanceAccountId;
      }
      if (grp?.defaultFinanceAccountId) {
        return resolveGroupDefaultFinanceAccountId(grp.defaultFinanceAccountId, financeAccounts);
      }
    }
    // N9-F3: no explicit selection/group default → the DEFAULT cash
    // account (M22), never the first account in the list.
    return liveAccount(selectedAccountId) ? selectedAccountId : resolveFinanceAccountId(undefined, financeAccounts);
  };

  // Gains Summary Modal State
  const [selectedGainPeriod, setSelectedGainPeriod] = useState<'daily' | 'weekly' | 'monthly' | null>(null);

  // WhatsApp Parent Message Modal state
  const [selectedCycleForWhatsApp, setSelectedCycleForWhatsApp] = useState<DuePaymentCycle | null>(null);
  const [copiedSuccess, setCopiedSuccess] = useState(false);
  const [noticeLanguage, setNoticeLanguage] = useState<'ar' | 'en' | 'de'>(() => reportLanguage || 'ar');

  React.useEffect(() => {
    if (reportLanguage) {
      setNoticeLanguage(reportLanguage);
    }
  }, [reportLanguage]);

  // Flexible Prorate Modal State
  const [prorateModalItem, setProrateModalItem] = useState<DuePaymentCycle | null>(null);
  const [customProrateAmount, setCustomProrateAmount] = useState<number>(0);
  // Review 2026-12-16 (13th) P2 — Abdo's choice when billing a
  // half-finished cycle: 'existing' bills only the lessons done so
  // far (the rest stay billable later), 'whole' bills the full cycle.
  // Default 'existing' — the prorated amount the card already shows.
  const [prorateScope, setProrateScope] = useState<'existing' | 'whole'>('existing');
  const [prorateAccountId, setProrateAccountId] = useState<string>('');

  const currency = profile.currency || 'EGP';
  const todayStr = formatLocalDate();

  // Helper to format YYYY-MM-DD -> DD/MM/YYYY
  // Review23 round3: variant stored dates mangled ("21-12-2026" ->
  // "2026/12/21", zoned ISO -> "21T23:30:00.000Z/12/2026").
  const formatDateDisplay = (dateStr: string) => {
    if (!dateStr) return '';
    const iso = normalizeDateToISO(String(dateStr));
    if (!iso) return dateStr;
    const parts = iso.split('-');
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  };

  // Helper to extract clean date DD/MM/YYYY
  const extractCleanDate = (dateInput?: string | string[]) => {
    const list = Array.isArray(dateInput) ? dateInput : (dateInput ? [dateInput] : []);
    // Find the latest valid entry containing real date digits.
    // Review23 round3: DD.MM.YYYY / DD-MM-YYYY labels matched
    // nothing and the card showed TODAY as the cycle date.
    // Review23 round4: Arabic-Indic digit labels extracted nothing.
    const dateIn = (d: string) => extractLessonLabelIsoDate(d);
    const validWithDigits = [...list].reverse().find(d => dateIn(d));
    if (validWithDigits) {
      // R1-21: an estimated date keeps its marker — never show it as a
      // bare real date on the cycle card.
      const estimatedSuffix = validWithDigits.includes(ESTIMATED_LESSON_DATE_MARKER) ? ESTIMATED_LESSON_DATE_MARKER : '';
      return formatDateDisplay(dateIn(validWithDigits)) + estimatedSuffix;
    }
    return formatDateDisplay(todayStr);
  };

  const formatLessonDateChip = (dateStr: string, baseDueDate?: string, bundleSize: number = 4) => {
    if (!dateStr) return '';
    // Review23 round3: a real DD.MM.YYYY/ISO label was replaced by
    // an estimated walk-back date (sanitizePaymentLessonDates twin).
    if (extractLessonLabelIsoDate(dateStr)) { // round4: incl. Arabic digits
      return dateStr;
    }
    const match = dateStr.match(/Session (\d+)\/(\d+)/i);
    if (match) {
      const sessNum = parseInt(match[1], 10);
      const totalSess = parseInt(match[2], 10) || bundleSize;
      const pastDate = calculateEstimatedPastDate(baseDueDate || todayStr, sessNum, totalSess);
      // R1-21: this date is estimated (no real lesson behind it) — mark it
      // so it never reads as a real lesson date in Finance.
      return `${formatDateDisplay(pastDate)} (Session ${sessNum}/${totalSess})${ESTIMATED_LESSON_DATE_MARKER}`;
    }
    return dateStr.replace('Offline', _t('حصة سابقة', 'Prior Session', 'Vorherige Sitzung'));
  };

  const handleSingleLessonWhatsApp = (lesson: Lesson) => {
    // P7: never send a payment notice for a cancelled lesson.
    if (normTok21(lesson.status) === 'cancelled') return;
    const student = students.find(s => Boolean(lesson.studentId) && s.id === lesson.studentId);
    if (student && (isGone21(student) || isArchived21(student))) return; // archived = does not exist
    const phone = student?.parentPhone || student?.studentPhone || '';
    // X-P1-7 (extended P2-3, re-review 2026-12-01): never ask a parent for
    // an invented amount. A lesson with no recorded price blocks here,
    // like marking it paid does (BUG-09) — and a price of 0 IS "no price",
    // so it blocks too instead of sending a "0 جنيه" notice.
    if (money21(lesson.amountDue) <= 0) {
      triggerToast(_t('لا يوجد سعر مسجّل لهذه الحصة — أدخل السعر قبل إرسال إشعار الدفع', 'This lesson has no price recorded — enter its price before sending a payment notice', 'Für diese Stunde ist kein Preis hinterlegt – bitte zuerst den Preis eintragen.'));
      return;
    }
    const due = Math.max(0, money21(lesson.amountDue) - money21(lesson.amountPaid));
    if (due <= 0) return; // already settled — no payment notice
    const dummyCycle: DuePaymentCycle = {
      id: `lesson_${lesson.id}`,
      studentId: lesson.studentId || student?.id || '',
      studentName: lesson.studentName || student?.name || lesson.title,
      groupId: lesson.groupId || '',
      groupName: lesson.groupName || '',
      cycleLength: 1,
      amountDue: due,
      lessonDates: [formatDateDisplay(lesson.date)],
      lessonIds: [lesson.id],
      status: 'due',
      parentPhone: phone,
    };
    setSelectedCycleForWhatsApp(dummyCycle);
  };

  // --------------------------------------------------------------------------
  // GAIN COMPUTATIONS (DAILY, WEEKLY, MONTHLY)
  // --------------------------------------------------------------------------
  // Review19 #10: partial payments are collected money — gains count
  // them on their paidDate instead of showing 0 until completion.
  const { dailyPayments, weeklyPayments, monthlyPayments, dailyTotal, weeklyTotal, monthlyTotal } = useMemo(
    () => computeStudentPaymentGains(payments, todayStr),
    [payments, todayStr]
  );

  // --------------------------------------------------------------------------
  // CALCULATE DUE PAYMENT CYCLES (ONLY STUDENTS WHO REACHED END OF CYCLE)
  // --------------------------------------------------------------------------
  const dueCycles = useMemo(() => {
    return calculateDuePaymentCycles(students, groups, lessons, payments);
  }, [students, groups, lessons, payments]);

  // Filtered Due Cycles based on search & group filter
  const filteredDueCycles = useMemo(() => {
    return dueCycles.filter(item => {
      const sTerm = normalizeSearchText(searchTerm); // Fix165-L
      const matchesSearch = !sTerm ||
                            normalizeSearchText(item.studentName).includes(sTerm) ||
                            normalizeSearchText(item.groupName).includes(sTerm);
      const matchesGroup = selectedGroupId === 'all' || item.groupId === selectedGroupId;
      return matchesSearch && matchesGroup;
    });
  }, [dueCycles, searchTerm, selectedGroupId]);

  // CALCULATE IN PROGRESS CYCLES FOR FLEXIBLE & PRORATED BILLING
  const inProgressCycles = useMemo(() => {
    const list: DuePaymentCycle[] = [];
    // S8-58 (eighth review): same live-record filters as the due cycles
    // (calculateDuePaymentCycles) — archived/deleted students, deleted
    // lessons and deleted payments never enter an in-progress cycle.
    // Round21: duplicate rows (sync echo) billed the same student /
    // lesson twice in-progress; first live row wins.
    const dedupeById21 = <T extends { id?: string }>(rows: T[]): T[] => {
      const seen = new Set<string>();
      return rows.filter(r => {
        const id = typeof r?.id === 'string' ? r.id.trim() : r?.id == null ? '' : String(r.id).trim(); // R32 padded dup
        if (!id) return Boolean(r);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
    };
    const activeStudents = dedupeById21(students.filter(st => st && !isGone21(st) && !isArchived21(st)));
    const activeLessons = dedupeById21(lessons.filter(l => l && !isGone21(l)));
    const activePayments = dedupeById21(payments.filter(p => p && !isGone21(p)));

    // Map studentId -> Set of billed lesson IDs for fast lookup
    const studentBilledLessons = new Map<string, Set<string>>();
    activePayments.forEach(p => {
      const ids: string[] = [];
      if (p.lessonIds && p.lessonIds.length > 0) ids.push(...p.lessonIds);
      if (p.lessonId && !ids.includes(p.lessonId)) ids.push(p.lessonId);

      // Also map dates from lessonDates to matching lessons
      if (p.lessonDates && Array.isArray(p.lessonDates)) {
        p.lessonDates.forEach(dStr => {
          if (!dStr || typeof dStr !== 'string') return;
          // Review23 round4: slash-only regex missed DD.MM/DD-MM/
          // Arabic-digit labels — billed lessons re-entered the
          // in-progress cycle here while due cycles excluded them.
          const dateNormalized = extractLessonLabelIsoDate(dStr);
          if (dateNormalized) {
            const matchedLessons = activeLessons.filter(l =>
              normalizeDateToISO(l.date || '') === dateNormalized && 
              ((p.studentId && (l.studentId === p.studentId || l.studentName === p.studentName)) || (p.groupId && l.groupId === p.groupId))
            );
            matchedLessons.forEach(ml => {
              if (!ids.includes(ml.id)) ids.push(ml.id);
            });
          }
        });
      }

      if (ids.length > 0) {
        const stId = p.studentId;
        if (stId) {
          if (!studentBilledLessons.has(stId)) {
            studentBilledLessons.set(stId, new Set<string>());
          }
          ids.forEach(id => studentBilledLessons.get(stId)!.add(id));
        }
      }
    });

    activeStudents.forEach(st => {
      // Find assigned group
      const grp = groups.find(g => g.id === st.groupId || (st.groupId && g.name && g.name.trim().toLowerCase() === st.groupId.trim().toLowerCase()));
      // Archived/deleted group = does not exist: no in-progress cycle.
      if (grp && (isGone21(grp) || isArchived21(grp))) return;

      // Determine cycle length (N) and package price (P) using canonical pricing utility
      const { cycleLength, amountDue } = getStudentCyclePricing(st, grp);
      const billedIds = studentBilledLessons.get(st.id) || new Set<string>();

      // Collect all completed attended lessons for this student that have NOT been billed yet (neither paid nor unpaid)
      const stCompletedLessons = activeLessons.filter(l => {
        if (normTok21(l.status) !== 'completed') return false;
        // Review19 #4: a future-dated "completed" lesson has not
        // happened — same exclusion as calculateDuePaymentCycles.
        const lessonIso = normalizeDateToISO(l.date || '');
        if (lessonIso && lessonIso > todayStr) return false;
        // A stale top-level 'exempted' stamp does not settle a student
        // with an explicit unpaid entry (due-cycle parity below).
        if (normTok21(l.paymentStatus) === 'exempted'
          && isLessonEffectivelyPaidForStudent(l, st.id, { group: grp, hasPrice: amountDue > 0 })) return false;
        // S8-58: due-cycle matching — a group lesson belongs via its
        // group (or an explicit studentId inside that group); the NAME
        // only identifies a groupless 1:1 lesson with no studentId.
        // The old name match pulled other groups' lessons (a same-named
        // student elsewhere) into this student's cycle.
        const matchesGroup = grp ? l.groupId === grp.id : (Boolean(st.groupId) && l.groupId === st.groupId);
        const matchesStudent = !l.groupId && (l.studentId ? l.studentId === st.id : (!!l.studentName && l.studentName === st.name));
        const matchesStudentInCurrentGroup = matchesGroup || matchesStudent || (Boolean(l.studentId && l.studentId === st.id) && (!l.groupId || l.groupId === (grp?.id || st.groupId)));
        if (!matchesStudentInCurrentGroup) return false;

        // X-P1-5: a group lesson completed before the student joined the group
        // is not theirs — it must not count toward (or be billed in) a cycle.
        if (isLessonBeforeStudentJoinedGroup(l, st, grp?.id)) return false;

        // Attendance check
        const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || 'present';
        if (normTok21(att) === 'absent') return false;

        // Check if this lesson ID has already been billed
        if (billedIds.has(l.id)) return false;

        // Exclude effectively paid lessons (offline auto-paid / report-card
        // paid), same rule as the due-cycles derivation — except a
        // groupless paid-on-0 stamp, which settles nothing.
        if (!isGrouplessPaidOnZeroLesson(l, st.id)
          && isLessonEffectivelyPaidForStudent(l, st.id, { group: grp, hasPrice: amountDue > 0 })) return false;

        return true;
      });

      // Sort chronologically
      stCompletedLessons.sort((a, b) => a.date.localeCompare(b.date));

      const hasUnpaidRec = activePayments.some(p => p.studentId === st.id && normTok21(p.status) !== 'paid');

      // Determine if we need to apply starting session number offset
      // Review19 #4: mirror calculateDuePaymentCycles — only a paid
      // BILLING record for THIS group ends first-cycle prorating. An
      // old payment outside the group used to zero the virtual offset
      // here while the due list kept it, so the same lessons showed
      // as a due cycle AND a billable in-progress cycle (double bill).
      const prorateGroupId = grp?.id || st.groupId || '';
      const hasPaidPayments = activePayments.some(p =>
        p.studentId === st.id && normTok21(p.status) === 'paid'
        && normTok21(p.paymentType) !== 'advance_payment' && normTok21(p.paymentType) !== 'exemption'
        && (money21(p.amountPaid)) > 0
        && (prorateGroupId ? p.groupId === prorateGroupId : !p.groupId));
      const startSess = money21(grp?.startingSessionNumber) || 1;
      // Review 2026-12-14: cap the virtual offset inside the cycle
      // (same bound as calculateDuePaymentCycles) — a starting session
      // beyond the cycle length must not invent a whole extra cycle.
      const virtualOffset = !hasPaidPayments && startSess > 1 && cycleLength > 1
        ? Math.min(startSess - 1, cycleLength - 1)
        : 0;

      // S8-59 (eighth review): prepaid credit covers only lessons
      // dated on/after its purchase (applyAdvanceCreditCoverage, the
      // due-cycle H7/N11 rule) — never slice the oldest lessons off
      // regardless of date, which swallowed pre-purchase lessons.
      // Review19 #4: lessons already in a DUE cycle for this student
      // are never billable again here — the in-progress list must not
      // duplicate a due cycle.
      const dueLessonIds = new Set(
        dueCycles.filter(c => c.studentId === st.id)
          .flatMap(c => (c.lessonIds || []).filter(id => id && !id.startsWith('virtual_')))
      );
      const billableLessons = applyAdvanceCreditCoverage(st.id, activePayments, activeLessons, stCompletedLessons, { amountDue, cycleLength })
        .filter(l => !dueLessonIds.has(l.id));

      // Review 2026-12-14 (#2 mirror): a virtual slot may borrow a real
      // lesson's DATE only, from a bounded donor — completed, attended,
      // non-exempt, in this student's scope, not pre-join, not already
      // billable/billed here, and dated inside this cycle's window
      // (on/before the latest billable lesson; first-cycle virtual slots
      // strictly before the first real lesson). The old unbounded match
      // let a scheduled/cancelled/absent or next-cycle lesson lend its
      // date to this cycle.
      const billableLessonIds = new Set(billableLessons.map(l => l.id));
      const latestBillableIso = normalizeDateToISO(billableLessons[billableLessons.length - 1]?.date || '') || '';
      const earliestBillableIso = normalizeDateToISO(billableLessons[0]?.date || '') || null;
      const findVirtualSlotDate = (sessionNum: number, beforeIso: string | null): string | null => {
        const matched = activeLessons.find(l => {
          if (!l || isGone21(l) || normTok21(l.status) !== 'completed') return false; // R32
          if (money21(l.sessionNumber) !== sessionNum) return false;
          const inScope = grp?.id || st.groupId
            ? l.groupId === (grp?.id || st.groupId)
            : (!l.groupId && l.studentId === st.id);
          if (!inScope) return false;
          if (billableLessonIds.has(l.id) || billedIds.has(l.id)) return false;
          if (normTok21(l.paymentStatus) === 'exempted') return false;
          const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || 'present';
          if (normTok21(att) === 'absent') return false;
          if (isLessonBeforeStudentJoinedGroup(l, st, grp?.id)) return false;
          const lessonIso = normalizeDateToISO(l.date || '') || '';
          if (!lessonIso || (latestBillableIso && lessonIso > latestBillableIso)) return false;
          if (beforeIso && lessonIso >= beforeIso) return false;
          return true;
        });
        return matched?.date || null;
      };

      const totalCompletedCount = billableLessons.length + virtualOffset;
      const maxCompletedSessionNum = Math.max(0, ...billableLessons.map(l => money21(l.sessionNumber)));
      const reachedCycleBySessionNum = maxCompletedSessionNum > 0 && cycleLength > 1 && (maxCompletedSessionNum >= cycleLength || maxCompletedSessionNum % cycleLength === 0);
      const isCycleFinished = totalCompletedCount >= cycleLength || reachedCycleBySessionNum;

      // If they have completed some lessons but cycle is NOT finished (e.g. Session 2/4)
      if (totalCompletedCount > 0 && !isCycleFinished) {
        const lessonDates: string[] = [];
        for (let i = 1; i <= virtualOffset; i++) {
          const donorDate = findVirtualSlotDate(i, earliestBillableIso);
          lessonDates.push(donorDate
            ? `${formatDateDisplay(donorDate)} (Session ${i}/${cycleLength})`
            : `حصة سابقة (Session ${i}/${cycleLength})`
          );
        }
        billableLessons.forEach(l => {
          lessonDates.push(`${formatDateDisplay(l.date)} (Session ${money21(l.sessionNumber) || 1}/${cycleLength})`);
        });

        // If teacher set session number higher, fill missing offline sessions
        if (maxCompletedSessionNum > 1 && lessonDates.length < maxCompletedSessionNum) {
          const existingNums = new Set<number>();
          lessonDates.forEach(d => {
            const m = d.match(/Session (\d+)\//);
            if (m) existingNums.add(parseInt(m[1], 10));
          });
          for (let i = 1; i <= maxCompletedSessionNum; i++) {
            if (!existingNums.has(i)) {
              const donorDate = findVirtualSlotDate(i, null);
              lessonDates.push(donorDate
                ? `${formatDateDisplay(donorDate)} (Session ${i}/${cycleLength})`
                : `حصة سابقة (Session ${i}/${cycleLength})`
              );
            }
          }
          lessonDates.sort((a, b) => {
            const na = parseInt(a.match(/Session (\d+)\//)?.[1] || '0', 10);
            const nb = parseInt(b.match(/Session (\d+)\//)?.[1] || '0', 10);
            return na - nb;
          });
        }

        const lessonIds = billableLessons.map(l => l.id);

        // Prorated calculations based on actual billable completed lessons in the app
        const pricePerSession = amountDue / cycleLength;
        const proratedAmount = Math.round(pricePerSession * billableLessons.length);

        list.push({
          id: `in_progress_cycle_${st.id}_${billableLessons[0]?.id || Date.now()}_st_${st.name.replace(/\s+/g, '_')}`,
          studentId: st.id,
          studentName: st.name,
          groupId: st.groupId || grp?.id || '',
          groupName: grp?.name || 'Gruppe',
          cycleLength,
          amountDue: proratedAmount, // default to prorated (lessons done so far)
          originalAmountDue: amountDue, // full-cycle price, for the whole-cycle choice
          lessonDates,
          lessonIds,
          // Review19 #11: real completed lessons only (no virtual slots).
          completedLessonDates: billableLessons.map(l =>
            `${formatDateDisplay(l.date)} (Session ${money21(l.sessionNumber) || 1}/${cycleLength})`),
          status: 'not_yet',
          parentPhone: st.parentPhone || st.studentPhone || '',
        });
      }
    });

    return list;
  }, [students, groups, lessons, payments, dueCycles, todayStr]);

  const filteredInProgressCycles = useMemo(() => {
    return inProgressCycles.filter(item => {
      const sTerm = normalizeSearchText(searchTerm); // Fix165-L
      const matchesSearch = !sTerm ||
                            normalizeSearchText(item.studentName).includes(sTerm) ||
                            normalizeSearchText(item.groupName).includes(sTerm);
      const matchesGroup = selectedGroupId === 'all' || item.groupId === selectedGroupId;
      return matchesSearch && matchesGroup;
    });
  }, [inProgressCycles, searchTerm, selectedGroupId]);

  // Paid Payment History
  const paidHistory = useMemo(() => {
    const seenPaidIds = new Set<string>();
    return payments
      .filter(p => {
        if (!p || normTok21(p.status) !== 'paid' || isGone21(p)) return false; // Fix165-L
        if (p.id) {
          if (seenPaidIds.has(p.id)) return false; // round21 duplicate row once
          seenPaidIds.add(p.id);
        }
        return true;
      })
      .filter(p => {
        const sTerm = normalizeSearchText(searchTerm); // Fix165-L
        const matchesSearch = !sTerm ||
                              normalizeSearchText(p.studentName).includes(sTerm) ||
                              normalizeSearchText(p.groupName).includes(sTerm);
        const matchesGroup = selectedGroupId === 'all' || p.groupId === selectedGroupId;
        return matchesSearch && matchesGroup;
      })
      .sort((a, b) => (normalizeDateToISO(String(b.paidDate || b.dueDate || '')) || '').localeCompare(normalizeDateToISO(String(a.paidDate || a.dueDate || '')) || ''));
  }, [payments, searchTerm, selectedGroupId]);

  // Total Due Calculation (item.amountDue from calculateDuePaymentCycles already reflects net remaining due after paid & discount).
  // P2-18: prorate per-student lesson-ID overlap instead of a plain
  // sum, so partially-overlapping pending records never double-count
  // (core already emits fresh-lesson shares; this guards any overlap
  // left between listed cycles).
  const totalAmountDue = useMemo(
    () => summarizeDueCyclesForBanner(filteredDueCycles).total,
    [filteredDueCycles]
  );
  // Review20 money P1: bulk-pay label counts only what bulk-pay will
  // actually settle (pricing-review cycles excluded).
  const bulkPayableCycles = useMemo(
    () => filteredDueCycles.filter(item => !item.needsPricingReview),
    [filteredDueCycles]
  );
  const bulkPayableTotal = useMemo(
    () => summarizeDueCyclesForBanner(bulkPayableCycles).total,
    [bulkPayableCycles]
  );

  // Review20 money P3: overdue = latest lesson date before today
  // (the old 'not_yet' status filter matched nothing, always 0).
  const overdueTotal = useMemo(
    () => summarizeDueCyclesForBanner(filteredDueCycles.filter(item => isDueCycleOverdue(item, formatLocalDate()))).total,
    [filteredDueCycles]
  );

  // Unpaid Individual Lessons calculation (P2-12: one advance credit
  // or one date signature must not hide every unpaid single — see
  // selectUnpaidSingleLessons).
  const unpaidSingleLessons = useMemo(
    () => selectUnpaidSingleLessons({ lessons, payments, groups, students, searchTerm, selectedGroupId }),
    [lessons, payments, searchTerm, selectedGroupId, groups, students]
  );

  const filteredPaidHistory = useMemo(() => {
    return paidHistory.filter(p => {
      const matchesAcc = historyAccountId === 'all' || p.financeAccountId === historyAccountId;
      return matchesAcc;
    });
  }, [paidHistory, historyAccountId]);

  // Tab 1: Cycles Pagination
  const totalCyclesPages = Math.max(1, Math.ceil(filteredDueCycles.length / cyclesPageSize));
  const safeCyclesPage = Math.min(Math.max(1, cyclesPage), totalCyclesPages);
  const paginatedDueCycles = useMemo(() => {
    const start = (safeCyclesPage - 1) * cyclesPageSize;
    return filteredDueCycles.slice(start, start + cyclesPageSize);
  }, [filteredDueCycles, safeCyclesPage, cyclesPageSize]);

  // Tab 2: Single Lessons Pagination
  const totalSingleLessonsPages = Math.max(1, Math.ceil(unpaidSingleLessons.length / singleLessonsPageSize));
  const safeSingleLessonsPage = Math.min(Math.max(1, singleLessonsPage), totalSingleLessonsPages);
  const paginatedSingleLessons = useMemo(() => {
    const start = (safeSingleLessonsPage - 1) * singleLessonsPageSize;
    return unpaidSingleLessons.slice(start, start + singleLessonsPageSize);
  }, [unpaidSingleLessons, safeSingleLessonsPage, singleLessonsPageSize]);

  // Tab 3: In-Progress Pagination
  const totalInProgressPages = Math.max(1, Math.ceil(filteredInProgressCycles.length / inProgressPageSize));
  const safeInProgressPage = Math.min(Math.max(1, inProgressPage), totalInProgressPages);
  const paginatedInProgressCycles = useMemo(() => {
    const start = (safeInProgressPage - 1) * inProgressPageSize;
    return filteredInProgressCycles.slice(start, start + inProgressPageSize);
  }, [filteredInProgressCycles, safeInProgressPage, inProgressPageSize]);

  // Tab 4: History Pagination
  const totalHistoryPages = Math.max(1, Math.ceil(filteredPaidHistory.length / historyPageSize));
  const safeHistoryPage = Math.min(Math.max(1, historyPage), totalHistoryPages);
  const paginatedPaidHistory = useMemo(() => {
    const start = (safeHistoryPage - 1) * historyPageSize;
    return filteredPaidHistory.slice(start, start + historyPageSize);
  }, [filteredPaidHistory, safeHistoryPage, historyPageSize]);

  // --------------------------------------------------------------------------
  // Bulk "mark all as paid": the two-step confirm must disarm whenever the
  // filtered list (or its page) changes, so an armed confirm never applies
  // to a different set of cycles than the one the teacher saw. Execution
  // itself also shrinks the list (paid cycles leave it), which disarms too.
  useEffect(() => {
    setMarkAllPaidArmed(false);
  }, [searchTerm, selectedGroupId, selectedAccountId, cyclesPage, cyclesPageSize, filteredDueCycles.length]);

  // Bulk "mark all as paid" (cycles tab): marks EVERY filtered cycle across
  // all pages — each item keeps its own card account via handleMarkPaid.
  // Two-step confirm: first tap arms, second tap executes, then one toast.
  // 2026-11-30 P1-11: the toast counts REAL outcomes — every item is
  // attempted inside try/catch and successes/failures are counted, so a
  // partial failure can no longer be reported as "all N cycles paid".
  // F-P2-18: the outcome is awaited per item — markCyclePaymentPaid
  // resolves only after its storage writes settle, so a storage-layer
  // failure is counted as failed instead of being reported as paid.
  const handleMarkAllPaid = async () => {
    if (filteredDueCycles.length === 0) return;
    if (!markAllPaidArmed) {
      setMarkAllPaidArmed(true);
      return;
    }
    // Review20 money P1: needsPricingReview cycles are never bulk-paid
    // at their incomplete amount — they stay for pricing review.
    const items = filteredDueCycles.filter(item => !item.needsPricingReview);
    const count = items.length;
    if (count === 0) {
      setMarkAllPaidArmed(false);
      triggerToast(_t('كل الدورات المعروضة تحتاج مراجعة سعر أولاً — لا يمكن تعليمها مدفوعة بمبلغ ناقص', 'Every listed cycle needs a pricing review first — none can be marked paid at an incomplete amount', 'Alle Zyklen brauchen zuerst eine Preisprüfung'));
      return;
    }
    let succeeded = 0;
    let failed = 0;
    let succeededTotal = 0;
    for (const item of items) {
      try {
        const res = await handleMarkPaid(item);
        if (res.ok) {
          succeeded += 1;
          succeededTotal += money21(item.amountDue);
        } else {
          failed += 1;
        }
      } catch {
        failed += 1;
      }
    }
    setMarkAllPaidArmed(false);
    if (failed === 0) {
      triggerToast(_t(
        `تم تعليم ${count} دورة مدفوعة — إجمالي ${succeededTotal} EGP`,
        `Marked ${count} cycles as paid — total ${succeededTotal} EGP`,
        `${count} Zyklen als bezahlt markiert — gesamt ${succeededTotal} EGP`
      ));
    } else {
      triggerToast(_t(
        `تم تعليم ${succeeded} من ${count} دورة مدفوعة (إجمالي ${succeededTotal} EGP) — تعذّر تعليم ${failed} دورة، أعد المحاولة`,
        `Marked ${succeeded} of ${count} cycles as paid (total ${succeededTotal} EGP) — ${failed} cycle(s) could not be marked, please retry`,
        `${succeeded} von ${count} Zyklen als bezahlt markiert (gesamt ${succeededTotal} EGP) — ${failed} Zyklus/Zyklen konnten nicht markiert werden, bitte erneut versuchen`
      ));
    }
  };

  // ACTIONS
  // --------------------------------------------------------------------------
  const handleMarkPaid = (item: DuePaymentCycle) => {
    // P2-3 (re-review 2026-12-01): a cycle with no amount due is "no
    // price", never "0 due" — it must never be markable as paid. (Due
    // cycles exclude zero cycles, so this is defence in depth.)
    // Review20 money P1: a needsPricingReview cycle's amount excludes
    // lessons whose fee is unknown — paying it would settle ALL its
    // lessons at the incomplete sum and erase the missing fee.
    if (item.needsPricingReview) {
      triggerToast(_t('لا يمكن تعليم هذه الدورة مدفوعة — سعر بعض حصصها غير معروف والمبلغ المعروض ناقص. سجّل السعر أولاً.', 'Cannot mark this cycle paid — some lesson fees are unknown and the shown amount is incomplete. Record the price first.', 'Dieser Zyklus kann nicht bezahlt werden – einige Preise sind unbekannt und der Betrag ist unvollständig.'));
      return Promise.resolve({ ok: false, error: 'pricing-review' });
    }
    if (money21(item.amountDue) <= 0) {
      triggerToast(_t('لا يمكن تعليم الدورة مدفوعة — لا يوجد سعر مسجّل لها. أدخل السعر أولاً.', 'Cannot mark this cycle paid — it has no price recorded. Enter the price first.', 'Dieser Zyklus kann nicht als bezahlt markiert werden – es ist kein Preis hinterlegt. Bitte zuerst den Preis eintragen.'));
      return Promise.resolve({ ok: false, error: 'no-price' });
    }
    const targetAccountId = getCardAccountId(item.id, item.groupId);
    // F-P2-18: return the outcome promise so the bulk handler can count
    // real storage results; single-item callers ignore it (it never rejects).
    return markCyclePaymentPaid({
      studentId: item.studentId,
      studentName: item.studentName,
      groupId: item.groupId,
      groupName: item.groupName,
      amountDue: money21(item.amountDue),
      amountPaid: money21(item.amountDue),
      lessonDates: item.lessonDates,
      lessonIds: item.lessonIds,
      existingPaymentRecordId: item.existingPaymentRecordId,
      // P4: a fresh-lesson share shrinks the record to those lessons
      // so paying it closes the record instead of re-demanding it.
      bundleSize: freshShareBundleSize(item),
      notes: `سداد اشتراك (${item.cycleLength}/${item.cycleLength} حصص)`,
      accountId: targetAccountId
    });
    /* confetti removed */
  };

  // BUG-09 fix (extended P2-3, re-review 2026-12-01): a lesson with no
  // recorded price is NEVER assumed to cost 200 EGP. Block with an
  // explicit error instead of a fictional payment — and a price of 0 IS
  // "no price", so it blocks too instead of marking paid for 0.
  const handleMarkSingleLessonPaid = (lesson: Lesson) => {
    // P7: a cancelled lesson is never payable.
    if (normTok21(lesson.status) === 'cancelled') return;
    if (money21(lesson.amountDue) <= 0) {
      triggerToast(_t('لا يوجد سعر مسجّل لهذه الحصة — أدخل السعر قبل تعليمها مدفوعة', 'This lesson has no price recorded — enter its price before marking it paid', 'Für diese Stunde ist kein Preis hinterlegt – bitte zuerst den Preis eintragen.'));
      return;
    }
    const owner = students.find(s => Boolean(lesson.studentId) && s.id === lesson.studentId);
    if (owner && (isGone21(owner) || isArchived21(owner))) return;
    const targetAccId = getCardAccountId(`lesson_${lesson.id}`, lesson.groupId);
    const due = money21(lesson.amountDue);
    updateLessonPaymentStatus(lesson.id, 'paid', due, targetAccId);
    /* confetti removed */
  };

  const handleMarkNotYet = (item: DuePaymentCycle) => {
    markCyclePaymentNotYet({
      studentId: item.studentId,
      studentName: item.studentName,
      groupId: item.groupId,
      groupName: item.groupName,
      amountDue: money21(item.amountDue),
      lessonDates: item.lessonDates,
      lessonIds: item.lessonIds,
      existingPaymentRecordId: item.existingPaymentRecordId,
      bundleSize: freshShareBundleSize(item)
    });
  };

  // Open Advance Payment Modal
  const openAdvanceModal = (targetStudentId?: string) => {
    const activeSts = students.filter(s => !isGone21(s) && !isArchived21(s));
    const stId = targetStudentId || (activeSts.length > 0 ? activeSts[0].id : '');
    setAdvanceStudentId(stId);
    setAdvanceLessonsCount(4);
    
    const targetStudent = activeSts.find(s => s.id === stId);
    const grp = groups.find(g => g.id === targetStudent?.groupId);
    // X-P1-7: prefill only from a RECORDED price; 0 when unknown (the amount
    // field is editable) — never invent 200 per lesson.
    const unitPrice = targetStudent ? (getRealPricePerSession(targetStudent, grp) ?? 0) : 0;
    setAdvanceCustomAmount(unitPrice * 4);
    
    const defaultAcc = getCardAccountId(`adv_${stId}`, targetStudent?.groupId);
    setAdvanceAccountId(defaultAcc);
    setAdvanceNotes(`سداد مقدماً (عدد 4 حصص)`);
    setAdvanceModalOpen(true);
  };

  const handleUpdateAdvanceLessonsCount = (count: number) => {
    const validCount = Math.max(1, count);
    setAdvanceLessonsCount(validCount);
    const targetStudent = students.find(s => s.id === advanceStudentId);
    const grp = groups.find(g => g.id === targetStudent?.groupId);
    // X-P1-7: prefill only from a RECORDED price; 0 when unknown — never invent 200.
    const unitPrice = targetStudent ? (getRealPricePerSession(targetStudent, grp) ?? 0) : 0;
    setAdvanceCustomAmount(unitPrice * validCount);
    setAdvanceNotes(`سداد مقدماً (عدد ${validCount} حصص)`);
  };

  const handleSelectAdvanceStudent = (stId: string) => {
    setAdvanceStudentId(stId);
    const targetStudent = students.find(s => s.id === stId);
    const grp = groups.find(g => g.id === targetStudent?.groupId);
    // X-P1-7: prefill only from a RECORDED price; 0 when unknown — never invent 200.
    const unitPrice = targetStudent ? (getRealPricePerSession(targetStudent, grp) ?? 0) : 0;
    setAdvanceCustomAmount(unitPrice * advanceLessonsCount);
    const defaultAcc = getCardAccountId(`adv_${stId}`, targetStudent?.groupId);
    setAdvanceAccountId(defaultAcc);
  };

  const handleConfirmAdvancePayment = () => {
    // S8-60: a zero/negative advance is not a payment — never confirm it.
    if (!(advanceCustomAmount > 0)) return;
    const targetStudent = students.find(s => s.id === advanceStudentId);
    if (!targetStudent || isGone21(targetStudent) || isArchived21(targetStudent)) return;
    const grp = groups.find(g => g.id === targetStudent.groupId);
    if (grp && (isGone21(grp) || isArchived21(grp))) return;

    recordAdvancePayment({
      studentId: targetStudent.id,
      studentName: targetStudent.name,
      groupId: targetStudent.groupId || grp?.id || '',
      groupName: grp?.name || 'مجموعة عامة',
      numberOfLessons: advanceLessonsCount,
      amount: advanceCustomAmount,
      accountId: resolveFinanceAccountId(advanceAccountId || selectedAccountId, financeAccounts),
      notes: advanceNotes
    });

    setAdvanceModalOpen(false);
  };

  const handleConfirmExemptCycle = () => {
    if (!exemptModalCycle) return;
    exemptCyclePayment({
      studentId: exemptModalCycle.studentId,
      studentName: exemptModalCycle.studentName,
      groupId: exemptModalCycle.groupId,
      groupName: exemptModalCycle.groupName,
      lessonIds: exemptModalCycle.lessonIds,
      existingPaymentRecordId: exemptModalCycle.existingPaymentRecordId,
      notes: exemptNotes || 'إعفاء من الدفع ومسح الاستحقاق'
    });
    setExemptModalCycle(null);
    setExemptNotes('');
  };

  const handleConfirmExemptLesson = () => {
    if (!exemptModalLesson) return;
    exemptSingleLesson(exemptModalLesson.id, exemptNotes || 'إعفاء من الدفع للحصة الفردية ومسح الاستحقاق');
    setExemptModalLesson(null);
    setExemptNotes('');
  };

  // WhatsApp Parent Message Generator with dynamic language selection
  const generateWhatsAppMessage = (item: DuePaymentCycle, lang: 'ar' | 'en' | 'de' = noticeLanguage) => {
    // Review19 #11: only REAL completed lessons reach the parent —
    // virtual mid-package slots (estimated dates) never pose as
    // completed, and the lesson count matches the amount.
    const noticeDates = whatsappNoticeLessonDates(item);
    const noticeLessonCount = whatsappNoticeLessonCount(item);
    const datesFormatted = noticeDates.length > 0
      ? noticeDates.map(d => {
          const chip = formatLessonDateChip(d);
          if (lang === 'ar') {
            return `• ${chip.replace(/Session/gi, 'حصة')}`;
          }
          if (lang === 'de') {
            return `• ${chip.replace(/Session/gi, 'Lektion')}`;
          }
          return `• ${chip}`;
        }).join('\n')
      : (lang === 'ar' ? 'تواريخ الحصص المكتملة' : lang === 'en' ? 'Completed lesson dates' : 'Abgeschlossene Lektionstermine');

    const isSingle = noticeLessonCount <= 1;
    const stObj = students.find(s => Boolean(item.studentId) && s.id === item.studentId);
    const targetGrp = groups.find(g => g.id === item.groupId);
    const effRecurrence = stObj?.scheduleRecurrence || targetGrp?.scheduleRecurrence;
    const recTagEn = effRecurrence === 'biweekly_a' ? ' (Bi-weekly A)' : effRecurrence === 'biweekly_b' ? ' (Bi-weekly B)' : '';
    const recTagDe = effRecurrence === 'biweekly_a' ? ' (Alle 2 Wochen A)' : effRecurrence === 'biweekly_b' ? ' (Alle 2 Wochen B)' : '';
    const recTagAr = effRecurrence === 'biweekly_a' ? ' (أسبوع أ)' : effRecurrence === 'biweekly_b' ? ' (أسبوع ب)' : '';

    const englishStudentName = stObj?.certificateName || stObj?.displayNameEn || stObj?.nameEn;
    const studentDisplayName = (lang === 'en' || lang === 'de')
      ? (englishStudentName || item.studentName)
      : (stObj?.displayNameAr || stObj?.nameAr || item.studentName);

    if (lang === 'en') {
      const enG = getTimeBasedGreeting('en', { recipientName: 'Dear Parent' });
      return `${enG}\n\nNotice of ${isSingle ? 'Lesson Payment Due' : 'Course Cycle Completion & Payment Due'} 📚\n\nStudent: ${studentDisplayName}\n${item.groupName ? `Group: ${item.groupName}${recTagEn}\n` : ''}Amount Due: ${money21(item.amountDue)} ${currency} (${noticeLessonCount} lesson${noticeLessonCount > 1 ? 's' : ''})\n\nCompleted Lesson Dates:\n${datesFormatted}\n\nThank you for your cooperation!`;
    }

    if (lang === 'de') {
      const deG = getTimeBasedGreeting('de', { recipientName: 'Sehr geehrte Eltern' });
      return `${deG}\n\nBenachrichtigung über ${isSingle ? 'Lektionsfälligkeit' : 'Kurssitzungsabschluss & Fälligkeit'} 📚\n\nSchüler/in: ${studentDisplayName}\n${item.groupName ? `Gruppe: ${item.groupName}${recTagDe}\n` : ''}Fälliger Betrag: ${money21(item.amountDue)} ${currency} (${noticeLessonCount} Lektion${noticeLessonCount > 1 ? 'en' : ''})\n\nAbgeschlossene Termine:\n${datesFormatted}\n\nVielen Dank für Ihre Zusammenarbeit!`;
    }

    const arG = getTimeBasedGreeting('ar', { style: 'egyptian' });
    return `${arG}\n\nإشعار ${isSingle ? 'استحقاق سداد الحصة الدراسية' : 'اكتمال الدورة الدراسية واستحقاق السداد'} 📚\n\nالطالب/ة: ${studentDisplayName}\n${item.groupName ? `المجموعة: ${item.groupName}${recTagAr}\n` : ''}المبلغ المستحق: ${money21(item.amountDue)} ${currency} (${noticeLessonCount > 1 ? `عدد ${noticeLessonCount} حصص` : 'حصة واحدة'})\n\nتاريخ الحصص المكتملة:\n${datesFormatted}\n\nشاكرين ومقدرين حسن تعاونكم معنا للتسديد.`;
  };

  const handleCopyMessage = async (msg: string) => {
    if (!(await copyText(msg))) { triggerToast(_t('تعذّر النسخ — انسخ النص يدوياً', 'Copy failed — copy the text manually', 'Kopieren fehlgeschlagen – Text manuell kopieren')); return; }
    setCopiedSuccess(true);
    setTimeout(() => setCopiedSuccess(false), 2500);
  };

  const handleOpenWhatsApp = async (phone: string, msg: string) => {
    const stName = selectedCycleForWhatsApp?.studentName || 'طالب';
    await saveToPhoneSubfolderAndRegister({
      title: `إشعار استحقاق سداد (واتساب): ${stName}`,
      fileName: `Payment_Notice_${stName}_${formatLocalDate()}_${formatLocalTimeCompact()}.txt`,
      category: 'finance',
      actionType: 'whatsapp',
      format: 'txt',
      textContent: msg,
      studentId: selectedCycleForWhatsApp?.studentId,
      studentName: stName,
      groupId: selectedCycleForWhatsApp?.groupId,
      groupName: selectedCycleForWhatsApp?.groupName,
      recipientPhone: phone,
      showNativeToast: true
    });
    const url = buildWhatsAppUrl(phone, msg);
    openWhatsAppUrl(url);
  };

  return (
    <div className="space-y-2 sm:space-y-2.5 font-sans w-full">
      {/* Auto Payment Detection — Phase 1 (2026-12-11): manual InstaPay
          scan + one confirmation card per transfer. Recording happens
          ONLY from the teacher's tap, via the existing markCyclePaymentPaid
          path — never automatically. */}
      <AutoPaymentDetectionCard
        students={students}
        dueCycles={dueCycles}
        financeAccounts={financeAccounts}
        markCyclePaymentPaid={markCyclePaymentPaid}
        triggerToast={triggerToast}
        _t={_t}
      />
      {/* 1. TABS STRIP (HOD HUB STYLE) + COMPACT PREPAID BUTTON */}
      <div className="flex w-full items-center justify-between gap-1 sm:gap-1.5 bg-surface p-1 rounded-xl border border-surface-border shadow-2xs">
        {/* Tabs */}
        <div className="flex items-center gap-1 flex-1 min-w-0 overflow-x-auto no-scrollbar">
          {[
            {
              id: 'cycles' as const,
              title: _t('الدورات', 'Due Cycles', 'Fällige Zyklen'),
              icon: Clock,
            },
            {
              id: 'single_lessons' as const,
              title: _t('فردية', 'Single Lessons', 'Einzellektionen'),
              icon: BookOpen,
            },
            {
              id: 'in_progress' as const,
              title: _t('مرنة', 'In-Progress', 'Laufend'),
              icon: Sparkles,
            },
            {
              id: 'history' as const,
              title: _t('السجل', 'History', 'Historie'),
              icon: History,
            },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative h-11 flex items-center justify-center rounded-lg transition-all duration-200 cursor-pointer select-none ${
                  isActive
                    ? 'bg-primary text-white px-2.5 sm:px-3 gap-1.5 shadow-xs font-black shrink-0'
                    : 'flex-1 min-w-0 text-text-muted hover:bg-surface-hover hover:text-text-main'
                }`}
                title={tab.title}
                aria-label={tab.title}
              >
                <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                {isActive && (
                  <span className="text-[11px] font-bold whitespace-nowrap overflow-hidden">
                    {tab.title}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Small Prepaid Button */}
        <button
          type="button"
          onClick={() => openAdvanceModal()}
          className="h-11 px-2.5 sm:px-3 bg-primary-soft hover:bg-primary/20 active:scale-95 text-primary border border-primary-border rounded-lg text-xs font-black flex items-center gap-1.5 shrink-0 transition-all cursor-pointer"
          title={_t('سداد حصص مقدماً (Prepaid)', 'Prepaid Lessons', 'Vorauszahlung')}
        >
          <Coins className="w-3.5 h-3.5 text-primary shrink-0" />
          <span className="text-[11px] font-bold hidden xs:inline whitespace-nowrap">
            {_t('دفع مقدم', 'Prepaid', 'Voraus')}
          </span>
        </button>
      </div>

      {/* 2. COMPACT SEARCH & FILTER BAR (SINGLE ULTRA-SLIM ROW) */}
      <div className="flex items-center gap-1.5 p-1 bg-surface rounded-xl border border-surface-border shadow-2xs text-xs">
        {/* Live Search */}
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-text-muted absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={_t('بحث...', 'Search...', 'Suchen...')}
            className="w-full h-11 pr-7 pl-6 bg-background border border-surface-border rounded-lg text-[11px] font-bold text-text-main placeholder:text-text-muted/60 focus:outline-none focus:ring-1 focus:ring-primary transition-all"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute left-1.5 top-1/2 -translate-y-1/2 p-0.5 text-text-muted hover:text-text-main rounded cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Filter by Group */}
        {groups.length > 0 && (
          <select
            value={selectedGroupId}
            onChange={(e) => setSelectedGroupId(e.target.value)}
            className="h-11 px-1.5 bg-background border border-surface-border rounded-lg text-[11px] font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer max-w-[85px] xs:max-w-[110px] sm:max-w-[140px] truncate"
            title={_t('تصفية حسب المجموعة', 'Filter by group', 'Nach Gruppe filtern')}
          >
            <option value="all">{_t('كل المجموعات', 'All Groups', 'Alle')}</option>
            {groups.filter(g => g && !isGone21(g) && !isArchived21(g)).map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )}

        {/* Filter / Destination Account */}
        {activeTab === 'history' ? (
          <select
            value={historyAccountId}
            onChange={(e) => setHistoryAccountId(e.target.value)}
            className="h-11 px-1.5 bg-background border border-surface-border rounded-lg text-[11px] font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer max-w-[90px] xs:max-w-[115px] sm:max-w-[150px] truncate"
            title={_t('تصفية حسب الخزينة', 'Filter by account', 'Nach Konto filtern')}
          >
            <option value="all">{_t('كل الحسابات', 'All Accounts', 'Alle Konten')}</option>
            {financeAccounts.filter((a) => !isGone21(a) && isActive21(a.isActive)).map((acc) => (
              <option key={acc.id} value={acc.id}>
                {normTok21(acc.type) === 'cash' ? '💵 ' : normTok21(acc.type) === 'wallet' ? '📱 ' : normTok21(acc.type) === 'bank' ? '🏦 ' : '💳 '}
                {acc.name}
              </option>
            ))}
          </select>
        ) : (
          financeAccounts.length > 0 && (
            <select
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="h-11 px-1.5 bg-background border border-surface-border rounded-lg text-[11px] font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer max-w-[90px] xs:max-w-[115px] sm:max-w-[150px] truncate"
              title={_t('الحساب الافتراضي للتحصيل', 'Default collection account', 'Standard-Konto')}
            >
              {financeAccounts.filter((a) => !isGone21(a) && isActive21(a.isActive)).map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {normTok21(acc.type) === 'cash' ? '💵 ' : normTok21(acc.type) === 'wallet' ? '📱 ' : normTok21(acc.type) === 'bank' ? '🏦 ' : '💳 '}
                  {acc.name}
                </option>
              ))}
            </select>
          )
        )}
      </div>

      {/* ========================================================================= */}
      {/* PAYMENT CARDS SECTION (ON TOP)                                            */}
      {/* ========================================================================= */}

      {/* TAB 1: DUE PAYMENT CYCLES */}
      {activeTab === 'cycles' && (
        <div className="space-y-3">
          {filteredDueCycles.length === 0 ? (
            <div className="py-10 sm:py-16 text-center flex flex-col items-center justify-center space-y-3 bg-surface border border-surface-border rounded-2xl">
              <div className="relative mb-1">
                <div className="absolute inset-0 bg-primary/20 rounded-full blur-xl pointer-events-none" />
                <div className="w-14 h-14 bg-primary-soft text-primary rounded-2xl flex items-center justify-center mx-auto relative z-10 shadow-2xs border border-primary-border/30 rotate-2">
                  <CheckCircle2 className="w-7 h-7 -rotate-2" />
                </div>
              </div>
              <div className="space-y-1 relative z-10">
                <h3 className="text-sm sm:text-base font-black text-text-main tracking-tight">
                  {t('payments_no_due_title') || t('payments_no_due')}
                </h3>
                <p className="text-xs text-text-muted max-w-md mx-auto leading-relaxed">
                  {t('payments_no_due_desc') || t('payments_no_due_sub')}
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Bulk "mark all as paid": summary of the current FILTERED list
                  (all pages) + two-step confirm button. */}
              <div className="flex flex-wrap items-center gap-2 bg-surface border border-surface-border rounded-2xl px-3 py-2.5">
                <div className="flex-1 min-w-[140px] text-xs sm:text-sm font-black text-text-main">
                  {_t(
                    `${filteredDueCycles.length} دورة مستحقة — إجمالي ${totalAmountDue} EGP`,
                    `${filteredDueCycles.length} due cycles — total ${totalAmountDue} EGP`,
                    `${filteredDueCycles.length} fällige Zyklen — gesamt ${totalAmountDue} EGP`
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleMarkAllPaid}
                  className={markAllPaidArmed
                    ? "min-h-11 px-3 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white rounded-xl font-black text-xs shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    : "min-h-11 px-3 bg-primary hover:bg-primary-hover active:scale-95 text-white rounded-xl font-black text-xs shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5"}
                  title={markAllPaidArmed
                    ? _t('اضغط مرة أخرى للتأكيد', 'Tap again to confirm', 'Zum Bestätigen erneut tippen')
                    : _t('تعليم كل الدورات الظاهرة كمدفوعة', 'Mark all shown cycles as paid', 'Alle angezeigten Zyklen als bezahlt markieren')}
                >
                  <CheckCheck className="w-4 h-4 stroke-[3] shrink-0" />
                  <span>
                    {markAllPaidArmed
                      ? _t(
                          `تأكيد؟ تعليم ${bulkPayableCycles.length} دورة مدفوعة — ${bulkPayableTotal} EGP`,
                          `Confirm? Mark ${bulkPayableCycles.length} cycles as paid — ${bulkPayableTotal} EGP`,
                          `Bestätigen? ${bulkPayableCycles.length} Zyklen als bezahlt markieren — ${bulkPayableTotal} EGP`
                        )
                      : _t('تعليم الكل كمدفوع', 'Mark all as paid', 'Alle als bezahlt markieren')}
                  </span>
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
                {paginatedDueCycles.map((item, idx) => {
                const studentAdvanceInfo = getAdvanceBadgeInfo(students.find(s => s.id === item.studentId), item.studentId, payments, lessons, undefined, groups);
                const targetAccountId = getCardAccountId(item.id, item.groupId);
                const grp = groups.find(g => g.id === item.groupId);
                const duration = grp?.duration || 60;
                const rawDate = item.lessonDates[item.lessonDates.length - 1] || item.lessonDates[0] || todayStr;
                const cleanDate = extractCleanDate(item.lessonDates.length > 0 ? item.lessonDates : rawDate);
                const latestSessionNum = (() => {
                  if (!item.lessonDates || item.lessonDates.length === 0) return item.cycleLength;
                  const lastDate = item.lessonDates[item.lessonDates.length - 1];
                  const match = lastDate.match(/Session (\d+)\//);
                  if (match) return parseInt(match[1], 10);
                  return Math.min(item.cycleLength, item.lessonDates.length);
                })();

                const sessionText = item.cycleLength > 1 
                  ? `${latestSessionNum}/${item.cycleLength}`
                  : '1/1';

                return (
                  <div
                    key={`${item.id}_${idx}`}
                    className="bg-surface p-3 rounded-[16px] border border-surface-border hover:border-primary/40 transition-all shadow-2xs space-y-2 flex flex-col justify-between"
                  >
                    {/* 1. CARD HEADER */}
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => openStudentGroup(item.studentId, item.groupId, item.groupName)}
                          className="min-w-0 flex-1 text-sm font-black text-text-main truncate hover:text-primary hover:underline text-right cursor-pointer bg-transparent border-0 p-0"
                          title="عرض مجموعة الطالب"
                        >
                          {item.studentName}
                        </button>
                        {(() => {
                          const itemSt = students.find(s => s.id === item.studentId || (s.name && item.studentName && s.name.trim().toLowerCase() === item.studentName.trim().toLowerCase()));
                          const itemRec = itemSt?.scheduleRecurrence || groups.find(g => g.id === item.groupId)?.scheduleRecurrence;
                          return (
                            <span 
                              onClick={() => openStudentGroup(item.studentId, item.groupId, item.groupName)}
                              className="px-1.5 py-0.5 rounded-full bg-surface-hover text-text-muted text-[10px] font-bold shrink-0 truncate max-w-[140px] border border-surface-border/40 cursor-pointer hover:bg-primary-soft hover:text-primary transition-colors"
                              title="عرض تفاصيل المجموعة"
                            >
                              {item.groupName}
                              {itemRec === 'biweekly_a' && ' 🅰️'}
                              {itemRec === 'biweekly_b' && ' 🅱️'}
                            </span>
                          );
                        })()}
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-base sm:text-lg font-black text-primary font-mono leading-none">
                          {money21(item.amountDue)}
                        </span>
                        <span className="text-[10.5px] font-bold text-text-muted ml-1">
                          {currency}
                        </span>
                      </div>
                    </div>

                    {/* 2. ACCOUNT & CREDITS ROW */}
                    {(studentAdvanceInfo.remainingAdvanceLessons > 0 || financeAccounts.length > 0) && (
                      <div className="flex items-center justify-between gap-2 min-h-9">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {studentAdvanceInfo.remainingAdvanceLessons > 0 && (
                            <span className="h-6 px-1.5 rounded-md bg-primary-soft text-primary font-bold text-[9.5px] border border-primary-border flex items-center gap-1 shrink-0">
                              <Coins className="w-2.5 h-2.5 text-primary shrink-0" />
                              <span>{studentAdvanceInfo.remainingAdvanceLessons} {_t('حصص رصيد', 'credits', 'Guthaben')}</span>
                            </span>
                          )}
                        </div>

                        {/* 6. ACCOUNT INLINE CHIP */}
                        {financeAccounts.length > 0 && (
                          <div className="relative inline-flex items-center shrink-0">
                            <select
                              value={targetAccountId}
                              onChange={(e) => setCardAccountMap(prev => ({ ...prev, [item.id]: e.target.value }))}
                              className="h-9 pl-1.5 pr-4 bg-surface-hover/80 hover:bg-surface-hover border border-surface-border rounded-lg text-[10.5px] font-bold text-text-muted hover:text-text-main appearance-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors max-w-[130px] truncate"
                              title={_t('تغيير حساب الإيداع', 'Change deposit account', 'Konto ändern')}
                            >
                              {financeAccounts.filter(a => !isGone21(a) && isActive21(a.isActive)).map(acc => (
                                <option key={acc.id} value={acc.id}>
                                  {normTok21(acc.type) === 'cash' ? '💵' : normTok21(acc.type) === 'wallet' ? '📱' : normTok21(acc.type) === 'bank' ? '🏦' : '💳'} {acc.name}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="w-2.5 h-2.5 text-text-muted absolute right-1 pointer-events-none" />
                          </div>
                        )}
                      </div>
                    )}

                    {/* 3. LESSON INFO ROW */}
                    <div className="flex items-center gap-3 text-[11px] font-mono text-text-muted">
                      <span className="flex items-center gap-1 shrink-0">
                        <span>📅</span>
                        <span>{cleanDate}</span>
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        <span>📖</span>
                        <span>Session {sessionText}</span>
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        <span>⏱</span>
                        <span>{duration}m</span>
                      </span>
                    </div>

                    {/* Review20 money P1: incomplete historical price warning */}
                    {item.needsPricingReview && (
                      <p className="text-[10.5px] font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2 py-1.5" role="alert">
                        {_t('⚠️ سعر بعض الحصص غير معروف — المبلغ المعروض ناقص ولا يمكن تعليمه مدفوعاً حتى تسجيل السعر', '⚠️ Some lesson fees are unknown — the shown amount is incomplete and cannot be marked paid until the price is recorded', '⚠️ Einige Preise sind unbekannt – der Betrag ist unvollständig')}
                        {item.pricingReviewReason ? <span className="block font-semibold opacity-80">{item.pricingReviewReason}</span> : null}
                      </p>
                    )}

                    {/* 5. PROGRESS BAR (SHOW ONLY IF TOTAL LESSONS > 1) */}
                    {item.cycleLength > 1 && (
                      <div className="w-full h-1 bg-surface-hover rounded-full overflow-hidden">
                        <div className="h-full bg-primary rounded-full w-full" />
                      </div>
                    )}

                    {/* 7. ACTION BUTTONS: [ PAID ] + [ Parent Icon ] [ Advance Icon ] [ Exempt Icon ] */}
                    <div className="flex items-center gap-1.5 pt-1">
                      {/* PAID button (Primary, full width) */}
                      <button
                        type="button"
                        onClick={() => handleMarkPaid(item)}
                        disabled={!!item.needsPricingReview}
                        className="flex-1 h-11 px-3 bg-primary hover:bg-primary-hover active:scale-95 text-white rounded-xl font-black text-xs shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                        title={item.needsPricingReview ? _t('سعر بعض الحصص غير معروف — سجّل السعر أولاً', 'Some lesson fees are unknown — record the price first', 'Einige Preise sind unbekannt') : t('payments_paid_btn')}
                      >
                        <Check className="w-4 h-4 stroke-[3] shrink-0" />
                        <span>{_t('تم السداد', 'PAID', 'Bezahlt')}</span>
                      </button>

                      {/* Parent WhatsApp button (Icon only) */}
                      <button
                        type="button"
                        disabled={!!item.needsPricingReview}
                        onClick={() => setSelectedCycleForWhatsApp(item)}
                        className="w-11 h-11 shrink-0 bg-surface hover:bg-primary-soft text-text-muted hover:text-primary active:scale-95 border border-surface-border hover:border-primary-border rounded-xl transition-all cursor-pointer flex items-center justify-center"
                        title={t('payments_parent_notice')}
                      >
                        <Send className="w-4 h-4 shrink-0" />
                      </button>

                      {/* Advance button (Icon only) */}
                      <button
                        type="button"
                        onClick={() => openAdvanceModal(item.studentId)}
                        className="w-11 h-11 shrink-0 bg-surface hover:bg-primary-soft text-text-muted hover:text-primary active:scale-95 border border-surface-border hover:border-primary-border rounded-xl transition-all cursor-pointer flex items-center justify-center"
                        title={_t('تسجيل حصص مدفوعة مقدماً', 'Pay lessons in advance', 'Vorauszahlung')}
                      >
                        <Coins className="w-4 h-4 shrink-0" />
                      </button>

                      {/* Exempt button (Icon only) */}
                      <button
                        type="button"
                        onClick={() => {
                          setExemptModalCycle(item);
                          setExemptNotes('');
                        }}
                        className="w-11 h-11 shrink-0 bg-surface hover:bg-primary-soft text-text-muted hover:text-primary active:scale-95 border border-surface-border hover:border-primary-border rounded-xl transition-all cursor-pointer flex items-center justify-center"
                        title={_t('إعفاء من الدفع ومسح الاستحقاق', 'Exempt and clear due', 'Von Zahlung befreien')}
                      >
                        <ShieldX className="w-4 h-4 shrink-0" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <Pagination
              currentPage={safeCyclesPage}
              totalPages={totalCyclesPages}
              totalItems={filteredDueCycles.length}
              pageSize={cyclesPageSize}
              onPageChange={(page) => setCyclesPage(page)}
              onPageSizeChange={(size) => setCyclesPageSize(size)}
              pageSizeOptions={[9, 15, 24, 48]}
              itemName={_t('دورة مستحقة', 'due cycles', 'fällige Zyklen')}
              className="mt-3"
            />
          </>
          )}
        </div>
      )}

      {/* TAB 2: INDIVIDUAL DUE LESSONS */}
      {activeTab === 'single_lessons' && (
        <div className="space-y-3">
          {unpaidSingleLessons.length === 0 ? (
            <div className="py-10 sm:py-16 text-center flex flex-col items-center justify-center space-y-3 bg-surface border border-surface-border rounded-2xl">
              <div className="w-12 h-12 bg-primary-soft text-primary rounded-2xl flex items-center justify-center mx-auto shadow-2xs">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm sm:text-base font-black text-text-main">
                  {_t('لا توجد حصص فردية مستحقة السداد', 'No individual lessons due for payment', 'Keine fälligen Einzellektionen')}
                </h3>
                <p className="text-xs text-text-muted max-w-md mx-auto">
                  {_t('جميع الحصص الفردية مسددة بالكامل أو مضافة للدورات المستحقة.', 'All individual lessons are settled or tracked in cycles.', 'Alle Einzellektionen sind bezahlt.')}
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
                {paginatedSingleLessons.map((lesson) => {
                // X-P1-7: no recorded price → no invented 200; the card shows '—'
                // (the due filter already keeps unpriced lessons out — this is
                // defence in depth, so no path can render a made-up amount).
                const due = lesson.amountDue !== undefined && lesson.amountDue !== null && typeof lesson.amountDue !== 'boolean' && money21(lesson.amountDue) > 0 ? money21(lesson.amountDue) : null;
                const paid = money21(lesson.amountPaid);
                const remaining = due === null ? null : Math.max(0, due - paid);
                const cardKey = `lesson_${lesson.id}`;
                const targetAccountId = getCardAccountId(cardKey, lesson.groupId);
                const student = students.find(s => s.id === lesson.studentId || s.name === lesson.studentName);
                const studentAdvanceInfo = getAdvanceBadgeInfo(student, lesson.studentId || student?.id, payments, lessons, undefined, groups);
                const cleanDate = extractCleanDate(formatDateDisplay(lesson.date));
                const duration = lesson.duration || 60;
                const displayName = lesson.studentName || student?.name || lesson.groupName || lesson.title;
                const groupLabel = lesson.groupName || (lesson.isQuickLesson ? _t('سريعة', 'Quick', 'Schnell') : _t('فردية', 'Private', 'Einzel'));

                return (
                  <div
                    key={lesson.id}
                    className="bg-surface p-3 rounded-[16px] border border-surface-border hover:border-primary/40 transition-all shadow-2xs space-y-2 flex flex-col justify-between"
                  >
                    {/* 1. CARD HEADER */}
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => openStudentGroup(lesson.studentId, lesson.groupId, lesson.groupName)}
                          className="min-w-0 flex-1 text-sm font-black text-text-main truncate hover:text-primary hover:underline text-right cursor-pointer bg-transparent border-0 p-0"
                          title="عرض مجموعة الطالب"
                        >
                          {displayName}
                        </button>
                        <span 
                          onClick={() => openStudentGroup(lesson.studentId, lesson.groupId, lesson.groupName)}
                          className="px-1.5 py-0.5 rounded-full bg-surface-hover text-text-muted text-[10px] font-bold shrink-0 truncate max-w-[120px] border border-surface-border/40 cursor-pointer hover:bg-primary-soft hover:text-primary transition-colors"
                          title="عرض تفاصيل المجموعة"
                        >
                          {groupLabel}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-base sm:text-lg font-black text-primary font-mono leading-none">
                          {remaining ?? '—'}
                        </span>
                        <span className="text-[10.5px] font-bold text-text-muted ml-1">
                          {remaining === null ? _t('سعر ناقص', 'no price', 'kein Preis') : currency}
                        </span>
                      </div>
                    </div>

                    {/* 2. ACCOUNT & CREDITS ROW */}
                    {(studentAdvanceInfo.remainingAdvanceLessons > 0 || financeAccounts.length > 0) && (
                      <div className="flex items-center justify-between gap-2 min-h-9">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {studentAdvanceInfo.remainingAdvanceLessons > 0 && (
                            <span className="h-6 px-1.5 rounded-md bg-primary-soft text-primary font-bold text-[9.5px] border border-primary-border flex items-center gap-1 shrink-0">
                              <Coins className="w-2.5 h-2.5 text-primary shrink-0" />
                              <span>{studentAdvanceInfo.remainingAdvanceLessons} {_t('حصص رصيد', 'credits', 'Guthaben')}</span>
                            </span>
                          )}
                        </div>

                        {/* 6. ACCOUNT INLINE CHIP */}
                        {financeAccounts.length > 0 && (
                          <div className="relative inline-flex items-center shrink-0">
                            <select
                              value={targetAccountId}
                              onChange={(e) => setCardAccountMap(prev => ({ ...prev, [cardKey]: e.target.value }))}
                              className="h-9 pl-1.5 pr-4 bg-surface-hover/80 hover:bg-surface-hover border border-surface-border rounded-lg text-[10.5px] font-bold text-text-muted hover:text-text-main appearance-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors max-w-[130px] truncate"
                              title={_t('تغيير حساب الإيداع', 'Change deposit account', 'Konto ändern')}
                            >
                              {financeAccounts.filter(a => !isGone21(a) && isActive21(a.isActive)).map(acc => (
                                <option key={acc.id} value={acc.id}>
                                  {normTok21(acc.type) === 'cash' ? '💵' : normTok21(acc.type) === 'wallet' ? '📱' : normTok21(acc.type) === 'bank' ? '🏦' : '💳'} {acc.name}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="w-2.5 h-2.5 text-text-muted absolute right-1 pointer-events-none" />
                          </div>
                        )}
                      </div>
                    )}

                    {/* 3. LESSON INFO ROW */}
                    <div className="flex items-center gap-3 text-[11px] font-mono text-text-muted">
                      <span className="flex items-center gap-1 shrink-0">
                        <span>📅</span>
                        <span>{cleanDate}</span>
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        <span>📖</span>
                        <span>Session 1/1</span>
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        <span>⏱</span>
                        <span>{duration}m</span>
                      </span>
                    </div>

                    {/* 5. PROGRESS BAR: HIDE COMPLETELY FOR 1 LESSON (RULE 5) */}

                    {/* 7. ACTION BUTTONS: [ PAID ] + [ Parent Icon ] [ Advance Icon ] [ Exempt Icon ] */}
                    <div className="flex items-center gap-1.5 pt-1">
                      {/* PAID button (Primary, full width) */}
                      <button
                        type="button"
                        onClick={() => handleMarkSingleLessonPaid(lesson)}
                        className="flex-1 h-11 px-3 bg-primary hover:bg-primary-hover active:scale-95 text-white rounded-xl font-black text-xs shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
                        title={_t('سداد الحصة الآن', 'Mark Lesson as Paid', 'Als bezahlt markieren')}
                      >
                        <Check className="w-4 h-4 stroke-[3] shrink-0" />
                        <span>{_t('تم السداد', 'PAID', 'Bezahlt')}</span>
                      </button>

                      {/* Parent WhatsApp button (Icon only) */}
                      <button
                        type="button"
                        onClick={() => handleSingleLessonWhatsApp(lesson)}
                        className="w-11 h-11 shrink-0 bg-surface hover:bg-primary-soft text-text-muted hover:text-primary active:scale-95 border border-surface-border hover:border-primary-border rounded-xl transition-all cursor-pointer flex items-center justify-center"
                        title={t('payments_parent_notice')}
                      >
                        <Send className="w-4 h-4 shrink-0" />
                      </button>

                      {/* Advance button (Icon only) */}
                      <button
                        type="button"
                        onClick={() => openAdvanceModal(lesson.studentId || student?.id || '')}
                        className="w-11 h-11 shrink-0 bg-surface hover:bg-primary-soft text-text-muted hover:text-primary active:scale-95 border border-surface-border hover:border-primary-border rounded-xl transition-all cursor-pointer flex items-center justify-center"
                        title={_t('تسجيل حصص مدفوعة مقدماً', 'Pay lessons in advance', 'Vorauszahlung')}
                      >
                        <Coins className="w-4 h-4 shrink-0" />
                      </button>

                      {/* Exempt button (Icon only) */}
                      <button
                        type="button"
                        onClick={() => {
                          setExemptModalLesson(lesson);
                          setExemptNotes('');
                        }}
                        className="w-11 h-11 shrink-0 bg-surface hover:bg-primary-soft text-text-muted hover:text-primary active:scale-95 border border-surface-border hover:border-primary-border rounded-xl transition-all cursor-pointer flex items-center justify-center"
                        title={_t('إعفاء من الدفع ومسح الحصة', 'Exempt and clear lesson', 'Lektion befreien')}
                      >
                        <ShieldX className="w-4 h-4 shrink-0" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <Pagination
              currentPage={safeSingleLessonsPage}
              totalPages={totalSingleLessonsPages}
              totalItems={unpaidSingleLessons.length}
              pageSize={singleLessonsPageSize}
              onPageChange={(page) => setSingleLessonsPage(page)}
              onPageSizeChange={(size) => setSingleLessonsPageSize(size)}
              pageSizeOptions={[9, 15, 24, 48]}
              itemName={_t('حصة فردية مستحقة', 'due single lessons', 'fällige Einzellektionen')}
              className="mt-3"
            />
          </>
          )}
        </div>
      )}

      {/* TAB 3: IN-PROGRESS / PRORATED BILLING */}
      {activeTab === 'in_progress' && (
        <div className="space-y-3">
          <div className="bg-surface-hover/30 p-3 rounded-xl border border-surface-border flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-primary shrink-0" />
            <p className="text-xs text-text-muted">
              {_t('يمكنك إنهاء الدورة الحالية للطالب قبل موعدها وإصدار فاتورة نسبية حسب عدد الحصص المحضورة بالفعل.', 'End current cycle early and bill proportionally based on attended lessons.', 'Zyklus vorzeitig beenden und anteilig abrechnen.')}
            </p>
          </div>

          {filteredInProgressCycles.length === 0 ? (
            <div className="bg-surface p-8 rounded-2xl text-center border border-surface-border">
              <p className="text-xs text-text-muted font-bold">
                {t('auto_there_are_currently_no_student')}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
                {paginatedInProgressCycles.map((item, idx) => (
                  <div key={`${item.id}_${idx}`} className="bg-surface border border-surface-border hover:border-primary/40 transition-all p-3 rounded-[16px] space-y-2 shadow-2xs flex flex-col justify-between">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => openStudentGroup(item.studentId, item.groupId, item.groupName)}
                          className="min-w-0 flex-1 text-sm font-black text-text-main truncate hover:text-primary hover:underline text-right cursor-pointer bg-transparent border-0 p-0"
                          title="عرض مجموعة الطالب"
                        >
                          {item.studentName}
                        </button>
                        {(() => {
                          const itemSt = students.find(s => s.id === item.studentId || (s.name && item.studentName && s.name.trim().toLowerCase() === item.studentName.trim().toLowerCase()));
                          const itemRec = itemSt?.scheduleRecurrence || groups.find(g => g.id === item.groupId)?.scheduleRecurrence;
                          return (
                            <span 
                              onClick={() => openStudentGroup(item.studentId, item.groupId, item.groupName)}
                              className="px-1.5 py-0.5 rounded-full bg-surface-hover text-text-muted text-[10px] font-bold shrink-0 truncate max-w-[140px] border border-surface-border/40 cursor-pointer hover:bg-primary-soft hover:text-primary transition-colors"
                              title="عرض تفاصيل المجموعة"
                            >
                              {item.groupName}
                              {itemRec === 'biweekly_a' && ' 🅰️'}
                              {itemRec === 'biweekly_b' && ' 🅱️'}
                            </span>
                          );
                        })()}
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-base sm:text-lg font-black text-primary font-mono leading-none">
                          {money21(item.amountDue)}
                        </span>
                        <span className="text-[10.5px] font-bold text-text-muted ml-1">
                          {currency}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono text-text-muted">
                      <span className="flex items-center gap-1">
                        <span>📖</span>
                        <span>{item.lessonDates.length} / {item.cycleLength} {t('auto_lessons')}</span>
                      </span>
                      <span className="text-[10px] text-text-muted font-bold">
                        {Math.round((item.lessonDates.length / Math.max(1, item.cycleLength)) * 100)}%
                      </span>
                    </div>

                    {item.cycleLength > 1 && (
                      <div className="w-full h-1 bg-surface-hover rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-primary rounded-full" 
                          style={{ width: `${Math.min(100, Math.round((item.lessonDates.length / Math.max(1, item.cycleLength)) * 100))}%` }}
                        />
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setProrateModalItem(item);
                        setProrateScope('existing');
                        setCustomProrateAmount(money21(item.amountDue));
                        setProrateAccountId(getCardAccountId(item.id, item.groupId));
                      }}
                      className="w-full h-[42px] bg-primary-soft text-primary hover:bg-primary/20 active:scale-95 transition-all text-xs font-black rounded-xl border border-primary-border flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-primary" />
                      <span>{t('auto_force_cycle_bill')}</span>
                    </button>
                  </div>
                ))}
              </div>

              <Pagination
                currentPage={safeInProgressPage}
                totalPages={totalInProgressPages}
                totalItems={filteredInProgressCycles.length}
                pageSize={inProgressPageSize}
                onPageChange={(page) => setInProgressPage(page)}
                onPageSizeChange={(size) => setInProgressPageSize(size)}
                pageSizeOptions={[9, 15, 24, 48]}
                itemName={_t('دورة مرنة', 'in-progress cycles', 'laufende Zyklen')}
                className="mt-3"
              />
            </>
          )}
        </div>
      )}

      {/* TAB 4: PAYMENT HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-3">
          {filteredPaidHistory.length === 0 ? (
            <div className="bg-surface p-10 rounded-2xl border border-surface-border text-center space-y-1">
              <p className="text-sm font-bold text-text-main">{t('payments_no_history')}</p>
              <p className="text-xs text-text-muted/70">{t('payments_history_sub')}</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {paginatedPaidHistory.map(p => {
                  const targetAcc = financeAccounts.find(a => a.id === p.financeAccountId);

                  return (
                    <div
                      key={p.id}
                      className="bg-surface p-4 sm:p-5 rounded-2xl border border-surface-border hover:border-primary/40 flex flex-col justify-between gap-3 shadow-2xs hover:shadow-xs transition-all"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openStudentGroup(p.studentId, p.groupId, p.groupName)}
                            className="min-w-0 flex-1 text-sm font-black text-text-main truncate hover:text-primary hover:underline text-right cursor-pointer bg-transparent border-0 p-0"
                            title="عرض مجموعة الطالب"
                          >
                            {p.studentName}
                          </button>
                          <div className="flex items-center gap-1 min-w-0">
                            {normTok21(p.paymentType) === 'advance_payment' && (
                              <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-md bg-primary-soft text-primary border border-primary-border flex items-center gap-1">
                                <Coins className="w-3 h-3 text-primary" />
                                <span>{_t('سداد مقدم', 'Advance', 'Voraus')} ({p.bundleSize || 1} {_t('حصص', 'lessons', 'Lekt.')})</span>
                              </span>
                            )}
                            <span 
                              onClick={() => openStudentGroup(p.studentId, p.groupId, p.groupName)}
                              className="min-w-0 truncate max-w-[120px] text-[10px] font-bold px-2 py-0.5 rounded-md bg-surface-hover text-text-muted cursor-pointer hover:bg-primary-soft hover:text-primary transition-colors"
                              title="عرض تفاصيل المجموعة"
                            >
                              {p.groupName}
                            </span>
                          </div>
                        </div>

                        {p.lessonDates && p.lessonDates.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {p.lessonDates.map((d, i) => (
                              <span key={i} className="text-[10px] font-mono bg-surface-hover/80 px-2 py-0.5 rounded border border-surface-border text-text-main">
                                {formatLessonDateChip(d)}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Account Paid Into Badge */}
                        <div className="flex items-center gap-1.5 text-xs text-text-muted pt-1">
                          <Landmark className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span className="font-bold text-text-main">
                            {_t('أودع في:', 'Deposited into:', 'Eingezahlt in:')}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-primary-soft text-primary font-bold text-[11px]">
                            {targetAcc?.name || _t('الخزينة الرئيسية (كاش)', 'Main Cash', 'Hauptkasse')}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2.5 border-t border-surface-border">
                        <span className="text-[11px] text-text-muted">
                          {t('payments_paid_on')}: {p.paidDate || p.dueDate}
                        </span>
                        <span className="text-sm font-black text-primary font-mono flex items-center gap-1">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                          <span>{money21(p.amountPaid)} {currency}</span>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <Pagination
                currentPage={safeHistoryPage}
                totalPages={totalHistoryPages}
                totalItems={filteredPaidHistory.length}
                pageSize={historyPageSize}
                onPageChange={(page) => setHistoryPage(page)}
                onPageSizeChange={(size) => setHistoryPageSize(size)}
                pageSizeOptions={[9, 15, 24, 48]}
                itemName={_t('سجل سداد', 'payment records', 'Zahlungseinträge')}
                className="mt-3"
              />
            </>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* FINANCIAL SUMMARY & STATISTICS SECTION (ON BOTTOM)                        */}
      {/* ========================================================================= */}
      <div className="pt-6 border-t border-surface-border space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-text-main">
                {_t('الملخص المالي ومؤشرات التحصيل', 'Financial Summary & Collection Metrics', 'Finanzübersicht & Kennzahlen')}
              </h3>
              <p className="text-[11px] text-text-muted">
                {_t('إجمالي التحصيلات والمستحقات ومعدلات الإيراد اليومية والأسبوعية والشهرية', 'Totals of collections, pending dues, and revenue gains', 'Einnahmen, fällige Beträge und Ertragsraten')}
              </p>
            </div>
          </div>
        </div>

        {/* 4 Metric Cards Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {/* Collected */}
          <div className="bg-surface hover:bg-surface-hover transition-colors p-3.5 rounded-2xl border border-surface-border flex flex-col justify-between relative overflow-hidden shadow-2xs">
            <div className="absolute -right-2 -top-2 w-12 h-12 bg-primary/10 rounded-full blur-xl pointer-events-none" />
            <span className="text-[10px] font-black text-primary uppercase tracking-wider mb-1 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
              {t('payments_total_collected') || 'Collected'}
            </span>
            <div>
              <span className="text-lg sm:text-xl font-black text-primary font-mono">{monthlyTotal}</span>
              <span className="text-xs text-text-muted font-normal mr-1">{currency}</span>
            </div>
          </div>

          {/* Pending Due */}
          <div className="bg-surface hover:bg-surface-hover transition-colors p-3.5 rounded-2xl border border-surface-border flex flex-col justify-between relative overflow-hidden shadow-2xs">
            <div className="absolute -right-2 -top-2 w-12 h-12 bg-primary/10 rounded-full blur-xl pointer-events-none" />
            <span className="text-[10px] font-black text-text-muted uppercase tracking-wider mb-1 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-primary" />
              {t('payments_total_pending') || 'Pending'}
            </span>
            <div>
              <span className="text-lg sm:text-xl font-black text-text-main font-mono">{totalAmountDue}</span>
              <span className="text-xs text-text-muted font-normal mr-1">{currency}</span>
            </div>
          </div>

          {/* Overdue / Postponed */}
          <div className="bg-surface hover:bg-surface-hover transition-colors p-3.5 rounded-2xl border border-surface-border flex flex-col justify-between relative overflow-hidden shadow-2xs">
            <div className="absolute -right-2 -top-2 w-12 h-12 bg-primary/10 rounded-full blur-xl pointer-events-none" />
            <span className="text-[10px] font-black text-text-muted uppercase tracking-wider mb-1 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 text-primary" />
              {t('payments_overdue')}
            </span>
            <div>
              <span className="text-lg sm:text-xl font-black text-text-main font-mono">{overdueTotal}</span>
              <span className="text-xs text-text-muted font-normal mr-1">{currency}</span>
            </div>
          </div>

          {/* Expected Total */}
          <div className="bg-surface hover:bg-surface-hover transition-colors p-3.5 rounded-2xl border border-surface-border flex flex-col justify-between relative overflow-hidden shadow-2xs">
            <div className="absolute -right-2 -top-2 w-12 h-12 bg-primary/10 rounded-full blur-xl pointer-events-none" />
            <span className="text-[10px] font-black text-primary uppercase tracking-wider mb-1 flex items-center gap-1">
              <DollarSign className="w-3.5 h-3.5 text-primary" />
              {t('payments_expected')}
            </span>
            <div>
              <span className="text-lg sm:text-xl font-black text-primary font-mono">{totalAmountDue + monthlyTotal}</span>
              <span className="text-xs text-text-muted font-normal mr-1">{currency}</span>
            </div>
          </div>
        </div>

        {/* Interactive Revenue Overview Breakdown Card */}
        <div className="bg-surface border border-surface-border p-3.5 sm:p-4 rounded-2xl shadow-2xs relative overflow-hidden">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-1.5">
              <div className="p-1 bg-primary/10 rounded-lg">
                <TrendingUp className="w-4 h-4 text-primary" />
              </div>
              <h4 className="text-xs font-black text-text-main uppercase tracking-wider">
                {t('payments_revenue_overview')}
              </h4>
            </div>
            <span className="text-[11px] text-text-muted">
              {_t('انقر على أي فترة لعرض تفاصيل المعاملات المسددة', 'Click any period for detailed breakdown', 'Klicken für Details')}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setSelectedGainPeriod('daily')}
              className="flex flex-col items-center p-2.5 bg-surface-hover/60 hover:bg-primary-soft transition-all rounded-xl border border-surface-border cursor-pointer group active:scale-95"
            >
              <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1 group-hover:text-primary transition-colors">
                {t('payments_daily_gain_title') || 'Today'}
              </span>
              <span className="text-base sm:text-lg font-black text-text-main font-mono">
                {dailyTotal} <span className="text-xs font-normal text-text-muted">{currency}</span>
              </span>
              <div className="mt-1 flex items-center justify-center text-[9px] text-primary font-bold bg-primary-soft border border-primary-border/40 px-1.5 py-0.5 rounded-full">
                <TrendingUp className="w-2.5 h-2.5 mr-0.5" />
                <span>{dailyPayments.length} {_t('دفعات', 'payments', 'Zahl.')}</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedGainPeriod('weekly')}
              className="flex flex-col items-center p-2.5 bg-surface-hover/60 hover:bg-primary-soft transition-all rounded-xl border border-surface-border cursor-pointer group active:scale-95"
            >
              <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1 group-hover:text-primary transition-colors">
                {t('payments_weekly_gain_title') || 'Weekly'}
              </span>
              <span className="text-base sm:text-lg font-black text-text-main font-mono">
                {weeklyTotal} <span className="text-xs font-normal text-text-muted">{currency}</span>
              </span>
              <div className="mt-1 flex items-center justify-center text-[9px] text-primary font-bold bg-primary-soft border border-primary-border/40 px-1.5 py-0.5 rounded-full">
                <TrendingUp className="w-2.5 h-2.5 mr-0.5" />
                <span>{weeklyPayments.length} {_t('دفعات', 'payments', 'Zahl.')}</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedGainPeriod('monthly')}
              className="flex flex-col items-center p-2.5 bg-surface-hover/60 hover:bg-primary-soft transition-all rounded-xl border border-surface-border cursor-pointer group active:scale-95"
            >
              <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1 group-hover:text-primary transition-colors">
                {t('payments_monthly_gain_title') || 'Monthly'}
              </span>
              <span className="text-base sm:text-lg font-black text-text-main font-mono">
                {monthlyTotal} <span className="text-xs font-normal text-text-muted">{currency}</span>
              </span>
              <div className="mt-1 flex items-center justify-center text-[9px] text-primary font-bold bg-primary-soft border border-primary-border/40 px-1.5 py-0.5 rounded-full">
                <TrendingUp className="w-2.5 h-2.5 mr-0.5" />
                <span>{monthlyPayments.length} {_t('دفعات', 'payments', 'Zahl.')}</span>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* WHATSAPP RECEIPT / NOTICE MODAL */}
      {selectedCycleForWhatsApp && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 pb-0">
          <div className="bg-surface rounded-t-[28px] sm:rounded-xl pb-safe-bottom sm:pb-0 mb-0 max-w-md w-full p-4 border border-surface-border shadow-2xl space-y-3.5 animate-scale-up">
            <div data-sheet-handle className="w-12 h-1.5 bg-surface-border rounded-full mx-auto mt-2 mb-1 sm:hidden shrink-0" />
            
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-text-main flex items-center gap-2">
                <Send className="w-5 h-5 text-primary" />
                <span>{t('payments_parent_notice')}</span>
              </h2>
              <button
                onClick={() => setSelectedCycleForWhatsApp(null)}
                className="p-1.5 rounded-xl text-text-muted/70 hover:bg-surface-hover hover:text-text-main cursor-pointer transition-colors"
                title={_t('إغلاق', 'Close', 'Schließen')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Language Selector Bar */}
            <div className="flex items-center justify-between gap-1.5 p-1.5 bg-surface-hover rounded-xl border border-surface-border">
              <span className="text-[11px] font-bold text-text-muted flex items-center gap-1 px-1 shrink-0 select-none">
                <Globe className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>{_t('لغة التقرير:', 'Report Language:', 'Sprache:')}</span>
              </span>
              <div className="flex items-center gap-1">
                {[
                  { code: 'ar' as const, label: 'العربية', flag: '🇪🇬' },
                  { code: 'de' as const, label: 'Deutsch', flag: '🇩🇪' },
                  { code: 'en' as const, label: 'English', flag: '🇬🇧' },
                ].map((opt) => {
                  const isActive = noticeLanguage === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => {
                        setNoticeLanguage(opt.code);
                        setReportLanguage(opt.code);
                      }}
                      className={`px-2 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 active:scale-95 ${
                        isActive
                          ? 'bg-primary text-white shadow-2xs font-black'
                          : 'bg-surface hover:bg-surface-hover text-text-muted hover:text-text-main border border-surface-border'
                      }`}
                    >
                      <span className="text-[11px] leading-none">{opt.flag}</span>
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Message Preview Box */}
            <div 
              dir={noticeLanguage === 'ar' ? 'rtl' : 'ltr'}
              className="p-3.5 bg-primary-soft/60 rounded-xl border border-primary-border text-text-main text-xs font-mono whitespace-pre-wrap leading-relaxed max-h-[45vh] overflow-y-auto"
            >
              {generateWhatsAppMessage(selectedCycleForWhatsApp, noticeLanguage)}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleCopyMessage(generateWhatsAppMessage(selectedCycleForWhatsApp, noticeLanguage))}
                className="flex-1 py-2.5 bg-surface-hover hover:bg-surface text-text-main rounded-xl font-bold text-xs cursor-pointer border border-surface-border flex items-center justify-center gap-1.5 transition-colors active:scale-95"
              >
                <span>{copiedSuccess ? `${t('reports_copied')} ✓` : t('payments_copy_text')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const student = students.find(s => s.id === selectedCycleForWhatsApp.studentId);
                  const resolved = resolveStudentWhatsAppContact(student, {
                    quickParentPhone: selectedCycleForWhatsApp.parentPhone
                  });
                  handleOpenWhatsApp(
                    resolved.contact || selectedCycleForWhatsApp.parentPhone || '',
                    generateWhatsAppMessage(selectedCycleForWhatsApp, noticeLanguage)
                  );
                }}
                className="flex-1 py-2.5 bg-primary hover:bg-primary-hover active:scale-95 text-white rounded-xl font-bold text-xs cursor-pointer shadow-sm flex items-center justify-center gap-1.5 transition-all"
              >
                <Send className="w-4 h-4" />
                <span>
                  {t('payments_open_whatsapp')}
                  {(() => {
                    const student = students.find(s => s.id === selectedCycleForWhatsApp.studentId);
                    const resolved = resolveStudentWhatsAppContact(student, {
                      quickParentPhone: selectedCycleForWhatsApp.parentPhone
                    });
                    return resolved.isUsername ? ` (${resolved.display})` : '';
                  })()}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAIN SUMMARY MODAL */}
      {selectedGainPeriod && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 pb-0">
          <div className="bg-surface rounded-t-[28px] sm:rounded-xl pb-safe-bottom sm:pb-0 mb-0 max-w-lg w-full p-4 border border-surface-border shadow-2xl space-y-4 animate-scale-up">
            <div data-sheet-handle className="w-12 h-1.5 bg-surface-border rounded-full mx-auto mt-3 mb-1 sm:hidden shrink-0" />
            <div className="flex items-center justify-between border-b border-surface-border pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-lg bg-primary-soft text-primary flex items-center justify-center font-bold">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-text-main">
                    {selectedGainPeriod === 'daily' && t('payments_daily_summary')}
                    {selectedGainPeriod === 'weekly' && t('payments_weekly_summary')}
                    {selectedGainPeriod === 'monthly' && t('payments_monthly_summary')}
                  </h2>
                  <p className="text-xs text-text-muted font-medium">
                    {t('payments_gain_summary_sub')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedGainPeriod(null)}
                className="p-2 rounded-xl text-text-muted/70 hover:bg-surface-hover cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* TOTAL STAT CARD */}
            <div className="bg-primary-soft border border-primary-border text-text-main p-5 rounded-lg flex items-center justify-between">
              <div>
                <span className="text-[10px] font-extrabold text-text-muted uppercase tracking-wider block">{t('payments_total_gains')}</span>
                <div className="text-2xl font-black font-mono mt-0.5">
                  {selectedGainPeriod === 'daily' ? dailyTotal : selectedGainPeriod === 'weekly' ? weeklyTotal : monthlyTotal} <span className="text-sm font-normal text-text-muted">{currency}</span>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-extrabold text-text-muted uppercase tracking-wider block">{t('payments_paid_cycles')}</span>
                <div className="text-2xl font-black font-mono mt-0.5">
                  {selectedGainPeriod === 'daily' ? dailyPayments.length : selectedGainPeriod === 'weekly' ? weeklyPayments.length : monthlyPayments.length}
                </div>
              </div>
            </div>

            {/* LIST OF PAYMENTS IN THIS PERIOD */}
            <div className="space-y-2">
              <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-text-muted/70">{t('payments_details_heading')}</h3>
              <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                {(selectedGainPeriod === 'daily' ? dailyPayments : selectedGainPeriod === 'weekly' ? weeklyPayments : monthlyPayments).length === 0 ? (
                  <div className="p-4 text-center text-xs text-text-muted/70 bg-surface-hover/50 rounded-lg border border-surface-border">
                    {t('payments_no_cycles_period')}
                  </div>
                ) : (
                  (selectedGainPeriod === 'daily' ? dailyPayments : selectedGainPeriod === 'weekly' ? weeklyPayments : monthlyPayments).map(p => (
                    <div
                      key={p.id}
                      className="p-3 bg-surface-hover/60 rounded-lg border border-surface-border flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-text-main">{p.studentName}</div>
                        <div className="text-[10px] text-text-muted/70 mt-0.5">{p.groupName} • {p.paidDate || p.dueDate}</div>
                      </div>
                      <div className="font-black font-mono text-primary text-sm">
                        +{money21(p.amountPaid)} {currency}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedGainPeriod(null)}
              className="w-full py-2.5 bg-primary hover:bg-primary-hover text-white font-black rounded-xl text-xs transition-all cursor-pointer shadow-xs"
            >
              {t('close')}
            </button>
          </div>
        </div>
      )}

      {/* FORCE CYCLE / PRORATE MODAL */}
      {prorateModalItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 pb-0">
          <div className="bg-surface rounded-t-[28px] sm:rounded-xl pb-safe-bottom sm:pb-0 mb-0 max-w-md w-full p-4 border border-surface-border shadow-2xl space-y-4 animate-scale-up">
            <div data-sheet-handle className="w-12 h-1.5 bg-surface-border rounded-full mx-auto mt-3 mb-1 sm:hidden shrink-0" />
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-text-main flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-primary" />
                <span>{t('auto_force_end_current_cycle_bill')}</span>
              </h2>
              <button
                onClick={() => setProrateModalItem(null)}
                className="p-1 rounded-xl text-text-muted/70 hover:bg-surface-hover cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3.5">
              {/* Student info card */}
              <div className="p-4 bg-surface-hover/60 rounded-xl border border-surface-border text-sm space-y-2">
                <div>
                  <span className="text-xs text-text-muted/70 font-bold block">{t('auto_student_name_15')}</span>
                  <span className="font-black text-text-main">{prorateModalItem.studentName}</span>
                </div>
                <div>
                  <span className="text-xs text-text-muted/70 font-bold block">{t('auto_group_16')}</span>
                  <span className="font-black text-text-main">{prorateModalItem.groupName}</span>
                </div>
                <div>
                  <span className="text-xs text-text-muted/70 font-bold block">{t('auto_attendance_progress')}</span>
                  <span className="font-bold text-primary">
                    {t('auto_attended_proratemodalitem_le', { attended: prorateModalItem.lessonDates.length, total: prorateModalItem.cycleLength })}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-text-muted/70 font-bold block">{t('auto_completed_lesson_dates_17')}</span>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {prorateModalItem.lessonDates.map((d, idx) => (
                      <span key={idx} className="bg-surface text-[10px] font-mono px-2 py-0.5 rounded border border-surface-border text-text-main">🗓️ {formatLessonDateChip(d)}</span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Account selection in Prorate Modal */}
              {financeAccounts.length > 0 && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-black text-text-main flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-primary" />
                    <span>{_t('حساب الإيداع والتحصيل:', 'Deposit Account:', 'Einzahlungskonto:')}</span>
                  </label>
                  <select
                    value={prorateAccountId || selectedAccountId}
                    onChange={(e) => setProrateAccountId(e.target.value)}
                    className="w-full px-3 py-2.5 bg-background border border-surface-border rounded-xl text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
                  >
                    {financeAccounts.filter(a => !isGone21(a) && isActive21(a.isActive)).map(acc => (
                      <option key={acc.id} value={acc.id}>
                        {normTok21(acc.type) === 'cash' ? '💵 ' : normTok21(acc.type) === 'wallet' ? '📱 ' : normTok21(acc.type) === 'bank' ? '🏦 ' : '💳 '}
                        {acc.name} ({acc.currentBalance.toLocaleString('en-US')} {acc.currency || currency})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* P2 — Abdo's choice: bill only the lessons done so far
                  (remaining lessons stay billable later) or the whole
                  cycle. The record's bundleSize follows the choice. */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setProrateScope('existing');
                    setCustomProrateAmount(money21(prorateModalItem.amountDue));
                  }}
                  className={`py-2 px-2 rounded-xl text-[11px] font-black border transition-all cursor-pointer ${prorateScope === 'existing' ? 'bg-primary text-white border-primary' : 'bg-surface-hover text-text-muted border-surface-border hover:text-text-main'}`}
                >
                  {_t(
                    `الحصص المنتهية فقط (${prorateModalItem.lessonIds.length} من ${prorateModalItem.cycleLength}) — ${money21(prorateModalItem.amountDue)} ${currency}`,
                    `Lessons done only (${prorateModalItem.lessonIds.length} of ${prorateModalItem.cycleLength}) — ${money21(prorateModalItem.amountDue)} ${currency}`,
                    `Nur erledigte Stunden (${prorateModalItem.lessonIds.length} von ${prorateModalItem.cycleLength}) — ${money21(prorateModalItem.amountDue)} ${currency}`
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProrateScope('whole');
                    setCustomProrateAmount(
                      prorateModalItem.originalAmountDue
                      || Math.round(money21(prorateModalItem.amountDue) * money21(prorateModalItem.cycleLength) / Math.max(1, prorateModalItem.lessonIds.length))
                    );
                  }}
                  className={`py-2 px-2 rounded-xl text-[11px] font-black border transition-all cursor-pointer ${prorateScope === 'whole' ? 'bg-primary text-white border-primary' : 'bg-surface-hover text-text-muted border-surface-border hover:text-text-main'}`}
                >
                  {_t(
                    `الدورة كاملة (${prorateModalItem.cycleLength} حصص) — ${money21(prorateModalItem.originalAmountDue) || Math.round(money21(prorateModalItem.amountDue) * money21(prorateModalItem.cycleLength) / Math.max(1, prorateModalItem.lessonIds.length))} ${currency}`,
                    `Whole cycle (${prorateModalItem.cycleLength} lessons) — ${money21(prorateModalItem.originalAmountDue) || Math.round(money21(prorateModalItem.amountDue) * money21(prorateModalItem.cycleLength) / Math.max(1, prorateModalItem.lessonIds.length))} ${currency}`,
                    `Ganzer Zyklus (${prorateModalItem.cycleLength} Stunden) — ${money21(prorateModalItem.originalAmountDue) || Math.round(money21(prorateModalItem.amountDue) * money21(prorateModalItem.cycleLength) / Math.max(1, prorateModalItem.lessonIds.length))} ${currency}`
                  )}
                </button>
              </div>

              {/* Amount editor */}
              <div className="space-y-1.5">
                <label className="block text-xs font-black text-text-main">
                  {t('auto_adjust_prorated_due_amount')}
                </label>
                <div className="relative">
                  <input
                    type="number"
                    value={customProrateAmount}
                    onChange={(e) => setCustomProrateAmount(Math.max(0, Number(e.target.value)))}
                    className="w-full pl-12 pr-4 py-2.5 bg-background border border-surface-border rounded-xl text-sm font-black font-mono focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary text-left"
                  />
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted/70 font-mono">
                    {currency}
                  </div>
                </div>
                <p className="text-[10px] text-text-muted/70 leading-relaxed">
                  {t('auto_the_suggested_amount_is_calc')}
                </p>
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  // M25 (2026-12-06): pass the existing record id so the
                  // tap updates the prorated record in place instead of
                  // silently doing nothing.
                  markCyclePaymentNotYet({
                    studentId: prorateModalItem.studentId,
                    studentName: prorateModalItem.studentName,
                    groupId: prorateModalItem.groupId,
                    groupName: prorateModalItem.groupName,
                    amountDue: customProrateAmount,
                    lessonDates: prorateModalItem.lessonDates,
                    lessonIds: prorateModalItem.lessonIds,
                    existingPaymentRecordId: prorateModalItem.existingPaymentRecordId,
                    bundleSize: prorateScope === 'whole'
                      ? prorateModalItem.cycleLength
                      : Math.max(1, prorateModalItem.lessonIds.length)
                  });
                  setProrateModalItem(null);
                  /* confetti removed */
                }}
                className="w-full py-2.5 bg-primary-soft hover:bg-primary/20 text-primary border border-primary-border rounded-xl font-bold text-xs cursor-pointer shadow-xs flex items-center justify-center gap-1.5 transition-all active:scale-95"
              >
                <span>{t('auto_mark_as_unpaid_invoice')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  // Review21: 0 is "no price", never a payment — a
                  // zeroed custom amount must not mark the cycle paid.
                  if (!(customProrateAmount > 0)) {
                    triggerToast(_t('لا يمكن تعليم الدورة مدفوعة بمبلغ صفر — أدخل مبلغاً أولاً.', 'Cannot mark the cycle paid for 0 — enter an amount first.', 'Zyklus kann nicht für 0 bezahlt werden – bitte Betrag eingeben.'));
                    return;
                  }
                  const targetAcc = prorateAccountId || getCardAccountId(prorateModalItem.id, prorateModalItem.groupId);
                  markCyclePaymentPaid({
                    studentId: prorateModalItem.studentId,
                    studentName: prorateModalItem.studentName,
                    groupId: prorateModalItem.groupId,
                    groupName: prorateModalItem.groupName,
                    amountDue: customProrateAmount,
                    amountPaid: customProrateAmount,
                    lessonDates: prorateModalItem.lessonDates,
                    lessonIds: prorateModalItem.lessonIds,
                    // F5 (fourth-pass 2026-12-07): pass the existing record
                    // id like the "mark as unpaid" button above (M25) — without
                    // it the overlap fallback could hijack a single-lesson
                    // paid record instead of updating this prorated one.
                    existingPaymentRecordId: prorateModalItem.existingPaymentRecordId,
                    bundleSize: prorateScope === 'whole'
                      ? prorateModalItem.cycleLength
                      : Math.max(1, prorateModalItem.lessonIds.length),
                    notes: t('auto_flexible_prorated_payment_p', { attended: prorateModalItem.lessonDates.length, total: prorateModalItem.cycleLength }),
                    accountId: targetAcc
                  });
                  setProrateModalItem(null);
                  /* confetti removed */
                }}
                className="w-full py-2.5 bg-primary hover:bg-primary-hover text-white rounded-xl font-bold text-xs cursor-pointer shadow-xs flex items-center justify-center gap-1.5 transition-all active:scale-95"
              >
                <span>{t('auto_mark_paid_now')}</span>
              </button>

              <button
                type="button"
                onClick={() => setProrateModalItem(null)}
                className="w-full py-2 bg-surface-hover text-text-main rounded-xl font-bold text-xs cursor-pointer hover:bg-surface-border transition-colors"
              >
                <span>{t('auto_cancel')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADVANCE PAYMENT MODAL */}
      {advanceModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-surface border border-surface-border rounded-2xl w-full max-w-md shadow-2xl p-4 sm:p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-surface-border pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center border border-primary-border">
                  <Coins className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-text-main">
                    {_t('سداد حصص مقدماً (Prepaid)', 'Advance Lessons Payment', 'Vorauszahlung')}
                  </h3>
                  <p className="text-[11px] text-text-muted">
                    {_t('تسجيل تحصيل مقدماً لعدد محدد من الحصص القادمة', 'Record upfront payment for upcoming lessons', 'Zukünftige Lektionen im Voraus bezahlen')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdvanceModalOpen(false)}
                className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Form Fields */}
            <div className="space-y-3.5">
              {/* Student Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-text-main block">
                  {_t('اختر الطالب:', 'Select Student:', 'Schüler auswählen:')}
                </label>
                <select
                  value={advanceStudentId}
                  onChange={(e) => handleSelectAdvanceStudent(e.target.value)}
                  className="w-full px-3 py-2 bg-background border border-surface-border rounded-xl text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
                >
                  {students.filter(s => !isGone21(s) && !isArchived21(s)).map(st => {
                    const grp = groups.find(g => g.id === st.groupId);
                    return (
                      <option key={st.id} value={st.id}>
                        {st.name} {grp ? `(${grp.name})` : ''}
                      </option>
                    );
                  })}
                </select>

                {/* Show existing advance balance if student has any */}
                {advanceStudentId && (() => {
                  const existingAdv = getAdvanceBadgeInfo(students.find(s => s.id === advanceStudentId), advanceStudentId, payments, lessons, undefined, groups);
                  if (existingAdv.remainingAdvanceLessons > 0) {
                    return (
                      <div className="p-2 bg-primary-soft border border-primary-border rounded-lg text-[11px] text-primary flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 shrink-0 text-primary" />
                        <span>
                          {_t('لدى هذا الطالب حالياً رصيد مقدم متبقي قدره:', 'Current remaining advance credit:', 'Aktuelles Vorausguthaben:')}{' '}
                          <strong>{existingAdv.remainingAdvanceLessons} {_t('حصص', 'lessons', 'Lektionen')}</strong>
                        </span>
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>

              {/* Number of Lessons Stepper & Quick Presets */}
              <div className="space-y-2 bg-surface-hover/50 p-3 rounded-xl border border-surface-border">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-text-main">
                    {_t('كم عدد الحصص المدفوعة مقدماً؟', 'Number of Lessons Paid in Advance:', 'Anzahl der vorausbezahlten Lektionen:')}
                  </label>
                  <span className="text-xs font-mono font-black text-primary">
                    {advanceLessonsCount} {_t('حصص', 'lessons', 'Lektionen')}
                  </span>
                </div>

                {/* Stepper */}
                <div className="flex items-center justify-center gap-3 py-1">
                  <button
                    type="button"
                    onClick={() => handleUpdateAdvanceLessonsCount(advanceLessonsCount - 1)}
                    disabled={advanceLessonsCount <= 1}
                    className="w-11 h-11 rounded-xl bg-surface border border-surface-border text-text-main hover:bg-surface-hover flex items-center justify-center font-black text-base disabled:opacity-40 cursor-pointer active:scale-95 transition-all"
                  >
                    -
                  </button>

                  <input
                    type="number"
                    min={1}
                    value={advanceLessonsCount}
                    onChange={(e) => handleUpdateAdvanceLessonsCount(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-20 text-center py-1.5 bg-surface border border-surface-border rounded-xl text-base font-black font-mono focus:outline-none focus:ring-2 focus:ring-primary"
                  />

                  <button
                    type="button"
                    onClick={() => handleUpdateAdvanceLessonsCount(advanceLessonsCount + 1)}
                    className="w-11 h-11 rounded-xl bg-surface border border-surface-border text-text-main hover:bg-surface-hover flex items-center justify-center font-black text-base cursor-pointer active:scale-95 transition-all"
                  >
                    +
                  </button>
                </div>

                {/* Quick Presets */}
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                  {[1, 2, 4, 6, 8, 12].map(num => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => handleUpdateAdvanceLessonsCount(num)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        advanceLessonsCount === num
                          ? 'bg-primary text-white shadow-2xs'
                          : 'bg-surface hover:bg-surface-hover text-text-muted hover:text-text-main border border-surface-border'
                      }`}
                    >
                      {num} {_t('حصص', 'lessons', 'Lekt.')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Total Amount Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-text-main">
                    {_t('المبلغ المحصل مقدماً:', 'Total Amount Collected:', 'Gesamter Vorausbetrag:')}
                  </label>
                  <span className="text-[10px] text-text-muted">
                    {_t('(قابل للتعديل حسب الاتفاق)', '(editable for custom discount)', '(anpassbar)')}
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    value={advanceCustomAmount}
                    onChange={(e) => setAdvanceCustomAmount(Math.max(0, Number(e.target.value)))}
                    className="w-full pl-12 pr-4 py-2 bg-background border border-surface-border rounded-xl text-sm font-black font-mono focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted font-mono">
                    {currency}
                  </span>
                </div>
              </div>

              {/* Receiving Financial Account */}
              {financeAccounts.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-text-main flex items-center gap-1">
                    <Landmark className="w-3.5 h-3.5 text-primary" />
                    <span>{_t('إيداع في خزينة / حساب:', 'Deposit into Account:', 'Einzahlen auf Konto:')}</span>
                  </label>
                  <select
                    value={advanceAccountId || selectedAccountId}
                    onChange={(e) => setAdvanceAccountId(e.target.value)}
                    className="w-full px-3 py-2 bg-background border border-surface-border rounded-xl text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
                  >
                    {financeAccounts.filter(a => !isGone21(a) && isActive21(a.isActive)).map(acc => (
                      <option key={acc.id} value={acc.id}>
                        {normTok21(acc.type) === 'cash' ? '💵 ' : normTok21(acc.type) === 'wallet' ? '📱 ' : normTok21(acc.type) === 'bank' ? '🏦 ' : '💳 '}
                        {acc.name} ({acc.currentBalance.toLocaleString('en-US')} {acc.currency || currency})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Notes */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-text-main block">
                  {_t('ملاحظات السداد:', 'Notes:', 'Notizen:')}
                </label>
                <input
                  type="text"
                  value={advanceNotes}
                  onChange={(e) => setAdvanceNotes(e.target.value)}
                  placeholder={_t('مثال: سداد مقدم عن شهر القادم...', 'e.g. advance for next month', 'z.B. Vorauszahlung')}
                  className="w-full px-3 py-2 bg-background border border-surface-border rounded-xl text-xs text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col gap-2 pt-2 border-t border-surface-border">
              <button
                type="button"
                onClick={handleConfirmAdvancePayment}
                disabled={!advanceStudentId || advanceLessonsCount <= 0 || !(advanceCustomAmount > 0)}
                className="w-full py-2.5 bg-primary hover:bg-primary-hover active:scale-95 text-white rounded-xl font-black text-xs cursor-pointer shadow-xs flex items-center justify-center gap-1.5 transition-all disabled:opacity-50"
              >
                <Coins className="w-4 h-4" />
                <span>
                  {_t(`تأكيد استلام ${advanceCustomAmount} ${currency} مقدم (${advanceLessonsCount} حصص)`, `Confirm ${advanceCustomAmount} ${currency} advance payment`, `Vorauszahlung bestätigen`)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setAdvanceModalOpen(false)}
                className="w-full py-2 bg-surface-hover text-text-main rounded-xl font-bold text-xs cursor-pointer hover:bg-surface-border transition-colors"
              >
                <span>{t('auto_cancel')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXEMPTION CONFIRMATION MODAL */}
      {(exemptModalCycle || exemptModalLesson) && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-surface border border-surface-border rounded-2xl w-full max-w-md shadow-2xl p-4 sm:p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-surface-border pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center border border-primary-border">
                  <ShieldX className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-text-main">
                    {_t('إعفاء من الدفع ومسح الاستحقاق', 'Waive Payment & Clear Due', 'Von Zahlung befreien & löschen')}
                  </h3>
                  <p className="text-[11px] text-text-muted">
                    {_t('لن يسجل كدين ولن يدخل الخزينة وسيتم حذفه من قائمة المستحقات', 'Will not be recorded as revenue or debt; cleared immediately', 'Wird nicht als Einnahme gebucht und gelöscht')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setExemptModalCycle(null);
                  setExemptModalLesson(null);
                }}
                className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Explanation Warning Banner */}
            <div className="p-3 bg-surface-hover border border-surface-border rounded-xl space-y-1.5 text-xs text-text-main">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertCircle className="w-4 h-4 text-primary shrink-0" />
                <span>{_t('تأكيد الإعفاء النهائي للطالب:', 'Confirmation details:', 'Bestätigung:')}</span>
              </div>
              <ul className="list-disc list-inside text-[11px] space-y-0.5 text-text-muted">
                <li>{_t('لن يتم تسجيل أي إيراد في الخزينة أو الحسابات (المبلغ: 0)', 'Zero revenue will be added to the treasury', 'Keine Einnahme in der Kasse verbucht')}</li>
                <li>{_t('سيتم مسح هذا الاستحقاق فوراً من قائمة الدفعات والتنبيهات', 'The item will be removed immediately from due payments', 'Aus den fälligen Zahlungen entfernt')}</li>
                <li>{_t('تُعتبر الحصص معفاة رسميًا ومسجلة في الأرشيف', 'Lessons will be marked as exempted in records', 'Lektionen werden als befreit vermerkt')}</li>
              </ul>
            </div>

            {/* Student & Item Summary Card */}
            <div className="bg-surface-hover/50 p-3 rounded-xl border border-surface-border space-y-1.5 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-text-muted">{_t('الطالب:', 'Student:', 'Schüler:')}</span>
                <span className="font-black text-text-main">
                  {exemptModalCycle?.studentName || exemptModalLesson?.studentName}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-text-muted">{_t('المجموعة:', 'Group:', 'Gruppe:')}</span>
                <span className="font-bold text-text-main">
                  {exemptModalCycle?.groupName || exemptModalLesson?.groupName}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-text-muted">{_t('المبلغ الذي سيتم إسقاطه:', 'Waived Amount:', 'Erlassener Betrag:')}</span>
                <span className="font-black text-primary font-mono">
                  {exemptModalCycle?.amountDue || money21(exemptModalLesson?.amountDue)} {currency}
                </span>
              </div>
              {exemptModalCycle && exemptModalCycle.lessonDates.length > 0 && (
                <div className="pt-1 border-t border-surface-border/50 text-[10px] text-text-muted">
                  <span>{_t('الحصص المشمولة:', 'Lessons:', 'Lektionen:')} {exemptModalCycle.lessonDates.map((d) => formatLessonDateChip(d)).join('، ')}</span>
                </div>
              )}
            </div>

            {/* Optional Notes */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-text-main block">
                {_t('سبب الإعفاء (اختياري):', 'Reason for exemption (optional):', 'Grund für die Befreiung (optional):')}
              </label>
              <input
                type="text"
                value={exemptNotes}
                onChange={(e) => setExemptNotes(e.target.value)}
                placeholder={_t('مثال: منحة تفوق، ظرف عائلي، خصم خاص...', 'e.g. scholarship, personal hardship...', 'z.B. Stipendium')}
                className="w-full px-3 py-2 bg-background border border-surface-border rounded-xl text-xs text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            {/* Actions */}
            <div className="flex flex-col gap-2 pt-2 border-t border-surface-border">
              <button
                type="button"
                onClick={exemptModalCycle ? handleConfirmExemptCycle : handleConfirmExemptLesson}
                className="w-full py-2.5 bg-primary hover:bg-primary-hover active:scale-95 text-white rounded-xl font-black text-xs cursor-pointer shadow-xs flex items-center justify-center gap-1.5 transition-all"
              >
                <ShieldX className="w-4 h-4" />
                <span>{_t('تأكيد الإعفاء ومسح الاستحقاق الآن', 'Confirm Exemption & Clear', 'Befreiung bestätigen und löschen')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setExemptModalCycle(null);
                  setExemptModalLesson(null);
                }}
                className="w-full py-2 bg-surface-hover text-text-main rounded-xl font-bold text-xs cursor-pointer hover:bg-surface-border transition-colors"
              >
                <span>{t('auto_cancel')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedGroupForProfile && (
        <GroupProfileModal
          group={selectedGroupForProfile}
          onClose={() => setSelectedGroupForProfile(null)}
        />
      )}
    </div>
  );
};
