import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { 
  BarChart2, FileDown, Share2, TrendingUp, AlertCircle, CheckCircle2,
  Clock, Calendar, DollarSign, ArrowUpRight, AlertTriangle, Filter, Check, ChevronDown, ChevronUp
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart as RePieChart, Pie, Cell } from 'recharts';
import { Lesson, PaymentRecord } from '../types';
import { calculateOverallAttendance, filterBillableReportLessons, filterBillableReportPayments } from '../utils/lessonUtils';
import { formatLocalDate } from '../utils/timeUtils';
import { getPaymentRecordNetRemaining } from '../utils/paymentUtils';
import { Pagination } from './common/Pagination';

export const ReportsView: React.FC = () => {
  const { lessons: activeLessons, payments: activePayments, getHistoricalLessons, getHistoricalPayments, updateLesson, updateLessonPaymentStatus, profile, openLessonControl, t, reportLanguage, reportT, groups, students, triggerToast } = useApp();

  const [lessons, setLessons] = useState<Lesson[]>(activeLessons);
  const [payments, setPayments] = useState<PaymentRecord[]>(activePayments);
  const [loadingHistory, setLoadingHistory] = useState(true);

  // N9-L16: merge fresh context rows over a local list by id — fresh rows
  // replace stale ones, history-only rows are kept.
  const mergeById = <T extends { id: string }>(prev: T[], fresh: T[]): T[] => {
    if (fresh.length === 0) return prev;
    const freshById = new Map(fresh.map(item => [item.id, item]));
    const merged = prev.map(item => freshById.get(item.id) ?? item);
    const prevIds = new Set(prev.map(item => item.id));
    for (const item of fresh) {
      if (!prevIds.has(item.id)) merged.push(item);
    }
    return merged;
  };

  const historyLoadedRef = React.useRef(false);
  React.useEffect(() => {
    // N9-L16: load history exactly once. The getters' identities change
    // whenever context lessons/payments change, so an unguarded effect
    // re-read storage — which can land BEFORE the async storage write
    // of the change that triggered it — and overwrite fresh state with
    // stale rows.
    if (historyLoadedRef.current) return;
    historyLoadedRef.current = true;
    let isMounted = true;
    Promise.all([getHistoricalLessons(), getHistoricalPayments()]).then(([histLessons, histPayments]) => {
      if (isMounted) {
        if (histLessons && histLessons.length > 0) setLessons(histLessons);
        if (histPayments && histPayments.length > 0) setPayments(histPayments);
        setLoadingHistory(false);
      }
    });
    return () => { isMounted = false; };
  }, [getHistoricalLessons, getHistoricalPayments]);

  // N9-L16: after the history load, keep the KPIs fresh from context
  // state directly — context updates in the same queued op as the storage
  // write, so it can never lag behind it the way a storage re-read can.
  React.useEffect(() => {
    if (loadingHistory) return;
    setLessons(prev => mergeById(prev, activeLessons));
    setPayments(prev => mergeById(prev, activePayments));
  }, [activeLessons, activePayments, loadingHistory]);
  const [showDebugModal, setShowDebugModal] = useState(false);

  const [activeFilter, setActiveFilter] = useState<'all' | 'this_week' | 'paid' | 'unpaid'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5); // 5 weeks per page
  const [expandedWeeks, setExpandedWeeks] = useState<Record<string, boolean>>({});

  // Reset pagination when filter changes
  React.useEffect(() => {
    setCurrentPage(1);
  }, [activeFilter]);

  // Helper to format date display (DD.MM.YYYY)
  const formatDateDisplay = (dateStr: string) => {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      return `${parts[2]}.${parts[1]}.${parts[0]}`;
    }
    return dateStr;
  };

  // Helper to compute start of week date (Monday)
  const getWeekStart = (d: Date): Date => {
    const date = new Date(d);
    const day = date.getDay();
    const diff = date.getDate() - day + (day === 0 ? -6 : 1); // adjust when day is sunday
    return new Date(date.setDate(diff));
  };

  const getWeekKey = (dateStr: string) => {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return 'Sonstige';
    const monday = getWeekStart(d);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const formatShort = (date: Date) => 
      `${date.getDate().toString().padStart(2, '0')}.${(date.getMonth() + 1).toString().padStart(2, '0')}`;

    return `Woche ${formatShort(monday)} – ${formatShort(sunday)} (${monday.getFullYear()})`;
  };

  // Filter out deleted and exempted lessons/payments (#4)
  const validLessons = useMemo(() => {
    return filterBillableReportLessons(lessons, students);
  }, [lessons, students]);

  const validPayments = useMemo(() => {
    return filterBillableReportPayments(payments, students);
  }, [payments, students]);

  // Group lessons by week (memoized)
  const sortedLessons = useMemo(() => {
    return [...validLessons].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [validLessons]);

  // Filter lessons (memoized)
  const filteredLessons = useMemo(() => {
    const today = new Date();
    const currentWeekStart = getWeekStart(today);
    const currentWeekStartStr = formatLocalDate(currentWeekStart);

    return sortedLessons.filter(l => {
      if (activeFilter === 'paid') return l.paymentStatus === 'paid';
      if (activeFilter === 'unpaid') return l.paymentStatus !== 'paid';
      if (activeFilter === 'this_week') {
        const lDate = new Date(l.date);
        const lWeekStart = getWeekStart(lDate);
        return formatLocalDate(lWeekStart) === currentWeekStartStr;
      }
      return true;
    });
  }, [sortedLessons, activeFilter]);

  // Grouping by week key (memoized)
  const weeksGrouped = useMemo(() => {
    const map: Record<string, Lesson[]> = {};
    filteredLessons.forEach(l => {
      const key = getWeekKey(l.date);
      if (!map[key]) map[key] = [];
      map[key].push(l);
    });
    return map;
  }, [filteredLessons]);

  const weekEntries = useMemo(() => Object.entries(weeksGrouped), [weeksGrouped]);
  const totalWeeks = weekEntries.length;
  const totalPages = Math.max(1, Math.ceil(totalWeeks / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  const paginatedWeekEntries = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return weekEntries.slice(start, start + pageSize);
  }, [weekEntries, safePage, pageSize]);

  // Toggle week expansion
  const toggleWeekExpand = (weekTitle: string) => {
    setExpandedWeeks(prev => ({
      ...prev,
      [weekTitle]: prev[weekTitle] !== undefined ? !prev[weekTitle] : false // default is true (open)
    }));
  };

  const isWeekOpen = (weekTitle: string) => {
    return expandedWeeks[weekTitle] !== false; // open by default
  };

  // Precomputed financial metrics for each week (single pass O(W + P) instead of O(W * P * 2))
  const weekFinancialsMap = useMemo(() => {
    const result: Record<string, { weekRevenue: number; weekUnpaid: number }> = {};
    weekEntries.forEach(([weekTitle, weekLessons]) => {
      if (!weekLessons || weekLessons.length === 0) {
        result[weekTitle] = { weekRevenue: 0, weekUnpaid: 0 };
        return;
      }
      const sampleLessonDate = new Date(weekLessons[0].date);
      const wStart = getWeekStart(sampleLessonDate);
      const wEnd = new Date(wStart);
      wEnd.setDate(wStart.getDate() + 6);
      const wStartStr = formatLocalDate(wStart);
      const wEndStr = formatLocalDate(wEnd);

      let rev = 0;
      let unp = 0;
      for (let i = 0; i < validPayments.length; i++) {
        const p = validPayments[i];
        if (p.status === 'paid') {
          const d = (p.paidDate || p.dueDate || '').substring(0, 10);
          if (d >= wStartStr && d <= wEndStr) {
            // Recorded amountPaid wins even when 0 (fully discounted);
            // only a legacy record with none falls back to net due.
            rev += (p.amountPaid ?? Math.max(0, (p.amountDue || 0) - (p.discountAmount || 0)));
          }
        } else {
          const d = (p.dueDate || '').substring(0, 10);
          if (d >= wStartStr && d <= wEndStr) {
            // S8-63: net remaining, not the gross amountDue.
            unp += getPaymentRecordNetRemaining(p);
          }
        }
      }
      result[weekTitle] = { weekRevenue: rev, weekUnpaid: unp };
    });
    return result;
  }, [weekEntries, validPayments]);

  // Overall Financial & Session Metrics (memoized)
  const totalCollectedRevenue = useMemo(() => {
    return validPayments.filter(p => p.status === 'paid').reduce((sum, p) => sum + (p.amountPaid ?? Math.max(0, (p.amountDue || 0) - (p.discountAmount || 0))), 0);
  }, [validPayments]);

  const totalUnpaidAmount = useMemo(() => {
    // S8-63: net remaining (gross − paid − discount), not gross.
    return validPayments.filter(p => p.status !== 'paid').reduce((sum, p) => sum + getPaymentRecordNetRemaining(p), 0);
  }, [validPayments]);

  const completedSessionsCount = useMemo(() => validLessons.filter(l => l.status === 'completed').length, [validLessons]);

  const unpaidLastSessionsCount = useMemo(() => {
    return validLessons.filter(
      l => l.status !== 'cancelled' && l.paymentStatus !== 'paid' && l.sessionNumber === l.totalSessionsInPackage
    ).length;
  }, [validLessons]);

  // Mark as paid quick handler — BUG-09 fix (extended P2-3, re-review
  // 2026-12-01): a lesson with no recorded price is NEVER assumed to cost
  // 200 EGP. Block with an explicit error instead of writing a fictional
  // payment — and a price of 0 IS "no price", so it blocks too instead of
  // marking paid for 0.
  const handleMarkAsPaid = (e: React.MouseEvent, lesson: Lesson) => {
    e.stopPropagation();
    if (lesson.amountDue === undefined || lesson.amountDue === null || lesson.amountDue <= 0) {
      triggerToast(reportT('لا يوجد سعر مسجّل لهذه الحصة — أدخل السعر قبل تعليمها مدفوعة', 'This lesson has no price recorded — enter its price before marking it paid', 'Für diese Stunde ist kein Preis hinterlegt – bitte zuerst den Preis eintragen.'));
      return;
    }
    const due = lesson.amountDue;
    // N9-L1: a group lesson has one share per student — marking it paid
    // must settle EVERY student's per-student entry (and mint one payment
    // record per student), never a single unattributed top-level 'paid'
    // while the per-student dues stay open and reminders keep firing.
    // The per-student calls derive the top-level status themselves, so
    // no direct updateLesson paid write happens here for groups.
    if (lesson.groupId) {
      const groupStudentIds = students
        .filter(s => s.groupId === lesson.groupId && !s.deleted && s.status !== 'archived')
        .map(s => s.id);
      if (groupStudentIds.length === 0) {
        triggerToast(reportT('لا يوجد طلاب نشطون في هذه المجموعة — لا يمكن تعليم الحصة مدفوعة', 'This group has no active students — the lesson cannot be marked paid', 'Diese Gruppe hat keine aktiven Schüler – die Stunde kann nicht als bezahlt markiert werden.'));
        return;
      }
      groupStudentIds.forEach(id => updateLessonPaymentStatus(lesson.id, 'paid', due, undefined, id));
      setLessons(prev => prev.map(l => l.id === lesson.id ? { ...l, paymentStatus: 'paid', amountPaid: due * groupStudentIds.length } : l));
      return;
    }
    updateLessonPaymentStatus(lesson.id, 'paid', due);
    updateLesson(lesson.id, {
      paymentStatus: 'paid',
      amountPaid: due
    });
    setLessons(prev => prev.map(l => l.id === lesson.id ? { ...l, paymentStatus: 'paid', amountPaid: due } : l));
    /* confetti removed */
  };

  // Revenue chart data: last 8 weeks only for visual clarity and speed
  const chartData = useMemo(() => {
    return weekEntries.slice(0, 8).map(([weekLabel]) => {
      const fin = weekFinancialsMap[weekLabel] || { weekRevenue: 0, weekUnpaid: 0 };
      return {
        name: weekLabel.split(' ')[1] || weekLabel,
        Einnahmen: fin.weekRevenue,
        Offen: fin.weekUnpaid
      };
    }).reverse();
  }, [weekEntries, weekFinancialsMap]);

  // Attendance breakdown
  const { presentCount, lateCount, absentCount } = calculateOverallAttendance(validLessons, students);
  const attendanceData = [
    { name: reportT('حاضر', 'Present', 'Anwesend'), value: presentCount, color: '#10B981' },
    { name: reportT('متأخر', 'Late', 'Verspätet'), value: lateCount, color: '#F59E0B' },
    { name: reportT('غائب', 'Absent', 'Abwesend'), value: absentCount, color: '#EF4444' }
  ];

  // Q11: Abdo has no printer — Share the report summary, or Save-as-PDF (browser print dialog,
  // scoped by @media print in index.css to this report only). No whole-app printing anymore.
  const buildReportShareText = () => {
    const lines = [
      `${reportT('تقرير الحصص والإيرادات', 'Sessions & Revenue Report', 'Sitzungs- & Einnahmenbericht')} — ${new Date().toLocaleDateString()}`,
      `${reportT('المحصل', 'Collected', 'Einnahmen')}: ${totalCollectedRevenue} ${profile.currency} | ${reportT('المتبقي', 'Due', 'Offen')}: ${totalUnpaidAmount} ${profile.currency}`,
      `${reportT('حصص مكتملة', 'Completed sessions', 'Absolvierte Sitzungen')}: ${completedSessionsCount} | ${reportT('آخر دفعات مستحقة', 'Last payments due', 'Letzte Honorare offen')}: ${unpaidLastSessionsCount}`,
      '',
      ...weekEntries.map(([weekTitle, weekLessons]) => {
        const fin = weekFinancialsMap[weekTitle] || { weekRevenue: 0, weekUnpaid: 0 };
        return `${weekTitle}: ${weekLessons.length} ${reportT('حصة', 'sessions', 'Sitzungen')} — ${reportT('محصل', 'collected', 'eingenommen')} ${fin.weekRevenue} ${profile.currency} — ${reportT('متبقي', 'due', 'offen')} ${fin.weekUnpaid} ${profile.currency}`;
      })
    ];
    return lines.join('\n');
  };

  const handleSaveReportPdf = () => {
    window.print();
  };

  const handleShareReport = async () => {
    const text = buildReportShareText();
    try {
      if (typeof navigator !== 'undefined' && (navigator as any).share) {
        await (navigator as any).share({ title: reportT('تقرير الحصص والإيرادات', 'Sessions & Revenue Report', 'Bericht'), text });
        return;
      }
      throw new Error('no-share');
    } catch {
      // Fallback: copy the summary so it can be pasted into WhatsApp.
      try {
        await navigator.clipboard.writeText(text);
        triggerToast(reportT('تم نسخ ملخص التقرير — الصقه في واتساب', 'Report summary copied — paste it into WhatsApp', 'Berichtszusammenfassung kopiert'));
      } catch {
        triggerToast(reportT('تعذرت المشاركة من المتصفح ده', 'Sharing is not available in this browser', 'Teilen ist in diesem Browser nicht möglich'));
      }
    }
  };

  return (
    <div id="report-export-area" className="space-y-2.5 sm:space-y-3">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
        <div>
          <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-text-main flex items-center gap-1.5 sm:gap-2">
            <BarChart2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary shrink-0" />
            <span>{reportT('التقارير والإحصائيات', 'Reports & Analytics', 'Berichte & Analysen')}</span>
          </h2>
          <p className="text-[10px] sm:text-[11px] text-text-muted font-bold mt-0.5">
            {reportT(
              'متابعة الحصص، الإيرادات الأسبوعية والتحصيل المالي',
              'Sessions, weekly revenue & payment tracking',
              'Sitzungen, wöchentliche Einnahmen & Bezahlungs-Kontrolle'
            )}
          </p>
        </div>

        <div className="report-actions flex items-center gap-2 shrink-0">
          <button
            onClick={handleShareReport}
            className="bg-primary hover:bg-primary-hover text-white font-bold text-[10.5px] sm:text-xs px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs shrink-0"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{reportT('مشاركة', 'Share', 'Teilen')}</span>
          </button>
          <button
            onClick={handleSaveReportPdf}
            className="bg-primary hover:bg-primary-hover text-white font-bold text-[10.5px] sm:text-xs px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs shrink-0"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>{reportT('حفظ PDF', 'Save PDF', 'Als PDF')}</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
        <div className="bg-surface border border-surface-border rounded-lg p-2 sm:p-2.5 shadow-2xs">
          <span className="block text-[9px] font-bold text-text-muted/70 uppercase tracking-wider">
            {reportT('الإيرادات المحصلة', 'Collected Revenue', 'Eingenommene Gebühren')}
          </span>
          <div className="flex items-baseline gap-1 mt-0.5">
            <span className="text-base sm:text-lg font-black font-mono text-primary">
              +{totalCollectedRevenue.toLocaleString()}
            </span>
            <span className="text-[10px] font-bold text-text-muted">{profile.currency}</span>
          </div>
          <span className="text-[9px] text-primary font-bold flex items-center gap-1 mt-1">
            <TrendingUp className="w-3 h-3" /> {reportT('مدفوع من الحصص', 'Paid from sessions', 'Aus Sitzungen bezahlt')}
          </span>
        </div>

        <div className="bg-surface border border-surface-border rounded-lg p-2 sm:p-2.5 shadow-2xs">
          <span className="block text-[9px] font-bold text-text-muted/70 uppercase tracking-wider">
            {reportT('المبالغ المستحقة / المعلقة', 'Unpaid / Due Amount', 'Ausstehende Beträge')}
          </span>
          <div className="flex items-baseline gap-1 mt-0.5">
            <span className="text-base sm:text-lg font-black font-mono text-primary">
              {totalUnpaidAmount.toLocaleString()}
            </span>
            <span className="text-[10px] font-bold text-text-muted">{profile.currency}</span>
          </div>
          <span className="text-[9px] text-primary font-bold flex items-center gap-1 mt-1">
            <Clock className="w-3 h-3" /> {reportT('دفعات معلقة', 'Pending payments', 'Ausstehende Zahlungen')}
          </span>
        </div>

        <div className="bg-surface border border-surface-border rounded-lg p-2 sm:p-2.5 shadow-2xs">
          <span className="block text-[9px] font-bold text-text-muted/70 uppercase tracking-wider">
            {reportT('الحصص المكتملة', 'Completed Sessions', 'Abgeschlossene Sitzungen')}
          </span>
          <div className="flex items-baseline gap-1 mt-0.5">
            <span className="text-base sm:text-lg font-black font-mono text-primary">
              {completedSessionsCount}
            </span>
            <span className="text-[10px] font-bold text-text-muted">{reportT('حصة', 'Sessions', 'Sitzungen')}</span>
          </div>
          <span className="text-[9px] text-text-muted font-bold mt-1 block">
            {reportT('إجمالي الحصص المنفذة', 'Total conducted sessions', 'Gesamt durchgeführte Sitzungen')}
          </span>
        </div>

        <div className="bg-surface border border-surface-border rounded-lg p-2 sm:p-2.5 shadow-2xs transition-all">
          <span className="block text-[9px] font-bold text-text-muted uppercase tracking-wider">
            {reportT('آخر حصة غير مسددة', 'Last Session Unpaid', 'Letzte Sitzung Unbezahlt')}
          </span>
          <div className="flex items-baseline gap-1 mt-0.5">
            <span className={`text-base sm:text-lg font-black font-mono ${unpaidLastSessionsCount > 0 ? 'text-primary' : 'text-text-main'}`}>
              {unpaidLastSessionsCount}
            </span>
            <span className="text-[10px] font-bold text-text-muted">{reportT('باقات', 'Packages', 'Pakete')}</span>
          </div>
          <span className="text-[9px] text-text-muted font-bold flex items-center gap-1 mt-1">
            <AlertTriangle className={`w-3 h-3 ${unpaidLastSessionsCount > 0 ? 'text-primary' : 'text-text-muted'}`} />
            {unpaidLastSessionsCount > 0 
              ? reportT('يجب التحصيل فوراً!', 'Urgent collection needed!', 'Dringend kassieren!') 
              : reportT('الوضع المالي ممتاز', 'All up to date', 'Alles im grünen Bereich')}
          </span>
        </div>
      </div>

      {/* WEEKLY SESSIONS & MONEY LOG LIST */}
      <div className="bg-surface border border-surface-border rounded-lg p-2 sm:p-2.5 shadow-2xs space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-surface-border pb-2">
          <div>
            <h3 className="text-xs font-black text-text-main uppercase tracking-wider flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-primary" />
              <span>{reportT('سجل الحصص والإيرادات الأسبوعي', 'Weekly Sessions & Revenue Log', 'Wöchentliches Sitzungs- & Einnahmen-Protokoll')}</span>
            </h3>
            <p className="text-[10px] text-text-muted font-bold mt-0.5">
              {reportT(
                'عرض تفصيلي لكل حصة مع حالة التحصيل وتنبيهات السداد',
                'Detailed session breakdown with payment and reminder alerts',
                'Jede Sitzung mit erhaltenem Honorar und Bezahlungs-Warnungen'
              )}
            </p>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1 bg-surface-hover/80 p-0.5 rounded-lg border border-surface-border text-[10px] font-bold">
            <button
              onClick={() => setActiveFilter('all')}
              className={`px-2 py-0.5 rounded transition-all cursor-pointer ${
                activeFilter === 'all'
                  ? 'bg-primary text-white shadow-2xs font-black'
                  : 'text-text-muted hover:text-text-main'
              }`}
            >
              {reportT('الكل', 'All', 'Alle')}
            </button>
            <button
              onClick={() => setActiveFilter('this_week')}
              className={`px-2 py-0.5 rounded transition-all cursor-pointer ${
                activeFilter === 'this_week'
                  ? 'bg-primary text-white shadow-2xs font-black'
                  : 'text-text-muted hover:text-text-main'
              }`}
            >
              {reportT('هذا الأسبوع', 'This Week', 'Diese Woche')}
            </button>
            <button
              onClick={() => setActiveFilter('paid')}
              className={`px-2 py-0.5 rounded transition-all cursor-pointer ${
                activeFilter === 'paid'
                  ? 'bg-primary text-white shadow-2xs font-black'
                  : 'text-text-muted hover:text-text-main'
              }`}
            >
              {reportT('مدفوع', 'Paid', 'Bezahlt')}
            </button>
            <button
              onClick={() => setActiveFilter('unpaid')}
              className={`px-2 py-0.5 rounded transition-all cursor-pointer ${
                activeFilter === 'unpaid'
                  ? 'bg-primary text-white shadow-2xs font-black'
                  : 'text-text-muted hover:text-text-main'
              }`}
            >
              {reportT('غير مدفوع', 'Unpaid', 'Unbezahlt')}
            </button>
          </div>
        </div>

        {/* List grouped by week */}
        {totalWeeks === 0 ? (
          <div className="text-center py-4 text-text-muted/70 text-xs font-bold italic">
            {reportT('لا توجد حصص مطابقة لخيارات الفلترة الحالية.', 'No sessions found for the selected filter.', 'Keine Sitzungen für die ausgewählte Filteroption gefunden.')}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between text-[11px] font-bold px-1 text-text-muted">
              <span>
                {reportT('عرض الأسابيع', 'Showing weeks', 'Wochen')}: {paginatedWeekEntries.length} {reportT('من أصل', 'of', 'von')} {totalWeeks}
              </span>
              <span>
                {reportT('صفحة', 'Page', 'Seite')} {safePage} / {totalPages}
              </span>
            </div>

            {paginatedWeekEntries.map(([weekTitle, weekLessons]) => {
              const fin = weekFinancialsMap[weekTitle] || { weekRevenue: 0, weekUnpaid: 0 };
              const open = isWeekOpen(weekTitle);

              return (
                <div key={weekTitle} className="space-y-1.5 border border-surface-border rounded-lg overflow-hidden bg-surface">
                  {/* Week Header */}
                  <div 
                    onClick={() => toggleWeekExpand(weekTitle)}
                    className="bg-surface-hover/80 hover:bg-surface-hover px-3 py-2 flex flex-wrap items-center justify-between gap-1.5 border-b border-surface-border cursor-pointer transition-colors select-none"
                  >
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        className="text-text-muted hover:text-text-main p-0.5 rounded transition-transform"
                      >
                        {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                      <span className="font-extrabold text-xs text-text-main font-mono">
                        📅 {weekTitle}
                      </span>
                      <span className="text-[9px] bg-surface px-1.5 py-0.5 rounded border border-surface-border font-bold text-text-muted">
                        {weekLessons.length} {reportT('حصة', 'Sessions', 'Sitzungen')}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-mono font-bold">
                      <span className="text-primary flex items-center gap-1 text-[11px]">
                        <DollarSign className="w-3 h-3" />
                        +{fin.weekRevenue} {profile.currency}
                      </span>
                      {fin.weekUnpaid > 0 && (
                        <span className="text-primary flex items-center gap-1 bg-primary-soft px-1.5 py-0.5 rounded border border-primary-border text-[10px]">
                          ⚠️ {fin.weekUnpaid} {profile.currency} {reportT('متبقي', 'due', 'offen')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Session Rows */}
                  {open && (
                    <div className="divide-y divide-surface-border p-0.5 animate-in fade-in duration-150">
                      {weekLessons.map(l => {
                        const isLastSession = l.status !== 'cancelled' && l.sessionNumber === l.totalSessionsInPackage;
                        const isUnpaidLastSession = isLastSession && l.paymentStatus !== 'paid';

                        return (
                          <div 
                            key={l.id}
                            onClick={() => openLessonControl(l)}
                            className="p-1.5 sm:p-2 rounded-lg transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer hover:bg-surface-hover"
                          >
                            {/* Left: Group name, date, session info */}
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-xs text-text-main truncate max-w-xs">
                                  {l.groupName || l.title}
                                </span>

                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary-soft text-primary border border-primary-border font-mono">
                                  {reportT('حصة', 'Session', 'Sitzung')} {l.sessionNumber}/{l.totalSessionsInPackage}
                                </span>

                                {l.status === 'completed' ? (
                                  <span className="text-[9px] font-bold text-primary bg-primary-soft px-1.5 py-0.5 rounded flex items-center gap-0.5 border border-primary-border/40">
                                    <CheckCircle2 className="w-2.5 h-2.5" /> {reportT('مكتملة', 'Completed', 'Absolviert')}
                                  </span>
                                ) : (
                                  <span className="text-[9px] font-bold text-text-muted bg-surface-hover px-1.5 py-0.5 rounded flex items-center gap-0.5 border border-surface-border active:scale-95 transition-all">
                                    <Clock className="w-2.5 h-2.5" /> {reportT('مجدولة', 'Scheduled', 'Geplant')}
                                  </span>
                                )}

                                {/* UNPAID LAST SESSION WARNING BADGE */}
                                {isUnpaidLastSession && (
                                  <span className="text-[9px] font-bold text-primary bg-primary-soft px-2 py-0.5 rounded flex items-center gap-1 border border-primary-border animate-pulse">
                                    <AlertCircle className="w-3 h-3" />
                                    {reportT('آخر دفعة مستحقة!', 'Last payment due!', 'Letztes Honorar offen!')}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2 text-[10px] text-text-muted font-bold">
                                <span className="font-mono">{formatDateDisplay(l.date)} {reportT('الساعة', 'at', 'um')} {l.time}</span>
                                <span>•</span>
                                <span>{l.grade}</span>
                                <span>•</span>
                                <span>{l.type === 'online' ? reportT('أونلاين', 'Online', 'Online') : reportT('حضوري', 'In-Person', 'Vor Ort')}</span>
                              </div>
                            </div>

                            {/* Right: Payment collected status & action */}
                            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                              <div className="text-right">
                                {l.paymentStatus === 'paid' ? (
                                  <div>
                                    <span className="font-bold font-mono text-xs text-primary">
                                      +{l.amountPaid || l.amountDue} {profile.currency}
                                    </span>
                                    <span className="block text-[9px] font-bold text-primary uppercase">
                                      ✓ {reportT('تم السداد', 'Paid', 'Bezahlt')}
                                    </span>
                                  </div>
                                ) : l.paymentStatus === 'partial' ? (
                                  <div>
                                    <span className="font-bold font-mono text-xs text-primary">
                                      +{l.amountPaid} {profile.currency}
                                    </span>
                                    <span className="block text-[9px] font-bold text-text-muted uppercase">
                                      {reportT('سداد جزئي', 'Partial', 'Teilweise')} ({l.amountDue - (l.amountPaid || 0)} {reportT('متبقي', 'due', 'offen')})
                                    </span>
                                  </div>
                                ) : (
                                  <div>
                                    <span className="font-bold font-mono text-xs text-text-muted">
                                      0 {profile.currency}
                                    </span>
                                    <span className="block text-[9px] font-bold text-text-muted uppercase">
                                      ⚠️ {reportT('غير مسدد', 'Unpaid', 'Offen')} ({l.amountDue} {profile.currency})
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* Action Button to mark paid quickly */}
                              {l.paymentStatus !== 'paid' && (
                                <button
                                  onClick={(e) => handleMarkAsPaid(e, l)}
                                  className="px-2.5 py-1 bg-primary hover:bg-primary-hover text-white rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1 cursor-pointer"
                                  title={reportT('تحديد كمسدد', 'Mark as paid', 'Als bezahlt markieren')}
                                >
                                  <Check className="w-3 h-3" />
                                  <span>{reportT('سداد', 'Pay', 'Bezahlen')}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Pagination Controls */}
            {totalWeeks > 0 && (
              <Pagination
                currentPage={safePage}
                totalPages={totalPages}
                totalItems={totalWeeks}
                pageSize={pageSize}
                onPageChange={(page) => setCurrentPage(page)}
                onPageSizeChange={(newSize) => {
                  setPageSize(newSize);
                  setCurrentPage(1);
                }}
                pageSizeOptions={[4, 6, 10, 20]}
                itemName={reportT('أسابيع', 'weeks', 'Wochen')}
                className="mt-3"
              />
            )}
          </>
        )}
      </div>

      {/* Revenue & Attendance Visual Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Weekly Revenue Bar Chart */}
        <div className="bg-surface border border-surface-border rounded-xl p-4 shadow-2xs space-y-3">
          <h3 className="text-xs font-bold text-text-main uppercase tracking-wider flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-primary" />
            <span>{reportT('الإيرادات الأسبوعية', 'Weekly Revenue', 'Wöchentlicher Umsatz')} ({profile.currency})</span>
          </h3>

          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis dataKey="name" stroke="var(--color-text-muted)" fontSize={10} />
                <YAxis stroke="var(--color-text-muted)" fontSize={10} />
                <Tooltip />
                <Bar dataKey="Einnahmen" name={reportT('المحصل', 'Collected', 'Einnahmen')} fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Offen" name={reportT('المتبقي', 'Due', 'Offen')} fill="var(--color-text-muted)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Attendance Breakdown */}
        <div className="bg-surface border border-surface-border rounded-xl p-4 shadow-2xs space-y-3">
          <h3 className="text-xs font-bold text-text-main uppercase tracking-wider flex items-center gap-1.5">
            <BarChart2 className="w-4 h-4 text-primary" />
            <span>{reportT('نظرة عامة على الحضور والغياب', 'Attendance Overview', 'Anwesenheitsübersicht')}</span>
          </h3>

          <div className="h-48 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <RePieChart>
                <Pie data={attendanceData} dataKey="value" cx="50%" cy="50%" innerRadius={35} outerRadius={60} paddingAngle={4}>
                  {attendanceData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </RePieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
