import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { 
  X, Download, Share2, FileText, Image as ImageIcon, Sparkles, 
  CheckCircle2, AlertCircle, Loader2, Printer, Palette, Info,
  Calendar as CalendarIcon, Clock
} from 'lucide-react';
import { 
  exportSchoolScheduleAsImage, 
  exportSchoolScheduleAsPdf, 
  exportSchoolScheduleAsIcs,
  shareSchoolSchedule, 
  printSchoolScheduleNative,
  SchoolScheduleExportFormat, 
  SchoolScheduleExportTheme,
  buildSchoolScheduleExportModel
} from '../services/schoolScheduleExportService';
import { getSchoolSettings } from '../utils/schoolUtils';
import { exportMasterSchedule, printMasterSchedule } from '../services/masterScheduleExportService';
import { useLocalToast } from '../shared/useLocalToast';

interface SchoolScheduleExportModalProps {
  onClose: () => void;
}

export const SchoolScheduleExportModal: React.FC<SchoolScheduleExportModalProps> = ({ onClose }) => {
  const { profile, _t, language } = useApp();
  const schoolSettings = getSchoolSettings(profile);

  const [selectedFormat, setSelectedFormat] = useState<SchoolScheduleExportFormat>('pdf');
  const [selectedTheme, setSelectedTheme] = useState<SchoolScheduleExportTheme>('clean_light');
  const [includePresenceInIcs, setIncludePresenceInIcs] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  // Pass9 P3-5: sequenced toasts + persistent live regions (repeat
  // identical message re-announces; first timer can't clear early).
  // Error has no auto-expiry (duration 0), as before.
  const { toastMsg: errorFeedback, showToast: showErrorFeedback, clearToast: clearErrorFeedback } = useLocalToast(0);
  const { toastMsg: successToast, showToast: showSuccessToast } = useLocalToast(2000);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Broad-build #4: a success close-timer must not fire into NEW work
  // started inside its 1500ms window. Every execute bumps the
  // generation + cancels the pending timer; the timer callback also
  // re-checks processing/generation before closing.
  const exportGenRef = useRef(0);
  const cancelPendingClose = () => {
    exportGenRef.current += 1;
    if (closeTimerRef.current) { clearTimeout(closeTimerRef.current); closeTimerRef.current = null; }
  };
  useEffect(() => () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  }, []);
  const [exportScope, setExportScope] = useState<string>('my_schedule');

  // Quick export model preview stats
  const previewModel = React.useMemo(() => {
    let settingsToUse = schoolSettings;
    let tName = profile?.displayName || '';
    if (exportScope !== 'my_schedule' && exportScope !== 'master') {
       const teacher = schoolSettings?.teachers?.find(t => t.id === exportScope);
       if (teacher) {
          settingsToUse = { ...schoolSettings, schedule: schoolSettings.teacherSchedules?.[exportScope] || {} };
          tName = teacher.name;
       }
    }
    
    // For master, we just show a generic preview
    if (exportScope === 'master') {
      return {
        ...buildSchoolScheduleExportModel(schoolSettings, profile, { language: language as any, theme: selectedTheme }),
        title: _t('الجدول الموحد للقسم', 'Unified Department Master Schedule', 'Abteilungsplan'),
        stats: { summaryLine: _t('كافة المعلمين', 'All Teachers', 'Alle Lehrer') },
        teacherName: ''
      };
    }

    return buildSchoolScheduleExportModel(settingsToUse, { ...profile, displayName: tName } as any, {
      language: language as any,
      theme: selectedTheme,
      // FIX165-D (06 P2): colleague scope = colleague's custom sessions.
      exportTeacherId: exportScope !== 'my_schedule' && exportScope !== 'master' ? exportScope : undefined
    });
  }, [schoolSettings, profile, language, selectedTheme, exportScope, _t]);

  // Pass10 P3-5: aria-disabled keeps focus; synchronous ref guard
  // (state alone lags a same-tick double tap).
  const processingRef = useRef(false);
  const handleExecuteSave = async () => {
    if (processingRef.current) return;
    cancelPendingClose();
    processingRef.current = true;
    setIsProcessing(true);
    clearErrorFeedback();
    setStatusMessage(_t('جاري إعداد الجدول للتصدير...', 'Preparing schedule for export...', 'Stundenplan wird vorbereitet...'));

    try {
      // Review20 fix2: no master ICS generator exists — master+ICS
      // silently exported the HOD's own ICS. Block it explicitly.
      if (exportScope === 'master' && selectedFormat === 'ics') {
        showErrorFeedback(_t('التقويم ICS غير متاح للجدول الموحد — اختر PDF أو صورة', 'ICS is not available for the master schedule — choose PDF or image', 'ICS für Abteilungsplan nicht verfügbar'));
        return;
      }
      let settingsToUse = schoolSettings;
      let tName = profile?.displayName || '';
      if (exportScope !== 'my_schedule' && exportScope !== 'master') {
         const teacher = schoolSettings?.teachers?.find(t => t.id === exportScope);
         if (teacher) {
            settingsToUse = { ...schoolSettings, schedule: schoolSettings.teacherSchedules?.[exportScope] || {} };
            tName = teacher.name;
         }
      }

      const options = {
        format: selectedFormat,
        theme: selectedTheme,
        language: language as any,
        includeSchoolTimes: includePresenceInIcs,
        exportTeacherId: exportScope !== 'my_schedule' && exportScope !== 'master' ? exportScope : undefined
      };

      if (selectedFormat === 'ics') {
        setStatusMessage(_t('جاري إنشاء ملف التقويم .ics...', 'Generating calendar .ics file...', 'ICS-Kalenderdatei wird erstellt...'));
        const result = await exportSchoolScheduleAsIcs(settingsToUse, { ...profile, displayName: tName } as any, options);
        if (!result.success) {
          throw new Error(result.error || 'Failed to export ICS');
        }
      } else if (selectedFormat === 'pdf') {
        setStatusMessage(_t('جاري إنشاء مستند PDF عالي الجودة...', 'Generating high quality PDF...', 'Hochwertiges PDF wird erstellt...'));
        const result = exportScope === 'master' ? await exportMasterSchedule(schoolSettings, profile as any, options, 'pdf', 'save') : await exportSchoolScheduleAsPdf(settingsToUse, { ...profile, displayName: tName } as any, options);
        if (!result.success) {
          throw new Error(result.error || 'Failed to export PDF');
        }
      } else {
        setStatusMessage(_t('جاري معالجة الصورة بجودة عالية...', 'Rendering high resolution image...', 'Bild wird in hoher Qualität gerendert...'));
        const result = exportScope === 'master' ? await exportMasterSchedule(schoolSettings, profile as any, options, 'image', 'save') : await exportSchoolScheduleAsImage(settingsToUse, { ...profile, displayName: tName } as any, options);
        if (!result.success) {
          throw new Error(result.error || 'Failed to export image');
        }
      }

      // Pass10 P3-3: close timer starts when the toast lands
      // (onShown), so a delayed frame can't close before feedback.
      const successGen = exportGenRef.current;
      showSuccessToast(_t('تم تجهيز الملف وحفظه بنجاح!', 'File created and saved successfully!', 'Datei erfolgreich gespeichert!'), 1500, () => {
        if (exportGenRef.current !== successGen) return;
        if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        closeTimerRef.current = setTimeout(() => {
          if (!processingRef.current && exportGenRef.current === successGen) onClose();
        }, 1500);
      });
    } catch (err: any) {
      console.error('[Export School Schedule Error]:', err);
      showErrorFeedback(_t(
        'تعذر إنشاء ملف التصدير. يرجى المحاولة مرة أخرى.',
        'Failed to generate export file. Please try again.',
        'Fehler beim Erstellen der Exportdatei. Bitte erneut versuchen.'
      ));
    } finally {
      processingRef.current = false;
      setIsProcessing(false);
      setStatusMessage('');
    }
  };

  const handleExecutePrint = () => {
    // Pass10 P3-5: aria-disabled print button — guard here.
    if (processingRef.current || selectedFormat === 'ics') return;
    cancelPendingClose();
    try {
      let settingsToUse = schoolSettings;
      let tName = profile?.displayName || '';
      if (exportScope !== 'my_schedule' && exportScope !== 'master') {
         const teacher = schoolSettings?.teachers?.find(t => t.id === exportScope);
         if (teacher) {
            settingsToUse = { ...schoolSettings, schedule: schoolSettings.teacherSchedules?.[exportScope] || {} };
            tName = teacher.name;
         }
      }

      const options = {
        format: selectedFormat,
        theme: selectedTheme,
        language: language as any,
        exportTeacherId: exportScope !== 'my_schedule' && exportScope !== 'master' ? exportScope : undefined
      };

      // Review20 fix2 (crossF P2-2): master scope prints the master.
      const result = exportScope === 'master'
        ? printMasterSchedule(schoolSettings, profile as any, options)
        : printSchoolScheduleNative(settingsToUse, { ...profile, displayName: tName } as any, options);
      if (!result.success) {
        throw new Error(result.error || 'Failed to print schedule');
      }
    } catch (err: any) {
      console.error('[Print School Schedule Error]:', err);
      showErrorFeedback(_t(
        'تعذر فتح نافذة الطباعة مباشرة. يرجى تصدير ملف PDF والطباعة منه.',
        'Could not open print window. Please export as PDF to print.',
        'Druckfenster konnte nicht geöffnet werden. Bitte als PDF exportieren.'
      ));
    }
  };

  const handleExecuteShare = async () => {
    if (processingRef.current) return;
    cancelPendingClose();
    processingRef.current = true;
    setIsProcessing(true);
    clearErrorFeedback();
    setStatusMessage(_t('جاري تجهيز الملف للمشاركة...', 'Preparing file for sharing...', 'Datei wird für Freigabe vorbereitet...'));

    try {
      if (exportScope === 'master' && selectedFormat === 'ics') {
        showErrorFeedback(_t('التقويم ICS غير متاح للجدول الموحد — اختر PDF أو صورة', 'ICS is not available for the master schedule — choose PDF or image', 'ICS für Abteilungsplan nicht verfügbar'));
        return;
      }
      
      let settingsToUse = schoolSettings;
      let tName = profile?.displayName || '';
      if (exportScope !== 'my_schedule' && exportScope !== 'master') {
         const teacher = schoolSettings?.teachers?.find(t => t.id === exportScope);
         if (teacher) {
            settingsToUse = { ...schoolSettings, schedule: schoolSettings.teacherSchedules?.[exportScope] || {} };
            tName = teacher.name;
         }
      }

      const options = {
        format: selectedFormat,
        theme: selectedTheme,
        language: language as any,
        includeSchoolTimes: includePresenceInIcs,
        exportTeacherId: exportScope !== 'my_schedule' && exportScope !== 'master' ? exportScope : undefined
      };

      const result = exportScope === 'master' ? await exportMasterSchedule(schoolSettings, profile as any, options, selectedFormat === 'pdf' ? 'pdf' : 'image', 'share') : await shareSchoolSchedule(settingsToUse, { ...profile, displayName: tName } as any, options);
      if (!result.success) {
        throw new Error(result.error || 'Failed to share schedule');
      }

      showSuccessToast((result as any).shared === false
        ? _t('تم حفظ الملف — لم تُفتح قائمة مشاركة', 'File saved — no share dialog opened', 'Datei gespeichert')
        : _t('تم فتح قائمة المشاركة بنجاح!', 'Share dialog opened successfully!', 'Freigabedialog geöffnet!'), 2000);
    } catch (err: any) {
      console.error('[Share School Schedule Error]:', err);
      showErrorFeedback(_t(
        'تعذر فتح المشاركة. يرجى المحاولة مرة أخرى أو استخدام خيار الحفظ.',
        'Could not open share dialog. Please try again or download the file.',
        'Freigabe konnte nicht geöffnet werden. Bitte Datei speichern oder erneut versuchen.'
      ));
    } finally {
      processingRef.current = false;
      setIsProcessing(false);
      setStatusMessage('');
    }
  };

  return (
    <div 
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-xs animate-fade-in"
      // Pass11 P3-5: backdrop close routes through the same
      // processing guard as X/format/print/share/save — a backdrop
      // tap mid-export unmounted the success toast + close timer.
      onClick={() => { if (!processingRef.current) onClose(); }}
    >
      <div
        className="w-full max-w-lg bg-surface border border-surface-border rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] animate-scale-up"
        onClick={(e) => e.stopPropagation()}
        id="school-schedule-export-modal"
      >
        {/* MODAL HEADER */}
        <div className="px-3.5 py-2.5 sm:p-4 border-b border-surface-border flex items-center justify-between bg-surface-hover/50">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-primary-soft text-primary flex items-center justify-center border border-primary-border shrink-0">
              <Download className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-base font-black text-text-main leading-tight truncate">
                {_t('تصدير جدول المدرسة', 'Export School Schedule', 'Schulplan exportieren')}
              </h2>
              <p className="text-[10px] sm:text-xs text-text-muted mt-0.5 truncate">
                {previewModel.stats.summaryLine}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => { if (!processingRef.current) onClose(); }}
              aria-disabled={isProcessing}
              aria-label={_t('إغلاق', 'Close', 'Schließen')}
              className={`p-1 sm:p-1.5 rounded-lg sm:rounded-xl text-text-muted hover:text-text-main hover:bg-surface-border/40 transition-colors shrink-0 min-w-[44px] min-h-[44px] inline-flex items-center justify-center ${isProcessing ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>

        {/* MODAL BODY */}
        <div className="p-3.5 sm:p-5 overflow-y-auto space-y-3.5 sm:space-y-4 custom-scrollbar">
          <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{successToast ?? ''}</div>
          <div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only">{errorFeedback ?? ''}</div>
          {/* SUCCESS NOTIFICATION */}
          {successToast && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-xs font-bold flex items-center gap-2.5 animate-scale-up">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
              <span>{successToast}</span>
            </div>
          )}

          {/* ERROR FEEDBACK */}
          {errorFeedback && (
            <div className="p-3.5 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-xs font-bold flex items-center gap-2.5 animate-scale-up">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
              <span>{errorFeedback}</span>
            </div>
          )}

          
          {/* TEACHER SELECTION (IF HOD) */}
          {schoolSettings.teachers && schoolSettings.teachers.length > 0 && (
            <div className="space-y-2.5">
              <label htmlFor="fld-schoolscheduleexportmodal-1" className="text-xs font-black text-text-muted uppercase tracking-wider block">
                {_t('اختر الجدول للتصدير', 'Select Schedule to Export', 'Wählen Sie den zu exportierenden Stundenplan')}
              </label>
              <select id="fld-schoolscheduleexportmodal-1"
                value={exportScope}
                onChange={(e) => {
                  // Review21: the HOD entry in the teachers list IS
                  // "my schedule" — as a teacher scope it swapped in
                  // teacherSchedules.hod (custom mirrors only) and
                  // exported an empty/incomplete timetable.
                  setExportScope(e.target.value === 'hod' ? 'my_schedule' : e.target.value);
                  if (e.target.value === 'master' && selectedFormat === 'ics') {
                    setSelectedFormat('pdf');
                  }
                }}
                className="w-full p-3 rounded-2xl border border-surface-border bg-surface text-text-main text-xs font-bold shadow-xs focus:ring-primary focus:border-primary outline-none"
              >
                <option value="my_schedule">{_t('جدولي الخاص', 'My Own Schedule', 'Mein eigener Stundenplan')}</option>
                <option value="master">{_t('الجدول الموحد للقسم', 'Master Unified Matrix', 'Gesamter Abteilungsplan')}</option>
                <optgroup label={_t('جداول المعلمين', 'Teachers', 'Lehrer')}>
                  {schoolSettings.teachers.map(t => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </optgroup>
              </select>
            </div>
          )}

          {/* FORMAT SELECTION */}
          <div className="space-y-2.5">
            <label className="text-xs font-black text-text-muted uppercase tracking-wider block">
              {_t('صيغة التصدير', 'Export Format', 'Exportformat')}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {/* ICS CALENDAR BUTTON */}
              <button
                type="button"
                onClick={() => { if (!processingRef.current && exportScope !== 'master') setSelectedFormat('ics'); }}
                aria-disabled={isProcessing || exportScope === 'master'}
                className={`p-3 rounded-2xl border text-start flex flex-col justify-between gap-2 transition-all cursor-pointer ${
                  (selectedFormat === 'ics'
                    ? 'bg-primary-soft border-primary text-primary shadow-xs '
                    : 'bg-surface border-surface-border text-text-muted hover:border-surface-border-soft hover:bg-surface-hover ') +
                  (exportScope === 'master' || isProcessing ? 'opacity-40 cursor-not-allowed grayscale' : '')
                }`}
              >
                <div className="flex items-center justify-between">
                  <CalendarIcon className="w-5 h-5 text-primary" />
                  {selectedFormat === 'ics' && (
                    <span className="w-2 h-2 rounded-full bg-primary" />
                  )}
                </div>
                <div>
                  <div className="text-xs font-black text-text-main">
                    iCal (.ics)
                  </div>
                  <div className="text-[10px] text-text-muted opacity-80 leading-tight mt-0.5">
                    {_t('Google / Apple Calendar', 'Google / Apple Calendar', 'Kalendersync')}
                  </div>
                </div>
              </button>

              {/* PDF BUTTON */}
              <button
                type="button"
                onClick={() => { if (!processingRef.current) setSelectedFormat('pdf'); }}
                aria-disabled={isProcessing}
                className={`p-3 rounded-2xl border text-start flex flex-col justify-between gap-2 transition-all cursor-pointer ${
                  selectedFormat === 'pdf'
                    ? 'bg-primary-soft border-primary text-primary shadow-xs'
                    : 'bg-surface border-surface-border text-text-muted hover:border-surface-border-soft hover:bg-surface-hover'
                } ${isProcessing ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <FileText className="w-5 h-5" />
                  {selectedFormat === 'pdf' && (
                    <span className="w-2 h-2 rounded-full bg-primary" />
                  )}
                </div>
                <div>
                  <div className="text-xs font-black text-text-main">
                    PDF (A4)
                  </div>
                  <div className="text-[10px] text-text-muted opacity-80 leading-tight mt-0.5">
                    {_t('طباعة أفقية Landscape', 'Landscape Print', 'Druckoptimiert')}
                  </div>
                </div>
              </button>

              {/* PNG BUTTON */}
              <button
                type="button"
                onClick={() => { if (!processingRef.current) setSelectedFormat('png'); }}
                aria-disabled={isProcessing}
                className={`p-3 rounded-2xl border text-start flex flex-col justify-between gap-2 transition-all cursor-pointer ${
                  selectedFormat === 'png'
                    ? 'bg-primary-soft border-primary text-primary shadow-xs'
                    : 'bg-surface border-surface-border text-text-muted hover:border-surface-border-soft hover:bg-surface-hover'
                } ${isProcessing ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <ImageIcon className="w-5 h-5" />
                  {selectedFormat === 'png' && (
                    <span className="w-2 h-2 rounded-full bg-primary" />
                  )}
                </div>
                <div>
                  <div className="text-xs font-black text-text-main">
                    PNG
                  </div>
                  <div className="text-[10px] text-text-muted opacity-80 leading-tight mt-0.5">
                    {_t('دقة فائقة Retina', 'Retina High-Res', 'Ultra-Scharf')}
                  </div>
                </div>
              </button>

              {/* JPG BUTTON */}
              <button
                type="button"
                onClick={() => { if (!processingRef.current) setSelectedFormat('jpeg'); }}
                aria-disabled={isProcessing}
                className={`p-3 rounded-2xl border text-start flex flex-col justify-between gap-2 transition-all cursor-pointer ${
                  selectedFormat === 'jpeg'
                    ? 'bg-primary-soft border-primary text-primary shadow-xs'
                    : 'bg-surface border-surface-border text-text-muted hover:border-surface-border-soft hover:bg-surface-hover'
                } ${isProcessing ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <ImageIcon className="w-5 h-5" />
                  {selectedFormat === 'jpeg' && (
                    <span className="w-2 h-2 rounded-full bg-primary" />
                  )}
                </div>
                <div>
                  <div className="text-xs font-black text-text-main">
                    JPG
                  </div>
                  <div className="text-[10px] text-text-muted opacity-80 leading-tight mt-0.5">
                    {_t('حجم خفيف ومضغوط', 'Light & Compact', 'Kompakt')}
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* ICS SPECIFIC OPTIONS */}
          {selectedFormat === 'ics' && (
            <div className="p-3.5 rounded-2xl bg-surface-hover border border-surface-border space-y-2">
              <label className="min-h-[44px] flex items-center justify-between gap-2 cursor-pointer">
                <span className="flex items-center gap-2 text-xs font-bold text-text-main">
                  <Clock className="w-4 h-4 text-primary" />
                  <span>{_t('تضمين كتلة الدوام والحضور المدرسي', 'Include school presence hours', 'Schulanwesenheitszeiten einbeziehen')}</span>
                </span>
                <input
                  type="checkbox"
                  checked={includePresenceInIcs}
                  onChange={(e) => setIncludePresenceInIcs(e.target.checked)}
                  className="w-5 h-5 rounded text-primary focus:ring-primary cursor-pointer shrink-0"
                />
              </label>
              <p className="text-[11px] text-text-muted">
                {_t(
                  'سيتم إنشاء أحداث أسبوعية متكررة (RRULE) لكل حصة دراسية مع تنبيهات مسبقة قبل كل حصة بـ 15 دقيقة.',
                  'Creates recurring weekly events (RRULE) for each period with 15-minute advance alarms in Google Calendar & Apple Calendar.',
                  'Erstellt wöchentlich wiederkehrende Termine mit Erinnerungen 15 Minuten vor Beginn.'
                )}
              </p>
            </div>
          )}

          {/* THEME STYLE SELECTION (FOR PDF/IMAGE) */}
          {selectedFormat !== 'ics' && (
            <div className="space-y-2.5">
              <label className="text-xs font-black text-text-muted uppercase tracking-wider block">
                {_t('مظهر المستند المطبوع', 'Print & Theme Styling', 'Erscheinungsbild')}
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => { if (!processingRef.current) setSelectedTheme('clean_light'); }}
                  aria-disabled={isProcessing}
                  className={`p-3 rounded-2xl border text-start flex items-center gap-3 transition-all cursor-pointer ${
                    selectedTheme === 'clean_light'
                      ? 'bg-primary-soft border-primary text-primary shadow-xs'
                      : 'bg-surface border-surface-border text-text-muted hover:bg-surface-hover'
                  } ${isProcessing ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-black text-text-main truncate">
                      {_t('كلاسيكي فاتح (مثالي للطباعة)', 'Classic Print (Light)', 'Klassischer Druck (Hell)')}
                    </div>
                    <div className="text-[10px] text-text-muted truncate">
                      {_t('خلفية بيضاء وتباين عالي', 'White canvas, high contrast', 'Weißer Hintergrund')}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => { if (!processingRef.current) setSelectedTheme('brand_accent'); }}
                  aria-disabled={isProcessing}
                  className={`p-3 rounded-2xl border text-start flex items-center gap-3 transition-all cursor-pointer ${
                    selectedTheme === 'brand_accent'
                      ? 'bg-primary-soft border-primary text-primary shadow-xs'
                      : 'bg-surface border-surface-border text-text-muted hover:bg-surface-hover'
                  } ${isProcessing ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <Palette className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-black text-text-main truncate">
                      {_t('ثيم Glück الملون', 'Glück Accent Theme', 'Glück Farb-Theme')}
                    </div>
                    <div className="text-[10px] text-text-muted truncate">
                      {_t('خلايا ملونة بلمسات التطبيق', 'App colored badges', 'Farbige Akzente')}
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* MINIATURE PREVIEW CARD */}
          <div className="p-4 rounded-2xl bg-surface-hover/80 border border-surface-border space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-text-main">
              <span className="flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-primary" />
                {_t('معاينة تفاصيل التصدير', 'Export Summary Preview', 'Vorschau-Zusammenfassung')}
              </span>
              <span className="text-[11px] text-text-muted">
                {previewModel.days.length} {_t('أيام', 'Days', 'Tage')} • {previewModel.periods.length} {_t('حصص', 'Periods', 'Stunden')}
              </span>
            </div>

            <div className="p-3 bg-white text-slate-900 rounded-xl border border-slate-200 text-xs space-y-2 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="font-black text-slate-900">{previewModel.title}</span>
                <span className="text-[10px] font-bold text-slate-500">{previewModel.exportDateFormatted}</span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-600 font-bold">
                <span>{previewModel.stats.summaryLine}</span>
                {previewModel.teacherName && (
                  <span>{previewModel.teacherName}</span>
                )}
              </div>
              <div className="text-[10px] text-slate-400 font-medium">
                {_t(
                  'يتم التصدير مباشرة من بيانات الجدول مع دعم كامل للغة العربية والاتجاه من اليمين لليسار بدقة عالية.',
                  'Exported programmatically from raw schedule data with full RTL and high resolution vector rendering.',
                  'Wird direkt aus den Plandaten im hochauflösenden Format generiert.'
                )}
              </div>
            </div>
          </div>
        </div>

        {/* MODAL ACTIONS FOOTER */}
        <div className="p-4 sm:p-5 border-t border-surface-border bg-surface-hover/30 flex flex-col sm:flex-row items-center gap-2.5">
          {/* DIRECT PRINT BUTTON */}
          <button
            type="button"
            onClick={handleExecutePrint}
            aria-disabled={isProcessing || selectedFormat === 'ics'}
            className={`w-full sm:w-auto flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-surface border border-surface-border text-text-main hover:bg-surface-hover font-black text-xs transition-all active:scale-95 cursor-pointer shadow-2xs ${selectedFormat === 'ics' || isProcessing ? 'opacity-40 cursor-not-allowed' : ''}`}
            title={_t('طباعة فورية للجدول', 'Print Schedule Directly', 'Direkt drucken')}
          >
            <Printer className="w-4 h-4 text-primary shrink-0" />
            <span>{_t('طباعة فورية', 'Print Now', 'Drucken')}</span>
          </button>

          {/* SHARE BUTTON (ANDROID SHARE SHEET / WEB SHARE) */}
          <button
            type="button"
            onClick={handleExecuteShare}
            aria-disabled={isProcessing}
            className={`w-full sm:flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-surface border border-surface-border text-text-main hover:bg-surface-hover font-bold text-xs transition-all active:scale-95 shadow-2xs ${isProcessing ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            {isProcessing ? (
              <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
            ) : (
              <Share2 className="w-4 h-4 text-primary shrink-0" />
            )}
            <span>{_t('مشاركة', 'Share', 'Teilen')}</span>
          </button>

          {/* SAVE / DOWNLOAD BUTTON */}
          <button
            type="button"
            onClick={handleExecuteSave}
            aria-disabled={isProcessing}
            className={`w-full sm:flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white font-black text-xs transition-all active:scale-95 shadow-sm ${isProcessing ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span className="truncate">{statusMessage || _t('جاري التصدير...', 'Exporting...', 'Wird exportiert...')}</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {selectedFormat === 'ics'
                    ? _t('حفظ التقويم (.ics)', 'Save Calendar (.ics)', 'Speichern (.ics)')
                    : selectedFormat === 'pdf' 
                      ? _t('حفظ PDF', 'Save PDF', 'PDF speichern')
                      : _t('حفظ الصورة', 'Save Image', 'Bild speichern')
                  }
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
