import React, { useState, useEffect, useRef } from 'react';
import { DrillInPageShell } from '../shared/components/DrillInPageShell';
import { escapeBelongsToOverlayOverPage } from '../shared/backNavigation';
import { useApp } from '../context/AppContext';
import { Student, GradeLevel, CertificateRecord, ScheduleRecurrence, PaymentDueTiming } from '../types';
import { resolvePaymentDueTiming } from '../shared/paymentDueTiming';
import { SERIES_LIST } from '../shared/seriesMeta';
import { COURSE_LEVELS, SCHOOL_GRADES } from '../data/initialData';
import { getStudentCyclePricing } from '../utils/paymentUtils';
import { isLessonInStudentCycleWeek } from '../utils/scheduleUtils';
import { isLessonEffectivelyPaidForStudent, compareLessonsChronologically, filterSelectableGroups, isSelectableGroup, getLessonCycleDisplay } from '../utils/lessonUtils';
import { buildWhatsAppUrl, whatsAppLinkTarget, openWhatsAppUrl, isWhatsAppUsername, cleanWhatsAppUsername, formatContactDisplay, resolveStudentWhatsAppContact, cleanPhoneNumberForTel } from '../utils/phoneUtils';
import { CARTOON_AVATARS, DEFAULT_OFFLINE_AVATAR } from '../data/avatarPresets';
import { AvatarImage } from './AvatarImage';
import { 
  X, Phone, Send, FileText, Upload, Trash2, Calendar, Award, DollarSign, 
  BookOpen, CheckCircle2, AlertCircle, Download, FileCheck, User, Edit3, Save, Check, Sparkles,
  RefreshCw, Shield, Lock, MoreHorizontal, MessageSquare, Info, Star, GraduationCap, Users, Plus, Eye, Share2,
  AtSign, Video, ExternalLink, Loader2, Copy, Play, Repeat, RotateCcw, Link2, ShieldCheck, MessageCircle
} from 'lucide-react';
import { auth, getVercelPublicDomain } from '../shared/firebaseCloudSync';
import {
  buildParentPortalLink,
  createParentPortalToken,
  getLocalParentPortalToken,
  getParentPortalTokenDocStrict,
  isParentPortalPartialError,
  refreshLocalParentPortalTokensFromFirestore,
  regenerateParentPortalToken,
  removeLocalParentPortalToken,
  revokeParentPortalToken
} from '../shared/parentPortalService';
import { isLivePortalTokenDocForStudent } from '../shared/parentPortalToken';
import { publishParentPortalSnapshotForStudentNow } from '../services/parentPortalSnapshotPublisher';
import { requestPortalRepublish } from '../shared/portalPublishEvents';
import { DeleteConfirmModal } from './DeleteConfirmModal';
import { CreateCertificateModal, buildOneTapCertificatePrefill } from './certificates/CreateCertificateModal';
import { CertificatePreviewModal } from './certificates/CertificatePreviewModal';
import { downloadCertificatePDF, shareCertificateWhatsApp } from '../utils/certificateExportUtils';
import { useCertificateExportGuard } from './certificates/useCertificateExportGuard';
import { isLikelyFemaleStudent } from '../utils/genderUtils';
import { ensureTwoPartName, transliterateArabicNameToEnglish } from '../utils/nameUtils';
import { normalizeEgyptianPhone, isPlausiblePhoneNumber } from '../utils/contactsStandardizer';
import { inAppToast } from '../shared/inAppDialog';
import { useLocalToast } from '../shared/useLocalToast';

interface StudentProfileModalProps {
  student: Student;
  onClose: () => void;
  initialTab?: 'overview' | 'attendance' | 'scores' | 'payments' | 'files' | 'certificates' | 'recordings' | 'edit';
}

export const StudentProfileModal: React.FC<StudentProfileModalProps> = ({ student, onClose, initialTab = 'overview' }) => {
  const { students, groups, lessons, getFullLessonsSnapshot, groupWeeklySessions, payments, certificates, profile, uploadStudentDocument, deleteStudentDocument, updateStudent, moveStudent, updateStudentCertificateName, deleteStudent, archiveStudent, t, _t } = useApp();

  // Always resolve the live, updated student record from AppContext
  const currentStudent = (students || []).find(s => s.id === student.id) || student;

  const [activeTab, setActiveTab] = useState<'overview' | 'attendance' | 'scores' | 'payments' | 'files' | 'certificates' | 'recordings' | 'edit'>(initialTab);
  const [selectedCategory, setSelectedCategory] = useState<'homework' | 'exam' | 'doc'>('homework');
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isIssueCertModalOpen, setIsIssueCertModalOpen] = useState(false);
  const [previewCert, setPreviewCert] = useState<CertificateRecord | null>(null);
  const [latinNameInput, setLatinNameInput] = useState(currentStudent.certificateName || '');
  // Pass10 P3-4: sequenced toast + persistent live region (was a
  // boolean + bare timer; repeat saves never re-announced).
  const { toastMsg: latinSavedToast, showToast: showLatinSavedToast } = useLocalToast(2000);
  // Certs P2-2: profile cert icons busy/feedback guard.
  const { busyKey: certExportBusyKey, isBusy: certExportBusy, run: runCertExport, feedbackMsg: certExportFeedback } =
    useCertificateExportGuard(_t('تعذّر تصدير الشهادة، حاول مرة أخرى', 'Certificate export failed, please try again', 'Zertifikat-Export fehlgeschlagen, bitte erneut versuchen'));
  const [copiedRecId, setCopiedRecId] = useState<string | null>(null);

  // --- Parent portal link (fixed per student; token map is local-only) ---
  const [portalToken, setPortalToken] = useState<string | null>(() =>
    getLocalParentPortalToken(student.id)
  );
  const [portalBusy, setPortalBusy] = useState(false);
  const [portalNotice, setPortalNotice] = useState<string | null>(null);
  const [portalConfirm, setPortalConfirm] = useState<'regenerate' | 'revoke' | null>(null);
  const [portalLastSnapshotAt, setPortalLastSnapshotAt] = useState<string | null>(null);
  // Review20 fix3 (army18 P2-1): the local token map is only a cache.
  // The link is shown/copied/sent/published ONLY after the server doc
  // proves it live for THIS student (or it was just minted/reused by a
  // server-accepted create/regenerate/partial). A revoked/missing/
  // no-longer-covering doc refreshes the map from the server list and
  // re-seeds, or clears to the create state — never a dead link
  // presented as live, never "update succeeded" behind a dead link.
  const [portalVerifiedToken, setPortalVerifiedToken] = useState<string | null>(null);
  const [portalVerifyFailed, setPortalVerifyFailed] = useState(false);
  const [portalVerifyNonce, setPortalVerifyNonce] = useState(0);
  const portalStudentIdRef = useRef(student.id);
  useEffect(() => {
    if (portalStudentIdRef.current === student.id) return;
    portalStudentIdRef.current = student.id;
    setPortalVerifiedToken(null);
    setPortalVerifyFailed(false);
    setPortalToken(getLocalParentPortalToken(student.id));
  }, [student.id]);

  useEffect(() => {
    if (!portalToken) {
      setPortalLastSnapshotAt(null);
      setPortalVerifiedToken(null);
      return;
    }
    if (portalVerifiedToken === portalToken) return;
    let cancelled = false;
    setPortalVerifyFailed(false);
    void (async () => {
      let doc;
      try {
        doc = await getParentPortalTokenDocStrict(portalToken);
      } catch {
        // Could not verify (offline/network): keep the token, show
        // nothing copyable, offer retry. Never guess live or dead.
        if (!cancelled) setPortalVerifyFailed(true);
        return;
      }
      if (cancelled) return;
      if (isLivePortalTokenDocForStudent(doc, currentStudent.id)) {
        setPortalLastSnapshotAt(doc?.lastSnapshotAt || null);
        setPortalVerifiedToken(portalToken);
        return;
      }
      // Dead local token: refresh the map from server truth (a family
      // link created on the paired device may cover this student now).
      await refreshLocalParentPortalTokensFromFirestore({ force: true }).catch(() => 0);
      if (cancelled) return;
      const refreshed = getLocalParentPortalToken(currentStudent.id);
      if (refreshed && refreshed !== portalToken) {
        setPortalToken(refreshed); // effect re-verifies the new token
      } else {
        removeLocalParentPortalToken(currentStudent.id);
        setPortalToken(null);
        setPortalLastSnapshotAt(null);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portalToken, portalVerifyNonce, currentStudent.id]);

  const portalLink =
    portalToken && portalVerifiedToken === portalToken
      ? buildParentPortalLink(getVercelPublicDomain(), portalToken)
      : null;

  // Review20 P2-2: archived = portal link revoked + snapshot deleted.
  // No create/regenerate/publish/copy/send from an archived profile;
  // only revoking a leftover link stays available as cleanup.
  const portalArchived = currentStudent.status === 'archived';

  const handlePortalPublishNow = async (freshToken?: string): Promise<boolean> => {
    if (portalArchived) return false;
    const uid = auth?.currentUser?.uid || '';
    if (!uid) return false;
    // Publish stamps the snapshot with this token: only a verified-live
    // (or just server-accepted) token may stamp it.
    const stampToken =
      freshToken ||
      (portalToken && portalVerifiedToken === portalToken ? portalToken : null);
    if (!stampToken) return false;
    const ok = await publishParentPortalSnapshotForStudentNow(
      currentStudent,
      assignedGroup,
      getFullLessonsSnapshot ? getFullLessonsSnapshot() : lessons || [],
      groups || [],
      groupWeeklySessions || [],
      uid,
      payments || [],
      undefined,
      stampToken,
      // A2 (sixth-pass 2026-12-07): earned certificates ride the snapshot.
      certificates || []
    );
    if (ok) setPortalLastSnapshotAt(new Date().toISOString());
    return ok;
  };

  const handlePortalCreate = async () => {
    if (portalArchived) return;
    setPortalBusy(true);
    setPortalNotice(null);
    try {
      const token = await createParentPortalToken(currentStudent.id);
      setPortalToken(token);
      setPortalVerifiedToken(token);
      const published = await handlePortalPublishNow(token);
      // R1-19: the notice promises an automatic publish — make it true:
      // the publisher hook runs a (debounced) pass with its own 60s retry.
      if (!published) requestPortalRepublish({ studentIds: [student.id] });
      setPortalNotice(
        published
          ? _t('تم إنشاء الرابط ونشر البيانات', 'Link created and data published', 'Link erstellt und Daten veröffentlicht')
          : _t('تم إنشاء الرابط — سيتم نشر البيانات تلقائياً', 'Link created — data will publish automatically', 'Link erstellt — Daten werden automatisch veröffentlicht')
      );
    } catch (err: any) {
      // Review20 fix3 (broad P2-1): partial = live link + old duplicate
      // still live. Adopt + publish the live token, then warn — the
      // profile must not keep showing "create" over a working link.
      if (isParentPortalPartialError(err)) {
        setPortalToken(err.token);
        setPortalVerifiedToken(err.token);
        const published = await handlePortalPublishNow(err.token).catch(() => false);
        if (!published) requestPortalRepublish({ studentIds: [student.id] });
      }
      setPortalNotice(err?.message || _t('تعذر إنشاء الرابط', 'Could not create link', 'Link konnte nicht erstellt werden'));
    } finally {
      setPortalBusy(false);
    }
  };

  const handlePortalRegenerate = async () => {
    if (portalArchived) return;
    setPortalBusy(true);
    setPortalNotice(null);
    try {
      const token = await regenerateParentPortalToken(currentStudent.id);
      setPortalToken(token);
      setPortalVerifiedToken(token);
      await handlePortalPublishNow(token);
      setPortalNotice(_t('تم إنشاء رابط جديد — الرابط القديم توقف', 'New link created — old link stopped', 'Neuer Link erstellt'));
    } catch (err: any) {
      setPortalNotice(err?.message || _t('تعذر إعادة التوليد', 'Could not regenerate', 'Regenerierung fehlgeschlagen'));
    } finally {
      setPortalBusy(false);
      setPortalConfirm(null);
    }
  };

  const handlePortalRevoke = async () => {
    setPortalBusy(true);
    setPortalNotice(null);
    try {
      // Honest result (2026-12-03): on a failed server revoke the link
      // is still live, so keep the token and say so — don't clear it
      // and toast success.
      const ok = await revokeParentPortalToken(currentStudent.id);
      if (!ok) {
        setPortalNotice(_t('تعذر إلغاء الرابط — حاول مرة أخرى', 'Could not revoke the link — please try again', 'Link konnte nicht widerrufen werden — bitte erneut versuchen'));
        return;
      }
      setPortalToken(null);
      setPortalVerifiedToken(null);
      setPortalNotice(_t('تم إلغاء الرابط', 'Link revoked', 'Link widerrufen'));
    } catch (err: any) {
      setPortalNotice(err?.message || _t('تعذر الإلغاء', 'Could not revoke', 'Widerruf fehlgeschlagen'));
    } finally {
      setPortalBusy(false);
      setPortalConfirm(null);
    }
  };

  const handlePortalCopy = async () => {
    if (!portalLink) return;
    try {
      await navigator.clipboard.writeText(portalLink);
      setPortalNotice(_t('تم نسخ الرابط', 'Link copied', 'Link kopiert'));
    } catch {
      setPortalNotice(_t('تعذر النسخ', 'Copy failed', 'Kopieren fehlgeschlagen'));
    }
  };

  const handlePortalWhatsApp = () => {
    if (!portalLink) return;
    const message = `رابط متابعة ${currentStudent.name}: ${portalLink}`;
    openWhatsAppUrl(buildWhatsAppUrl(currentStudent.parentPhone || '', message));
  };

  const handlePortalUpdateNow = async () => {
    setPortalBusy(true);
    setPortalNotice(null);
    try {
      const ok = await handlePortalPublishNow();
      // R1-19: the notice promises an automatic retry — make it true.
      if (!ok) requestPortalRepublish({ studentIds: [student.id] });
      setPortalNotice(
        ok
          ? _t('تم تحديث بيانات البوابة', 'Portal data updated', 'Portaldaten aktualisiert')
          : _t('تعذر التحديث الآن — سيُعاد تلقائياً', 'Update failed — will retry automatically', 'Aktualisierung fehlgeschlagen')
      );
    } finally {
      setPortalBusy(false);
    }
  };

  // Lock body scroll while modal is active and handle Escape key
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      // Pass8 P3-1: a visible modal inside this page (delete-confirm)
      // owns Escape — the desktop shortcut dismisses it; closing the
      // whole profile here would lose the form edits/place.
      if (e.key === 'Escape' && !escapeBelongsToOverlayOverPage()) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  // Editable Student Fields
  const [editName, setEditName] = useState(currentStudent.name || '');
  const [editCertificateName, setEditCertificateName] = useState(currentStudent.certificateName || '');
  const [editGender, setEditGender] = useState<'male' | 'female'>(currentStudent.gender || (isLikelyFemaleStudent(currentStudent.name) ? 'female' : 'male'));
  const [editGroupId, setEditGroupId] = useState(currentStudent.groupId || '');
  const [editGrade, setEditGrade] = useState<GradeLevel>(currentStudent.grade);
  const [editParentName, setEditParentName] = useState(currentStudent.parentName || '');
  const isInitialParentUser = isWhatsAppUsername(currentStudent.parentPhone) || currentStudent.parentContactType === 'username';
  const isInitialStudentUser = isWhatsAppUsername(currentStudent.studentPhone) || currentStudent.studentContactType === 'username';
  const [editParentContactType, setEditParentContactType] = useState<'phone' | 'username'>(isInitialParentUser ? 'username' : 'phone');
  const [editParentPhone, setEditParentPhone] = useState(currentStudent.parentPhone || '');
  const [editStudentContactType, setEditStudentContactType] = useState<'phone' | 'username'>(isInitialStudentUser ? 'username' : 'phone');
  const [editStudentPhone, setEditStudentPhone] = useState(currentStudent.studentPhone || '');
  const [editNotes, setEditNotes] = useState(currentStudent.notes || '');
  const [editSchool, setEditSchool] = useState(currentStudent.school || '');
  // Suggestions from schools already recorded for other students.
  const schoolSuggestions = Array.from(new Set(
    (students || []).filter(s => !s.deleted && s.id !== currentStudent.id).map(s => (s.school || '').trim()).filter(Boolean)
  )).sort((a, b) => a.localeCompare(b));
  const [editCurriculumType, setEditCurriculumType] = useState(currentStudent.curriculumType || '');
  // Suggestions: known book series (SERIES_LIST nameAr/nameDe) plus
  // curriculum types already recorded for other students. Free text —
  // anything typed is kept as-is.
  const curriculumTypeSuggestions = Array.from(new Set([
    ...SERIES_LIST.flatMap(s => [s.nameAr, s.nameDe]),
    ...(students || []).filter(s => !s.deleted && s.id !== currentStudent.id).map(s => (s.curriculumType || '').trim())
  ].map(v => (v || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));
  const [editScheduleRecurrence, setEditScheduleRecurrence] = useState<ScheduleRecurrence>(currentStudent.scheduleRecurrence || 'weekly');
  // Payment timing for this student's cycle/package fee. Old students have no
  // value stored — resolvePaymentDueTiming() falls back to 'on_completion'.
  const [editPaymentDueTiming, setEditPaymentDueTiming] = useState<PaymentDueTiming>(() => resolvePaymentDueTiming(currentStudent));
  const [editStatus, setEditStatus] = useState<'active' | 'archived'>(currentStudent.status || 'active');
  // Pass9 P3-5: sequenced toast + persistent live region.
  const { toastMsg: saveSuccessToast, showToast: showSaveSuccessToast } = useLocalToast(1000);
  const saveTabTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (saveTabTimerRef.current) clearTimeout(saveTabTimerRef.current);
  }, []);

  // S8-81: synchronize the edit form only when a DIFFERENT student is
  // opened — an external update to the same student must not wipe
  // in-progress edits.
  const formSyncedStudentIdRef = useRef(currentStudent.id);
  useEffect(() => {
    if (formSyncedStudentIdRef.current === currentStudent.id) return;
    formSyncedStudentIdRef.current = currentStudent.id;
    const parentIsUser = isWhatsAppUsername(currentStudent.parentPhone) || currentStudent.parentContactType === 'username';
    const studentIsUser = isWhatsAppUsername(currentStudent.studentPhone) || currentStudent.studentContactType === 'username';

    setEditName(currentStudent.name || '');
    setEditCertificateName(currentStudent.certificateName || '');
    setEditGender(currentStudent.gender || (isLikelyFemaleStudent(currentStudent.name) ? 'female' : 'male'));
    setEditGroupId(currentStudent.groupId || '');
    setEditGrade(currentStudent.grade);
    setEditParentName(currentStudent.parentName || '');
    setEditParentContactType(parentIsUser ? 'username' : 'phone');
    setEditParentPhone(currentStudent.parentPhone || '');
    setEditStudentContactType(studentIsUser ? 'username' : 'phone');
    setEditStudentPhone(currentStudent.studentPhone || '');
    setEditNotes(currentStudent.notes || '');
    setEditSchool(currentStudent.school || '');
    setEditCurriculumType(currentStudent.curriculumType || '');
    setEditScheduleRecurrence(currentStudent.scheduleRecurrence || 'weekly');
    setEditPaymentDueTiming(resolvePaymentDueTiming(currentStudent));
    setEditStatus(currentStudent.status || 'active');
    setLatinNameInput(currentStudent.certificateName || '');
  }, [currentStudent.id]); // eslint-disable-line react-hooks/exhaustive-deps -- S8-81 identity only

  // Track modified fields compared against current student state
  const initialGender = currentStudent.gender || (isLikelyFemaleStudent(currentStudent.name) ? 'female' : 'male');
  const initialParentContactType = isWhatsAppUsername(currentStudent.parentPhone) || currentStudent.parentContactType === 'username' ? 'username' : 'phone';
  const initialStudentContactType = isWhatsAppUsername(currentStudent.studentPhone) || currentStudent.studentContactType === 'username' ? 'username' : 'phone';

  const isNameDiff = editName.trim() !== (currentStudent.name || '').trim();
  const isCertificateNameDiff = editCertificateName.trim() !== (currentStudent.certificateName || '').trim();
  const isGenderDiff = editGender !== initialGender;
  const isGroupDiff = editGroupId !== currentStudent.groupId;
  const isGradeDiff = editGrade !== currentStudent.grade;
  const isScheduleDiff = editScheduleRecurrence !== (currentStudent.scheduleRecurrence || 'weekly');
  const isPaymentDueTimingDiff = editPaymentDueTiming !== resolvePaymentDueTiming(currentStudent);
  const isParentNameDiff = editParentName.trim() !== (currentStudent.parentName || '').trim();
  const isParentPhoneDiff = editParentPhone.trim() !== (currentStudent.parentPhone || '').trim();
  const isStudentPhoneDiff = editStudentPhone.trim() !== (currentStudent.studentPhone || '').trim();
  const isNotesDiff = editNotes.trim() !== (currentStudent.notes || '').trim();
  const isSchoolDiff = editSchool.trim() !== (currentStudent.school || '').trim();
  const isCurriculumTypeDiff = editCurriculumType.trim() !== (currentStudent.curriculumType || '').trim();
  const isStatusDiff = editStatus !== (currentStudent.status || 'active');

  const modifiedFieldsCount = [
    isNameDiff,
    isCertificateNameDiff,
    isGenderDiff,
    isGroupDiff,
    isGradeDiff,
    isScheduleDiff,
    isPaymentDueTimingDiff,
    isParentNameDiff,
    isParentPhoneDiff,
    isStudentPhoneDiff,
    isNotesDiff,
    isSchoolDiff,
    isCurriculumTypeDiff,
    isStatusDiff
  ].filter(Boolean).length;

  const handleResetAllEdits = () => {
    setEditName(currentStudent.name || '');
    setEditCertificateName(currentStudent.certificateName || '');
    setEditGender(initialGender);
    setEditGroupId(currentStudent.groupId || '');
    setEditGrade(currentStudent.grade);
    setEditParentName(currentStudent.parentName || '');
    setEditParentContactType(initialParentContactType);
    setEditParentPhone(currentStudent.parentPhone || '');
    setEditStudentContactType(initialStudentContactType);
    setEditStudentPhone(currentStudent.studentPhone || '');
    setEditNotes(currentStudent.notes || '');
    setEditSchool(currentStudent.school || '');
    setEditCurriculumType(currentStudent.curriculumType || '');
    setEditScheduleRecurrence(currentStudent.scheduleRecurrence || 'weekly');
    setEditPaymentDueTiming(resolvePaymentDueTiming(currentStudent));
    setEditStatus(currentStudent.status || 'active');
  };

  const assignedGroup = (groups || []).find(g => g.id === (activeTab === 'edit' ? editGroupId : currentStudent.groupId));
  const studentCertificates = (certificates || []).filter(c => c.studentId === currentStudent.id && !c.deleted);
  const studentLessons = (lessons || []).filter(l => {
    if (l.deleted || l.status === 'cancelled') return false; // Review21
    // CrossB: a classmate's PRIVATE lesson carries the groupId too —
    // it is not this student's lesson/recording.
    const matchesGroup = currentStudent.groupId ? (l.groupId === currentStudent.groupId && (!l.studentId || l.studentId === currentStudent.id)) : false;
    // Review21: name is only a legacy fallback when the lesson has
    // no studentId — otherwise a same-named classmate's (Judy's)
    // lessons/recordings show in this profile.
    const matchesStudent = l.studentId ? l.studentId === currentStudent.id : l.studentName === currentStudent.name;
    return matchesGroup || matchesStudent;
  });
  // Review20 money P4: identity by studentId (name only as a legacy
  // fallback when the record has no studentId), never deleted rows —
  // a same-name classmate's or a soft-deleted record must not show
  // in this student's payment history.
  const studentPayments = (payments || []).filter(p => !p.deleted
    && (p.studentId ? p.studentId === student.id : p.studentName === student.name));

  const studentRecordings = (studentLessons || []).filter(l => {
    const r1 = l.recordingLink?.trim() || l.report?.recordingLink?.trim();
    const r2 = l.recordingLink2?.trim() || l.report?.recordingLink2?.trim();
    return Boolean(r1 || r2);
  }).sort((a, b) => compareLessonsChronologically(b, a)); // Fix165-L

  const handleCopyStudentRecLink = (lessonId: string, link: string) => {
    navigator.clipboard.writeText(link);
    setCopiedRecId(`${lessonId}_${link}`);
    setTimeout(() => setCopiedRecId(null), 2000);
  };

  const handleShareStudentRecWhatsApp = (lesson: any) => {
    const r1 = lesson.recordingLink?.trim() || lesson.report?.recordingLink?.trim();
    const r2 = lesson.recordingLink2?.trim() || lesson.report?.recordingLink2?.trim();
    const targetPhone = student.studentPhone || student.parentPhone || '';
    
    let msg = _t(
      `🎥 *تسجيل الحصة للطالب/ة: ${student.name}*\n📅 التاريخ: ${lesson.date} (${lesson.time || ''})\n`,
      `🎥 *Lesson Recording for: ${student.name}*\n📅 Date: ${lesson.date} (${lesson.time || ''})\n`,
      `🎥 *Lektionsaufnahme für: ${student.name}*\n📅 Datum: ${lesson.date} (${lesson.time || ''})\n`
    );
    if (lesson.sessionNumber) {
      const displayNum = getLessonCycleDisplay(lesson, { group: assignedGroup, student }).sessionNumber;
      msg += _t(`🔢 الحصة رقم: ${displayNum}\n`, `🔢 Session No: ${displayNum}\n`, `🔢 Lektionsnummer: ${displayNum}\n`);
    }
    const topic = (lesson.report?.homeworkTitle || lesson.title || '').trim();
    if (topic) {
      msg += _t(`📖 الموضوع: ${topic}\n`, `📖 Topic: ${topic}\n`, `📖 Thema: ${topic}\n`);
    }
    msg += `\n`;

    if (r1 && r2) {
      msg += _t(
        `🎥 *تسجيلات الحصة (جزئين):*\n• الجزء الأول: ${r1}\n• الجزء الثاني: ${r2}\n`,
        `🎥 *Lesson Recordings (2 Parts):*\n• Part 1: ${r1}\n• Part 2: ${r2}\n`,
        `🎥 *Lektionsaufnahmen (2 Teile):*\n• Teil 1: ${r1}\n• Teil 2: ${r2}\n`
      );
    } else if (r1) {
      msg += _t(`🎥 *رابط تسجيل الحصة:* ${r1}\n`, `🎥 *Lesson Recording Link:* ${r1}\n`, `🎥 *Aufnahmelink:* ${r1}\n`);
    } else if (r2) {
      msg += _t(`🎥 *رابط تسجيل الحصة:* ${r2}\n`, `🎥 *Lesson Recording Link:* ${r2}\n`, `🎥 *Aufnahmelink:* ${r2}\n`);
    }

    const url = buildWhatsAppUrl(targetPhone, msg);
    openWhatsAppUrl(url);
  };

  // Dynamic cycle pricing & package progress calculation
  const { cycleLength, amountDue, pricePerSession } = getStudentCyclePricing(student, assignedGroup);

  const paidLessonIds = new Set<string>();
  studentPayments.forEach(p => {
    if (p.status === 'paid' && p.lessonIds) {
      p.lessonIds.forEach(id => paidLessonIds.add(id));
    }
  });

  // One source of truth for cycle progress
  // Review20 money P4: only a genuinely open record drives cycle
  // progress — a paid/exempted record with lessonDates is not open.
  const openPaymentRecord = studentPayments.find(p => p.status === 'pending' || p.status === 'partial' || p.status === 'due');

  const unbilledCompletedLessons = lessons.filter(l => {
    if (l.deleted || l.status !== 'completed') return false; // Review21
    const matchesGroup = assignedGroup ? (l.groupId === assignedGroup.id && (!l.studentId || l.studentId === student.id)) : false; // CrossB: classmate private lesson is not billable here
    const matchesStudent = l.studentId ? l.studentId === student.id : l.studentName === student.name;
    if (!matchesGroup && !matchesStudent) return false;
    // Biweekly student in a weekly group: off-week lessons are not
    // theirs (one predicate with finance dues / package progress).
    if (!isLessonInStudentCycleWeek(student, l)) return false;
    const att = !l.report ? 'present' : (l.report?.studentAttendance?.[student.id] ??
      (l.report?.studentAttendance && Object.keys(l.report.studentAttendance).length > 0
        ? undefined
        : (l.studentId === student.id || !l.groupId ? (l.report?.attendanceStatus || 'present') : undefined)));
    if (att !== 'present' && att !== 'late') return false; // Review21: no entry = not billable as attended
    if (isLessonEffectivelyPaidForStudent(l, student.id, { group: assignedGroup, hasPrice: amountDue > 0 })) return false;
    return !paidLessonIds.has(l.id);
  });

  // The stored sessionNumber is the GROUP's number. For a biweekly
  // student in a weekly group it runs ahead of her own package
  // (her lessons carry group numbers 2, 4, ...), so her progress
  // is count-based only; everyone else keeps the stored-number path.
  const isBiweeklyInWeeklyGroup = (student.scheduleRecurrence === 'biweekly_a' || student.scheduleRecurrence === 'biweekly_b')
    && (!assignedGroup?.scheduleRecurrence || assignedGroup.scheduleRecurrence === 'weekly');
  const maxCompletedSessionNum = isBiweeklyInWeeklyGroup
    ? 0
    : Math.max(0, ...unbilledCompletedLessons.map(l => l.sessionNumber || 0));
  const virtualOffset = (assignedGroup?.startingSessionNumber && assignedGroup.startingSessionNumber > 1 && paidLessonIds.size === 0)
    ? (assignedGroup.startingSessionNumber - 1)
    : 0;

  let currentCycleProgress = 0;
  if (openPaymentRecord && openPaymentRecord.lessonDates && openPaymentRecord.lessonDates.length > 0) {
    currentCycleProgress = Math.min(cycleLength, openPaymentRecord.lessonDates.length);
  } else if (maxCompletedSessionNum >= cycleLength) {
    currentCycleProgress = cycleLength;
  } else if (maxCompletedSessionNum > 0) {
    currentCycleProgress = (maxCompletedSessionNum % cycleLength) || cycleLength;
  } else if (unbilledCompletedLessons.length + virtualOffset > 0) {
    const totalCount = unbilledCompletedLessons.length + virtualOffset;
    currentCycleProgress = totalCount >= cycleLength ? cycleLength : ((totalCount % cycleLength) || cycleLength);
  }

  // Attendance stats — Review21: a missing per-student entry in a
  // group report is NOT 'present' (same rule as StudentsView P3-12);
  // the whole-lesson status counts only on 1:1 lessons / legacy
  // reports with no per-student map at all.
  const attendanceOf = (l: any): string | undefined =>
    l.report?.studentAttendance?.[currentStudent.id] ??
    (l.report?.studentAttendance && Object.keys(l.report.studentAttendance).length > 0
      ? undefined
      : (l.studentId === currentStudent.id || !l.groupId ? (l.report?.attendanceStatus || 'present') : undefined));
  const presentCount = studentLessons.filter(l => l.status === 'completed' && l.report && attendanceOf(l) === 'present').length;
  const lateCount = studentLessons.filter(l => l.status === 'completed' && l.report && attendanceOf(l) === 'late').length;
  const absentCount = studentLessons.filter(l => l.status === 'completed' && l.report && attendanceOf(l) === 'absent').length;

  // One-tap certificate (A7): prefill from the student's EXISTING data —
  // academic level (group level, else CEFR grade) + attendance.
  const oneTapCertificatePrefill = buildOneTapCertificatePrefill({
    level: assignedGroup?.level,
    grade: currentStudent.grade,
    presentCount,
    lateCount,
    absentCount
  });

  const handleSaveStudent = (e: React.FormEvent) => {
    e.preventDefault();
    // Review21: empty name / empty-or-garbage parent contact used to
    // save silently, orphaning the student from every send path.
    if (!editName.trim()) {
      inAppToast(_t('اسم الطالب لا يمكن أن يكون فارغاً — لم يُحفظ شيء', 'Student name cannot be empty — nothing was saved', 'Name darf nicht leer sein — nichts gespeichert'));
      return;
    }
    const parentUserCheck = editParentContactType === 'username' || isWhatsAppUsername(editParentPhone);
    if (parentUserCheck ? !cleanWhatsAppUsername(editParentPhone) : !isPlausiblePhoneNumber(editParentPhone)) {
      inAppToast(_t('رقم هاتف ولي الأمر غير صالح — لم يُحفظ شيء', 'Parent phone is invalid — nothing was saved', 'Ungültige Eltern-Telefonnummer — nichts gespeichert'));
      return;
    }
    if (editStudentPhone.trim()) {
      const studentUserCheck = editStudentContactType === 'username' || isWhatsAppUsername(editStudentPhone);
      if (studentUserCheck ? !cleanWhatsAppUsername(editStudentPhone) : !isPlausiblePhoneNumber(editStudentPhone)) {
        inAppToast(_t('رقم هاتف الطالب غير صالح — لم يُحفظ شيء', 'Student phone is invalid — nothing was saved', 'Ungültige Schüler-Telefonnummer — nichts gespeichert'));
        return;
      }
    }
    const normalizedEditName = editName.trim().toLowerCase();
    if (
      normalizedEditName &&
      students.some(s => s.id !== currentStudent.id && !s.deleted && s.status !== 'archived' && (s.groupId || '') === (editStatus === 'archived' ? '' : (editGroupId || '')) && (s.name || '').trim().toLowerCase() === normalizedEditName) // S8-80 target-group scope
    ) {
      inAppToast(_t(
        'يوجد طالب آخر بنفس الاسم بالفعل! لا يمكن تكرار اسم الطالب.',
        'Another student with the same name already exists! Duplicate names are blocked.',
        'Ein anderer Schüler mit demselben Namen existiert bereits!'
      ));
      return;
    }
    const isParentUser = editParentContactType === 'username' || isWhatsAppUsername(editParentPhone);
    const cleanParentUser = cleanWhatsAppUsername(editParentPhone);
    const finalParentPhone = isParentUser 
      ? (cleanParentUser ? `@${cleanParentUser}` : '') 
      : normalizeEgyptianPhone(editParentPhone.trim());

    const hasStudentVal = !!editStudentPhone.trim();
    const isStudentUser = hasStudentVal && (editStudentContactType === 'username' || isWhatsAppUsername(editStudentPhone));
    const cleanStudentUser = hasStudentVal ? cleanWhatsAppUsername(editStudentPhone) : '';
    const finalStudentPhone = hasStudentVal 
      ? (isStudentUser ? (cleanStudentUser ? `@${cleanStudentUser}` : '') : normalizeEgyptianPhone(editStudentPhone.trim())) 
      : '';

    const groupChanged = editStatus !== 'archived' && (editGroupId || '') !== (currentStudent.groupId || '');
    const restoring = currentStudent.status === 'archived' && editStatus === 'active';
    // FIX165-B: validate the target group BEFORE any write — a refused
    // move used to land after updateStudent, silently partial-saving
    // (incl. un-archiving groupless). Archived/deleted/missing targets
    // abort the whole save; nothing is persisted.
    if (editStatus !== 'archived' && editGroupId && (groupChanged || restoring)
      && !isSelectableGroup(groups.find(g => g.id === editGroupId))) {
      inAppToast(_t(
        'المجموعة المستهدفة مؤرشفة أو محذوفة — لم يتم حفظ أي تغيير',
        'Target group is archived/deleted — nothing was saved',
        'Zielgruppe archiviert/gelöscht — nichts wurde gespeichert'
      ));
      return;
    }
    // Review20 pass11 P3-5: scope updateStudent's duplicate guard to
    // the TARGET group when a move follows (it used the group being
    // left, silently vetoing the whole edit while the success toast
    // still showed). A refused save/move aborts — no fake success.
    const saved = updateStudent(currentStudent.id, {
      name: editName.trim(),
      certificateName: editCertificateName.trim(),
      gender: editGender,
      // S8-77: an active group change goes through moveStudent below
      // (history/pricing/portal), not a raw groupId write. FIX165-B
      // exception: restoring an archived student writes groupId here —
      // moveStudent refuses archived students (and its closure still
      // sees the pre-save archived status), so restore+assign in one
      // save could never land via moveStudent. updateStudent's
      // restore alignment handles the recurrence for this path.
      // Review21: re-saving an already-archived student must not
      // re-send status:'archived' — updateStudent treats it as a
      // fresh individual archive and clears the group-restore batch
      // (archivedWithGroupId), so the student no longer revives with
      // their group. Only a real status transition sends status.
      ...(currentStudent.status === 'archived' && editStatus === 'archived'
        ? {}
        : editStatus === 'archived' ? { groupId: '' } : groupChanged && !restoring ? {} : { groupId: editGroupId }),
      ...(currentStudent.status === 'archived' && editStatus === 'archived'
        ? {}
        : { archivedGroupId: editStatus === 'archived' ? (currentStudent.groupId || currentStudent.archivedGroupId || editGroupId || '') : '' }),
      scheduleRecurrence: editScheduleRecurrence,
      paymentDueTiming: editPaymentDueTiming,
      grade: editGrade,
      parentName: editParentName.trim(),
      parentPhone: finalParentPhone,
      parentUsername: isParentUser ? cleanParentUser : '',
      parentContactType: isParentUser ? 'username' : 'phone',
      studentPhone: finalStudentPhone,
      studentUsername: isStudentUser ? cleanStudentUser : '',
      studentContactType: isStudentUser ? 'username' : (hasStudentVal ? 'phone' : 'phone'),
      notes: editNotes.trim(),
      school: editSchool.trim(),
      curriculumType: editCurriculumType.trim(),
      ...(editStatus !== (currentStudent.status || 'active') ? { status: editStatus } : {}),
      updatedAt: Date.now()
    }, groupChanged ? { duplicateScopeGroupId: editGroupId || '' } : undefined);
    if (!saved) return;
    if (groupChanged && !restoring && !moveStudent(currentStudent.id, editGroupId || '')) return;

    // Pass10 P3-3: tab-switch timer starts when the toast lands.
    showSaveSuccessToast('✓ Schülerdaten erfolgreich aktualisiert!', 1000, () => {
      if (saveTabTimerRef.current) clearTimeout(saveTabTimerRef.current);
      saveTabTimerRef.current = setTimeout(() => setActiveTab('overview'), 1000);
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      uploadStudentDocument(student.id, e.target.files[0], selectedCategory);
      /* confetti removed */
    }
  };

  const cleanParentPhone = cleanPhoneNumberForTel(student.parentPhone);

  // Helper translations or fallback strings
  

  return (
    <DrillInPageShell
      pageId="student-profile"
      title={_t('بطاقة الطالب', 'Student Card', 'Schülerkarte')}
      onBack={onClose}
      backLabel={_t('رجوع', 'Back', 'Zurück')}
      width="wide"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        className="bg-surface w-full flex-1 min-h-0 overflow-hidden flex flex-col"
      >
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{saveSuccessToast ?? ''}</div>
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{latinSavedToast ?? ''}</div>
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{certExportFeedback ?? ''}</div>
        {certExportFeedback && <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 px-4">{certExportFeedback}</p>}
        
        {/* Fixed Top Control Bar */}
        <div className="flex items-center justify-between px-3.5 sm:px-5 py-2.5 border-b border-surface-border bg-surface shrink-0">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className="text-[10px] sm:text-xs font-black tracking-wider text-text-muted uppercase shrink-0">
              {_t('بطاقة الطالب الذكية', 'STUDENT CARD', 'SCHÜLER SMART CARD')}
            </span>
            <span className="text-[10px] font-black text-primary shrink-0">
              {currentStudent.grade}
            </span>
            <span className="text-text-muted/40">•</span>
            <span className="text-[10px] font-bold text-text-muted shrink-0">
              {(currentStudent.gender || (isLikelyFemaleStudent(currentStudent.name) ? 'female' : 'male')) === 'female' ? '👧 طالبة' : '👦 طالب'}
            </span>
            <span className="text-text-muted/40">•</span>
            <span className={`text-[10px] font-bold shrink-0 ${
              currentStudent.status === 'active' ? 'text-primary' : 'text-text-muted'
            }`}>
              {currentStudent.status === 'active' ? _t('نشط ✓', 'Active ✓', 'Aktiv ✓') : _t('مؤرشف ⚪', 'Archived ⚪', 'Archiviert ⚪')}
            </span>
          </div>

        </div>

        {/* Scroll Container with tightened compact spacing */}
        <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 px-3 sm:px-5 py-2.5 space-y-2.5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300 dark:[&::-webkit-scrollbar-thumb]:bg-slate-700">
          
          {/* Hero Profile Identity Card - Sleek, compact & tight spacing */}
          <div className="p-2.5 sm:p-3 bg-surface-hover/60 border border-surface-border rounded-xl space-y-2">
            <div className="flex items-center justify-between gap-2" dir="rtl">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <AvatarImage
                  name={currentStudent.name}
                  className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl text-base sm:text-lg font-black shadow-2xs border border-surface-border shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h2 dir="auto" title={currentStudent.name} className="text-sm sm:text-base font-black text-text-main tracking-tight line-clamp-2 break-words text-start min-w-0">
                      {currentStudent.name}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        const nextGender = (currentStudent.gender || (isLikelyFemaleStudent(currentStudent.name) ? 'female' : 'male')) === 'female' ? 'male' : 'female';
                        updateStudent(currentStudent.id, { gender: nextGender });
                      }}
                      className="min-h-[44px] text-[10px] font-bold text-text-muted hover:text-primary transition-colors cursor-pointer"
                      title={_t('انقر لتغيير التحديد بين ولد وبنت', 'Click to toggle gender', 'Klicken zum Ändern')}
                    >
                      ✏️
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap text-[10.5px] text-text-muted mt-0.5">
                    {assignedGroup ? (
                      <span dir="auto" title={assignedGroup.name} className="font-extrabold text-primary bg-primary-soft border border-primary-border/40 px-1.5 py-1 rounded-md break-words text-start min-w-0">
                        {assignedGroup.name}
                      </span>
                    ) : (
                      <span className="font-medium bg-surface-hover px-1.5 py-0.2 rounded-md">
                        {_t('بدون مجموعة', 'No Group', 'Keine Gruppe')}
                      </span>
                    )}

                    {currentStudent.scheduleRecurrence === 'biweekly_a' && (
                      <span className="font-bold text-[9.5px] px-1.5 py-0.2 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                        🅰️ {_t('أسبوع (أ)', 'Bi-weekly (A)', 'Alle 2 Wochen (A)')}
                      </span>
                    )}
                    {currentStudent.scheduleRecurrence === 'biweekly_b' && (
                      <span className="font-bold text-[9.5px] px-1.5 py-0.2 rounded-md bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                        🅱️ {_t('أسبوع (ب)', 'Bi-weekly (B)', 'Alle 2 Wochen (B)')}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Quick Action Buttons (Edit & Delete) positioned neatly inline */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('edit')}
                  className="min-h-[44px] px-2 py-1 bg-surface hover:bg-surface-hover border border-surface-border text-text-main rounded-lg text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                >
                  <Edit3 className="w-3.5 h-3.5 text-primary" />
                  <span>{_t('تعديل', 'Edit', 'Bearbeiten')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsConfirmingDelete(true)}
                  className="min-h-[44px] px-2 py-1 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-900/40 rounded-lg text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{_t('حذف', 'Delete', 'Löschen')}</span>
                </button>
              </div>
            </div>

            {/* Bottom Row inside card: Phone Bar */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-surface-border/50 text-[10.5px]">
              {currentStudent.parentPhone && (
                <span className="font-mono text-text-muted font-bold flex items-center gap-1 truncate" dir="ltr">
                  📞 {formatContactDisplay(currentStudent.parentPhone)}
                </span>
              )}
            </div>
          </div>

          {/* Quick Communication Actions (Responsive 3-Column Grid) */}
          {(() => {
            const resolvedWhatsApp = resolveStudentWhatsAppContact(student);
            const parentHasCallNumber = !!(student.parentPhone && !isWhatsAppUsername(student.parentPhone));
            const studentHasCallNumber = !!(student.studentPhone && !isWhatsAppUsername(student.studentPhone));

            return (
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
                <a
                  href={resolvedWhatsApp.hasContact ? buildWhatsAppUrl(resolvedWhatsApp.contact) : '#'}
                  target={resolvedWhatsApp.hasContact ? whatsAppLinkTarget(buildWhatsAppUrl(resolvedWhatsApp.contact)) : '_blank'}
                  rel="noreferrer"
                  className={`min-h-[44px] font-black text-[11px] sm:text-xs py-2 sm:py-2.5 px-2 rounded-xl transition-all flex items-center justify-center gap-1.5 min-w-0 ${
                    resolvedWhatsApp.hasContact
                      ? 'bg-primary hover:bg-primary-hover active:scale-[0.98] text-white cursor-pointer shadow-xs'
                      : 'bg-surface-hover text-text-muted cursor-not-allowed pointer-events-none'
                  }`}
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{_t('واتساب', 'WhatsApp', 'WhatsApp')}</span>
                </a>

                <a
                  href={parentHasCallNumber ? `tel:${student.parentPhone}` : '#'}
                  className={`min-h-[44px] font-black text-[11px] sm:text-xs py-2 sm:py-2.5 px-2 rounded-xl transition-all flex items-center justify-center gap-1.5 text-center min-w-0 ${
                    parentHasCallNumber 
                      ? 'bg-primary hover:bg-primary-hover active:scale-[0.98] text-white cursor-pointer shadow-xs' 
                      : 'bg-surface-hover text-text-muted cursor-not-allowed pointer-events-none'
                  }`}
                >
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{_t('اتصال بالأب', 'Call Parent', 'Eltern anrufen')}</span>
                </a>

                <a
                  href={studentHasCallNumber ? `tel:${student.studentPhone}` : '#'}
                  className={`min-h-[44px] font-black text-[11px] sm:text-xs py-2 sm:py-2.5 px-2 rounded-xl transition-all flex items-center justify-center gap-1.5 text-center min-w-0 ${
                    studentHasCallNumber 
                      ? 'bg-slate-800 hover:bg-slate-700 active:scale-[0.98] text-white cursor-pointer shadow-xs' 
                      : 'bg-surface-hover text-text-muted cursor-not-allowed pointer-events-none'
                  }`}
                >
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{_t('اتصال بالطالب', 'Call Student', 'Schüler anrufen')}</span>
                </a>
              </div>
            );
          })()}

          {/* 3-Stat Metric Cards - Perfectly Proportioned */}
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 text-center" dir="ltr">
            {/* SITZUNGEN */}
            <div className="p-2 sm:p-3 bg-surface border border-surface-border rounded-xl flex flex-col items-center justify-center gap-0.5 shadow-2xs">
              <div className="flex items-center gap-1 text-primary">
                <Calendar className="w-3.5 h-3.5" />
                <span className="text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-wider text-text-muted">{_t('الحصص', 'SESSIONS', 'SITZUNGEN')}</span>
              </div>
              <span className="text-sm sm:text-lg font-black text-text-main leading-tight font-mono">{studentLessons.length}</span>
              <span className="text-[8px] sm:text-[9px] text-text-muted font-bold">{_t('الحصص الكلية', 'Total Sessions', 'Gesamt')}</span>
            </div>

            {/* ANWESEND */}
            <div className="p-2 sm:p-3 bg-surface border border-surface-border rounded-xl flex flex-col items-center justify-center gap-0.5 shadow-2xs">
              <div className="flex items-center gap-1 text-emerald-500">
                <User className="w-3.5 h-3.5" />
                <span className="text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-wider text-text-muted">{_t('الحضور', 'ATTENDED', 'ANWESEND')}</span>
              </div>
              <span className="text-sm sm:text-lg font-black text-text-main leading-tight font-mono">{presentCount}</span>
              <span className="text-[8px] sm:text-[9px] text-text-muted font-bold">{_t('حضور الحصص', 'Attended', 'Anwesend')}</span>
            </div>

            {/* PAKETZYKLUS */}
            <div className="p-2 sm:p-3 bg-surface border border-surface-border rounded-xl flex flex-col items-center justify-center gap-0.5 shadow-2xs">
              <div className="flex items-center gap-1 text-primary">
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-wider text-text-muted">{_t('الدورة', 'CYCLE', 'PAKETZYKLUS')}</span>
              </div>
              <span className="text-sm sm:text-lg font-black text-text-main leading-tight font-mono">{currentCycleProgress}/{cycleLength}</span>
              <span className="text-[8px] sm:text-[9px] text-text-muted font-bold">{_t('دورة الحساب', 'Billing Cycle', 'Paketzyklus')}</span>
            </div>
          </div>

          {/* One-tap certificate (A7) — opens the certificate flow pre-filled
              from this student's name, level and attendance; no re-typing */}
          <button
            type="button"
            onClick={() => setIsIssueCertModalOpen(true)}
            className="min-h-[44px] w-full py-2.5 px-3 bg-amber-500 hover:bg-amber-600 active:scale-[0.98] text-white rounded-xl font-black text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
          >
            <Award className="w-4 h-4 shrink-0" />
            <span>{_t('شهادة بضغطة واحدة 🏆', 'One-tap certificate 🏆', 'Zertifikat mit einem Klick 🏆')}</span>
          </button>

          {/* Tabs Navigation (Same UI as HOD Hub) */}
          <div className="flex w-full items-center justify-start sm:justify-center gap-1 bg-surface p-1 rounded-xl border border-surface-border shadow-2xs overflow-x-auto no-scrollbar scrollbar-none [&::-webkit-scrollbar]:hidden">
            {[
              { id: 'overview' as const, title: _t('الرئيسية', 'Overview', 'Übersicht'), icon: Info, count: undefined, activeClass: 'bg-primary text-white' },
              { id: 'attendance' as const, title: _t('الحضور', 'Attendance', 'Anwesenheit'), icon: Calendar, count: presentCount + lateCount + absentCount, activeClass: 'bg-primary text-white' },
              { id: 'scores' as const, title: _t('الدرجات', 'Grades & HW', 'Noten'), icon: GraduationCap, count: undefined, activeClass: 'bg-primary text-white' },
              { id: 'payments' as const, title: _t('المالية', 'Payments', 'Zahlungen'), icon: DollarSign, count: undefined, activeClass: 'bg-primary text-white' },
              { id: 'files' as const, title: _t('الملفات', 'Files', 'Dateien'), icon: FileText, count: (student.documents || []).length, activeClass: 'bg-primary text-white' },
              { id: 'certificates' as const, title: _t('الشهادات', 'Certificates', 'Zertifikate'), icon: Award, count: studentCertificates.length, activeClass: 'bg-primary text-white' },
              { id: 'recordings' as const, title: _t('التسجيلات', 'Recordings', 'Aufnahmen'), icon: Video, count: studentRecordings.length, activeClass: 'bg-primary text-white' },
            ].map(tab => {
              const isActive = activeTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[44px] relative h-8 sm:h-9 flex items-center justify-center rounded-lg transition-all duration-200 cursor-pointer select-none shrink-0 ${
                    isActive 
                      ? `${tab.activeClass} px-2.5 sm:px-3 gap-1 sm:gap-1.5 shadow-xs font-black` 
                      : 'w-11 sm:w-11 text-text-muted hover:bg-surface-hover hover:text-text-main'
                  }`}
                  title={tab.title}
                >
                  <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  {isActive && (
                    <span className="text-[10px] sm:text-[11px] font-bold whitespace-nowrap overflow-hidden flex items-center gap-1">
                      <span>{tab.title}</span>
                      {tab.count !== undefined && tab.count > 0 && (
                        <span className="text-[9px] bg-white/25 text-white px-1 py-0.2 rounded-full font-mono font-bold">
                          {tab.count}
                        </span>
                      )}
                    </span>
                  )}
                  {!isActive && tab.count !== undefined && tab.count > 0 && (
                    <span className="absolute -top-1 -right-1 bg-primary text-white text-[8px] font-mono font-bold px-1 min-w-[14px] h-[14px] rounded-full flex items-center justify-center shadow-2xs">
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Edit Mode Alert Banner (if in edit mode) */}
          {activeTab === 'edit' && (
            <div className="flex items-center justify-between px-3 py-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-xl text-amber-800 dark:text-amber-300 text-xs font-bold">
              <div className="flex items-center gap-1.5">
                <Edit3 className="w-3.5 h-3.5 text-amber-600" />
                <span>{_t('وضع تعديل بيانات الطالب', 'Editing Student Profile', 'Schülerprofil bearbeiten')}</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className="text-[11px] underline hover:text-amber-900 dark:hover:text-amber-200 cursor-pointer font-extrabold"
              >
                {_t('إلغاء والعودة للبيانات ✕', 'Cancel & Return ✕', 'Zurück ✕')}
              </button>
            </div>
          )}

          {/* Dynamic Tab Body Component View - Flowing naturally without nested scroll */}
          <div className="space-y-4 pt-1">
            
            {/* OVERVIEW TAB */}
            {activeTab === 'overview' && (
              <div className="space-y-3.5">
                {/* Info Card Block */}
                <div className="p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl sm:rounded-3xl space-y-3">
                  <div className="flex items-center gap-2 text-primary font-black text-xs uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2">
                    <Info className="w-4 h-4 text-primary" />
                    <span>{_t('بيانات ومعلومات الطالب', 'STUDENT INFORMATION', 'ALLGEMEINE INFORMATIONEN')}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {/* Gruppe */}
                    <div className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <Users className="w-4 h-4 text-blue-500" />
                        <span className="font-bold text-slate-500 dark:text-slate-400">Gruppe:</span>
                      </div>
                      <span className="font-black text-slate-800 dark:text-white">{assignedGroup?.name || 'N/A'}</span>
                    </div>

                    {/* Klasse */}
                    <div className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <GraduationCap className="w-4 h-4 text-indigo-500" />
                        <span className="font-bold text-slate-500 dark:text-slate-400">Klasse:</span>
                      </div>
                      <span className="font-black text-slate-800 dark:text-white">{currentStudent.grade}</span>
                    </div>

                    {/* Schule — only when recorded */}
                    {(currentStudent.school || '').trim() && (
                      <div className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                          <BookOpen className="w-4 h-4 text-teal-500" />
                          <span className="font-bold text-slate-500 dark:text-slate-400">{_t('المدرسة:', 'School:', 'Schule:')}</span>
                        </div>
                        <span className="font-black text-slate-800 dark:text-white">{(currentStudent.school || '').trim()}</span>
                      </div>
                    )}

                    {/* Lehrplan — only when recorded */}
                    {(currentStudent.curriculumType || '').trim() && (
                      <div className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                          <BookOpen className="w-4 h-4 text-violet-500" />
                          <span className="font-bold text-slate-500 dark:text-slate-400">{_t('نوع المنهج:', 'Curriculum type:', 'Lehrplantyp:')}</span>
                        </div>
                        <span className="font-black text-slate-800 dark:text-white">{(currentStudent.curriculumType || '').trim()}</span>
                      </div>
                    )}

                    {/* Elternteil */}
                    <div className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <User className="w-4 h-4 text-sky-500" />
                        <span className="font-bold text-slate-500 dark:text-slate-400">Elternteil:</span>
                      </div>
                      <span className="font-black text-slate-800 dark:text-white">{currentStudent.parentName || 'N/A'}</span>
                    </div>

                    {/* Telefon Eltern */}
                    <div className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <Phone className="w-4 h-4 text-emerald-500" />
                        <span className="font-bold text-slate-500 dark:text-slate-400">Telefon Eltern:</span>
                      </div>
                      <span className="font-mono font-black text-slate-800 dark:text-white">{currentStudent.parentPhone || 'N/A'}</span>
                    </div>

                    {/* Telefon Schüler */}
                    <div className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <Phone className="w-4 h-4 text-emerald-400" />
                        <span className="font-bold text-slate-500 dark:text-slate-400">Telefon Schüler:</span>
                      </div>
                      <span className="font-mono font-black text-slate-800 dark:text-white">{currentStudent.studentPhone || 'N/A'}</span>
                    </div>

                    {/* Beigetreten */}
                    <div className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <Calendar className="w-4 h-4 text-rose-500" />
                        <span className="font-bold text-slate-500 dark:text-slate-400">Beigetreten:</span>
                      </div>
                      <span className="font-mono font-black text-slate-800 dark:text-white">{currentStudent.joinedDate || '2026-08-10'}</span>
                    </div>
                  </div>

                  {/* Quick Recordings summary row */}
                  {studentRecordings.length > 0 && (
                    <div 
                      onClick={() => setActiveTab('recordings')}
                      className="p-3 bg-primary-soft hover:bg-primary-soft/80 border border-primary-border rounded-2xl flex items-center justify-between cursor-pointer transition-all"
                    >
                      <div className="flex items-center gap-2.5">
                        <Video className="w-5 h-5 text-primary shrink-0" />
                        <div>
                          <p className="text-xs font-black text-text-main">
                            {_t(`تسجيلات الحصص المتاحة (${studentRecordings.length})`, `Available Session Recordings (${studentRecordings.length})`, `Verfügbare Aufnahmen (${studentRecordings.length})`)}
                          </p>
                          <p className="text-[10px] text-text-muted">
                            {_t('انقر لعرض ومشاركة تسجيلات الأجزاء مع الطالب أو ولي الأمر', 'Click to view and share part recordings', 'Klicken zum Anzeigen und Teilen')}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-black text-primary">
                        {_t('عرض التسجيلات ←', 'View →', 'Anzeigen →')}
                      </span>
                    </div>
                  )}

                  {/* Notes Block */}

                  {currentStudent.notes && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                      <span className="font-bold text-slate-400 uppercase tracking-widest text-[9px] block mb-1">Notizen</span>
                      <p className="text-text-main font-semibold italic text-slate-700 dark:text-slate-300 leading-normal">{currentStudent.notes}</p>
                    </div>
                  )}
                </div>

                {/* Parent portal link — fixed per student (local-only token map) */}
                <div className="p-4 sm:p-5 bg-teal-50/60 dark:bg-teal-950/20 border border-teal-100 dark:border-teal-900/40 rounded-2xl sm:rounded-3xl space-y-3">
                  <div className="flex items-center gap-2 text-teal-700 dark:text-teal-300 font-black text-xs uppercase tracking-widest border-b border-teal-100 dark:border-teal-900/40 pb-2">
                    <ShieldCheck className="w-4 h-4" />
                    <span>{_t('رابط متابعة ولي الأمر', 'PARENT PORTAL LINK', 'ELTERNPORTAL-LINK')}</span>
                  </div>

                  {portalArchived ? (
                    <div className="space-y-2">
                      <p className="text-xs text-text-muted leading-relaxed">
                        {_t(
                          'الطالب مؤرشف — رابط متابعة ولي الأمر ملغى وبيانات البوابة محذوفة. فك الأرشفة الأول لو رجع عشان تعمل رابط جديد.',
                          'This student is archived — the parent portal link is revoked and portal data deleted. Unarchive first to create a new link.',
                          'Dieser Schüler ist archiviert — der Elternportal-Link ist widerrufen. Zuerst entarchivieren, um einen neuen Link zu erstellen.'
                        )}
                      </p>
                      {portalToken ? (
                        portalConfirm === 'revoke' ? (
                          <span className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={portalBusy}
                              onClick={() => void handlePortalRevoke()}
                              className="min-h-[44px] px-3 py-2 rounded-xl bg-red-600 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                            >
                              {_t('تأكيد الإلغاء؟', 'Confirm revoke?', 'Wirklich widerrufen?')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPortalConfirm(null)}
                              className="min-h-[44px] px-2 py-2 rounded-xl text-[11px] font-bold cursor-pointer"
                            >
                              {_t('إلغاء', 'Cancel', 'Abbrechen')}
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={portalBusy}
                            onClick={() => setPortalConfirm('revoke')}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {_t('إلغاء الرابط المتبقي', 'Revoke leftover link', 'Restlink widerrufen')}
                          </button>
                        )
                      ) : null}
                    </div>
                  ) : portalToken && !portalLink ? (
                    <div className="space-y-2">
                      <p className="text-xs text-text-muted leading-relaxed">
                        {portalVerifyFailed
                          ? _t('تعذر التحقق من رابط المتابعة الآن — الرابط مش هيظهر ولا يتبعت غير لما نتأكد إنه شغال.', 'Could not verify the follow-up link right now — it stays hidden until verified live.', 'Der Link konnte nicht verifiziert werden.')
                          : _t('جاري التحقق من رابط المتابعة…', 'Verifying the follow-up link…', 'Link wird verifiziert…')}
                      </p>
                      {portalVerifyFailed ? (
                        <button
                          type="button"
                          disabled={portalBusy}
                          onClick={() => setPortalVerifyNonce((n) => n + 1)}
                          className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-primary text-white text-xs font-black cursor-pointer disabled:opacity-50 flex items-center gap-2"
                        >
                          <RefreshCw className="w-4 h-4" />
                          {_t('حاول التحقق تاني', 'Retry verification', 'Erneut verifizieren')}
                        </button>
                      ) : null}
                    </div>
                  ) : !portalLink ? (
                    <div className="space-y-2">
                      <p className="text-xs text-text-muted leading-relaxed">
                        {_t(
                          'رابط ثابت لولي الأمر — يفتحه من غير باسورد ويشوف الهومورك والحضور والحصة الجاية والدفع وآخر ملاحظة.',
                          'A fixed link for the parent — opens without a password and shows homework, attendance, the next lesson, payment and the latest note.',
                          'Ein fester Link für die Eltern — ohne Passwort, zeigt Hausaufgaben, Anwesenheit, nächste Stunde, Zahlungen und neueste Notiz.'
                        )}
                      </p>
                      <button
                        type="button"
                        disabled={portalBusy}
                        onClick={() => void handlePortalCreate()}
                        className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-primary text-white text-xs font-black cursor-pointer disabled:opacity-50 flex items-center gap-2"
                      >
                        <Link2 className="w-4 h-4" />
                        {_t('إنشاء رابط المتابعة', 'Create follow-up link', 'Follow-up-Link erstellen')}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2" dir="ltr">
                        {portalLink}
                      </p>
                      <p className="text-[11px] text-text-muted font-bold">
                        {_t('آخر تحديث للبيانات:', 'Last data update:', 'Letzte Datenaktualisierung:')}{' '}
                        {portalLastSnapshotAt
                          ? new Date(portalLastSnapshotAt).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Cairo' })
                          : _t('لسه متنشرتش', 'Not published yet', 'Noch nicht veröffentlicht')}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={portalBusy}
                          onClick={() => void handlePortalCopy()}
                          className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {_t('نسخ الرابط', 'Copy link', 'Link kopieren')}
                        </button>
                        <button
                          type="button"
                          disabled={portalBusy}
                          onClick={handlePortalWhatsApp}
                          className="min-h-[44px] px-3 py-2 rounded-xl bg-primary text-white text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          {_t('إرسال واتساب', 'Send WhatsApp', 'Per WhatsApp senden')}
                        </button>
                        <button
                          type="button"
                          disabled={portalBusy}
                          onClick={() => void handlePortalUpdateNow()}
                          className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          {_t('تحديث البيانات الآن', 'Update data now', 'Daten jetzt aktualisieren')}
                        </button>
                        {portalConfirm === 'regenerate' ? (
                          <span className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={portalBusy}
                              onClick={() => void handlePortalRegenerate()}
                              className="min-h-[44px] px-3 py-2 rounded-xl bg-amber-600 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                            >
                              {_t('تأكيد إعادة التوليد؟', 'Confirm regenerate?', 'Wirklich neu generieren?')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPortalConfirm(null)}
                              className="min-h-[44px] px-2 py-2 rounded-xl text-[11px] font-bold cursor-pointer"
                            >
                              {_t('إلغاء', 'Cancel', 'Abbrechen')}
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={portalBusy}
                            onClick={() => setPortalConfirm('regenerate')}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {_t('إعادة توليد', 'Regenerate', 'Neu generieren')}
                          </button>
                        )}
                        {portalConfirm === 'revoke' ? (
                          <span className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={portalBusy}
                              onClick={() => void handlePortalRevoke()}
                              className="min-h-[44px] px-3 py-2 rounded-xl bg-red-600 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                            >
                              {_t('تأكيد الإلغاء؟', 'Confirm revoke?', 'Wirklich widerrufen?')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPortalConfirm(null)}
                              className="min-h-[44px] px-2 py-2 rounded-xl text-[11px] font-bold cursor-pointer"
                            >
                              {_t('إلغاء', 'Cancel', 'Abbrechen')}
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={portalBusy}
                            onClick={() => setPortalConfirm('revoke')}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {_t('إلغاء الرابط', 'Revoke link', 'Link widerrufen')}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  {portalNotice ? (
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">{portalNotice}</p>
                  ) : null}
                </div>

                {/* Security Bottom Notice matching mockup */}
                <div className="p-3 bg-primary-soft/40 border border-primary-border/40 rounded-2xl flex items-center justify-between text-xs text-primary font-bold">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4.5 h-4.5 text-primary" />
                    <span>Alle Daten werden sicher gespeichert und regelmäßig gesichert.</span>
                  </div>
                  <Lock className="w-4 h-4 opacity-70" />
                </div>
              </div>
            )}

            {/* ATTENDANCE TAB */}
            {activeTab === 'attendance' && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2 text-center text-xs font-bold">
                  <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/20 rounded-xl border border-emerald-100 dark:border-emerald-900/30 text-emerald-600 dark:text-emerald-400">
                    <span className="block text-[9px] uppercase tracking-wider text-slate-400">Anwesend</span>
                    <span className="text-lg font-black font-mono">{presentCount}</span>
                  </div>
                  <div className="p-2.5 bg-amber-50 dark:bg-amber-950/20 rounded-xl border border-amber-100 dark:border-amber-900/30 text-amber-600 dark:text-amber-400">
                    <span className="block text-[9px] uppercase tracking-wider text-slate-400">Verspätet</span>
                    <span className="text-lg font-black font-mono">{lateCount}</span>
                  </div>
                  <div className="p-2.5 bg-red-50 dark:bg-red-950/20 rounded-xl border border-red-100 dark:border-red-900/30 text-red-600 dark:text-red-400">
                    <span className="block text-[9px] uppercase tracking-wider text-slate-400">Abwesend</span>
                    <span className="text-lg font-black font-mono">{absentCount}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Anwesenheitsprotokoll</h4>
                  {studentLessons.length === 0 ? (
                    <p className="text-xs text-text-muted/70 italic text-center py-4">Noch keine Sitzungen vorhanden.</p>
                  ) : (
                    studentLessons.map((l) => {
                      const status = l.report?.studentAttendance?.[student.id] || l.report?.attendanceStatus || 'present';
                      return (
                        <div key={l.id} className="p-3 bg-slate-50/50 dark:bg-slate-800/30 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                          <div>
                            <p className="font-extrabold text-slate-800 dark:text-white">{l.title}</p>
                            <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">{l.date} • {l.time} Uhr</p>
                          </div>
                          <span className={`px-2.5 py-1 rounded-lg font-black text-[11px] ${
                            status === 'present' ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400' :
                            status === 'late' ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400' :
                            'bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400'
                          }`}>
                            {status === 'present' ? 'Anwesend' : status === 'late' ? 'Verspätet' : 'Abwesend'}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* SCORES & HOMEWORK TAB */}
            {activeTab === 'scores' && (
              <div className="space-y-3">
                <h3 className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Hausaufgaben & Prüfungsergebnisse</h3>
                {studentLessons.filter(l => l.report?.homeworkTitle || l.report?.studentDictationGrade?.[student.id] || l.report?.studentExamGrade?.[student.id]).length === 0 ? (
                  <p className="text-xs text-text-muted/70 italic text-center py-4">Keine Prüfungsergebnisse oder Hausaufgaben verzeichnet.</p>
                ) : (
                  studentLessons.map((l) => {
                    const isStudentAbsent = l.report?.studentAttendance?.[student.id] === 'absent' || 
                      (l.studentId === student.id && l.report?.attendanceStatus === 'absent');
                    const hwDone = isStudentAbsent ? undefined : l.report?.studentHomeworkDone?.[student.id];
                    const dictationGrade = isStudentAbsent ? undefined : l.report?.studentDictationGrade?.[student.id];
                    const examGrade = isStudentAbsent ? undefined : l.report?.studentExamGrade?.[student.id];
                    const remark = l.report?.studentNotes?.[student.id];

                    if (!isStudentAbsent && !hwDone && dictationGrade === undefined && examGrade === undefined && !remark) return null;

                    return (
                      <div key={l.id} className="p-3.5 bg-slate-50/50 dark:bg-slate-800/30 rounded-2xl border border-slate-100 dark:border-slate-800 text-xs space-y-2">
                        <div className="flex items-center justify-between font-extrabold border-b border-slate-100 dark:border-slate-800 pb-1.5">
                          <span className="text-slate-800 dark:text-white">{l.title}</span>
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">{l.date}</span>
                        </div>
                        
                        {isStudentAbsent ? (
                          <div className="p-2 bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 rounded-xl border border-red-200 dark:border-red-900/40 text-center font-bold text-[11px]">
                            {_t('❌ غائب عن الحصة (لم تسجل درجات أو واجبات)', '❌ Absent from lesson (No grades recorded)', '❌ Fehlend')}
                          </div>
                        ) : (
                        <div className="grid grid-cols-2 gap-2 text-[11px] font-bold">
                          {hwDone !== undefined && (
                            <div className="flex items-center justify-between p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                              <span className="text-slate-400">{_t('الواجب السابق:', 'Previous Homework:', 'Hausaufgabe:')}</span>
                              <span className={hwDone === 'yes' ? 'text-emerald-600' : 'text-red-500'}>
                                {hwDone === 'yes' ? _t('تم الحل 👍', 'Done 👍', 'Erledigt 👍') : _t('لم يحل 👎', 'Not Done 👎', 'Nicht erledigt 👎')}
                              </span>
                            </div>
                          )}

                          {dictationGrade !== undefined && (
                            <div className="flex items-center justify-between p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                              <span className="text-slate-400">{_t('درجة الإملاء:', 'Dictation:', 'Diktat:')}</span>
                              <span className={`font-mono ${dictationGrade === -1 ? 'text-amber-600 dark:text-amber-400 text-[10px] font-bold' : 'text-primary'}`}>
                                {dictationGrade === -1 ? _t('مكانش فيه', 'None', 'Keine') : `${dictationGrade} / 10`}
                              </span>
                            </div>
                          )}

                          {examGrade !== undefined && (
                            <div className="flex items-center justify-between p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                              <span className="text-slate-400">{_t('درجة الامتحان:', 'Exam Grade:', 'Prüfungsnote:')}</span>
                              <span className={`font-mono ${examGrade === -1 ? 'text-amber-600 dark:text-amber-400 text-[10px] font-bold' : 'text-primary'}`}>
                                {examGrade === -1 ? _t('مكانش فيه', 'None', 'Keine') : `${examGrade} / 10`}
                              </span>
                            </div>
                          )}
                        </div>
                        )}

                        {remark && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 italic pt-1">
                            <span className="font-extrabold block text-[10px] text-slate-400 uppercase tracking-widest not-italic mb-0.5">{_t('ملاحظات الحصة', 'Session Notes', 'Notizen')}</span>
                            &ldquo;{remark}&rdquo;
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* PAYMENTS TAB */}
            {activeTab === 'payments' && (
              <div className="space-y-2">
                <h3 className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Zahlungshistorie (Payment History)</h3>
                {studentPayments.length === 0 ? (
                  <p className="text-xs text-text-muted/70 italic text-center py-4">Keine Zahlungsunterlagen vorhanden.</p>
                ) : (
                  studentPayments.map((p) => (
                    <div key={p.id} className="p-3 bg-slate-50/50 dark:bg-slate-800/30 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-extrabold text-slate-800 dark:text-white">{p.groupName}</p>
                        <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">Fällig am: {p.dueDate}</p>
                      </div>
                      <span className={`font-mono font-black text-xs px-2 py-1 rounded-lg ${p.status === 'paid' ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'}`}>
                        {/* Review20 money P4: paid shows what was collected,
                            open shows the net still owed — never gross. */}
                        {(p.status === 'paid'
                          ? (Number(p.amountPaid) || Math.max(0, (p.amountDue || 0) - (p.discountAmount || 0)))
                          : Math.max(0, Math.round(((p.amountDue || 0) - (Number(p.amountPaid) || 0) - (Number(p.discountAmount) || 0)) * 100) / 100)
                        )} {profile.currency} ({(p.status || '').toUpperCase()})
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* FILES & DOCUMENTS TAB */}
            {activeTab === 'files' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Dokumente</h3>
                  
                  {/* Category selector */}
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value as 'homework' | 'exam' | 'doc')}
                    className="min-h-[44px] px-2 py-1 bg-surface-hover border border-surface-border rounded-lg text-[11px] font-bold"
                  >
                    <option value="homework">Homework File</option>
                    <option value="exam">Exam File</option>
                    <option value="doc">Student Doc</option>
                  </select>
                </div>

                {/* Upload Input */}
                <label className="border-2 border-dashed border-primary-border dark:border-primary-border/40 hover:border-primary bg-primary-soft dark:bg-primary-soft/10 rounded-2xl p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-colors">
                  <Upload className="w-7 h-7 text-primary mb-1.5 animate-bounce" />
                  <span className="text-xs font-black text-slate-800 dark:text-slate-200">
                    Klicken zum Hochladen (Upload PDF / Document)
                  </span>
                  <span className="text-[10px] text-slate-400 mt-0.5">PDF, Word, PNG oder Exam Dokumente</span>
                  <input type="file" onChange={handleFileUpload} className="hidden" />
                </label>

                {/* Uploaded Files List */}
                <div className="space-y-2">
                  {(student.documents || []).length === 0 ? (
                    <p className="text-xs text-text-muted/70 text-center py-4 italic">
                      Keine Dokumente hochgeladen.
                    </p>
                  ) : (
                    (student.documents || []).map((doc) => (
                      <div
                        key={doc.id}
                        className="p-3 bg-slate-50/50 dark:bg-slate-800/30 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="p-2 bg-primary-soft dark:bg-primary-soft text-primary rounded-xl">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="font-extrabold text-slate-800 dark:text-white line-clamp-1">{doc.fileName}</p>
                            <p className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold">
                              {doc.fileSize} • {doc.uploadedAt} • <span className="uppercase font-bold text-primary">{doc.category}</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <a
                            href={doc.url}
                            download={doc.fileName}
                            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors text-primary"
                            title="Herunterladen"
                          >
                            <Download className="w-4 h-4" />
                          </a>
                          <button
                            onClick={() => deleteStudentDocument(student.id, doc.id)}
                            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 hover:bg-red-100 text-red-600 rounded-lg transition-colors cursor-pointer"
                            title="Löschen"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* CERTIFICATES TAB */}
            {activeTab === 'certificates' && (
              <div className="space-y-4">
                {/* Header with quick action */}
                <div className="flex items-center justify-between p-3.5 bg-amber-500/10 dark:bg-amber-500/10 border border-amber-500/20 rounded-2xl">
                  <div className="flex items-center gap-2.5">
                    <Award className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <div>
                      <h4 className="font-black text-xs text-text-main">
                        {_t('سجل شهادات وتكريم الطالب', 'Student Certificates & Honors', 'Zertifikate & Ehrungen')}
                      </h4>
                      <p className="text-[10px] text-text-muted">
                        {studentCertificates.length} {_t('شهادات تم إصدارها', 'certificates issued', 'Zertifikate ausgestellt')}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsIssueCertModalOpen(true)}
                    className="min-h-[44px] px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-black text-xs flex items-center gap-1 shadow-xs transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{_t('شهادة بضغطة واحدة', 'One-tap certificate', 'Zertifikat mit einem Klick')}</span>
                  </button>
                </div>

                {/* Latin Name on Certificate Setting */}
                <div className="p-3 bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-black text-slate-700 dark:text-slate-300">
                      {_t('الاسم بالإنجليزية / اللاتينية للشهادات:', 'Name on Certificate (Latin):', 'Name auf dem Zertifikat (Latein):')}
                    </label>
                    {latinSavedToast && (
                      <span className="text-[10px] font-bold text-emerald-500 flex items-center gap-1">
                        <Check className="w-3 h-3" /> {latinSavedToast}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={latinNameInput}
                      onChange={e => setLatinNameInput(e.target.value)}
                      placeholder="e.g. Ahmed Ali"
                      className="min-h-[44px] flex-1 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-white focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!latinNameInput.trim()) { inAppToast(_t('الاسم بالإنجليزية لا يمكن أن يكون فارغاً', 'English name cannot be empty', 'Englischer Name darf nicht leer sein')); return; }
                        updateStudentCertificateName(student.id, latinNameInput.trim());
                        showLatinSavedToast(_t('تم الحفظ', 'Saved', 'Gespeichert'), 2000);
                      }}
                      className="min-h-[44px] px-3 py-1.5 bg-primary text-white text-xs font-bold rounded-xl hover:bg-primary-hover transition-colors cursor-pointer"
                    >
                      {_t('حفظ', 'Save', 'Speichern')}
                    </button>
                  </div>
                </div>

                {/* Certificates List */}
                <div className="space-y-2">
                  {studentCertificates.length === 0 ? (
                    <div className="p-6 text-center bg-slate-50/50 dark:bg-slate-800/30 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-2">
                      <Award className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
                        {_t('لم يتم إصدار شهادات لهذا الطالب حتى الآن', 'No certificates issued for this student yet', 'Noch keine Zertifikate ausgestellt')}
                      </p>
                      <button
                        type="button"
                        onClick={() => setIsIssueCertModalOpen(true)}
                        className="text-xs font-black text-primary hover:underline cursor-pointer"
                      >
                        {_t('انقر هنا لإصدار أول شهادة تقدير 🏆', 'Click here to issue first certificate 🏆', 'Erstes Zertifikat jetzt ausstellen 🏆')}
                      </button>
                    </div>
                  ) : (
                    studentCertificates.map(cert => (
                      <div
                        key={cert.id}
                        className="p-3 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl flex items-center justify-between gap-2 shadow-2xs hover:border-slate-200 transition-all"
                      >
                        <div
                          onClick={() => setPreviewCert(cert)}
                          className="min-w-0 cursor-pointer flex-1"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-black text-xs text-slate-800 dark:text-white truncate">
                              {cert.courseOrLevelTitle}
                            </span>
                            <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                              {cert.language}
                            </span>
                          </div>
                          <span className="block text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                            {cert.issueDate} • {cert.instructorName}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPreviewCert(cert)}
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-400 hover:text-primary transition-colors cursor-pointer"
                            title="View"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void runCertExport(`${cert.id}:pdf`, () => downloadCertificatePDF(cert))}
                            disabled={certExportBusy} aria-busy={certExportBusyKey === `${cert.id}:pdf`}
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-400 hover:text-primary transition-colors cursor-pointer disabled:opacity-50"
                            title="Download PDF"
                          >
                            {certExportBusyKey === `${cert.id}:pdf` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => void runCertExport(`${cert.id}:whatsapp`, () => shareCertificateWhatsApp(cert, student.parentPhone || student.studentPhone))}
                            disabled={certExportBusy} aria-busy={certExportBusyKey === `${cert.id}:whatsapp`}
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-400 hover:text-emerald-500 transition-colors cursor-pointer disabled:opacity-50"
                            title="Share WhatsApp"
                          >
                            {certExportBusyKey === `${cert.id}:whatsapp` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* RECORDINGS TAB */}
            {activeTab === 'recordings' && (
              <div className="space-y-4">
                {/* Header with Grain Quick Access */}
                <div className="flex items-center justify-between p-3.5 bg-primary-soft/40 border border-primary-border/40 rounded-2xl">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Video className="w-5 h-5 text-primary shrink-0" />
                    <div className="min-w-0">
                      <h4 className="font-black text-xs text-text-main truncate">
                        {_t('تسجيلات حصص الطالب', 'Student Lesson Recordings', 'Schüler-Aufnahmen')}
                      </h4>
                      <p className="text-[10px] text-text-muted truncate">
                        {studentRecordings.length} {_t('تسجيلات متاحة لمشاهدتها ومشاركتها', 'recordings available', 'Aufnahmen verfügbar')}
                      </p>
                    </div>
                  </div>

                  <a
                    href="https://grain.com/app/meetings"
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-[44px] px-3 py-1.5 bg-primary hover:bg-primary-hover text-white rounded-xl font-black text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Grain</span>
                  </a>
                </div>

                {/* Recordings List */}
                <div className="space-y-2.5">
                  {studentRecordings.length === 0 ? (
                    <div className="p-8 text-center bg-slate-50 dark:bg-slate-800/20 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                      <Video className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        {_t('لا توجد تسجيلات محفوظة لحصص هذا الطالب حتى الآن', 'No recordings saved for this student yet', 'Noch keine Aufnahmen vorhanden')}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-1">
                        {_t('عند تسجيل تقرير الحصة وإضافة رابط Grain أو غيره، ستظهر هنا تلقائياً', 'Recordings added to lesson reports will appear here automatically', 'Werden automatisch aus den Berichten geladen')}
                      </p>
                    </div>
                  ) : (
                    studentRecordings.map((lesson) => {
                      const r1 = lesson.recordingLink?.trim() || lesson.report?.recordingLink?.trim();
                      const r2 = lesson.recordingLink2?.trim() || lesson.report?.recordingLink2?.trim();
                      const attStatus = lesson.report?.studentAttendance?.[student.id] || (lesson.studentId === student.id ? lesson.report?.attendanceStatus : undefined);

                      return (
                        <div
                          key={lesson.id}
                          className="p-3.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-3xs hover:border-primary/40 transition-all space-y-2.5"
                        >
                          {/* Top: Session Badge, Title, Date & Time */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="px-2 py-0.5 bg-primary/10 text-primary font-black text-[10px] rounded-md shrink-0 font-mono">
                                {lesson.sessionNumber ? `${_t('حصة', 'Session', 'Lektion')} ${getLessonCycleDisplay(lesson, { group: assignedGroup, student }).sessionNumber}` : `${lesson.date}`}
                              </span>
                              <span className="text-xs font-black text-slate-800 dark:text-white truncate">
                                {lesson.title || lesson.groupName}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {attStatus && (
                                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                                  attStatus === 'present' 
                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400' 
                                    : attStatus === 'late'
                                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                                    : 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                                }`}>
                                  {attStatus === 'present' ? _t('حاضر', 'Present', 'Anwesend') : attStatus === 'late' ? _t('متأخر', 'Late', 'Verspätet') : _t('غائب', 'Absent', 'Abwesend')}
                                </span>
                              )}
                              <span className="text-[10px] text-slate-400 font-bold font-mono">
                                {lesson.date}{lesson.time ? ` • ${lesson.time}` : ''}
                              </span>
                            </div>
                          </div>

                          {/* Grain Verified Metadata Badge & Duration */}
                          {(lesson.grainMeta?.recordingTitle || lesson.grainMeta?.durationMinutes) && (
                            <div className="flex items-center gap-2 text-[10px] text-purple-700 dark:text-purple-300 bg-purple-50/60 dark:bg-purple-950/30 px-2.5 py-1 rounded-lg border border-purple-100 dark:border-purple-900/40">
                              <Video className="w-3 h-3 shrink-0 text-purple-600" />
                              <span className="font-bold truncate">
                                {lesson.grainMeta?.recordingTitle || _t('تسجيل Grain مرتبط', 'Linked Grain Recording', 'Verknüpfte Grain-Aufnahme')}
                              </span>
                              {lesson.grainMeta?.durationMinutes ? (
                                <span className="font-mono text-[10px] text-purple-600 dark:text-purple-400 shrink-0">
                                  • {lesson.grainMeta.durationMinutes} min
                                </span>
                              ) : null}
                            </div>
                          )}

                          {/* Homework / Topic summary */}
                          {(lesson.report?.homeworkTitle || lesson.whatWasTaught) && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 font-medium line-clamp-1">
                              <span className="font-bold text-slate-800 dark:text-white">{_t('موضوع الحصة: ', 'Topic: ', 'Thema: ')}</span>
                              {lesson.report?.homeworkTitle || lesson.whatWasTaught}
                            </p>
                          )}

                          {/* Teacher-approved Grain summary (only shown if approved by teacher, never raw transcript) */}
                          {(lesson.grainMeta?.approvedSummary || lesson.report?.grainMeta?.approvedSummary) && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 px-2.5 py-1.5 rounded-lg border border-slate-100 dark:border-slate-800">
                              <span className="font-bold text-slate-800 dark:text-white">
                                {_t('ملخص الحصة المعتمد: ', 'Approved Lesson Summary: ', 'Bestätigte Zusammenfassung: ')}
                              </span>
                              {lesson.grainMeta?.approvedSummary || lesson.report?.grainMeta?.approvedSummary}
                            </p>
                          )}

                          {/* Recording Links & Actions */}
                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                            {r1 && (
                              <div className="inline-flex items-center gap-1 bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-900/50 rounded-xl p-1">
                                <a
                                  href={r1}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="min-h-[44px] px-2.5 py-1 bg-violet-600 hover:bg-violet-700 text-white font-black text-xs rounded-lg transition-all flex items-center gap-1 shadow-2xs"
                                >
                                  <Play className="w-3 h-3 fill-white" />
                                  <span>{r2 ? _t('مشاهدة الجزء 1', 'Watch Part 1', 'Teil 1 ansehen') : _t('مشاهدة التسجيل', 'Watch Recording', 'Aufnahme ansehen')}</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleCopyStudentRecLink(lesson.id, r1)}
                                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 hover:bg-violet-200 dark:hover:bg-violet-900/50 text-violet-700 dark:text-violet-300 rounded-lg cursor-pointer transition-colors"
                                  title={_t('نسخ رابط التسجيل', 'Copy Link', 'Link kopieren')}
                                >
                                  {copiedRecId === `${lesson.id}_${r1}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            )}

                            {r2 && (
                              <div className="inline-flex items-center gap-1 bg-fuchsia-50 dark:bg-fuchsia-950/30 border border-fuchsia-200 dark:border-fuchsia-900/50 rounded-xl p-1">
                                <a
                                  href={r2}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="min-h-[44px] px-2.5 py-1 bg-fuchsia-600 hover:bg-fuchsia-700 text-white font-black text-xs rounded-lg transition-all flex items-center gap-1 shadow-2xs"
                                >
                                  <Play className="w-3 h-3 fill-white" />
                                  <span>{_t('مشاهدة الجزء 2', 'Watch Part 2', 'Teil 2 ansehen')}</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleCopyStudentRecLink(lesson.id, r2)}
                                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 hover:bg-fuchsia-200 dark:hover:bg-fuchsia-900/50 text-fuchsia-700 dark:text-fuchsia-300 rounded-lg cursor-pointer transition-colors"
                                  title={_t('نسخ رابط الجزء 2', 'Copy Part 2 Link', 'Link kopieren')}
                                >
                                  {copiedRecId === `${lesson.id}_${r2}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            )}

                            {/* Direct WhatsApp Share to student / parent */}
                            <button
                              type="button"
                              onClick={() => handleShareStudentRecWhatsApp(lesson)}
                              className="min-h-[44px] px-3 py-1 bg-primary hover:bg-primary-hover text-white font-bold text-xs rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs ml-auto"
                              title={_t('إرسال التسجيل عبر واتساب', 'Send via WhatsApp', 'Per WhatsApp senden')}
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>{_t('إرسال لواتساب الطالب', 'Share WhatsApp', 'Per WhatsApp')}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* EDIT STUDENT DATA TAB */}
            {activeTab === 'edit' && (
              <form onSubmit={handleSaveStudent} className="space-y-3.5 pt-1">
                {/* Change Tracker Summary Banner */}
                <div className={`p-3 rounded-2xl border transition-all flex items-center justify-between gap-2 shadow-2xs ${
                  modifiedFieldsCount > 0 
                    ? 'bg-amber-500/10 dark:bg-amber-950/40 border-amber-500/30' 
                    : 'bg-surface-hover border-surface-border'
                }`}>
                  <div className="flex items-center gap-2 min-w-0">
                    <div className={`p-1.5 rounded-xl shrink-0 ${
                      modifiedFieldsCount > 0 
                        ? 'bg-amber-500 text-white shadow-2xs' 
                        : 'bg-surface border border-surface-border text-text-muted'
                    }`}>
                      <RefreshCw className={`w-4 h-4 ${modifiedFieldsCount > 0 ? 'animate-spin-slow' : ''}`} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-xs font-black text-text-main truncate">
                          {modifiedFieldsCount > 0 
                            ? _t(`تم تعديل ${modifiedFieldsCount} من الحقول`, `${modifiedFieldsCount} fields modified`, `${modifiedFieldsCount} Felder geändert`)
                            : _t('لم يتم إدخال أي تعديلات حتى الآن', 'No field modifications yet', 'Keine Änderungen bisher')}
                        </h4>
                        {modifiedFieldsCount > 0 ? (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500 text-white animate-pulse">
                            {_t('مُعدَّل', 'Modified', 'Geändert')}
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-surface border border-surface-border text-text-muted">
                            {_t('غير مُعدَّل', 'Untouched', 'Unverändert')}
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-text-muted truncate mt-0.5">
                        {modifiedFieldsCount > 0
                          ? _t('تم تعليق الحقول المعدلة بشارة صفراء، يمكنك التراجع عن أي حقل على حدة', 'Modified fields are tagged in amber. Revert individually or all at once.', 'Geänderte Felder sind hervorgehoben.')
                          : _t('عدِّل أي حقل لتمييزه ومتابعة ما قمت بتغييره قبل الحفظ', 'Change any field to track modified vs unchanged data.', 'Ändern Sie ein Feld zur Verfolgung.')}
                      </p>
                    </div>
                  </div>

                  {modifiedFieldsCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetAllEdits}
                      className="min-h-[44px] px-2.5 py-1.5 bg-surface hover:bg-surface-hover text-rose-600 dark:text-rose-400 border border-surface-border hover:border-rose-300 rounded-xl text-xs font-extrabold transition-all cursor-pointer shrink-0 flex items-center gap-1 shadow-2xs"
                      title={_t('استعادة القيمة الأصلية لكافة الحقول', 'Revert all fields to initial state', 'Alle zurücksetzen')}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{_t('تراجع عن الكل', 'Revert All', 'Alle zurücksetzen')}</span>
                    </button>
                  )}
                </div>

                {/* Student Name & English Name */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>{_t('اسم الطالب (Student Name) *', 'Student Name *', 'Schüler Name *')}</span>
                        {isNameDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => setEditName(student.name)} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                      {editName.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            const formatted = ensureTwoPartName(editName);
                            setEditName(formatted);
                            if (!editCertificateName.trim() || editCertificateName === transliterateArabicNameToEnglish(editName)) {
                              setEditCertificateName(transliterateArabicNameToEnglish(formatted));
                            }
                          }}
                          className="min-h-[44px] text-[10px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3 text-primary" />
                          <span>{_t('ضبط كاسم ثنائي', '2-Part Name', '2-Teiliger Name')}</span>
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className={`min-h-[44px] w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white transition-all ${
                        isNameDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                      }`}
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>{_t('الاسم بالإنجليزية للشهادات', 'English Name for Certificates', 'Englischer Name für Zertifikate')}</span>
                        {isCertificateNameDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => setEditCertificateName(student.certificateName || '')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                      {editCertificateName.trim() && (
                        <button
                          type="button"
                          onClick={() => setEditCertificateName(ensureTwoPartName(editCertificateName))}
                          className="min-h-[44px] text-[10px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3 text-primary" />
                          <span>{_t('ضبط كاسم ثنائي', '2-Part Name', '2-Teiliger Name')}</span>
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={editCertificateName}
                      onChange={(e) => setEditCertificateName(e.target.value)}
                      placeholder="e.g. Ahmed Ali"
                      className={`min-h-[44px] w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white font-mono tracking-wide transition-all ${
                        isCertificateNameDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                      }`}
                    />
                  </div>
                </div>

                {/* Gender Toggle */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <span>{_t('جنس الطالب (Gender)', 'Gender', 'Geschlecht')}</span>
                      {isGenderDiff ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                          <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                          <button type="button" onClick={() => setEditGender(initialGender)} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                      )}
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setEditGender('male')}
                      className={`min-h-[44px] py-2 px-3 rounded-xl text-xs font-black border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        editGender === 'male'
                          ? 'bg-primary text-white border-primary shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <span>👦</span>
                      <span>{_t('ولد (طالب)', 'Boy', 'Junge')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditGender('female')}
                      className={`min-h-[44px] py-2 px-3 rounded-xl text-xs font-black border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        editGender === 'female'
                          ? 'bg-rose-600 text-white border-rose-500 shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <span>👧</span>
                      <span>{_t('بنت (طالبة)', 'Girl', 'Mädchen')}</span>
                    </button>
                  </div>
                </div>

                {/* Group & Grade */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>Zugewiesene Gruppe (Group)</span>
                        {isGroupDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => setEditGroupId(currentStudent.groupId || '')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                    </div>
                    <select
                      value={editGroupId}
                      onChange={(e) => setEditGroupId(e.target.value)}
                      className={`min-h-[44px] w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white transition-all ${
                        isGroupDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                      }`}
                    >
                      {/* FIX165-B: only selectable groups + explicit
                          no-group; current group stays visible (disabled)
                          if archived/deleted so the select never lies. */}
                      <option value="">{_t('بدون مجموعة', 'No group', 'Keine Gruppe')}</option>
                      {filterSelectableGroups(groups).map(g => (
                        <option key={g.id} value={g.id}>
                          {g.name} ({g.grade})
                        </option>
                      ))}
                      {editGroupId && !isSelectableGroup(groups.find(g => g.id === editGroupId)) && (
                        <option value={editGroupId} disabled>
                          {groups.find(g => g.id === editGroupId)
                            ? `${groups.find(g => g.id === editGroupId)!.name} (${_t('مؤرشفة/محذوفة', 'archived/deleted', 'archiviert/gelöscht')})`
                            : _t('مجموعة غير موجودة', 'Missing group', 'Fehlende Gruppe')}
                        </option>
                      )}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>{_t('المستوى / الصف الدراسي', 'Grade / Course Level', 'Klassenstufe / Niveau')}</span>
                        {isGradeDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => setEditGrade(student.grade)} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                    </div>
                    <select
                      value={editGrade}
                      onChange={(e) => setEditGrade(e.target.value as GradeLevel)}
                      className={`min-h-[44px] w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white transition-all ${
                        isGradeDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                      }`}
                    >
                      <optgroup label={_t('مستويات الكورسات واللغات (Courses)', 'Course Levels (Language)', 'Sprachniveaus')}>
                        {COURSE_LEVELS.map(g => (
                          <option key={g} value={g}>
                            {g} - {_t(g === 'A1' ? 'A1 (مبتدئ أول)' : g === 'A2' ? 'A2 (مبتدئ متقدم)' : g === 'B1' ? 'B1 (متوسط أول)' : g === 'B2' ? 'B2 (متوسط متقدم)' : g === 'C1' ? 'C1 (متقدم)' : 'C2 (متقن)', g, g)}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label={_t('الصفوف المدرسية (School Grades)', 'School Grades', 'Schulklassen')}>
                        {SCHOOL_GRADES.map(g => (
                          <option key={g} value={g}>{g}</option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                </div>

                {/* School (free text, optional) */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label htmlFor="fld-studentprofile-school" className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <span>{_t('المدرسة (اختياري)', 'School (optional)', 'Schule (optional)')}</span>
                      {isSchoolDiff ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                          <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                          <button type="button" onClick={() => setEditSchool(currentStudent.school || '')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                      )}
                    </label>
                  </div>
                  <input
                    id="fld-studentprofile-school"
                    type="text"
                    list="dl-student-school-suggestions"
                    placeholder={_t('اسم المدرسة', 'School name', 'Name der Schule')}
                    value={editSchool}
                    onChange={(e) => setEditSchool(e.target.value)}
                    className={`min-h-[44px] w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white transition-all ${
                      isSchoolDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                    }`}
                  />
                  <datalist id="dl-student-school-suggestions">
                    {schoolSuggestions.map(s => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>

                {/* Curriculum type (free text, optional) */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label htmlFor="fld-studentprofile-curriculumtype" className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <span>{_t('نوع المنهج (اختياري)', 'Curriculum type (optional)', 'Lehrplantyp (optional)')}</span>
                      {isCurriculumTypeDiff ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                          <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                          <button type="button" onClick={() => setEditCurriculumType(currentStudent.curriculumType || '')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                      )}
                    </label>
                  </div>
                  <input
                    id="fld-studentprofile-curriculumtype"
                    type="text"
                    list="dl-student-curriculumtype-suggestions"
                    placeholder={_t('اسم المنهج / الكتاب', 'Curriculum / book name', 'Name des Lehrplans / Buchs')}
                    value={editCurriculumType}
                    onChange={(e) => setEditCurriculumType(e.target.value)}
                    className={`min-h-[44px] w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white transition-all ${
                      isCurriculumTypeDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                    }`}
                  />
                  <datalist id="dl-student-curriculumtype-suggestions">
                    {curriculumTypeSuggestions.map(s => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>

                {/* Alternating Week Attendance Selector */}
                <div className={`space-y-1.5 p-3 rounded-xl border transition-all ${
                  isScheduleDiff ? 'bg-amber-500/5 dark:bg-amber-950/20 border-amber-500/40 ring-2 ring-amber-500/30' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                }`}>
                  <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Repeat className="w-3.5 h-3.5 text-primary" />
                      {_t('نظام حضور الطالب (أسبوعي / أسبوع وآسبوع)', 'Attendance Recurrence (Weekly / Bi-weekly)', 'Teilnahme-Rhythmus')}
                    </span>
                    {isScheduleDiff ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                        <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                        <button type="button" onClick={() => setEditScheduleRecurrence(student.scheduleRecurrence || 'weekly')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-500 font-normal">
                        {_t('أسبوع آه وأسبوع لأ', 'Alternating weeks', 'Alle 2 Wochen')}
                      </span>
                    )}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditScheduleRecurrence('weekly')}
                      className={`min-h-[44px] py-2 px-1.5 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                        editScheduleRecurrence === 'weekly'
                          ? 'bg-primary text-white border-primary shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div>{_t('كل أسبوع', 'Every Week', 'Jede Woche')}</div>
                      <div className="text-[9px] opacity-80 font-normal">{_t('حضور أسبوعي', 'Weekly', 'Wöchentlich')}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditScheduleRecurrence('biweekly_a')}
                      className={`min-h-[44px] py-2 px-1.5 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                        editScheduleRecurrence === 'biweekly_a'
                          ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div>🅰️ {_t('أسبوع (أ)', 'Week A', 'Woche A')}</div>
                      <div className="text-[9px] opacity-80 font-normal">{_t('هذا الأسبوع', 'This week', 'Diese Woche')}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditScheduleRecurrence('biweekly_b')}
                      className={`min-h-[44px] py-2 px-1.5 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                        editScheduleRecurrence === 'biweekly_b'
                          ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div>🅱️ {_t('أسبوع (ب)', 'Week B', 'Woche B')}</div>
                      <div className="text-[9px] opacity-80 font-normal">{_t('الأسبوع القادم', 'Next week', 'Nächste Woche')}</div>
                    </button>
                  </div>
                  {editScheduleRecurrence === 'biweekly_a' && (
                    <p className="text-[10px] text-primary font-medium mt-1">
                      {_t('يحضر هذا الطالب في أسبوع (أ) فقط بالتناوب. متوافق مع جدول الحصص والمالية.', 'Attends on Week A only. Synced with schedule & finance.', 'Nimmt nur an Woche A teil.')}
                    </p>
                  )}
                  {editScheduleRecurrence === 'biweekly_b' && (
                    <p className="text-[10px] text-primary font-medium mt-1">
                      {_t('يحضر هذا الطالب في أسبوع (ب) فقط بالتناوب. متوافق مع جدول الحصص والمالية.', 'Attends on Week B only. Synced with schedule & finance.', 'Nimmt nur an Woche B teil.')}
                    </p>
                  )}
                </div>

                {/* Payment Due Timing — when this student's cycle/package fee is due */}
                <div className={`space-y-1.5 p-3 rounded-xl border transition-all ${
                  isPaymentDueTimingDiff ? 'bg-amber-500/5 dark:bg-amber-950/20 border-amber-500/40 ring-2 ring-amber-500/30' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                }`}>
                  <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <DollarSign className="w-3.5 h-3.5 text-primary" />
                      {_t('الدفع', 'Payment Due', 'Zahlung fällig')}
                    </span>
                    {isPaymentDueTimingDiff ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                        <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                        <button type="button" onClick={() => setEditPaymentDueTiming(resolvePaymentDueTiming(currentStudent))} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-500 font-normal">
                        {_t('موعد استحقاق رسوم السايكل', 'Cycle fee due date', 'Fälligkeit der Paketgebühr')}
                      </span>
                    )}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditPaymentDueTiming('upfront')}
                      className={`min-h-[44px] py-2 px-1.5 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                        editPaymentDueTiming === 'upfront'
                          ? 'bg-primary text-white border-primary shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div>{_t('مقدماً مع بداية السايكل', 'Upfront at cycle start', 'Im Voraus')}</div>
                      <div className="text-[9px] opacity-80 font-normal">{_t('يستحق مع بداية السايكل', 'Due at cycle start', 'Fällig zu Beginn')}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditPaymentDueTiming('on_completion')}
                      className={`min-h-[44px] py-2 px-1.5 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                        editPaymentDueTiming === 'on_completion'
                          ? 'bg-primary text-white border-primary shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div>{_t('مع اكتمال السايكل', 'On cycle completion', 'Nach Abschluss')}</div>
                      <div className="text-[9px] opacity-80 font-normal">{_t('يستحق بعد اكتمال السايكل', 'Due after cycle completes', 'Fällig nach Abschluss')}</div>
                    </button>
                  </div>
                </div>

                {/* Parent Name & Phone */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>Eltern Name (Parent Name)</span>
                        {isParentNameDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => setEditParentName(student.parentName)} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                    </div>
                    <input
                      type="text"
                      value={editParentName}
                      onChange={(e) => setEditParentName(e.target.value)}
                      placeholder="Herr / Frau Ali"
                      className={`min-h-[44px] w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white transition-all ${
                        isParentNameDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                      }`}
                    />
                  </div>

                  <div className={`space-y-1.5 p-2.5 rounded-xl border transition-all ${
                    isParentPhoneDiff ? 'bg-amber-500/5 dark:bg-amber-950/20 border-amber-500/40 ring-2 ring-amber-500/30' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/60 dark:border-slate-800'
                  }`}>
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>{_t('هاتف / يوزر نيم ولي الأمر', 'Parent Phone / WhatsApp Username', 'Eltern Telefon / WhatsApp-User')}</span>
                        {isParentPhoneDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => { setEditParentPhone(student.parentPhone); setEditParentContactType(initialParentContactType); }} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                      <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-0.5 text-[10px] font-bold">
                        <button
                          type="button"
                          onClick={() => {
                            setEditParentContactType('phone');
                            if (editParentPhone.startsWith('@')) setEditParentPhone(editParentPhone.replace(/^@/, ''));
                          }}
                          className={`min-h-[44px] px-2 py-0.5 rounded-md flex items-center gap-1 transition-all cursor-pointer ${
                            editParentContactType === 'phone'
                              ? 'bg-primary text-white shadow-2xs'
                              : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                          }`}
                        >
                          <Phone className="w-2.5 h-2.5" />
                          <span>{_t('هاتف', 'Phone', 'Tel')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditParentContactType('username');
                            if (editParentPhone && !editParentPhone.startsWith('@')) setEditParentPhone(`@${editParentPhone}`);
                          }}
                          className={`min-h-[44px] px-2 py-0.5 rounded-md flex items-center gap-1 transition-all cursor-pointer ${
                            editParentContactType === 'username'
                              ? 'bg-primary text-white shadow-2xs'
                              : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                          }`}
                        >
                          <AtSign className="w-2.5 h-2.5" />
                          <span>{_t('يوزر نيم', 'Username', 'User')}</span>
                        </button>
                      </div>
                    </div>
                    <div className="relative">
                      <div className="absolute inset-y-0 start-0 ps-3 flex items-center pointer-events-none text-slate-400">
                        {editParentContactType === 'username' ? (
                          <AtSign className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <Phone className="w-3.5 h-3.5 text-primary" />
                        )}
                      </div>
                      <input
                        type="text"
                        inputMode={editParentContactType === 'phone' ? 'tel' : 'text'}
                        dir="ltr"
                        value={editParentPhone}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditParentPhone(val);
                          if (val.startsWith('@') || (val.length > 2 && /[a-zA-Z]/.test(val))) {
                            setEditParentContactType('username');
                          }
                        }}
                        placeholder={editParentContactType === 'username' ? '@username (e.g. @ahmed_ali)' : '+20 10...'}
                        className="min-h-[44px] w-full ps-9 pe-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Student Phone & Status */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className={`space-y-1.5 p-2.5 rounded-xl border transition-all ${
                    isStudentPhoneDiff ? 'bg-amber-500/5 dark:bg-amber-950/20 border-amber-500/40 ring-2 ring-amber-500/30' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/60 dark:border-slate-800'
                  }`}>
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>{_t('هاتف / يوزر نيم الطالب (اختياري)', 'Student Direct Phone / Username (Optional)', 'Schüler Telefon / User')}</span>
                        {isStudentPhoneDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => { setEditStudentPhone(student.studentPhone); setEditStudentContactType(initialStudentContactType); }} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                      <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-0.5 text-[10px] font-bold">
                        <button
                          type="button"
                          onClick={() => {
                            setEditStudentContactType('phone');
                            if (editStudentPhone.startsWith('@')) setEditStudentPhone(editStudentPhone.replace(/^@/, ''));
                          }}
                          className={`min-h-[44px] px-2 py-0.5 rounded-md flex items-center gap-1 transition-all cursor-pointer ${
                            editStudentContactType === 'phone'
                              ? 'bg-primary text-white shadow-2xs'
                              : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                          }`}
                        >
                          <Phone className="w-2.5 h-2.5" />
                          <span>{_t('هاتف', 'Phone', 'Tel')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditStudentContactType('username');
                            if (editStudentPhone && !editStudentPhone.startsWith('@')) setEditStudentPhone(`@${editStudentPhone}`);
                          }}
                          className={`min-h-[44px] px-2 py-0.5 rounded-md flex items-center gap-1 transition-all cursor-pointer ${
                            editStudentContactType === 'username'
                              ? 'bg-primary text-white shadow-2xs'
                              : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                          }`}
                        >
                          <AtSign className="w-2.5 h-2.5" />
                          <span>{_t('يوزر نيم', 'Username', 'User')}</span>
                        </button>
                      </div>
                    </div>
                    <div className="relative">
                      <div className="absolute inset-y-0 start-0 ps-3 flex items-center pointer-events-none text-slate-400">
                        {editStudentContactType === 'username' ? (
                          <AtSign className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <Phone className="w-3.5 h-3.5 text-primary" />
                        )}
                      </div>
                      <input
                        type="text"
                        inputMode={editStudentContactType === 'phone' ? 'tel' : 'text'}
                        dir="ltr"
                        value={editStudentPhone}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditStudentPhone(val);
                          if (val.startsWith('@') || (val.length > 2 && /[a-zA-Z]/.test(val))) {
                            setEditStudentContactType('username');
                          }
                        }}
                        placeholder={editStudentContactType === 'username' ? '@student_user' : '+20 11...'}
                        className="min-h-[44px] w-full ps-9 pe-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>Status (Student Status)</span>
                        {isStatusDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => setEditStatus(student.status || 'active')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                    </div>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as 'active' | 'archived')}
                      className={`min-h-[44px] w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white transition-all ${
                        isStatusDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                      }`}
                    >
                      <option value="active">🟢 Aktiv (Active Student)</option>
                      <option value="archived">⚪ Pausiert / Archiviert (Archived)</option>
                    </select>
                  </div>
                </div>

                {/* Notes */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <span>Notizen (Teacher Notes)</span>
                      {isNotesDiff ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                          <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                          <button type="button" onClick={() => setEditNotes(student.notes || '')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                      )}
                    </label>
                  </div>
                  <textarea
                    rows={2}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Notizen zum Schüler, Lernstand..."
                    className={`min-h-[44px] w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white transition-all ${
                      isNotesDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                    }`}
                  />
                </div>

                {saveSuccessToast && (
                  <div className="bg-primary text-white text-xs font-bold p-2.5 rounded-xl flex items-center justify-center gap-2 animate-scale-up">
                    <Check className="w-4 h-4" />
                    <span>{saveSuccessToast}</span>
                  </div>
                )}

                <button
                  type="submit"
                  className="min-h-[44px] w-full bg-primary hover:bg-primary-hover active:scale-[0.99] text-white font-black text-xs py-3 rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>Änderungen Speichern (Save Changes)</span>
                </button>
              </form>
            )}
          </div>
        </div>

      </div>

      <DeleteConfirmModal
        isOpen={isConfirmingDelete}
        itemType="student"
        itemName={student.name}
        alreadyArchived={currentStudent.status === 'archived'}
        recordsSummary={{
          lessonsCount: studentLessons.length,
          paymentsCount: studentPayments.length,
          attendanceCount: studentLessons.filter(l => l.report?.attendanceStatus).length,
        }}
        onConfirmDelete={() => {
          deleteStudent(student.id);
          setIsConfirmingDelete(false);
          onClose();
        }}
        onConfirmArchive={() => {
          archiveStudent(student.id);
          setIsConfirmingDelete(false);
          onClose();
        }}
        onClose={() => setIsConfirmingDelete(false)}
      />

      {/* Certificate Modals */}
      {isIssueCertModalOpen && (
        <CreateCertificateModal
          initialStudentId={student.id}
          prefill={oneTapCertificatePrefill}
          onClose={() => setIsIssueCertModalOpen(false)}
        />
      )}

      {previewCert && (
        <CertificatePreviewModal
          certificate={previewCert}
          onClose={() => setPreviewCert(null)}
        />
      )}
    </DrillInPageShell>
  );
};
