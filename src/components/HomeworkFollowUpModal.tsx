import React, { useState } from 'react';
import { DrillInPageShell } from '../shared/components/DrillInPageShell';
import { createPortal } from 'react-dom';
import { useApp } from '../context/AppContext';
import { useLocalToast } from '../shared/useLocalToast';
import { PendingFollowUp, SeparatedHomeworkTrackingLists, markHomeworkFollowUpDismissed } from '../utils/homeworkFollowUpUtils';
import { X, Check, Send, BookOpen, User, Sparkles, AtSign, Phone, Copy, Users, CheckCircle2, Link as LinkIcon, ExternalLink, MessageSquare, AlertCircle, Clock, RefreshCw } from 'lucide-react';
import { buildWhatsAppUrl, openWhatsAppUrl, buildWhatsAppGroupUrl, copyTextThenOpenWhatsApp, resolveStudentWhatsAppContact } from '../utils/phoneUtils';
import { resolveGroupInviteLink } from '../utils/reportCardShare';
import { inAppToast } from '../shared/inAppDialog';
import { getStudentGender, getStudentRoleLabel } from '../utils/genderUtils'; // R23R24
import { ReportLanguageToggle } from './ReportLanguageToggle';
import { getTimeBasedGreeting } from '../utils/greetingUtils';
import { isStudentMatchingLessonWeek } from '../utils/scheduleUtils';
import { useSyncedHomeworkData } from '../hooks/useSyncedHomeworkData';
import { evaluateOnlineHomeworkFollowUp, resolveLinkedOnlineHomeworkForLesson } from '../utils/lessonHomeworkLinkUtils';
import { normalizeName } from '../utils/lessonUtils';
import { isLiveActiveRecord } from '../utils/studentGroupGuards'; // R33 variant archived/deleted
const trimId33 = (v: unknown): string => typeof v === 'string' ? v.trim() : '';
import {
  restoreOriginalHomeworkShortLink,
  regenerateHomeworkShortLink,
  linkManualHomeworkUrl,
  fetchAssignmentDetailsWithSync
} from '../shared/homeworkStorageSync';

interface HomeworkFollowUpModalProps {
  pendingFollowUps: PendingFollowUp[];
  initialGroupId?: string;
  initialTrackingMode?: 'normal' | 'online';
  separatedLists?: SeparatedHomeworkTrackingLists;
  onClose: () => void;
}

export const HomeworkFollowUpModal: React.FC<HomeworkFollowUpModalProps> = ({
  pendingFollowUps,
  initialGroupId,
  initialTrackingMode = 'normal',
  separatedLists,
  onClose
}) => {
  const { students, groups, updateGroup, updateLesson, profile, _t, reportLanguage } = useApp();
  const { assignments: syncedAssignments, submissions: syncedSubmissions, currentOwnerUid } = useSyncedHomeworkData();
  const currentMsgLang = reportLanguage || 'ar';
  
  const [trackingMode, setTrackingMode] = useState<'normal' | 'online'>(initialTrackingMode);
  // FIX165-G (10 P2): standalone items dismissed in this session
  // leave the list immediately (the persisted marker handles the
  // widget badge / next open).
  const [dismissedAssignmentIds, setDismissedAssignmentIds] = useState<Set<string>>(new Set());
  const modalList = (
    separatedLists
      ? trackingMode === 'online'
        ? separatedLists.onlineFollowUps
        : separatedLists.normalFollowUps
      : pendingFollowUps
  ).filter((item) => !item.assignmentId || !dismissedAssignmentIds.has(item.assignmentId));

  const [selectedGroup, setSelectedGroup] = useState<PendingFollowUp | null>(() => {
    const initial = initialGroupId ? modalList.find(p => p.groupId === initialGroupId) || null : null;
    return initial;
  });
  
  // Tab mode: 'group' (WhatsApp Group Link) | 'individual' (Private Messages)
  const [viewMode, setViewMode] = useState<'group' | 'individual'>(
    selectedGroup?.scopeType === 'student' ? 'individual' : 'group'
  );
  const [followUpStyle, setFollowUpStyle] = useState<'egyptian' | 'standard'>('egyptian');
  const [sentContacts, setSentContacts] = useState<Set<string>>(new Set());
  const [resentLinkStudents, setResentLinkStudents] = useState<Set<string>>(new Set());
  const [copiedContact, setCopiedContact] = useState<string | null>(null);
  const { toastMsg: copiedGroupToast, showToast: showCopiedGroupToast } = useLocalToast(4000); // pass8 P3-2
  const [copiedShortLinkToast, setCopiedShortLinkToast] = useState<boolean>(false);

  // Link management state
  const [linkActionLoading, setLinkActionLoading] = useState<string | null>(null);
  const [linkActionMessage, setLinkActionMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [showManualLinkInput, setShowManualLinkInput] = useState<boolean>(false);
  const [manualLinkInput, setManualLinkInput] = useState<string>('');
  const [isRefreshingOnlineData, setIsRefreshingOnlineData] = useState<boolean>(false);

  // Group WhatsApp Link editing state
  const [newGroupLinkInput, setNewGroupLinkInput] = useState<string>('');
  const [isEditingGroupLink, setIsEditingGroupLink] = useState<boolean>(false);

  const handleRestoreLink = async (assignmentId: string) => {
    if (!assignmentId) return;
    setLinkActionLoading(assignmentId);
    setLinkActionMessage(null);
    try {
      const res = await restoreOriginalHomeworkShortLink(assignmentId, { explicitOwnerUid: currentOwnerUid });
      if (res.success) {
        setLinkActionMessage({
          text: _t('تم استعادة الرابط الأصلي بنجاح!', 'Original link restored successfully!', 'Originaler Link erfolgreich wiederhergestellt!'),
          isError: false
        });
      } else {
        setLinkActionMessage({
          text: res.error || _t('تعذر استعادة الرابط الأصلي.', 'Failed to restore original link.', 'Wiederherstellung fehlgeschlagen.'),
          isError: true
        });
      }
    } catch (err: any) {
      setLinkActionMessage({
        text: err?.message || _t('حدث خطأ أثناء استعادة الرابط.', 'Error restoring link.', 'Fehler beim Wiederherstellen.'),
        isError: true
      });
    } finally {
      setLinkActionLoading(null);
    }
  };

  const handleRegenerateLink = async (assignmentId: string) => {
    if (!assignmentId) return;
    setLinkActionLoading(assignmentId);
    setLinkActionMessage(null);
    try {
      const res = await regenerateHomeworkShortLink(assignmentId, { explicitOwnerUid: currentOwnerUid });
      if (res.success) {
        setLinkActionMessage({
          text: _t('تم توليد رابط جديد وإيقاف الرابط السابق بنجاح!', 'New link generated and previous link revoked!', 'Neuer Link generiert!'),
          isError: false
        });
      } else {
        setLinkActionMessage({
          text: res.error || _t('تعذر توليد رابط جديد.', 'Failed to generate new link.', 'Generierung fehlgeschlagen.'),
          isError: true
        });
      }
    } catch (err: any) {
      setLinkActionMessage({
        text: err?.message || _t('حدث خطأ أثناء توليد الرابط.', 'Error generating link.', 'Fehler beim Generieren.'),
        isError: true
      });
    } finally {
      setLinkActionLoading(null);
    }
  };

  const handleLinkManualUrl = async (options: {
    prevLesson: any;
    currentAssignmentId?: string | null;
    expectedGroupId?: string | null;
  }) => {
    const trimmed = manualLinkInput.trim();
    if (!trimmed) return;
    const actionKey = options.currentAssignmentId || '__manual_link__';
    setLinkActionLoading(actionKey);
    setLinkActionMessage(null);
    try {
      const res = await linkManualHomeworkUrl({
        rawInput: trimmed,
        currentAssignmentId: options.currentAssignmentId,
        expectedGroupId: options.expectedGroupId,
        explicitOwnerUid: currentOwnerUid || undefined
      });
      if (res.success && res.assignment) {
        const linkedHw = res.assignment;
        const lessonObj = options.prevLesson;
        if (lessonObj?.id && !String(lessonObj.id).startsWith('online_hw_lesson_')) {
          updateLesson(lessonObj.id, {
            report: {
              ...(lessonObj.report || { studentAttendance: {} }),
              onlineHomeworkAssignmentId: linkedHw.id,
              onlineHomeworkTitle: linkedHw.title,
              onlineHomeworkShortId: linkedHw.shortId
            }
          });
        }
        setSelectedGroup((prev) => {
          if (!prev) return prev;
          const prevCompleted = prev.latestCompletedLesson;
          return {
            ...prev,
            assignmentId: linkedHw.id,
            hasOnlineHomework: true,
            latestCompletedLesson: prevCompleted
              ? {
                  ...prevCompleted,
                  report: {
                    ...(prevCompleted.report || { studentAttendance: {} }),
                    onlineHomeworkAssignmentId: linkedHw.id,
                    onlineHomeworkTitle: linkedHw.title,
                    onlineHomeworkShortId: linkedHw.shortId
                  }
                }
              : prevCompleted
          };
        });
        setManualLinkInput('');
        setShowManualLinkInput(false);
        const syncedCount = res.submissionsSyncedCount || 0;
        setLinkActionMessage({
          text:
            syncedCount > 0
              ? _t(
                  `تم ربط وتفعيل الرابط وتحديث البيانات بنجاح (${syncedCount} إجابة)!`,
                  `Link connected, homework activated & synced (${syncedCount} submissions)!`,
                  `Link verbunden, Aufgabe aktiviert & synchronisiert (${syncedCount} Abgaben)!`
                )
              : _t(
                  'تم ربط وتفعيل الرابط بنجاح! الواجب مفتوح الآن بنفس الرابط وجاهز لاستقبال الإجابات.',
                  'Link connected & activated! Homework now opens with this exact link and receives new submissions.',
                  'Link verbunden & aktiviert! Aufgabe öffnet nun mit diesem Link und empfängt neue Abgaben.'
                ),
          isError: false
        });
      } else {
        setLinkActionMessage({
          text:
            res.error ||
            _t(
              'تعذر ربط الرابط اليدوي. تأكد من صحة الرابط وحاول مرة أخرى.',
              'Failed to link manual URL. Please check the link and try again.',
              'Manueller Link konnte nicht verknüpft werden.'
            ),
          isError: true
        });
      }
    } catch (err: any) {
      setLinkActionMessage({
        text:
          err?.message ||
          _t(
            'حدث خطأ أثناء ربط الرابط وتحديث البيانات.',
            'Error connecting link and syncing data.',
            'Fehler beim Verknüpfen und Synchronisieren.'
          ),
        isError: true
      });
    } finally {
      setLinkActionLoading(null);
    }
  };

  const handleRefreshOnlineHomeworkData = async (assignmentId: string) => {
    if (!assignmentId || isRefreshingOnlineData) return;
    setIsRefreshingOnlineData(true);
    try {
      await fetchAssignmentDetailsWithSync(assignmentId, undefined, undefined, {
        refreshAssignment: true
      });
    } catch {
      // Keep local snapshot if offline
    } finally {
      setIsRefreshingOnlineData(false);
    }
  };

  const handleMarkDone = (lessonId: string) => {
    // FIX165-G (10 P2): a standalone online assignment's lesson is
    // synthetic (online_hw_lesson_<assignmentId>) — updateLesson
    // found nothing and Mark Done was a no-op. Persist the
    // dismissed-assignment marker instead.
    if (String(lessonId || '').startsWith('online_hw_lesson_')) {
      const assignmentId =
        selectedGroup?.assignmentId || String(lessonId).slice('online_hw_lesson_'.length);
      markHomeworkFollowUpDismissed(assignmentId);
      setDismissedAssignmentIds((prev) => new Set(prev).add(assignmentId));
    } else {
      updateLesson(lessonId, { homeworkFollowUpSentAt: new Date().toISOString() });
    }
    setSelectedGroup(null);
    setSentContacts(new Set());
    setResentLinkStudents(new Set());
    if (modalList.length <= 1) {
      onClose();
    }
  };

  const handleSendIndividualWhatsApp = (contact: string, message: string) => {
    const url = buildWhatsAppUrl(contact, message);
    openWhatsAppUrl(url);
    
    // Mark as opened/sent locally WITHOUT closing the modal!
    setSentContacts(prev => {
      const next = new Set(prev);
      next.add(contact);
      return next;
    });
    
    try {
      /* confetti removed */
    } catch (e) {}
  };

  const handleCopySingleText = async (contactKey: string, text: string) => {
    try { await navigator.clipboard.writeText(text); } catch {
      inAppToast(_t('تعذّر النسخ — انسخ النص يدوياً.', 'Copy failed — please copy the text manually.', 'Kopieren fehlgeschlagen – bitte Text manuell kopieren.'));
      return;
    }
    setCopiedContact(contactKey);
    setTimeout(() => setCopiedContact(null), 2500);
  };

  const handleSaveGroupLink = (groupId: string) => {
    if (!newGroupLinkInput.trim()) return;
    // Review20 #10: only a real chat.whatsapp.com invite may save.
    const url = resolveGroupInviteLink(newGroupLinkInput.trim());
    if (!url) {
      inAppToast(_t('رابط مجموعة واتساب غير صالح — يجب أن يكون رابط دعوة chat.whatsapp.com. لم يُحفظ شيء.', 'The WhatsApp group link is invalid — it must be a chat.whatsapp.com invite link. Nothing was saved.', 'Der WhatsApp-Gruppenlink ist ungültig – es muss ein chat.whatsapp.com-Einladungslink sein. Nichts wurde gespeichert.'));
      return;
    }
    updateGroup(groupId, { whatsAppGroupLink: url });
    setIsEditingGroupLink(false);
    try {
      /* confetti removed */
    } catch (e) {}
  };

  const handleOpenGroupWhatsApp = async (groupLink: string, groupMessageText: string) => {
    // Review20 #10: never open an unvalidated stored link.
    const url = resolveGroupInviteLink((groupLink || '').trim());
    if ((groupLink || '').trim() && !url) {
      inAppToast(_t('رابط مجموعة واتساب المحفوظ غير صالح — صحّحه أولاً. لم يُفتح شيء.', 'The saved WhatsApp group link is invalid — fix it first. Nothing was opened.', 'Der gespeicherte WhatsApp-Gruppenlink ist ungültig – bitte zuerst korrigieren. Nichts wurde geöffnet.'));
      return;
    }
    if (!url) return;
    // Review20 #9: open only after the copy succeeds.
    const opened = await copyTextThenOpenWhatsApp(groupMessageText, buildWhatsAppGroupUrl(url));
    if (!opened) {
      inAppToast(_t('تعذّر نسخ النص — انسخه يدوياً قبل فتح الجروب. لم يُفتح شيء.', 'Could not copy the text — copy it manually before opening the group. Nothing was opened.', 'Text konnte nicht kopiert werden – bitte manuell kopieren. Nichts wurde geöffnet.'));
      return;
    }
    showCopiedGroupToast(_t('✓ تم نسخ تقرير الجروب وفتح الواتساب! يمكنك الآن لصق الرسالة مباشرة في الجروب.', 'Group report copied & WhatsApp opened! Paste directly into group.', 'Kopiert & WhatsApp geöffnet!'));

    try {
      /* confetti removed */
    } catch (e) {}
  };

  if (selectedGroup) {
    const prevLesson = selectedGroup.latestCompletedLesson;
    
    // Find associated group object to retrieve whatsAppGroupLink
    const associatedGroup = groups.find(g => g.id === selectedGroup.groupId)
      || groups.find(g => g.name.trim().toLowerCase() === selectedGroup.groupName.trim().toLowerCase());
    const savedGroupLink = associatedGroup?.whatsAppGroupLink || '';

    // 1. Resolve Lesson Title / What was taught in the lesson
    let taughtNotes = prevLesson?.report?.teacherNotes?.trim() || '';
    if (
      taughtNotes === 'Gute Interaktion, Wortschatz wurde erfolgreich wiederholt.' ||
      taughtNotes === 'Spontane Lektion erfolgreich gestartet und durchgeführt.' ||
      taughtNotes === 'Lektion abgesagt' ||
      taughtNotes === 'تم شرح درس اليوم ومراجعته'
    ) {
      taughtNotes = '';
    }

    let arabicTopics = prevLesson?.report?.arabicTopicsExplained?.trim() || '';
    let quickNotes = prevLesson?.quickNotes?.trim() || '';
    let topic = prevLesson?.topic?.trim() || '';
    if (topic === selectedGroup.groupName || topic === prevLesson?.title) {
      topic = '';
    }

    let rawTitle = prevLesson?.title?.trim() || '';
    if (rawTitle === selectedGroup.groupName || rawTitle === 'Kapitel 3: Grammatik Übungen') {
      rawTitle = '';
    }

    const lessonTitle = (
      taughtNotes || 
      arabicTopics || 
      quickNotes || 
      topic || 
      rawTitle || 
      _t('مراجعة وتطبيقات الدرس', 'Lesson Review & Practice', 'Lektionswiederholung')
    ).trim();

    // 2. Resolve Homework Text
    let hwDesc = prevLesson?.report?.homeworkDescription?.trim() || '';
    let hwTitle = prevLesson?.report?.homeworkTitle?.trim() || '';
    let legacyHw = (prevLesson?.report as any)?.homework;
    let legacyHwStr = typeof legacyHw === 'string' ? legacyHw.trim() : '';
    let arabicHw = prevLesson?.report?.arabicHomeworkRequired?.trim() || '';

    if (hwTitle === 'Kapitel 3: Grammatik Übungen' || hwTitle === selectedGroup.groupName || hwTitle === lessonTitle) {
      hwTitle = '';
    }
    if (hwDesc === 'Seiten 45-48 im Arbeitsbuch fertigstellen.' || hwDesc === lessonTitle) {
      hwDesc = '';
    }
    if (legacyHwStr === 'Kapitel 3: Grammatik Übungen' || legacyHwStr === 'Seiten 45-48 im Arbeitsbuch fertigstellen.' || legacyHwStr === selectedGroup.groupName) {
      legacyHwStr = '';
    }

    const resolvedHomework = (hwDesc || arabicHw || legacyHwStr || hwTitle || '').trim();
    const liveOnlineValidation = resolveLinkedOnlineHomeworkForLesson(prevLesson, syncedAssignments, {
      currentOwnerUid
    });
    const activeOnlineValidation = liveOnlineValidation || selectedGroup.onlineLinkValidation || null;
    const activeOnlineSummary =
      activeOnlineValidation?.assignment &&
      activeOnlineValidation.status !== 'unauthorized' &&
      activeOnlineValidation.status !== 'deleted'
        ? evaluateOnlineHomeworkFollowUp(
            activeOnlineValidation.assignment,
            syncedSubmissions,
            students, // F1: full roster so archived snapshot members are excluded
            prevLesson
          )
        : selectedGroup.onlineFollowUpSummary || null;

    const validOnlineUrlPart =
      activeOnlineValidation?.isValid && activeOnlineValidation.shareUrl
        ? `\n🔗 ${activeOnlineValidation.title}: ${activeOnlineValidation.shareUrl}`
        : '';

    const homeworkText =
      (resolvedHomework ||
        (activeOnlineValidation?.isValid
          ? `${activeOnlineValidation.title}`
          : _t(
              'متابعة ما تم شرحه وحل التدريبات والأنشطة المقررة',
              'Follow up on lesson and complete assigned exercises',
              'Lektion nacharbeiten und Hausaufgaben erledigen'
            ))) + validOnlineUrlPart;

    const teacherSign = profile.displayNameAr || (profile.displayName ? `أ/ ${profile.displayName}` : '');

    const lessonDate = selectedGroup.latestCompletedLesson?.date;
    const isPrivateScope = selectedGroup.scopeType === 'student' || !prevLesson?.groupId || prevLesson.groupId === 'quick_group';
    // FIX165-G (10 P2): when a studentId is known, match by id ONLY —
    // the old OR name clause also matched a same-named student's
    // parent. Name fallback only with no id, and only when unique.
    const privateStudentId = selectedGroup.studentId || prevLesson?.studentId || '';
    const privateNameMatches =
      !privateStudentId && prevLesson?.studentName
        ? students.filter(
            (s) =>
              s &&
              isLiveActiveRecord(s) &&
              normalizeName(s.name) === normalizeName(prevLesson.studentName)
          )
        : [];
    const groupStudents = isPrivateScope
      ? privateStudentId
        ? students.filter(
            (s) => s && isLiveActiveRecord(s) && trimId33(s.id) === trimId33(privateStudentId)
          )
        : privateNameMatches.length === 1
          ? privateNameMatches
          : []
      : students.filter(
          (s) =>
            isLiveActiveRecord(s) &&
            trimId33(s.groupId) === trimId33(selectedGroup.groupId) &&
            (!lessonDate || isStudentMatchingLessonWeek(s.scheduleRecurrence, lessonDate))
        );
    const allStudentNames = groupStudents.map(s => {
      if (currentMsgLang === 'de' || currentMsgLang === 'en') {
        return s.certificateName || s.displayNameEn || s.nameEn || s.name;
      }
      return s.displayNameAr || s.nameAr || s.name;
    });

    // Group Broadcast Message
    let groupBroadcastMsg = '';
    if (currentMsgLang === 'en') {
      const enG = getTimeBasedGreeting('en', { isGroup: true });
      groupBroadcastMsg = `${enG}\n\n📌 *Homework & Follow-up for Group:* *${selectedGroup.groupName}*\n\n📖 *Lesson Topic:* ${lessonTitle}\n📝 *Required Homework:* ${homeworkText}\n\n👥 *Students:* \n` +
        allStudentNames.map(n => `• ${n}`).join('\n') +
        `\n\nPlease ensure homework is completed before the next class.\nThank you! 🌸`;
      if (teacherSign) groupBroadcastMsg += `\n\nBest regards,\n*${profile.displayName || teacherSign}*`;
    } else if (currentMsgLang === 'de') {
      const deG = getTimeBasedGreeting('de', { isGroup: true });
      groupBroadcastMsg = `${deG}\n\n📌 *Hausaufgaben-Erinnerung für Gruppe:* *${selectedGroup.groupName}*\n\n📖 *Thema der Lektion:* ${lessonTitle}\n📝 *Hausaufgabe:* ${homeworkText}\n\n👥 *Schüler:* \n` +
        allStudentNames.map(n => `• ${n}`).join('\n') +
        `\n\nBitte stellen Sie sicher, dass die Hausaufgabe vor der nächsten Stunde erledigt wird.\nVielen Dank! 🌸`;
      if (teacherSign) groupBroadcastMsg += `\n\nMit freundlichen Grüßen,\n*${profile.displayName || teacherSign}*`;
    } else {
      if (followUpStyle === 'egyptian') {
        const arG = getTimeBasedGreeting('ar', { style: 'egyptian', isGroup: true });
        groupBroadcastMsg = `${arG}\n\n📌 *تذكير بمتابعة واجب مجموعة:* *${selectedGroup.groupName}* 🇩🇪\n\n📖 *اللي اتشرح في الحصة:* ${lessonTitle}\n📝 *الواجب المطلوب:* ${homeworkText}\n\n👥 *أسماء الطلاب/الطالبات:* \n` +
          allStudentNames.map(n => `• ${n}`).join('\n') +
          `\n\nبرجاء التأكد من حل الواجب قبل موعد الحصة القادمة إن شاء الله.\nشكراً لمتابعة واهتمام حضراتكم 🌸`;
      } else {
        const arG = getTimeBasedGreeting('ar', { style: 'standard', isGroup: true });
        groupBroadcastMsg = `${arG}\n\n📌 *تذكير بمتابعة واجب مجموعة:* *${selectedGroup.groupName}*\n\n📖 *عنوان الدرس:* ${lessonTitle}\n📝 *الواجب:* ${homeworkText}\n\n👥 *أسماء الطلاب/الطالبات:* \n` +
          allStudentNames.map(n => `• ${n}`).join('\n') +
          `\n\nبرجاء التأكد من حل الواجب قبل موعد الحصة القادمة.\nشكراً لحضراتكم.`;
      }
      if (teacherSign) groupBroadcastMsg += `\n\nمع تحيات: *${teacherSign}*`;
    }
    
    // Group students by parent contact for individual tab
    const byContact: Record<string, { names: string[]; isUsername: boolean; display: string }> = {};
    groupStudents.forEach(s => {
      const resolved = resolveStudentWhatsAppContact(s);
      if (resolved.hasContact) {
        const key = resolved.contact;
        if (!byContact[key]) {
          byContact[key] = {
            names: [],
            isUsername: resolved.isUsername,
            display: resolved.display
          };
        }
        const studentDisplayName = (currentMsgLang === 'de' || currentMsgLang === 'en')
          ? (s.certificateName || s.displayNameEn || s.nameEn || s.name)
          : (s.displayNameAr || s.nameAr || s.name);
        byContact[key].names.push(studentDisplayName);
      }
    });

    const individualMessages = Object.entries(byContact).map(([contact, { names, isUsername, display }]) => {
      const isMultiple = names.length > 1;
      let message = '';
      
      if (currentMsgLang === 'en') {
        const enG = getTimeBasedGreeting('en');
        message += `${enG}\n\n`;
        if (isMultiple) {
          message += `Reminder to follow up on homework for:\n`;
          names.forEach(name => {
            message += `• ${name}\n`;
          });
        } else {
          message += `Reminder to follow up on homework for: *${names[0]}*\n`;
        }
        message += `\n📖 *Lesson Topic:* ${lessonTitle}\n📝 *Required Homework:* ${homeworkText}\n\nPlease ensure the homework is completed before the next lesson.\nThank you! 🌸`;
        if (teacherSign) {
          message += `\n\nBest regards,\n*${profile.displayName || teacherSign}*`;
        }
      } else if (currentMsgLang === 'de') {
        const deG = getTimeBasedGreeting('de');
        message += `${deG}\n\n`;
        if (isMultiple) {
          message += `Erinnerung an die Hausaufgaben für:\n`;
          names.forEach(name => {
            message += `• ${name}\n`;
          });
        } else {
          message += `Erinnerung an die Hausaufgabe von: *${names[0]}*\n`;
        }
        message += `\n📖 *Thema der Lektion:* ${lessonTitle}\n📝 *Hausaufgabe:* ${homeworkText}\n\nBitte stellen Sie sicher, dass die Hausaufgabe vor der nächsten Stunde erledigt wird.\nVielen Dank! 🌸`;
        if (teacherSign) {
          message += `\n\nMit freundlichen Grüßen,\n*${profile.displayName || teacherSign}*`;
        }
      } else {
        if (followUpStyle === 'egyptian') {
          const arG = getTimeBasedGreeting('ar', { style: 'egyptian' });
          message += `${arG}\n\n`;
          if (isMultiple) {
            const targetStudents = groupStudents.filter(s => names.includes(s.name));
            const allFemale = targetStudents.length > 0 && targetStudents.every(s => getStudentGender(s) === 'female'); // R23R24 variants
            message += allFemale ? `تذكير بمتابعة واجب الطالبات:\n` : `تذكير بمتابعة واجب الطلاب:\n`;
            names.forEach(name => {
              message += `• ${name}\n`;
            });
          } else {
            const singleStudent = groupStudents.find(s => s.name === names[0]);
            const role = singleStudent ? getStudentRoleLabel(singleStudent) : 'الطالب';
            message += `تذكير بمتابعة واجب ${role}: *${names[0]}* 🇩🇪\n`;
          }
          message += `\n📖 *اللي اتشرح في الحصة:* ${lessonTitle}\n📝 *الواجب المطلوب:* ${homeworkText}\n\nبرجاء التأكد من حل الواجب قبل موعد الحصة القادمة إن شاء الله.\nشكراً لمتابعة واهتمام حضرتك 🌸`;
        } else {
          message += `السلام عليكم ورحمة الله وبركاته،\n\n`;
          if (isMultiple) {
            const targetStudents = groupStudents.filter(s => names.includes(s.name));
            const allFemale = targetStudents.length > 0 && targetStudents.every(s => getStudentGender(s) === 'female'); // R23R24 variants
            message += allFemale ? `تذكير بمتابعة واجب الطالبات:\n` : `تذكير بمتابعة واجب الطلاب:\n`;
            names.forEach(name => {
              message += `• ${name}\n`;
            });
          } else {
            const singleStudent = groupStudents.find(s => s.name === names[0]);
            const role = singleStudent ? getStudentRoleLabel(singleStudent) : 'الطالب';
            message += `تذكير بمتابعة واجب ${role}: *${names[0]}*\n`;
          }
          message += `\n📖 *عنوان الدرس:* ${lessonTitle}\n📝 *الواجب:* ${homeworkText}\n\nبرجاء التأكد من حل الواجب قبل موعد الحصة القادمة.\nشكراً لحضرتك.`;
        }

        if (teacherSign) {
          message += `\n\nمع تحيات: *${teacherSign}*`;
        }
      }
      return { contact, isUsername, display, message, names };
    });

    const isAllSent = individualMessages.length > 0 && individualMessages.every(m => sentContacts.has(m.contact));

    // Idea 8: resend ONLY the homework link to one student's parent via WhatsApp,
    // straight from that student's results row — no rebuilt follow-up message,
    // no template library (NOT the rejected A9 message templates).
    // Opens wa.me directly instead of handleSendIndividualWhatsApp so the full
    // follow-up message is NOT marked as sent for that contact.
    const handleResendHomeworkLink = (studentId: string, studentName: string) => {
      if (!activeOnlineValidation?.isValid || !activeOnlineValidation.shareUrl) return;
      const student = groupStudents.find((s) => s.id === studentId);
      if (!student) return;
      const resolved = resolveStudentWhatsAppContact(student);
      if (!resolved.hasContact) return;
      const shareUrl = activeOnlineValidation.shareUrl;
      const message = _t(
        `🔗 رابط واجب ${studentName}: ${shareUrl}`,
        `🔗 Homework link for ${studentName}: ${shareUrl}`,
        `🔗 Hausaufgaben-Link für ${studentName}: ${shareUrl}`
      );
      openWhatsAppUrl(buildWhatsAppUrl(resolved.contact, message));
      setResentLinkStudents((prev) => {
        const next = new Set(prev);
        next.add(studentId);
        return next;
      });
    };

    const renderResendLinkButton = (st: { studentId: string; studentName: string }) => {
      if (!activeOnlineValidation?.isValid || !activeOnlineValidation.shareUrl) return null;
      const student = groupStudents.find((s) => s.id === st.studentId);
      if (!student) return null;
      if (!resolveStudentWhatsAppContact(student).hasContact) return null;
      const wasResent = resentLinkStudents.has(st.studentId);
      const label = _t(
        `إعادة إرسال رابط الواجب إلى ولي أمر ${st.studentName} عبر واتساب`,
        `Resend homework link to ${st.studentName}'s parent via WhatsApp`,
        `Hausaufgaben-Link an Eltern von ${st.studentName} erneut per WhatsApp senden`
      );
      return (
        <button
          type="button"
          onClick={() => handleResendHomeworkLink(st.studentId, st.studentName)}
          title={label}
          aria-label={label}
          className="w-11 h-11 flex items-center justify-center rounded-md bg-primary-soft text-primary hover:bg-primary/20 transition-colors cursor-pointer shrink-0"
        >
          {wasResent ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Send className="w-3.5 h-3.5" />}
        </button>
      );
    };

    return createPortal(
      <DrillInPageShell
        pageId="homework-followup-detail"
        title={_t('متابعة الواجب', 'Homework Follow-up', 'Hausaufgaben-Nachverfolgung')}
        onBack={() => {
          setSelectedGroup(null);
          setSentContacts(new Set());
          setResentLinkStudents(new Set());
          setShowManualLinkInput(false);
          setManualLinkInput('');
          setLinkActionMessage(null);
        }}
        backLabel={_t('عودة للقائمة', 'Back to list', 'Zurück zur Liste')}
        width="narrow"
      >
        <div 
          onClick={(e) => e.stopPropagation()}
          className="bg-surface w-full flex-1 min-h-0 overflow-hidden flex flex-col"
        >
          
          {/* Header */}
          <div className="px-2.5 py-2 sm:px-4 flex items-center justify-between border-b border-surface-border sticky top-0 bg-surface z-10 shrink-0">
            <div className="min-w-0">
              <h2 dir="auto" title={selectedGroup.groupName} className="text-xs sm:text-base font-black text-text-main flex items-center gap-1.5 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0"><BookOpen className="w-4 h-4" /></span>
                <span className="line-clamp-2 break-words text-start min-w-0">{selectedGroup.groupName}</span>
              </h2>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <ReportLanguageToggle showLabel={false} />
            </div>
          </div>

          <div className="p-2.5 sm:p-3 pb-6 overflow-y-auto space-y-4">
            {/* Homework & Lesson Summary Card */}
            <div className="bg-primary-soft border border-primary-border p-2.5 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black text-primary uppercase tracking-wide flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-primary" />
                  {_t('بيانات الدرس والواجب المطلوبة', 'Lesson & Homework Info', 'Lektion & Hausaufgaben')}
                </h3>
              </div>
              
              <div className="space-y-1.5 text-xs bg-surface p-2.5 rounded-lg border border-surface-border">
                <div className="flex items-start gap-2">
                  <span className="font-black text-text-main shrink-0">{_t('📖 الدرس:', '📖 Topic:', '📖 Thema:')}</span>
                  <span className="font-bold text-text-main">{lessonTitle}</span>
                </div>
                <div className="flex items-start gap-2 pt-1 border-t border-surface-border">
                  <span className="font-black text-text-main shrink-0">{_t('📝 الواجب:', '📝 Homework:', '📝 Hausaufgabe:')}</span>
                  <span className="font-medium text-text-main whitespace-pre-wrap">{homeworkText}</span>
                </div>
              </div>
            </div>

            {/* Attach Manual Online Homework Link when no online homework is linked yet */}
            {!activeOnlineValidation && prevLesson && (
              <div className="bg-surface border border-surface-border p-3 rounded-xl space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-text-muted flex items-center gap-1.5">
                    <LinkIcon className="w-3.5 h-3.5 text-primary shrink-0" />
                    {_t('ربط واجب أونلاين برابط يدوي', 'Attach Online Homework Link Manually', 'Online-Aufgabe per Link verknüpfen')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowManualLinkInput((prev) => !prev);
                      setLinkActionMessage(null);
                    }}
                    className="text-[11px] font-black text-primary hover:underline cursor-pointer"
                  >
                    {showManualLinkInput
                      ? _t('إخفاء', 'Hide', 'Ausblenden')
                      : _t('+ إضافة رابط', '+ Add Link', '+ Link hinzufügen')}
                  </button>
                </div>

                {linkActionMessage && (
                  <div className={`p-2 rounded-lg text-xs font-bold ${linkActionMessage.isError ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300' : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'}`}>
                    {linkActionMessage.text}
                  </div>
                )}

                {showManualLinkInput && (
                  <div className="space-y-2 pt-1">
                    <input
                      type="url"
                      dir="ltr"
                      value={manualLinkInput}
                      onChange={(e) => setManualLinkInput(e.target.value)}
                      placeholder="https://.../Herr-Abdul-rahman/XXXXXXX"
                      aria-label={_t('الصق رابط الواجب الأونلاين — مثال: https://.../Herr-Abdul-rahman/XXXXXXX', 'Paste the online homework link, e.g. https://.../Herr-Abdul-rahman/XXXXXXX', 'Online-Aufgaben-Link einfügen, z. B. https://.../Herr-Abdul-rahman/XXXXXXX')}
                      className="w-full bg-background border border-surface-border rounded-lg px-3 py-2 text-xs font-mono text-text-main focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!manualLinkInput.trim() || linkActionLoading !== null}
                        onClick={() =>
                          handleLinkManualUrl({
                            prevLesson,
                            currentAssignmentId: null,
                            expectedGroupId: !isPrivateScope ? selectedGroup.groupId : null
                          })
                        }
                        className="flex-1 bg-primary hover:bg-primary-hover text-white font-black text-xs py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 min-h-[44px]"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>
                          {linkActionLoading
                            ? _t('جاري الربط والتحديث...', 'Linking & Syncing...', 'Wird verknüpft...')
                            : _t('ربط وتحديث البيانات', 'Link & Sync Data', 'Verknüpfen & Synchronisieren')}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowManualLinkInput(false);
                          setManualLinkInput('');
                        }}
                        className="px-3 py-2 rounded-lg border border-surface-border text-xs font-bold text-text-muted hover:text-text-main cursor-pointer min-h-[44px]"
                      >
                        {_t('إلغاء', 'Cancel', 'Abbrechen')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Online Homework Status & Student Completion Breakdown */}
            {activeOnlineValidation && (
              <div className="bg-surface border border-surface-border p-3.5 rounded-xl space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    <span className="text-[10px] font-black uppercase text-text-muted block">
                      {_t('الواجب الأونلاين المرتبط بآخر حصة سابقة', 'Online Homework from Previous Lesson', 'Online-Aufgabe aus letzter Stunde')}
                    </span>
                    <h4 className="text-xs sm:text-sm font-black text-text-main truncate">
                      🎯 {activeOnlineValidation.title}
                    </h4>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeOnlineValidation.isValid && activeOnlineValidation.assignmentId && (
                      <button
                        type="button"
                        disabled={isRefreshingOnlineData}
                        onClick={() => handleRefreshOnlineHomeworkData(activeOnlineValidation.assignmentId)}
                        title={_t('تحديث نتائج الطلاب الآن', 'Refresh Student Results', 'Ergebnisse aktualisieren')}
                        className="w-11 h-11 flex items-center justify-center rounded-md bg-surface-hover hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingOnlineData ? 'animate-spin text-primary' : ''}`} />
                      </button>
                    )}
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded-md shrink-0 ${
                        activeOnlineValidation.isValid
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : activeOnlineValidation.isPendingSync
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                          : 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                      }`}
                    >
                      {_t(activeOnlineValidation.statusLabelAr, activeOnlineValidation.statusLabelEn, activeOnlineValidation.statusLabelDe)}
                    </span>
                  </div>
                </div>

                {activeOnlineValidation.isValid && activeOnlineValidation.shareUrl ? (
                  <div className="flex items-center justify-between gap-2 bg-surface-hover px-2.5 py-1.5 rounded-lg border border-surface-border" dir="ltr">
                    <span className="text-[11px] font-mono text-primary truncate">
                      {activeOnlineValidation.shareUrl}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(activeOnlineValidation.shareUrl!);
                          setCopiedShortLinkToast(true);
                          setTimeout(() => setCopiedShortLinkToast(false), 2000);
                        }}
                        className="min-h-[44px] px-2.5 text-[10px] font-bold bg-primary-soft text-primary hover:bg-primary/20 rounded-md flex items-center gap-1 cursor-pointer"
                      >
                        {copiedShortLinkToast ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedShortLinkToast ? _t('تم', 'Copied', 'Kopiert') : _t('نسخ', 'Copy', 'Kopieren')}</span>
                      </button>
                      <a
                        href={activeOnlineValidation.shareUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-11 h-11 flex items-center justify-center text-primary hover:bg-primary-soft rounded-md"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 px-2.5 py-1.5 rounded-lg">
                    {_t(
                      'الرابط غير صالح للمشاركة حالياً (محذوف أو موقوف أو بانتظار المزامنة).',
                      'Link is currently unavailable for sharing (deleted, revoked, closed, or pending sync).',
                      'Link derzeit nicht teilbar.'
                    )}
                  </div>
                )}

                {/* Link Management Actions (Restore Original Link, Generate New Link & Add Link Manually) */}
                {(activeOnlineValidation.assignmentId || prevLesson) && (
                  <div className="pt-2 border-t border-surface-border space-y-2">
                    {linkActionMessage && (
                      <div className={`p-2 rounded-lg text-xs font-bold ${linkActionMessage.isError ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300' : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'}`}>
                        {linkActionMessage.text}
                      </div>
                    )}
                    {activeOnlineValidation.assignmentId && (
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          disabled={linkActionLoading !== null}
                          onClick={() => handleRestoreLink(activeOnlineValidation.assignmentId)}
                          className="flex-1 bg-surface hover:bg-surface-hover border border-surface-border text-text-main font-bold text-xs py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 min-h-[44px]"
                        >
                          <LinkIcon className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span>{_t('استعادة الرابط الأصلي', 'Restore Original Link', 'Originalen Link wiederherstellen')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={linkActionLoading !== null}
                          onClick={() => handleRegenerateLink(activeOnlineValidation.assignmentId)}
                          className="flex-1 bg-primary hover:bg-primary-hover text-white font-black text-xs py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs disabled:opacity-50 min-h-[44px]"
                        >
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>{_t('توليد رابط جديد', 'Generate New Link', 'Neuen Link generieren')}</span>
                        </button>
                      </div>
                    )}

                    {/* Manual Link Entry Trigger & Inline Form */}
                    {!showManualLinkInput ? (
                      <button
                        type="button"
                        disabled={linkActionLoading !== null}
                        onClick={() => {
                          setShowManualLinkInput(true);
                          setLinkActionMessage(null);
                        }}
                        className="w-full bg-surface-hover/80 hover:bg-surface-hover border border-dashed border-primary/50 text-primary font-bold text-xs py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 min-h-[44px]"
                      >
                        <LinkIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {_t(
                            'إضافة الرابط يدوياً (تفعيل وتحديث البيانات)',
                            'Add Link Manually (Activate & Sync Data)',
                            'Link manuell hinzufügen (Aktivieren & Synchronisieren)'
                          )}
                        </span>
                      </button>
                    ) : (
                      <div className="bg-surface-hover/60 border border-primary/30 rounded-xl p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-black text-text-main">
                            {_t(
                              'الصق رابط الواجب (سيتم فتح الواجب بنفس الرابط وسحب الإجابات):',
                              'Paste homework link (opens with this exact link & syncs results):',
                              'Aufgaben-Link einfügen (öffnet mit diesem Link & synchronisiert):'
                            )}
                          </span>
                        </div>
                        <input
                          type="url"
                          dir="ltr"
                          value={manualLinkInput}
                          onChange={(e) => setManualLinkInput(e.target.value)}
                          placeholder="https://.../Herr-Abdul-rahman/XXXXXXX"
                          aria-label={_t('الصق رابط الواجب الأونلاين — مثال: https://.../Herr-Abdul-rahman/XXXXXXX', 'Paste the online homework link, e.g. https://.../Herr-Abdul-rahman/XXXXXXX', 'Online-Aufgaben-Link einfügen, z. B. https://.../Herr-Abdul-rahman/XXXXXXX')}
                          className="w-full bg-background border border-surface-border rounded-lg px-3 py-2 text-xs font-mono text-text-main focus:outline-none focus:ring-2 focus:ring-primary/40"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!manualLinkInput.trim() || linkActionLoading !== null}
                            onClick={() =>
                              handleLinkManualUrl({
                                prevLesson,
                                currentAssignmentId: activeOnlineValidation.assignmentId,
                                expectedGroupId: !isPrivateScope ? selectedGroup.groupId : null
                              })
                            }
                            className="flex-1 bg-primary hover:bg-primary-hover text-white font-black text-xs py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 min-h-[44px]"
                          >
                            <Check className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {linkActionLoading
                                ? _t('جاري التحديث والمزامنة...', 'Updating & Syncing...', 'Wird aktualisiert...')
                                : _t('ربط وتحديث الآن', 'Link & Update Now', 'Jetzt verknüpfen')}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={linkActionLoading !== null}
                            onClick={() => {
                              setShowManualLinkInput(false);
                              setManualLinkInput('');
                            }}
                            className="px-3 py-2 rounded-lg border border-surface-border bg-surface text-xs font-bold text-text-muted hover:text-text-main cursor-pointer min-h-[44px]"
                          >
                            {_t('إلغاء', 'Cancel', 'Abbrechen')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeOnlineSummary && (
                  <div className="space-y-2.5">
                    {/* Summary KPI Counters */}
                    <div className="grid grid-cols-4 gap-1.5 text-center">
                      <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50">
                        <div className="text-xs font-black font-mono text-emerald-700 dark:text-emerald-300">
                          {activeOnlineSummary.solvedCount}
                        </div>
                        <div className="text-[9.5px] font-bold text-emerald-700/80 dark:text-emerald-400">
                          {_t('تم الحل', 'Solved', 'Erledigt')}
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-surface-border">
                        <div className="text-xs font-black font-mono text-text-main">
                          {activeOnlineSummary.notStartedCount + activeOnlineSummary.inProgressCount}
                        </div>
                        <div className="text-[9.5px] font-bold text-text-muted">
                          {_t('لم يكتمل', 'Pending', 'Offen')}
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50">
                        <div className="text-xs font-black font-mono text-amber-700 dark:text-amber-300">
                          {activeOnlineSummary.needsFollowUpCount}
                        </div>
                        <div className="text-[9.5px] font-bold text-amber-700/80 dark:text-amber-400">
                          {_t('متابعة', 'Follow-up', 'Fokus')}
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-primary-soft/50 border border-primary-border/40">
                        <div className="text-xs font-black font-mono text-primary">
                          {activeOnlineSummary.averageAccuracy !== null ? `${activeOnlineSummary.averageAccuracy}%` : '—'}
                        </div>
                        <div className="text-[9.5px] font-bold text-text-muted">
                          {_t('متوسط الدقة', 'Avg Score', 'Schnitt')}
                        </div>
                      </div>
                    </div>

                    {/* Students Needing Follow-Up (< 50% or not completed yet) */}
                    {activeOnlineSummary.followUpStudents.length > 0 && (
                      <div className="space-y-1">
                        <span className="text-[10.5px] font-black text-amber-700 dark:text-amber-300 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5" />
                          {_t(
                            `طلاب يحتاجون إلى متابعة (أقل من 50% أو لم يكتمل) (${activeOnlineSummary.followUpStudents.length})`,
                            `Students Needing Follow-Up (<50% or incomplete) (${activeOnlineSummary.followUpStudents.length})`,
                            `Nachverfolgung erforderlich (${activeOnlineSummary.followUpStudents.length})`
                          )}
                        </span>
                        <div className="space-y-1 max-h-36 overflow-y-auto">
                          {activeOnlineSummary.followUpStudents.map((st) => (
                            <div
                              key={st.studentId}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 text-[11px]"
                            >
                              <span className="font-bold text-text-main truncate">{st.studentName}</span>
                              <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
                                {st.rawProgressStatus === 'completed' ? (
                                  <span className="font-black text-amber-700 dark:text-amber-300">
                                    {st.bestAccuracy}% ({st.bestCorrectCount}/{st.totalQuestions || '?'})
                                  </span>
                                ) : st.rawProgressStatus === 'in_progress' ? (
                                  <span className="font-bold text-amber-700 dark:text-amber-300">
                                    ⏳ {st.answeredCount}/{st.totalQuestions || '?'}
                                  </span>
                                ) : (
                                  <span className="font-bold text-red-600 dark:text-red-400">
                                    ❌ {_t('لم يحل بعد', 'Not solved', 'Nicht erledigt')}
                                  </span>
                                )}
                                {st.attemptsCount > 0 && (
                                  <span className="text-[9.5px] bg-surface px-1.5 py-0.5 rounded border border-surface-border text-text-muted">
                                    {st.attemptsCount} {_t('محاولة', 'att.', 'Vers.')}
                                  </span>
                                )}
                                {renderResendLinkButton(st)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Solved Students (>= 50% or all solved breakdown) */}
                    {activeOnlineSummary.solvedStudents.length > 0 && (
                      <div className="space-y-1">
                        <span className="text-[10.5px] font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {_t(`طلاب حلوا الواجب (${activeOnlineSummary.solvedStudents.length})`, `Solved (${activeOnlineSummary.solvedStudents.length})`, `Erledigt (${activeOnlineSummary.solvedStudents.length})`)}
                        </span>
                        <div className="space-y-1 max-h-32 overflow-y-auto">
                          {activeOnlineSummary.solvedStudents.map((st) => (
                            <div
                              key={st.studentId}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-emerald-50/50 dark:bg-emerald-950/15 border border-emerald-200/50 dark:border-emerald-900/30 text-[11px]"
                            >
                              <span className="font-bold text-text-main truncate">{st.studentName}</span>
                              <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
                                <span className={`font-black ${st.bestAccuracy < 50 ? 'text-amber-600' : 'text-emerald-700 dark:text-emerald-300'}`}>
                                  {st.bestAccuracy}%
                                  {st.totalQuestions > 0 ? ` (${st.bestCorrectCount}/${st.totalQuestions})` : ''}
                                </span>
                                <span className="text-[9.5px] bg-surface px-1.5 py-0.5 rounded border border-surface-border text-text-muted">
                                  {st.attemptsCount} {_t('محاولة', 'att.', 'Vers.')}
                                </span>
                                {renderResendLinkButton(st)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Absent Students (kept separate) */}
                    {activeOnlineSummary.absentStudents.length > 0 && (
                      <div className="text-[10.5px] text-text-muted bg-surface-hover px-2.5 py-1.5 rounded-lg border border-surface-border flex items-center gap-1.5 flex-wrap">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span className="font-bold">{_t('غائب في هذه الحصة:', 'Absent in lesson:', 'Abwesend:')}</span>
                        <span>{activeOnlineSummary.absentStudents.map((s) => s.studentName).join('، ')}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* SENDING MODE SELECTOR TABS: GROUP VS INDIVIDUAL */}
            {!isPrivateScope && (
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setViewMode('group')}
                className={`py-2 px-3 rounded-lg text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  viewMode === 'group'
                    ? 'bg-primary text-white shadow-xs'
                    : 'text-text-muted hover:text-text-main'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>{_t('💬 جروب الواتساب المجمع', 'Group WhatsApp', 'WhatsApp-Gruppe')}</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('individual')}
                className={`py-2 px-3 rounded-lg text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  viewMode === 'individual'
                    ? 'bg-primary text-white shadow-xs'
                    : 'text-text-muted hover:text-text-main'
                }`}
              >
                <User className="w-4 h-4" />
                <span>{_t('👤 إرسال فردي لكل ولي أمر', 'Individual Parents', 'Einzelne Eltern')}</span>
              </button>
            </div>
            )}

            {/* Toast feedback when copied — pass8 P3-2 live region */}
            <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{copiedGroupToast ?? ''}</div>
            {copiedGroupToast && (
              <div aria-hidden="true" className="p-3 bg-emerald-600 text-white rounded-xl text-xs font-black flex items-center gap-2 animate-fade-in shadow-md">
                <CheckCircle2 className="w-4 h-4 text-emerald-200 shrink-0" />
                <span>{copiedGroupToast}</span>
              </div>
            )}

            {/* TAB 1: GROUP WHATSAPP MODE */}
            {!isPrivateScope && viewMode === 'group' && (
              <div className="space-y-3.5 animate-fade-in">
                {/* Style Selector */}
                <div className="flex items-center justify-between bg-surface border border-surface-border p-2.5 rounded-xl">
                  <span className="text-xs font-bold text-text-main flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-amber-500" />
                    {_t('أسلوب الرسالة المجمعة:', 'Message Style:', 'Stil der Nachricht:')}
                  </span>
                  <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setFollowUpStyle('egyptian')}
                      className={`min-h-[44px] px-2.5 text-[11px] font-black rounded-md transition-all cursor-pointer ${
                        followUpStyle === 'egyptian'
                          ? 'bg-amber-500 text-white shadow-2xs'
                          : 'text-text-muted hover:text-text-main'
                      }`}
                    >
                      {_t('🇪🇬 مصري راقي', 'Casual', 'Umgangssprachlich')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFollowUpStyle('standard')}
                      className={`min-h-[44px] px-2.5 text-[11px] font-black rounded-md transition-all cursor-pointer ${
                        followUpStyle === 'standard'
                          ? 'bg-primary text-white shadow-2xs'
                          : 'text-text-muted hover:text-text-main'
                      }`}
                    >
                      {_t('📜 فصحى', 'Formal', 'Formell')}
                    </button>
                  </div>
                </div>

                {/* Group WhatsApp Link Status & Editing Box */}
                <div className="bg-surface border border-surface-border p-3.5 rounded-xl space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <LinkIcon className="w-4 h-4 text-emerald-600" />
                      <span className="text-xs font-bold text-text-main">
                        {_t('رابط جروب الواتساب:', 'Group WhatsApp Link:', 'WhatsApp-Gruppenlink:')}
                      </span>
                    </div>
                    {savedGroupLink ? (
                      <button
                        type="button"
                        onClick={() => {
                          setNewGroupLinkInput(savedGroupLink);
                          setIsEditingGroupLink(!isEditingGroupLink);
                        }}
                        className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
                      >
                        {isEditingGroupLink ? _t('إلغاء', 'Cancel', 'Abbrechen') : _t('تعديل الرابط', 'Edit Link', 'Link bearbeiten')}
                      </button>
                    ) : (
                      <span className="text-[10px] font-black bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-400 px-2 py-0.5 rounded-full">
                        {_t('غير مسجل', 'Not Set', 'Nicht festgelegt')}
                      </span>
                    )}
                  </div>

                  {savedGroupLink && !isEditingGroupLink && (
                    <div className="text-xs font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 p-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 truncate flex items-center justify-between gap-2" dir="ltr">
                      <span className="truncate">{savedGroupLink}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                    </div>
                  )}

                  {(!savedGroupLink || isEditingGroupLink) && associatedGroup && (
                    <div className="space-y-2 bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] text-text-muted font-medium">
                        {_t('أدخل رابط جروب الواتساب لفتح الجروب بضغطة واحدة دائماً:', 'Enter WhatsApp group link to open group directly:', 'WhatsApp-Gruppenlink eingeben:')}
                      </p>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={newGroupLinkInput}
                          onChange={(e) => setNewGroupLinkInput(e.target.value)}
                          placeholder="https://chat.whatsapp.com/..."
                          className="flex-1 text-xs p-2 bg-surface border border-surface-border rounded-lg text-text-main font-mono focus:outline-none focus:border-primary"
                          dir="ltr"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveGroupLink(associatedGroup.id)}
                          disabled={!newGroupLinkInput.trim()}
                          className="bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-bold text-xs py-2 px-3 rounded-lg cursor-pointer transition-colors shrink-0"
                        >
                          {_t('حفظ الرابط', 'Save Link', 'Link speichern')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Main Action Buttons for Group */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => handleOpenGroupWhatsApp(savedGroupLink, groupBroadcastMsg)}
                    className="w-full bg-primary hover:bg-primary-hover text-white font-black text-sm py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {savedGroupLink
                        ? _t('📱 فتح جروب الواتساب ونسخ الرسالة', 'Open WhatsApp Group & Copy Text', 'WhatsApp-Gruppe öffnen & Text kopieren')
                        : _t('📋 نسخ الرسالة المجمعة لجروب الواتساب', 'Copy Broadcast Text for Group', 'Sammeltext für WhatsApp kopieren')
                      }
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopySingleText('group_msg', groupBroadcastMsg)}
                    className="w-full min-h-[44px] bg-surface hover:bg-surface-hover border border-surface-border text-text-main font-bold text-xs py-2.5 px-4 rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  >
                    {copiedContact === 'group_msg' ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" />
                        <span className="text-emerald-600 font-bold">{_t('تم نسخ النص المجمع بنجاح!', 'Group Text Copied!', 'Text kopiert!')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-text-muted" />
                        <span>{_t('📋 نسخ نص الرسالة المجمعة فقط', 'Copy Group Text Only', 'Nur Text kopieren')}</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Group Message Preview */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-text-muted">
                    {_t('معاينة الرسالة المجمعة للجروب:', 'Group Broadcast Preview:', 'Vorschau der Sammelnachricht:')}
                  </span>
                  <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-xl text-xs text-text-main whitespace-pre-wrap border border-slate-200 dark:border-slate-800 font-medium leading-relaxed max-h-48 overflow-y-auto">
                    {groupBroadcastMsg}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: INDIVIDUAL PARENTS MODE */}
            {(isPrivateScope || viewMode === 'individual') && (
              <div className="space-y-3 animate-fade-in">
                <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
                  <h3 className="text-xs sm:text-sm font-black text-text-main flex items-center gap-1.5">
                    <span>{_t('رسائل المتابعة الفردية لأولياء الأمور', 'Individual Parent Messages', 'Einzelne Nachrichten an Eltern')}</span>
                    {sentContacts.size > 0 && (
                      <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-900/40 px-2 py-0.5 rounded-full">
                        {sentContacts.size} / {individualMessages.length} {_t('تم إرساله', 'Sent', 'Gesendet')}
                      </span>
                    )}
                  </h3>
                  
                  <div className="inline-flex items-center p-0.5 bg-surface border border-surface-border rounded-lg shadow-2xs">
                    <button
                      type="button"
                      onClick={() => setFollowUpStyle('egyptian')}
                      className={`min-h-[44px] px-2.5 text-[10px] font-black rounded-md transition-all cursor-pointer ${
                        followUpStyle === 'egyptian'
                          ? 'bg-amber-500 text-white shadow-2xs'
                          : 'text-text-muted hover:text-text-main'
                      }`}
                    >
                      {_t('🇪🇬 مصري راقي', 'Casual', 'Umgangssprachlich')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFollowUpStyle('standard')}
                      className={`min-h-[44px] px-2.5 text-[10px] font-black rounded-md transition-all cursor-pointer ${
                        followUpStyle === 'standard'
                          ? 'bg-primary text-white shadow-2xs'
                          : 'text-text-muted hover:text-text-main'
                      }`}
                    >
                      {_t('📜 فصحى', 'Formal', 'Formell')}
                    </button>
                  </div>
                </div>
                
                {individualMessages.length === 0 ? (
                  <p className="text-sm text-text-muted p-4 text-center border border-dashed border-surface-border rounded-xl">
                    {_t('لا توجد أرقام هواتف أو يوزرات واتساب مسجلة للطلاب في هذه المجموعة.', 'No phone numbers or WhatsApp contacts found for students in this group.', 'Keine Telefonnummern oder WhatsApp-Kontakte gefunden.')}
                  </p>
                ) : (
                  individualMessages.map((m, idx) => {
                    const isSent = sentContacts.has(m.contact);
                    const isCopied = copiedContact === m.contact;

                    return (
                      <div 
                        key={idx} 
                        className={`border rounded-xl p-3.5 space-y-2.5 transition-all ${
                          isSent 
                            ? 'border-emerald-300 dark:border-emerald-800/80 bg-emerald-50/40 dark:bg-emerald-950/20' 
                            : 'border-surface-border bg-surface'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-text-main">
                            <User className="w-4 h-4 text-primary shrink-0" />
                            <span>{m.names.join(_t(' و ', ', ', ', '))}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {isSent && (
                              <span className="text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300 px-2 py-0.5 rounded-full flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                {_t('تم الفتح للإرسال', 'Opened', 'Geöffnet')}
                              </span>
                            )}
                            <div className="flex items-center gap-1 text-[11px] font-mono text-text-muted bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md" dir="ltr">
                              {m.isUsername ? (
                                <>
                                  <AtSign className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                  <span className="font-bold text-emerald-700 dark:text-emerald-400">{m.display}</span>
                                </>
                              ) : (
                                <>
                                  <Phone className="w-3 h-3 text-primary" />
                                  <span>{m.display}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                        
                        <div className="bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-lg text-xs text-text-main whitespace-pre-wrap border border-slate-200 dark:border-slate-800 font-medium leading-relaxed">
                          {m.message}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSendIndividualWhatsApp(m.contact, m.message)}
                            className={`flex-1 font-black text-xs py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs ${
                              isSent
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'bg-primary hover:bg-primary-hover text-white'
                            }`}
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>
                              {isSent 
                                ? _t(`إعادة فتح WhatsApp (${m.display})`, `Re-open WhatsApp (${m.display})`, `Erneut öffnen (${m.display})`)
                                : _t(`إرسال عبر WhatsApp (${m.display})`, `Send via WhatsApp (${m.display})`, `Per WhatsApp senden (${m.display})`)
                              }
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopySingleText(m.contact, m.message)}
                            className="bg-surface hover:bg-surface-hover border border-surface-border text-text-main font-bold text-xs py-2.5 px-3 rounded-lg flex items-center justify-center gap-1 transition-all cursor-pointer shrink-0"
                            title={_t('نسخ نص الرسالة', 'Copy Message Text', 'Text kopieren')}
                          >
                            {isCopied ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                <span className="text-emerald-600">{_t('تم النسخ', 'Copied', 'Kopiert')}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5 text-text-muted" />
                                <span>{_t('نسخ', 'Copy', 'Kopieren')}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Bottom Complete / Close Bar */}
          <div className="p-3.5 bg-slate-50 dark:bg-slate-900/50 border-t border-surface-border space-y-2">
            {isAllSent && viewMode === 'individual' && (
              <div className="p-2.5 bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-800 rounded-xl text-xs font-black flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  {_t('رائع! تم فتح محادثات جميع أولياء الأمور بنجاح 🎉', 'Awesome! All parent chats opened successfully.', 'Alle Nachrichten verschickt!')}
                </span>
              </div>
            )}

            <button
              onClick={() => handleMarkDone(selectedGroup.latestCompletedLesson.id)}
              className="w-full bg-primary hover:bg-primary-hover text-white font-black text-xs sm:text-sm py-3 px-4 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs"
            >
              <Check className="w-4 h-4" />
              <span>{_t('تحديد كمكتمل وإغلاق المتابعة (Mark Done)', 'Mark as Done & Close', 'Als erledigt markieren & schließen')}</span>
            </button>
          </div>
        </div>
      </DrillInPageShell>
    , document.body);
  }

  return createPortal(
    <DrillInPageShell
      pageId="homework-followup"
      title={_t('متابعة الواجبات وإرسال الرسائل', 'Homework Follow-up & Messaging', 'Hausaufgaben-Nachverfolgung')}
      onBack={onClose}
      backLabel={_t('رجوع', 'Back', 'Zurück')}
      width="narrow"
    >
      <div 
        onClick={(e) => e.stopPropagation()}
        className="bg-surface w-full flex-1 min-h-0 overflow-hidden flex flex-col"
      >
        
        <div className="px-2.5 py-2 sm:px-4 flex items-center justify-between border-b border-surface-border sticky top-0 bg-surface z-10 shrink-0">
          <span className="text-[11px] font-bold text-text-muted flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0"><BookOpen className="w-4 h-4" /></span>
            {_t('اختر مجموعة لمتابعة واجبها', 'Pick a group to follow up', 'Gruppe auswählen')}
          </span>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ReportLanguageToggle showLabel={false} />
          </div>
        </div>

        {separatedLists && (
          <div className="px-2.5 py-2 sm:px-4 bg-slate-50 dark:bg-slate-900/50 border-b border-surface-border shrink-0">
            <div className="grid grid-cols-2 gap-1 bg-slate-200 dark:bg-slate-800 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => setTrackingMode('normal')}
                className={`min-h-[44px] px-3 text-xs font-black rounded-md flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  trackingMode === 'normal'
                    ? 'bg-surface text-primary shadow-2xs font-black'
                    : 'text-text-muted hover:text-text-main font-bold'
                }`}
              >
                <span>{_t('الواجب العادي', 'Normal HW', 'Normal')}</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-200 dark:bg-slate-700 font-mono">
                  {separatedLists.normalFollowUps.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setTrackingMode('online')}
                className={`min-h-[44px] px-3 text-xs font-black rounded-md flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  trackingMode === 'online'
                    ? 'bg-surface text-primary shadow-2xs font-black'
                    : 'text-text-muted hover:text-text-main font-bold'
                }`}
              >
                <span>{_t('واجب أونلاين', 'Online HW', 'Online')}</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 font-mono">
                  {separatedLists.onlineFollowUps.length}
                </span>
              </button>
            </div>
          </div>
        )}

        <div className="p-2 pb-6 overflow-y-auto">
          {modalList.length === 0 ? (
            <div className="p-8 text-center text-text-muted text-xs sm:text-sm font-medium">
              {trackingMode === 'online'
                ? _t('لا توجد واجبات أونلاين حالياً.', 'No online homework assignments found.', 'Keine Online-Aufgaben vorhanden.')
                : _t('لا توجد مجموعات بانتظار إرسال متابعة الواجب حالياً.', 'No pending homework follow-ups at the moment.', 'Keine ausstehenden Hausaufgaben-Nachverfolgungen.')}
            </div>
          ) : (
            modalList.map(p => (
              <div 
                key={p.groupId}
                onClick={() => {
                  setSelectedGroup(p);
                  setViewMode(p.scopeType === 'student' ? 'individual' : 'group');
                  setSentContacts(new Set());
                  setResentLinkStudents(new Set());
                }}
                className="flex items-center justify-between gap-2 p-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer border-b border-surface-border last:border-0 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-primary shrink-0" />
                    <span dir="auto" title={p.groupName} className="font-bold text-sm sm:text-base text-text-main line-clamp-2 break-words text-start min-w-0">{p.groupName}</span>
                    {p.scopeType === 'student' && (
                      <span className="text-[10px] font-bold bg-primary-soft text-primary px-1.5 py-0.5 rounded">
                        {_t('طالب فردي', 'Private', 'Einzeln')}
                      </span>
                    )}
                  </div>
                  {p.hasOnlineHomework && p.onlineLinkValidation && (
                    <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                      <span className="text-primary font-bold truncate max-w-[200px]">
                        🎯 {p.onlineLinkValidation.title}
                      </span>
                      {p.onlineFollowUpSummary ? (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-surface-hover border border-surface-border text-text-muted">
                          ✅ {p.onlineFollowUpSummary.solvedCount}/{p.onlineFollowUpSummary.totalTrackedCount}
                          {(p.needsFollowUpCount || 0) > 0 ? ` • ⚠️ ${p.needsFollowUpCount} ${_t('متابعة', 'follow-up', 'offen')}` : ''}
                        </span>
                      ) : !p.onlineLinkValidation.isValid ? (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-50 text-red-600 dark:bg-red-950/30 dark:text-red-400">
                          {_t(p.onlineLinkValidation.statusLabelAr, p.onlineLinkValidation.statusLabelEn, p.onlineLinkValidation.statusLabelDe)}
                        </span>
                      ) : null}
                    </div>
                  )}
                </div>
                {p.nextLessonDateStr ? (
                  <span className={`text-xs font-black px-2 py-1 rounded-md shrink-0 ${p.isToday ? 'bg-primary text-white' : 'bg-primary-soft text-primary'}`}>
                    {p.isToday ? _t('اليوم', 'Today', 'Heute') : p.isTomorrow ? _t('غداً', 'Tomorrow', 'Morgen') : p.nextLessonDateStr}
                  </span>
                ) : (
                  <span className="text-xs font-black bg-primary-soft text-primary px-2 py-1 rounded-md shrink-0">
                    {_t('واجب أونلاين', 'Online HW', 'Online-HA')}
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </DrillInPageShell>
  , document.body);
};
