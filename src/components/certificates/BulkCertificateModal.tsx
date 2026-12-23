import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { CertificateRecord, CertificateTypeKey, CertificateTemplateId, CertificateLanguage, AICertificateBackground } from '../../types';
import {
  CERTIFICATE_CATEGORIES_CONFIG,
  CERTIFICATE_TYPES_CONFIG,
  PRIMARY_CERTIFICATE_TEMPLATES,
  getCertificateDefaultText
} from '../../data/certificateTypes';
import { formatLocalDate } from '../../utils/timeUtils';
import { getTeacherEnglishName, TEACHER_BRAND_NAME } from '../../utils/teacherUtils';
import { resolveCertificateRecipientName, validateCertificateForm, isCertificateRecordGone } from '../../utils/certificateUtils';
import { studentBelongsToGroup } from '../../utils/studentGroups'; // Team2 two-groups roster
import { getSavedAIBackgrounds } from '../../utils/aiBackgroundUtils';
import { CertificateTemplateThumbnail } from './CertificateTemplateThumbnail';
import { X, Check, Sparkles, CheckCircle2, Layers, AlertTriangle, Image as ImageIcon } from 'lucide-react';

interface BulkCertificateModalProps {
  onClose: () => void;
  initialGroupId?: string;
  onBulkIssued?: (certs: CertificateRecord[]) => void;
}

export const BulkCertificateModal: React.FC<BulkCertificateModalProps> = ({
  onClose,
  initialGroupId,
  onBulkIssued
}) => {
  const { students, groups, profile, addCertificatesBulk, updateStudentCertificateNamesBulk, _t } = useApp();

  // F2: archived/deleted groups are not bulk targets (the dropdown
  // listed them and the default selection could land on one).
  const activeGroups = groups.filter((g: any) => !isCertificateRecordGone(g));
  const initialEffectiveGroupId =
    initialGroupId && activeGroups.some(g => g.id === initialGroupId)
      ? initialGroupId
      : (activeGroups[0]?.id || 'all');
  const [selectedGroupId, setSelectedGroupId] = useState<string>(initialEffectiveGroupId);
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(() => {
    // S8-93: exclude deleted too, and select only the initially shown
    // group's students so the issue count matches what will be issued.
    const effectiveGroupId = initialEffectiveGroupId;
    const active = students.filter(s => {
      if (isCertificateRecordGone(s)) return false; // R23 R34
      if (effectiveGroupId !== 'all') return studentBelongsToGroup(s, effectiveGroupId);
      return true;
    });
    return new Set(active.map(s => s.id));
  });

  const [language, setLanguage] = useState<CertificateLanguage>('de');
  const [type, setType] = useState<CertificateTypeKey>('achievement');
  const [templateTab, setTemplateTab] = useState<'standard' | 'ai_custom'>('standard');
  const [templateId, setTemplateId] = useState<CertificateTemplateId>('classic');
  const [savedAIBackgrounds, setSavedAIBackgrounds] = useState<AICertificateBackground[]>([]);
  const [selectedCustomBg, setSelectedCustomBg] = useState<AICertificateBackground | null>(null);

  useEffect(() => {
    getSavedAIBackgrounds().then(setSavedAIBackgrounds);
  }, []);

  // F2: default language is 'de' — the title defaulted to English
  // while the description defaulted to German on the same certificate.
  const [courseOrLevelTitle, setCourseOrLevelTitle] = useState<string>(
    () => getCertificateDefaultText('achievement', 'de').title
  );

  const [description, setDescription] = useState<string>(() => {
    const defaults = getCertificateDefaultText(type, language);
    return defaults.description;
  });

  const currentTeacherName = getTeacherEnglishName(profile, TEACHER_BRAND_NAME);
  const [issueDate, setIssueDate] = useState<string>(formatLocalDate());
  const [instructorName, setInstructorName] = useState<string>(currentTeacherName || TEACHER_BRAND_NAME);
  const [centerOrSchoolName, setCenterOrSchoolName] = useState<string>('');

  const [latinNamesEdits, setLatinNamesEdits] = useState<Record<string, string>>({});
  const [validationError, setValidationError] = useState<string | null>(null);
  const [issuedCount, setIssuedCount] = useState<number | null>(null);

  const groupStudents = students.filter(s => {
    if (isCertificateRecordGone(s)) return false; // R23 R34
    if (selectedGroupId === 'all') return true;
    return studentBelongsToGroup(s, selectedGroupId);
  });

  const handleGroupChange = (newGid: string) => {
    setSelectedGroupId(newGid);
    const filtered = students.filter(s => !isCertificateRecordGone(s) && (newGid === 'all' || studentBelongsToGroup(s, newGid)));
    setSelectedStudentIds(new Set(filtered.map(s => s.id)));
    setValidationError(null);
  };

  const toggleStudent = (id: string) => {
    setSelectedStudentIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    setValidationError(null);
  };

  const selectedInGroupCount = groupStudents.filter(s => selectedStudentIds.has(s.id)).length;

  const toggleSelectAll = () => {
    if (selectedInGroupCount === groupStudents.length && groupStudents.length > 0) {
      setSelectedStudentIds(new Set());
    } else {
      setSelectedStudentIds(new Set(groupStudents.map(s => s.id)));
    }
    setValidationError(null);
  };

  const handleTypeChange = (newType: CertificateTypeKey) => {
    setType(newType);
    const defaults = getCertificateDefaultText(newType, language);
    setDescription(defaults.description);
    setCourseOrLevelTitle(defaults.title);
  };

  const handleLanguageChange = (newLang: CertificateLanguage) => {
    // F2: name edits are script-specific — Arabic edits carried into
    // a German bulk run (blocked) and Latin edits into an Arabic run
    // (saved silently as the Arabic recipient). Crossing ar<->Latin
    // drops them; de<->en keeps the Latin edits.
    if ((language === 'ar') !== (newLang === 'ar')) setLatinNamesEdits({});
    setLanguage(newLang);
    const defaults = getCertificateDefaultText(type, newLang);
    setDescription(defaults.description);
    setCourseOrLevelTitle(defaults.title);
    setValidationError(null);
  };

  const issuingRef = useRef(false);
  // CrossC: a throw during issuing left the guard latched — the
  // button stayed dead for the life of the modal with no error shown.
  const handleGenerateBulk = () => {
    try {
      handleGenerateBulkInner();
    } catch (err) {
      console.error('Bulk certificate issue failed', err);
      issuingRef.current = false;
      setValidationError(
        _t('⚠️ تعذّر إصدار الشهادات — حاول مرة أخرى.', '⚠️ Could not issue certificates — please retry.', '⚠️ Zertifikate konnten nicht ausgestellt werden — bitte erneut versuchen.')
      );
    }
  };
  const handleGenerateBulkInner = () => {
    // Review21: double-tap issued every certificate twice.
    if (issuingRef.current) return;
    issuingRef.current = true;
    setValidationError(null);
    const targetStudents = groupStudents.filter(s => selectedStudentIds.has(s.id));
    if (targetStudents.length === 0) { issuingRef.current = false; return; }

    // Review 15 #19: the SAME validation as the individual form, per
    // selected student — an Arabic-script name on a German/English
    // certificate and an empty/invalid/future issue date used to be
    // exported and stored here while the individual form refused.
    const nameIssues: string[] = [];
    let dateIssue: string | null = null;
    for (const student of targetStudents) {
      const customName = latinNamesEdits[student.id];
      const effectiveName = customName !== undefined
        ? customName
        : (language === 'ar' ? student.name : (student.certificateName || ''));
      const issue = validateCertificateForm({
        language,
        student,
        recipientName: effectiveName,
        issueDate
      });
      if (!issue) continue;
      if (issue.startsWith('issue_date')) dateIssue = issue;
      else nameIssues.push(student.name);
    }
    if (nameIssues.length > 0) {
      setValidationError(
        _t(
          `⚠️ يرجى كتابة اسم الشهادة باللاتينية للطلاب الآتي أسماؤهم قبل الإصدار: ${nameIssues.join('، ')}`,
          `⚠️ Please provide Latin certificate names for: ${nameIssues.join(', ')}`,
          `⚠️ Bitte geben Sie lateinische Namen für folgende Schüler an: ${nameIssues.join(', ')}`
        )
      );
      issuingRef.current = false;
      return;
    }
    if (dateIssue) {
      setValidationError(
        dateIssue === 'issue_date_future'
          ? _t('⚠️ تاريخ الإصدار في المستقبل.', '⚠️ Issue date is in the future.', '⚠️ Ausstellungsdatum liegt in der Zukunft.')
          : dateIssue === 'issue_date_invalid'
            ? _t('⚠️ تاريخ الإصدار غير صالح.', '⚠️ Issue date is invalid.', '⚠️ Ausstellungsdatum ist ungültig.')
            : _t('⚠️ تاريخ الإصدار مطلوب.', '⚠️ Issue date is required.', '⚠️ Ausstellungsdatum ist erforderlich.')
      );
      issuingRef.current = false;
      return;
    }

    // Apply and persist edited LATIN recipient names — only for
    // students actually selected, and only in a Latin language.
    // #22: in Arabic the input holds the Arabic name; persisting it
    // overwrote the saved Latin certificateName, and edits of
    // deselected students were saved too.
    const targetIds = new Set(targetStudents.map(st => st.id));
    const namesToUpdate = (language === 'en' || language === 'de')
      ? Object.entries(latinNamesEdits)
          .filter(([studentId, certName]) => targetIds.has(studentId)
            && typeof certName === 'string' && certName.trim().length > 0)
          .map(([studentId, certificateName]) => ({
            studentId,
            certificateName: (certificateName as string).trim()
          }))
      : [];
    
    if (namesToUpdate.length > 0) {
      updateStudentCertificateNamesBulk(namesToUpdate);
    }

    const isCustomBg = templateTab === 'ai_custom' && selectedCustomBg;
    const finalTemplateId = isCustomBg ? 'custom_ai_bg' : templateId;

    const payloadList = targetStudents.map(student => {
      const customVal = latinNamesEdits[student.id];
      const resolved = resolveCertificateRecipientName(
        language,
        student,
        customVal !== undefined ? customVal : (language === 'ar' ? student.name : student.certificateName)
      );

      const recipientName = resolved.name || (language === 'ar' ? student.name : 'Certificate Recipient');
      const grp = groups.find(g => g.id === student.groupId);

      return {
        studentId: student.id,
        studentName: student.name,
        recipientName: recipientName,
        // #22: the Latin name field never takes the Arabic recipient.
        studentCertificateName: ((language === 'en' || language === 'de') && customVal?.trim()
          ? customVal.trim()
          : (student.certificateName || '')).trim() || undefined,
        groupId: student.groupId,
        groupName: grp?.name,
        type,
        certificateType: type,
        templateId: finalTemplateId,
        template: finalTemplateId,
        customBackgroundId: isCustomBg ? selectedCustomBg.id : undefined,
        customBackgroundUrl: isCustomBg ? selectedCustomBg.imageUrl : undefined,
        customBackgroundTextColor: isCustomBg ? selectedCustomBg.textColorMode : undefined,
        language,
        title: courseOrLevelTitle.trim() || getCertificateDefaultText(type, language).title,
        courseOrLevelTitle: courseOrLevelTitle.trim() || getCertificateDefaultText(type, language).title,
        description: description.trim(),
        issueDate,
        instructorName: instructorName.trim() || currentTeacherName || TEACHER_BRAND_NAME,
        teacherName: instructorName.trim() || currentTeacherName || TEACHER_BRAND_NAME,
        centerOrSchoolName: centerOrSchoolName.trim() || undefined
      };
    });

    const created = addCertificatesBulk(payloadList);
    /* confetti removed */
    setIssuedCount(created.length);
    if (onBulkIssued) onBulkIssued(created);
  };

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div onClick={e => e.stopPropagation()} className="bg-surface dark:bg-slate-900 border border-surface-border dark:border-slate-800 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden animate-scale-up flex flex-col my-auto max-h-[92dvh]">
        
        {/* Header */}
        <div className="flex items-center justify-between px-3.5 py-2.5 sm:px-5 sm:py-4 border-b border-surface-border dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 shrink-0">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <Layers className="w-5 h-5 sm:w-6 sm:h-6 text-primary shrink-0" />
            <div className="min-w-0">
              <h2 className="text-xs sm:text-base font-black text-text-main truncate">
                {_t('إصدار شهادات جماعية للمجموعة', 'Bulk Certificates', 'Gruppenzertifikate')}
              </h2>
              <p className="text-[10px] sm:text-xs text-text-muted truncate hidden sm:block">
                {_t('توليد وتكريم جميع طلاب المجموعة بضغطة زر واحدة', 'Generate certificates for an entire group', 'Zertifikate für eine Gruppe generieren')}
              </p>
            </div>
          </div>
          <button aria-label={_t('إغلاق', 'Close', 'Schließen')} onClick={onClose} className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-1 sm:p-2 text-text-muted hover:text-text-main hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg sm:rounded-xl transition-colors cursor-pointer shrink-0">
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        {/* Success View */}
        {issuedCount !== null ? (
          <div className="p-6 text-center space-y-4 my-auto">
            <div className="w-16 h-16 rounded-3xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-10 h-10" />
            </div>

            <div className="space-y-1">
              <h3 className="text-xl font-black text-text-main">
                {_t(`تم إصدار ${issuedCount} شهادة بنجاح! 🏆`, `Successfully Issued ${issuedCount} Certificates! 🏆`, `${issuedCount} Zertifikate erfolgreich ausgestellt! 🏆`)}
              </h3>
              <p className="text-xs text-text-muted max-w-md mx-auto">
                {_t(
                  'تم حفظ جميع الشهادات بنجاح في أرشيف مركز الشهادات وملفات الطلاب بدون أي أخطاء.',
                  'All certificates have been successfully saved to the Certificate Center archive.',
                  'Alle Zertifikate wurden erfolgreich im Zertifikate-Center gespeichert.'
                )}
              </p>
            </div>

            <div className="pt-3">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 bg-primary hover:bg-primary-hover text-white font-black rounded-xl text-xs transition-colors cursor-pointer"
              >
                {_t('عرض في مركز الشهادات', 'View in Certificate Center', 'Im Zertifikate-Center ansehen')}
              </button>
            </div>
          </div>
        ) : (
          /* Form Content */
          <div className="p-5 overflow-y-auto space-y-4 text-xs sm:text-sm">
            
            {/* Validation Alert */}
            {validationError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-center gap-2.5 text-red-600 dark:text-red-400 text-xs font-bold animate-shake">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{validationError}</span>
              </div>
            )}

            {/* Group Selection */}
            <div className="space-y-1.5">
              <label htmlFor="fld-bulkcertificatemodal-1" className="block text-xs font-black text-text-main">
                {_t('اختر المجموعة المستهدفة:', 'Select Target Group:', 'Zielgruppe auswählen:')}
              </label>
              <select id="fld-bulkcertificatemodal-1"
                value={selectedGroupId}
                onChange={e => handleGroupChange(e.target.value)}
                className="w-full bg-surface dark:bg-slate-900 border border-surface-border dark:border-slate-700 rounded-xl px-3 py-2.5 text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="all">{_t('جميع الطلاب النشطين', 'All Active Students', 'Alle aktiven Schüler')}</option>
                {activeGroups.map(g => (
                  <option key={g.id} value={g.id}>{g.name} ({g.grade || 'General'})</option>
                ))}
              </select>
            </div>

            {/* Students Multi-Select Box */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-text-main">
                  {_t(`الطلاب المشمولين بالتكريم (${selectedInGroupCount}/${groupStudents.length}):`, `Included Students (${selectedInGroupCount}/${groupStudents.length}):`, `Schüler (${selectedInGroupCount}/${groupStudents.length}):`)}
                </label>
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="min-h-[44px] px-2 text-xs font-bold text-primary hover:underline cursor-pointer"
                >
                  {selectedInGroupCount === groupStudents.length && groupStudents.length > 0 ? _t('إلغاء تحديد الكل', 'Deselect All', 'Alle abwählen') : _t('تحديد الكل', 'Select All', 'Alle auswählen')}
                </button>
              </div>

              <div className="max-h-48 overflow-y-auto space-y-1.5 p-2 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-surface-border dark:border-slate-800">
                {groupStudents.length === 0 ? (
                  <div className="text-center py-4 text-xs text-text-muted">
                    {_t('لا يوجد طلاب في هذه المجموعة', 'No students in this group', 'Keine Schüler in dieser Gruppe')}
                  </div>
                ) : (
                  groupStudents.map(student => {
                    const isSelected = selectedStudentIds.has(student.id);
                    const isLatinLang = language === 'en' || language === 'de';
                    const customName = latinNamesEdits[student.id];
                    const currentRecipient = customName !== undefined 
                      ? customName 
                      : (isLatinLang ? (student.certificateName || '') : student.name);
                    const isMissingLatin = isLatinLang && !currentRecipient.trim();

                    return (
                      <div
                        key={student.id}
                        className={`p-2 rounded-xl flex items-center justify-between gap-2 transition-all ${
                          isSelected
                            ? 'bg-surface dark:bg-slate-900 border border-primary/40 shadow-2xs'
                            : 'bg-surface/60 dark:bg-slate-900/60 border border-surface-border dark:border-slate-800 opacity-60'
                        }`}
                      >
                        <div
                          onClick={() => toggleStudent(student.id)}
                          className="min-h-[44px] flex items-center gap-2 cursor-pointer flex-1 min-w-0"
                        >
                          <div className={`w-4 h-4 rounded-md flex items-center justify-center border transition-colors shrink-0 ${
                            isSelected ? 'bg-primary border-primary text-white' : 'border-slate-300 dark:border-slate-600'
                          }`}>
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>
                          <span dir="auto" className="font-bold text-xs text-text-main truncate text-start min-w-0">{student.name}</span>
                        </div>

                        {/* Inline Recipient Name with warning if Latin name missing */}
                        <div className="shrink-0 flex items-center gap-1.5">
                          {isMissingLatin && isSelected && (
                            <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold hidden sm:inline">
                              {_t('⚠️ مطلوب', '⚠️ Required', '⚠️ Erforderlich')}
                            </span>
                          )}
                          <input
                            type="text"
                            placeholder={isLatinLang ? 'Latin Name (e.g. Ali)' : 'الاسم بالعربية'}
                            value={currentRecipient}
                            onChange={e => {
                              setLatinNamesEdits(prev => ({ ...prev, [student.id]: e.target.value }));
                              setValidationError(null);
                            }}
                            className={`min-h-[44px] w-36 sm:w-44 px-2 py-1 bg-slate-50 dark:bg-slate-800 border rounded-lg text-[11px] font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary ${
                              isMissingLatin && isSelected
                                ? 'border-amber-400 dark:border-amber-500/70 bg-amber-50/20'
                                : 'border-surface-border dark:border-slate-700'
                            }`}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Type, Language & Template */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label htmlFor="fld-bulkcertificatemodal-2" className="block text-xs font-black text-text-main">
                  {_t('نوع الشهادة (مُقسّمة حسب الفئات)', 'Certificate Category & Type', 'Zertifikatstyp')}
                </label>
                <select id="fld-bulkcertificatemodal-2"
                  value={type}
                  onChange={e => handleTypeChange(e.target.value as CertificateTypeKey)}
                  className="w-full min-h-[44px] bg-surface dark:bg-slate-900 border border-surface-border dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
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
                  {_t('اللغة', 'Language', 'Sprache')}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'de', label: 'Deutsch' },
                    { id: 'en', label: 'English' },
                    { id: 'ar', label: 'العربية' }
                  ].map(lang => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => handleLanguageChange(lang.id as CertificateLanguage)}
                      className={`min-h-[44px] py-1.5 px-2 rounded-xl text-xs font-black border transition-all cursor-pointer text-center ${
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

            {/* Template & AI Background Selection */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-black text-text-main">
                  {_t('قالب وتصميم الشهادة', 'Template Design', 'Vorlage')}
                </label>

                {savedAIBackgrounds.length > 0 && (
                  <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setTemplateTab('standard')}
                      className={`min-h-[44px] px-3 py-0.5 rounded-md transition-all cursor-pointer ${
                        templateTab === 'standard'
                          ? 'bg-surface dark:bg-slate-700 text-text-main shadow-xs'
                          : 'text-text-muted hover:text-text-main'
                      }`}
                    >
                      {_t('القوالب الجاهزة', 'Standard', 'Vorlagen')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTemplateTab('ai_custom')}
                      className={`min-h-[44px] px-3 py-0.5 rounded-md transition-all cursor-pointer flex items-center gap-1 ${
                        templateTab === 'ai_custom'
                          ? 'bg-primary text-white shadow-xs'
                          : 'text-primary'
                      }`}
                    >
                      <Sparkles className="w-3 h-3 text-amber-400" />
                      <span>{_t(`خلفيات AI (${savedAIBackgrounds.length})`, `AI (${savedAIBackgrounds.length})`, `KI (${savedAIBackgrounds.length})`)}</span>
                    </button>
                  </div>
                )}
              </div>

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
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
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
                        className={`p-1.5 rounded-xl border text-start transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between ${
                          isSelected
                            ? 'border-primary ring-2 ring-primary/20 bg-primary/5 shadow-xs'
                            : 'bg-surface dark:bg-slate-900 border-surface-border dark:border-slate-800'
                        }`}
                      >
                        <div className="relative aspect-[1.414/1] w-full rounded-lg overflow-hidden mb-1 bg-slate-950">
                          <img
                            src={bg.imageUrl}
                            alt={bg.name}
                            className="w-full h-full object-cover object-center"
                          />
                          {isSelected && (
                            <div className="absolute inset-0 bg-primary/20 flex items-center justify-center">
                              <div className="w-5 h-5 rounded-full bg-primary text-white flex items-center justify-center shadow-md">
                                <Check className="w-3 h-3" />
                              </div>
                            </div>
                          )}
                        </div>
                        <span dir="auto" className="block font-bold text-[10px] text-text-main truncate text-start">
                          {bg.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Course Title & Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label htmlFor="fld-bulkcertificatemodal-3" className="block text-xs font-bold text-text-muted">
                  {_t('عنوان الشهادة / التكريم', 'Certificate Title', 'Kurstitel')}
                </label>
                <input id="fld-bulkcertificatemodal-3"
                  type="text"
                  value={courseOrLevelTitle}
                  onChange={e => setCourseOrLevelTitle(e.target.value)}
                  className="w-full bg-surface dark:bg-slate-900 border border-surface-border dark:border-slate-700 rounded-xl min-h-[44px] px-2.5 py-2 text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="fld-bulkcertificatemodal-4" className="block text-xs font-bold text-text-muted">
                  {_t('تاريخ الإصدار', 'Issue Date', 'Ausstellungsdatum')}
                </label>
                <input id="fld-bulkcertificatemodal-4"
                  type="date"
                  value={issueDate}
                  onChange={e => setIssueDate(e.target.value)}
                  className="w-full bg-surface dark:bg-slate-900 border border-surface-border dark:border-slate-700 rounded-xl min-h-[44px] px-2.5 py-2 text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {/* Submit */}
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-surface-border dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 bg-surface dark:bg-slate-800 border border-surface-border dark:border-slate-700 text-text-muted hover:text-text-main font-bold rounded-xl text-xs cursor-pointer"
              >
                {_t('إلغاء', 'Cancel', 'Abbrechen')}
              </button>

              <button
                type="button"
                onClick={handleGenerateBulk}
                disabled={selectedInGroupCount === 0}
                className="min-h-[44px] px-6 py-2.5 bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-black rounded-xl text-xs flex items-center gap-2 shadow-sm transition-all cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>{_t(`إصدار ${selectedInGroupCount} شهادة للمجموعة`, `Generate ${selectedInGroupCount} Certificates`, `${selectedInGroupCount} Zertifikate generieren`)}</span>
              </button>
            </div>

          </div>
        )}

      </div>
    </div>
  );
};
