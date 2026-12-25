import React, { useState, useMemo } from 'react';
import { usePendingSub } from '../utils/pendingSub';
import { isRedundantScreenHidden } from '../utils/boodyFeatureRegistry';
import { TAB_SUBS } from '../utils/aiAssistant';
import { useApp } from '../context/AppContext';
import { Student, Group } from '../types';
import { COURSE_LEVELS, SCHOOL_GRADES } from '../data/initialData';
import { 
  Users, UserPlus, Search, Phone, Send, ChevronRight, Plus, MapPin, Video, 
  FolderCheck, X, Trash2, Edit3, Archive, RotateCcw, MoreVertical, User, 
  FileText, Award, DollarSign, Bot, ChevronDown, Filter, Sparkles, AtSign, 
  Mars, Venus, CircleHelp, Copy, Check, ArrowRightLeft, UserX, CheckSquare, Square, AlertTriangle,
  BarChart3, GraduationCap, Smartphone, UserCheck, Dices, Flame, School
} from 'lucide-react';
import { StudentProfileModal } from './StudentProfileModal';
import { GroupProfileModal } from './GroupProfileModal';
import { DeleteConfirmModal } from './DeleteConfirmModal';
import { AiImportModal } from './AiImportModal';
import { CascadeDeleteGroupModal } from './CascadeDeleteGroupModal';
import { QuickGenderAssignModal } from './QuickGenderAssignModal';
import { StudentPhoneSyncModal } from './StudentPhoneSyncModal';
import { ContactsUnificationModal } from './ContactsUnificationModal';
import { BulkCertificateModal } from './certificates/BulkCertificateModal';
import { GroupAnalyticsModal } from './GroupAnalyticsModal';
import { RandomStudentPickerModal } from './RandomStudentPickerModal';
import { WhatsAppDispatchQueueModal } from './WhatsAppDispatchQueueModal';
import { formatGroupScheduleDisplay, getDayNumber } from '../utils/scheduleUtils';
import { buildWhatsAppUrl, whatsAppLinkTarget, isWhatsAppUsername, cleanWhatsAppUsername, formatContactDisplay, resolveStudentWhatsAppContact, cleanPhoneNumberForTel } from '../utils/phoneUtils';
import { isLikelyFemaleStudent } from '../utils/genderUtils';
import { normalizeSearchText } from '../utils/nameUtils';
import { DEFAULT_OFFLINE_AVATAR } from '../data/avatarPresets';
import { AvatarImage } from './AvatarImage';
import { getGroupCycleInfo, isGroupPerLesson } from '../utils/lessonUtils';
import { selectGroupArchiveRestoreBatch } from '../utils/studentGroupGuards';
import { isLessonBeforeStudentJoinedGroup } from '../utils/paymentUtils';
import { Pagination } from './common/Pagination';
import { inAppConfirm, inAppToast } from '../shared/inAppDialog';
import { holdDeferredSingleton, releaseDeferredSingleton } from '../shared/deferredTabSwitch';

export const StudentsView: React.FC = () => {
  const { 
    students, groups, profile, lessons, getFullLessonsSnapshot, payments, language,
    setIsAddStudentModalOpen, setIsAddGroupModalOpen,
    deleteStudent, deleteStudentsBulk, deleteStudentsByGroup, moveStudent, moveStudentsBulk,
    archiveStudent, deleteGroup, archiveGroup,
    updateStudent, updateGroup, t, _t,
    globalSearchTarget, setGlobalSearchTarget
  } = useApp();

  // Helper for inline translations
  

  const [activeSegment, setActiveSegment] = useState<'summary' | 'students' | 'groups' | 'archive'>('summary');
  usePendingSub('students',(sub)=>setActiveSegment(sub as any),TAB_SUBS.students);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedGrade, setSelectedGrade] = useState<string>('all');
  // '__none__' = school not recorded yet (distribution card tile).
  const [selectedSchool, setSelectedSchool] = useState<string>('all');
  const [selectedMode, setSelectedMode] = useState<'all' | 'online' | 'offline'>('all');
  const [selectedGroupDay, setSelectedGroupDay] = useState<string>('all');

  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);

  // Keep selectedStudent synchronized with AppContext updates
  React.useEffect(() => {
    if (selectedStudent) {
      const updated = students.find(s => s.id === selectedStudent.id);
      if (updated && updated !== selectedStudent) {
        setSelectedStudent(updated);
      }
    }
  }, [students]);
  const [selectedStudentTab, setSelectedStudentTab] = useState<'overview' | 'attendance' | 'scores' | 'payments' | 'files' | 'certificates' | 'recordings' | 'edit'>('overview');
  const [selectedGroupInitialTab, setSelectedGroupInitialTab] = useState<'details' | 'recordings'>('details');
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);

  // R15-36: a global-search result opens the student/group itself.
  React.useEffect(() => {
    if (!globalSearchTarget) return;
    if (globalSearchTarget.kind === 'student') {
      const target = students.find((st) => st.id === globalSearchTarget.id && !st.deleted);
      if (target) {
        setSelectedStudentTab('overview');
        setSelectedStudent(target);
      } else {
        // Pass11 P3-1: nothing opened — release the search
        // singleton so the next queued tap is not held forever.
        releaseDeferredSingleton('search');
      }
      setGlobalSearchTarget(null);
    } else if (globalSearchTarget.kind === 'group') {
      const target = groups.find((g) => g.id === globalSearchTarget.id && !g.deleted);
      if (target) {
        setSelectedGroupInitialTab('details');
        setSelectedGroup(target);
      } else {
        releaseDeferredSingleton('search');
      }
      setGlobalSearchTarget(null);
    }
  }, [globalSearchTarget, students, groups, setGlobalSearchTarget]);

  // Pass11 P3-1: globalSearchTarget/profile is a singleton — hold
  // the 'search' group while a student/group profile is open (by
  // search or by hand); closing it reveals the next queued tap.
  // Only a non-null -> null transition releases, so the initial
  // mount (both null, target not yet consumed) cannot flush early.
  const searchProfileWasOpenRef = React.useRef(false);
  React.useEffect(() => {
    const open = !!selectedStudent || !!selectedGroup;
    if (open) {
      searchProfileWasOpenRef.current = true;
      holdDeferredSingleton('search');
    } else if (searchProfileWasOpenRef.current) {
      searchProfileWasOpenRef.current = false;
      releaseDeferredSingleton('search');
    }
  }, [selectedStudent, selectedGroup]);
  // Unmounting with a profile open (tab switch on desktop) must
  // not strand the held search singleton.
  React.useEffect(() => () => {
    if (searchProfileWasOpenRef.current) releaseDeferredSingleton('search');
  }, []);
  const [isAiImportModalOpen, setIsAiImportModalOpen] = useState(false);
  const [isGenderAssignModalOpen, setIsGenderAssignModalOpen] = useState(false);
  const [isStudentPhoneSyncModalOpen, setIsStudentPhoneSyncModalOpen] = useState(false);
  const [isContactsModalOpen, setIsContactsModalOpen] = useState(false);
  const [isBulkCertificatesModalOpen, setIsBulkCertificatesModalOpen] = useState(false);
  const [isGroupAnalyticsModalOpen, setIsGroupAnalyticsModalOpen] = useState(false);
  const [isRandomPickerModalOpen, setIsRandomPickerModalOpen] = useState(false);
  const [isWhatsAppQueueOpen, setIsWhatsAppQueueOpen] = useState(false);
  const [isBulkWhatsAppQueueOpen, setIsBulkWhatsAppQueueOpen] = useState(false);

  // Student transfer & group clear states
  const [studentToMove, setStudentToMove] = useState<Student | null>(null);
  const [targetGroupIdForMove, setTargetGroupIdForMove] = useState<string>('');
  const [groupToClearStudents, setGroupToClearStudents] = useState<Group | null>(null);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [isBulkMoveModalOpen, setIsBulkMoveModalOpen] = useState(false);
  const [bulkMoveTargetGroupId, setBulkMoveTargetGroupId] = useState<string>('');

  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'student' | 'group';
    id: string;
    name: string;
  } | null>(null);

  const [cascadeTarget, setCascadeTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const GERMAN_WEEKDAYS = [
    { short: 'Mo', full: 'Montag', dayNum: 1 },
    { short: 'Di', full: 'Dienstag', dayNum: 2 },
    { short: 'Mi', full: 'Mittwoch', dayNum: 3 },
    { short: 'Do', full: 'Donnerstag', dayNum: 4 },
    { short: 'Fr', full: 'Freitag', dayNum: 5 },
    { short: 'Sa', full: 'Samstag', dayNum: 6 },
    { short: 'So', full: 'Sonntag', dayNum: 0 },
  ];

  const matchGroupDay = (group: Group, dayFilter: string): boolean => {
    if (!dayFilter || dayFilter === 'all') return true;
    if (!group.scheduleDays || group.scheduleDays.length === 0) return false;

    const targetDayNum = dayFilter === 'today' ? new Date().getDay() : getDayNumber(dayFilter);
    if (targetDayNum === -1) return true;

    return group.scheduleDays.some(d => getDayNumber(d) === targetDayNum);
  };

  const activeStudents = useMemo(() => students.filter(s => !s.deleted && s.status !== 'archived'), [students]);
  const archivedStudents = useMemo(() => students.filter(s => !s.deleted && s.status === 'archived'), [students]);

  const activeGroups = useMemo(() => groups.filter(g => !g.deleted && g.status !== 'archived'), [groups]);
  const archivedGroups = useMemo(() => groups.filter(g => !g.deleted && g.status === 'archived'), [groups]);

  // Review20 pass11 P3-11: prune bulk selection to live active
  // students — archived/deleted/filtered-out ids must not be counted
  // or acted on (bulk move/delete/WhatsApp queue).
  React.useEffect(() => {
    setSelectedStudentIds(prev => {
      const activeIds = new Set(activeStudents.map(s => s.id));
      const pruned = prev.filter(id => activeIds.has(id));
      return pruned.length === prev.length ? prev : pruned;
    });
  }, [activeStudents]);

  // S8-79: restore re-links what archiving severed (archivedGroupId),
  // or warns when the link cannot be restored.
  const handleRestoreStudent = (student: Student) => {
    const target = student.archivedGroupId
      ? groups.find(g => g.id === student.archivedGroupId && !g.deleted && g.status !== 'archived')
      : undefined;
    const restored = updateStudent(student.id, {
      status: 'active',
      groupId: target ? target.id : '',
      archivedGroupId: ''
    });
    if (!restored) return; // duplicate-name veto already toasted (P2-3)
    if (student.archivedGroupId && !target) {
      inAppToast(_t('تمت استعادة الطالب بدون مجموعة — مجموعته السابقة غير متاحة', 'Student restored without a group — previous group unavailable', 'Schüler ohne Gruppe wiederhergestellt'));
    }
  };
  const handleRestoreGroup = (group: Group) => {
    updateGroup(group.id, { status: 'active', archivedBatchAt: undefined });
    // P2-2: only the batch this group's archive took — a student
    // archived individually before stays archived. P2-3: skip a
    // batch member whose name now collides in the group.
    const batch = selectGroupArchiveRestoreBatch(students, group);
    const linked: Student[] = [];
    const batchNames = new Set<string>();
    for (const s of batch) {
      const key = (s.name || '').trim().toLowerCase();
      const collides = key && (batchNames.has(key) || students.some(o =>
        o.id !== s.id && !o.deleted && o.status !== 'archived' && o.groupId === group.id &&
        (o.name || '').trim().toLowerCase() === key));
      if (collides) continue;
      if (key) batchNames.add(key);
      linked.push(s);
    }
    // Review21: count only restores that actually landed — a
    // duplicate-name veto returns false and the toast overcounted.
    const restoredCount = linked.filter(s => updateStudent(s.id, { status: 'active', groupId: group.id, archivedGroupId: '' })).length;
    const skippedCount = batch.length - restoredCount;
    // Future lessons were soft-deleted on archive and are NOT revived.
    inAppToast(_t(`تمت استعادة المجموعة و${restoredCount} طالب${skippedCount ? ` — ${skippedCount} طالب لم يُستعد (اسم مكرر في المجموعة)` : ''} — الحصص القادمة المحذوفة عند الأرشفة لم تُستعد`, `Group and ${restoredCount} student(s) restored${skippedCount ? ` — ${skippedCount} not restored (duplicate name in group)` : ''} — lessons deleted on archive were not revived`, 'Gruppe wiederhergestellt — gelöschte Stunden nicht wiederhergestellt'));
  };

  const groupMap = useMemo(() => {
    const map = new Map<string, Group>();
    groups.forEach(g => map.set(g.id, g));
    return map;
  }, [groups]);

  const groupStudentCountMap = useMemo(() => {
    const map = new Map<string, number>();
    activeStudents.forEach(s => {
      if (s.groupId) {
        map.set(s.groupId, (map.get(s.groupId) || 0) + 1);
      }
    });
    return map;
  }, [activeStudents]);

  const studentLessonOnlineMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const l of lessons) {
      // Review21: identity by studentId only (a name key merges the
      // three Judys) and never from a deleted/cancelled lesson.
      if (l.type && l.studentId && !l.deleted && l.status !== 'cancelled') {
        map.set(l.studentId, l.type === 'online');
      }
    }
    return map;
  }, [lessons]);

  const unassignedGenderCount = useMemo(() => {
    return activeStudents.filter(s => !s.gender).length;
  }, [activeStudents]);

  // Ultra-compact student summary calculation (Gender, Grades, Groups, Totals, Online/Offline)
  const studentSummary = useMemo(() => {
    const totalActive = activeStudents.length;
    let boysCount = 0;
    let girlsCount = 0;
    let onlineCount = 0;
    let offlineCount = 0;
    const gradeMap: Record<string, { total: number; boys: number; girls: number; online: number; offline: number }> = {};
    const schoolMap: Record<string, { total: number; boys: number; girls: number; online: number; offline: number }> = {};

    activeStudents.forEach(s => {
      const isGirl = s.gender === 'female' || (!s.gender && isLikelyFemaleStudent(s.name));
      if (s.gender === 'female') {
        girlsCount++;
      } else if (s.gender === 'male') {
        boysCount++;
      } else {
        if (isGirl) girlsCount++;
        else boysCount++;
      }

      // Check online / offline status via O(1) maps
      let isOnline = false;
      if (s.groupId && groupMap.has(s.groupId)) {
        isOnline = groupMap.get(s.groupId)?.type === 'online';
      } else {
        isOnline = studentLessonOnlineMap.get(s.id) || false;
      }

      if (isOnline) {
        onlineCount++;
      } else {
        offlineCount++;
      }

      const g = (s.grade && s.grade.trim()) || _t('بدون مرحلة', 'No Grade', 'Ohne Klasse');
      if (!gradeMap[g]) {
        gradeMap[g] = { total: 0, boys: 0, girls: 0, online: 0, offline: 0 };
      }
      gradeMap[g].total++;
      if (isGirl) {
        gradeMap[g].girls++;
      } else {
        gradeMap[g].boys++;
      }
      if (isOnline) {
        gradeMap[g].online++;
      } else {
        gradeMap[g].offline++;
      }

      // School distribution (2026-12-25): same shape as grades;
      // '' = school not recorded yet, never invented.
      const sch = (s.school && s.school.trim()) || '';
      if (!schoolMap[sch]) {
        schoolMap[sch] = { total: 0, boys: 0, girls: 0, online: 0, offline: 0 };
      }
      schoolMap[sch].total++;
      if (isGirl) schoolMap[sch].girls++; else schoolMap[sch].boys++;
      if (isOnline) schoolMap[sch].online++; else schoolMap[sch].offline++;
    });

    let inGroups = 0; // Students in multi-student groups (>= 2 students)
    let individual = 0; // Students in private 1-on-1 (group with 1 student or no group)

    activeStudents.forEach(s => {
      if (s.groupId && (groupStudentCountMap.get(s.groupId) || 0) >= 2) {
        inGroups++;
      } else {
        individual++;
      }
    });

    const multiStudentGroupsCount = activeGroups.filter(g => (groupStudentCountMap.get(g.id) || 0) >= 2).length;
    const privateGroupsCount = activeGroups.filter(g => (groupStudentCountMap.get(g.id) || 0) <= 1).length;

    const sortedGrades = Object.entries(gradeMap).sort((a, b) => b[1].total - a[1].total);
    // Recorded schools by size; the not-recorded bucket always last.
    const sortedSchools = Object.entries(schoolMap)
      .filter(([name]) => name !== '')
      .sort((a, b) => b[1].total - a[1].total);
    if (schoolMap['']) sortedSchools.push(['', schoolMap['']]);

    const boysPct = totalActive > 0 ? Math.round((boysCount / totalActive) * 100) : 0;
    const girlsPct = totalActive > 0 ? 100 - boysPct : 0;

    const onlinePct = totalActive > 0 ? Math.round((onlineCount / totalActive) * 100) : 0;
    const offlinePct = totalActive > 0 ? 100 - onlinePct : 0;

    const inGroupsPct = totalActive > 0 ? Math.round((inGroups / totalActive) * 100) : 0;
    const individualPct = totalActive > 0 ? 100 - inGroupsPct : 0;

    const onlineGroupsCount = activeGroups.filter(g => g.type === 'online').length;
    const offlineGroupsCount = activeGroups.filter(g => g.type === 'offline').length;

    return {
      totalActive,
      boysCount,
      girlsCount,
      boysPct,
      girlsPct,
      onlineCount,
      offlineCount,
      onlinePct,
      offlinePct,
      inGroups,
      individual,
      inGroupsPct,
      individualPct,
      onlineGroupsCount,
      offlineGroupsCount,
      multiStudentGroupsCount,
      privateGroupsCount,
      totalGroups: activeGroups.length,
      archivedTotal: archivedStudents.length,
      sortedGrades,
      sortedSchools,
    };
  }, [activeStudents, activeGroups, archivedStudents, groupMap, groupStudentCountMap, studentLessonOnlineMap, _t]);

  const [studentSortBy, setStudentSortBy] = useState<'name' | 'attendance' | 'homework' | 'dictation' | 'exam'>('name');

  // Single-pass memoized student stats calculation
  const studentStatsMap = useMemo(() => {
    const map = new Map<string, { attendanceRate: number; homeworkRate: number; avgDictation: number; avgExam: number }>();
    if (studentSortBy === 'name') return map;

    const studentLessonsMap = new Map<string, typeof lessons>();
    const completedLessons = lessons.filter(l => l.status === 'completed' && l.report);

    const groupStudentsMap = new Map<string, Student[]>();
    activeStudents.forEach(s => {
      if (s.groupId) {
        const arr = groupStudentsMap.get(s.groupId) || [];
        arr.push(s);
        groupStudentsMap.set(s.groupId, arr);
      }
    });

    for (const l of completedLessons) {
      if (l.groupId && groupStudentsMap.has(l.groupId)) {
        for (const member of groupStudentsMap.get(l.groupId)!) {
          // P3-12: never credit lessons from before the student
          // joined this group (joinedDate tracks the current group).
          if (isLessonBeforeStudentJoinedGroup(l, member, l.groupId)) continue;
          const arr = studentLessonsMap.get(member.id) || [];
          arr.push(l);
          studentLessonsMap.set(member.id, arr);
        }
      } else if (l.studentId) {
        const arr = studentLessonsMap.get(l.studentId) || [];
        arr.push(l);
        studentLessonsMap.set(l.studentId, arr);
      }
    }

    for (const s of activeStudents) {
      const sLessons = studentLessonsMap.get(s.id) || [];
      const total = sLessons.length;
      if (total === 0) {
        map.set(s.id, { attendanceRate: 0, homeworkRate: 0, avgDictation: 0, avgExam: 0 });
        continue;
      }

      let presentCount = 0;
      let attendanceTotal = 0;
      let homeworkCount = 0;
      let homeworkTotal = 0;
      let dictSum = 0;
      let dictCount = 0;
      let examSum = 0;
      let examCount = 0;

      for (const l of sLessons) {
        // P3-12: a missing per-student entry is NOT 'present' — only
        // lessons with an entry for this student count (the whole-
        // lesson status counts only on their own 1:1 lessons).
        const att = l.report?.studentAttendance?.[s.id] ??
          (l.studentId === s.id ? l.report?.attendanceStatus : undefined);
        if (att) {
          attendanceTotal++;
          if (att === 'present' || att === 'late') presentCount++;
        }
        const hw = l.report?.studentHomeworkDone?.[s.id] ??
          (l.studentId === s.id && l.report?.homeworkStatus ? (l.report.homeworkStatus === 'completed' ? 'yes' : 'no') : undefined);
        if (hw !== undefined) {
          homeworkTotal++;
          if (hw === 'yes') homeworkCount++;
        }
        const dg = l.report?.studentDictationGrade?.[s.id];
        if (dg !== undefined && dg !== null && dg >= 0) {
          dictSum += dg;
          dictCount++;
        }
        const eg = l.report?.studentExamGrade?.[s.id];
        if (eg !== undefined && eg !== null && eg >= 0) {
          examSum += eg;
          examCount++;
        }
      }

      map.set(s.id, {
        attendanceRate: attendanceTotal > 0 ? (presentCount / attendanceTotal) * 100 : 0,
        homeworkRate: homeworkTotal > 0 ? (homeworkCount / homeworkTotal) * 100 : 0,
        avgDictation: dictCount > 0 ? dictSum / dictCount : 0,
        avgExam: examCount > 0 ? examSum / examCount : 0,
      });
    }

    return map;
  }, [activeStudents, lessons, studentSortBy]);

  const filteredStudents = useMemo(() => {
    const term = normalizeSearchText(searchTerm);
    return activeStudents.filter(s => {
      const studentGroup = s.groupId ? groupMap.get(s.groupId) : undefined;
      const matchesSearch = !term ||
                            normalizeSearchText(s.name).includes(term) || 
                            normalizeSearchText(s.certificateName).includes(term) ||
                            normalizeSearchText(s.parentName).includes(term) ||
                            normalizeSearchText(s.studentPhone).includes(term) ||
                            normalizeSearchText(s.parentPhone).includes(term) ||
                            normalizeSearchText(s.grade).includes(term) ||
                            normalizeSearchText(s.school).includes(term) ||
                            normalizeSearchText(s.curriculumType).includes(term) ||
                            (studentGroup && normalizeSearchText(studentGroup.name).includes(term));
      const matchesGrade = selectedGrade === 'all' || s.grade === selectedGrade;
      const matchesSchool = selectedSchool === 'all'
        || (selectedSchool === '__none__' ? !(s.school && s.school.trim()) : (s.school || '').trim() === selectedSchool);

      let isOnline = false;
      if (studentGroup) {
        isOnline = studentGroup.type === 'online';
      } else {
        isOnline = studentLessonOnlineMap.get(s.id) || false;
      }
      const matchesMode = selectedMode === 'all' || (selectedMode === 'online' ? isOnline : !isOnline);

      return matchesSearch && matchesGrade && matchesSchool && matchesMode;
    });
  }, [activeStudents, groupMap, studentLessonOnlineMap, searchTerm, selectedGrade, selectedSchool, selectedMode]);

  const sortedStudents = useMemo(() => {
    if (studentSortBy === 'name') {
      return [...filteredStudents].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }
    return [...filteredStudents].sort((a, b) => {
      const statsA = studentStatsMap.get(a.id) || { attendanceRate: 0, homeworkRate: 0, avgDictation: 0, avgExam: 0 };
      const statsB = studentStatsMap.get(b.id) || { attendanceRate: 0, homeworkRate: 0, avgDictation: 0, avgExam: 0 };

      if (studentSortBy === 'attendance') {
        return statsB.attendanceRate - statsA.attendanceRate;
      }
      if (studentSortBy === 'homework') {
        return statsB.homeworkRate - statsA.homeworkRate;
      }
      if (studentSortBy === 'dictation') {
        return statsB.avgDictation - statsA.avgDictation;
      }
      if (studentSortBy === 'exam') {
        return statsB.avgExam - statsA.avgExam;
      }
      return 0;
    });
  }, [filteredStudents, studentSortBy, studentStatsMap]);

  const filteredGroups = useMemo(() => {
    const term = normalizeSearchText(searchTerm); // Fix165-L
    return activeGroups.filter(g => {
      const matchesSearch = !term ||
                            normalizeSearchText(g.name).includes(term) ||
                            normalizeSearchText(g.grade).includes(term);
      const matchesGrade = selectedGrade === 'all' || g.grade === selectedGrade;
      const matchesDay = matchGroupDay(g, selectedGroupDay);
      const matchesMode = selectedMode === 'all' || g.type === selectedMode;
      return matchesSearch && matchesGrade && matchesDay && matchesMode;
    });
  }, [activeGroups, searchTerm, selectedGrade, selectedGroupDay, selectedMode]);

  const filteredArchivedStudents = useMemo(() => {
    const term = normalizeSearchText(searchTerm); // Fix165-L
    return archivedStudents.filter(s => {
      return !term || normalizeSearchText(s.name).includes(term) || normalizeSearchText(s.parentName).includes(term);
    });
  }, [archivedStudents, searchTerm]);

  const filteredArchivedGroups = useMemo(() => {
    const term = normalizeSearchText(searchTerm); // Fix165-L
    return archivedGroups.filter(g => {
      return !term || normalizeSearchText(g.name).includes(term);
    });
  }, [archivedGroups, searchTerm]);

  // Pagination states
  const [studentsPage, setStudentsPage] = useState(1);
  const [studentsPageSize, setStudentsPageSize] = useState(15);

  const [groupsPage, setGroupsPage] = useState(1);
  const [groupsPageSize, setGroupsPageSize] = useState(12);

  const [archivedStudentsPage, setArchivedStudentsPage] = useState(1);
  const [archivedStudentsPageSize, setArchivedStudentsPageSize] = useState(15);

  React.useEffect(() => {
    setStudentsPage(1);
    setGroupsPage(1);
    setArchivedStudentsPage(1);
  }, [searchTerm, selectedGrade, selectedMode, selectedGroupDay, studentSortBy]);

  const totalStudentPages = Math.max(1, Math.ceil(sortedStudents.length / studentsPageSize));
  const safeStudentsPage = Math.min(Math.max(1, studentsPage), totalStudentPages);
  const paginatedStudents = useMemo(() => {
    const start = (safeStudentsPage - 1) * studentsPageSize;
    return sortedStudents.slice(start, start + studentsPageSize);
  }, [sortedStudents, safeStudentsPage, studentsPageSize]);

  const totalGroupPages = Math.max(1, Math.ceil(filteredGroups.length / groupsPageSize));
  const safeGroupsPage = Math.min(Math.max(1, groupsPage), totalGroupPages);
  const paginatedGroups = useMemo(() => {
    const start = (safeGroupsPage - 1) * groupsPageSize;
    return filteredGroups.slice(start, start + groupsPageSize);
  }, [filteredGroups, safeGroupsPage, groupsPageSize]);

  const totalArchivedStudentPages = Math.max(1, Math.ceil(filteredArchivedStudents.length / archivedStudentsPageSize));
  const safeArchivedStudentsPage = Math.min(Math.max(1, archivedStudentsPage), totalArchivedStudentPages);
  const paginatedArchivedStudents = useMemo(() => {
    const start = (safeArchivedStudentsPage - 1) * archivedStudentsPageSize;
    return filteredArchivedStudents.slice(start, start + archivedStudentsPageSize);
  }, [filteredArchivedStudents, safeArchivedStudentsPage, archivedStudentsPageSize]);

  return (
    <div className="space-y-2">
      {/* Top Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
        <h2 className="text-sm sm:text-base font-black text-text-main flex items-center gap-1.5 sm:gap-2">
          <Users className="w-4 h-4 sm:w-5 sm:h-5 text-primary shrink-0" />
          <span>{t('students_and_groups_title')}</span>
        </h2>

        {/* Action Buttons in ONE Single Row - Icon-Only with Unified App Theme Color */}
        <div className="flex flex-wrap items-center gap-1 sm:gap-2 shrink-0 max-w-full">
          {/* 1. Add Student (Primary Theme) */}
          <button
            type="button"
            onClick={() => setIsAddStudentModalOpen(true)}
            className=" p-1.5 bg-primary hover:bg-primary-hover active:scale-95 text-primary-fg rounded-xl transition-all flex items-center justify-center cursor-pointer shadow-xs shrink-0"
            title={_t('إضافة طالب جديد', 'Add New Student', 'Neuen Schüler hinzufügen')}
            aria-label={_t('إضافة طالب جديد', 'Add New Student', 'Neuen Schüler hinzufügen')}
          >
            <UserPlus className="w-4 h-4 shrink-0" />
          </button>

          {/* 2. Add Group (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsAddGroupModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('إضافة مجموعة جديدة', 'Add New Group', 'Neue Gruppe hinzufügen')}
            aria-label={_t('إضافة مجموعة جديدة', 'Add New Group', 'Neue Gruppe hinzufügen')}
          >
            <Plus className="w-4 h-4 shrink-0 text-primary" />
          </button>

          {!isRedundantScreenHidden('ai_import') && (<>
          {/* 3. AI Import (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsAiImportModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('استيراد طلاب المجموعة بالذكاء الاصطناعي', 'AI Group Import', 'KI-Gruppenimport')}
            aria-label={_t('استيراد طلاب المجموعة بالذكاء الاصطناعي', 'AI Group Import', 'KI-Gruppenimport')}
          >
            <Bot className="w-4 h-4 shrink-0 text-primary" />
          </button>
          </>)}

          {!isRedundantScreenHidden('quick_gender') && (<>
          {/* 4. Gender Assign (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsGenderAssignModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0 relative"
            title={_t('تحديد جنس الطلاب (ولد / بنت)', 'Assign Student Gender', 'Geschlecht zuweisen')}
            aria-label={_t('تحديد جنس الطلاب (ولد / بنت)', 'Assign Student Gender', 'Geschlecht zuweisen')}
          >
            <UserCheck className="w-4 h-4 shrink-0 text-primary" />
            {unassignedGenderCount > 0 && (
              <span className="absolute -top-1 -right-1 px-1.5 py-0.2 bg-primary text-primary-fg text-[9px] font-black rounded-full leading-none shadow-xs">
                {unassignedGenderCount}
              </span>
            )}
          </button>
          </>)}

          {!isRedundantScreenHidden('student_phone_sync') && (<>
          {/* 5. Student Phone Sync (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsStudentPhoneSyncModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('إضافة أو تعديل أرقام هواتف الطلاب والربط بجهات الاتصال', 'Student Phones & Contacts', 'Schüler-Telefon & Kontakte')}
            aria-label={_t('إضافة أو تعديل أرقام هواتف الطلاب والربط بجهات الاتصال', 'Student Phones & Contacts', 'Schüler-Telefon & Kontakte')}
          >
            <Smartphone className="w-4 h-4 shrink-0 text-primary" />
          </button>
          </>)}

          {!isRedundantScreenHidden('contacts_unification') && (<>
          {/* 6. Contacts Cleanup (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsContactsModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('توحيد صيغ أسماء الاتصال بحافظة الهاتف', 'Contacts Cleanup', 'Kontakte vereinheitlichen')}
            aria-label={_t('توحيد صيغ أسماء الاتصال بحافظة الهاتف', 'Contacts Cleanup', 'Kontakte vereinheitlichen')}
          >
            <Sparkles className="w-4 h-4 shrink-0 text-primary" />
          </button>
          </>)}

          {/* 6.5. WhatsApp Dispatch Queue */}
          <button
            type="button"
            onClick={() => setIsWhatsAppQueueOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('طابور إرسال رسائل وتقارير الواتساب', 'WhatsApp Dispatch Queue', 'WhatsApp-Warteschlange')}
            aria-label={_t('طابور إرسال رسائل وتقارير الواتساب', 'WhatsApp Dispatch Queue', 'WhatsApp-Warteschlange')}
          >
            <Flame className="w-4 h-4 shrink-0 text-primary" />
          </button>

          {/* 7. Certificates (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsBulkCertificatesModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('إصدار شهادات التقدير والتفوق للطلاب', 'Issue Certificates', 'Zertifikate ausstellen')}
            aria-label={_t('إصدار شهادات التقدير والتفوق للطلاب', 'Issue Certificates', 'Zertifikate ausstellen')}
          >
            <Award className="w-4 h-4 shrink-0 text-primary" />
          </button>

          {!isRedundantScreenHidden('group_analytics') && (<>
          {/* 8. Group Analytics & Reports (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsGroupAnalyticsModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('إحصائيات وتقارير المجموعات', 'Group Analytics & Reports', 'Gruppenstatistiken')}
            aria-label={_t('إحصائيات وتقارير المجموعات', 'Group Analytics & Reports', 'Gruppenstatistiken')}
          >
            <BarChart3 className="w-4 h-4 shrink-0 text-primary" />
          </button>
          </>)}

          {/* 9. Random Student Picker Roulette (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsRandomPickerModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('عجلة اختيار طالب عشوائي للحصة', 'Random Student Picker', 'Zufällige Schülerauswahl')}
            aria-label={_t('عجلة اختيار طالب عشوائي للحصة', 'Random Student Picker', 'Zufällige Schülerauswahl')}
          >
            <Dices className="w-4 h-4 shrink-0 text-primary" />
          </button>
        </div>
      </div>

      {/* Segment Switcher Tabs */}
      <div className="grid grid-cols-4 gap-1 bg-surface-hover p-1 rounded-lg text-[10.5px] sm:text-xs font-bold border border-surface-border">
        <button
          type="button"
          onClick={() => setActiveSegment('summary')}
          className={` py-1 sm:py-1.5 rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer truncate ${
            activeSegment === 'summary'
              ? 'bg-surface text-primary shadow-xs border border-surface-border'
              : 'text-text-muted hover:text-text-main hover:bg-surface/50'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5 shrink-0" />
          <span>{_t('الملخص', 'Summary', 'Übersicht')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSegment('students')}
          className={` py-1 sm:py-1.5 rounded-lg transition-all cursor-pointer truncate ${
            activeSegment === 'students'
              ? 'bg-surface text-primary shadow-xs border border-surface-border'
              : 'text-text-muted hover:text-text-main hover:bg-surface/50'
          }`}
        >
          {t('daily_stats_students')} ({activeStudents.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveSegment('groups')}
          className={` py-1 sm:py-1.5 rounded-lg transition-all cursor-pointer truncate ${
            activeSegment === 'groups'
              ? 'bg-surface text-primary shadow-xs border border-surface-border'
              : 'text-text-muted hover:text-text-main hover:bg-surface/50'
          }`}
        >
          {t('daily_stats_groups')} ({activeGroups.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveSegment('archive')}
          className={` py-1 sm:py-1.5 rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer truncate ${
            activeSegment === 'archive'
              ? 'bg-surface text-primary shadow-xs border border-surface-border'
              : 'text-text-muted hover:text-text-main hover:bg-surface/50'
          }`}
        >
          <Archive className="w-3.5 h-3.5 shrink-0" />
          <span>{t('archive')} ({archivedStudents.length + archivedGroups.length})</span>
        </button>
      </div>

      {/* Search & Grade Filter Bar (Hidden in Summary tab) */}
      {activeSegment !== 'summary' && (
      <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
        <div className="relative flex-1 w-full">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted/70" />
          <input
            type="text"
            placeholder={activeSegment === 'students' ? t('students_search_placeholder') : t('students_search_group_placeholder')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className=" w-full pl-8 pr-7 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-medium focus:outline-none focus:ring-1 focus:ring-primary text-text-main placeholder:text-text-muted/60"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className=" absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center text-text-muted/70 hover:text-text-main cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto min-w-0">
          <select
            value={selectedGrade}
            onChange={(e) => setSelectedGrade(e.target.value)}
            className="flex-1 min-w-[118px] sm:flex-initial px-2.5 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
          >
            <option value="all">{t('students_all_grades')}</option>
            <optgroup label={_t('مستويات الكورسات واللغات (Courses)', 'Course Levels (Language)', 'Sprachniveaus')}>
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

          <select
            value={selectedMode}
            onChange={(e) => setSelectedMode(e.target.value as any)}
            className="flex-1 min-w-[104px] sm:flex-initial px-2.5 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
            title={_t('تصفية حسب نمط الحضور (أونلاين / حضوري)', 'Filter by learning mode (Online / Offline)', 'Nach Modus filtern')}
          >
            <option value="all">{_t('كل الأنماط', 'All Modes', 'Alle Modi')}</option>
            <option value="online">{_t('🌐 أونلاين', '🌐 Online', '🌐 Online')}</option>
            <option value="offline">{_t('📍 حضوري / سنتر', '📍 In-Person / Center', '📍 Vor Ort')}</option>
          </select>

          {activeSegment === 'students' && (
            <select
              value={selectedSchool}
              onChange={(e) => setSelectedSchool(e.target.value)}
              className="flex-1 min-w-[118px] sm:flex-initial px-2.5 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
              title={_t('تصفية حسب المدرسة', 'Filter by school', 'Nach Schule filtern')}
            >
              <option value="all">{_t('كل المدارس', 'All Schools', 'Alle Schulen')}</option>
              {studentSummary.sortedSchools.filter(([name]) => name !== '').map(([name, stat]) => (
                <option key={name} value={name}>{name} ({stat.total})</option>
              ))}
              {studentSummary.sortedSchools.some(([name]) => name === '') && (
                <option value="__none__">{_t('بدون مدرسة مسجلة', 'No School Recorded', 'Ohne Schule')}</option>
              )}
            </select>
          )}

          {activeSegment === 'students' && (
            <select
              value={studentSortBy}
              onChange={(e) => setStudentSortBy(e.target.value as any)}
              className="flex-1 min-w-[128px] sm:flex-initial px-2.5 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
            >
              <option value="name">{_t('ترتيب: أبجدي', 'Sort: Alphabetical', 'Sortierung: Alphabetisch')}</option>
              <option value="attendance">{_t('ترتيب: نسبة الحضور', 'Sort: Attendance Rate', 'Sortierung: Anwesenheitsquote')}</option>
              <option value="homework">{_t('ترتيب: أداء الواجب', 'Sort: Homework Completion', 'Sortierung: Hausaufgaben')}</option>
              <option value="dictation">{_t('ترتيب: درجات الإملاء', 'Sort: Dictation Scores', 'Sortierung: Diktatnoten')}</option>
              <option value="exam">{_t('ترتيب: درجات الاختبارات', 'Sort: Exam Scores', 'Sortierung: Prüfungsnoten')}</option>
            </select>
          )}

          {/* Quick Gender Classification Button */}
          {activeSegment === 'students' && (
            <button
              type="button"
              id="quick-gender-assign-trigger-btn"
              onClick={() => setIsGenderAssignModalOpen(true)}
              className=" px-2.5 py-1.5 bg-surface hover:bg-surface-hover active:scale-95 border border-surface-border text-text-main font-black text-xs rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs shrink-0"
              title={_t('تحديد جنس الطلاب سريعاً (ولد / بنت)', 'Quick gender classification (boy / girl)', 'Schnelle Geschlechtsbestimmung')}
            >
              <span className="text-xs">👦👧</span>
              <span className="truncate">{_t('تحديد الجنس', 'Assign Gender', 'Geschlecht')}</span>
              {unassignedGenderCount > 0 && (
                <span className="px-1.5 py-0.2 bg-primary text-primary-contrast text-[9.5px] font-black rounded-full">
                  {unassignedGenderCount}
                </span>
              )}
            </button>
          )}

          {(searchTerm || selectedGrade !== 'all' || selectedSchool !== 'all' || selectedMode !== 'all' || selectedGroupDay !== 'all') && (
            <button
              onClick={() => {
                setSearchTerm('');
                setSelectedGrade('all');
                setSelectedSchool('all');
                setSelectedMode('all');
                setSelectedGroupDay('all');
                setStudentSortBy('name');
              }}
              className=" px-2 py-1.5 bg-surface-hover hover:bg-surface-border border border-surface-border text-text-main rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0"
              title={t('students_reset_filters')}
            >
              {t('students_reset_filters')}
            </button>
          )}
        </div>
      </div>
      )}

      {/* DAILY FILTER FOR GROUPS */}
      {activeSegment === 'groups' && (
        <div className="relative">
          <select
            value={selectedGroupDay}
            onChange={(e) => setSelectedGroupDay(e.target.value)}
            className=" w-full bg-surface border border-surface-border text-text-main text-xs font-bold rounded-lg px-3 py-1.5 appearance-none focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary shadow-2xs cursor-pointer"
          >
            <option value="all">{t('students_all_days') || 'All Days'}</option>
            <option value="today">{t('students_today') || 'Today'} ({GERMAN_WEEKDAYS.find(w => w.dayNum === new Date().getDay())?.short})</option>
            {GERMAN_WEEKDAYS.map(w => (
              <option key={w.short} value={w.short}>
                {_t(w.full, w.full, w.full)}
              </option>
            ))}
          </select>
          <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none">
            <ChevronDown className="w-3.5 h-3.5 text-text-muted" />
          </div>
        </div>
      )}

      {/* MULTI-SELECT ACTION BAR */}
      {activeSegment === 'students' && selectedStudentIds.length > 0 && (
        <div className="bg-primary-soft dark:bg-primary-soft/40 border border-primary-border/60 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 shadow-sm animate-fade-in">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-primary text-white text-xs font-black flex items-center justify-center">
              {selectedStudentIds.length}
            </span>
            <span className="text-xs font-bold text-text-main">
              {_t(`تم تحديد ${selectedStudentIds.length} طالب`, `${selectedStudentIds.length} students selected`, `${selectedStudentIds.length} Schüler ausgewählt`)}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setIsBulkWhatsAppQueueOpen(true)}
              className=" px-3 py-1.5 bg-primary hover:bg-primary-hover text-white rounded-lg text-xs font-black shadow-xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
            >
              <Flame className="w-3.5 h-3.5 text-amber-300" />
              <span>{_t('طابور إرسال واتساب ⚡', 'WhatsApp Queue ⚡', 'WhatsApp-Warteschlange ⚡')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setBulkMoveTargetGroupId(activeGroups[0]?.id || ''); // P2-1: never default to an archived/deleted group
                setIsBulkMoveModalOpen(true);
              }}
              className=" px-3 py-1.5 bg-primary hover:bg-primary-hover text-white rounded-lg text-xs font-bold shadow-xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>{_t('نقل الطلاب المحددين إلى مجموعة', 'Move Selected to Group', 'In Gruppe verschieben')}</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                if (await inAppConfirm(_t(`هل أنت متأكد من حذف ${selectedStudentIds.length} طالب؟`, `Delete ${selectedStudentIds.length} selected students?`, `${selectedStudentIds.length} Schüler löschen?`))) {
                  deleteStudentsBulk(selectedStudentIds);
                  setSelectedStudentIds([]);
                }
              }}
              className=" px-3 py-1.5 bg-primary hover:bg-primary-hover text-white rounded-lg text-xs font-bold shadow-xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{_t('حذف المحددين', 'Delete Selected', 'Ausgewählte löschen')}</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedStudentIds([])}
              className=" px-2.5 py-1.5 bg-surface hover:bg-surface-hover text-text-muted hover:text-text-main rounded-lg text-xs font-bold border border-surface-border transition-all cursor-pointer"
            >
              {_t('إلغاء التحديد', 'Deselect All', 'Abbrechen')}
            </button>
          </div>
        </div>
      )}

      {/* STUDENTS LIST SEGMENT */}
      {activeSegment === 'students' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-2.5">
          {sortedStudents.length === 0 ? (
            <div className="bg-surface border border-surface-border rounded-lg p-4 text-center space-y-2">
              <p className="text-xs font-bold text-text-main">
                {t('auto_no_students_yet')}
              </p>
              <p className="text-[11px] text-text-muted">
                {t('auto_add_your_first_student_to_trac')}
              </p>
              <button
                type="button"
                onClick={() => setIsAddStudentModalOpen(true)}
                className=" mt-2 px-3 py-1.5 bg-primary hover:bg-primary-hover text-white font-bold text-xs rounded-lg shadow-xs transition-all inline-flex items-center gap-1.5 cursor-pointer active:scale-95 hover:shadow-lg hover:shadow-primary/30"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{t('students_add_student')}</span>
              </button>
            </div>
          ) : (
            paginatedStudents.map((student, idx) => {
              const studentGroup = groups.find(g => g.id === student.groupId);
              const cleanParentPhone = cleanPhoneNumberForTel(student.parentPhone);
              const isSelected = selectedStudentIds.includes(student.id);

              return (
                <div
                  key={`${student.id}_${idx}`}
                  className={`bg-surface border rounded-lg p-2 sm:p-2.5 shadow-2xs transition-all flex items-center justify-between gap-2.5 cursor-pointer group relative ${
                    isSelected ? 'border-primary bg-primary-soft/20 dark:border-primary' : 'border-surface-border/60 dark:border-surface-border'
                  } ${
                    activeMenuId === `student_${student.id}`
                      ? 'z-50'
                      : 'hover:shadow-xs active:scale-[0.99] active:bg-surface-hover z-0'
                  }`}
                  onClick={() => {
                    setSelectedStudent(student);
                    setSelectedStudentTab('overview');
                  }}
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    {/* Multi-select checkbox */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedStudentIds(prev => 
                          prev.includes(student.id) 
                            ? prev.filter(id => id !== student.id) 
                            : [...prev, student.id]
                        );
                      }}
                      className=" inline-flex items-center justify-center p-1 text-text-muted hover:text-primary transition-colors cursor-pointer shrink-0"
                      title={isSelected ? _t('إلغاء التحديد', 'Deselect', 'Abwählen') : _t('تحديد الطالب', 'Select student', 'Schüler auswählen')}
                    >
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-primary fill-primary/10" />
                      ) : (
                        <Square className="w-4 h-4 text-text-muted/60" />
                      )}
                    </button>

                    <AvatarImage
                      name={student.name}
                      className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg text-xs font-black border border-surface-border shrink-0"
                    />

                    <div className="min-w-0 space-y-1 flex-1">
                      {/* LINE 1: Name + Gender + Grade in ONE clean row */}
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <h3
                          onClick={(e) => {
                            e.stopPropagation();
                            if (studentGroup) {
                              setSelectedGroup(studentGroup);
                            } else {
                              setSelectedStudent(student);
                              setSelectedStudentTab('overview');
                            }
                          }}
                          dir="auto" className="text-xs sm:text-sm font-black text-text-main group-hover:text-primary transition-colors tracking-tight line-clamp-2 break-words text-start min-w-0 cursor-pointer hover:underline"
                          title={studentGroup ? _t('انقر لفتح مجموعة الطالب', 'Click to open student group', 'Klicken zum Öffnen der Gruppe') : _t('عرض ملف الطالب', 'View student profile', 'Schülerprofil anzeigen')}
                        >
                          {student.name}
                        </h3>

                        {/* Student Gender Badge - Visual non-interactive badge */}
                        {student.gender ? (
                          <span
                            className="inline-flex items-center justify-center p-0.5 shrink-0"
                            title={
                              student.gender === 'female'
                                ? _t('طالبة (بنت)', 'Female student (Girl)', 'Schülerin (Mädchen)')
                                : _t('طالب (ولد)', 'Male student (Boy)', 'Schüler (Junge)')
                            }
                          >
                            {student.gender === 'female' ? (
                              <Venus className="w-3.5 h-3.5 text-pink-500 stroke-[2.2]" />
                            ) : (
                              <Mars className="w-3.5 h-3.5 text-blue-500 stroke-[2.2]" />
                            )}
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center justify-center p-0.5 shrink-0 text-slate-400"
                            title={_t('جنس الطالب غير محدد', 'Gender not set', 'Geschlecht nicht festgelegt')}
                          >
                            <CircleHelp className="w-3.5 h-3.5 stroke-[1.8]" />
                          </span>
                        )}

                        {/* Grade Badge right next to name & gender */}
                        <span className="text-[9.5px] font-bold text-primary bg-primary-soft border border-primary-border/50 px-1.5 py-0.2 rounded shrink-0">
                          {student.grade}
                        </span>

                        {/* School Badge (2026-12-25): visible on the card
                            itself, only when recorded — never invented. */}
                        {(student.school || '').trim() && (
                          <span
                            dir="auto"
                            className="inline-flex items-center gap-1 text-[9.5px] font-bold text-text-main bg-surface-hover border border-surface-border px-1.5 py-0.2 rounded shrink-0"
                            title={_t('المدرسة', 'School', 'Schule')}
                          >
                            <School className="w-3 h-3 text-primary shrink-0" />
                            {(student.school || '').trim()}
                          </span>
                        )}

                        {/* Student Alternating Week Badge */}
                        {student.scheduleRecurrence === 'biweekly_a' && (
                          <span className="text-[9px] font-bold text-sky-600 dark:text-sky-400 bg-sky-500/10 border border-sky-500/30 px-1.5 py-0.2 rounded shrink-0">
                            🅰️ {_t('أسبوع أ', 'Week A', 'Woche A')}
                          </span>
                        )}
                        {student.scheduleRecurrence === 'biweekly_b' && (
                          <span className="text-[9px] font-bold text-purple-600 dark:text-purple-400 bg-purple-500/10 border border-purple-500/30 px-1.5 py-0.2 rounded shrink-0">
                            🅱️ {_t('أسبوع ب', 'Week B', 'Woche B')}
                          </span>
                        )}
                      </div>

                      {/* LINE 2: Group + Contacts */}
                      <div className="flex items-center gap-1.5 text-xs text-text-muted min-w-0 flex-wrap">
                        {studentGroup ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedGroup(studentGroup);
                            }}
                            dir="auto" className=" font-extrabold text-text-main hover:text-primary hover:underline bg-surface-hover border border-surface-border px-1.5 py-1 rounded text-[9px] break-words text-start min-w-0 cursor-pointer transition-colors"
                            title={_t('انقر لفتح قائمة وبيانات المجموعة', 'Click to open group details & profile', 'Klicken, um Gruppendetails zu öffnen')}
                          >
                            {studentGroup.name}
                          </button>
                        ) : (
                          <span dir="auto" className="font-extrabold text-text-main bg-surface-hover border border-surface-border px-1.5 py-1 rounded text-[9px] break-words text-start min-w-0">
                            Gruppe A1
                          </span>
                        )}
                        <span className="text-[10px] text-text-muted/70 inline-flex items-center gap-0.5 shrink-0">
                          • {isWhatsAppUsername(student.parentPhone) ? (
                            <span className="inline-flex items-center gap-0.5 font-bold text-primary font-mono">
                              <AtSign className="w-2.5 h-2.5" />
                              {formatContactDisplay(student.parentPhone)}
                            </span>
                          ) : (
                            <span className="font-semibold text-text-muted font-mono">{student.parentPhone}</span>
                          )}
                        </span>
                        {student.studentPhone && (
                          <span className="text-[10px] text-text-muted/70 hidden sm:inline-flex items-center gap-0.5 shrink-0">
                            • {isWhatsAppUsername(student.studentPhone) ? (
                              <span className="inline-flex items-center gap-0.5 font-bold text-primary font-mono">
                                <AtSign className="w-2.5 h-2.5" />
                                {formatContactDisplay(student.studentPhone)}
                              </span>
                            ) : (
                              <span className="font-semibold text-text-muted font-mono">{student.studentPhone}</span>
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Redesigned Student Actions Menu */}
                  <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <div className="relative">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveMenuId(activeMenuId === `student_${student.id}` ? null : `student_${student.id}`);
                        }}
                        className={` inline-flex items-center justify-center p-2 rounded-lg text-text-muted/70 hover:text-text-main transition-all hover:bg-surface-hover cursor-pointer ${
                          activeMenuId === `student_${student.id}` ? 'bg-surface-hover text-text-main' : ''
                        }`}
                        title={t('auto_options')}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>

                      {activeMenuId === `student_${student.id}` && (
                        <>
                          <div
                            className="fixed inset-0 z-40 bg-transparent"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveMenuId(null);
                            }}
                          />
                          
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute ltr:right-0 ltr:left-auto rtl:left-0 rtl:right-auto mt-1 w-52 max-h-[60dvh] overflow-y-auto overscroll-contain bg-surface border border-surface-border rounded-xl shadow-xl z-50 py-1.5 animate-scale-up text-left rtl:text-right"
                          >
                            {/* View Profile link */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedStudent(student);
                                setSelectedStudentTab('overview');
                                setActiveMenuId(null);
                              }}
                              className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                            >
                              <User className="w-4 h-4 text-primary" />
                              <span>{t('auto_view_profile')}</span>
                            </button>

                            {/* Move / Transfer Student to Another Group */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setStudentToMove(student);
                                setTargetGroupIdForMove(activeGroups.some(g => g.id === student.groupId) ? student.groupId : (student.groupId ? '' : (activeGroups[0]?.id || ''))); // P2-1
                                setActiveMenuId(null);
                              }}
                              className=" w-full px-4 py-2 text-xs font-bold text-primary hover:bg-primary-soft flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                            >
                              <ArrowRightLeft className="w-4 h-4 text-primary" />
                              <span>{_t('نقل إلى مجموعة / فصل آخر', 'Move to Another Group', 'In andere Gruppe verschieben')}</span>
                            </button>

                            {/* Attendance tracking */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedStudent(student);
                                setSelectedStudentTab('attendance');
                                setActiveMenuId(null);
                              }}
                              className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                            >
                              <FileText className="w-4 h-4 text-primary" />
                              <span>{t('auto_check_attendance')}</span>
                            </button>

                            {/* Scores & grades */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedStudent(student);
                                setSelectedStudentTab('scores');
                                setActiveMenuId(null);
                              }}
                              className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                            >
                              <Award className="w-4 h-4 text-primary" />
                              <span>{t('auto_scores_homework')}</span>
                            </button>

                            {/* Payments and finances */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedStudent(student);
                                setSelectedStudentTab('payments');
                                setActiveMenuId(null);
                              }}
                              className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                            >
                              <DollarSign className="w-4 h-4 text-primary" />
                              <span>{t('auto_payment_history')}</span>
                            </button>

                            {/* Lesson Recordings */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedStudent(student);
                                setSelectedStudentTab('recordings');
                                setActiveMenuId(null);
                              }}
                              className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                            >
                              <Video className="w-4 h-4 text-primary" />
                              <span>{_t('تسجيلات الحصص', 'Lesson Recordings', 'Aufnahmen')}</span>
                            </button>

                            <div className="border-t border-surface-border my-1.5" />

                            {/* Send WhatsApp message & Phone Call */}
                            {(() => {
                              const resolvedContact = resolveStudentWhatsAppContact(student);
                              const hasCallNumber = !!(student.parentPhone && !isWhatsAppUsername(student.parentPhone));

                              return (
                                <>
                                  {resolvedContact.hasContact && (
                                    <a
                                      href={buildWhatsAppUrl(resolvedContact.contact)}
                                      target={whatsAppLinkTarget(buildWhatsAppUrl(resolvedContact.contact))}
                                      rel="noreferrer"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveMenuId(null);
                                      }}
                                      className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                                    >
                                      <Send className="w-4 h-4 text-primary" />
                                      <span>
                                        {t('auto_send_whatsapp')}
                                        {resolvedContact.isUsername ? ` (@${cleanWhatsAppUsername(resolvedContact.contact)})` : ''}
                                      </span>
                                    </a>
                                  )}

                                  {/* Phone Call Parent (if phone number available) */}
                                  {hasCallNumber && (
                                    <a
                                      href={`tel:${student.parentPhone}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveMenuId(null);
                                      }}
                                      className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                                    >
                                      <Phone className="w-4 h-4 text-primary" />
                                      <span>{t('auto_call_phone')}</span>
                                    </a>
                                  )}
                                </>
                              );
                            })()}

                            <div className="border-t border-surface-border my-1.5" />

                            {/* Delete Student */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteTarget({
                                  type: 'student',
                                  id: student.id,
                                  name: student.name
                                });
                                setActiveMenuId(null);
                              }}
                              className=" w-full px-4 py-2 text-xs font-bold text-primary hover:bg-primary-soft flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                            >
                              <Trash2 className="w-4 h-4 text-primary" />
                              <span>{t('auto_delete_archive')}</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {sortedStudents.length > 0 && (
            <Pagination
              currentPage={safeStudentsPage}
              totalPages={totalStudentPages}
              totalItems={sortedStudents.length}
              pageSize={studentsPageSize}
              onPageChange={(page) => setStudentsPage(page)}
              onPageSizeChange={(size) => {
                setStudentsPageSize(size);
                setStudentsPage(1);
              }}
              pageSizeOptions={[12, 18, 30, 60]}
              itemName={t('daily_stats_students')}
              className="mt-3 col-span-full"
            />
          )}
        </div>
      )}

      {/* GROUPS LIST SEGMENT */}
      {activeSegment === 'groups' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-2.5">
          {filteredGroups.length === 0 ? (
            <div className="bg-surface border border-surface-border rounded-lg p-5 text-center space-y-2">
              <p className="text-sm font-bold text-text-main">
                {t('auto_no_groups_yet')}
              </p>
              <p className="text-xs text-text-muted">
                {t('auto_create_your_first_group_to_sta')}
              </p>
              <button
                type="button"
                onClick={() => setIsAddGroupModalOpen(true)}
                className=" mt-3 px-4 py-2 bg-primary hover:bg-primary-hover text-white font-bold text-xs rounded-xl shadow-xs transition-all inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t('students_add_group')}</span>
              </button>
            </div>
          ) : (
            paginatedGroups.map((group, idx) => {
            const count = groupStudentCountMap.get(group.id) || 0;
            const cycleInfo = getGroupCycleInfo(group, getFullLessonsSnapshot(), language);
            const isPerLessonGroup = Boolean(
              isGroupPerLesson(group) ||
              cycleInfo.isPerLesson
            );

            const perSessionPrice = group.pricePerSession 
              ? group.pricePerSession 
              : (group.monthlyPackagePrice && group.sessionCount && group.sessionCount > 1 
                  ? Math.round(group.monthlyPackagePrice / group.sessionCount) 
                  : (group.monthlyPackagePrice || 0));

            const packageSessionsCount = isPerLessonGroup ? 1 : ((group.sessionCount && group.sessionCount > 1) ? group.sessionCount : (cycleInfo.sessionCount || 4));
            const groupRecordingsCount = (lessons || []).filter(l => l.groupId === group.id && (l.recordingLink?.trim() || l.recordingLink2?.trim() || l.report?.recordingLink?.trim() || l.report?.recordingLink2?.trim())).length;

            return (
              <div
                key={`${group.id}_${idx}`}
                onClick={() => setSelectedGroup(group)}
                className={`bg-surface border border-surface-border rounded-lg p-2 sm:p-2.5 shadow-2xs transition-all flex items-center justify-between gap-2.5 cursor-pointer group relative ${
                  activeMenuId === `group_${group.id}`
                    ? 'z-50'
                    : 'hover:shadow-xs active:scale-[0.99] active:bg-surface-hover z-0'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center shrink-0 border transition-all bg-primary-soft border-primary-border text-primary">
                    {group.type === 'online' ? <Video className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <h3 dir="auto" title={group.name} className="text-xs sm:text-sm font-black text-text-main group-hover:text-primary transition-colors line-clamp-2 break-words text-start leading-tight">
                      {group.name}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-text-muted">
                      {group.grade && (
                        <span className="text-[9px] font-black text-primary bg-primary-soft border border-primary-border/50 px-1.5 py-0.2 rounded shrink-0">
                          {group.grade}
                        </span>
                      )}
                      <span className="font-extrabold text-text-main bg-surface-hover border border-surface-border px-1 py-0.2 rounded text-[9px] shrink-0">
                        {count} {t('daily_stats_students')}
                      </span>
                      {groupRecordingsCount > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedGroup(group);
                            setSelectedGroupInitialTab('recordings');
                          }}
                          className=" justify-center font-bold text-primary bg-primary-soft border border-primary-border px-2 py-0.2 rounded text-[9px] inline-flex items-center gap-1 cursor-pointer hover:bg-primary-soft/80 transition-all shrink-0"
                          title={_t('عرض تسجيلات المجموعة', 'View Group Recordings', 'Aufnahmen der Gruppe anzeigen')}
                        >
                          <Video className="w-2.5 h-2.5 text-primary" />
                          <span>{groupRecordingsCount} {_t('تسجيلات', 'Recs', 'Aufn.')}</span>
                        </button>
                      )}
                      <span className="font-bold text-primary bg-primary-soft border border-primary-border/30 px-1 py-0.2 rounded text-[9px] font-mono shrink-0">
                        {isPerLessonGroup
                          ? `${perSessionPrice} ${profile.currency} / ${_t('حصة', 'Session', 'Sitzung')}`
                          : `${group.monthlyPackagePrice} ${profile.currency} / ${packageSessionsCount} ${_t('حصص', 'Sessions', 'Sitzungen')}`}
                      </span>

                      <span className="text-[10px] font-bold text-primary shrink-0">
                        • {isPerLessonGroup
                            ? _t('محاسبة بالحصة', 'Per Session', 'Pro Sitzung')
                            : _t(`الحصة ${cycleInfo.currentSessionNumber} من ${cycleInfo.sessionCount}`, `Session ${cycleInfo.currentSessionNumber} of ${cycleInfo.sessionCount}`, `Sitzung ${cycleInfo.currentSessionNumber} von ${cycleInfo.sessionCount}`)}
                      </span>

                      <span dir="auto" className="text-text-muted/70 text-[10px] break-words text-start min-w-0" title={formatGroupScheduleDisplay(group, language)}>
                        • {formatGroupScheduleDisplay(group, language)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Redesigned Group Actions Menu */}
                <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveMenuId(activeMenuId === `group_${group.id}` ? null : `group_${group.id}`);
                      }}
                      className={` inline-flex items-center justify-center p-2 rounded-lg text-text-muted/70 hover:text-text-main transition-all hover:bg-surface-hover cursor-pointer ${
                        activeMenuId === `group_${group.id}` ? 'bg-surface-hover text-text-main' : ''
                      }`}
                      title={t('auto_options')}
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {activeMenuId === `group_${group.id}` && (
                      <>
                        <div
                          className="fixed inset-0 z-40 bg-transparent"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuId(null);
                          }}
                        />
                        
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute ltr:right-0 ltr:left-auto rtl:left-0 rtl:right-auto mt-1 w-48 max-h-[60dvh] overflow-y-auto overscroll-contain bg-surface border border-surface-border rounded-xl shadow-xl z-50 py-1.5 animate-scale-up text-left rtl:text-right"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedGroup(group);
                              setSelectedGroupInitialTab('details');
                              setActiveMenuId(null);
                            }}
                            className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                          >
                            <User className="w-4 h-4 text-primary" />
                            <span>{t('auto_view_details')}</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedGroup(group);
                              setSelectedGroupInitialTab('recordings');
                              setActiveMenuId(null);
                            }}
                            className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                          >
                            <Video className="w-4 h-4 text-primary" />
                            <span>{_t('تسجيلات الحصص', 'Lesson Recordings', 'Aufnahmen')} ({groupRecordingsCount})</span>
                          </button>

                          <div className="border-t border-surface-border my-1.5" />

                          {/* Clear / Delete All Students in Group */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setGroupToClearStudents(group);
                              setActiveMenuId(null);
                            }}
                            className=" w-full px-4 py-2 text-xs font-bold text-primary hover:bg-primary-soft flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                          >
                            <UserX className="w-4 h-4 text-primary" />
                            <span>{_t('مسح طلاب المجموعة', 'Delete Group Students', 'Schüler der Gruppe löschen')} ({count})</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget({
                                  type: 'group',
                                  id: group.id,
                                  name: group.name
                              });
                              setActiveMenuId(null);
                            }}
                            className=" w-full px-4 py-2 text-xs font-bold text-primary hover:bg-primary-soft flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                          >
                            <Trash2 className="w-4 h-4 text-primary" />
                            <span>{t('auto_delete_archive')}</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          }))}

          {filteredGroups.length > 0 && (
            <Pagination
              currentPage={safeGroupsPage}
              totalPages={totalGroupPages}
              totalItems={filteredGroups.length}
              pageSize={groupsPageSize}
              onPageChange={(page) => setGroupsPage(page)}
              onPageSizeChange={(size) => {
                setGroupsPageSize(size);
                setGroupsPage(1);
              }}
              pageSizeOptions={[9, 15, 24, 48]}
              itemName={t('daily_stats_groups')}
              className="mt-3 col-span-full"
            />
          )}
        </div>
      )}

      {/* SUMMARY SEGMENT - ULTRA COMPACT & ELEGANT */}
      {activeSegment === 'summary' && (
        <div className="space-y-2 sm:space-y-2.5 animate-fade-in text-xs select-none">
          {/* 3 Unified Visual Ratio Bars inside a single sleek widget */}
          <div className="p-2.5 rounded-2xl bg-surface border border-surface-border shadow-2xs divide-y divide-surface-border/60 space-y-2.5">
            {/* 1. Groups vs Private Visual Bar */}
            <div className="pt-0.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-primary flex items-center gap-1">
                  <span>🏫</span>
                  <span>{_t('مجموعات:', 'Groups:', 'Gruppen:')} {studentSummary.inGroups}</span>
                  <span className="text-[9.5px] font-normal font-mono opacity-80">({studentSummary.inGroupsPct}%)</span>
                </span>
                <span className="text-text-muted flex items-center gap-1">
                  <span className="text-[9.5px] font-normal font-mono opacity-80">({studentSummary.individualPct}%)</span>
                  <span>{_t('فردي (برايفت):', 'Private:', 'Privat:')} {studentSummary.individual}</span>
                  <span>👤</span>
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-border overflow-hidden flex">
                <div
                  style={{ width: `${studentSummary.inGroupsPct}%` }}
                  className="bg-primary transition-all duration-300"
                  title={`مجموعات: ${studentSummary.inGroupsPct}%`}
                />
                <div
                  style={{ width: `${studentSummary.individualPct}%` }}
                  className="bg-primary/25 transition-all duration-300"
                  title={`فردي (برايفت): ${studentSummary.individualPct}%`}
                />
              </div>
            </div>

            {/* 2. Online vs Offline Visual Bar */}
            <div className="pt-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-primary flex items-center gap-1">
                  <Video className="w-3 h-3" />
                  <span>{_t('أونلاين:', 'Online:', 'Online:')} {studentSummary.onlineCount}</span>
                  <span className="text-[9.5px] font-normal font-mono opacity-80">({studentSummary.onlinePct}%)</span>
                </span>
                <span className="text-text-muted flex items-center gap-1">
                  <span className="text-[9.5px] font-normal font-mono opacity-80">({studentSummary.offlinePct}%)</span>
                  <span>{_t('حضوري:', 'In-Person:', 'Vor Ort:')} {studentSummary.offlineCount}</span>
                  <MapPin className="w-3 h-3" />
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-border overflow-hidden flex">
                <div
                  style={{ width: `${studentSummary.onlinePct}%` }}
                  className="bg-primary transition-all duration-300"
                  title={`أونلاين: ${studentSummary.onlinePct}%`}
                />
                <div
                  style={{ width: `${studentSummary.offlinePct}%` }}
                  className="bg-primary/25 transition-all duration-300"
                  title={`حضوري: ${studentSummary.offlinePct}%`}
                />
              </div>
            </div>

            {/* 3. Gender Ratio Visual Bar */}
            <div className="pt-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-primary flex items-center gap-1">
                  <span>👦</span>
                  <span>{_t('بنين:', 'Boys:', 'Jungen:')} {studentSummary.boysCount}</span>
                  <span className="text-[9.5px] font-normal font-mono opacity-80">({studentSummary.boysPct}%)</span>
                </span>
                <span className="text-text-muted flex items-center gap-1">
                  <span className="text-[9.5px] font-normal font-mono opacity-80">({studentSummary.girlsPct}%)</span>
                  <span>{_t('بنات:', 'Girls:', 'Mädchen:')} {studentSummary.girlsCount}</span>
                  <span>👧</span>
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-border overflow-hidden flex">
                <div
                  style={{ width: `${studentSummary.boysPct}%` }}
                  className="bg-primary transition-all duration-300"
                  title={`بنين: ${studentSummary.boysPct}%`}
                />
                <div
                  style={{ width: `${studentSummary.girlsPct}%` }}
                  className="bg-primary/25 transition-all duration-300"
                  title={`بنات: ${studentSummary.girlsPct}%`}
                />
              </div>
            </div>
          </div>

          {/* Grade Breakdown (كام واحد في كام جريد + تفاصيل الأونلاين والأوفلاين) */}
          <div className="p-2 rounded-xl bg-surface border border-surface-border shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black text-text-main flex items-center gap-1.5 min-w-0">
                <GraduationCap className="w-4 h-4 text-primary shrink-0" />
                <span>{_t('توزيع الطلاب حسب المراحل والصفوف الدراسية', 'Distribution by Grade', 'Verteilung nach Klassen')}</span>
              </h3>
              <span className="text-[10px] font-bold text-text-muted bg-surface-hover px-2 py-0.5 rounded-md border border-surface-border whitespace-nowrap shrink-0">
                {studentSummary.sortedGrades.length} {_t('صفوف / مستويات', 'grades/levels', 'Stufen')}
              </span>
            </div>

            {studentSummary.sortedGrades.length === 0 ? (
              <p className="text-center py-4 text-xs text-text-muted">
                {_t('لا يوجد طلاب مسجلون حالياً', 'No students registered yet', 'Keine Schüler registriert')}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
                {studentSummary.sortedGrades.map(([gradeName, gStat]) => {
                  const pct = studentSummary.totalActive > 0 ? Math.round((gStat.total / studentSummary.totalActive) * 100) : 0;
                  return (
                    <div
                      key={gradeName}
                      onClick={() => {
                        setSelectedGrade(gradeName);
                        setActiveSegment('students');
                      }}
                      className=" p-2 rounded-xl bg-surface-hover/60 hover:bg-surface-hover border border-surface-border/70 transition-all cursor-pointer flex flex-col gap-1.5 group active:scale-[0.99]"
                      title={_t(`انقر لعرض طلاب ${gradeName}`, `Click to view students in ${gradeName}`, `Klicken, um Schüler anzuzeigen`)}
                    >
                      <div className="flex items-center justify-between gap-1 text-xs">
                        <span className="font-black text-text-main group-hover:text-primary transition-colors truncate">
                          {gradeName}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary font-black text-[10px] font-mono">
                            {gStat.total} {_t('طالب', 'students', 'Schüler')}
                          </span>
                        </div>
                      </div>

                      {/* Sub-breakdown (Gender & Mode) */}
                      <div className="flex items-center justify-between text-[10px] text-text-muted font-bold font-mono">
                        <span className="flex items-center gap-1">
                          <span className="text-text-main">👦 {gStat.boys}</span>
                          <span>•</span>
                          <span className="text-text-muted">👧 {gStat.girls}</span>
                        </span>
                        <span className="flex items-center gap-1">
                          <span className="text-primary">🌐 {gStat.online}</span>
                          <span>•</span>
                          <span className="text-text-muted">📍 {gStat.offline}</span>
                        </span>
                      </div>

                      {/* Mini Percentage Bar */}
                      <div className="w-full h-1.5 rounded-full bg-surface-border overflow-hidden flex">
                        <div
                          style={{ width: `${pct}%` }}
                          className="bg-primary rounded-full transition-all duration-300"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* School Breakdown (توزيع الطلاب حسب المدارس — زي كارت الصفوف) */}
          <div className="p-2 rounded-xl bg-surface border border-surface-border shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black text-text-main flex items-center gap-1.5 min-w-0">
                <School className="w-4 h-4 text-primary shrink-0" />
                <span>{_t('توزيع الطلاب حسب المدارس', 'Distribution by School', 'Verteilung nach Schulen')}</span>
              </h3>
              <span className="text-[10px] font-bold text-text-muted bg-surface-hover px-2 py-0.5 rounded-md border border-surface-border whitespace-nowrap shrink-0">
                {studentSummary.sortedSchools.filter(([name]) => name !== '').length} {_t('مدارس', 'schools', 'Schulen')}
              </span>
            </div>

            {studentSummary.sortedSchools.length === 0 ? (
              <p className="text-center py-4 text-xs text-text-muted">
                {_t('لا يوجد طلاب مسجلون حالياً', 'No students registered yet', 'Keine Schüler registriert')}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
                {studentSummary.sortedSchools.map(([schoolName, sStat]) => {
                  const pct = studentSummary.totalActive > 0 ? Math.round((sStat.total / studentSummary.totalActive) * 100) : 0;
                  const label = schoolName || _t('بدون مدرسة مسجلة', 'No School Recorded', 'Ohne Schule');
                  return (
                    <div
                      key={schoolName || '__none__'}
                      onClick={() => {
                        setSelectedSchool(schoolName || '__none__');
                        setActiveSegment('students');
                      }}
                      className=" p-2 rounded-xl bg-surface-hover/60 hover:bg-surface-hover border border-surface-border/70 transition-all cursor-pointer flex flex-col gap-1.5 group active:scale-[0.99]"
                      title={_t(`انقر لعرض طلاب ${label}`, `Click to view students in ${label}`, `Klicken, um Schüler anzuzeigen`)}
                    >
                      <div className="flex items-center justify-between gap-1 text-xs">
                        <span className="font-black text-text-main group-hover:text-primary transition-colors truncate">
                          {label}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary font-black text-[10px] font-mono">
                            {sStat.total} {_t('طالب', 'students', 'Schüler')}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-text-muted font-bold font-mono">
                        <span className="flex items-center gap-1">
                          <span className="text-text-main">👦 {sStat.boys}</span>
                          <span>•</span>
                          <span className="text-text-muted">👧 {sStat.girls}</span>
                        </span>
                        <span className="flex items-center gap-1">
                          <span className="text-primary">🌐 {sStat.online}</span>
                          <span>•</span>
                          <span className="text-text-muted">📍 {sStat.offline}</span>
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-surface-border overflow-hidden flex">
                        <div
                          style={{ width: `${pct}%` }}
                          className="bg-primary rounded-full transition-all duration-300"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Quick Footer Stats & Gender Classification Shortcut */}
          <div className="p-2 rounded-xl bg-surface border border-surface-border flex items-center justify-between text-[10.5px] text-text-muted">
            <span className="flex items-center gap-1 font-bold">
              <span>📁 {_t('المؤرشفين:', 'Archived:', 'Archiviert:')}</span>
              <span className="font-mono text-text-main font-black">{studentSummary.archivedTotal}</span>
            </span>

            <button
              type="button"
              onClick={() => setIsGenderAssignModalOpen(true)}
              className=" text-primary hover:underline font-bold text-[10.5px] flex items-center gap-1 cursor-pointer"
            >
              <span>👦👧</span>
              <span>{_t('تعديل تصنيف الجنس', 'Manage Gender Classification', 'Geschlecht verwalten')}</span>
            </button>
          </div>
        </div>
      )}

      {/* ARCHIVE SEGMENT */}
      {activeSegment === 'archive' && (
        <div className="space-y-4">
          <div className="bg-primary-soft border border-primary-border rounded-lg p-3.5 text-xs text-primary flex items-center gap-2.5">
            <Archive className="w-5 h-5 shrink-0 text-primary" />
            <span>
              {t('students_archive_info')}
            </span>
          </div>

          {/* Archived Students Subsection */}
          <div className="space-y-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-text-muted flex items-center justify-between">
              <span>{t('students_archived_students_title')} ({archivedStudents.length})</span>
            </h3>

            {filteredArchivedStudents.length === 0 ? (
              <div className="bg-surface border border-surface-border rounded-lg p-4 text-center text-xs text-text-muted/70">
                {t('students_no_archived_students')}
              </div>
            ) : (
              <>
                {paginatedArchivedStudents.map((student) => (
                  <div
                    key={student.id}
                    className="bg-surface border border-surface-border rounded-lg p-3.5 flex items-center justify-between gap-3 opacity-80 hover:opacity-100 transition-all"
                  >
                    <div className="flex items-center gap-3">
                      <AvatarImage
                        name={student.name}
                        className="w-10 h-10 rounded-xl font-black text-xs opacity-70"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-xs font-bold text-text-main line-through">
                            {student.name}
                          </h4>
                          <span className="text-[9px] font-bold text-primary bg-primary-soft px-1.5 py-0.5 rounded">
                            {t('students_archived')}
                          </span>
                        </div>
                        <p className="text-[10px] text-text-muted/70">
                          {t('students_parent_phone_label')}: {student.parentName}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRestoreStudent(student)}
                        className=" px-2.5 py-1.5 bg-primary-soft hover:bg-primary-soft/80 text-primary rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                        title={t('students_restore')}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{t('students_restore')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setDeleteTarget({
                            type: 'student',
                            id: student.id,
                            name: student.name
                          });
                        }}
                        className=" inline-flex items-center justify-center p-1.5 bg-primary-soft hover:bg-primary-soft/80 text-primary rounded-xl transition-all cursor-pointer"
                        title={t('delete')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}

                {filteredArchivedStudents.length > 0 && (
                  <Pagination
                    currentPage={safeArchivedStudentsPage}
                    totalPages={totalArchivedStudentPages}
                    totalItems={filteredArchivedStudents.length}
                    pageSize={archivedStudentsPageSize}
                    onPageChange={(page) => setArchivedStudentsPage(page)}
                    onPageSizeChange={(size) => {
                      setArchivedStudentsPageSize(size);
                      setArchivedStudentsPage(1);
                    }}
                    pageSizeOptions={[10, 15, 25, 50]}
                    itemName={t('daily_stats_students')}
                    className="mt-2"
                  />
                )}
              </>
            )}
          </div>

          {/* Archived Groups Subsection */}
          <div className="space-y-2 pt-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-text-muted flex items-center justify-between">
              <span>{t('students_archived_groups_title')} ({archivedGroups.length})</span>
            </h3>

            {filteredArchivedGroups.length === 0 ? (
              <div className="bg-surface border border-surface-border rounded-lg p-4 text-center text-xs text-text-muted/70">
                {t('students_no_archived_groups')}
              </div>
            ) : (
              filteredArchivedGroups.map((group) => (
                <div
                  key={group.id}
                  className="bg-surface border border-surface-border rounded-lg p-3.5 flex items-center justify-between gap-3 opacity-80 hover:opacity-100 transition-all"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-bold text-text-main line-through">
                        {group.name}
                      </h4>
                      <span className="text-[9px] font-bold text-primary bg-primary-soft px-1.5 py-0.5 rounded">
                        {t('students_archived')}
                      </span>
                    </div>
                    <p className="text-[10px] text-text-muted/70">
                      Grade: {group.grade}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleRestoreGroup(group)}
                      className=" px-2.5 py-1.5 bg-primary-soft hover:bg-primary-soft/80 text-primary rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                      title={t('students_restore')}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t('students_restore')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDeleteTarget({
                          type: 'group',
                          id: group.id,
                          name: group.name
                        });
                      }}
                      className=" inline-flex items-center justify-center p-1.5 bg-primary-soft hover:bg-primary-soft/80 text-primary rounded-xl transition-all cursor-pointer"
                      title={t('delete')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Profile Modals */}
      {selectedStudent && (
        <StudentProfileModal
          student={selectedStudent}
          initialTab={selectedStudentTab}
          onClose={() => setSelectedStudent(null)}
        />
      )}

      {selectedGroup && (
        <GroupProfileModal
          group={selectedGroup}
          initialTab={selectedGroupInitialTab}
          onClose={() => {
            setSelectedGroup(null);
            setSelectedGroupInitialTab('details');
          }}
        />
      )}

      {/* AI Import Group + Students Modal */}
      <AiImportModal
        isOpen={isAiImportModalOpen}
        onClose={() => setIsAiImportModalOpen(false)}
        onSelectGroup={(g) => setSelectedGroup(g)}
      />

      {/* Custom Delete & Archive Confirmation Modal */}
      {deleteTarget && (
        <DeleteConfirmModal
          isOpen={!!deleteTarget}
          itemType={deleteTarget.type}
          itemName={deleteTarget.name}
          alreadyArchived={deleteTarget.type === 'student'
            ? students.find(s => s.id === deleteTarget.id)?.status === 'archived'
            : groups.find(g => g.id === deleteTarget.id)?.status === 'archived'}
          recordsSummary={
            deleteTarget.type === 'student'
              ? {
                  lessonsCount: lessons.filter(l => l.studentId ? l.studentId === deleteTarget.id : l.studentName === deleteTarget.name).length,
                  paymentsCount: payments.filter(p => p.studentId ? p.studentId === deleteTarget.id : p.studentName === deleteTarget.name).length,
                  attendanceCount: lessons.filter(l => (l.studentId ? l.studentId === deleteTarget.id : l.studentName === deleteTarget.name) && l.report?.attendanceStatus).length,
                }
              : {
                  studentsCount: groupStudentCountMap.get(deleteTarget.id) || 0,
                  lessonsCount: lessons.filter(l => l.groupId === deleteTarget.id).length,
                  paymentsCount: payments.filter(p => p.groupId === deleteTarget.id).length,
                  attendanceCount: lessons.filter(l => l.groupId === deleteTarget.id && l.report?.attendanceStatus).length,
                }
          }
          onConfirmDelete={() => {
            if (deleteTarget.type === 'student') {
              deleteStudent(deleteTarget.id);
            } else {
              deleteGroup(deleteTarget.id);
            }
            setDeleteTarget(null);
          }}
          onConfirmArchive={() => {
            if (deleteTarget.type === 'student') {
              archiveStudent(deleteTarget.id);
            } else {
              archiveGroup(deleteTarget.id);
            }
            setDeleteTarget(null);
          }}
          onConfirmCascadeDelete={deleteTarget.type === 'group' ? () => {
            setCascadeTarget({ id: deleteTarget.id, name: deleteTarget.name });
            setDeleteTarget(null);
          } : undefined}
          onClose={() => setDeleteTarget(null)}
        />
      )}

      {/* Cascade Delete Group Modal */}
      {cascadeTarget && (
        <CascadeDeleteGroupModal
          isOpen={true}
          groupId={cascadeTarget.id}
          groupName={cascadeTarget.name}
          onClose={() => setCascadeTarget(null)}
          onSuccess={() => {
            if (selectedGroup?.id === cascadeTarget.id) setSelectedGroup(null);
            if (selectedStudent?.groupId === cascadeTarget.id) setSelectedStudent(null);
            setCascadeTarget(null);
            setDeleteTarget(null);
          }}
        />
      )}

      {/* Quick Gender Assign Modal */}
      <QuickGenderAssignModal
        isOpen={isGenderAssignModalOpen}
        onClose={() => setIsGenderAssignModalOpen(false)}
      />

      {/* SINGLE STUDENT MOVE MODAL */}
      {studentToMove && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="bg-surface border border-surface-border rounded-2xl max-w-md w-full p-4 sm:p-5 shadow-2xl space-y-4 animate-scale-up">
            <div className="flex items-center justify-between pb-3 border-b border-surface-border">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center border border-primary-border">
                  <ArrowRightLeft className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-text-main">
                    {_t('نقل الطالب إلى مجموعة / فصل آخر', 'Move Student to Another Group', 'Schüler verschieben')}
                  </h3>
                  <p className="text-xs text-text-muted">
                    {studentToMove.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStudentToMove(null)}
                className=" inline-flex items-center justify-center p-1 text-text-muted hover:text-text-main rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-text-main mb-1.5">
                  {_t('اختر المجموعة / الفصل الجديد:', 'Select Target Group:', 'Zielgruppe wählen:')}
                </label>
                <select
                  value={targetGroupIdForMove}
                  onChange={(e) => setTargetGroupIdForMove(e.target.value)}
                  className=" w-full px-3 py-2.5 bg-surface border border-surface-border rounded-xl text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
                >
                  <option value="">{_t('-- بدون مجموعة --', '-- No Group --', '-- Keine Gruppe --')}</option>
                  {activeGroups.map(g => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.level}) - {groupStudentCountMap.get(g.id) || 0} {_t('طلاب', 'students', 'Schüler')}
                    </option>
                  ))}
                </select>
              </div>

              {studentToMove.groupId && (
                <div className="text-[11px] text-text-muted bg-surface-hover p-2.5 rounded-lg border border-surface-border flex items-center gap-2">
                  <span className="font-bold">{_t('المجموعة الحالية:', 'Current Group:', 'Aktuelle Gruppe:')}</span>
                  <span className="text-text-main font-bold">
                    {groups.find(g => g.id === studentToMove.groupId)?.name || studentToMove.groupId}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-border">
              <button
                type="button"
                onClick={() => setStudentToMove(null)}
                className=" px-3.5 py-2 text-xs font-bold text-text-muted hover:text-text-main rounded-xl border border-surface-border hover:bg-surface-hover transition-colors cursor-pointer"
              >
                {_t('إلغاء', 'Cancel', 'Abbrechen')}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (moveStudent(studentToMove.id, targetGroupIdForMove || '')) setStudentToMove(null); // S8-78; refusal keeps modal open
                }}
                className=" px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-sm flex items-center gap-1.5 transition-transform active:scale-95 cursor-pointer"
              >
                <ArrowRightLeft className="w-4 h-4" />
                <span>{_t('تأكيد النقل', 'Confirm Move', 'Verschieben bestätigen')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BULK MOVE STUDENTS MODAL */}
      {isBulkMoveModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="bg-surface border border-surface-border rounded-2xl max-w-md w-full p-4 sm:p-5 shadow-2xl space-y-4 animate-scale-up">
            <div className="flex items-center justify-between pb-3 border-b border-surface-border">
              <div className="flex items-center gap-2.5">
                <ArrowRightLeft className="w-6 h-6 text-primary shrink-0" />
                <div>
                  <h3 className="text-sm font-black text-text-main">
                    {_t('نقل الطلاب المحددين جماعياً', 'Bulk Move Selected Students', 'Ausgewählte Schüler verschieben')}
                  </h3>
                  <p className="text-xs text-text-muted">
                    {_t(`سيتم نقل ${selectedStudentIds.length} طالب دفعة واحدة`, `Moving ${selectedStudentIds.length} students at once`, `${selectedStudentIds.length} Schüler werden verschoben`)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkMoveModalOpen(false)}
                className=" inline-flex items-center justify-center p-1 text-text-muted hover:text-text-main rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-text-main mb-1.5">
                  {_t('اختر المجموعة / الفصل الجديد للطلاب:', 'Select Target Group for Students:', 'Zielgruppe für Schüler wählen:')}
                </label>
                <select
                  value={bulkMoveTargetGroupId}
                  onChange={(e) => setBulkMoveTargetGroupId(e.target.value)}
                  className=" w-full px-3 py-2.5 bg-surface border border-surface-border rounded-xl text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
                >
                  <option value="">{_t('-- بدون مجموعة --', '-- No Group --', '-- Keine Gruppe --')}</option>
                  {activeGroups.map(g => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.level}) - {groupStudentCountMap.get(g.id) || 0} {_t('طلاب', 'students', 'Schüler')}
                    </option>
                  ))}
                </select>
              </div>

              <div className="max-h-36 overflow-y-auto bg-surface-hover/50 p-2 rounded-lg border border-surface-border space-y-1">
                {selectedStudentIds.map(id => {
                  const st = students.find(s => s.id === id);
                  return (
                    <div key={id} className="text-xs font-bold text-text-main flex items-center justify-between">
                      <span>{st?.name || id}</span>
                      <span className="text-[10px] text-text-muted font-normal">
                        {groups.find(g => g.id === st?.groupId)?.name || _t('بدون مجموعة', 'No group', 'Keine')}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-border">
              <button
                type="button"
                onClick={() => setIsBulkMoveModalOpen(false)}
                className=" px-3.5 py-2 text-xs font-bold text-text-muted hover:text-text-main rounded-xl border border-surface-border hover:bg-surface-hover transition-colors cursor-pointer"
              >
                {_t('إلغاء', 'Cancel', 'Abbrechen')}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (moveStudentsBulk(selectedStudentIds, bulkMoveTargetGroupId || '')) { // S8-78; refusal keeps selection/modal
                    setSelectedStudentIds([]);
                    setIsBulkMoveModalOpen(false);
                  }
                }}
                className=" px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-sm flex items-center gap-1.5 transition-transform active:scale-95 cursor-pointer"
              >
                <ArrowRightLeft className="w-4 h-4" />
                <span>{_t(`نقل (${selectedStudentIds.length}) طالب`, `Move (${selectedStudentIds.length}) students`, `(${selectedStudentIds.length}) Schüler verschieben`)}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CLEAR GROUP STUDENTS CONFIRMATION MODAL */}
      {groupToClearStudents && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="bg-surface border border-surface-border rounded-2xl max-w-md w-full p-4 sm:p-5 shadow-2xl space-y-4 animate-scale-up">
            <div className="flex items-center justify-between pb-3 border-b border-surface-border">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center border border-primary-border">
                  <UserX className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-text-main">
                    {_t('مسح طلاب المجموعة / الفصل', 'Clear Group Students', 'Gruppenschüler löschen')}
                  </h3>
                  <p className="text-xs text-text-muted">
                    {groupToClearStudents.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGroupToClearStudents(null)}
                className=" inline-flex items-center justify-center p-1 text-text-muted hover:text-text-main rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-surface border border-surface-border rounded-xl space-y-2 text-xs">
              <div className="font-bold text-text-main flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0 text-primary" />
                <span>
                  {_t(
                    `هل أنت متأكد من حذف جميع طلاب فصل (${groupToClearStudents.name})؟`,
                    `Are you sure you want to delete all students in (${groupToClearStudents.name})?`,
                    `Möchten Sie wirklich alle Schüler in (${groupToClearStudents.name}) löschen?`
                  )}
                </span>
              </div>
              <p className="text-text-muted text-[11px] leading-relaxed">
                {_t(
                  `سيتم حذف (${groupStudentCountMap.get(groupToClearStudents.id) || 0}) طالب ونقلهم إلى المحذوفات مؤخراً ليمكن استرجاعهم عند الحاجة. لن يتم حذف المجموعة نفسها.`,
                  `(${groupStudentCountMap.get(groupToClearStudents.id) || 0}) students will be deleted and kept in Recently Deleted for recovery. The group itself will remain intact.`,
                  `(${groupStudentCountMap.get(groupToClearStudents.id) || 0}) Schüler werden gelöscht und in den Papierkorb verschoben.`
                )}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-border">
              <button
                type="button"
                onClick={() => setGroupToClearStudents(null)}
                className=" px-3.5 py-2 text-xs font-bold text-text-muted hover:text-text-main rounded-xl border border-surface-border hover:bg-surface-hover transition-colors cursor-pointer"
              >
                {_t('إلغاء', 'Cancel', 'Abbrechen')}
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteStudentsByGroup(groupToClearStudents.id);
                  setGroupToClearStudents(null);
                }}
                className=" px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-sm flex items-center gap-1.5 transition-transform active:scale-95 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{_t('تأكيد مسح الطلاب', 'Confirm Delete Students', 'Schüler löschen')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Gender Assign Modal */}
      <QuickGenderAssignModal
        isOpen={isGenderAssignModalOpen}
        onClose={() => setIsGenderAssignModalOpen(false)}
      />

      {/* Student Phone & Contacts Sync Modal */}
      <StudentPhoneSyncModal
        isOpen={isStudentPhoneSyncModalOpen}
        onClose={() => setIsStudentPhoneSyncModalOpen(false)}
      />

      {/* Smart Google Contacts Cleanup & Unification Modal */}
      {isContactsModalOpen && (
        <ContactsUnificationModal onClose={() => setIsContactsModalOpen(false)} />
      )}

      {/* Bulk Certificate Issuance Modal */}
      {isBulkCertificatesModalOpen && (
        <BulkCertificateModal onClose={() => setIsBulkCertificatesModalOpen(false)} />
      )}

      {/* Group Analytics & Reports Modal */}
      {isGroupAnalyticsModalOpen && (
        <GroupAnalyticsModal onClose={() => setIsGroupAnalyticsModalOpen(false)} />
      )}

      {/* Random Student Picker Roulette Modal */}
      <RandomStudentPickerModal
        isOpen={isRandomPickerModalOpen}
        onClose={() => setIsRandomPickerModalOpen(false)}
        students={students}
        groups={groups}
      />

      {/* WhatsApp Dispatch Queue Modal (Filtered Students) */}
      {isWhatsAppQueueOpen && (
        <WhatsAppDispatchQueueModal
          isOpen={isWhatsAppQueueOpen}
          onClose={() => setIsWhatsAppQueueOpen(false)}
          initialStudents={sortedStudents}
          title={selectedGroup ? selectedGroup.name : _t('طلاب اللغة الألمانية', 'German Students', 'Deutsch-Schüler')}
        />
      )}

      {/* WhatsApp Dispatch Queue Modal (Bulk Selected Students) */}
      {isBulkWhatsAppQueueOpen && (
        <WhatsAppDispatchQueueModal
          isOpen={isBulkWhatsAppQueueOpen}
          onClose={() => setIsBulkWhatsAppQueueOpen(false)}
          initialStudents={activeStudents.filter(s => selectedStudentIds.includes(s.id))}
          title={_t(`الطلاب المحددين (${selectedStudentIds.length})`, `Selected Students (${selectedStudentIds.length})`, `Ausgewählte Schüler (${selectedStudentIds.length})`)}
        />
      )}
    </div>
  );
};
