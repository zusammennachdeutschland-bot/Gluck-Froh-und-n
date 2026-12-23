import React, { useState, useRef, useEffect, useMemo } from 'react';
import { DrillInPageShell } from '../../shared/components/DrillInPageShell';
import { useLocalToast } from '../../shared/useLocalToast';
import { useApp } from '../../context/AppContext';
import { studentBelongsToGroup } from '../../utils/studentGroups'; // Team2 two-groups roster
import { CertificateRecord, CertificateTypeKey, CertificateTemplateId, CertificateLanguage, AICertificateBackground } from '../../types';
import {
  CERTIFICATE_CATEGORIES_CONFIG,
  CERTIFICATE_TYPES_CONFIG,
  PRIMARY_CERTIFICATE_TEMPLATES,
  getCertificateDefaultText
} from '../../data/certificateTypes';
import { CertificateRenderer } from './templates/CertificateRenderer';
import { CertificateTemplateThumbnail } from './CertificateTemplateThumbnail';
import { 
  downloadCertificatePDF, 
  downloadCertificateImage, 
  shareCertificateWhatsApp,
  shareCertificate,
  saveCertificateToPhoneFolder
} from '../../utils/certificateExportUtils';
import { resolveCertificateRecipientName, validateCertificateForm, resolveInitialCertificateRecipientName, decideCertificateAttendance, isCertificateRecordGone } from '../../utils/certificateUtils';
import { formatLocalDate } from '../../utils/timeUtils';
import { cleanSelectLabelName } from '../../utils/lessonUtils';
import { getTeacherEnglishName, resolveCertificateTeacherName, TEACHER_BRAND_NAME } from '../../utils/teacherUtils';
import { getSavedAIBackgrounds } from '../../utils/aiBackgroundUtils';
import { getDayNumber } from '../../utils/scheduleUtils';
import {
  X,
  Award,
  Eye,
  Download,
  Share2,
  Sparkles,
  Check,
  FileText,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  Layers,
  Image as ImageIcon,
  FolderDown,
  Send,
  Users,
  Calendar
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';

export interface OneTapCertificatePrefill {
  type: CertificateTypeKey;
  language: CertificateLanguage;
  courseOrLevelTitle?: string;
  gradeOrScore?: string;
}

export interface OneTapCertificateInput {
  /** Academic level, e.g. the student's group level ('A1.2'). */
  level?: string;
  /** School grade / CEFR level, e.g. 'Grade 10' or 'A1'. */
  grade?: string;
  presentCount: number;
  lateCount: number;
  absentCount: number;
}

const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/**
 * One-tap certificate (A7): map a student's EXISTING data to prefilled
 * certificate fields. No new generator — the result feeds the existing
 * CreateCertificateModal flow (template pick + live preview + PDF/WhatsApp
 * share), so the teacher only confirms the template and issues.
 * - Type follows attendance: 100% -> perfect_attendance, >=90% ->
 *   excellent_attendance, otherwise the general achievement type.
 * - Late counts as attended (the student was there).
 * - Title uses the academic level (group level first, else a CEFR grade);
 *   a plain school grade ('Grade 10') is NOT forced into the title —
 *   leaving it unset lets the modal fall back to its default title.
 */
export function buildOneTapCertificatePrefill(input: OneTapCertificateInput): OneTapCertificatePrefill {
  // F2: exact fraction — rounding minted perfect_attendance at
  // 199/200 and excellent_attendance at 89.6%.
  const { type: attendanceType, attendanceRate, attended, completed } =
    decideCertificateAttendance(input);
  const level = (input.level || '').trim();
  const grade = (input.grade || '').trim();
  const courseLevel = level || (CEFR_LEVELS.includes(grade) ? grade : '');
  return {
    type: attendanceType,
    language: 'de',
    courseOrLevelTitle: courseLevel ? `Deutschkurs ${courseLevel}` : undefined,
    gradeOrScore: attendanceRate !== null ? `${attendanceRate}% (${attended}/${completed})` : undefined
  };
}

interface CreateCertificateModalProps {
  onClose: () => void;
  initialStudentId?: string;
  initialCertificate?: CertificateRecord;
  initialCustomBackground?: AICertificateBackground;
  /** One-tap prefill (A7): student + level + attendance already filled in. */
  prefill?: OneTapCertificatePrefill;
  onOpenAIDesigner?: () => void;
  onCertificateSaved?: (cert: CertificateRecord) => void;
}

export const CreateCertificateModal: React.FC<CreateCertificateModalProps> = ({
  onClose,
  initialStudentId,
  initialCertificate,
  initialCustomBackground,
  prefill,
  onOpenAIDesigner,
  onCertificateSaved
}) => {
  const { students, groups, profile, addCertificate, updateCertificate, updateStudentCertificateName, _t } = useApp();

  const [studentId, setStudentId] = useState<string>(
    initialCertificate?.studentId || initialStudentId || (students[0]?.id || '')
  );

  // Quick filters for student selection
  const [filterGroupId, setFilterGroupId] = useState<string>('all');
  const [filterDay, setFilterDay] = useState<string>('all');

  const activeStudents = useMemo(() => students.filter(s => !isCertificateRecordGone(s)), [students]);
  const activeGroups = useMemo(() => groups.filter(g => !isCertificateRecordGone(g)), [groups]);

  const filteredStudents = useMemo(() => {
    return activeStudents
      .filter(s => {
        // Group filter
        if (filterGroupId !== 'all' && !studentBelongsToGroup(s, filterGroupId)) {
          return false;
        }
        // Day filter
        if (filterDay !== 'all') {
          const studentGrp = groups.find(g => g.id === s.groupId);
          if (!studentGrp) return false;
          const targetDayNum = filterDay === 'today' ? new Date().getDay() : getDayNumber(filterDay);
          if (targetDayNum === -1) return true;
          const groupDays: string[] = [
            ...(studentGrp.scheduleDays || []),
            ...(studentGrp.schedules || []).map(slot => slot.day)
          ];
          if (groupDays.length === 0) return false;
          const matchesDay = groupDays.some(d => getDayNumber(d) === targetDayNum);
          if (!matchesDay) return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }, [activeStudents, groups, filterGroupId, filterDay]);

  // Keep studentId synchronized when filtered list changes
  // (skipped for a one-tap prefill: the certificate is for THIS student)
  useEffect(() => {
    // Review16 #7: editing an existing certificate never auto-swaps the
    // student — an archived owner is absent from the active-only list,
    // and swapping silently transferred the certificate.
    if (prefill || initialCertificate) return;
    if (filteredStudents.length > 0) {
      const isCurrentInFiltered = filteredStudents.some(s => s.id === studentId);
      if (!isCurrentInFiltered) {
        setStudentId(filteredStudents[0].id);
      }
    }
  }, [filteredStudents, studentId, prefill]);

  const selectedStudent = students.find(s => s.id === studentId);
  const selectedGroup = selectedStudent ? groups.find(g => g.id === selectedStudent.groupId) : undefined;

  const [language, setLanguage] = useState<CertificateLanguage>(
    initialCertificate?.language || prefill?.language || 'de'
  );

  const [type, setType] = useState<CertificateTypeKey>(
    initialCertificate?.type || initialCertificate?.certificateType || prefill?.type || 'achievement'
  );

  const [templateTab, setTemplateTab] = useState<'standard' | 'ai_custom'>(
    initialCustomBackground || initialCertificate?.customBackgroundUrl ? 'ai_custom' : 'standard'
  );

  const [templateId, setTemplateId] = useState<CertificateTemplateId>(
    initialCustomBackground ? 'custom_ai_bg' : (initialCertificate?.templateId || initialCertificate?.template || 'classic')
  );

  const [savedAIBackgrounds, setSavedAIBackgrounds] = useState<AICertificateBackground[]>([]);
  const [selectedCustomBg, setSelectedCustomBg] = useState<AICertificateBackground | null>(
    initialCustomBackground || null
  );

  useEffect(() => {
    getSavedAIBackgrounds().then(list => {
      setSavedAIBackgrounds(list);
      if (initialCustomBackground) {
        setSelectedCustomBg(initialCustomBackground);
      } else if (initialCertificate?.customBackgroundId) {
        const found = list.find(b => b.id === initialCertificate.customBackgroundId);
        if (found) setSelectedCustomBg(found);
      } else if (initialCertificate?.customBackgroundUrl) {
        setSelectedCustomBg({
          id: 'existing_bg',
          name: 'Custom AI Background',
          imageUrl: initialCertificate.customBackgroundUrl,
          width: 2480,
          height: 1754,
          aspectRatio: 1.414,
          textColorMode: initialCertificate.customBackgroundTextColor || 'dark',
          createdAt: Date.now()
        });
      }
    });
  }, [initialCertificate, initialCustomBackground]);

  const [studentCertificateName, setStudentCertificateName] = useState<string>(() => {
    // F2: an Arabic certificate reopens with its Arabic recipient,
    // not the Latin studentCertificateName field.
    if (initialCertificate) {
      return resolveInitialCertificateRecipientName(initialCertificate, selectedStudent);
    }
    if (selectedStudent) {
      return (prefill?.language || 'de') === 'ar' ? selectedStudent.name : (selectedStudent.certificateName || '');
    }
    return '';
  });

  const [courseOrLevelTitle, setCourseOrLevelTitle] = useState<string>(
    initialCertificate?.courseOrLevelTitle || initialCertificate?.title || prefill?.courseOrLevelTitle || 'Deutschkurs A1'
  );

  const [description, setDescription] = useState<string>(() => {
    if (initialCertificate?.description) return initialCertificate.description;
    const defaults = getCertificateDefaultText(type, language);
    return defaults.description;
  });

  const [gradeOrScore, setGradeOrScore] = useState<string>(
    initialCertificate?.gradeOrScore || initialCertificate?.score || prefill?.gradeOrScore || ''
  );

  const [issueDate, setIssueDate] = useState<string>(
    initialCertificate?.issueDate || formatLocalDate()
  );

  const currentTeacherName = getTeacherEnglishName(profile, TEACHER_BRAND_NAME);

  const [instructorName, setInstructorName] = useState<string>(
    // Team34: a legacy generic signer ('Lehrer/in') must not re-save —
    // resolve to the real/brand name in the field itself.
    resolveCertificateTeacherName(
      {
        teacherName: initialCertificate?.instructorName || initialCertificate?.teacherName || currentTeacherName,
        instructorName: currentTeacherName
      },
      initialCertificate?.language
    )
  );

  const [centerOrSchoolName, setCenterOrSchoolName] = useState<string>(
    initialCertificate?.centerOrSchoolName || ''
  );

  const [validationError, setValidationError] = useState<string | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState<boolean>(false);
  const [createdRecord, setCreatedRecord] = useState<CertificateRecord | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  // Pass11 P3-6: aria-disabled keeps focus during export; this
  // synchronous ref is the real guard (state lags a double tap).
  const exportingRef = useRef(false);
  // Pass12 P3-3: shell back / Android Back / Escape / footer
  // close share the export guard (see CertificatePreviewModal).
  const closeUnlessExporting = () => {
    if (!exportingRef.current) onClose();
  };
  // Pass10 P3-4: sequenced toasts + persistent live regions.
  // Progress/success announce politely, errors assertively; the
  // expiry timer starts in the show frame (no bare setTimeout
  // clearing a repeat early / resurrecting after a delayed frame).
  const { toastMsg: exportInfo, showToast: showExportInfo, clearToast: clearExportInfo } = useLocalToast(0);
  const { toastMsg: exportError, showToast: showExportError, clearToast: clearExportError } = useLocalToast(0);
  const exportMessage = exportError ?? exportInfo;
  const setExportMessage = (msg: string, durationMs = 0) => {
    clearExportError();
    if (msg) showExportInfo(msg, durationMs); else clearExportInfo();
  };
  const setExportErrorMessage = (msg: string, durationMs = 0) => {
    clearExportInfo();
    showExportError(msg, durationMs);
  };

  // When student changes, update student certificate name default according to language
  useEffect(() => {
    if (selectedStudent && !initialCertificate) {
      if (language === 'ar') {
        setStudentCertificateName(selectedStudent.name);
      } else {
        setStudentCertificateName(selectedStudent.certificateName || '');
      }
      setValidationError(null);
    }
  }, [studentId]);

  // When type or language changes, update default title & description
  const handleTypeChange = (newType: CertificateTypeKey) => {
    setType(newType);
    const defaults = getCertificateDefaultText(newType, language);
    setDescription(defaults.description);
    if (!initialCertificate && !prefill) {
      setCourseOrLevelTitle(defaults.title);
    }
  };

  const handleLanguageChange = (newLang: CertificateLanguage) => {
    setLanguage(newLang);
    const defaults = getCertificateDefaultText(type, newLang);
    setDescription(defaults.description);
    if (!initialCertificate && !prefill) {
      setCourseOrLevelTitle(defaults.title);
    }
    // Update recipient name input when switching between Arabic and
    // Latin languages — F2: also while EDITING (the old guard kept
    // the Arabic name on a switched-to-German certificate, blocked
    // only by validation, and kept the Latin name on a switched-to-
    // Arabic one, which saved silently).
    if (selectedStudent) {
      if (newLang === 'ar') {
        setStudentCertificateName(
          initialCertificate?.language === 'ar'
            ? resolveInitialCertificateRecipientName(initialCertificate, selectedStudent)
            : selectedStudent.name
        );
      } else {
        setStudentCertificateName(
          selectedStudent.certificateName ||
            (initialCertificate && initialCertificate.language !== 'ar'
              ? resolveInitialCertificateRecipientName(initialCertificate, selectedStudent)
              : '')
        );
      }
    }
    setValidationError(null);
  };

  const resolvedRecipient = resolveCertificateRecipientName(language, selectedStudent, studentCertificateName);

  const isCustomBg = templateTab === 'ai_custom' && selectedCustomBg;

  const currentCertificateData: CertificateRecord = {
    id: initialCertificate?.id || 'temp_preview',
    studentId,
    studentName: selectedStudent?.name || 'Student Name',
    recipientName: resolvedRecipient.name || (language === 'ar' ? selectedStudent?.name || 'اسم الطالب' : '⚠️ Certificate Name Required'),
    // F2: Latin field only — an Arabic preview must not carry the
    // Arabic recipient as studentCertificateName.
    studentCertificateName: language === 'ar'
      ? (selectedStudent?.certificateName || undefined)
      : (studentCertificateName.trim() || undefined),
    groupId: selectedStudent?.groupId,
    groupName: selectedGroup?.name,
    certificateType: type,
    type,
    template: isCustomBg ? 'custom_ai_bg' : templateId,
    templateId: isCustomBg ? 'custom_ai_bg' : templateId,
    customBackgroundId: isCustomBg ? selectedCustomBg.id : undefined,
    customBackgroundUrl: isCustomBg ? selectedCustomBg.imageUrl : undefined,
    customBackgroundTextColor: isCustomBg ? selectedCustomBg.textColorMode : undefined,
    language,
    title: courseOrLevelTitle.trim() || 'Certificate of Excellence',
    courseOrLevelTitle: courseOrLevelTitle.trim() || 'Certificate of Excellence',
    description: description.trim(),
    score: gradeOrScore.trim() || undefined,
    gradeOrScore: gradeOrScore.trim() || undefined,
    issueDate,
    teacherName: instructorName.trim() || currentTeacherName || profile.displayName || profile.name,
    instructorName: instructorName.trim() || currentTeacherName || profile.displayName || profile.name,
    centerOrSchoolName: centerOrSchoolName.trim() || undefined,
    createdAt: initialCertificate?.createdAt || Date.now(),
    updatedAt: Date.now()
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const trimmedCertName = studentCertificateName.trim();

    // Review 14 #59: archived student (prefill bypass), Arabic-script name
    // on a Latin certificate, and empty/invalid/future issue date.
    const formIssue = validateCertificateForm({
      language,
      student: selectedStudent,
      recipientName: trimmedCertName,
      issueDate,
      isEditingExisting: Boolean(initialCertificate),
      originalStudentId: initialCertificate?.studentId,
      studentId
    });
    if (formIssue) {
      const messages: Record<string, [string, string, string]> = {
        student_missing: ['يرجى اختيار طالب أولاً', 'Please select a student', 'Bitte wählen Sie einen Schüler aus'],
        student_changed: ['⚠️ لا يمكن نقل الشهادة لطالب آخر — أنشئ شهادة جديدة للطالب الصحيح.', '⚠️ A certificate cannot be transferred to another student — create a new one for the right student.', '⚠️ Ein Zertifikat kann nicht auf einen anderen Schüler übertragen werden.'],
        student_archived: ['⚠️ هذا الطالب مؤرشف — لا يمكن إصدار شهادة جديدة له. أعد تفعيله أولاً.', '⚠️ This student is archived — unarchive them before issuing a new certificate.', '⚠️ Dieser Schüler ist archiviert — bitte zuerst reaktivieren.'],
        recipient_name_required: ['⚠️ اسم الطالب على الشهادة مطلوب.', '⚠️ Recipient name on the certificate is required.', '⚠️ Der Name auf dem Zertifikat ist erforderlich.'],
        latin_name_required: ['⚠️ اسم الشهادة باللاتينية مطلوب للشهادات باللغة الألمانية أو الإنجليزية.', '⚠️ Latin Certificate Name is required for English & German certificates.', '⚠️ Lateinischer Zertifikatsname ist für deutsche/englische Zertifikate erforderlich.'],
        arabic_name_in_latin_certificate: ['⚠️ الاسم مكتوب بالعربية — شهادة ألمانية/إنجليزية تحتاج الاسم بالحروف اللاتينية.', '⚠️ The name is in Arabic script — a German/English certificate needs the Latin-script name.', '⚠️ Der Name ist in arabischer Schrift — für ein deutsches/englisches Zertifikat ist der Name in lateinischer Schrift nötig.'],
        issue_date_required: ['⚠️ تاريخ الإصدار مطلوب.', '⚠️ Issue date is required.', '⚠️ Ausstellungsdatum ist erforderlich.'],
        issue_date_invalid: ['⚠️ تاريخ الإصدار غير صالح.', '⚠️ Issue date is invalid.', '⚠️ Ausstellungsdatum ist ungültig.'],
        issue_date_future: ['⚠️ تاريخ الإصدار في المستقبل.', '⚠️ Issue date is in the future.', '⚠️ Ausstellungsdatum liegt in der Zukunft.']
      };
      const [ar, en, de] = messages[formIssue];
      setValidationError(_t(ar, en, de));
      return;
    }
    if (!selectedStudent) return; // unreachable: student_missing handled above

    // Also update student's certificateName on student entity if changed.
    // S8-92: only for en/de certificates — an Arabic certificate's name
    // field holds the Arabic name and must not overwrite the saved Latin
    // certificateName.
    if ((language === 'en' || language === 'de') && trimmedCertName && trimmedCertName !== selectedStudent.certificateName) {
      updateStudentCertificateName(selectedStudent.id, trimmedCertName);
    }

    const finalRecipient = language === 'ar' ? (trimmedCertName || selectedStudent.name) : trimmedCertName;
    const finalTemplateId = isCustomBg ? 'custom_ai_bg' : templateId;

    if (initialCertificate) {
      updateCertificate(initialCertificate.id, {
        studentId,
        studentName: selectedStudent.name,
        recipientName: finalRecipient,
        // Review21: studentCertificateName is the LATIN name; an Arabic
        // certificate stored the Arabic name there and later language
        // switches reused it as the Latin field.
        studentCertificateName: language === 'ar'
          ? (selectedStudent.certificateName || undefined)
          : (trimmedCertName || undefined),
        groupId: selectedStudent.groupId,
        groupName: selectedGroup?.name,
        type,
        certificateType: type,
        templateId: finalTemplateId,
        template: finalTemplateId,
        customBackgroundId: isCustomBg ? selectedCustomBg.id : undefined,
        customBackgroundUrl: isCustomBg ? selectedCustomBg.imageUrl : undefined,
        customBackgroundTextColor: isCustomBg ? selectedCustomBg.textColorMode : undefined,
        language,
        // Review20 fix26 #6: empty title saved as '' (preview already
        // fell back) — exports/messages then carried a blank title.
        courseOrLevelTitle: courseOrLevelTitle.trim() || 'Certificate of Excellence',
        title: courseOrLevelTitle.trim() || 'Certificate of Excellence',
        description: description.trim(),
        gradeOrScore: gradeOrScore.trim() || undefined,
        score: gradeOrScore.trim() || undefined,
        issueDate,
        // Review21: empty instructor saved blank while preview fell
        // back to the profile name — export then had no teacher.
        instructorName: resolveCertificateTeacherName({ teacherName: instructorName, instructorName: profile.displayName || profile.name }, language),
        teacherName: resolveCertificateTeacherName({ teacherName: instructorName, instructorName: profile.displayName || profile.name }, language),
        centerOrSchoolName: centerOrSchoolName.trim() || undefined
      });
      /* confetti removed */
      if (onCertificateSaved) onCertificateSaved(currentCertificateData);
      onClose();
    } else {
      const newRecord = addCertificate({
        studentId,
        studentName: selectedStudent.name,
        recipientName: finalRecipient,
        // Review21: studentCertificateName is the LATIN name; an Arabic
        // certificate stored the Arabic name there and later language
        // switches reused it as the Latin field.
        studentCertificateName: language === 'ar'
          ? (selectedStudent.certificateName || undefined)
          : (trimmedCertName || undefined),
        groupId: selectedStudent.groupId,
        groupName: selectedGroup?.name,
        type,
        certificateType: type,
        templateId: finalTemplateId,
        template: finalTemplateId,
        customBackgroundId: isCustomBg ? selectedCustomBg.id : undefined,
        customBackgroundUrl: isCustomBg ? selectedCustomBg.imageUrl : undefined,
        customBackgroundTextColor: isCustomBg ? selectedCustomBg.textColorMode : undefined,
        language,
        // Review20 fix26 #6: empty title saved as '' (preview already
        // fell back) — exports/messages then carried a blank title.
        courseOrLevelTitle: courseOrLevelTitle.trim() || 'Certificate of Excellence',
        title: courseOrLevelTitle.trim() || 'Certificate of Excellence',
        description: description.trim(),
        gradeOrScore: gradeOrScore.trim() || undefined,
        score: gradeOrScore.trim() || undefined,
        issueDate,
        // Review21: empty instructor saved blank while preview fell
        // back to the profile name — export then had no teacher.
        instructorName: resolveCertificateTeacherName({ teacherName: instructorName, instructorName: profile.displayName || profile.name }, language),
        teacherName: resolveCertificateTeacherName({ teacherName: instructorName, instructorName: profile.displayName || profile.name }, language),
        centerOrSchoolName: centerOrSchoolName.trim() || undefined
      });

      /* confetti removed */
      setCreatedRecord(newRecord);
      if (onCertificateSaved) onCertificateSaved(newRecord);
    }
  };

  const handleExportPDF = async () => {
    if (!createdRecord || exportingRef.current) return;
    exportingRef.current = true;
    setIsExporting(true);
    setExportMessage(_t('جاري إنشاء وحفظ ملف PDF...', 'Generating PDF...', 'PDF wird generiert...'));
    try {
      const res = await downloadCertificatePDF(createdRecord);
      const msg = Capacitor.isNativePlatform() 
        ? _t(`تم حفظ PDF في مجلد: ${res.path}`, `Saved PDF to ${res.path}`, 'PDF gespeichert')
        : _t('تم تحميل ملف PDF بنجاح!', 'PDF downloaded successfully!', 'PDF erfolgreich heruntergeladen!');
      setExportMessage(msg, 4000);
    } catch (err) {
      console.error('PDF Export error:', err);
      setExportErrorMessage(_t('حدث خطأ أثناء تصدير PDF.', 'Error exporting PDF.', 'Fehler beim PDF-Export.'), 3000);
    } finally {
      exportingRef.current = false;
      setIsExporting(false);
    }
  };

  const handleExportPNG = async () => {
    if (!createdRecord || exportingRef.current) return;
    exportingRef.current = true;
    setIsExporting(true);
    setExportMessage(_t('جاري إنشاء وحفظ صورة الشهادة...', 'Generating image...', 'Bild wird generiert...'));
    try {
      const res = await downloadCertificateImage(createdRecord, 'png');
      const msg = Capacitor.isNativePlatform()
        ? _t(`تم حفظ الصورة في مجلد: ${res.path}`, `Saved image to ${res.path}`, 'Bild gespeichert')
        : _t('تم تحميل صورة الشهادة بنجاح!', 'Image downloaded successfully!', 'Bild erfolgreich heruntergeladen!');
      setExportMessage(msg, 4000);
    } catch (err) {
      console.error('Image Export error:', err);
      setExportErrorMessage(_t('حدث خطأ أثناء تصدير الصورة.', 'Error exporting image.', 'Fehler beim Bild-Export.'), 3000);
    } finally {
      exportingRef.current = false;
      setIsExporting(false);
    }
  };

  const handleSaveToPhoneFolder = async (format: 'pdf' | 'png' = 'pdf') => {
    if (!createdRecord || exportingRef.current) return;
    exportingRef.current = true;
    setIsExporting(true);
    setExportMessage(_t('جاري الحفظ في مجلد الهاتف...', 'Saving to phone folder...', 'Wird im Ordner gespeichert...'));
    try {
      const res = await saveCertificateToPhoneFolder(createdRecord, format);
      setExportMessage(_t(`تم الحفظ في: ${res.path}`, `Saved to ${res.path}`, 'Gespeichert'), 5000);
    } catch (err) {
      console.error('Save to folder error:', err);
      setExportErrorMessage(_t('فشل الحفظ في المجلد', 'Save failed', 'Fehler beim Speichern'), 3000);
    } finally {
      exportingRef.current = false;
      setIsExporting(false);
    }
  };

  const handleNativeShare = async (format: 'pdf' | 'png' = 'png') => {
    if (!createdRecord || exportingRef.current) return;
    exportingRef.current = true;
    setIsExporting(true);
    setExportMessage(_t('جاري تجهيز المشاركة...', 'Preparing share...', 'Wird geteilt...'));
    try {
      await shareCertificate(createdRecord, createdRecord.title, createdRecord.recipientName || createdRecord.studentName, format);
      setExportMessage('');
    } catch (err) {
      console.error('Share error:', err);
      setExportErrorMessage(_t('فشلت المشاركة', 'Share failed', 'Teilen fehlgeschlagen'), 3000);
    } finally {
      exportingRef.current = false;
      setIsExporting(false);
    }
  };

  const handleShareWhatsApp = async () => {
    if (!createdRecord || !selectedStudent || exportingRef.current) return;
    exportingRef.current = true;
    setIsExporting(true);
    setExportMessage(_t('جاري تجهيز الشهادة والمشاركة للواتساب...', 'Preparing certificate for WhatsApp...', 'Wird für WhatsApp vorbereitet...'));
    try {
      await shareCertificateWhatsApp(createdRecord, selectedStudent.parentPhone || selectedStudent.studentPhone);
      setExportMessage('');
    } catch (err) {
      console.error('WhatsApp share error:', err);
      setExportErrorMessage(_t('فشلت المشاركة عبر واتساب', 'WhatsApp share failed', 'WhatsApp-Teilen fehlgeschlagen'), 3000);
    } finally {
      exportingRef.current = false;
      setIsExporting(false);
    }
  };

  return (
    <DrillInPageShell
      pageId="certificate-create"
      title={initialCertificate ? _t('تعديل الشهادة', 'Edit Certificate', 'Zertifikat bearbeiten') : _t('إصدار شهادة تقدير جديدة', 'Issue Certificate', 'Neues Zertifikat')}
      onBack={closeUnlessExporting}
      backLabel={_t('رجوع', 'Back', 'Zurück')}
      width="narrow"
    >
      <div onClick={e => e.stopPropagation()} className="bg-surface dark:bg-slate-900 w-full flex-1 min-h-0 overflow-hidden flex flex-col">
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{exportInfo ?? ''}</div>
        <div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only">{exportError ?? ''}</div>

        {/* Modal Header */}
        <div className="flex items-center justify-between px-3.5 py-2.5 sm:px-5 sm:py-4 border-b border-surface-border dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 shrink-0">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="w-7 h-7 sm:w-10 sm:h-10 rounded-lg sm:rounded-2xl bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0">
              <Award className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-base font-black text-text-main truncate">
                {initialCertificate
                  ? _t('تعديل الشهادة', 'Edit Certificate', 'Zertifikat bearbeiten')
                  : _t('إصدار شهادة تقدير جديدة', 'Issue Certificate', 'Neues Zertifikat')}
              </h2>
              <p className="text-[10px] sm:text-xs text-text-muted truncate hidden sm:block">
                {_t('تكريم الطالب وتوثيق إنجازه بشهادة احترافية', 'Honor student with a certificate', 'Schüler mit einem Zertifikat ehren')}
              </p>
            </div>
          </div>
        </div>

        {/* Success Dialog state after creating */}
        {createdRecord ? (
          <div className="p-6 text-center space-y-5 my-auto">
            <div className="w-16 h-16 rounded-3xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-10 h-10" />
            </div>

            <div className="space-y-1">
              <h3 className="text-xl font-black text-text-main">
                {_t('تم إصدار الشهادة بنجاح! 🏆', 'Certificate Issued Successfully! 🏆', 'Zertifikat erfolgreich ausgestellt! 🏆')}
              </h3>
              <p className="text-xs text-text-muted max-w-md mx-auto">
                {_t(
                  `تم حفظ وتوثيق شهادة الطالب ${createdRecord.recipientName || createdRecord.studentName} في الأرشيف ومركز الشهادات.`,
                  `Certificate for ${createdRecord.recipientName || createdRecord.studentName} has been saved to the archive.`,
                  `Das Zertifikat für ${createdRecord.recipientName || createdRecord.studentName} wurde gespeichert.`
                )}
              </p>
              {exportMessage && (
                <p className={`text-xs font-bold pt-1 ${exportError ? 'text-rose-600 dark:text-rose-400' : 'text-primary animate-pulse'}`}>
                  {exportMessage}
                </p>
              )}
            </div>

            {/* Actions Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2">
              <button
                type="button"
                onClick={handleExportPDF}
                aria-disabled={isExporting}
                className={`py-2.5 px-3 bg-primary hover:bg-primary-hover text-white rounded-xl font-black flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer ${isExporting ? 'opacity-50 cursor-not-allowed' : ''} text-xs`}
              >
                {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                <span>{_t('تحميل PDF', 'Download PDF', 'PDF herunterladen')}</span>
              </button>

              <button
                type="button"
                onClick={handleExportPNG}
                aria-disabled={isExporting}
                className={`py-2.5 px-3 bg-surface dark:bg-slate-800 border border-surface-border dark:border-slate-700 text-text-main hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${isExporting ? 'opacity-50 cursor-not-allowed' : ''} text-xs`}
              >
                {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                <span>{_t('صورة PNG', 'PNG Image', 'PNG-Bild')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSaveToPhoneFolder('pdf')}
                aria-disabled={isExporting}
                className={`py-2.5 px-3 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${isExporting ? 'opacity-50 cursor-not-allowed' : ''} text-xs col-span-2 sm:col-span-1`}
                title={_t('حفظ في مجلد الهاتف Documents/AGS_Certificates', 'Save to Phone Folder', 'Im Telefonordner speichern')}
              >
                <FolderDown className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>{_t('مجلد الهاتف (AGS)', 'Phone Folder', 'Telefonordner')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleNativeShare('png')}
                aria-disabled={isExporting}
                className={`py-2.5 px-3 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-text-main rounded-xl font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${isExporting ? 'opacity-50 cursor-not-allowed' : ''} text-xs`}
              >
                <Send className="w-4 h-4 text-primary" />
                <span>{_t('مشاركة', 'Share', 'Teilen')}</span>
              </button>

              <button
                type="button"
                onClick={handleShareWhatsApp}
                aria-disabled={isExporting}
                className={`py-2.5 px-3 bg-primary hover:bg-primary-hover text-white rounded-xl font-black flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer ${isExporting ? 'opacity-50 cursor-not-allowed' : ''} text-xs col-span-2 sm:col-span-2`}
              >
                <Share2 className="w-4 h-4" />
                <span>{_t('مشاركة عبر واتساب', 'Share WhatsApp', 'Per WhatsApp teilen')}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={closeUnlessExporting}
              className="px-6 py-2.5 text-xs font-black text-text-muted hover:text-text-main transition-colors cursor-pointer"
            >
              {_t('إغلاق والعودة', 'Close & Return', 'Schließen')}
            </button>
          </div>
        ) : (
          /* Main Create Form */
          <form onSubmit={handleSave} className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs sm:text-sm">
            
            {/* Validation Error Banner if any */}
            {validationError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-center gap-2.5 text-red-600 dark:text-red-400 text-xs font-bold animate-shake">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{validationError}</span>
              </div>
            )}

            {/* Student Picker & Recipient Name */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <label className="block text-xs font-black text-text-main">
                      {_t('اختر الطالب المكرم *', 'Select Student *', 'Schüler auswählen *')}
                    </label>
                    {prefill ? (
                      <span className="text-[10px] font-bold text-primary bg-primary-soft px-1.5 py-0.5 rounded-md border border-primary-border/40">
                        {_t('الطالب ثابت — شهادة بضغطة واحدة', 'Fixed student — one-tap certificate', 'Fester Schüler')}
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold text-text-muted bg-surface-hover dark:bg-slate-800 px-1.5 py-0.5 rounded-md border border-surface-border-soft dark:border-slate-800">
                        {filteredStudents.length} {_t('طالب', 'students', 'Schüler')}
                      </span>
                    )}
                  </div>

                  {(filterGroupId !== 'all' || filterDay !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterGroupId('all');
                        setFilterDay('all');
                      }}
                      className="text-[10.5px] font-black text-primary hover:text-primary-hover hover:underline flex items-center gap-0.5 cursor-pointer"
                      title={_t('إلغاء الفلتر وعرض جميع الطلاب', 'Reset filters to show all students', 'Filter zurücksetzen')}
                    >
                      <X className="w-3 h-3" />
                      <span>{_t('عرض الكل', 'Show all', 'Alle anzeigen')}</span>
                    </button>
                  )}
                </div>

                {/* Compact Mini Filters: Group & Day (hidden for a one-tap prefill — the student is fixed) */}
                {!prefill && (
                <div className="grid grid-cols-2 gap-1.5">
                  {/* Group Filter */}
                  <div className="relative">
                    <select
                      value={filterGroupId}
                      onChange={e => setFilterGroupId(e.target.value)}
                      className={`w-full text-[11px] font-bold py-1.5 px-2 rounded-lg border appearance-none truncate cursor-pointer transition-colors focus:outline-none focus:ring-1 focus:ring-primary ${
                        filterGroupId !== 'all'
                          ? 'bg-primary-soft/60 dark:bg-primary-soft/40 border-primary/50 text-primary font-black shadow-2xs'
                          : 'bg-surface-hover/80 dark:bg-slate-800/90 border-surface-border-soft dark:border-slate-700 text-text-muted hover:text-text-main'
                      }`}
                      title={_t('فلترة حسب المجموعة', 'Filter by Group', 'Nach Gruppe filtern')}
                    >
                      <option value="all">👥 {_t('كل المجموعات', 'All Groups', 'Alle Gruppen')}</option>
                      {activeGroups.map(g => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Day Filter */}
                  <div className="relative">
                    <select
                      value={filterDay}
                      onChange={e => setFilterDay(e.target.value)}
                      className={`w-full text-[11px] font-bold py-1.5 px-2 rounded-lg border appearance-none truncate cursor-pointer transition-colors focus:outline-none focus:ring-1 focus:ring-primary ${
                        filterDay !== 'all'
                          ? 'bg-primary-soft/60 dark:bg-primary-soft/40 border-primary/50 text-primary font-black shadow-2xs'
                          : 'bg-surface-hover/80 dark:bg-slate-800/90 border-surface-border-soft dark:border-slate-700 text-text-muted hover:text-text-main'
                      }`}
                      title={_t('فلترة حسب اليوم', 'Filter by Day', 'Nach Tag filtern')}
                    >
                      <option value="all">📅 {_t('كل الأيام', 'All Days', 'Alle Tage')}</option>
                      <option value="today">⚡ {_t('اليوم (مجموعات اليوم)', 'Today (Today\'s Groups)', 'Heute')}</option>
                      <option value="Saturday">{_t('السبت', 'Saturday', 'Samstag')}</option>
                      <option value="Sunday">{_t('الأحد', 'Sunday', 'Sonntag')}</option>
                      <option value="Monday">{_t('الإثنين', 'Monday', 'Montag')}</option>
                      <option value="Tuesday">{_t('الثلاثاء', 'Tuesday', 'Dienstag')}</option>
                      <option value="Wednesday">{_t('الأربعاء', 'Wednesday', 'Mittwoch')}</option>
                      <option value="Thursday">{_t('الخميس', 'Thursday', 'Donnerstag')}</option>
                      <option value="Friday">{_t('الجمعة', 'Friday', 'Freitag')}</option>
                    </select>
                  </div>
                </div>
                )}

                {/* Main Student Select */}
                <select
                  value={studentId}
                  onChange={e => setStudentId(e.target.value)}
                  disabled={!!prefill || !!initialCertificate}
                  title={initialCertificate ? _t('طالب الشهادة لا يتغير عند التعديل', 'The certificate student cannot change when editing', 'Schüler kann beim Bearbeiten nicht geändert werden') : undefined}
                  className="w-full bg-surface dark:bg-slate-900 border border-surface-border dark:border-slate-700 rounded-xl px-3 py-2.5 text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
                  required
                >
                  {selectedStudent && !filteredStudents.some(s => s.id === selectedStudent.id) && (
                    <option value={selectedStudent.id}>
                      {cleanSelectLabelName(selectedStudent.name) || _t('طالب بدون اسم', 'Unnamed student', 'Schüler ohne Namen')}{isCertificateRecordGone(selectedStudent) ? ` (${_t('مؤرشف', 'Archived', 'Archiviert')})` : ''}
                    </option>
                  )}
                  {filteredStudents.length === 0 && !selectedStudent ? (
                    <option value="" disabled>
                      {_t('لا يوجد طلاب يطابقون الفلتر المختار', 'No students match selected filter', 'Keine Schüler gefunden')}
                    </option>
                  ) : (
                    filteredStudents.map(s => {
                      const grp = groups.find(g => g.id === s.groupId);
                      return (
                        <option key={s.id} value={s.id}>
                          {cleanSelectLabelName(s.name) || _t('طالب بدون اسم', 'Unnamed student', 'Schüler ohne Namen')} {cleanSelectLabelName(grp?.name) ? `(${cleanSelectLabelName(grp?.name)})` : ''}
                        </option>
                      );
                    })
                  )}
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-black text-text-main">
                    {language === 'ar'
                      ? _t('الاسم بالعربية على الشهادة *', 'Name on Certificate (Arabic) *', 'Name auf dem Zertifikat *')
                      : _t('الاسم باللاتينية على الشهادة *', 'Name on Certificate (Latin/English) *', 'Name auf dem Zertifikat (Lateinisch) *')}
                  </label>
                  {(language === 'en' || language === 'de') && !studentCertificateName.trim() && (
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 font-black flex items-center gap-0.5">
                      <AlertTriangle className="w-3 h-3" />
                      {_t('مطلوب', 'Required', 'Erforderlich')}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={studentCertificateName}
                  onChange={e => {
                    setStudentCertificateName(e.target.value);
                    setValidationError(null);
                  }}
                  placeholder={
                    language === 'ar'
                      ? (selectedStudent?.name || 'اسم الطالب بالعربية')
                      : (selectedStudent?.certificateName || 'e.g. Abdelrahman Mohamed')
                  }
                  className={`w-full bg-surface dark:bg-slate-900 border rounded-xl px-3 py-2.5 text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary ${
                    (language === 'en' || language === 'de') && !studentCertificateName.trim()
                      ? 'border-amber-400 dark:border-amber-500/60 bg-amber-50/20'
                      : 'border-surface-border dark:border-slate-700'
                  }`}
                  required
                />
              </div>
            </div>

            {/* Type & Language Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label htmlFor="fld-createcertificatemodal-1" className="block text-xs font-black text-text-main">
                  {_t('نوع الشهادة والتكريم (مُقسّمة حسب الفئات)', 'Certificate Category & Type', 'Zertifikatskategorie')}
                </label>
                <select id="fld-createcertificatemodal-1"
                  value={type}
                  onChange={e => handleTypeChange(e.target.value as CertificateTypeKey)}
                  className="w-full bg-surface dark:bg-slate-900 border border-surface-border dark:border-slate-700 rounded-xl px-3 py-2.5 text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  {Object.values(CERTIFICATE_CATEGORIES_CONFIG).map(cat => {
                    const catTitle = cat.names[language] || cat.names.de;
                    return (
                      <optgroup key={cat.key} label={`${cat.emoji} ${catTitle}`}>
                        {cat.typeKeys.map(tKey => {
                          const tConfig = CERTIFICATE_TYPES_CONFIG[tKey];
                          if (!tConfig) return null;
                          const tTitle = tConfig.titles[language] || tConfig.titles.de;
                          return (
                            <option key={tKey} value={tKey}>
                              {tConfig.badgeEmoji} {tTitle}
                            </option>
                          );
                        })}
                      </optgroup>
                    );
                  })}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-black text-text-main">
                  {_t('لغة نص الشهادة', 'Certificate Language', 'Zertifikatssprache')}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'de', label: 'Deutsch 🇩🇪' },
                    { id: 'en', label: 'English 🇬🇧' },
                    { id: 'ar', label: 'العربية 🇸🇦' }
                  ].map(lang => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => handleLanguageChange(lang.id as CertificateLanguage)}
                      className={`py-2 px-2 rounded-xl text-xs font-black border transition-all cursor-pointer text-center ${
                        language === lang.id
                          ? 'bg-primary text-white border-primary shadow-xs'
                          : 'bg-surface dark:bg-slate-900 border-surface-border dark:border-slate-700 text-text-muted hover:text-text-main'
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Template & AI Background Selector */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-black text-text-main">
                  {_t('اختر قالب وتصميم الشهادة', 'Certificate Design Template', 'Designvorlage')}
                </label>

                {/* Template Mode Tabs */}
                <div className="flex shrink-0 items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setTemplateTab('standard')}
                    className={`px-2.5 py-1 whitespace-nowrap rounded-lg transition-all cursor-pointer ${
                      templateTab === 'standard'
                        ? 'bg-surface dark:bg-slate-700 text-text-main shadow-xs'
                        : 'text-text-muted hover:text-text-main'
                    }`}
                  >
                    {_t('القوالب الجاهزة', 'Standard Templates', 'Vorlagen')}
                  </button>

                  <button
                    type="button"
                    onClick={() => setTemplateTab('ai_custom')}
                    className={`px-2.5 py-1 whitespace-nowrap rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                      templateTab === 'ai_custom'
                        ? 'bg-primary text-white shadow-xs'
                        : 'text-primary hover:text-primary-hover'
                    }`}
                  >
                    <Sparkles className="w-3 h-3 text-amber-400" />
                    <span>{_t(`خلفيات AI المصممة (${savedAIBackgrounds.length})`, `AI Backgrounds (${savedAIBackgrounds.length})`, `KI-Hintergründe (${savedAIBackgrounds.length})`)}</span>
                  </button>
                </div>
              </div>

              {/* Standard Templates Grid with Miniature Certificate Thumbnails */}
              {templateTab === 'standard' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {PRIMARY_CERTIFICATE_TEMPLATES.map(tmpl => {
                    const isSelected = templateId === tmpl.id;
                    return (
                      <CertificateTemplateThumbnail
                        key={tmpl.id}
                        templateId={tmpl.id}
                        name={tmpl.name[language] || tmpl.name.de}
                        isSelected={isSelected}
                        onClick={() => {
                          setTemplateId(tmpl.id);
                          setSelectedCustomBg(null);
                        }}
                        language={language}
                      />
                    );
                  })}
                </div>
              ) : (
                /* AI Custom Backgrounds Grid */
                <div className="space-y-2.5">
                  {savedAIBackgrounds.length === 0 ? (
                    <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-surface-border dark:border-slate-700 text-center space-y-2">
                      <Sparkles className="w-8 h-8 text-primary/40 mx-auto" />
                      <p className="text-xs text-text-muted">
                        {_t('لا توجد خلفيات AI محفوظة في مكتبتك حالياً.', 'No saved AI backgrounds in your library yet.', 'Noch keine KI-Hintergründe gespeichert.')}
                      </p>
                      {onOpenAIDesigner && (
                        <button
                          type="button"
                          onClick={onOpenAIDesigner}
                          className="px-3.5 py-1.5 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{_t('فتح مصمم خلفيات AI الآن', 'Open AI Background Designer', 'KI-Designer öffnen')}</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {savedAIBackgrounds.map(bg => {
                        const isSelected = selectedCustomBg?.id === bg.id;
                        return (
                          <button
                            key={bg.id}
                            type="button"
                            onClick={() => {
                              setSelectedCustomBg(bg);
                              setTemplateId('custom_ai_bg');
                            }}
                            className={`p-2 rounded-2xl border text-start transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between group ${
                              isSelected
                                ? 'border-primary ring-2 ring-primary/20 bg-primary/5 shadow-xs'
                                : 'bg-surface dark:bg-slate-900 border-surface-border dark:border-slate-800 hover:border-slate-300'
                            }`}
                          >
                            <div className="relative aspect-[1.414/1] w-full rounded-xl overflow-hidden mb-1.5 bg-slate-950">
                              <img
                                src={bg.imageUrl}
                                alt={bg.name}
                                className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-200"
                              />
                              {isSelected && (
                                <div className="absolute inset-0 bg-primary/20 flex items-center justify-center">
                                  <div className="w-6 h-6 rounded-full bg-primary text-white flex items-center justify-center shadow-md">
                                    <Check className="w-3.5 h-3.5" />
                                  </div>
                                </div>
                              )}
                            </div>
                            <div className="px-0.5">
                              <span dir="auto" className="block font-black text-[11px] text-text-main truncate text-start">
                                {bg.name}
                              </span>
                              <span className="block text-[9px] text-text-muted">
                                {bg.textColorMode === 'gold_on_dark' ? '👑 Gold' : bg.textColorMode === 'light' ? '⚪ Light' : '⚫ Dark'} text
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {onOpenAIDesigner && savedAIBackgrounds.length > 0 && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={onOpenAIDesigner}
                        className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{_t('+ تصميم أو استيراد خلفية AI جديدة', '+ Design or Import New AI Background', '+ Neuer KI-Hintergrund')}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Course Title & Grade */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label htmlFor="fld-createcertificatemodal-2" className="block text-xs font-black text-text-main">
                  {_t('عنوان الشهادة / التكريم', 'Certificate Title', 'Zertifikatstitel')}
                </label>
                <input id="fld-createcertificatemodal-2"
                  type="text"
                  value={courseOrLevelTitle}
                  onChange={e => setCourseOrLevelTitle(e.target.value)}
                  placeholder={_t('مثال: شهادة تقدير وتفوق', 'e.g. Certificate of Achievement', 'z. B. Anerkennungsurkunde')}
                  className="w-full bg-surface dark:bg-slate-900 border border-surface-border dark:border-slate-700 rounded-xl px-3 py-2.5 text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="fld-createcertificatemodal-3" className="block text-xs font-black text-text-main">
                  {_t('الدرجة / التقدير أو الوسام (اختياري)', 'Grade / Distinction (Optional)', 'Note / Prädikat (Optional)')}
                </label>
                <input id="fld-createcertificatemodal-3"
                  type="text"
                  value={gradeOrScore}
                  onChange={e => setGradeOrScore(e.target.value)}
                  placeholder={_t('مثال: ممتاز (98%) أو Sehr Gut', 'e.g. Sehr Gut (1.0)', 'z.B. Sehr Gut (1.0)')}
                  className="w-full bg-surface dark:bg-slate-900 border border-surface-border dark:border-slate-700 rounded-xl px-3 py-2.5 text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {/* Description / Honor Statement */}
            <div className="space-y-1.5">
              <label htmlFor="fld-createcertificatemodal-4" className="block text-xs font-black text-text-main">
                {_t('نص التقدير وسبب التكريم', 'Certificate Description / Statement', 'Würdigungstext')}
              </label>
              <textarea id="fld-createcertificatemodal-4"
                value={description}
                onChange={e => setDescription(e.target.value)}
                rows={2}
                className="w-full bg-surface dark:bg-slate-900 border border-surface-border dark:border-slate-700 rounded-xl p-3 text-xs font-medium text-text-main focus:outline-none focus:ring-2 focus:ring-primary resize-none"
              />
            </div>

            {/* Metadata (Issue Date, Teacher Signature, Center) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label htmlFor="fld-createcertificatemodal-5" className="block text-[11px] font-bold text-text-muted">
                  {_t('تاريخ الإصدار', 'Issue Date', 'Ausstellungsdatum')}
                </label>
                <input id="fld-createcertificatemodal-5"
                  type="date"
                  max={formatLocalDate()}
                  value={issueDate}
                  onChange={e => setIssueDate(e.target.value)}
                  className="w-full bg-surface dark:bg-slate-900 border border-surface-border dark:border-slate-700 rounded-xl px-2.5 py-2 text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="fld-createcertificatemodal-6" className="block text-[11px] font-bold text-text-muted">
                  {_t('توقيع المعلم / المدرب', 'Teacher Signature Name', 'Unterschrift Lehrkraft')}
                </label>
                <input id="fld-createcertificatemodal-6"
                  type="text"
                  value={instructorName}
                  onChange={e => setInstructorName(e.target.value)}
                  className="w-full bg-surface dark:bg-slate-900 border border-surface-border dark:border-slate-700 rounded-xl px-2.5 py-2 text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="fld-createcertificatemodal-7" className="block text-[11px] font-bold text-text-muted">
                  {_t('اسم المركز / المؤسسة', 'Center / Academy Name', 'Zentrum / Schule')}
                </label>
                <input id="fld-createcertificatemodal-7"
                  type="text"
                  value={centerOrSchoolName}
                  onChange={e => setCenterOrSchoolName(e.target.value)}
                  className="w-full bg-surface dark:bg-slate-900 border border-surface-border dark:border-slate-700 rounded-xl px-2.5 py-2 text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {/* Live Preview Toggle Button */}
            <button
              type="button"
              onClick={() => setShowPreviewModal(true)}
              className="w-full py-2.5 px-4 bg-slate-50 dark:bg-slate-800/60 border border-surface-border dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-text-main rounded-xl font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Eye className="w-4 h-4 text-primary" />
              <span>{_t('معاينة حية للشهادة قبل الإصدار', 'Live Certificate Preview', 'Live-Vorschau anzeigen')}</span>
            </button>

            {/* Submit Button */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-surface-border dark:border-slate-800">
              <button
                type="button"
                onClick={closeUnlessExporting}
                className="px-4 py-2.5 bg-surface dark:bg-slate-800 border border-surface-border dark:border-slate-700 text-text-muted hover:text-text-main font-bold rounded-xl transition-colors cursor-pointer text-xs"
              >
                {_t('إلغاء', 'Cancel', 'Abbrechen')}
              </button>

              <button
                type="submit"
                className="px-6 py-2.5 bg-primary hover:bg-primary-hover text-white font-black rounded-xl transition-all shadow-sm cursor-pointer text-xs flex items-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                <span>{initialCertificate ? _t('حفظ التعديلات', 'Save Changes', 'Änderungen speichern') : _t('إصدار الشهادة الآن', 'Issue Certificate Now', 'Zertifikat jetzt ausstellen')}</span>
              </button>
            </div>

          </form>
        )}

      </div>

      {/* Floating Live Preview Modal */}
      {showPreviewModal && (
        <div onClick={() => setShowPreviewModal(false)} className="fixed inset-0 z-60 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div onClick={e => e.stopPropagation()} className="bg-surface dark:bg-slate-900 rounded-3xl w-full max-w-6xl p-4 shadow-2xl space-y-4 my-auto">
            <div className="flex items-center justify-between border-b border-surface-border dark:border-slate-800 pb-3">
              <span className="font-black text-sm text-text-main">{_t('معاينة الشهادة الحية', 'Live Certificate Preview', 'Live-Zertifikatsvorschau')}</span>
              <button onClick={() => setShowPreviewModal(false)} className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-text-muted hover:text-text-main cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="w-full overflow-x-auto flex justify-center py-2 bg-slate-100 dark:bg-slate-950/50 rounded-2xl">
              <div className="max-w-4xl w-full">
                <CertificateRenderer certificate={currentCertificateData} />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => setShowPreviewModal(false)}
                className="min-h-[44px] px-5 py-2 bg-primary text-white font-bold rounded-xl text-xs cursor-pointer"
              >
                {_t('تم، العودة للإصدار', 'Done, Return to Issue', 'Fertig')}
              </button>
            </div>
          </div>
        </div>
      )}

    </DrillInPageShell>
  );
};
