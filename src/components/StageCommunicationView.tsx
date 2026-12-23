import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { useLocalToast } from '../shared/useLocalToast';
import { 
  Shield, Send, Printer, MessageCircle, Download, CheckCircle2, 
  AlertTriangle, Phone, FileText, Sparkles, Filter, ChevronDown, Check,
  UserCheck, AlertCircle, Calendar, RefreshCw, Loader2, BookOpen, Users
} from 'lucide-react';
import { StageManager, StageFollowUpRecord, Complaint, StudentActionPlan, TeacherStageEvaluationItem, VisitRecord } from '../types';
import { 
  downloadStageFollowUpPdf, 
  shareStageFollowUpViaWhatsApp, 
  printStageFollowUpReport,
  generateObservationReportContentHtml
} from '../utils/printObservationUtils';
import { calculateStaffAttendanceMetrics } from '../utils/staffAttendanceUtils';
import { formatLocalDate } from '../utils/timeUtils';
import { buildWhatsAppUrl, whatsAppLinkTarget, cleanPhoneNumberForTel } from '../utils/phoneUtils';

export const StageCommunicationView: React.FC = () => {
  const { profile, updateProfile, language, _t, reportLanguage, hodVisits } = useApp();
  const effectiveReportLang = reportLanguage || language || 'ar';
  const schoolSettings = useMemo(() => profile?.schoolSettings || {} as any, [profile?.schoolSettings]);

  // Stage Managers list
  const stageManagers: StageManager[] = useMemo(() => schoolSettings.stageManagers || [], [schoolSettings.stageManagers]);

  const teachers = useMemo(() => schoolSettings.teachers || [], [schoolSettings.teachers]);
  const complaints: Complaint[] = useMemo(() => schoolSettings.complaints || [], [schoolSettings.complaints]);
  const actionPlans: StudentActionPlan[] = useMemo(() => schoolSettings.actionPlans || [], [schoolSettings.actionPlans]);
  const stageFollowUps: StageFollowUpRecord[] = useMemo(() => schoolSettings.stageFollowUps || [], [schoolSettings.stageFollowUps]);
  const visitRecords: VisitRecord[] = useMemo(() => {
    const raw = schoolSettings.visitRecords || [];
    const map = new Map<string, VisitRecord>();
    raw.forEach(v => v?.id && map.set(v.id, v));
    (hodVisits || []).forEach(v => v?.id && map.set(v.id, v));
    return Array.from(map.values());
  }, [schoolSettings.visitRecords, hodVisits]);

  // Selected Stage Manager & Report Form State
  const [selectedManager, setSelectedManager] = useState<StageManager | null>(stageManagers[0] || null);

  React.useEffect(() => {
    if (stageManagers.length > 0) {
      setSelectedManager(prev => {
        // Review21: return the FRESH manager object — keeping `prev`
        // froze name/phone/grades at first selection after an edit.
        return stageManagers.find(m => m.id === prev?.id) || stageManagers[0];
      });
    } else {
      setSelectedManager(null);
    }
  }, [stageManagers]);
  const [reportPeriodType, setReportPeriodType] = useState<'weekly' | 'monthly' | 'termly'>('weekly');
  const [reportWeekNumber, setReportWeekNumber] = useState<number | string>(1);
  const [overallStageNotes, setOverallStageNotes] = useState<string>('');
  const [teachersEvalData, setTeachersEvalData] = useState<Record<string, TeacherStageEvaluationItem>>({});

  const [includeVisits, setIncludeVisits] = useState<boolean>(true);
  const [selectedVisitIds, setSelectedVisitIds] = useState<string[]>([]);
  const [visitsScopeFilter, setVisitsScopeFilter] = useState<'all' | 'unsent'>('all');

  const [includeComplaints, setIncludeComplaints] = useState<boolean>(true);
  const [selectedComplaintIds, setSelectedComplaintIds] = useState<string[]>([]);

  const [includeActionPlans, setIncludeActionPlans] = useState<boolean>(true);
  const [selectedActionPlanIds, setSelectedActionPlanIds] = useState<string[]>([]);

  const [includeAttendance, setIncludeAttendance] = useState<boolean>(true);

  // Toast and Loading States
  const { toastMsg, showToast: triggerToast } = useLocalToast(3500); // pass8 P3-2
  const [activeLoadingAction, setActiveLoadingAction] = useState<{ id: string; type: 'download' | 'share' | 'dispatch' } | null>(null);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);

  // Helper to extract grade numbers (1 to 12) from strings or arrays
  const extractGradeNumbers = (input: string | string[]): Set<number> => {
    const grades = new Set<number>();
    const strings = Array.isArray(input) ? input : [input];

    for (const rawStr of strings) {
      if (!rawStr) continue;
      const str = rawStr.toLowerCase().trim();

      // Range matches like 1-3, 4-6, 7-9, 10-12
      const rangeMatches = Array.from(str.matchAll(/(\d{1,2})\s*[\-–—]\s*(\d{1,2})/g));
      let foundRange = false;
      for (const match of rangeMatches) {
        const start = parseInt(match[1], 10);
        const end = parseInt(match[2], 10);
        if (start >= 1 && end <= 12 && start <= end) {
          for (let g = start; g <= end; g++) {
            grades.add(g);
          }
          foundRange = true;
        }
      }

      if (/أول|اول|1st|prim 1|p1\b|g1\b/i.test(str)) grades.add(1);
      // CrossC: "ثاني عشر" (12th) contains ثاني — it also added
      // grade 2, leaking Grade-12 classes into a Grade-2 stage.
      if (/(ثاني|ثانى)(?!\s*عشر)|2nd|prim 2|p2\b|g2\b/i.test(str)) grades.add(2);
      if (/ثالث|ثالث|3rd|prim 3|p3\b|g3\b/i.test(str)) grades.add(3);
      if (/رابع|رابع|4th|prim 4|p4\b|g4\b/i.test(str)) grades.add(4);
      if (/خامس|خامس|5th|prim 5|p5\b|g5\b/i.test(str)) grades.add(5);
      if (/سادس|سادس|6th|prim 6|p6\b|g6\b/i.test(str)) grades.add(6);
      if (/سابع|سابع|7th|prep 1|m1\b|g7\b/i.test(str)) grades.add(7);
      if (/ثامن|ثامن|8th|prep 2|m2\b|g8\b/i.test(str)) grades.add(8);
      if (/تاسع|تاسع|9th|prep 3|m3\b|g9\b/i.test(str)) grades.add(9);
      if (/عاشر|عاشر|10th|sec 1|g10\b/i.test(str)) grades.add(10);
      if (/حادي\s*عشر|11th|sec 2|g11\b/i.test(str)) grades.add(11);
      if (/ثاني\s*عشر|12th|sec 3|g12\b/i.test(str)) grades.add(12);

      if (!foundRange) {
        const numMatches = str.match(/(?:^|\D)(1[0-2]|[1-9])(?:\D|$)/g);
        if (numMatches) {
          numMatches.forEach(m => {
            const digits = m.match(/1[0-2]|[1-9]/);
            if (digits) {
              const num = parseInt(digits[0], 10);
              if (num >= 1 && num <= 12) grades.add(num);
            }
          });
        }
      }
    }
    return grades;
  };

  // Extract target grade numbers for current selected manager
  const currentManagerGrades = useMemo(() => {
    if (!selectedManager) return new Set<number>();
    const inputs: string[] = [];
    if (selectedManager.assignedGradeGroups && Array.isArray(selectedManager.assignedGradeGroups)) {
      inputs.push(...selectedManager.assignedGradeGroups);
    }
    if ((selectedManager as any).gradeBand) {
      inputs.push((selectedManager as any).gradeBand);
    }
    return extractGradeNumbers(inputs);
  }, [selectedManager]);

  // Check if a item's gradeClass/className matches current stage
  const matchesStage = (gradeClassStr: string): boolean => {
    if (!gradeClassStr) return true;
    if (currentManagerGrades.size === 0) return true; // fallback if no specific stage set
    const itemGrades = extractGradeNumbers(gradeClassStr);
    if (itemGrades.size === 0) return true;
    for (const g of itemGrades) {
      if (currentManagerGrades.has(g)) return true;
    }
    return false;
  };

  // =========================================================================
  // CRITICAL REPORT FILTERING & LIFECYCLE LOGIC
  // =========================================================================

  // Supervised teachers for selected stage manager (Automatic Grade-Based Auto-Association)
  const supervisedTeachers = useMemo(() => {
    if (!selectedManager) return [];
    return teachers.filter(t => {
      if (t.isHod) return false;

      // Combine direct assignedClasses and schedule classes
      const directClasses = t.assignedClasses || [];
      const teacherScheduleRecords: any[] = [];
      const ts = schoolSettings.teacherSchedules?.[t.id];
      if (ts) {
        Object.values(ts).forEach((dayArr: any) => {
          if (Array.isArray(dayArr)) teacherScheduleRecords.push(...dayArr);
        });
      }
      const scheduleClasses = teacherScheduleRecords.map(r => r.className).filter(Boolean);
      const allClasses = Array.from(new Set([...directClasses, ...scheduleClasses]));

      const tGrades = extractGradeNumbers(allClasses);

      if (currentManagerGrades.size > 0) {
        if (tGrades.size > 0) {
          for (const g of tGrades) {
            if (currentManagerGrades.has(g)) return true;
          }
        }
        // Review21: no substring fallback — class "10A" includes "1",
        // leaking Grade-10 teachers into a Grades 1-3 manager's list.
        // extractGradeNumbers already parses 10A/G10/Grade 10 exactly.
      } else {
        return true;
      }

      return false;
    });
  }, [teachers, currentManagerGrades, selectedManager, schoolSettings.teacherSchedules]);

  // 0. Classroom Visits Lifecycle Filtering:
  // - Current Week & Unsent Visits: Includes visits for teachers/grades in this stage that have not yet been sent (weeklyReportSent !== true)
  const stageVisits = useMemo(() => {
    return visitRecords.filter(visit => {
      // If user chose to filter only unsent visits
      if (visitsScopeFilter === 'unsent' && visit.weeklyReportSent) return false;

      // Check match by grade / class
      const visitGradeClass = visit.className || (visit as any).class || (visit as any).gradeClass || '';
      if (visitGradeClass && currentManagerGrades.size > 0) {
        // Team35: a visit to a class outside this stage must not leak
        // in just because its teacher also teaches inside the stage.
        return matchesStage(visitGradeClass)
          && extractGradeNumbers(visitGradeClass).size > 0
          ? [...extractGradeNumbers(visitGradeClass)].some(g => currentManagerGrades.has(g))
          : matchesStage(visitGradeClass);
      }
      if (visitGradeClass && matchesStage(visitGradeClass)) return true;

      // If no grade in visit record, check if teacher is one of the supervised teachers for this stage
      if (visit.teacherId) {
        return supervisedTeachers.some(t => t.id === visit.teacherId);
      }

      // If stage has no specific assigned grades, match all
      if (currentManagerGrades.size === 0) return true;

      return matchesStage(visitGradeClass);
    });
  }, [visitRecords, currentManagerGrades, supervisedTeachers, visitsScopeFilter]);

  // 1. Complaints Lifecycle Filtering:
  // - Pending/Open Complaints: Include all new complaints for the selected stage where weeklyReportSent === false
  // - Resolved Complaints: Include resolved complaints ONLY IF they have not yet been reported (weeklyReportSent === false AND status === 'RESOLVED')
  const stageComplaints = useMemo(() => {
    return complaints.filter(c => {
      // Must match stage
      if (!matchesStage(c.gradeClass)) return false;

      // Must NOT have been sent in a previous report
      if (c.weeklyReportSent) return false;

      const normStatus = (c.actionTaken || '').toLowerCase();

      // Check if complaint is open or resolved
      // In both cases, weeklyReportSent === false allows it into current report
      return true;
    });
  }, [complaints, currentManagerGrades]);

  const pendingComplaintsCount = stageComplaints.filter(c => !c.actionTaken || !c.actionTaken.includes('RESOLVED')).length;
  const newlyResolvedComplaintsCount = stageComplaints.filter(c => c.actionTaken && c.actionTaken.includes('RESOLVED')).length;

  // 2. Academic Action Plans Lifecycle Filtering:
  // - Active Plans (ACTIVE): Include all active plans currently ongoing for students in this stage.
  // - Newly Resolved Plans (RESOLVED): Include resolved/completed action plans ONLY ONCE for current cycle (reportedAsResolved === false).
  const stageActionPlans = useMemo(() => {
    return actionPlans.filter(plan => {
      // Must match stage
      if (!matchesStage(plan.gradeClass)) return false;

      // If active plan: always include
      if (plan.status === 'ACTIVE') return true;

      // If resolved plan: include ONLY IF reportedAsResolved === false
      if (plan.status === 'RESOLVED') {
        return !plan.reportedAsResolved;
      }

      return false;
    });
  }, [actionPlans, currentManagerGrades]);

  const activePlans = stageActionPlans.filter(p => p.status === 'ACTIVE');
  const newlyResolvedPlans = stageActionPlans.filter(p => p.status === 'RESOLVED' && !p.reportedAsResolved);

  // Synchronize selection arrays when manager or available items change.
  // Team35: depend on the IDS — manager-only deps left new complaints/
  // plans unselected (and stale ids selected) while the view stayed open.
  const stageVisitIdsKey = stageVisits.map(v => v.id).join(',');
  const stageComplaintIdsKey = stageComplaints.map(c => c.id).join(',');
  const stageActionPlanIdsKey = stageActionPlans.map(p => p.id).join(',');
  React.useEffect(() => {
    setSelectedVisitIds(stageVisitIdsKey ? stageVisitIdsKey.split(',') : []);
  }, [selectedManager?.id, stageVisitIdsKey]);

  React.useEffect(() => {
    setSelectedComplaintIds(stageComplaintIdsKey ? stageComplaintIdsKey.split(',') : []);
  }, [selectedManager?.id, stageComplaintIdsKey]);

  React.useEffect(() => {
    setSelectedActionPlanIds(stageActionPlanIdsKey ? stageActionPlanIdsKey.split(',') : []);
  }, [selectedManager?.id, stageActionPlanIdsKey]);

  // Names formatting for signature blocks
  const rawHod = schoolSettings.hodName || '';
  const formattedHodName = rawHod.replace(/^أ[\.\/]\s*/, '');
  const rawManagerName = selectedManager?.name || 'مدير المرحلة';
  const formattedManagerName = rawManagerName.replace(/^أ[\.\/]\s*/, '');

  // =========================================================================
  // MEMOIZED INCLUDED ITEMS & REPORT BUILDER
  // =========================================================================
  const includedVisitsList = useMemo(() => {
    if (!includeVisits) return [];
    return stageVisits.filter(v => selectedVisitIds.includes(v.id));
  }, [includeVisits, stageVisits, selectedVisitIds]);

  const includedComplaintsList = useMemo(() => {
    if (!includeComplaints) return [];
    return stageComplaints.filter(c => selectedComplaintIds.includes(c.id));
  }, [includeComplaints, stageComplaints, selectedComplaintIds]);

  const includedActionPlansList = useMemo(() => {
    if (!includeActionPlans) return [];
    return stageActionPlans.filter(p => selectedActionPlanIds.includes(p.id));
  }, [includeActionPlans, stageActionPlans, selectedActionPlanIds]);

  // Build current active draft report object from form state
  const buildCurrentDraftRecord = (): StageFollowUpRecord | null => {
    if (!selectedManager) return null;

    // FIX165-D (28 P2): scope totals/rankings to THIS manager's
    // supervised teachers — other stages must not leak into the report.
    const attendanceMetrics = calculateStaffAttendanceMetrics(
      schoolSettings.staffAttendanceRecords || [],
      supervisedTeachers,
      schoolSettings,
      reportPeriodType === 'monthly' ? 'this_month' : 'this_week',
      'all',
      { teacherIds: supervisedTeachers.map(t => t.id) }
    );

    const resolvedTeachersData = supervisedTeachers.map(teacher => {
      const existing = teachersEvalData[teacher.id];
      const attStat = attendanceMetrics.teacherStats.find(s => s.teacherId === teacher.id);
      const attData = {
        absencesCount: attStat?.absences || 0,
        lateArrivalsCount: attStat?.lateArrivals || 0,
        earlyLeavesCount: attStat?.earlyLeaves || 0,
        delayMinutes: attStat?.delayMinutes || 0,
        disciplineScore: attStat ? attStat.disciplineScore : 100
      };

      if (existing) {
        return {
          ...existing,
          ...attData
        };
      }
      const directClasses = teacher.assignedClasses || [];
      const teacherScheduleRecords: any[] = [];
      const ts = schoolSettings.teacherSchedules?.[teacher.id];
      if (ts) {
        Object.values(ts).forEach((dayArr: any) => {
          if (Array.isArray(dayArr)) teacherScheduleRecords.push(...dayArr);
        });
      }
      const scheduleClasses = teacherScheduleRecords.map(r => r.className).filter(Boolean);
      const allClasses = Array.from(new Set([...directClasses, ...scheduleClasses]));
      // Team35: real counts from the items included in THIS report —
      // visits/complaints were hardcoded 0 and sessions invented as 3,
      // so the printed teacher table contradicted its own attachments.
      const totalSessions = teacherScheduleRecords.filter((r: any) => r.className || r.subjectName).length
        || (teacher as any).totalSessions || 0;
      const teacherVisits = includedVisitsList.filter(v => v.teacherId === teacher.id);
      const scoredVisits = teacherVisits.filter(v => Number((v as any).overallScore) > 0);
      const teacherComplaints = includedComplaintsList.filter(c => c.teacherId === teacher.id);

      return {
        teacherId: teacher.id,
        teacherName: teacher.name,
        assignedClasses: allClasses,
        totalSessions: totalSessions,
        visitsCount: teacherVisits.length,
        visitsAvgScore: scoredVisits.length > 0
          ? Math.round(scoredVisits.reduce((acc, v) => acc + Number((v as any).overallScore), 0) / scoredVisits.length)
          : 'لا توجد',
        complaintsCount: teacherComplaints.length,
        complaintsStatus: teacherComplaints.length > 0 ? 'جاري متابعة الشكوى' : 'منتظم',
        curriculumAdherence: 'ممتاز',
        bookletChecking: 'منتظم',
        classroomManagement: 'ممتاز',
        punctuality: 'ملتزم',
        customNotes: '',
        ...attData
      };
    });

    return {
      id: 'draft-current',
      stageManagerId: selectedManager.id,
      stageManagerName: selectedManager.name,
      gradeBand: (selectedManager.assignedGradeGroups || []).join(', ') || 'عام',
      periodType: reportPeriodType,
      weekNumber: reportWeekNumber,
      date: formatLocalDate(),
      timestamp: Date.now(),
      teachersData: resolvedTeachersData.length > 0 ? resolvedTeachersData : Object.values(teachersEvalData),
      overallStageNotes: overallStageNotes.trim(),
      includeVisits,
      selectedVisitIds,
      includedVisits: includedVisitsList,
      includeComplaints,
      selectedComplaintIds,
      includedComplaints: includedComplaintsList,
      includeActionPlans,
      selectedActionPlanIds,
      includedActionPlans: includedActionPlansList,
      includeAttendance,
      attendanceSummary: {
        totalAbsences: attendanceMetrics.totalAbsences,
        totalLateArrivals: attendanceMetrics.totalLateArrivals,
        totalEarlyLeaves: attendanceMetrics.totalEarlyLeaves,
        totalDelayMinutes: attendanceMetrics.totalDelayMinutes,
        totalLostHours: attendanceMetrics.totalLostHours,
        mostAbsentTeachers: attendanceMetrics.mostAbsentTeachers,
        mostLateTeachers: attendanceMetrics.mostLateTeachers,
        mostEarlyLeaveTeachers: attendanceMetrics.mostEarlyLeaveTeachers
      }
    };
  };

  // =========================================================================
  // DISPATCH REPORT ACTION (After Dispatch Lifecycle Updates)
  // =========================================================================
  // S8-96: approving/archiving a report is NOT sending it. Included
  // visits/complaints/plans are marked sent only when the report is
  // actually shared/printed/downloaded (markReportItemsSent below).
  const markReportItemsSent = (record: StageFollowUpRecord) => {
    const nowIso = new Date().toISOString();
    const visitIds = new Set((record.includedVisits || []).map((v: any) => v.id));
    const complaintIds = new Set((record.includedComplaints || []).map((c: any) => c.id));
    const resolvedPlanIds = new Set(
      (record.includedActionPlans || []).filter((pl: any) => pl.status === 'RESOLVED').map((pl: any) => pl.id)
    );
    if (visitIds.size === 0 && complaintIds.size === 0 && resolvedPlanIds.size === 0) return;
    updateProfile({
      schoolSettings: {
        ...schoolSettings,
        visitRecords: visitRecords.map(v => visitIds.has(v.id)
          ? { ...v, weeklyReportSent: true, weeklyReportDate: nowIso } : v),
        complaints: complaints.map(c => complaintIds.has(c.id)
          ? { ...c, weeklyReportSent: true, weeklyReportDate: nowIso } : c),
        actionPlans: actionPlans.map(plan => resolvedPlanIds.has(plan.id)
          ? { ...plan, reportedAsResolved: true } : plan),
      }
    });
  };

  const handleDispatchReport = () => {
    if (!selectedManager) return;
    setActiveLoadingAction({ id: selectedManager.id, type: 'dispatch' });

    const draftRecord = buildCurrentDraftRecord();
    if (!draftRecord) {
      setActiveLoadingAction(null);
      return;
    }

    const newReportRecord: StageFollowUpRecord = {
      ...draftRecord,
      id: Date.now().toString()
    };

    const updatedFollowUps = [newReportRecord, ...stageFollowUps];

    const updatedSettings = {
      ...schoolSettings,
      stageFollowUps: updatedFollowUps
    };

    updateProfile({ schoolSettings: updatedSettings });

    triggerToast(_t('تم اعتماد وأرشفة التقرير 📑 — لم يُرسل بعد؛ شاركه أو اطبعه للإرسال الفعلي', 'Report approved & archived 📑 — not sent yet; share or print it to actually send', 'Bericht genehmigt & archiviert 📑 — noch nicht gesendet'));
    setActiveLoadingAction(null);
    setIsPreviewModalOpen(false);
  };

  // PDF Download / Print / WhatsApp
  const handleDownloadPdf = async (record: StageFollowUpRecord) => {
    if (activeLoadingAction) return;
    setActiveLoadingAction({ id: record.id, type: 'download' });
    try {
      const result = await downloadStageFollowUpPdf(record, schoolSettings, (effectiveReportLang === 'ar'), effectiveReportLang);
      // Review21: failure returns {success:false}, it does not throw —
      // marking sent anyway hid visits/complaints never dispatched.
      if (result?.success) {
        markReportItemsSent(record); // S8-96 actual dispatch
      } else {
        triggerToast(_t('فشل تحميل التقرير — لم يُعلَّم كمُرسل', 'Report download failed — not marked as sent', 'Download fehlgeschlagen — nicht als gesendet markiert'));
      }
    } catch (err) {
      console.error('Download PDF error:', err);
    } finally {
      setActiveLoadingAction(null);
    }
  };

  const handleShareWhatsApp = async (record: StageFollowUpRecord) => {
    if (activeLoadingAction) return;
    setActiveLoadingAction({ id: record.id, type: 'share' });
    try {
      await shareStageFollowUpViaWhatsApp(record, schoolSettings, (effectiveReportLang === 'ar'), effectiveReportLang);
      markReportItemsSent(record); // S8-96 actual dispatch
    } catch (err) {
      console.error('Share WhatsApp error:', err);
    } finally {
      setActiveLoadingAction(null);
    }
  };

  const handlePrintReport = (record: StageFollowUpRecord) => {
    printStageFollowUpReport(record, schoolSettings, (effectiveReportLang === 'ar'), effectiveReportLang);
    markReportItemsSent(record); // S8-96 actual dispatch
  };

  const handleDownloadDraftPdf = async () => {
    const draft = buildCurrentDraftRecord();
    if (!draft) return;
    await handleDownloadPdf(draft);
  };

  const handlePrintDraftReport = () => {
    const draft = buildCurrentDraftRecord();
    if (!draft) return;
    handlePrintReport(draft);
  };

  return (
    <div className="space-y-3 max-w-7xl mx-auto pb-12 font-sans dir-rtl text-right">
      {/* Toast Notification */}
      {/* Pass7 P3-1: persistent empty live region; visual toast below is aria-hidden */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{toastMsg ?? ''}</div>
      {toastMsg && (
        <div aria-hidden="true" className="fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] left-1/2 -translate-x-1/2 z-50 w-max max-w-[calc(100vw-2rem)] flex items-center gap-2.5 bg-emerald-700 text-white px-5 py-3 rounded-xl shadow-2xl font-bold text-[11px] animate-bounce border border-emerald-500">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-200 shrink-0" />
          <span className="min-w-0 break-words">{toastMsg}</span>
        </div>
      )}

      {/* Stage Managers Selector Tabs */}
      {stageManagers.length > 0 ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap px-1">
            <h2 className="text-[11px] font-black text-text-muted uppercase tracking-wider">
              {_t('اختر المرحلة الدراسية / مدير المرحلة:', 'Select Stage Manager:', 'Stufenleiter auswählen:')}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5">
            {stageManagers.map((mgr) => {
              const isSelected = selectedManager?.id === mgr.id;
              const mgrFollowUps = stageFollowUps.filter(f => f.stageManagerId === mgr.id);
              const latest = mgrFollowUps[0];

              return (
                <button
                  key={mgr.id}
                  onClick={() => setSelectedManager(mgr)}
                  className={`p-2.5 rounded-xl border text-right transition-all cursor-pointer flex flex-col justify-between gap-1.5 relative overflow-hidden ${
                    isSelected 
                      ? 'bg-primary/10 border-primary shadow-sm ring-2 ring-primary/20' 
                      : 'bg-surface border-surface-border hover:border-primary/40 hover:bg-surface-hover'
                  }`}
                >
                  {isSelected && (
                    <span className="absolute top-3 left-3 w-2.5 h-2.5 rounded-full bg-primary animate-pulse" />
                  )}

                  <div>
                    <div className="flex items-center gap-2.5">
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-[11px] ${
                        isSelected ? 'bg-primary text-white' : 'bg-surface-hover text-text-main border border-surface-border'
                      }`}>
                        {mgr.name?.charAt(0) || 'م'}
                      </div>
                      <div>
                        <h3 className="text-[11px] font-black text-text-main">{mgr.name}</h3>
                        <p className="text-[10px] text-primary font-bold mt-0.5">
                          {(mgr.assignedGradeGroups || []).join(', ') || 'جميع المراحل'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-surface-border/60 flex items-center justify-between text-[10px] text-text-muted">
                    <span>{_t('آخر تقرير:', 'Last Report:', 'Letzter Bericht:')}</span>
                    <span className="font-bold text-text-main">
                      {latest ? latest.date : 'لم يُرسَل بعد'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-surface border border-dashed border-surface-border rounded-2xl p-8 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-2">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-black text-text-main">
            {_t('لم يتم إضافة مديري مراحل بعد', 'No Stage Managers Added Yet', 'Keine Stufenleiter hinzugefügt')}
          </h3>
          <p className="text-xs text-text-muted max-w-md mx-auto">
            {_t('يرجى الانتقال إلى إعدادات المدرسة وقسم اللغة لإضافة وتعيين مديري المراحل ومسؤولي السكرتارية لمتابعة التقارير.', 'Please configure stage managers in School Settings to manage reports and communication.', 'Bitte Stufenleiter in den Schuleinstellungen konfigurieren.')}
          </p>
        </div>
      )}

      {/* Selected Stage Dashboard & Report Builder */}
      {selectedManager && (
      <div className="bg-surface border border-surface-border rounded-3xl p-3 shadow-2xs space-y-3">
        
        {/* Stage Summary Banner */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 p-2.5 bg-surface-hover/40 rounded-xl border border-surface-border">
          <div className="flex items-center gap-1.5">
            <div className="w-12 h-12 rounded-xl bg-primary/15 text-primary border border-primary/20 flex items-center justify-center font-black text-base shadow-xs">
              {selectedManager.name?.charAt(0) || 'م'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-[11px] font-black text-text-main">{selectedManager.name}</h2>
                <span className="px-2.5 py-0.5 bg-primary/10 text-primary text-[10px] font-bold rounded-lg border border-primary/20">
                  {(selectedManager.assignedGradeGroups || []).join(', ') || 'عام'}
                </span>
              </div>
              <p className="text-[11px] text-text-muted mt-0.5">
                {_t('المعلمون التابعون للمرحلة تلقائياً:', 'Supervised Teachers:', 'Zugewiesene Lehrer:')} <strong className="text-text-main">{supervisedTeachers.length} معلم</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {selectedManager.phone && (
              <a
                href={`tel:${cleanPhoneNumberForTel(selectedManager.phone)}`}
                className="px-2 py-1 bg-surface hover:bg-slate-200 dark:hover:bg-slate-800 text-text-main rounded-xl border border-surface-border text-[11px] font-bold transition-all flex items-center gap-1.5"
              >
                <Phone className="w-3.5 h-3.5 text-primary" />
                <span>{selectedManager.phone}</span>
              </a>
            )}
            <a
              href={buildWhatsAppUrl(selectedManager.phone)}
              target={whatsAppLinkTarget(buildWhatsAppUrl(selectedManager.phone))}
              rel="noreferrer"
              className="p-2.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 rounded-xl border border-emerald-500/20 transition-all"
              title="WhatsApp"
            >
              <MessageCircle className="w-4 h-4" />
            </a>
          </div>
        </div>

        {/* REPORT GENERATION CONTROLS */}
        <div className="p-3 bg-gradient-to-br from-primary/5 via-surface to-surface-hover/30 border border-primary/20 rounded-xl space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 border-b border-surface-border pb-3">
            <div>
              <h3 className="text-[11px] font-black text-text-main flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" />
                <span>{_t('تخصيص التقرير الجديد للمرحلة', 'Configure Stage Report', 'Bericht konfigurieren')}</span>
              </h3>
            </div>

            {/* Period Selector */}
            <div className="flex items-center gap-1.5 bg-surface p-1 rounded-xl border border-surface-border">
              <button
                onClick={() => setReportPeriodType('weekly')}
                className={`px-3 py-1 text-[11px] font-bold rounded-lg transition-all ${
                  reportPeriodType === 'weekly' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted hover:text-text-main'
                }`}
              >
                تقرير أسبوعي
              </button>
              <button
                onClick={() => setReportPeriodType('monthly')}
                className={`px-3 py-1 text-[11px] font-bold rounded-lg transition-all ${
                  reportPeriodType === 'monthly' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted hover:text-text-main'
                }`}
              >
                تقرير شهري
              </button>
              <button
                onClick={() => setReportPeriodType('termly')}
                className={`px-3 py-1 text-[11px] font-bold rounded-lg transition-all ${
                  reportPeriodType === 'termly' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted hover:text-text-main'
                }`}
              >
                تقرير التيرم الشامل
              </button>
            </div>
          </div>

          {/* Form Fields */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-text-muted mb-1">
                {_t('رقم الأسبوع / النطاق الزمني:', 'Week Number:', 'Wochennummer:')}
              </label>
              <input
                type="text"
                value={reportWeekNumber}
                onChange={(e) => setReportWeekNumber(e.target.value)}
                placeholder="مثال: الأسبوع 4"
                className="w-full h-9 px-3 bg-surface border border-surface-border rounded-xl text-[11px] font-bold text-text-main focus:border-primary focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-text-muted mb-1">
                {_t('توصيات وملاحظات رئيس القسم العامة للمرحلة:', 'Overall Stage Recommendations:', 'Empfehlungen:')}
              </label>
              <input
                type="text"
                value={overallStageNotes}
                onChange={(e) => setOverallStageNotes(e.target.value)}
                placeholder="اكتب التوصيات والملاحظات الرئيسية لمدير المرحلة هنا..."
                className="w-full h-9 px-3 bg-surface border border-surface-border rounded-xl text-[11px] font-bold text-text-main focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          {/* SECTION 0: VISITS OPTIONS (اختيار الزيارات الصفية لإدراجها في التقرير) */}
          <div className="pt-3 border-t border-surface-border space-y-3">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeVisits}
                  onChange={(e) => setIncludeVisits(e.target.checked)}
                  className="w-4 h-4 text-primary rounded border-surface-border accent-primary"
                />
                <span className="text-[11px] font-black text-text-main">
                  {_t('إدراج الزيارات الصفية في تقرير المرحلة (اختيار الزيارات)', 'Include Classroom Visits in Report', 'Unterrichtsbesuche einbeziehen')}
                </span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVisitsScopeFilter(visitsScopeFilter === 'all' ? 'unsent' : 'all')}
                  className="text-[10px] text-text-muted hover:text-text-main underline cursor-pointer"
                >
                  {visitsScopeFilter === 'all' ? _t('عرض غير المرسلة فقط', 'Show Unsent Only', 'Nur Ungesendete') : _t('عرض كل زيارات المرحلة', 'Show All Stage Visits', 'Alle Stufenbesuche')}
                </button>
                {stageVisits.length > 0 && includeVisits && (
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedVisitIds.length === stageVisits.length) {
                        setSelectedVisitIds([]);
                      } else {
                        setSelectedVisitIds(stageVisits.map(v => v.id));
                      }
                    }}
                    className="text-[10px] text-primary hover:underline font-bold cursor-pointer"
                  >
                    {selectedVisitIds.length === stageVisits.length ? 'إلغاء تحديد الكل' : 'تحديد الكل'}
                  </button>
                )}
                <span className="text-[10px] font-bold text-text-muted">
                  {stageVisits.length} زيارة متاحة ({selectedVisitIds.length} محددة)
                </span>
              </div>
            </div>

            {includeVisits && (
              <div className="p-3 bg-surface border border-surface-border rounded-xl space-y-2 max-h-52 overflow-y-auto">
                {stageVisits.length === 0 ? (
                  <div className="text-[11px] text-text-muted text-center py-2">
                    {visitsScopeFilter === 'unsent'
                      ? _t('لا توجد زيارات صفية غير مبعوثة لهذه المرحلة حالياً (انقر على "عرض كل زيارات المرحلة")', 'No unsent visits found. Click "Show All Stage Visits"', 'Keine ungesendeten Besuche vorhanden')
                      : _t('لا توجد أي زيارات صفية مسجلة لهذه المرحلة حالياً', 'No visits found for this stage currently', 'Keine Besuche vorhanden')}
                  </div>
                ) : (
                  stageVisits.map(visit => {
                    const isChecked = selectedVisitIds.includes(visit.id);
                    const teacher = teachers.find(t => t.id === visit.teacherId);
                    const teacherName = teacher?.name || visit.teacherName || 'معلم غير محدد';
                    const visitGrade = visit.className || visit.class || (visit as any).gradeClass || 'صف غير محدد';
                    const score = (visit as any).totalScore ?? (visit as any).overallScore ?? (visit as any).score ?? 0;
                    const maxScore = (visit as any).maxScore ?? 75;

                    return (
                      <label key={visit.id} className="flex items-center justify-between p-2 bg-surface-hover/30 hover:bg-surface-hover/60 rounded-lg cursor-pointer text-[11px] transition-colors">
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedVisitIds(prev => [...prev, visit.id]);
                              } else {
                                setSelectedVisitIds(prev => prev.filter(id => id !== visit.id));
                              }
                            }}
                            className="w-3.5 h-3.5 text-primary rounded border-surface-border accent-primary shrink-0"
                          />
                          <span className="font-bold text-text-main shrink-0">{teacherName}</span>
                          <span className="text-primary font-bold shrink-0">[{visitGrade}]</span>
                          {(visit.date || (visit as any).visitedDate) && (
                            <span className="text-[10px] text-text-muted shrink-0">— {visit.date || (visit as any).visitedDate}</span>
                          )}
                          {visit.focusAreas && (
                            <span className="text-text-muted text-[10px] truncate max-w-xs">— {visit.focusAreas}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {visit.weeklyReportSent && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 border border-blue-500/20">
                              مدرجة سابقاً
                            </span>
                          )}
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-primary/10 text-primary">
                            {score}/{maxScore}
                          </span>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* SECTION A: COMPLAINTS OPTIONS (إدراج الشكاوى المتبادلة) */}
          <div className="pt-3 border-t border-surface-border space-y-3">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeComplaints}
                  onChange={(e) => setIncludeComplaints(e.target.checked)}
                  className="w-4 h-4 text-primary rounded border-surface-border accent-primary"
                />
                <span className="text-[11px] font-black text-text-main">
                  {_t('إدراج الشكاوى وملاحظات أولياء الأمور (إدراج الشكاوى المتبادلة)', 'Include Complaints in Report', 'Beschwerden einbeziehen')}
                </span>
              </label>
              <span className="text-[10px] font-bold text-text-muted">
                {stageComplaints.length} شكوى متاحة
              </span>
            </div>

            {includeComplaints && (
              <div className="p-3 bg-surface border border-surface-border rounded-xl space-y-2 max-h-48 overflow-y-auto">
                {stageComplaints.length === 0 ? (
                  <div className="text-[11px] text-text-muted text-center py-2">لا توجد شكاوى جديدة أو معلقة لهذه المرحلة حالياً</div>
                ) : (
                  stageComplaints.map(c => {
                    const isChecked = selectedComplaintIds.includes(c.id);
                    const isResolved = c.actionTaken && c.actionTaken.includes('RESOLVED');
                    return (
                      <label key={c.id} className="flex items-center justify-between p-2 bg-surface-hover/30 hover:bg-surface-hover/60 rounded-lg cursor-pointer text-[11px]">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedComplaintIds(prev => [...prev, c.id]);
                              } else {
                                setSelectedComplaintIds(prev => prev.filter(id => id !== c.id));
                              }
                            }}
                            className="w-3.5 h-3.5 text-primary rounded border-surface-border accent-primary"
                          />
                          <span className="font-bold text-text-main">{c.studentNameAr || c.studentNameEn} ({c.gradeClass})</span>
                          <span className="text-text-muted line-clamp-1">— {c.reason}</span>
                        </div>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          isResolved ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600'
                        }`}>
                          {isResolved ? 'تم الحل حديثاً' : 'قيد المتابعة'}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* SECTION B: ACTION PLANS OPTIONS (إدراج خطط الدعم الأكاديمي والعلاجية) */}
          <div className="pt-3 border-t border-surface-border space-y-3">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeActionPlans}
                  onChange={(e) => setIncludeActionPlans(e.target.checked)}
                  className="w-4 h-4 text-primary rounded border-surface-border accent-primary"
                />
                <span className="text-[11px] font-black text-text-main">
                  {_t('إدراج خطط الدعم الأكاديمي والعلاجية في التقرير', 'Include Academic Action Plans in Report', 'Förderpläne einbeziehen')}
                </span>
              </label>
              <span className="text-[10px] font-bold text-text-muted">
                {stageActionPlans.length} خطة متاحة
              </span>
            </div>

            {includeActionPlans && (
              <div className="p-3 bg-surface border border-surface-border rounded-xl space-y-2 max-h-48 overflow-y-auto">
                {stageActionPlans.length === 0 ? (
                  <div className="text-[11px] text-text-muted text-center py-2">لا توجد خطط دعم أكاديمي نشطة لهذه المرحلة حالياً</div>
                ) : (
                  stageActionPlans.map(plan => {
                    const isChecked = selectedActionPlanIds.includes(plan.id);
                    const isResolved = plan.status === 'RESOLVED';
                    return (
                      <label key={plan.id} className="flex items-center justify-between p-2 bg-surface-hover/30 hover:bg-surface-hover/60 rounded-lg cursor-pointer text-[11px]">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedActionPlanIds(prev => [...prev, plan.id]);
                              } else {
                                setSelectedActionPlanIds(prev => prev.filter(id => id !== plan.id));
                              }
                            }}
                            className="w-3.5 h-3.5 text-primary rounded border-surface-border accent-primary"
                          />
                          <span className="font-bold text-text-main">{plan.studentNameAr || plan.studentNameEn} ({plan.gradeClass})</span>
                          <span className="text-text-muted">— المعلم: {plan.teacherName}</span>
                        </div>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          isResolved ? 'bg-emerald-500/10 text-emerald-600' : 'bg-indigo-500/10 text-indigo-600'
                        }`}>
                          {isResolved ? 'تم التمكن وإغلاق الخطة' : 'خطة نشطة'}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* TEACHER ATTENDANCE & DISCIPLINE INCLUSION (Requirements 6 & 7) */}
          <div className="p-3.5 bg-surface-hover/50 border border-surface-border rounded-2xl space-y-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeAttendance}
                  onChange={(e) => setIncludeAttendance(e.target.checked)}
                  className="w-4 h-4 text-primary rounded border-surface-border accent-primary"
                />
                <span className="text-[11px] font-black text-text-main">
                  {_t('إدراج حضور وانضباط المعلمين (Teacher Attendance & Discipline)', 'Include Staff Attendance & Discipline', 'Anwesenheit & Disziplin einbeziehen')}
                </span>
              </label>
              <span className="text-[10px] font-bold text-text-muted">
                {reportPeriodType === 'weekly' ? _t('جدول أسبوعي تفصيلي مرتب حسب المخالفات', 'Weekly Table by Violations', 'Wöchentliche Tabelle') : _t('ملخص شهري إحصائي وساعات مفقودة', 'Monthly Summary & Lost Hours', 'Monatliche Übersicht')}
              </span>
            </div>
          </div>

          {/* ACTION BUTTONS */}
          <div className="pt-2 flex flex-wrap items-center justify-end gap-2">
            <button
              onClick={handlePrintDraftReport}
              className="px-3.5 h-10 bg-surface hover:bg-surface-hover text-text-main text-[11px] font-black rounded-xl border border-surface-border transition-all cursor-pointer shadow-2xs flex items-center gap-1.5 active:scale-98"
              title="طباعة تقرير المرحلة كاملاً مع الزيارات المحددة (كل زيارة في صفحة)"
            >
              <Printer className="w-4 h-4 text-primary" />
              <span>{_t('طباعة A4 مع الزيارات', 'Print A4 with Visits', 'Drucken mit Besuchen')}</span>
            </button>

            <button
              onClick={handleDownloadDraftPdf}
              disabled={activeLoadingAction?.type === 'download'}
              className="px-3.5 h-10 bg-surface hover:bg-surface-hover text-text-main text-[11px] font-black rounded-xl border border-surface-border transition-all cursor-pointer shadow-2xs flex items-center gap-1.5 active:scale-98 disabled:opacity-50"
              title="تحميل تقرير المرحلة بصيغة PDF متعدد الصفحات مع الزيارات المحددة"
            >
              {activeLoadingAction?.type === 'download' ? (
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
              ) : (
                <Download className="w-4 h-4 text-primary" />
              )}
              <span>{_t('تحميل PDF متعدد الصفحات', 'Download Multi-page PDF', 'PDF herunterladen')}</span>
            </button>

            <button
              onClick={() => setIsPreviewModalOpen(true)}
              className="px-5 h-10 bg-primary hover:bg-primary-hover text-white text-[11px] font-black rounded-xl transition-all cursor-pointer shadow-2xs flex items-center gap-2 active:scale-98"
            >
              <Sparkles className="w-4 h-4" />
              <span>{_t('معاينة واعتماد التقرير', 'Preview & Dispatch Report', 'Vorschau & Genehmigung')}</span>
            </button>
          </div>
        </div>

        {/* DISPATCHED REPORTS HISTORY TABLE */}
        <div className="space-y-3 pt-4">
          <h3 className="text-[11px] font-black text-text-main flex items-center gap-2">
            <Calendar className="w-4 h-4 text-primary" />
            <span>{_t('سجل التقارير المرسلة سابقاً لهذه المرحلة:', 'Dispatched Reports History:', 'Berichts-Historie:')}</span>
          </h3>

          <div className="border border-surface-border rounded-xl overflow-hidden bg-surface">
            {stageFollowUps.filter(f => f.stageManagerId === selectedManager.id).length === 0 ? (
              <div className="p-8 text-center text-[11px] text-text-muted">
                {_t('لم يتم إرسال أي تقارير مؤرشفة لهذه المرحلة بعد', 'No dispatched reports yet for this stage', 'Noch keine Berichte')}
              </div>
            ) : (
              <div className="divide-y divide-surface-border">
                {stageFollowUps
                  .filter(f => f.stageManagerId === selectedManager.id)
                  .map((rec) => (
                    <div key={rec.id} className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 hover:bg-surface-hover/30 transition-all">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[11px] text-text-main">
                            متابعة {rec.periodType === 'weekly' ? 'أسبوعية' : rec.periodType === 'monthly' ? 'شهرية' : 'فصلية'} - الأسبوع {rec.weekNumber || 1}
                          </span>
                          <span className="text-[10px] font-black text-text-muted flex items-center gap-1">
                            • مُعتمد ومُرسل
                          </span>
                        </div>
                        <p className="text-[11px] text-text-muted">
                          التاريخ: {rec.date} | المدرسين: {rec.teachersData?.length || 0} معلم
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleDownloadPdf(rec)}
                          disabled={activeLoadingAction?.id === rec.id}
                          className="h-8 px-3 bg-surface hover:bg-surface-hover text-text-main hover:text-primary text-[11px] font-bold rounded-lg transition-all border border-surface-border hover:border-primary/40 flex items-center gap-1 cursor-pointer shadow-2xs"
                        >
                          <Download className="w-3.5 h-3.5 text-primary" />
                          <span>PDF</span>
                        </button>
                        <button
                          onClick={() => handleShareWhatsApp(rec)}
                          disabled={activeLoadingAction?.id === rec.id}
                          className="h-8 px-3 bg-surface hover:bg-surface-hover text-text-main hover:text-primary text-[11px] font-bold rounded-lg transition-all border border-surface-border hover:border-primary/40 flex items-center gap-1 cursor-pointer shadow-2xs"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-primary" />
                          <span>واتساب</span>
                        </button>
                        <button
                          onClick={() => handlePrintReport(rec)}
                          className="h-8 px-3 bg-surface hover:bg-surface-hover text-text-main hover:text-primary text-[11px] font-bold rounded-lg transition-all border border-surface-border hover:border-primary/40 flex items-center gap-1 cursor-pointer shadow-2xs"
                        >
                          <Printer className="w-3.5 h-3.5 text-primary" />
                          <span>طباعة</span>
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>

      </div>
      )}

      {/* ========================================================================= */}
      {/* PRINTABLE A4 PREVIEW & DISPATCH MODAL WITH BOTTOM CLIPPING FIX */}
      {/* ========================================================================= */}
      {isPreviewModalOpen && selectedManager && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 bg-black/60 backdrop-blur-xs animate-fade-in overflow-y-auto">
          <div className="bg-white text-slate-900 rounded-3xl max-w-4xl w-full max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden dir-rtl text-right">
            
            {/* Modal Header Actions */}
            <div className="p-2.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 shrink-0 no-print">
              <div className="flex items-center gap-2">
                <Shield className="w-3.5 h-3.5 text-primary" />
                <h3 className="text-[11px] font-black">
                  معاينة تقرير المرحلة A4 المعتمد ({selectedManager.name || ''})
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handlePrintDraftReport}
                  className="min-h-[44px] px-2.5 py-1 bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-800 text-text-main text-[11px] font-bold rounded-xl border border-surface-border transition-all flex items-center gap-1.5 cursor-pointer"
                  title="طباعة A4 شاملة الزيارات المحددة"
                >
                  <Printer className="w-4 h-4 text-primary" />
                  <span>طباعة A4 مع الزيارات</span>
                </button>

                <button
                  onClick={handleDownloadDraftPdf}
                  disabled={activeLoadingAction?.type === 'download'}
                  className="min-h-[44px] px-2.5 py-1 bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-800 text-text-main text-[11px] font-bold rounded-xl border border-surface-border transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  title="تحميل ملف PDF متعدد الصفحات"
                >
                  {activeLoadingAction?.type === 'download' ? (
                    <Loader2 className="w-4 h-4 animate-spin text-primary" />
                  ) : (
                    <Download className="w-4 h-4 text-primary" />
                  )}
                  <span>تحميل PDF</span>
                </button>

                <button
                  onClick={handleDispatchReport}
                  disabled={activeLoadingAction?.type === 'dispatch'}
                  className="min-h-[44px] px-2.5 py-1 bg-primary hover:bg-primary-hover text-white text-[11px] font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {activeLoadingAction?.type === 'dispatch' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>اعتماد وأرشفة التقرير</span>
                </button>

                <button
                  onClick={() => setIsPreviewModalOpen(false)}
                  className="min-h-[44px] px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold rounded-xl transition-all cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>

            {/* Printable A4 Body Container */}
            <div className="p-3 sm:p-8 overflow-y-auto flex-1 bg-white" id="printable-stage-communication-report">
              
              {/* PRINT CSS STYLES FOR EXACT MULTI-PAGE LAYOUT */}
              <style>{`
                @media print {
                  @page {
                    size: A4 portrait;
                    margin: 8mm 10mm;
                  }
                  body * {
                    visibility: hidden !important;
                  }
                  #printable-stage-communication-report, #printable-stage-communication-report * {
                    visibility: visible !important;
                  }
                  #printable-stage-communication-report {
                    position: absolute !important;
                    left: 0 !important;
                    top: 0 !important;
                    width: 100% !important;
                    margin: 0 !important;
                    padding: 0 !important;
                    background: #ffffff !important;
                  }
                  .no-print {
                    display: none !important;
                  }
                  .page-break-avoid {
                    page-break-inside: avoid !important;
                    break-inside: avoid !important;
                  }
                  .stage-first-page {
                    page-break-after: always !important;
                    break-after: page !important;
                  }
                  .visit-page-break {
                    page-break-before: always !important;
                    break-before: page !important;
                    page-break-after: always !important;
                    break-after: page !important;
                    margin-top: 0 !important;
                    padding-top: 0 !important;
                    border-top: none !important;
                  }
                  .visit-page-break:last-child {
                    page-break-after: auto !important;
                    break-after: auto !important;
                  }
                  .signature-container {
                    page-break-inside: avoid !important;
                    break-inside: avoid !important;
                    padding-bottom: 2rem !important;
                    line-height: 1.6 !important;
                    display: flex !important;
                    justify-content: space-between !important;
                    align-items: flex-start !important;
                  }
                }
                .visit-page-break {
                  color: #0f172a;
                  line-height: 1.35;
                  font-size: 8.5pt;
                }
                .visit-page-break .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 5px; margin-bottom: 6px; }
                .visit-page-break .header-logo { display: flex; align-items: center; justify-content: center; min-width: 60px; }
                .visit-page-break .header-text { text-align: center; flex: 1; padding: 0 10px; }
                .visit-page-break .header h1 { font-size: 13pt; margin: 0 0 2px; font-weight: 800; line-height: 1.3; color: #0f172a; }
                .visit-page-break .header p { font-size: 8.5pt; margin: 0; font-weight: 700; line-height: 1.3; color: #334155; }
                .visit-page-break .title { text-align: center; font-size: 11.5pt; font-weight: 800; margin-bottom: 6px; text-decoration: underline; line-height: 1.3; color: #0f172a; }
                .visit-page-break .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 12px; margin-bottom: 6px; border: 1.5px solid #0f172a; padding: 6px 10px; background: #f8fafc; align-items: center; border-radius: 4px; }
                .visit-page-break .meta-item { font-size: 8.5pt; font-weight: 600; line-height: 1.35; display: flex; align-items: center; color: #1e293b; }
                .visit-page-break .meta-label { font-weight: 800; margin-left: 5px; margin-right: 5px; display: inline-block; white-space: nowrap; color: #0f172a; }
                .visit-page-break table { width: 100%; border-collapse: collapse; margin-bottom: 6px; table-layout: fixed; }
                .visit-page-break th, .visit-page-break td { border: 1px solid #0f172a; padding: 3px 5px; vertical-align: middle; font-size: 8.5pt; line-height: 1.25; word-break: break-word; overflow-wrap: break-word; }
                .visit-page-break th { background: #e2e8f0; font-weight: 800; font-size: 8.5pt; height: 22px; text-align: center; vertical-align: middle; color: #0f172a; }
                .visit-page-break .criteria-col { text-align: right; width: 55%; font-weight: 700; vertical-align: middle; padding-left: 6px; padding-right: 6px; line-height: 1.3; color: #1e293b; }
                .visit-page-break .rating-col { width: 9%; font-weight: bold; font-size: 9.5pt; text-align: center; vertical-align: middle; line-height: 1; }
                .visit-page-break .category-title { font-size: 8.5pt; font-weight: 800; margin-top: 4px; margin-bottom: 2px; background: #e2e8f0; padding: 3px 6px; border: 1px solid #0f172a; border-bottom: none; line-height: 1.3; vertical-align: middle; color: #0f172a; }
                .visit-page-break .feedback-section { margin-top: 6px; border: 1.5px solid #0f172a; padding: 6px 10px; min-height: 34px; background: #f8fafc; border-radius: 4px; }
                .visit-page-break .feedback-title { font-weight: 800; font-size: 8.5pt; margin-bottom: 3px; border-bottom: 1px dotted #0f172a; padding-bottom: 2px; line-height: 1.3; color: #0f172a; }
                .visit-page-break .overall-box { margin-top: 6px; padding: 5px 8px; border: 1.5px solid #0f172a; font-weight: 800; text-align: center; font-size: 9.5pt; display: flex; justify-content: space-around; align-items: center; background: #f8fafc; line-height: 1.3; border-radius: 4px; }
                .visit-page-break .signatures { margin-top: 14px; display: flex; justify-content: space-between; align-items: flex-start; text-align: center; page-break-inside: avoid; break-inside: avoid; padding-bottom: 1.5rem; line-height: 1.6; }
                .visit-page-break .sig-block { width: 44%; display: flex; flex-direction: column; align-items: center; page-break-inside: avoid; break-inside: avoid; }
                .visit-page-break .sig-job-title { font-weight: 900; font-size: 9.5pt; color: #0f172a; margin-bottom: 2px; line-height: 1.4; }
                .visit-page-break .sig-person-name { font-size: 9pt; font-weight: 700; color: #334155; margin-bottom: 8px; line-height: 1.4; }
                .visit-page-break .sig-dotted-line { width: 180px; text-align: center; color: #64748b; font-weight: normal; letter-spacing: 2px; font-size: 9.5pt; }
                .visit-page-break .sig-title { font-weight: 800; font-size: 9pt; margin-bottom: 16px; line-height: 1.3; color: #0f172a; }
                .visit-page-break .sig-line { border-top: 1px solid #0f172a; padding-top: 3px; font-size: 8.5pt; font-weight: 800; line-height: 1.3; color: #1e293b; }
              `}</style>

              {/* FIRST PAGE: STAGE REPORT SUMMARY & EVALUATION */}
              <div className="stage-first-page">

              {/* Header Info */}
              <div className="border-b-2 border-slate-900 pb-4 mb-4 flex items-center justify-between">
                <div>
                  <h1 className="text-base font-black text-slate-900">
                    {schoolSettings.schoolName || ''}
                  </h1>
                  <p className="text-[11px] font-bold text-slate-600">
                    {schoolSettings.departmentName || 'قسم اللغة الألمانية'} | {schoolSettings.academicYear || '2024/2025'} - {schoolSettings.currentTerm || 'الفصل الدراسي الأول'}
                  </p>
                </div>
                <div className="text-left font-mono text-[11px] font-bold text-slate-500">
                  تاريخ التقرير: {new Date().toLocaleDateString('ar-EG')}
                </div>
              </div>

              {/* Title */}
              <div className="text-center bg-slate-100 border border-slate-300 py-2.5 px-2.5 rounded-xl mb-4">
                <h2 className="text-[11px] font-black text-slate-900">
                  تقرير متابعة وإشراف المرحلة ({reportPeriodType === 'weekly' ? 'الأسبوعي' : reportPeriodType === 'monthly' ? 'الشهري' : 'الشامل'}) - الأسبوع {reportWeekNumber}
                </h2>
              </div>

              {/* Metadata Bar */}
              <div className="grid grid-cols-2 gap-2 p-3 bg-slate-50 border border-slate-300 rounded-xl text-[11px] mb-5 font-semibold text-slate-800">
                <div>النطاق والصفوف: <strong className="text-slate-950">{(selectedManager.assignedGradeGroups || []).join(', ') || 'عام'}</strong></div>
                <div>مدير المرحلة: <strong className="text-slate-950 font-mono tracking-wider">..................................</strong></div>
                <div>رئيس القسم المسؤول: <strong className="text-slate-950">أ/ {formattedHodName}</strong></div>
                <div>عدد المعلمين بالتقرير: <strong className="text-slate-950">{supervisedTeachers.length} معلم</strong></div>
              </div>

              {/* CLASSIC TEACHER EVALUATIONS TABLE */}
              <table className="w-full border-collapse border border-slate-400 text-[11px] mb-5">
                <thead>
                  <tr className="bg-slate-200 text-slate-900 font-black">
                    <th scope="col" className="border border-slate-400 p-1.5 text-center w-8">#</th>
                    <th scope="col" className="border border-slate-400 p-1.5 text-right w-36">اسم المعلم</th>
                    <th scope="col" className="border border-slate-400 p-1.5 text-center w-28">الفصول والحصص</th>
                    <th scope="col" className="border border-slate-400 p-1.5 text-center w-36">الزيارات والشكاوى</th>
                    <th scope="col" className="border border-slate-400 p-1.5 text-right">التقييمات والملاحظات</th>
                  </tr>
                </thead>
                <tbody>
                  {supervisedTeachers.map((teacher, index) => {
                    // Team35: same real counts as the printed draft —
                    // this table hardcoded 0 visits/complaints.
                    const rowVisits = includedVisitsList.filter(v => v.teacherId === teacher.id);
                    const rowScored = rowVisits.filter(v => Number((v as any).overallScore) > 0);
                    const rowComplaints = includedComplaintsList.filter(c => c.teacherId === teacher.id);
                    const td = teachersEvalData[teacher.id] || {
                      teacherName: teacher.name,
                      assignedClasses: teacher.assignedClasses || [],
                      totalSessions: teacher.totalSessions || 0,
                      visitsCount: rowVisits.length,
                      visitsAvgScore: rowScored.length > 0
                        ? Math.round(rowScored.reduce((acc, v) => acc + Number((v as any).overallScore), 0) / rowScored.length)
                        : 'لا توجد',
                      complaintsCount: rowComplaints.length,
                      complaintsStatus: rowComplaints.length > 0 ? 'جاري متابعة الشكوى' : 'منتظم',
                      curriculumAdherence: 'ممتاز',
                      bookletChecking: 'منتظم',
                      classroomManagement: 'ممتاز',
                      punctuality: 'ملتزم',
                      customNotes: ''
                    };

                    const evals = [
                      td.curriculumAdherence ? `المنهج: ${td.curriculumAdherence}` : '',
                      td.bookletChecking ? `الكراسات: ${td.bookletChecking}` : '',
                      td.classroomManagement ? `إدارة الفصل: ${td.classroomManagement}` : '',
                      td.punctuality ? `المواعيد: ${td.punctuality}` : '',
                      td.complaintsStatus ? `الشكاوى: ${td.complaintsStatus}` : '',
                      td.customNotes ? `ملاحظات: ${td.customNotes}` : ''
                    ].filter(Boolean).join(' | ');

                    const visitsInfo = td.visitsCount > 0 ? `${td.visitsCount} زيارة (متوسط ${td.visitsAvgScore}/75)` : 'لا توجد زيارات جديدة';
                    const complaintsInfo = td.complaintsCount > 0 ? `${td.complaintsCount} شكوى` : 'لا توجد شكاوى';

                    return (
                      <tr key={teacher.id || index} className="border border-slate-300">
                        <td className="border border-slate-300 p-1.5 text-center font-bold">{index + 1}</td>
                        <td className="border border-slate-300 p-1.5 font-bold">{td.teacherName}</td>
                        <td className="border border-slate-300 p-1.5 text-center">
                          {(td.assignedClasses || []).join(', ') || '-'}<br/>
                          <span className="text-[10px] text-slate-500">({td.totalSessions || 0} حصة/أسبوع)</span>
                        </td>
                        <td className="border border-slate-300 p-1.5 text-center text-[11px]">
                          <div>{visitsInfo}</div>
                          <div className={td.complaintsCount > 0 ? 'text-red-600 font-bold' : 'text-emerald-600 font-bold'}>{complaintsInfo}</div>
                        </td>
                        <td className="border border-slate-300 p-1.5 text-slate-700 text-[11px]">
                          {evals || 'لا توجد تقييمات مسجلة.'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* SECTION 0: VISITS SUMMARY IN REPORT */}
              {includeVisits && (
                <div className="mb-5 space-y-2">
                  <h3 className="text-[11px] font-black text-slate-900 border-b border-slate-300 pb-1">
                    الزيارات الصفية المعتمدة بهذا التقرير ({stageVisits.filter(v => selectedVisitIds.includes(v.id)).length}):
                  </h3>

                  {stageVisits.filter(v => selectedVisitIds.includes(v.id)).length === 0 ? (
                    <p className="text-[11px] text-slate-500 italic">لا توجد زيارات صفية محددة لهذا التقرير.</p>
                  ) : (
                    <table className="w-full border-collapse border border-slate-400 text-[11px]">
                      <thead>
                        <tr className="bg-slate-200 text-slate-900 font-black">
                          <th scope="col" className="border border-slate-400 p-1.5 text-center w-8">#</th>
                          <th scope="col" className="border border-slate-400 p-1.5 text-right w-36">المعلم</th>
                          <th scope="col" className="border border-slate-400 p-1.5 text-center w-24">الصف / الفصل</th>
                          <th scope="col" className="border border-slate-400 p-1.5 text-center w-24">التاريخ</th>
                          <th scope="col" className="border border-slate-400 p-1.5 text-center w-20">الدرجة</th>
                          <th scope="col" className="border border-slate-400 p-1.5 text-right">أهم نقاط التوجيه والملاحظات</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stageVisits.filter(v => selectedVisitIds.includes(v.id)).map((v, i) => {
                          const t = teachers.find(teach => teach.id === v.teacherId);
                          const tName = t?.name || v.teacherName || '-';
                          const vGrade = v.class || (v as any).gradeClass || '-';
                          const score = (v as any).totalScore ?? (v as any).score ?? 0;
                          const maxScore = (v as any).maxScore ?? 75;

                          return (
                            <tr key={v.id || i} className="border border-slate-300">
                              <td className="border border-slate-300 p-1.5 text-center font-bold">{i + 1}</td>
                              <td className="border border-slate-300 p-1.5 font-bold">{tName}</td>
                              <td className="border border-slate-300 p-1.5 text-center">{vGrade}</td>
                              <td className="border border-slate-300 p-1.5 text-center font-mono text-[10px]">{v.date || '-'}</td>
                              <td className="border border-slate-300 p-1.5 text-center font-bold text-primary">
                                {score}/{maxScore}
                              </td>
                              <td className="border border-slate-300 p-1.5 text-slate-700 text-[10px]">
                                {v.focusAreas || v.notes || (v as any).recommendations || 'زيارة إشرافية صفية.'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {/* SECTION 1: COMPLAINTS SUMMARY IN CYCLE */}
              {includeComplaints && (
                <div className="mb-5 space-y-2">
                  <h3 className="text-[11px] font-black text-slate-900 border-b border-slate-300 pb-1">
                    ملخص الشكاوى وملاحظات أولياء الأمور بهذا التقرير ({stageComplaints.filter(c => selectedComplaintIds.includes(c.id)).length}):
                  </h3>

                  {stageComplaints.filter(c => selectedComplaintIds.includes(c.id)).length === 0 ? (
                    <p className="text-[11px] text-slate-500 italic">لا توجد أي شكاوى محددة لهذا التقرير.</p>
                  ) : (
                    <table className="w-full border-collapse border border-slate-400 text-[11px]">
                      <thead>
                        <tr className="bg-slate-200 text-slate-900 font-black">
                          <th scope="col" className="border border-slate-400 p-1.5 text-center w-8">#</th>
                          <th scope="col" className="border border-slate-400 p-1.5 text-right">اسم الطالب / الصف</th>
                          <th scope="col" className="border border-slate-400 p-1.5 text-right">سبب الشكوى</th>
                          <th scope="col" className="border border-slate-400 p-1.5 text-center w-28">الحالة الحالية</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stageComplaints.filter(c => selectedComplaintIds.includes(c.id)).map((c, i) => (
                          <tr key={c.id || i} className="border border-slate-300">
                            <td className="border border-slate-300 p-1.5 text-center font-bold">{i + 1}</td>
                            <td className="border border-slate-300 p-1.5 font-bold">
                              {c.studentNameAr || c.studentNameEn} ({c.gradeClass})
                            </td>
                            <td className="border border-slate-300 p-1.5 text-slate-700">{c.reason}</td>
                            <td className="border border-slate-300 p-1.5 text-center font-bold">
                              {c.actionTaken?.includes('RESOLVED') ? 'تم الحل حديثاً' : 'قيد المتابعة'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {/* SECTION 2: ACADEMIC ACTION PLANS IN CYCLE */}
              {includeActionPlans && (
                <div className="mb-5 space-y-2">
                  <h3 className="text-[11px] font-black text-slate-900 border-b border-slate-300 pb-1">
                    خطط الدعم الأكاديمي والعلاجية المشمولة بالتقرير ({stageActionPlans.filter(p => selectedActionPlanIds.includes(p.id)).length}):
                  </h3>

                  {stageActionPlans.filter(p => selectedActionPlanIds.includes(p.id)).length === 0 ? (
                    <p className="text-[11px] text-slate-500 italic">لا توجد خطط دعم محددة لهذا التقرير.</p>
                  ) : (
                    <table className="w-full border-collapse border border-slate-400 text-[11px]">
                      <thead>
                        <tr className="bg-slate-200 text-slate-900 font-black">
                          <th scope="col" className="border border-slate-400 p-1.5 text-center w-8">#</th>
                          <th scope="col" className="border border-slate-400 p-1.5 text-right">اسم الطالب والصف</th>
                          <th scope="col" className="border border-slate-400 p-1.5 text-right">المعلم والضعف المرصود</th>
                          <th scope="col" className="border border-slate-400 p-1.5 text-center w-28">حالة الخطة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stageActionPlans.filter(p => selectedActionPlanIds.includes(p.id)).map((plan, i) => (
                          <tr key={plan.id || i} className="border border-slate-300">
                            <td className="border border-slate-300 p-1.5 text-center font-bold">{i + 1}</td>
                            <td className="border border-slate-300 p-1.5 font-bold">
                              {plan.studentNameAr || plan.studentNameEn} ({plan.gradeClass})
                            </td>
                            <td className="border border-slate-300 p-1.5 text-slate-700">
                              أ/ {plan.teacherName} — {(plan.weaknessAreas || []).join('، ')}
                            </td>
                            <td className="border border-slate-300 p-1.5 text-center font-bold">
                              {plan.status === 'RESOLVED' ? 'تم التمكن وإغلاق الخطة' : 'نشطة وقيد المتابعة'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {/* OVERALL RECOMMENDATIONS */}
              {overallStageNotes && (
                <div className="mb-6 p-3 border border-slate-400 bg-slate-50 rounded-xl text-[11px] space-y-1">
                  <h4 className="font-black text-slate-900">توصيات رئيس القسم العامة للمرحلة:</h4>
                  <p className="text-slate-800 leading-relaxed whitespace-pre-wrap">{overallStageNotes}</p>
                </div>
              )}

              {/* ========================================================================= */}
              {/* PRINT LAYOUT & BOTTOM CLIPPING FIX: SIGNATURE FOOTER */}
              {/* ========================================================================= */}
              {/* FORMAL SIGNATURE FOOTER - HOD ON RIGHT, STAGE MANAGER ON LEFT (WITH DOTS) */}
              {/* ========================================================================= */}
              <div 
                className="signature-container mt-8 pt-4 flex items-start justify-between text-center border-t border-slate-300 page-break-avoid"
                style={{ 
                  pageBreakInside: 'avoid', 
                  breakInside: 'avoid',
                  paddingBottom: '2.5rem', 
                  marginBottom: '1.5rem',
                  lineHeight: 1.6 
                }}
              >
                {/* RIGHT SIDE (First in RTL): HEAD OF DEPARTMENT */}
                <div className="flex-1 flex flex-col items-center page-break-avoid text-center">
                  <div className="font-black text-[11px] text-slate-950 mb-0.5">
                    رئيس قسم اللغة الألمانية
                  </div>
                  <div className="font-bold text-[11px] text-slate-800 mb-3">
                    أ/ {formattedHodName}
                  </div>
                  <div className="text-slate-400 text-[11px] tracking-widest font-mono">
                    ..................................
                  </div>
                </div>

                {/* LEFT SIDE (Second in RTL): STAGE MANAGER */}
                <div className="flex-1 flex flex-col items-center page-break-avoid text-center">
                  <div className="font-black text-[11px] text-slate-950 mb-0.5">
                    مدير المرحلة
                  </div>
                  <div className="font-bold text-[11px] text-slate-500 mb-3 tracking-widest font-mono">
                    ..................................
                  </div>
                  <div className="text-slate-400 text-[11px] tracking-widest font-mono">
                    ..................................
                  </div>
                </div>
              </div>

              </div>
              {/* END OF FIRST PAGE (stage-first-page) */}

              {/* ATTACHED CLASSROOM VISITS - 1 PAGE PER VISIT */}
              {includeVisits && includedVisitsList.length > 0 && (
                <div className="attached-visits-section">
                  <div className="no-print my-6 p-3 bg-blue-50 border border-blue-200 rounded-xl flex items-center justify-between text-blue-900">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-blue-600" />
                      <span className="font-black text-xs">
                        مرفقات التقرير: نماذج تقييم الزيارات الصفية المنفذة ({includedVisitsList.length} زيارة - كل زيارة في صفحة A4 مستقلة)
                      </span>
                    </div>
                    <span className="text-[10px] text-blue-700 font-bold">
                      تبدأ بعد الصفحة الأولى، وتُطبع كل زيارة في صفحة كاملة بمفردها
                    </span>
                  </div>

                  {includedVisitsList.map((visit, vIdx) => (
                    <div
                      key={visit.id || vIdx}
                      className="visit-page-break pt-8 pb-4"
                      style={{
                        pageBreakBefore: 'always',
                        breakBefore: 'page',
                      }}
                      dangerouslySetInnerHTML={{
                        __html: generateObservationReportContentHtml(visit, schoolSettings, (language === 'ar'), language)
                      }}
                    />
                  ))}
                </div>
              )}

            </div>

          </div>
        </div>
      )}

    </div>
  );
};

export default StageCommunicationView;
