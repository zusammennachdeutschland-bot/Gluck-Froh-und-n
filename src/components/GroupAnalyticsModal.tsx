import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { 
  X, BarChart3, Users, Award, TrendingUp, CheckCircle2, 
  XCircle, DollarSign, Video, MapPin, PieChart, ShieldAlert, ChevronRight
} from 'lucide-react';
import { isLikelyFemaleStudent } from '../utils/genderUtils';

interface GroupAnalyticsModalProps {
  onClose: () => void;
}

// Review23 round22: variant stored tokens equal canonical, archived
// (any spelling) = doesn't exist, boolean money is 0, duplicate
// lesson/payment rows count once, exempted is not revenue.
const TOK35: Record<string, string> = { 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'مكتملة': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', canceled: 'cancelled' };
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

export function computeGroupAnalyticsStats(students: any[], groups: any[], lessons: any[], payments: any[]) {
  const trimId22 = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
  const dedupe22 = (rows: any[]): any[] => { // R32 padded duplicate rows count once
    const seen = new Set<string>(); const out: any[] = [];
    for (const r of rows || []) {
      const id = trimId22(r?.id);
      if (id) { if (seen.has(id)) continue; seen.add(id); }
      out.push(r);
    }
    return out;
  };
  const activeStudents = dedupe22((students || []).filter(s => s && !isGone22(s)));
  const activeGroups = dedupe22((groups || []).filter(g => g && !isGone22(g)));
  const goneStudentIds = new Set((students || []).filter(s => s && isGone22(s)).map(s => trimId22(s.id)));
  const modeOf = (s: any) => {
    const g = activeGroups.find(group => trimId22(group.id) === trimId22(s.groupId));
    return normTok22(g?.type) || normTok22(g?.mode);
  };
  const onlineCount = activeStudents.filter(s => modeOf(s) === 'online').length;
  const offlineCount = activeStudents.filter(s => modeOf(s) === 'offline').length;

  const groupStats = activeGroups.map(group => {
    const groupStudents = activeStudents.filter(s => trimId22(s.groupId) === trimId22(group.id));
    const seenLessonIds = new Set<string>();
    const groupLessons = (lessons || []).filter(l => {
      if (!l || isGone22(l) || trimId22(l.groupId) !== trimId22(group.id) || normTok22(l.status) !== 'completed') return false;
      const lid = trimId22(l.id);
      if (lid) { if (seenLessonIds.has(lid)) return false; seenLessonIds.add(lid); }
      return true;
    });
    let totalPresent = 0;
    let totalExpected = 0;
    const countAtt = (raw: any) => {
      const status = normTok22(typeof raw === 'string' ? raw : raw?.status);
      if (!status) return;
      totalExpected++;
      if (status === 'present' || status === 'late') totalPresent++;
    };
    groupLessons.forEach(lesson => {
      const perStudent = lesson.report?.studentAttendance;
      if (perStudent && Object.keys(perStudent).length > 0) {
        Object.entries(perStudent).forEach(([stId, status]) => {
          if (!goneStudentIds.has(trimId22(stId))) countAtt(status);
        });
      } else if (lesson.report?.attendanceStatus) {
        countAtt(lesson.report.attendanceStatus);
      } else if (lesson.attendance) {
        Object.entries(lesson.attendance).forEach(([stId, record]) => {
          if (!goneStudentIds.has(trimId22(stId))) countAtt(record);
        });
      }
    });
    const hasAttendanceData = totalExpected > 0;
    const attendanceRate = hasAttendanceData ? Math.round((totalPresent / totalExpected) * 100) : 0;
    const seenPaymentIds = new Set<string>();
    const totalPaidAmount = (payments || []).reduce((sum, pay) => {
      if (!pay || isGone22(pay)) return sum;
      const pid = trimId22(pay.id);
      if (pid) { if (seenPaymentIds.has(pid)) return sum; seenPaymentIds.add(pid); }
      const student = activeStudents.find(s => trimId22(s.id) === trimId22(pay.studentId));
      if (!student || trimId22(student.groupId) !== trimId22(group.id)) return sum;
      if (normTok22(pay.status) === 'exempted' || normTok22(pay.paymentType) === 'exemption') return sum;
      // Canonical collected amount is amountPaid (amount is legacy
      // fallback only when amountPaid was never recorded).
      const collected = pay.amountPaid !== undefined && pay.amountPaid !== null
        ? money22(pay.amountPaid) : money22(pay.amount);
      return sum + Math.max(0, collected);
    }, 0);
    return {
      group,
      studentCount: groupStudents.length,
      completedLessonsCount: groupLessons.length,
      attendanceRate,
      hasAttendanceData,
      totalPaidAmount,
    };
  }).sort((a, b) => b.studentCount - a.studentCount);
  return { activeStudents, activeGroups, onlineCount, offlineCount, groupStats };
}

export const GroupAnalyticsModal: React.FC<GroupAnalyticsModalProps> = ({ onClose }) => {
  const { students, groups, lessons, payments, _t } = useApp();

  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');

  const { activeStudents, activeGroups, onlineCount, offlineCount, groupStats } = useMemo(
    () => computeGroupAnalyticsStats(students as any, groups as any, lessons as any, payments as any),
    [students, groups, lessons, payments]);

  // Overall metrics
  const totalStudentsCount = activeStudents.length;
  const totalGroupsCount = activeGroups.length;

  // Gender stats (variant spellings read as canonical)
  const maleCount = useMemo(() => {
    return activeStudents.filter(s => normTok22((s as any).gender) === 'male' || (normTok22((s as any).gender) !== 'female' && !isLikelyFemaleStudent(s.name))).length;
  }, [activeStudents]);

  const femaleCount = useMemo(() => {
    return activeStudents.filter(s => normTok22((s as any).gender) === 'female' || (normTok22((s as any).gender) !== 'male' && isLikelyFemaleStudent(s.name))).length;
  }, [activeStudents]);

  // Filtered stats if a specific group is chosen
  const filteredGroupStats = useMemo(() => {
    if (selectedGroupId === 'all') return groupStats;
    return groupStats.filter(item => item.group.id === selectedGroupId);
  }, [groupStats, selectedGroupId]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-surface border border-surface-border w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 border-b border-surface-border flex items-center justify-between bg-surface-hover/50">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 rounded-xl">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-text-main">
                {_t('إحصائيات وتقارير المجموعات', 'Group Analytics & Reports', 'Gruppenstatistiken')}
              </h3>
              <p className="text-xs text-text-muted">
                {_t('ملخص شامِل لأداء المجموعات، نسب الحضور وتوزيع الطلاب', 'Comprehensive overview of group performance & attendance', 'Gesamtübersicht über die Gruppenleistung')}
              </p>
            </div>
          </div>
          <button aria-label={_t('إغلاق', 'Close', 'Schließen')}
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2 text-text-muted hover:text-text-main rounded-xl hover:bg-surface-hover transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="p-3 border-b border-surface-border bg-surface flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-text-muted">{_t('تصفية حسب المجموعة:', 'Filter Group:', 'Gruppe filtern:')}</span>
            <select
              value={selectedGroupId}
              onChange={(e) => setSelectedGroupId(e.target.value)}
              className="px-3 py-1.5 bg-surface-hover border border-surface-border rounded-xl text-xs font-bold text-text-main outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
            >
              <option value="all">{_t('جميع المجموعات', 'All Groups', 'Alle Gruppen')} ({activeGroups.length})</option>
              {activeGroups.map(g => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </div>

          <div className="text-text-muted font-bold text-[11px]">
            {_t(`إجمالي الطلاب: ${totalStudentsCount} طالب`, `Total Students: ${totalStudentsCount}`, `Gesamtschüler: ${totalStudentsCount}`)}
          </div>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-4 no-scrollbar">
          {/* Top Key Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="p-3 bg-indigo-500/5 dark:bg-indigo-500/10 border border-indigo-500/15 rounded-xl flex flex-col justify-between">
              <div className="flex items-center justify-between text-indigo-600 dark:text-indigo-400 mb-1">
                <span className="text-xs font-bold">{_t('إجمالي الطلاب', 'Total Students', 'Schüler')}</span>
                <Users className="w-4 h-4" />
              </div>
              <div className="text-xl font-black text-text-main">{totalStudentsCount}</div>
              <div className="text-[10px] text-text-muted mt-1">{totalGroupsCount} {_t('مجموعة نشطة', 'active groups', 'aktive Gruppen')}</div>
            </div>

            <div className="p-3 bg-pink-500/5 dark:bg-pink-500/10 border border-pink-500/15 rounded-xl flex flex-col justify-between">
              <div className="flex items-center justify-between text-pink-600 dark:text-pink-400 mb-1">
                <span className="text-xs font-bold">{_t('توزيع الجنس', 'Gender', 'Geschlecht')}</span>
                <PieChart className="w-4 h-4" />
              </div>
              <div className="text-sm font-black text-text-main flex items-center justify-between">
                <span>👦 {maleCount} {_t('بنين', 'Boys', 'Jungen')}</span>
                <span>👧 {femaleCount} {_t('بنات', 'Girls', 'Mädchen')}</span>
              </div>
              <div className="text-[10px] text-text-muted mt-1">{_t('نسبة الذكور والإناث', 'Male & Female ratio', 'Geschlechterverhältnis')}</div>
            </div>

            <div className="p-3 bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/15 rounded-xl flex flex-col justify-between">
              <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 mb-1">
                <span className="text-xs font-bold">{_t('الأونلاين والأوفلاين', 'Online / Offline', 'Online / Präsenz')}</span>
                <Video className="w-4 h-4" />
              </div>
              <div className="text-sm font-black text-text-main flex items-center justify-between">
                <span>💻 {onlineCount}</span>
                <span>🏫 {offlineCount}</span>
              </div>
              <div className="text-[10px] text-text-muted mt-1">{_t('نمط الدراسة', 'Study Mode', 'Studienmodus')}</div>
            </div>

            <div className="p-3 bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/15 rounded-xl flex flex-col justify-between">
              <div className="flex items-center justify-between text-amber-600 dark:text-amber-400 mb-1">
                <span className="text-xs font-bold">{_t('متوسط الحضور', 'Avg Attendance', 'Ø Anwesenheit')}</span>
                <TrendingUp className="w-4 h-4" />
              </div>
              <div className="text-xl font-black text-text-main">
                {groupStats.some(g => g.hasAttendanceData)
                  ? `${Math.round(groupStats.filter(g => g.hasAttendanceData).reduce((acc, curr) => acc + curr.attendanceRate, 0) / groupStats.filter(g => g.hasAttendanceData).length)}%`
                  : '—'}
              </div>
              <div className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 mt-1">{_t('معدل ممتاز', 'Excellent', 'Ausgezeichnet')}</div>
            </div>
          </div>

          {/* Group Breakdown Cards */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-black text-text-main flex items-center justify-between">
              <span>{_t('تفاصيل المجموعات والمستويات', 'Group Details & Levels', 'Gruppendetails')}</span>
              <span className="text-[11px] text-text-muted font-normal">({filteredGroupStats.length} {_t('مجموعة', 'groups', 'Gruppen')})</span>
            </h4>

            {filteredGroupStats.length === 0 ? (
              <div className="p-6 text-center text-text-muted text-xs border border-dashed border-surface-border rounded-xl">
                {_t('لا توجد بيانات مجموعات للعرض حالياً', 'No group analytics available', 'Keine Gruppenstatistiken vorhanden')}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {filteredGroupStats.map(({ group, studentCount, completedLessonsCount, attendanceRate, hasAttendanceData, totalPaidAmount }) => (
                  <div 
                    key={group.id} 
                    className="p-3.5 bg-surface-hover/60 border border-surface-border rounded-xl hover:border-primary/30 transition-all flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h5 className="text-xs font-black text-text-main flex items-center gap-1.5">
                          <span>{group.name}</span>
                          <span className={`px-1.5 py-0.2 text-[9.5px] font-bold rounded-md ${
                            (normTok22(group.type) || normTok22((group as any).mode)) === 'online' 
                              ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20'
                              : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                          }`}>
                            {(normTok22(group.type) || normTok22((group as any).mode)) === 'online' ? _t('أونلاين', 'Online', 'Online') : _t('سنتر', 'Center', 'Präsenz')}
                          </span>
                        </h5>
                        <p className="text-[11px] text-text-muted mt-0.5">
                          {group.grade || _t('بدون صف محدد', 'No grade set', 'Keine Klasse')} • {(group.schedules && group.schedules.length > 0
                            ? group.schedules.map(s => `${s.day} ${s.time}`).join('، ')
                            : (group.scheduleDays && group.scheduleDays.length > 0
                              ? `${group.scheduleDays.join('، ')}${group.scheduleTime ? ' ' + group.scheduleTime : ''}`
                              : (group.schedule || _t('بدون موعد', 'No schedule', 'Kein Zeitplan'))))}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="text-xs font-black text-primary">{studentCount}</span>
                        <span className="text-[10px] text-text-muted block">{_t('طالب', 'students', 'Schüler')}</span>
                      </div>
                    </div>

                    {/* Attendance Bar */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10.5px] font-bold">
                        <span className="text-text-muted">{_t('نسبة الالتزام والحضور', 'Attendance Rate', 'Anwesenheitsrate')}</span>
                        <span className={attendanceRate >= 80 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                          {hasAttendanceData ? `${attendanceRate}%` : '—'}
                        </span>
                      </div>
                      <div className="w-full bg-surface-border rounded-full h-1.5 overflow-hidden">
                        <div 
                          className={`h-full rounded-full transition-all duration-500 ${
                            attendanceRate >= 80 ? 'bg-emerald-500' : attendanceRate >= 60 ? 'bg-amber-500' : 'bg-red-500'
                          }`}
                          style={{ width: `${attendanceRate}%` }}
                        />
                      </div>
                    </div>

                    {/* Footer Stats */}
                    <div className="pt-2 border-t border-surface-border/60 flex items-center justify-between text-[10.5px] text-text-muted font-bold">
                      <span>{_t(`الحصص المنفذة: ${completedLessonsCount}`, `Completed Lessons: ${completedLessonsCount}`, `Absolvierte Stunden: ${completedLessonsCount}`)}</span>
                      <span className="text-text-main">{_t(`المتحصلات: ${totalPaidAmount} ج.م`, `Collected: ${totalPaidAmount} EGP`, `Einnahmen: ${totalPaidAmount}`)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-surface-border bg-surface-hover/40 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-primary hover:bg-primary-hover text-white font-bold text-xs rounded-xl shadow-xs transition-transform active:scale-95 cursor-pointer"
          >
            {_t('إغلاق', 'Close', 'Schließen')}
          </button>
        </div>
      </div>
    </div>
  );
};
