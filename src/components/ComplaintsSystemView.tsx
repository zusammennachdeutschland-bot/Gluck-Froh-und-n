import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  AlertTriangle, Plus, Search, Filter, Printer, CheckCircle2, 
  Send, UserX, UserCheck, Calendar, BookOpen, Shield, Trash2, 
  Edit3, Eye, FileText, ArrowUpDown, ChevronDown, CheckSquare, 
  Square, Sparkles, MessageSquare, AlertCircle, Layers
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLocalToast } from '../shared/useLocalToast';
import { Complaint, HodGermanStudent, SchoolSettings, Teacher, VisitRecord } from '../types';
import { storage } from '../services/storageService';
import { generateStageManagerReportPrint } from '../utils/printComplaintUtils';
import { normalizeClassCode, compareClassCodes } from '../utils/classNormalizer';
import { mergeComplaintSources } from '../utils/complaintMerge';

// Reason categories and quick options
export const TEACHER_TO_STUDENT_REASONS = [
  {
    category: '🔴 Behavioral (سلوكي)',
    options: [
      'شغب وإعادة إزعاج',
      'عدم احترام قواعد الفصل',
      'استخدام الموبايل/أجهزة'
    ]
  },
  {
    category: '🟡 Academic & Tools (أكاديمي وأدوات)',
    options: [
      'عدم حل الواجب H.A',
      'عدم إحضار الكتاب/الكشكول',
      'إهمال متابعة التصحيح'
    ]
  },
  {
    category: '🟠 Discipline (انضباط)',
    options: [
      'تأخر متكرر عن الحصة',
      'هروب/استئذان زائد'
    ]
  },
  {
    category: '✏️ Custom (سبب مخصص)',
    options: ['CUSTOM_FREE_TEXT']
  }
];

export const STUDENT_TO_TEACHER_REASONS = [
  {
    category: '🔵 Teaching Style (طريقة الشرح)',
    options: [
      'عدم وضوح الشرح',
      'سرعة شديدة في الإنجاز',
      'عدم إعطاء فرصة للمشاركة'
    ]
  },
  {
    category: '🟣 Correction (التصحيح والدرجات)',
    options: [
      'تأخر في تصحيح الدفاتر',
      'عدم وضوح توزيع الدرجات'
    ]
  },
  {
    category: '🔴 Treatment (الأسلوب والسلوك)',
    options: [
      'حزم زائد / أسلوب غير مناسب',
      'عدم الالتزام بوقت الحصة'
    ]
  },
  {
    category: '🟠 Homework (الواجبات)',
    options: [
      'كثرة الواجبات H.A بشكل مبالغ فيه'
    ]
  },
  {
    category: '✏️ Custom (سبب مخصص)',
    options: ['CUSTOM_FREE_TEXT']
  }
];

export const TEACHER_TO_STUDENT_ACTIONS = [
  'تواصل تلفوني مع ولي الأمر',
  'إرسال استدعاء ولي أمر',
  'تحويل للأخصائي الاجتماعي / مدير المرحلة',
  'تعهد كتابي على الطالب',
  'قيد المتابعة والتقييم'
];

export const STUDENT_TO_TEACHER_ACTIONS = [
  'اجتماع فردي مع المعلم للتوجيه',
  'جدولة زيارة صفية للمعلم',
  'تواصل مع ولي الأمر لتوضيح الصورة',
  'تنبيه شفوي / كتابي للمعلم',
  'تعديل خطة الشرح / التكليفات'
];

export const ACADEMIC_TERMS = ['Term 1', 'Term 2', 'Term 3'];
export const ACADEMIC_MONTHS = [
  'September', 'October', 'November', 'December',
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August'
];

/** Review20 pass2 #9: term a month belongs to (Sep-Jan T1, Feb-May T2,
 * Jun-Aug T3; data's own term wins) — title must match the data.
 * (Broad-build #9: comment corrected to match the code below.) */
export function complaintTermForMonth(month: string): string {
  if (['September', 'October', 'November', 'December', 'January'].includes(month)) return 'Term 1';
  if (['February', 'March', 'April', 'May'].includes(month)) return 'Term 2';
  if (['June', 'July', 'August'].includes(month)) return 'Term 3';
  return '';
}

/** Review20 #14: a new complaint defaults to the CURRENT month, not October. */
export function getCurrentComplaintMonth(date: Date = new Date()): string {
  const names = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  return names[date.getMonth()];
}

interface ComplaintsSystemViewProps {
  embeddedTeacherId?: string; // Optional: filter for single teacher view in modal
  onUpdateComplaintsCount?: (count: number) => void;
}

export const ComplaintsSystemView: React.FC<ComplaintsSystemViewProps> = ({
  embeddedTeacherId,
  onUpdateComplaintsCount,
}) => {
  const { profile, updateProfile, language, _t } = useApp();
  const schoolSettings: Partial<SchoolSettings> = profile?.schoolSettings || {};

  // Department Teachers list
  const teachersList: Teacher[] = useMemo(() => {
    if (schoolSettings.teachers && schoolSettings.teachers.length > 0) {
      return schoolSettings.teachers;
    }
    const currentHod = schoolSettings.hodName || profile?.displayName;
    return currentHod ? [{ id: 'hod', name: currentHod, isActive: true, isHod: true }] : [];
  }, [schoolSettings.teachers, schoolSettings.hodName, profile?.displayName]);

  // All Complaints State
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // German Students list from storage
  const [germanStudents, setGermanStudents] = useState<HodGermanStudent[]>([]);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [directionFilter, setDirectionFilter] = useState<'all' | 'TEACHER_TO_STUDENT' | 'STUDENT_TO_TEACHER'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unsent' | 'sent'>('all');
  const [teacherFilter, setTeacherFilter] = useState<string>(embeddedTeacherId || 'all');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [termFilter, setTermFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingComplaint, setEditingComplaint] = useState<Complaint | null>(null);
  const [complaintToDelete, setComplaintToDelete] = useState<Complaint | null>(null);

  // Stage Manager Report Dispatch Modal
  const [isDispatchReportModalOpen, setIsDispatchReportModalOpen] = useState(false);
  const [selectedStageManagerId, setSelectedStageManagerId] = useState<string>('');
  const [dispatchReportType, setDispatchReportType] = useState<'weekly' | 'monthly' | 'termly'>('weekly');
  const [includeVisitsInReport, setIncludeVisitsInReport] = useState<boolean>(true);
  const [selectedVisitIdsForReport, setSelectedVisitIdsForReport] = useState<string[]>([]);
  const [filterOnlyStageVisits, setFilterOnlyStageVisits] = useState<boolean>(true);

  // Toast Notification
  const { toastMsg: toastMessage, showToast } = useLocalToast(3000); // pass8 P3-2

  // Form State for New / Edit Complaint
  const [formDirection, setFormDirection] = useState<'TEACHER_TO_STUDENT' | 'STUDENT_TO_TEACHER'>('TEACHER_TO_STUDENT');
  const [formTeacherId, setFormTeacherId] = useState<string>('');
  const [formGradeClass, setFormGradeClass] = useState<string>('');
  const [formStudentId, setFormStudentId] = useState<string>('');
  const [selectedReasons, setSelectedReasons] = useState<string[]>([]);
  const [formCustomReason, setFormCustomReason] = useState<string>('');
  const [selectedActions, setSelectedActions] = useState<string[]>([]);
  const [formCustomAction, setFormCustomAction] = useState<string>('');
  const [formNotes, setFormNotes] = useState<string>('');
  const [formTerm, setFormTerm] = useState<string>(schoolSettings.currentTerm || 'Term 1');
  const [formMonth, setFormMonth] = useState<string>(() => getCurrentComplaintMonth());

  const toggleReason = (opt: string) => {
    setSelectedReasons(prev =>
      prev.includes(opt) ? prev.filter(r => r !== opt) : [...prev, opt]
    );
  };

  const toggleAction = (act: string) => {
    setSelectedActions(prev =>
      prev.includes(act) ? prev.filter(a => a !== act) : [...prev, act]
    );
  };

  // Load Complaints & Students from Storage
  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        // Load Students
        const storedStudents = await storage.getItem<HodGermanStudent[]>('hod_german_students');
        if (storedStudents && Array.isArray(storedStudents)) {
          setGermanStudents(storedStudents);
        }

        // Load Complaints: merge BOTH stores (Team35) — stage-view
        // dispatch marks sent in profile only; storage-only loading
        // resurrected dispatched complaints as unsent.
        const storedComplaints = await storage.getItem<Complaint[]>('hod_complaints');
        const mergedComplaints = mergeComplaintSources(
          Array.isArray(storedComplaints) ? storedComplaints : [],
          schoolSettings.complaints || []
        );
        setComplaints(mergedComplaints);
        if (onUpdateComplaintsCount) onUpdateComplaintsCount(mergedComplaints.length);
      } catch (err) {
        console.error('Error loading complaints system data:', err);
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, []);

  // Review20 fix2 (army25 #8): merge against the LATEST profile, not
  // the render-time snapshot captured before the storage await —
  // updateProfile replaces schoolSettings wholesale, so a stale
  // spread reverted the weekly dispatch's sent-marking (or visits').
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const persistComplaints = async (updated: Complaint[], extraSettings?: Record<string, any>) => {
    setComplaints(updated);
    if (onUpdateComplaintsCount) onUpdateComplaintsCount(updated.length);
    try {
      await storage.setItem('hod_complaints', updated);
      const latest = profileRef.current;
      if (latest && latest.schoolSettings && updateProfile) {
        updateProfile({
          schoolSettings: {
            ...latest.schoolSettings,
            ...(extraSettings || {}),
            complaints: updated,
          }
        } as any);
      }
    } catch (err) {
      console.error('Error saving complaints:', err);
    }
  };

  // Unique Classes list derived from German Students roster
  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    germanStudents.forEach(s => {
      if (s.gradeClass) set.add(normalizeClassCode(s.gradeClass));
    });
    return Array.from(set).sort(compareClassCodes);
  }, [germanStudents]);

  // Teacher-Specific assigned classes (Direction A logic)
  const teacherAssignedClasses = useMemo(() => {
    if (!formTeacherId) return availableClasses;
    const teacherSchedules = schoolSettings.teacherSchedules || {};
    const scheduleForTeacher = teacherSchedules[formTeacherId];
    if (!scheduleForTeacher) return availableClasses;

    const teacherClassesSet = new Set<string>();
    Object.values(scheduleForTeacher).forEach((daySchedule: any) => {
      if (Array.isArray(daySchedule)) {
        daySchedule.forEach((p: any) => {
          if (p.className) teacherClassesSet.add(normalizeClassCode(p.className));
        });
      }
    });

    const result = Array.from(teacherClassesSet).sort(compareClassCodes);
    return result.length > 0 ? result : availableClasses;
  }, [formTeacherId, schoolSettings.teacherSchedules, availableClasses]);

  // Dynamically Filtered Students matching selected class in form
  const classStudentsList = useMemo(() => {
    if (!formGradeClass) return germanStudents;
    return germanStudents.filter(s => normalizeClassCode(s.gradeClass) === normalizeClassCode(formGradeClass));
  }, [germanStudents, formGradeClass]);

  // Stage Managers list from settings
  const stageManagers = useMemo(() => {
    return schoolSettings.stageManagers || [];
  }, [schoolSettings.stageManagers]);

  useEffect(() => {
    if (stageManagers.length > 0 && !selectedStageManagerId) {
      setSelectedStageManagerId(stageManagers[0].id);
    }
  }, [stageManagers, selectedStageManagerId]);

  // Target Stage Manager for Dispatch
  const currentTargetManager = useMemo(() => {
    return stageManagers.find(m => m.id === selectedStageManagerId) || stageManagers[0] || null;
  }, [stageManagers, selectedStageManagerId]);

  // Available visits for report dispatch
  const availableVisitsForReport = useMemo(() => {
    const allVisits: VisitRecord[] = schoolSettings.visitRecords || [];
    if (!filterOnlyStageVisits || !currentTargetManager) {
      return allVisits;
    }
    const assigned = currentTargetManager.assignedGradeGroups || [];
    const bandStr = (currentTargetManager as any).gradeBand || '';
    if (assigned.length === 0 && !bandStr) {
      return allVisits;
    }

    // CrossC: substring matching leaked across grades — class "1A"
    // matched a Grades 10–12 manager ("Grade 10".includes("1")), and
    // "10A" matched Grades 1–3. Compare exact grade numbers (with
    // range expansion for bands like "Grades 10–12").
    const gradeNumbersOf = (s: string): Set<number> => {
      const out = new Set<number>();
      const str = String(s || '');
      for (const m of str.matchAll(/(\d{1,2})\s*[–—-]\s*(\d{1,2})/g)) {
        const lo = parseInt(m[1], 10);
        const hi = parseInt(m[2], 10);
        if (lo >= 1 && hi <= 12 && lo <= hi) for (let g = lo; g <= hi; g++) out.add(g);
      }
      if (out.size === 0) {
        for (const m of str.matchAll(/(?:^|\D)(1[0-2]|[1-9])(?:\D|$)/g)) out.add(parseInt(m[1], 10));
      }
      return out;
    };
    const managerGrades = new Set<number>();
    assigned.forEach((g: string) => gradeNumbersOf(g).forEach(n => managerGrades.add(n)));
    gradeNumbersOf(bandStr).forEach(n => managerGrades.add(n));

    const matched = allVisits.filter(v => {
      const cls = (v.className || (v as any).class || '').trim();
      if (!cls) return true;
      if (managerGrades.size === 0) return true;
      const clsGrades = gradeNumbersOf(cls);
      if (clsGrades.size === 0) return true;
      for (const g of clsGrades) {
        if (managerGrades.has(g)) return true;
      }
      return false;
    });

    return matched; // S8-89: no silent fallback to all stages
  }, [schoolSettings.visitRecords, filterOnlyStageVisits, currentTargetManager]);

  // Initialize selected visits whenever modal opens or target manager changes
  useEffect(() => {
    if (isDispatchReportModalOpen) {
      setSelectedVisitIdsForReport(availableVisitsForReport.map(v => v.id));
    }
    // Review21: depend on the visit IDS, not just the count — a
    // same-count manager change kept the previous manager's selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDispatchReportModalOpen, selectedStageManagerId, availableVisitsForReport.map(v => v.id).join(',')]);

  // Open Form Modal (New or Edit)
  const handleOpenAddModal = () => {
    setEditingComplaint(null);
    setFormDirection('TEACHER_TO_STUDENT');
    setFormTeacherId(embeddedTeacherId || (teachersList[0]?.id || ''));
    setFormGradeClass(availableClasses[0] || '5A');
    setFormStudentId('');
    setSelectedReasons([TEACHER_TO_STUDENT_REASONS[0].options[0]]);
    setFormCustomReason('');
    setSelectedActions([TEACHER_TO_STUDENT_ACTIONS[0]]);
    setFormCustomAction('');
    setFormNotes('');
    setFormTerm(schoolSettings.currentTerm || 'Term 1');
    setFormMonth(getCurrentComplaintMonth());
    setIsAddModalOpen(true);
  };

  const handleOpenEditModal = (c: Complaint) => {
    setEditingComplaint(c);
    setFormDirection(c.direction);
    setFormTeacherId(c.teacherId);
    setFormGradeClass(c.gradeClass);
    setFormStudentId(c.studentId);
    
    // Parse preset reasons and actions
    const presetReasons = (c.direction === 'TEACHER_TO_STUDENT' ? TEACHER_TO_STUDENT_REASONS : STUDENT_TO_TEACHER_REASONS)
      .flatMap(r => r.options)
      .filter(o => o !== 'CUSTOM_FREE_TEXT');

    const presetActions = c.direction === 'TEACHER_TO_STUDENT'
      ? TEACHER_TO_STUDENT_ACTIONS
      : STUDENT_TO_TEACHER_ACTIONS;

    // Review20 fix2 (army25 #14): parse by exact ' + ' segments —
    // substring matching + stripping every '+' corrupted custom text
    // (e.g. "A+B") on re-save.
    const splitPresets = (value: string, presets: string[]) => {
      const segments = String(value || '').split(' + ').map(s => s.trim()).filter(Boolean);
      return {
        matched: segments.filter(s => presets.includes(s)),
        leftover: segments.filter(s => !presets.includes(s)).join(' + '),
      };
    };
    const reasonParts = splitPresets(c.reason, presetReasons);
    setSelectedReasons(reasonParts.matched);
    setFormCustomReason(reasonParts.leftover);
    const actionParts = splitPresets(c.actionTaken, presetActions);
    setSelectedActions(actionParts.matched);
    setFormCustomAction(actionParts.leftover);

    setFormNotes(c.notes || '');
    setFormTerm(c.term || 'Term 1');
    setFormMonth(c.month || getCurrentComplaintMonth());
    setIsAddModalOpen(true);
  };

  // Handle Form Submission
  const handleSaveComplaintSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Review20 fix2 (army25 #14): never fabricate a student/class —
    // saving with no student selected invented 'طالب غير محدد' / 5A.
    const teacherObj = teachersList.find(t => t.id === formTeacherId);
    const studentObj = germanStudents.find(s => s.id === formStudentId);
    if (!teacherObj || !studentObj) {
      showToast(_t('اختر المعلم والطالب أولاً', 'Select teacher and student first', 'Lehrer und Schüler wählen'));
      return;
    }
    const normalizedGradeClass = normalizeClassCode(formGradeClass || studentObj.gradeClass || '');

    const combinedReasons = [...selectedReasons];
    if (formCustomReason.trim()) {
      combinedReasons.push(formCustomReason.trim());
    }
    const finalReason = combinedReasons.length > 0 ? combinedReasons.join(' + ') : 'سبب غير محدد';

    const combinedActions = [...selectedActions];
    if (formCustomAction.trim()) {
      combinedActions.push(formCustomAction.trim());
    }
    const finalActionTaken = combinedActions.length > 0 ? combinedActions.join(' + ') : 'قيد المتابعة والتقييم';

    if (!finalReason.trim()) return;

    if (editingComplaint) {
      const updated = complaints.map(c => 
        c.id === editingComplaint.id 
          ? {
              ...c,
              direction: formDirection,
              teacherId: formTeacherId,
              teacherName: teacherObj.name,
              studentId: studentObj.id || formStudentId,
              studentNameAr: studentObj.nameAr || studentObj.nameEn || 'طالب غير محدد',
              studentNameEn: studentObj.nameEn || studentObj.nameAr || 'Unknown Student',
              gradeClass: normalizedGradeClass || normalizeClassCode(studentObj.gradeClass || ''),
              reason: finalReason,
              actionTaken: finalActionTaken,
              notes: formNotes.trim() || undefined,
              term: formTerm,
              month: formMonth,
            }
          : c
      );
      persistComplaints(updated);
      showToast(_t('تم تعديل سجل الشكوى بنجاح', 'Complaint record updated', 'Beschwerde aktualisiert'));
    } else {
      const newRecord: Complaint = {
        id: `cmp-${Date.now()}`,
        direction: formDirection,
        teacherId: formTeacherId,
        teacherName: teacherObj.name,
        studentId: studentObj.id || `st-${Date.now()}`,
        studentNameAr: studentObj.nameAr || 'طالب غير محدد',
        studentNameEn: studentObj.nameEn || 'Unknown Student',
        gradeClass: normalizedGradeClass || normalizeClassCode(studentObj.gradeClass || ''),
        reason: finalReason,
        actionTaken: finalActionTaken,
        notes: formNotes.trim() || undefined,
        timestamp: new Date().toISOString(),
        term: formTerm,
        month: formMonth,
        weeklyReportSent: false,
        weeklyReportDate: null,
      };

      persistComplaints([newRecord, ...complaints]);
      showToast(_t('تم تسجيل الشكوى الجديدة بنجاح', 'Complaint logged successfully', 'Neue Beschwerde erfasst'));
    }

    setIsAddModalOpen(false);
  };

  // Delete Complaint Record
  const handleDeleteComplaint = (id: string) => {
    const updated = complaints.filter(c => c.id !== id);
    persistComplaints(updated);
    showToast(_t('تم حذف سجل الشكوى بنجاح', 'Complaint deleted', 'Beschwerde gelöscht'));
    setComplaintToDelete(null);
  };

  // Filtered Complaints for Table Display
  const filteredComplaints = useMemo(() => {
    return complaints.filter(c => {
      // Embedded Teacher Filter Mode (if loaded inside Teacher Detail Modal)
      if (embeddedTeacherId && c.teacherId !== embeddedTeacherId) return false;

      // Direction Filter
      if (directionFilter !== 'all' && c.direction !== directionFilter) return false;

      // Status Filter
      if (statusFilter === 'unsent' && c.weeklyReportSent) return false;
      if (statusFilter === 'sent' && !c.weeklyReportSent) return false;

      // Teacher Filter
      if (!embeddedTeacherId && teacherFilter !== 'all' && c.teacherId !== teacherFilter) return false;

      // Class Filter
      if (classFilter !== 'all' && normalizeClassCode(c.gradeClass) !== normalizeClassCode(classFilter)) return false;

      // Term Filter
      if (termFilter !== 'all' && c.term !== termFilter) return false;

      // Month Filter
      if (monthFilter !== 'all' && c.month !== monthFilter) return false;

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const mTeacher = (c.teacherName || '').toLowerCase().includes(q);
        const mStudentAr = (c.studentNameAr || '').toLowerCase().includes(q);
        const mStudentEn = (c.studentNameEn || '').toLowerCase().includes(q);
        const mClass = (c.gradeClass || '').toLowerCase().includes(q);
        const mReason = (c.reason || '').toLowerCase().includes(q);
        const mAction = (c.actionTaken || '').toLowerCase().includes(q);
        return mTeacher || mStudentAr || mStudentEn || mClass || mReason || mAction;
      }

      return true;
    });
  }, [
    complaints, embeddedTeacherId, directionFilter, statusFilter, 
    teacherFilter, classFilter, termFilter, monthFilter, searchQuery
  ]);

  // S8-89: does a class/grade belong to this stage manager?
  const belongsToStage = (gradeClass: string, manager: any): boolean => {
    if (!manager) return true;
    const assigned: string[] = manager.assignedGradeGroups || [];
    const bandStr: string = manager.gradeBand || '';
    if (assigned.length === 0 && !bandStr) return true;
    const cls = (gradeClass || '').trim();
    if (!cls) return false;
    if (assigned.some((g: string) => g.trim().toLowerCase() === cls.toLowerCase())) return true;
    const num = cls.match(/\d+/)?.[0];
    if (num) {
      // Team35: expand ranges in assigned groups too — "Grades 1-3"
      // contains digits 1 and 3, so grade 2 was excluded from dispatch.
      const inRangeOrList = (g: string): boolean => {
        for (const m of String(g).matchAll(/(\d{1,2})\s*[–—-]\s*(\d{1,2})/g)) {
          const lo = Number(m[1]); const hi = Number(m[2]);
          if (lo >= 1 && hi <= 12 && Number(num) >= lo && Number(num) <= hi) return true;
        }
        return ((g.match(/\d+/g) || []) as string[]).includes(num);
      };
      if (assigned.some(inRangeOrList)) return true;
      const bandNums: string[] = bandStr.match(/\d+/g) || [];
      if (bandNums.length >= 2) {
        const lo = Math.min(...bandNums.map(Number));
        const hi = Math.max(...bandNums.map(Number));
        if (Number(num) >= lo && Number(num) <= hi) return true;
      } else if (bandNums.includes(num)) return true;
    }
    return false;
  };

  // Stage Manager Dispatch & Print Handler (Single-Cycle Reporting Rule)
  const handleConfirmAndDispatchReport = () => {
    const targetManager = stageManagers.find(m => m.id === selectedStageManagerId) || stageManagers[0] || {
      name: schoolSettings.hodName || 'مدير المرحلة'
    };

    let targetComplaintsToPrint: Complaint[] = [];

    const allVisits: VisitRecord[] = schoolSettings.visitRecords || [];
    const availableIds = new Set(availableVisitsForReport.map(v => v.id));
    const selectedVisits = includeVisitsInReport
      ? allVisits.filter(v => selectedVisitIdsForReport.includes(v.id) && availableIds.has(v.id))
      : [];

    if (dispatchReportType === 'weekly') {
      // S8-89: weekly = unsent AND this manager's stage AND the
      // current filters — never every stage at once.
      targetComplaintsToPrint = complaints.filter(c =>
        !c.weeklyReportSent &&
        belongsToStage(c.gradeClass, targetManager) &&
        (!embeddedTeacherId || c.teacherId === embeddedTeacherId) &&
        (directionFilter === 'all' || c.direction === directionFilter) &&
        (embeddedTeacherId || teacherFilter === 'all' || c.teacherId === teacherFilter) &&
        (classFilter === 'all' || normalizeClassCode(c.gradeClass) === normalizeClassCode(classFilter)) &&
        (termFilter === 'all' || c.term === termFilter) &&
        (monthFilter === 'all' || c.month === monthFilter)
      );
      if (targetComplaintsToPrint.length === 0 && selectedVisits.length === 0) {
        showToast(_t('لا توجد أي شكاوى أو زيارات جديدة غير مدرجة بالتقرير الأسبوعي', 'No new unsent complaints or visits found for weekly report', 'Keine neuen Beschwerden oder Besuche'));
        return;
      }
    } else if (dispatchReportType === 'monthly') {
      // Review20 #1: monthly = ONE month. With no month filter chosen it
      // is the current month — never every month under an October title.
      const effectiveMonth = monthFilter !== 'all' ? monthFilter : getCurrentComplaintMonth();
      // Review20 fix2 (army25 #9): same on-screen filters as weekly.
      targetComplaintsToPrint = complaints.filter(c =>
        belongsToStage(c.gradeClass, targetManager) &&
        c.month === effectiveMonth &&
        (!embeddedTeacherId || c.teacherId === embeddedTeacherId) &&
        (directionFilter === 'all' || c.direction === directionFilter) &&
        (embeddedTeacherId || teacherFilter === 'all' || c.teacherId === teacherFilter) &&
        (classFilter === 'all' || normalizeClassCode(c.gradeClass) === normalizeClassCode(classFilter)) &&
        (termFilter === 'all' || c.term === termFilter)
      );
      if (targetComplaintsToPrint.length === 0 && selectedVisits.length === 0) {
        showToast(_t('لا توجد شكاوى في هذا الشهر — لم يُطبع تقرير فارغ', 'No complaints in this month — no empty report printed', 'Keine Beschwerden in diesem Monat'));
        return;
      }
    } else {
      targetComplaintsToPrint = complaints.filter(c =>
        belongsToStage(c.gradeClass, targetManager) &&
        (termFilter === 'all' || c.term === termFilter) &&
        (!embeddedTeacherId || c.teacherId === embeddedTeacherId) &&
        (directionFilter === 'all' || c.direction === directionFilter) &&
        (embeddedTeacherId || teacherFilter === 'all' || c.teacherId === teacherFilter) &&
        (classFilter === 'all' || normalizeClassCode(c.gradeClass) === normalizeClassCode(classFilter)) &&
        (monthFilter === 'all' || c.month === monthFilter)
      );
      if (targetComplaintsToPrint.length === 0 && selectedVisits.length === 0) {
        showToast(_t('لا توجد شكاوى في هذا الفصل — لم يُطبع تقرير فارغ', 'No complaints in this term — no empty report printed', 'Keine Beschwerden in diesem Halbjahr'));
        return;
      }
    }

    // S8-89: generate/print FIRST; mark sent only after it succeeds.
    try {
      generateStageManagerReportPrint({
        stageManagerName: targetManager.name,
        stageName: (targetManager as any).gradeBand || 'قسم اللغة الألمانية',
        // Pass2 #9: monthly title term comes from the month/data, never
        // a stale term filter (Term 1 filter + December data).
        term: dispatchReportType === 'monthly'
          ? (targetComplaintsToPrint[0]?.term || complaintTermForMonth(monthFilter !== 'all' ? monthFilter : getCurrentComplaintMonth()) || 'كل الفصول الدراسية')
          : (termFilter !== 'all' ? termFilter : 'كل الفصول الدراسية'),
        month: monthFilter !== 'all' ? monthFilter : getCurrentComplaintMonth(),
        reportDate: new Date().toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' }),
        hodName: schoolSettings.hodName || profile?.displayName || '',
        complaints: targetComplaintsToPrint,
        reportType: dispatchReportType,
        settings: schoolSettings as SchoolSettings,
        visits: selectedVisits,
        includeVisits: includeVisitsInReport,
      });
    } catch (err) {
      console.error('Stage report generation failed:', err);
      showToast(_t('تعذر إنشاء التقرير — لم تُعلَّم الشكاوى كمرسلة', 'Report generation failed — complaints not marked sent', 'Bericht fehlgeschlagen'));
      return;
    }

    if (dispatchReportType === 'weekly') {
      const nowIso = new Date().toISOString();
      // Review20 fix2 (army25 #8): ONE combined write for complaints +
      // visit sent-flags — two stale-spread writes raced and the last
      // one reverted the other.
      const dispatchedIds = new Set(targetComplaintsToPrint.map(c => c.id));
      const selectedSet = new Set(selectedVisits.map(v => v.id));
      persistComplaints(
        complaints.map(c => dispatchedIds.has(c.id)
          ? { ...c, weeklyReportSent: true, weeklyReportDate: nowIso }
          : c),
        selectedVisits.length > 0 ? {
          visitRecords: allVisits.map(v =>
            selectedSet.has(v.id)
              ? { ...v, weeklyReportSent: true, weeklyReportDate: nowIso }
              : v)
        } : undefined
      );
      showToast(_t('تم اعتماد وإرسال تقرير مدير المرحلة بنجاح', 'Dispatched report to Stage Manager successfully', 'Bericht gesendet'));
    }

    setIsDispatchReportModalOpen(false);
  };

  return (
    <div className="space-y-3.5 max-w-7xl mx-auto pb-10">
      {/* Toast Notification Banner */}
      {/* Pass7 P3-1: persistent empty live region; visual toast below is aria-hidden */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{toastMessage ? (toastMessage) : ''}</div>
      {toastMessage && (
        <div aria-hidden="true" className="fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] left-1/2 -translate-x-1/2 z-50 w-max max-w-[calc(100vw-2rem)] flex items-center gap-2 bg-emerald-600 text-white px-2.5 py-1 rounded-xl shadow-xl font-bold text-[11px] animate-bounce">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="min-w-0 break-words">{toastMessage}</span>
        </div>
      )}

      {/* Main Header Banner */}
      {!embeddedTeacherId && (
        <div className="bg-surface border border-surface-border rounded-xl p-2.5 shadow-2xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
            <div>
              <div className="flex items-center gap-2">
                <span className="p-2 bg-rose-500/10 text-rose-600 rounded-xl border border-rose-500/20">
                  <AlertTriangle className="w-3.5 h-3.5" />
                </span>
                <div>
                  <h2 className="text-[11px] sm:text-base font-black text-text-main flex items-center gap-2">
                    <span>{_t('سجل متابعة شكاوى وملاحظات أولياء الأمور والمعلمين', 'Parent & Teacher Feedback Log', 'Beschwerdeprotokoll')}</span>
                    <span className="px-2 py-0.5 bg-rose-500/10 text-rose-600 rounded-md text-[10px] font-extrabold border border-rose-500/20">
                      🇩🇪 Deutsch
                    </span>
                  </h2>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="flex items-center gap-1.5 w-full sm:w-auto flex-wrap sm:flex-nowrap sm:gap-2">
              <button
                onClick={() => setIsDispatchReportModalOpen(true)}
                className="px-2 sm:px-2.5 py-1.5 bg-primary hover:bg-primary-hover text-white rounded-xl text-[10.5px] sm:text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{_t('تقرير مدير المرحلة', 'Stage Manager Report', 'Stufenleiter-Bericht')}</span>
              </button>

              <button
                onClick={handleOpenAddModal}
                className="px-2 sm:px-2.5 py-1.5 bg-primary hover:bg-primary-hover text-white rounded-xl text-[10.5px] sm:text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{_t('تسجيل شكوى جديدة', 'Log New Complaint', 'Neue Beschwerde erfassen')}</span>
              </button>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-surface-border">
            <div className="bg-surface-hover/80 border border-surface-border p-2 rounded-xl flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold text-[11px] shrink-0">
                📊
              </div>
              <div>
                <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider">{_t('إجمالي الشكاوى', 'Total Complaints', 'Gesamt Beschwerden')}</div>
                <div className="text-[11px] font-black text-text-main">{complaints.length}</div>
              </div>
            </div>

            <div className="bg-surface-hover/80 border border-surface-border p-2 rounded-xl flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-600 flex items-center justify-center font-bold text-[11px] shrink-0">
                👨‍🏫
              </div>
              <div>
                <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider">{_t('معلم ضد طالب', 'Teacher vs Student', 'Lehrer vs Schüler')}</div>
                <div className="text-[11px] font-black text-rose-600">
                  {complaints.filter(c => c.direction === 'TEACHER_TO_STUDENT').length}
                </div>
              </div>
            </div>

            <div className="bg-surface-hover/80 border border-surface-border p-2 rounded-xl flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-indigo-500/10 text-indigo-600 flex items-center justify-center font-bold text-[11px] shrink-0">
                👦
              </div>
              <div>
                <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider">{_t('طالب ضد معلم', 'Student vs Teacher', 'Schüler vs Lehrer')}</div>
                <div className="text-[11px] font-black text-indigo-600">
                  {complaints.filter(c => c.direction === 'STUDENT_TO_TEACHER').length}
                </div>
              </div>
            </div>

            <div className="bg-surface-hover/80 border border-surface-border p-2 rounded-xl flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold text-[11px] shrink-0">
                🆕
              </div>
              <div>
                <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider">{_t('بانتظار التقرير الأسبوعي', 'Unsent Weekly', 'Ausstehend')}</div>
                <div className="text-[11px] font-black text-amber-600">
                  {complaints.filter(c => !c.weeklyReportSent).length}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Embedded Teacher Header Notice */}
      {embeddedTeacherId && (
        <div className="flex items-center justify-between gap-2 p-2.5 bg-rose-500/10 border border-rose-500/20 rounded-xl text-[11px] font-bold text-rose-700 dark:text-rose-300">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            <span>
              {_t(`سجل الشكاوى المتعلقة بهذا المعلم (${filteredComplaints.length} شكوى)`, `Complaints record involving this teacher (${filteredComplaints.length})`, `Beschwerden bezüglich dieses Lehrers (${filteredComplaints.length})`)}
            </span>
          </div>

          <button
            onClick={handleOpenAddModal}
            className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[11px] font-bold shadow-xs flex items-center gap-1 transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{_t('إضافة شكوى', 'Add Complaint', 'Beschwerde hinzufügen')}</span>
          </button>
        </div>
      )}

      {/* SEARCH ENGINE & SMART FILTERS */}
      <div className="bg-surface border border-surface-border rounded-xl p-3 shadow-2xs space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          {/* Instant Search Bar */}
          <div className="relative sm:col-span-4">
            <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-primary" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={_t('البحث السريع: معلم، طالب، فصل، سبب...', 'Search: Teacher, Student, Class, Reason...', 'Suche: Lehrer, Schüler, Klasse...')}
              className="w-full pl-3 pr-9 py-2 bg-surface-hover border border-primary/30 rounded-xl text-[11px] font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary/40 placeholder:text-text-muted/70"
            />
          </div>

          {/* Direction Filter */}
          <div className="sm:col-span-2">
            <select
              value={directionFilter}
              onChange={e => setDirectionFilter(e.target.value as any)}
              className="w-full px-2 py-2 bg-surface-hover border border-surface-border rounded-xl text-[11px] font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
            >
              <option value="all">{_t('الكل (الاتجاهين)', 'All Directions', 'Alle Richtungen')}</option>
              <option value="TEACHER_TO_STUDENT">👨‍🏫 {_t('معلم ضد طالب', 'Teacher vs Student', 'Lehrer vs Schüler')}</option>
              <option value="STUDENT_TO_TEACHER">👦 {_t('طالب ضد معلم', 'Student vs Teacher', 'Schüler vs Lehrer')}</option>
            </select>
          </div>

          {/* Report Status Filter */}
          <div className="sm:col-span-2">
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as any)}
              className="w-full px-2 py-2 bg-surface-hover border border-surface-border rounded-xl text-[11px] font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
            >
              <option value="all">{_t('حالة التقرير: الكل', 'Status: All', 'Status: Alle')}</option>
              <option value="unsent">🆕 {_t('بانتظار التقرير الأسبوعي', 'Unsent Weekly', 'Ausstehend')}</option>
              <option value="sent">📑 {_t('مدرجة بتقرير أسبوعي', 'Sent in Weekly Report', 'Berichtet')}</option>
            </select>
          </div>

          {/* Class Filter */}
          <div className="sm:col-span-2">
            <select
              value={classFilter}
              onChange={e => setClassFilter(e.target.value)}
              className="w-full px-2 py-2 bg-surface-hover border border-surface-border rounded-xl text-[11px] font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
            >
              <option value="all">{_t('الفصل: الكل', 'Class: All', 'Klasse: Alle')}</option>
              {availableClasses.map(c => (
                <option key={c} value={c}>
                  🏫 {_t('الفصل:', 'Class:', 'Klasse:')} {c}
                </option>
              ))}
            </select>
          </div>

          {/* Teacher Filter (Only if not embedded for single teacher) */}
          {!embeddedTeacherId && (
            <div className="sm:col-span-2">
              <select
                value={teacherFilter}
                onChange={e => setTeacherFilter(e.target.value)}
                className="w-full px-2 py-2 bg-surface-hover border border-surface-border rounded-xl text-[11px] font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
              >
                <option value="all">{_t('المعلم: الكل', 'Teacher: All', 'Lehrer: Alle')}</option>
                {teachersList.map(t => (
                  <option key={t.id} value={t.id}>
                    👨‍🏫 {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* COMPLAINTS TABLE DISPLAY */}
      <div className="bg-surface border border-surface-border rounded-xl shadow-2xs overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-text-muted text-[11px] animate-pulse">
            {_t('جاري تحميل سجل الشكاوى المتبادل...', 'Loading complaints dataset...', 'Beschwerden werden geladen...')}
          </div>
        ) : filteredComplaints.length === 0 ? (
          <div className="p-8 text-center space-y-2.5">
            <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center mx-auto font-bold text-lg">
              ✨
            </div>
            <div>
              <p className="text-[11px] font-bold text-text-main">
                {_t('لا توجد شكاوى مطابقة للتصفية حالياً', 'No complaints found matching filters', 'Keine Beschwerden gefunden')}
              </p>
            </div>
            <button
              onClick={handleOpenAddModal}
              className="px-2 py-1 bg-primary text-white text-[11px] font-bold rounded-xl shadow-xs cursor-pointer"
            >
              {_t('تسجيل شكوى جديدة', 'Log Complaint', 'Beschwerde erfassen')}
            </button>
          </div>
        ) : (
          <div className="max-h-[550px] overflow-auto scrollbar-thin">
            <table className="w-full min-w-[760px] text-right border-collapse text-[11px]">
              <thead className="sticky top-0 z-10 bg-surface-hover/95 backdrop-blur border-b border-surface-border text-[11px] font-bold text-text-muted uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3 w-10 text-center border-r border-surface-border/50">#</th>
                  <th className="py-2.5 px-3 w-32 text-center border-r border-surface-border/50">{_t('الاتجاه', 'Direction', 'Richtung')}</th>
                  <th className="py-2.5 px-3 border-r border-surface-border/50">{_t('المعلم المعني', 'Teacher', 'Lehrer')}</th>
                  <th className="py-2.5 px-3 border-r border-surface-border/50">{_t('الطالب (عربي / En)', 'Student Name', 'Schüler')}</th>
                  <th className="py-2.5 px-2.5 w-16 text-center border-r border-surface-border/50">{_t('الفصل', 'Class', 'Klasse')}</th>
                  <th className="py-2.5 px-3 border-r border-surface-border/50">{_t('السبب / التفاصيل', 'Reason', 'Grund')}</th>
                  <th className="py-2.5 px-3 border-r border-surface-border/50">{_t('الإجراء المتخذ', 'Action Taken', 'Maßnahme')}</th>
                  <th className="py-2.5 px-3 w-32 text-center border-r border-surface-border/50">{_t('حالة التقرير الأسبوعي', 'Report Status', 'Status')}</th>
                  <th className="py-2.5 px-3 w-20 text-center">{_t('إجراءات', 'Actions', 'Aktionen')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border/60">
                {filteredComplaints.map((c, idx) => {
                  const isTeacherToStudent = c.direction === 'TEACHER_TO_STUDENT';
                  const formattedDate = new Date(c.timestamp).toLocaleDateString('ar-EG', {
                    month: 'short',
                    day: 'numeric'
                  });

                  return (
                    <tr key={c.id} className="hover:bg-surface-hover/60 transition-colors">
                      <td className="py-2.5 px-3 text-center font-bold text-text-muted border-r border-surface-border/30">{idx + 1}</td>
                      
                      {/* Direction Badge */}
                      <td className="py-2.5 px-3 text-center border-r border-surface-border/30">
                        {isTeacherToStudent ? (
                          <span className="px-2 py-0.5 bg-rose-500/10 text-rose-700 dark:text-rose-300 rounded-lg text-[10px] font-black border border-rose-500/20 inline-block">
                            👨‍🏫 {_t('معلم ضد طالب', 'Teacher vs Student', 'Lehrer gegen Schüler')}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 rounded-lg text-[10px] font-black border border-indigo-500/20 inline-block">
                            👦 {_t('طالب ضد معلم', 'Student vs Teacher', 'Schüler gegen Lehrer')}
                          </span>
                        )}
                      </td>

                      {/* Teacher Name */}
                      <td className="py-2.5 px-3 font-extrabold text-text-main border-r border-surface-border/30">
                        {c.teacherName}
                      </td>

                      {/* Student Name */}
                      <td className="py-2.5 px-3 border-r border-surface-border/30">
                        <div className="font-bold text-text-main">{c.studentNameAr}</div>
                        {c.studentNameEn && (
                          <div className="text-[10px] text-text-muted font-medium">{c.studentNameEn}</div>
                        )}
                      </td>

                      {/* Class */}
                      <td className="py-2.5 px-2.5 text-center font-black text-primary border-r border-surface-border/30">
                        {c.gradeClass}
                      </td>

                      {/* Reason */}
                      <td className="py-2.5 px-3 border-r border-surface-border/30">
                        <div className="font-bold text-text-main">{c.reason}</div>
                        {c.notes && (
                          <div className="text-[10px] text-text-muted mt-0.5 italic">📝 {c.notes}</div>
                        )}
                      </td>

                      {/* Action Taken */}
                      <td className="py-2.5 px-3 font-extrabold text-emerald-600 dark:text-emerald-400 border-r border-surface-border/30">
                        {c.actionTaken}
                      </td>

                      {/* Report Status Badge */}
                      <td className="py-2.5 px-3 text-center border-r border-surface-border/30">
                        {c.weeklyReportSent ? (
                          <div className="space-y-0.5">
                            <span className="px-2 py-0.5 bg-blue-500/10 text-blue-700 dark:text-blue-300 rounded-md text-[10px] font-bold border border-blue-500/20 inline-block">
                              📑 {_t('مدرجة بتقرير أسبوعي', 'In Weekly Report', 'Im Wochenbericht')}
                            </span>
                            <div className="text-[9px] text-text-muted">
                              {c.weeklyReportDate ? new Date(c.weeklyReportDate).toLocaleDateString(language === 'ar' ? 'ar-EG' : language === 'de' ? 'de-DE' : 'en-US') : formattedDate}
                            </div>
                          </div>
                        ) : (
                          <span className="px-2 py-0.5 bg-amber-500/10 text-amber-700 dark:text-amber-400 rounded-md text-[10px] font-bold border border-amber-500/20 inline-block animate-pulse">
                            🆕 {_t('بانتظار التقرير الأسبوعي', 'Pending Weekly Report', 'Ausstehend')}
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => handleOpenEditModal(c)}
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center hover:bg-surface-hover text-text-muted hover:text-primary rounded-lg transition-colors cursor-pointer"
                            title={_t('تعديل', 'Edit', 'Bearbeiten')}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setComplaintToDelete(c)}
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center hover:bg-rose-500/10 text-text-muted hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                            title={_t('حذف', 'Delete', 'Löschen')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ================= MODAL 1: ADD / EDIT COMPLAINT FORM ================= */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 animate-fade-in">
          <div className="bg-surface border border-surface-border rounded-xl w-full max-w-xl p-2.5 sm:p-3 shadow-2xl space-y-2 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-surface-border pb-3">
              <h3 className="text-[11px] sm:text-base font-black text-text-main flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                <span>
                  {editingComplaint 
                    ? _t('تعديل سجل الشكوى', 'Edit Complaint Record', 'Beschwerde bearbeiten')
                    : _t('تسجيل شكوى جديدة (Two-Way Complaint)', 'Log Dual-Direction Complaint', 'Neue Beschwerde erfassen')}
                </span>
              </h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="p-1 text-text-muted hover:text-text-main rounded-lg hover:bg-surface-hover"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveComplaintSubmit} className="space-y-3.5">
              {/* DIRECTION TOGGLE (A vs B) */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-text-main">
                  {_t('اتجاه الشكوى (Complaint Direction):', 'Complaint Direction:', 'Beschwerderichtung:')}
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-surface-hover rounded-xl border border-surface-border">
                  <button
                    type="button"
                    onClick={() => {
                      setFormDirection('TEACHER_TO_STUDENT');
                      setSelectedReasons([TEACHER_TO_STUDENT_REASONS[0].options[0]]);
                      setSelectedActions([TEACHER_TO_STUDENT_ACTIONS[0]]);
                    }}
                    className={`py-2 px-3 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      formDirection === 'TEACHER_TO_STUDENT'
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'text-text-muted hover:text-text-main'
                    }`}
                  >
                    <span>👨‍🏫 {_t('معلم ضد طالب', 'Teacher vs Student', 'Lehrer vs Schüler')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFormDirection('STUDENT_TO_TEACHER');
                      setSelectedReasons([STUDENT_TO_TEACHER_REASONS[0].options[0]]);
                      setSelectedActions([STUDENT_TO_TEACHER_ACTIONS[0]]);
                    }}
                    className={`py-2 px-3 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      formDirection === 'STUDENT_TO_TEACHER'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-text-muted hover:text-text-main'
                    }`}
                  >
                    <span>👦 {_t('طالب/ولي أمر ضد معلم', 'Student vs Teacher', 'Schüler vs Lehrer')}</span>
                  </button>
                </div>
              </div>

              {/* DIRECTION A: TEACHER AGAINST STUDENT */}
              {formDirection === 'TEACHER_TO_STUDENT' && (
                <div className="space-y-3 p-3 bg-rose-500/5 border border-rose-500/15 rounded-xl">
                  {/* Select Teacher */}
                  <div>
                    <label className="text-[11px] font-bold text-text-main block mb-1">
                      1. {_t('اختر المعلم صاحب الشكوى:', 'Select Teacher:', 'Lehrer auswählen:')}
                    </label>
                    <select
                      value={formTeacherId}
                      onChange={e => setFormTeacherId(e.target.value)}
                      className="w-full px-2 py-1 bg-surface border border-surface-border rounded-xl text-[11px] font-bold text-text-main focus:ring-2 focus:ring-primary"
                      required
                    >
                      {teachersList.map(t => (
                        <option key={t.id} value={t.id}>
                          👨‍🏫 {t.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Select Class (Cascading from assigned classes) */}
                  <div>
                    <label className="text-[11px] font-bold text-text-main block mb-1">
                      2. {_t('اختر الفصل (الفصول المسندة للمعلم):', 'Select Class (Assigned to Teacher):', 'Klasse auswählen:')}
                    </label>
                    <select
                      value={formGradeClass}
                      onChange={e => setFormGradeClass(e.target.value)}
                      className="w-full px-2 py-1 bg-surface border border-surface-border rounded-xl text-[11px] font-bold text-text-main focus:ring-2 focus:ring-primary"
                      required
                    >
                      {teacherAssignedClasses.map(c => (
                        <option key={c} value={c}>
                          🏫 {_t('الفصل:', 'Class:', 'Klasse:')} {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Select Student (Cascading from selected class) */}
                  <div>
                    <label className="text-[11px] font-bold text-text-main block mb-1">
                      3. {_t('اختر الطالب المشتكى عليه (من طلاب اللغة الألمانية):', 'Select Student (German Roster):', 'Schüler auswählen:')}
                    </label>
                    <select
                      value={formStudentId}
                      onChange={e => setFormStudentId(e.target.value)}
                      className="w-full px-2 py-1 bg-surface border border-surface-border rounded-xl text-[11px] font-bold text-text-main focus:ring-2 focus:ring-primary"
                      required
                    >
                      <option value="">-- {_t('اختر الطالب من الفصل', 'Select student from class', 'Schüler auswählen')} --</option>
                      {classStudentsList.map(s => (
                        <option key={s.id} value={s.id}>
                          👤 {s.nameAr} ({s.nameEn}) - [{s.gradeClass}]
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* DIRECTION B: STUDENT/PARENT AGAINST TEACHER */}
              {formDirection === 'STUDENT_TO_TEACHER' && (
                <div className="space-y-3 p-3 bg-indigo-500/5 border border-indigo-500/15 rounded-xl">
                  {/* Select Class */}
                  <div>
                    <label className="text-[11px] font-bold text-text-main block mb-1">
                      1. {_t('اختر الفصل الدراسي:', 'Select Class:', 'Klasse auswählen:')}
                    </label>
                    <select
                      value={formGradeClass}
                      onChange={e => setFormGradeClass(e.target.value)}
                      className="w-full px-2 py-1 bg-surface border border-surface-border rounded-xl text-[11px] font-bold text-text-main focus:ring-2 focus:ring-primary"
                      required
                    >
                      {availableClasses.map(c => (
                        <option key={c} value={c}>
                          🏫 {_t('الفصل:', 'Class:', 'Klasse:')} {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Select Complainant Student */}
                  <div>
                    <label className="text-[11px] font-bold text-text-main block mb-1">
                      2. {_t('اختر الطالب صاحب الشكوى / ولي أمره:', 'Select Complainant Student:', 'Schüler auswählen:')}
                    </label>
                    <select
                      value={formStudentId}
                      onChange={e => setFormStudentId(e.target.value)}
                      className="w-full px-2 py-1 bg-surface border border-surface-border rounded-xl text-[11px] font-bold text-text-main focus:ring-2 focus:ring-primary"
                      required
                    >
                      <option value="">-- {_t('اختر الطالب من الفصل', 'Select student from class', 'Schüler auswählen')} --</option>
                      {classStudentsList.map(s => (
                        <option key={s.id} value={s.id}>
                          👤 {s.nameAr} ({s.nameEn}) - [{s.gradeClass}]
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Select Target Teacher */}
                  <div>
                    <label className="text-[11px] font-bold text-text-main block mb-1">
                      3. {_t('اختر المعلم المشتكى عليه:', 'Select Target Teacher:', 'Ziel-Lehrer auswählen:')}
                    </label>
                    <select
                      value={formTeacherId}
                      onChange={e => setFormTeacherId(e.target.value)}
                      className="w-full px-2 py-1 bg-surface border border-surface-border rounded-xl text-[11px] font-bold text-text-main focus:ring-2 focus:ring-primary"
                      required
                    >
                      {teachersList.map(t => (
                        <option key={t.id} value={t.id}>
                          👨‍🏫 {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* MULTI-SELECT REASON SELECTION */}
              <div className="space-y-2 border border-surface-border p-3 rounded-xl bg-surface-hover/30">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-text-main flex items-center gap-1.5">
                    <span>{_t('أسباب الشكوى (يمكن اختيار أكثر من سبب):', 'Complaint Reasons (Select multiple):', 'Beschwerdegründe (Mehrfachauswahl):')}</span>
                  </label>
                  <span className="px-2 py-0.5 bg-primary/10 text-primary rounded-full text-[10px] font-black">
                    {selectedReasons.length + (formCustomReason.trim() ? 1 : 0)} {_t('محدد', 'selected', 'ausgewählt')}
                  </span>
                </div>

                <div className="space-y-2.5 max-h-[180px] overflow-y-auto pr-1 scrollbar-thin">
                  {(formDirection === 'TEACHER_TO_STUDENT' ? TEACHER_TO_STUDENT_REASONS : STUDENT_TO_TEACHER_REASONS).map((cat, idx) => {
                    const validOptions = cat.options.filter(opt => opt !== 'CUSTOM_FREE_TEXT');
                    if (validOptions.length === 0) return null;
                    return (
                      <div key={idx} className="space-y-1">
                        <div className="text-[10px] font-black text-text-muted uppercase tracking-wider">{cat.category}</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {validOptions.map(opt => {
                            const isSelected = selectedReasons.includes(opt);
                            return (
                              <button
                                type="button"
                                key={opt}
                                onClick={() => toggleReason(opt)}
                                className={`p-2 rounded-xl text-[11px] font-bold text-right transition-all border flex items-center gap-2 cursor-pointer ${
                                  isSelected
                                    ? 'bg-rose-500/10 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 border-rose-500/40 shadow-2xs'
                                    : 'bg-surface hover:bg-surface-hover text-text-main border-surface-border'
                                }`}
                              >
                                {isSelected ? (
                                  <CheckSquare className="w-3.5 h-3.5 shrink-0 text-rose-600" />
                                ) : (
                                  <Square className="w-3.5 h-3.5 shrink-0 text-text-muted" />
                                )}
                                <span className="truncate">{opt}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Optional Custom Free Text Reason */}
                <div className="pt-1.5 border-t border-surface-border/60">
                  <input
                    type="text"
                    value={formCustomReason}
                    onChange={e => setFormCustomReason(e.target.value)}
                    placeholder={_t('✏️ سبب مخصص إضافي (اختياري)...', '✏️ Additional custom reason (optional)...', 'Zusätzlicher Grund...')}
                    className="w-full px-2 py-1 bg-surface border border-surface-border rounded-xl text-[11px] font-bold text-text-main focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>

              {/* MULTI-SELECT ACTION / SOLUTION TAKEN */}
              <div className="space-y-2 border border-surface-border p-3 rounded-xl bg-surface-hover/30">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-text-main flex items-center gap-1.5">
                    <span>{_t('الإجراءات والحلول المتخذة (يمكن اختيار أكثر من إجراء/حل):', 'Actions & Solutions Taken (Select multiple):', 'Maßnahmen & Lösungen (Mehrfachauswahl):')}</span>
                  </label>
                  <span className="text-[10px] font-black text-text-muted">
                    {selectedActions.length + (formCustomAction.trim() ? 1 : 0)} {_t('محدد', 'selected', 'ausgewählt')}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[160px] overflow-y-auto pr-1 scrollbar-thin">
                  {(formDirection === 'TEACHER_TO_STUDENT' ? TEACHER_TO_STUDENT_ACTIONS : STUDENT_TO_TEACHER_ACTIONS).map(act => {
                    const isSelected = selectedActions.includes(act);
                    return (
                      <button
                        type="button"
                        key={act}
                        onClick={() => toggleAction(act)}
                        className={`p-2 rounded-xl text-[11px] font-bold text-right transition-all border flex items-center gap-2 cursor-pointer ${
                          isSelected
                            ? 'bg-primary/10 dark:bg-primary/20 text-primary dark:text-primary border-primary/40 shadow-2xs'
                            : 'bg-surface hover:bg-surface-hover text-text-main border-surface-border'
                        }`}
                      >
                        {isSelected ? (
                          <CheckSquare className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                        ) : (
                          <Square className="w-3.5 h-3.5 shrink-0 text-text-muted" />
                        )}
                        <span className="truncate">{act}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Optional Custom Free Text Action/Solution */}
                <div className="pt-1.5 border-t border-surface-border/60">
                  <input
                    type="text"
                    value={formCustomAction}
                    onChange={e => setFormCustomAction(e.target.value)}
                    placeholder={_t('⚡ إجراء / حل مخصص إضافي (اختياري)...', '⚡ Additional custom action/solution (optional)...', 'Zusätzliche Maßnahme...')}
                    className="w-full px-2 py-1 bg-surface border border-surface-border rounded-xl text-[11px] font-bold text-text-main focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>

              {/* Additional Notes */}
              <div>
                <label className="text-[11px] font-bold text-text-main block mb-1">
                  {_t('ملاحظات إضافية (اختياري):', 'Additional Notes (Optional):', 'Zusätzliche Notizen:')}
                </label>
                <textarea
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  rows={2}
                  placeholder={_t('أي تفاصيل إضافية أو ملحوظة خاصة للتقرير...', 'Any extra notes...', 'Zusätzliche Anmerkungen...')}
                  className="w-full p-2.5 bg-surface border border-surface-border rounded-xl text-[11px] font-medium text-text-main focus:ring-2 focus:ring-primary"
                />
              </div>

              {/* Term & Month Selectors */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-text-muted block mb-1">
                    {_t('الفصل الدراسي (Term):', 'Term:', 'Semester:')}
                  </label>
                  <select
                    value={formTerm}
                    onChange={e => setFormTerm(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-surface border border-surface-border rounded-xl text-[11px] font-bold text-text-main"
                  >
                    {ACADEMIC_TERMS.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-text-muted block mb-1">
                    {_t('الشهر الدراسي (Month):', 'Month:', 'Monat:')}
                  </label>
                  <select
                    value={formMonth}
                    onChange={e => setFormMonth(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-surface border border-surface-border rounded-xl text-[11px] font-bold text-text-main"
                  >
                    {ACADEMIC_MONTHS.map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Form Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-surface-border">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-2.5 py-1 bg-surface-hover text-text-muted hover:text-text-main rounded-xl text-[11px] font-bold cursor-pointer"
                >
                  {_t('إلغاء', 'Cancel', 'Abbrechen')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-[11px] font-bold shadow-xs cursor-pointer"
                >
                  {editingComplaint ? _t('تعديل وحفظ', 'Save Changes', 'Speichern') : _t('حفظ الشكوى', 'Save Complaint', 'Beschwerde speichern')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL 2: STAGE MANAGER REPORT DISPATCH MODAL ================= */}
      {isDispatchReportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 animate-fade-in">
          <div className="bg-surface border border-surface-border rounded-xl w-full max-w-lg p-3 shadow-2xl space-y-2 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-surface-border pb-3">
              <h3 className="text-[11px] sm:text-base font-black text-text-main flex items-center gap-2">
                <Printer className="w-3.5 h-3.5 text-emerald-600" />
                <span>{_t('اعتماد وإصدار تقرير مدير المرحلة (A4 Print)', 'Stage Manager Report Dispatch', 'Bericht an Stufenleiter')}</span>
              </h3>
              <button
                onClick={() => setIsDispatchReportModalOpen(false)}
                className="p-1 text-text-muted hover:text-text-main"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3.5">
              {/* Select Stage Manager */}
              <div>
                <label className="text-[11px] font-bold text-text-main block mb-1">
                  {_t('اختر مدير المرحلة الموجه إليه التقرير:', 'Select Target Stage Manager:', 'Stufenleiter auswählen:')}
                </label>
                <select
                  value={selectedStageManagerId}
                  onChange={e => setSelectedStageManagerId(e.target.value)}
                  className="w-full px-2 py-1 bg-surface border border-surface-border rounded-xl text-[11px] font-bold text-text-main focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  {stageManagers.map(m => (
                    <option key={m.id} value={m.id}>
                      👤 {m.name} {m.gradeBand ? `(${m.gradeBand})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Report Cycle Type Toggle */}
              <div>
                <label className="text-[11px] font-bold text-text-main block mb-1">
                  {_t('نوع التقرير ودورة المتابعة:', 'Report Cycle Type:', 'Berichtstyp:')}
                </label>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-surface-hover rounded-xl border border-surface-border text-[11px]">
                  <button
                    type="button"
                    onClick={() => setDispatchReportType('weekly')}
                    className={`py-2 rounded-lg font-bold transition-all cursor-pointer ${
                      dispatchReportType === 'weekly'
                        ? 'bg-primary text-white shadow-xs'
                        : 'text-text-muted hover:text-text-main'
                    }`}
                  >
                    📅 {_t('أسبوعي (جديد)', 'Weekly', 'Wöchentlich')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDispatchReportType('monthly')}
                    className={`py-2 rounded-lg font-bold transition-all cursor-pointer ${
                      dispatchReportType === 'monthly'
                        ? 'bg-primary text-white shadow-xs'
                        : 'text-text-muted hover:text-text-main'
                    }`}
                  >
                    📆 {_t('شهري شامل', 'Monthly', 'Monatlich')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDispatchReportType('termly')}
                    className={`py-2 rounded-lg font-bold transition-all cursor-pointer ${
                      dispatchReportType === 'termly'
                        ? 'bg-primary text-white shadow-xs'
                        : 'text-text-muted hover:text-text-main'
                    }`}
                  >
                    📊 {_t('تراكمي الفصل', 'Termly', 'Semester')}
                  </button>
                </div>
              </div>

              {/* Visits Attachment Section (كل زيارة في صفحة مستقلة بعد الصفحة الأولى) */}
              <div className="border-t border-surface-border pt-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeVisitsInReport}
                      onChange={e => setIncludeVisitsInReport(e.target.checked)}
                      className="w-4 h-4 text-emerald-600 rounded border-surface-border accent-emerald-600 cursor-pointer"
                    />
                    <span className="text-[11px] font-black text-text-main flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-emerald-600" />
                      {_t('إرفاق الزيارات الصفية المنفذة (كل زيارة في صفحة كاملة بعد الصفحة الأولى)', 'Attach Classroom Visits (1 Page Per Visit)', 'Unterrichtsbesuche anhängen')}
                    </span>
                  </label>

                  {includeVisitsInReport && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedVisitIdsForReport.length === availableVisitsForReport.length) {
                            setSelectedVisitIdsForReport([]);
                          } else {
                            setSelectedVisitIdsForReport(availableVisitsForReport.map(v => v.id));
                          }
                        }}
                        className="text-[10px] text-emerald-600 hover:underline font-bold cursor-pointer"
                      >
                        {selectedVisitIdsForReport.length === availableVisitsForReport.length
                          ? _t('إلغاء تحديد الكل', 'Deselect All', 'Alle abwählen')
                          : _t('تحديد الكل', 'Select All', 'Alle auswählen')}
                      </button>
                      <span className="text-[10px] font-bold text-text-muted">
                        {selectedVisitIdsForReport.length} / {availableVisitsForReport.length}
                      </span>
                    </div>
                  )}
                </div>

                {includeVisitsInReport && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[10px] text-text-muted px-1">
                      <span>{_t('حدد الزيارات المراد إلحاقها بعد الصفحة الأولى:', 'Select visits to attach after page 1:', 'Wählen Sie die Besuche:')}</span>
                      <button
                        type="button"
                        onClick={() => setFilterOnlyStageVisits(!filterOnlyStageVisits)}
                        className="text-text-muted hover:text-text-main underline cursor-pointer"
                      >
                        {filterOnlyStageVisits ? _t('عرض كل الزيارات بالمدرسة', 'Show all school visits', 'Alle Besuche') : _t('حصر زيارات المرحلة فقط', 'Filter by stage only', 'Nur Stufenbesuche')}
                      </button>
                    </div>

                    <div className="max-h-44 overflow-y-auto space-y-1.5 p-2 bg-surface-hover/40 border border-surface-border rounded-xl scrollbar-thin">
                      {availableVisitsForReport.length === 0 ? (
                        <div className="text-center py-3 text-text-muted text-[11px] font-medium">
                          {_t('لا توجد أي زيارات صفية مسجلة لهذه المرحلة حالياً.', 'No visits recorded for this stage currently.', 'Keine Besuche vorhanden.')}
                        </div>
                      ) : (
                        availableVisitsForReport.map(v => {
                          const isSelected = selectedVisitIdsForReport.includes(v.id);
                          return (
                            <label
                              key={v.id}
                              className={`flex items-center justify-between p-2 rounded-lg border transition-all cursor-pointer text-[11px] ${
                                isSelected
                                  ? 'bg-emerald-500/10 border-emerald-500/30 text-text-main shadow-2xs'
                                  : 'bg-surface border-surface-border text-text-muted hover:bg-surface-hover'
                              }`}
                            >
                              <div className="flex items-center gap-2 overflow-hidden">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={e => {
                                    if (e.target.checked) {
                                      setSelectedVisitIdsForReport(prev => [...prev, v.id]);
                                    } else {
                                      setSelectedVisitIdsForReport(prev => prev.filter(id => id !== v.id));
                                    }
                                  }}
                                  className="w-3.5 h-3.5 text-emerald-600 rounded border-surface-border accent-emerald-600 shrink-0 cursor-pointer"
                                />
                                <div className="truncate">
                                  <span className="font-bold text-text-main">{v.teacherName}</span>
                                  <span className="mx-1 text-emerald-600 font-extrabold">[{v.className || '-'}]</span>
                                  <span className="text-[10px] text-text-muted">{v.visitedDate} {v.periodNumber ? `(${_t('حصة', 'Period', 'Stunde')} ${v.periodNumber})` : ''}</span>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {v.overallScore !== undefined && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-600/10 text-emerald-700 text-[10px] font-black">
                                    {v.overallScore}/75
                                  </span>
                                )}
                                {v.weeklyReportSent && (
                                  <span className="px-1 py-0.5 bg-blue-500/10 text-blue-600 text-[9px] font-bold rounded">
                                    {_t('مدرجة سابقاً', 'Previously Included', 'Bereits enthalten')}
                                  </span>
                                )}
                              </div>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Single-Cycle Rule Explanation Notice */}
              {dispatchReportType === 'weekly' && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-[11px] font-bold text-amber-800 dark:text-amber-300 space-y-1">
                  <div className="flex items-center gap-1.5 font-black">
                    <Shield className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{_t('قاعدة منع التكرار الأسبوعي (Single-Cycle Rule):', 'Single-Cycle Reporting Rule:', 'Einmalige Berichterstattung:')}</span>
                  </div>
                  <p className="leading-relaxed font-medium">
                    {_t(
                      'عند النقر على "تأكيد وإرسال التقرير الأسبوعي"، سيتم تضمين الشكاوى غير المرسلة سابقاً فقط، وتحديث حالتها إلى (مدرجة بتقرير) لمنع تكرارها بالأسبوع القادم.',
                      'Clicking confirm dispatches ONLY unsent complaints and updates their status to prevent duplicate reporting next week.',
                      'Nur unsortierte Beschwerden werden gesendet und als gerichtet markiert.'
                    )}
                  </p>
                </div>
              )}

              {/* Dispatch Action Button */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-surface-border">
                <button
                  onClick={() => setIsDispatchReportModalOpen(false)}
                  className="px-2.5 py-1 bg-surface-hover text-text-muted hover:text-text-main rounded-xl text-[11px] font-bold cursor-pointer"
                >
                  {_t('إلغاء', 'Cancel', 'Abbrechen')}
                </button>

                <button
                  onClick={handleConfirmAndDispatchReport}
                  className="px-5 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-[11px] font-extrabold shadow-md flex items-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <Printer className="w-4 h-4" />
                  <span>{_t('تأكيد وإصدار التقرير (A4)', 'Confirm & Dispatch (A4)', 'Bestätigen & Drucken')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL 3: DELETE CONFIRMATION ================= */}
      {complaintToDelete && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 animate-fade-in">
          <div className="bg-surface border border-surface-border rounded-xl w-full max-w-md p-3 shadow-2xl space-y-2 text-center">
            <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-4 h-4" />
            </div>

            <div>
              <h3 className="text-[11px] font-black text-text-main">
                {_t('تأكيد حذف سجل الشكوى', 'Confirm Complaint Deletion', 'Löschen bestätigen')}
              </h3>
              <p className="text-[11px] text-text-muted mt-1">
              </p>
            </div>

            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                onClick={() => setComplaintToDelete(null)}
                className="px-2.5 py-1 bg-surface-hover text-text-muted hover:text-text-main rounded-xl text-[11px] font-bold cursor-pointer"
              >
                {_t('إلغاء', 'Cancel', 'Abbrechen')}
              </button>
              <button
                onClick={() => handleDeleteComplaint(complaintToDelete.id)}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-[11px] font-bold shadow-xs cursor-pointer"
              >
                {_t('تأكيد الحذف', 'Delete Record', 'Löschen')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
