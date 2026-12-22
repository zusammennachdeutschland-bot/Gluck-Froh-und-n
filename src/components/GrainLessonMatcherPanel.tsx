import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  RefreshCw, AlertTriangle, ExternalLink, Sparkles,
  Check, X, BookOpen, ShieldCheck, Link2, Layers, ChevronDown, ChevronUp, Edit3, Copy
} from 'lucide-react';
import {
  Lesson,
  Group,
  Student,
  GrainDiscoveredRecording,
  GrainLessonMetadata,
  GrainEducationalDraft,
  GrainWorkflowStatusBadge
} from '../types';
import {
  loadGrainIntegrationMeta,
  loadDiscoveredGrainRecordings,
  saveDiscoveredGrainRecordings,
  syncGrainRecordingsIncrementally,
  prepareConfirmedGrainLessonAttachment,
  recordConfirmedGrainGroupLearning,
  generateEducationalDraftForRecording,
  buildLernstudioDraftFromGrainEducationalDraft,
  isGrainRecordingUrl,
  isPlaceholderGrainRecordingUrl,
  extractStructuredLessonContentForLesson,
  applyExtractedLessonContentToLesson,
  saveTeacherEditedGrainLessonContent,
  acceptPendingUpdatedLessonExtraction,
  detectGrainTwoPartRecordingPairs
} from '../services/grainService';
import { storage } from '../services/storageService';
import { findPairedGrainRecording } from './GrainTitlePicker';
import { detectMeetingLinkPlatform } from '../utils/groupPlatformUtils';
import { normalizeModeToken } from '../services/zoomSessionStandardizer';
import { useLocalToast } from '../shared/useLocalToast';
import { parseRecordingStartMs } from '../shared/recordingStartTime';

// R36: Arabic/variant matchStatus + slot spellings classify canonical.
const normTok36 = (v: unknown): string => {
  const t = typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  const ar: Record<string,string> = { 'تمت_المطابقة_تلقائياً':'automatically_matched',
    'تمت_المطابقة_تلقائيا':'automatically_matched', 'مطابقة_تلقائية':'automatically_matched',
    'مرتبط_بالفعل':'already_linked', 'غير_مرتبط':'unmatched',
    'الجزء_الثاني':'part2', 'جزء_٢':'part2', 'جزء_2':'part2' };
  return ar[t] || t;
};


interface GrainLessonMatcherPanelProps {
  selectedLesson: Lesson;
  lessons: Lesson[];
  groups: Group[];
  students: Student[];
  lessonRecordingLink: string;
  lessonRecordingLink2: string;
  lessonZoomMeetingLink: string;
  grainMeta?: GrainLessonMetadata;
  onApplyConfirmedMatch: (params: {
    targetSlot: 'part1' | 'part2';
    recordingUrl: string;
    updatedGrainMeta: GrainLessonMetadata;
    targetLessonId: string;
  }) => void;
  onUpdateLesson?: (lessonId: string, patch: Partial<Lesson>) => void;
  _t: (ar: string, en: string, de?: string) => string;
  triggerToast?: (msg: string) => void;
}

export const GrainLessonMatcherPanel: React.FC<GrainLessonMatcherPanelProps> = ({
  selectedLesson,
  lessons,
  groups,
  students,
  lessonRecordingLink,
  lessonRecordingLink2,
  lessonZoomMeetingLink,
  grainMeta,
  onApplyConfirmedMatch,
  onUpdateLesson,
  _t,
  triggerToast
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [zoomLinkCopied, setZoomLinkCopied] = useState(false);

  // v2: the Zoom link is read-only — copy it to the clipboard on tap.
  const handleCopyZoomLink = async () => {
    if (!lessonZoomMeetingLink) return;
    try {
      await navigator.clipboard.writeText(lessonZoomMeetingLink);
      setZoomLinkCopied(true);
      window.setTimeout(() => setZoomLinkCopied(false), 1500);
    } catch {
      triggerToast?.(_t('تعذّر نسخ الرابط', 'Could not copy the link', 'Link konnte nicht kopiert werden'));
    }
  };
  const [connected, setConnected] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [extractingContent, setExtractingContent] = useState(false);
  const [errorMessage, setErrorMessageState] = useState<string | null>(null);
  // Pass11 P3-7: sequenced assertive announcement behind a
  // persistent live region (visible banner kept mid-repeat, so a
  // repeat identical error re-announces without flickering).
  const { toastMsg: errorAnnounce, showToast: announceError, clearToast: clearErrorAnnounce } = useLocalToast(0);
  const setErrorMessage = (msg: string | null) => {
    setErrorMessageState(msg);
    if (msg) announceError(msg, 0); else clearErrorAnnounce();
  };
  const [recordings, setRecordings] = useState<GrainDiscoveredRecording[]>([]);
  const [showAllRecordings, setShowAllRecordings] = useState(false);
  const [selectedTargetSlot, setSelectedTargetSlot] = useState<Record<string, 'part1' | 'part2'>>({});
  const [selectedAlternateLessonId, setSelectedAlternateLessonId] = useState<Record<string, string>>({});
  const [overwritePromptRecording, setOverwritePromptRecording] = useState<{
    recording: GrainDiscoveredRecording;
    slot: 'part1' | 'part2';
    existingUrl: string;
    targetLesson: Lesson;
  } | null>(null);

  // 7-Section German Extracted Content Editor State
  const [isEditingExtractedContent, setIsEditingExtractedContent] = useState(false);
  // Abdo 2026-12-11: the extracted 7-section Grain content is verified once
  // from the session and then must stay HIDDEN — collapsed by default, only a
  // small header shows. The data itself stays in grainMeta for the AI
  // title/homework pickers; only the display is hidden.
  const [isExtractedContentExpanded, setIsExtractedContentExpanded] = useState(false);
  const [editThema, setEditThema] = useState('');
  const [editInhalteText, setEditInhalteText] = useState('');
  const [editBeispieleText, setEditBeispieleText] = useState('');
  const [editUebungenText, setEditUebungenText] = useState('');
  const [editOffenePunkteText, setEditOffenePunkteText] = useState('');

  // Educational Draft Review state (Sections 10 & 12) — Lernstudio draft
  // only. The summary/homework approve paths into the lesson report were
  // removed 2026-12-11 (Abdo re-scope): the draft's regex-derived text was
  // the wrong text in the report. Explanation/homework now come only from
  // the AI lecture summary card in the report, or from Abdo writing them.
  const [analyzingRecordingId, setAnalyzingRecordingId] = useState<string | null>(null);
  const [activeDraft, setActiveDraft] = useState<GrainEducationalDraft | null>(null);
  const [editableLernstudioTitle, setEditableLernstudioTitle] = useState('');
  const [lernstudioSavedIds, setLernstudioSavedIds] = useState<Record<string, boolean>>({});
  const lernstudioSavingRef = useRef<Set<string>>(new Set());

  // Hydrate cached recordings & connection status
  useEffect(() => {
    const cached = loadDiscoveredGrainRecordings();
    setRecordings(cached);
    const meta = loadGrainIntegrationMeta();
    setConnected(meta.connected);
  }, [selectedLesson.id]);

  // Enrich current lesson with live form values for matching preview
  const effectiveLessons = useMemo(() => {
    return lessons.map((l) =>
      l.id === selectedLesson.id
        ? {
            ...l,
            recordingLink: lessonRecordingLink || l.recordingLink,
            recordingLink2: lessonRecordingLink2 || l.recordingLink2,
            zoomMeetingLink: lessonZoomMeetingLink || l.zoomMeetingLink,
            grainMeta: grainMeta || l.grainMeta
          }
        : l
    );
  }, [lessons, selectedLesson.id, lessonRecordingLink, lessonRecordingLink2, lessonZoomMeetingLink, grainMeta]);

  const effectiveSelectedLesson = useMemo(
    () => effectiveLessons.find((l) => l.id === selectedLesson.id) || selectedLesson,
    [effectiveLessons, selectedLesson]
  );

  const handleSyncRecordings = async () => {
    if (syncing) return;
    setSyncing(true);
    setErrorMessage(null);
    try {
      const result = await syncGrainRecordingsIncrementally({
        lessons: effectiveLessons,
        groups,
        students,
        onUpdateLesson
      });
      if (!result.success) {
        setErrorMessage(
          result.error ||
            _t(
              'تعذر جلب التسجيلات من Grain. تأكد من إعداد مفتاح الربط في الإعدادات.',
              'Could not fetch recordings from Grain. Verify your Personal API Token in Settings.',
              'Aufnahmen konnten nicht abgerufen werden. Bitte Token in den Einstellungen prüfen.'
            )
        );
        return;
      }
      setRecordings(result.recordings);
      setConnected(true);
      if (triggerToast) {
        triggerToast(
          _t(
            `تم فحص تسجيلات Grain (${result.recordings.length} تسجيل)`,
            `Synced ${result.recordings.length} Grain recordings`,
            `${result.recordings.length} Grain-Aufnahmen synchronisiert`
          )
        );
      }
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          _t(
            'تعذر جلب التسجيلات من Grain.',
            'Could not fetch recordings from Grain.',
            'Aufnahmen konnten nicht abgerufen werden.'
          )
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleRunLessonContentExtraction = async (lessonToExtract: Lesson, recsList: GrainDiscoveredRecording[]) => {
    if (extractingContent) return;
    setExtractingContent(true);
    try {
      const extracted = await extractStructuredLessonContentForLesson({
        lesson: lessonToExtract,
        recordings: recsList
      });
      const applied = applyExtractedLessonContentToLesson(lessonToExtract, extracted);
      if (applied.updated && onUpdateLesson) {
        onUpdateLesson(lessonToExtract.id, applied.lessonPatch);
      }
    } catch {
      // Handled gracefully by extractor status
    } finally {
      setExtractingContent(false);
    }
  };

  // Filter recordings relevant to this lesson (same date or suggested for this lesson), or all if toggled
  const visibleRecordings = useMemo(() => {
    if (showAllRecordings) return recordings;
    return recordings.filter((rec) => {
      if (rec.suggestedLessonId === selectedLesson.id) return true;
      if (rec.confirmedLessonId === selectedLesson.id) return true;
      if (rec.evidence?.recordingDateLocal === selectedLesson.date) return true;
      // Round31: startsWith matched the UTC date inside the ISO string
      // (and nothing at all for epoch/Firestore shapes) — compare the
      // LOCAL calendar date of the parsed instant.
      const startMs = parseRecordingStartMs(rec.startDatetime);
      if (startMs) {
        const d = new Date(startMs);
        const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (ymd === selectedLesson.date) return true;
      }
      if (rec.candidates.some((c) => c.lessonId === selectedLesson.id)) return true;
      return false;
    });
  }, [recordings, showAllRecordings, selectedLesson.id, selectedLesson.date]);

  const handleConfirmMatch = async (
    rec: GrainDiscoveredRecording,
    slotOverride?: 'part1' | 'part2',
    forceOverwrite = false
  ) => {
    const slot = slotOverride || selectedTargetSlot[rec.id] || (rec.detectedPartSlot === 'part2' ? 'part2' : 'part1');
    const preferredSlot = slot === 'part2' ? 'recordingLink2' : 'recordingLink';
    const targetLessonId = selectedAlternateLessonId[rec.id] || selectedLesson.id;
    const targetLesson = effectiveLessons.find((l) => l.id === targetLessonId) || selectedLesson;

    try {
      const prepared = prepareConfirmedGrainLessonAttachment({
        lesson: targetLesson,
        recording: rec,
        preferredSlot,
        allowOverwrite: forceOverwrite
      });

      if (prepared.requiresOverwriteConfirmation && !forceOverwrite) {
        setOverwritePromptRecording({
          recording: rec,
          slot,
          existingUrl: prepared.existingUrlInTargetSlot || '',
          targetLesson
        });
        return;
      }

      setOverwritePromptRecording(null);
      let workingLesson: Lesson = {
        ...targetLesson,
        ...prepared.proposedLessonPatch
      };

      onApplyConfirmedMatch({
        targetSlot: slot,
        recordingUrl: rec.recordingUrl,
        updatedGrainMeta: prepared.proposedLessonPatch.grainMeta!,
        targetLessonId: targetLesson.id
      });

      // Requirement 1: First-Time Manual Assignment = Permanent Recurring Learning
      recordConfirmedGrainGroupLearning({
        recording: rec,
        lesson: targetLesson,
        groups,
        students,
        previousSuggestedGroupId: rec.candidates?.[0]?.groupId || rec.matchedGroupId,
        previousSuggestedLessonId: rec.candidates?.[0]?.lessonId || rec.suggestedLessonId
      });

      // Requirement 3: When Part 1 is matched, automatically check for an unambiguous Part 2 (~40-42m gap)
      const pairedList = detectGrainTwoPartRecordingPairs({
        recordings: recordings.map((item) =>
          item.id === rec.id
            ? {
                ...item,
                matchStatus: 'already_linked' as const,
                confirmedLessonId: targetLesson.id,
                matchedGroupId: targetLesson.groupId || undefined
              }
            : item
        ),
        lessons: effectiveLessons.map((l) => (l.id === workingLesson.id ? workingLesson : l)),
        groups,
        students
      });

      const pairedPart2 = pairedList.find(
        (r) =>
          r.id !== rec.id &&
          String(r.pairedRecordingId||'').trim() === String(rec.id||'').trim() &&
          normTok36(r.detectedPartSlot) === 'part2' &&
          normTok36(r.matchStatus) === 'automatically_matched'
      );

      if (pairedPart2 && !(workingLesson.recordingLink2 || '').trim()) {
        const part2Prepared = prepareConfirmedGrainLessonAttachment({
          lesson: workingLesson,
          recording: pairedPart2,
          preferredSlot: 'recordingLink2',
          allowOverwrite: false,
          matchedAutomatically: true
        });
        if (!part2Prepared.requiresOverwriteConfirmation) {
          workingLesson = {
            ...workingLesson,
            ...part2Prepared.proposedLessonPatch
          };
          onApplyConfirmedMatch({
            targetSlot: 'part2',
            recordingUrl: pairedPart2.recordingUrl,
            updatedGrainMeta: part2Prepared.proposedLessonPatch.grainMeta!,
            targetLessonId: targetLesson.id
          });
        }
      }

      const nextList = pairedList.map((item) =>
        item.id === rec.id || (pairedPart2 && item.id === pairedPart2.id)
          ? {
              ...item,
              matchStatus: 'already_linked' as const,
              confirmedLessonId: targetLesson.id,
              matchedGroupId: targetLesson.groupId || undefined
            }
          : item
      );
      setRecordings(nextList);
      saveDiscoveredGrainRecordings(nextList);

      // Requirement 4 & 5: Automatically extract and save 7-section German lesson content
      await handleRunLessonContentExtraction(workingLesson, nextList);

      if (triggerToast) {
        triggerToast(
          _t(
            'تم تأكيد ربط تسجيل Grain وحفظ نمط الحصة المتكررة واستخراج المحتوى بنجاح',
            'Confirmed Grain link, learned recurring pattern & extracted lesson content',
            'Grain-Aufnahme bestätigt, Serienmuster gelernt & Unterrichtsinhalt extrahiert'
          )
        );
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to attach recording');
    }
  };

  const handleRejectMatch = (rec: GrainDiscoveredRecording) => {
    const nextList = recordings.map((item) =>
      item.id === rec.id
        ? { ...item, matchStatus: 'unmatched' as const, suggestedLessonId: undefined }
        : item
    );
    setRecordings(nextList);
    saveDiscoveredGrainRecordings(nextList);
  };

  const handleStartEditExtractedContent = () => {
    const ext = effectiveSelectedLesson.grainMeta?.extractedLessonContent;
    if (!ext) return;
    setEditThema(ext.themaDerStunde || '');
    setEditInhalteText((ext.behandelteInhalte || []).join('\n'));
    setEditBeispieleText((ext.beispiele || []).join('\n'));
    setEditUebungenText((ext.uebungenUndAktivitaeten || []).join('\n'));
    setEditOffenePunkteText((ext.offenePunkte || []).join('\n'));
    setIsExtractedContentExpanded(true);
    setIsEditingExtractedContent(true);
  };

  const handleSaveEditedExtractedContent = () => {
    const patch = saveTeacherEditedGrainLessonContent(effectiveSelectedLesson, {
      themaDerStunde: editThema.trim(),
      behandelteInhalte: editInhalteText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      beispiele: editBeispieleText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      uebungenUndAktivitaeten: editUebungenText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      offenePunkte: editOffenePunkteText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
    });
    if (onUpdateLesson) {
      onUpdateLesson(effectiveSelectedLesson.id, patch);
    }
    setIsEditingExtractedContent(false);
    if (triggerToast) {
      triggerToast(
        _t(
          'تم حفظ تعديلات المعلم على ملخص الحصة (محمية من الاستبدال التلقائي)',
          'Saved teacher-edited lesson summary (protected from auto-overwrite)',
          'Lehrkraft-Bearbeitung gespeichert (vor Überschreiben geschützt)'
        )
      );
    }
  };

  const handleAcceptPendingUpdatedExtraction = () => {
    const patch = acceptPendingUpdatedLessonExtraction(effectiveSelectedLesson);
    if (onUpdateLesson && Object.keys(patch).length > 0) {
      onUpdateLesson(effectiveSelectedLesson.id, patch);
    }
  };

  const handleAnalyzeRecording = async (rec: GrainDiscoveredRecording) => {
    if (analyzingRecordingId === rec.id) return;
    setAnalyzingRecordingId(rec.id);
    setErrorMessage(null);
    try {
      const res = await generateEducationalDraftForRecording(rec, {
        lesson: selectedLesson,
        students,
        includeTranscriptAnalysis: true,
        // Review 2026-12-14: include the other part of a two-part lesson
        // (identifier-backed pairing only), same as the report picker.
        pairedRecording: findPairedGrainRecording(recordings, rec, selectedLesson) || null,
        // The panel's draft feeds the Lernstudio set only — it never
        // composes a lecture summary (that lives in the report card),
        // so no free AI call is spent here.
        composeSummary: false
      });
      if (!res.success || !res.draft) {
        setErrorMessage(
          res.error ||
            _t(
              'تعذر استخراج المسودة التعليمية من التسجيل.',
              'Could not generate educational draft from recording.',
              'Entwurf konnte nicht erstellt werden.'
            )
        );
        return;
      }
      setActiveDraft(res.draft);
      setEditableLernstudioTitle(
        `Grain Draft: ${selectedLesson.title || rec.title} (${selectedLesson.date})`
      );
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          _t(
            'تعذر استخراج المسودة التعليمية من نص التسجيل.',
            'Could not generate educational draft from recording transcript.',
            'Entwurf konnte nicht aus dem Transkript erstellt werden.'
          )
      );
    } finally {
      setAnalyzingRecordingId(null);
    }
  };

  const handleSaveApprovedLernstudioDraft = async () => {
    if (!activeDraft) return;
    // Review 17 #40: claim synchronously — the disabled state only lands
    // after the storage await, so a fast double-tap saved two copies.
    if (lernstudioSavingRef.current.has(activeDraft.recordingId)) return;
    lernstudioSavingRef.current.add(activeDraft.recordingId);
    setLernstudioSavedIds((prev) => ({ ...prev, [activeDraft.recordingId]: true }));
    try {
      const draftSet = buildLernstudioDraftFromGrainEducationalDraft(activeDraft, {
        title: editableLernstudioTitle.trim() || undefined,
        grade: selectedLesson.grade || 'A1',
        level: 'A1'
      });

      const raw = await storage.getItem<any>('ags19_lernstudio_data');
      let parsed: { customSets?: any[]; progress?: any } = { customSets: [], progress: {} };
      if (raw) {
        if (typeof raw === 'string') {
          try {
            parsed = JSON.parse(raw);
          } catch {}
        } else if (typeof raw === 'object') {
          parsed = raw;
        }
      }
      const existingSets = Array.isArray(parsed.customSets) ? parsed.customSets : [];
      parsed.customSets = [draftSet, ...existingSets];
      await storage.setItem('ags19_lernstudio_data', JSON.stringify(parsed));

      setLernstudioSavedIds((prev) => ({ ...prev, [activeDraft.recordingId]: true }));
      if (triggerToast) {
        triggerToast(
          _t(
            'تم حفظ مسودة Lernstudio المعتمدة في مكتبتك بنجاح!',
            'Approved Lernstudio draft saved to your library!',
            'Lernstudio-Entwurf in der Bibliothek gespeichert!'
          )
        );
      }
    } catch {
      // Save failed: release the claim so the teacher can retry.
      lernstudioSavingRef.current.delete(activeDraft.recordingId);
      setLernstudioSavedIds((prev) => ({ ...prev, [activeDraft.recordingId]: false }));
    }
  };

  const renderWorkflowLabel = (badge: GrainWorkflowStatusBadge, idx: number) => {
    const sep = idx > 0 ? <span aria-hidden="true" className="text-text-muted/60">·</span> : null;
    switch (badge) {
      case 'automatically_matched':
        return (
          <React.Fragment key={badge}>
            {sep}
            <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
              {_t('مطابقة تلقائية ✓', 'Automatically matched', 'Automatisch zugeordnet')}
            </span>
          </React.Fragment>
        );
      case 'part1_detected':
        return (
          <React.Fragment key={badge}>
            {sep}
            <span className="text-[11px] font-semibold text-sky-600 dark:text-sky-400">
              {_t('تم اكتشاف الجزء 1', 'Part 1 detected', 'Teil 1 erkannt')}
            </span>
          </React.Fragment>
        );
      case 'part2_detected':
        return (
          <React.Fragment key={badge}>
            {sep}
            <span className="text-[11px] font-semibold text-primary">
              {_t('تم اكتشاف الجزء 2 (+40د)', 'Part 2 detected', 'Teil 2 erkannt')}
            </span>
          </React.Fragment>
        );
      case 'lesson_content_extracted':
        return (
          <React.Fragment key={badge}>
            {sep}
            <span className="text-[11px] font-semibold text-primary">
              {_t('تم استخراج محتوى الحصة ✓', 'Lesson content extracted', 'Unterrichtsinhalt extrahiert')}
            </span>
          </React.Fragment>
        );
      case 'transcript_unavailable':
        return (
          <React.Fragment key={badge}>
            {sep}
            <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
              {_t('النص غير متاح', 'Transcript unavailable', 'Transkript nicht verfügbar')}
            </span>
          </React.Fragment>
        );
      case 'needs_teacher_confirmation':
        return (
          <React.Fragment key={badge}>
            {sep}
            <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
              {_t('يحتاج تأكيد المعلم', 'Needs teacher confirmation', 'Bestätigung erforderlich')}
            </span>
          </React.Fragment>
        );
      default:
        return null;
    }
  };

  const renderMatchStatusText = (status: GrainDiscoveredRecording['matchStatus']) => {
    switch (status) {
      case 'automatically_matched':
        return (
          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
            {_t('تمت المطابقة تلقائياً ✓', 'Automatically matched', 'Automatisch zugeordnet')}
          </span>
        );
      case 'strong_match':
        return (
          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
            {_t('تطابق قوي (يحتاج تأكيدك لمرة واحدة)', 'Strong match (Confirm once)', 'Starke Übereinstimmung')}
          </span>
        );
      case 'suggested_match':
        return (
          <span className="text-[11px] font-semibold text-primary">
            {_t('اقتراح ذكي', 'Suggested match', 'Vorschlag')}
          </span>
        );
      case 'needs_confirmation':
        return (
          <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
            {_t('يحتاج تأكيد المعلم', 'Needs teacher confirmation', 'Bestätigung erforderlich')}
          </span>
        );
      case 'multiple_possible_lessons':
        return (
          <span className="text-[11px] font-semibold text-primary">
            {_t('أكثر من حصة محتملة', 'Multiple possible lessons', 'Mehrere mögliche Lektionen')}
          </span>
        );
      case 'already_linked':
        return (
          <span className="text-[11px] font-semibold text-sky-600 dark:text-sky-400">
            {_t('مرتبط بالفعل ✓', 'Already linked ✓', 'Bereits verknüpft ✓')}
          </span>
        );
      case 'inaccessible':
        return (
          <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
            {_t('غير متاح', 'Inaccessible', 'Nicht zugänglich')}
          </span>
        );
      default:
        return (
          <span className="text-[11px] font-medium text-text-muted">
            {_t('غير مرتبط', 'Unmatched', 'Nicht zugeordnet')}
          </span>
        );
    }
  };

  const extractedContent = effectiveSelectedLesson.grainMeta?.extractedLessonContent;
  const lessonWorkflowBadges = effectiveSelectedLesson.grainMeta?.workflowStatuses || [];

  // P2-16 (restored guard): a Grain URL must never be displayed as the Zoom
  // link. The v2 redesign removed the typing field and its guard, so a
  // legacy Grain URL stored as zoomMeetingLink reached this row. The modal
  // sanitizes it on load; this is the display-level safety net, with the
  // old warning text.
  const zoomLinkIsGrainUrl =
    isGrainRecordingUrl(lessonZoomMeetingLink) || isPlaceholderGrainRecordingUrl(lessonZoomMeetingLink);
  // Label follows the link itself (Abdo 2026-12-10: Asser's Meet link was
  // still labelled Zoom-Link). Platform is detected from the URL, never
  // from the stored group platform field.
  const meetingPlatform = detectMeetingLinkPlatform(lessonZoomMeetingLink);
  const meetingPlatformName = meetingPlatform === 'meet' ? 'Google Meet' : 'Zoom';

  // Offline (in-person) lessons have no recording: never show the Zoom-link
  // input or attempt any Grain linking/sync for them.
  if (normalizeModeToken(selectedLesson.type) === 'offline') return null; // Round25/30 variant spellings

  // Cancelled lessons have no recording either: never search Grain for one.
  if (normalizeModeToken(selectedLesson.status) === 'cancelled') return null; // Round30: 'canceled' too

  return (
    <div className="pt-2.5 border-t border-surface-border space-y-2.5">
      <div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only">{errorAnnounce ?? ''}</div>
      {/* v2: the Zoom link is never typed — it comes from the synced session (single source of truth). Read-only row + open/copy; a warning row when unsynced. */}
      <div className="space-y-1">
        <div className="flex items-center justify-between flex-wrap gap-1.5 text-[11px] font-bold text-text-muted">
          <span className="flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-primary" />
            <span>
              {_t(
                `رابط ${meetingPlatformName} — من البرنامج، مش منك`,
                `${meetingPlatformName} link — from the program, not from you`,
                `${meetingPlatformName}-Link — vom Programm, nicht von dir`
              )}
            </span>
          </span>
          <div className="flex items-center gap-1.5 flex-wrap">
            {lessonWorkflowBadges.map((b, i) => renderWorkflowLabel(b, i))}
            {grainMeta?.matchingStatus === 'confirmed' && (
              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{_t('مرتبط بـ Grain ✓', 'Grain Confirmed ✓', 'Grain bestätigt ✓')}</span>
              </span>
            )}
          </div>
        </div>
        {zoomLinkIsGrainUrl ? (
          <div className="flex items-center gap-1.5 px-3 py-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl text-[11px] font-bold text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              {_t(
                'تنبيه: هذا رابط تسجيل Grain وليس رابط اجتماع Zoom. ضع رابط Grain في خانة التسجيل بالأعلى.',
                'Note: This is a Grain recording URL, not a Zoom meeting URL. Place Grain URLs in the recording field above.',
                'Hinweis: Dies ist eine Grain-Aufnahme-URL, keine Zoom-Meeting-URL.'
              )}
            </span>
          </div>
        ) : lessonZoomMeetingLink ? (
          <div className="flex items-center gap-2 px-3 py-2 bg-primary-soft/40 border border-primary-border/60 rounded-xl">
            <span className="flex-1 min-w-0 truncate font-mono text-xs text-text-main text-left" dir="ltr">
              {lessonZoomMeetingLink}
            </span>
            <a
              href={lessonZoomMeetingLink}
              target="_blank"
              rel="noreferrer"
              aria-label={_t(`فتح رابط ${meetingPlatformName}`, `Open ${meetingPlatformName} link`, `${meetingPlatformName}-Link öffnen`)}
              className="text-primary hover:text-primary-hover shrink-0 cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={handleCopyZoomLink}
              aria-label={_t(`نسخ رابط ${meetingPlatformName}`, `Copy ${meetingPlatformName} link`, `${meetingPlatformName}-Link kopieren`)}
              className="text-primary hover:text-primary-hover shrink-0 cursor-pointer"
            >
              {zoomLinkCopied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 px-3 py-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl text-[11px] font-bold text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              {_t(
                'رابط الاجتماع لسه متزامنش — زامن الجلسة أولاً',
                'Meeting link not synced yet — sync the session first',
                'Meeting-Link noch nicht synchronisiert — bitte zuerst synchronisieren'
              )}
            </span>
          </div>
        )}
      </div>

      {/* Requirement 4, 5 & 6: Structured 7-Section German Lesson Summary Card */}
      {extractedContent && (
        <div className="p-3 rounded-2xl bg-surface border border-surface-border space-y-2.5 shadow-2xs">
          <div className="flex items-center justify-between flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setIsExtractedContentExpanded((prev) => !prev)}
              aria-expanded={isExtractedContentExpanded}
              className="flex items-center gap-1.5 flex-wrap text-left cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="text-xs font-bold text-text-main">
                {_t(
                  'محتوى الحصة المستخرج من Grain (7 أقسام تعليمية)',
                  'Extracted Lesson Content from Grain (7 German Sections)',
                  'Extrahierter Unterrichtsinhalt aus Grain (7 Abschnitte)'
                )}
              </span>
              <span
                className={`text-[11px] font-semibold ${
                  extractedContent.teacherEdited || extractedContent.origin === 'teacher_edited'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-primary'
                }`}
              >
                ·{' '}
                {extractedContent.teacherEdited || extractedContent.origin === 'teacher_edited'
                  ? _t('معدّل بواسطة المعلم ✓', 'Teacher-edited ✓', 'Von Lehrkraft bearbeitet ✓')
                  : _t('مستخرج من Grain (Transcript & AI Notes)', 'Grain Transcript & AI Notes', 'Grain-Transkript & KI-Notizen')}
              </span>
              {extractedContent.partCount === 2 && (
                <span className="text-[11px] font-semibold text-text-muted">
                  · {_t('مدمج (الجزء 1 + الجزء 2)', 'Merged (Part 1 + Part 2)', 'Zusammengeführt (Teil 1 + Teil 2)')}
                </span>
              )}
              {isExtractedContentExpanded ? (
                <ChevronUp className="w-3.5 h-3.5 text-text-muted shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-text-muted shrink-0" />
              )}
            </button>

            {isExtractedContentExpanded && extractedContent.transcriptStatus !== 'transcript_unavailable' && !isEditingExtractedContent && (
              <button
                type="button"
                onClick={handleStartEditExtractedContent}
                className="inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded-lg bg-surface-hover hover:bg-surface border border-surface-border text-[11px] font-bold text-text-main cursor-pointer transition-colors"
              >
                <Edit3 className="w-3 h-3" />
                <span>{_t('تعديل الأقسام', 'Edit Sections', 'Abschnitte bearbeiten')}</span>
              </button>
            )}
          </div>

          {(isExtractedContentExpanded || isEditingExtractedContent) && (extractedContent.transcriptStatus === 'transcript_unavailable' ? (
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-200">
              {_t(
                'النص الكامل وملاحظات AI Notes غير متاحة حالياً من Grain لهذا التسجيل. لم يتم توليد أي محتوى افتراضي.',
                'Transcript and AI Notes are unavailable from Grain for this recording. No fabricated content was generated.',
                'Transkript und KI-Notizen in Grain nicht verfügbar. Es wurden keine künstlichen Inhalte erzeugt.'
              )}
            </div>
          ) : isEditingExtractedContent ? (
            <div className="space-y-2 text-xs">
              <div>
                <label className="text-[11px] font-semibold text-text-muted block mb-1">Thema der Stunde:</label>
                <input
                  type="text"
                  value={editThema}
                  onChange={(e) => setEditThema(e.target.value)}
                  className="w-full min-h-[36px] px-2.5 rounded-xl border border-surface-border bg-surface-hover text-xs text-text-main"
                  dir="ltr"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-text-muted block mb-1">
                    Behandelte Inhalte (1 pro Zeile):
                  </label>
                  <textarea
                    rows={3}
                    value={editInhalteText}
                    onChange={(e) => setEditInhalteText(e.target.value)}
                    className="w-full p-2 rounded-xl border border-surface-border bg-surface-hover text-xs text-text-main"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-text-muted block mb-1">
                    Beispiele (1 pro Zeile):
                  </label>
                  <textarea
                    rows={3}
                    value={editBeispieleText}
                    onChange={(e) => setEditBeispieleText(e.target.value)}
                    className="w-full p-2 rounded-xl border border-surface-border bg-surface-hover text-xs text-text-main"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-text-muted block mb-1">
                    Übungen und Aktivitäten (1 pro Zeile):
                  </label>
                  <textarea
                    rows={2}
                    value={editUebungenText}
                    onChange={(e) => setEditUebungenText(e.target.value)}
                    className="w-full p-2 rounded-xl border border-surface-border bg-surface-hover text-xs text-text-main"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-text-muted block mb-1">
                    Offene Punkte (1 pro Zeile):
                  </label>
                  <textarea
                    rows={2}
                    value={editOffenePunkteText}
                    onChange={(e) => setEditOffenePunkteText(e.target.value)}
                    className="w-full p-2 rounded-xl border border-surface-border bg-surface-hover text-xs text-text-main"
                    dir="ltr"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingExtractedContent(false)}
                  className="min-h-[44px] px-2.5 rounded-lg border border-surface-border bg-surface-hover hover:bg-surface text-xs font-bold text-text-main cursor-pointer transition-colors"
                >
                  {_t('إلغاء', 'Cancel', 'Abbrechen')}
                </button>
                <button
                  type="button"
                  onClick={handleSaveEditedExtractedContent}
                  className="min-h-[34px] px-3.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-xs font-bold cursor-pointer transition-colors"
                >
                  {_t('حفظ تعديلات المعلم', 'Save Teacher Edits', 'Lehrkraft-Änderungen speichern')}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-1.5 text-[11px] text-left" dir="ltr">
              {extractedContent.themaDerStunde && (
                <div>
                  <span className="font-bold text-primary">
                    Thema der Stunde:{' '}
                  </span>
                  <span className="font-semibold text-text-main">{extractedContent.themaDerStunde}</span>
                </div>
              )}

              {extractedContent.behandelteInhalte.length > 0 && (
                <div>
                  <span className="font-bold text-text-muted">
                    Behandelte Inhalte:{' '}
                  </span>
                  <span className="text-text-main">
                    {extractedContent.behandelteInhalte.join(' · ')}
                  </span>
                </div>
              )}

              {extractedContent.neueWoerterUndRedemittel.length > 0 && (
                <div>
                  <span className="font-bold text-text-muted block mb-0.5">
                    Neue Wörter und Redemittel:
                  </span>
                  <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-text-main">
                    {extractedContent.neueWoerterUndRedemittel.map((v, idx) => (
                      <span key={idx}>
                        <span className="font-semibold">
                          {v.article ? `${v.article} ` : ''}
                          {v.german}
                        </span>
                        {v.arabic ? <span className="text-text-muted"> ({v.arabic})</span> : ''}
                        {idx < extractedContent.neueWoerterUndRedemittel.length - 1 ? <span aria-hidden="true" className="text-text-muted/60"> ·</span> : null}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {extractedContent.grammatik.length > 0 && (
                <div>
                  <span className="font-bold text-text-muted">Grammatik: </span>
                  <span className="text-text-main">
                    {extractedContent.grammatik.map((g) => `${g.topic} (${g.explanationDe})`).join(' · ')}
                  </span>
                </div>
              )}

              {extractedContent.beispiele.length > 0 && (
                <div>
                  <span className="font-bold text-text-muted">Beispiele: </span>
                  <span className="text-text-main italic">
                    {extractedContent.beispiele.map((b) => `„${b}“`).join(' · ')}
                  </span>
                </div>
              )}

              {extractedContent.uebungenUndAktivitaeten.length > 0 && (
                <div>
                  <span className="font-bold text-text-muted">
                    Übungen und Aktivitäten:{' '}
                  </span>
                  <span className="text-text-main">
                    {extractedContent.uebungenUndAktivitaeten.join(' · ')}
                  </span>
                </div>
              )}

              {extractedContent.offenePunkte.length > 0 && (
                <div>
                  <span className="font-bold text-amber-700 dark:text-amber-300">
                    Offene Punkte:{' '}
                  </span>
                  <span className="text-text-main">{extractedContent.offenePunkte.join(' · ')}</span>
                </div>
              )}
            </div>
          ))}

          {/* Pending updated extraction notice when teacher had already edited and Part 2 arrived */}
          {extractedContent.pendingUpdatedExtraction && (
            <div className="p-2.5 rounded-xl bg-primary-soft border border-primary-border flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-text-main">
                {_t(
                  'وصل تحديث جديد لمحتوى الحصة (مثل الجزء 2)، وتم الحفاظ على تعديلاتك الحالية.',
                  'New recording part content arrived; your teacher edits were preserved.',
                  'Neuer Aufnahmeteil verfügbar; Ihre Lehrkraft-Bearbeitung wurde geschützt.'
                )}
              </span>
              <button
                type="button"
                onClick={handleAcceptPendingUpdatedExtraction}
                className="min-h-[32px] px-3 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg font-bold shrink-0 cursor-pointer transition-colors"
              >
                {_t('دمج التحديث الجديد', 'Apply Updated Extraction', 'Aktualisierung übernehmen')}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Collapsible Grain Smart Assistant Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-primary" />
          <span>
            {_t('Grain', 'Grain', 'Grain')}
          </span>
          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {isExpanded && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {effectiveSelectedLesson.grainMeta?.recordingId && (
              <button
                type="button"
                onClick={() => handleRunLessonContentExtraction(effectiveSelectedLesson, recordings)}
                aria-disabled={extractingContent}
                className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-[11px] font-bold bg-primary-soft hover:bg-primary/20 text-primary border border-primary-border transition-colors cursor-pointer aria-disabled:opacity-50 disabled:opacity-50"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>
                  {extractingContent
                    ? _t('جاري الاستخراج...', 'Extracting...', 'Extrahiere...')
                    : _t('الملخص', 'Summary', 'Zusammenfassung')}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSyncRecordings}
              aria-disabled={syncing}
              className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-[11px] font-bold bg-primary hover:bg-primary-hover text-primary-fg transition-colors cursor-pointer aria-disabled:opacity-50 disabled:opacity-50 shadow-2xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>
                {syncing
                  ? _t('جاري الفحص...', 'Syncing...', 'Synchronisiere...')
                  : _t('جلب', 'Fetch', 'Abrufen')}
              </span>
            </button>
          </div>
        )}
      </div>

      {isExpanded && (
        <div className="p-2.5 rounded-xl bg-surface-hover/50 border border-surface-border space-y-2">
          {/* Mandatory Rule 2 & Rule 5 Notice */}
          <div className="flex items-center justify-end flex-wrap gap-1.5 text-[11px] text-text-muted">
            <button
              type="button"
              onClick={() => setShowAllRecordings((prev) => !prev)}
              className="font-bold text-primary hover:underline cursor-pointer"
            >
              {showAllRecordings
                ? _t('عرض تسجيلات هذا اليوم فقط', 'Show matching date only', 'Nur passendes Datum zeigen')
                : _t(`عرض كل التسجيلات (${recordings.length})`, `Show all (${recordings.length})`, `Alle anzeigen (${recordings.length})`)}
            </button>
          </div>

          {errorMessage && (
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Overwrite Confirmation Prompt */}
          {overwritePromptRecording && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                {_t(
                  `يوجد رابط تسجيل محفوظ بالفعل في (${overwritePromptRecording.slot === 'part1' ? 'الجزء 1' : 'الجزء 2'}). هل تريد استبداله برابط Grain المختار؟`,
                  `A recording link already exists in ${overwritePromptRecording.slot === 'part1' ? 'Part 1' : 'Part 2'}. Replace it with this Grain recording?`,
                  `Es existiert bereits ein Link in ${overwritePromptRecording.slot === 'part1' ? 'Teil 1' : 'Teil 2'}. Ersetzen?`
                )}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleConfirmMatch(
                      overwritePromptRecording.recording,
                      overwritePromptRecording.slot,
                      true
                    )
                  }
                  className="min-h-[44px] px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer transition-colors"
                >
                  {_t('نعم، استبدال الرابط', 'Yes, Replace Link', 'Ja, ersetzen')}
                </button>
                <button
                  type="button"
                  onClick={() => setOverwritePromptRecording(null)}
                  className="min-h-[44px] px-2.5 rounded-lg bg-surface hover:bg-surface-hover text-text-main border border-surface-border text-xs font-bold cursor-pointer transition-colors"
                >
                  {_t('إلغاء', 'Cancel', 'Abbrechen')}
                </button>
              </div>
            </div>
          )}

          {/* Discovered Recordings List */}
          {visibleRecordings.length === 0 ? (
            <div className="text-center py-3 text-xs text-text-muted">
              {connected
                ? _t(
                    'لا توجد تسجيلات مطابقة لهذا التاريخ حالياً. اضغط "جلب التسجيلات من Grain" أو "عرض كل التسجيلات".',
                    'No matching recordings for this date yet. Click "Fetch Grain Recordings" or "Show all".',
                    'Noch keine passenden Aufnahmen für dieses Datum.'
                  )
                : _t(
                    'اربط حساب Grain من الإعدادات أو اضغط "جلب التسجيلات من Grain" للبدء.',
                    'Connect Grain in Settings or click "Fetch Grain Recordings" to start.',
                    'Grain in den Einstellungen verbinden oder Aufnahmen abrufen.'
                  )}
            </div>
          ) : (
            <div className="rounded-xl bg-surface border border-surface-border divide-y divide-surface-border max-h-64 overflow-y-auto">
              {visibleRecordings.map((rec) => {
                const candidateForCurrent = rec.candidates.find((c) => c.lessonId === selectedLesson.id);
                const topCandidate = candidateForCurrent || rec.candidates[0];
                const slot =
                  selectedTargetSlot[rec.id] ||
                  (rec.detectedPartSlot === 'part2' ? 'part2' : 'part1');

                return (
                  <div
                    key={rec.id}
                    className="p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-text-main truncate">
                            {rec.title}
                          </span>
                          <span aria-hidden="true" className="text-text-muted/60">·</span>
                          {renderMatchStatusText(rec.matchStatus)}
                          {(rec.workflowStatuses || []).length > 0 && (
                            <>
                              <span aria-hidden="true" className="text-text-muted/60">·</span>
                              {(rec.workflowStatuses || []).map((b, i) => renderWorkflowLabel(b, i))}
                            </>
                          )}
                          {topCandidate && (
                            <span className="text-[11px] font-mono font-semibold text-text-muted tabular-nums">
                              · {topCandidate.confidenceScore}%
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-text-muted mt-0.5 flex-wrap tabular-nums">
                          <span>{rec.evidence?.recordingDateLocal || (() => { const ms = parseRecordingStartMs(rec.startDatetime); if (!ms) return '—'; const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })()}</span>
                          <span aria-hidden="true">·</span>
                          <span>{rec.evidence?.recordingStartTimeLocal || (() => { const ms = parseRecordingStartMs(rec.startDatetime); if (!ms) return '—'; const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; })()}</span>
                          <span aria-hidden="true">·</span>
                          <span>{rec.durationMinutes ? `${rec.durationMinutes} min` : '—'}</span>
                          {typeof rec.part2StartGapMinutes === 'number' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-primary font-semibold">
                                +{rec.part2StartGapMinutes}m gap
                              </span>
                            </>
                          )}
                          {rec.zoomMeetingUrl && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-600 dark:text-emerald-400 font-medium">Zoom source ✓</span>
                            </>
                          )}
                        </div>
                      </div>

                      {rec.recordingUrl && (
                        <a
                          href={rec.recordingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[32px] min-w-[32px] flex items-center justify-center text-primary hover:bg-primary-soft rounded-lg shrink-0 transition-colors"
                          title={_t('فتح في Grain', 'Open in Grain', 'In Grain öffnen')}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>

                    {/* Match Evidence Reasons */}
                    {topCandidate && topCandidate.evidence.reasons.length > 0 && (
                      <div className="text-[11px] text-text-muted bg-surface-hover/60 px-2.5 py-1.5 rounded-lg">
                        <span className="font-semibold text-text-main">
                          {_t('أدلة المطابقة: ', 'Match Evidence: ', 'Abgleich-Nachweise: ')}
                        </span>
                        {topCandidate.evidence.reasons.join(' · ')}
                      </div>
                    )}

                    {/* Supplementary Participant Display (Rule 2: Display only, never modifies attendance) */}
                    {rec.participantNames && rec.participantNames.length > 0 && (
                      <div className="text-[11px] text-text-muted">
                        <span className="font-semibold">
                          {_t(
                            'المشاركون في المكالمة (معلومة إضافية فقط): ',
                            'Call participants (supplementary info only): ',
                            'Teilnehmer (nur Zusatzinfo): '
                          )}
                        </span>
                        {rec.participantNames.join(', ')}
                      </div>
                    )}

                    {/* Multiple possible lessons selector */}
                    {rec.candidates.length > 1 && (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <span className="font-semibold text-text-muted">
                          {_t('اختر الحصة:', 'Select lesson:', 'Lektion wählen:')}
                        </span>
                        <select
                          value={selectedAlternateLessonId[rec.id] || selectedLesson.id}
                          onChange={(e) =>
                            setSelectedAlternateLessonId((prev) => ({
                              ...prev,
                              [rec.id]: e.target.value
                            }))
                          }
                          className="min-h-[32px] px-2.5 py-1 rounded-lg border border-surface-border bg-surface text-text-main text-[11px] font-semibold"
                        >
                          {rec.candidates.map((cand) => (
                            <option key={cand.lessonId} value={cand.lessonId}>
                              {cand.lessonTitle} ({cand.lessonDate} {cand.lessonTime}) - {cand.confidenceScore}%
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Teacher Confirmation & Educational Analysis Actions */}
                    <div className="flex items-center justify-between flex-wrap gap-1.5 pt-1.5 border-t border-surface-border">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <select
                          value={slot}
                          onChange={(e) =>
                            setSelectedTargetSlot((prev) => ({
                              ...prev,
                              [rec.id]: e.target.value as 'part1' | 'part2'
                            }))
                          }
                          className="min-h-[34px] px-2.5 rounded-xl border border-surface-border bg-surface-hover text-[11px] font-bold text-text-main"
                        >
                          <option value="part1">{_t('الجزء 1 (Part 1)', 'Part 1', 'Teil 1')}</option>
                          <option value="part2">{_t('الجزء 2 (Part 2)', 'Part 2', 'Teil 2')}</option>
                        </select>

                        <button
                          type="button"
                          onClick={() => handleConfirmMatch(rec, slot)}
                          className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-[11px] font-bold cursor-pointer transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>
                            {_t(
                              'تأكيد الربط وتعلّم النمط',
                              'Confirm & Learn Pattern',
                              'Bestätigen & Muster lernen'
                            )}
                          </span>
                        </button>

                        {normTok36(rec.matchStatus) !== 'unmatched' && normTok36(rec.matchStatus) !== 'already_linked' && (
                          <button
                            type="button"
                            onClick={() => handleRejectMatch(rec)}
                            className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-xl bg-surface-hover hover:bg-rose-500/10 text-text-muted hover:text-rose-600 dark:hover:text-rose-400 border border-surface-border text-[11px] font-bold cursor-pointer transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>{_t('رفض الاقتراح', 'Reject', 'Ablehnen')}</span>
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAnalyzeRecording(rec)}
                        aria-disabled={analyzingRecordingId === rec.id}
                        className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg bg-primary-soft hover:bg-primary/20 text-primary border border-primary-border text-[11px] font-bold cursor-pointer aria-disabled:opacity-50 disabled:opacity-50 transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {analyzingRecordingId === rec.id
                            ? _t('جاري التحليل...', 'Analyzing...', 'Analysiere...')
                            : _t('مسودة ولي الأمر والواجب و Lernstudio', 'Parent/Homework/Lernstudio Draft', 'Eltern-/Hausaufgaben-Entwurf')}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Teacher Review & Approval Panel for Educational Drafts (Sections 10, 11, 12) */}
          {activeDraft && (
            <div className="p-3 rounded-2xl bg-surface border border-primary-border space-y-3 animate-scale-up shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-primary" />
                  <h5 className="text-xs font-bold text-text-main">
                    {_t(
                      'مراجعة مسودة Grain لمجموعة Lernstudio (بإشراف المعلم فقط)',
                      'Teacher Review: Grain Draft for Lernstudio Set',
                      'Lehrkraft-Prüfung: Grain-Entwurf für Lernstudio'
                    )}
                  </h5>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveDraft(null)}
                  className="p-1 text-text-muted hover:text-rose-500 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Extracted German Vocabulary & Grammar Preview + Lernstudio Draft Save */}
              <div className="space-y-1.5 pt-2.5 border-t border-surface-border">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-text-main flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-primary" />
                    <span>
                      {_t(
                        `مسودة Lernstudio (${activeDraft.vocabulary.length} كلمات · ${activeDraft.grammar.length} قواعد)`,
                        `Lernstudio Draft (${activeDraft.vocabulary.length} Vocab · ${activeDraft.grammar.length} Grammar)`,
                        `Lernstudio-Entwurf (${activeDraft.vocabulary.length} Vokabeln · ${activeDraft.grammar.length} Grammatik)`
                      )}
                    </span>
                  </span>
                </div>

                {activeDraft.vocabulary.length > 0 && (
                  <div className="text-[11px] text-text-main leading-relaxed">
                    {activeDraft.vocabulary.slice(0, 8).map((v, i) => (
                      <span key={i}>
                        <span className="font-semibold">
                          {v.article ? `${v.article} ` : ''}{v.german}
                        </span>
                        {v.arabic ? <span className="text-text-muted"> ({v.arabic})</span> : ''}
                        {i < Math.min(8, activeDraft.vocabulary.length) - 1 ? <span aria-hidden="true" className="text-text-muted/60"> · </span> : ''}
                      </span>
                    ))}
                  </div>
                )}

                {activeDraft.grammar.length > 0 && (
                  <div className="text-[11px] text-text-muted space-y-0.5">
                    {activeDraft.grammar.map((g, idx) => (
                      <div key={idx}>
                        <span className="font-semibold text-text-main">{g.topic}:</span> {g.explanationAr}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={editableLernstudioTitle}
                    onChange={(e) => setEditableLernstudioTitle(e.target.value)}
                    className="flex-1 min-h-[38px] px-2.5 py-1 rounded-xl border border-surface-border bg-surface-hover text-xs text-text-main"
                    placeholder={_t('عنوان مجموعة Lernstudio', 'Lernstudio Set Title', 'Lernstudio-Titel')}
                  />
                  <button
                    type="button"
                    onClick={handleSaveApprovedLernstudioDraft}
                    disabled={Boolean(lernstudioSavedIds[activeDraft.recordingId])}
                    className="inline-flex items-center gap-1 min-h-[38px] px-3.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-[11px] font-bold cursor-pointer aria-disabled:opacity-50 disabled:opacity-50 shrink-0 transition-colors"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>
                      {lernstudioSavedIds[activeDraft.recordingId]
                        ? _t('تم الحفظ في Lernstudio ✓', 'Saved to Lernstudio ✓', 'Gespeichert ✓')
                        : _t('اعتماد وحفظ في Lernstudio', 'Approve & Save to Lernstudio', 'In Lernstudio speichern')}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

