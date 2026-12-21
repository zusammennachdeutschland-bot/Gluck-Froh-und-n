/**
 * Report-card image accompanying EVERY lesson-report send
 * (Abdo 2026-12-10: "الكارت دا يبقى مع كل التقارير").
 *
 * WhatsApp image captions hold up to 1024 characters. When the
 * report text fits safely under that, ONE share carries PNG +
 * text as its caption (files+text intent). Longer reports keep
 * the two-step flow: (1) native share sheet with the card PNG
 * file only, then (2) wa.me opens the same recipient with the
 * report text. On web, navigator.share files+text when available,
 * else the PNG downloads and the text opens in WhatsApp.
 *
 * Failure/cancel of the image step NEVER blocks or duplicates the
 * text send: the text opens exactly once, text-only as fallback.
 * Morning reminders and payment reminders are NOT reports and get
 * no card.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { formatWhatsAppPhone, isWhatsAppUsername, resolveGroupInviteLink as resolveGroupInviteLinkCanonical } from './phoneUtils';
import type { Group, Lesson, LessonReport, Student } from '../types';
import {
  isGoneEntityRow,
  resolveReportHomework,
  resolveStudentReportAttendance,
  resolveTaughtTodayTopic
} from './lessonUtils';
import { formatLocalTimeCompact, normalizeDateToISO, parseHumanNumber, parseLocalDate } from './timeUtils';
import {
  buildReportCardData,
  renderReportCardPng,
  type ReportCardData
} from './reportCardImage';
import {
  saveToPhoneSubfolderAndRegister,
  shareFileNative
} from '../services/downloadedFilesService';

export type ReportCardMode = 'individual' | 'group';

export type ReportSendPath =
  | 'individual-parent'
  | 'individual-student'
  | 'group-report'
  | 'dispatch-queue'
  | 'dispatch-pending-report'
  | 'parent-summary'
  | 'morning-reminder'
  | 'group-reminder'
  | 'payment-reminder';

/** Which card (if any) accompanies a send path. Pure — unit-tested. */
export function reportCardModeForPath(path: ReportSendPath): ReportCardMode | null {
  switch (path) {
    case 'individual-parent':
    case 'individual-student':
    case 'dispatch-queue':
    case 'dispatch-pending-report':
    case 'parent-summary':
      return 'individual';
    case 'group-report':
      return 'group';
    case 'morning-reminder':
    case 'group-reminder':
    case 'payment-reminder':
      return null;
  }
}

const ARABIC_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export function reportCardDateLabel(lesson: Partial<Lesson>): string {
  const dateStr = lesson.date || '';
  let day = '';
  if (dateStr) {
    try {
      const idx = parseLocalDate(dateStr).getDay();
      if (idx >= 0 && idx < 7) day = ARABIC_DAYS[idx];
    } catch { /* date label stays numeric */ }
  }
  // Team12: legacy "21.12.2026" dates printed raw (and unpadded);
  // normalize first so every stored format labels the same.
  const iso = normalizeDateToISO(dateStr) || dateStr;
  const parts = iso.split('-');
  const numeric = parts.length === 3
    ? `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`
    : dateStr;
  return [day, numeric].filter(Boolean).join(' ');
}

const SKILL_KEYS = [
  'participationScore', 'understandingScore', 'speakingScore', 'readingScore',
  'writingScore', 'focusScore', 'memorizationScore', 'listeningScore'
] as const;

/**
 * Card data from a lesson + its saved/local report.
 * - individual: ONLY that student's attendance/homework/scores.
 * - group: group title + aggregate attendance count only — NO stars,
 *   NO homework %, NO per-student evaluation (group-report privacy:
 *   every parent in the chat sees this card).
 */
export function buildLessonReportCardData(input: {
  lesson: Lesson;
  group?: Group | null;
  students: Student[];
  student?: Student | null;
  mode: ReportCardMode;
  topicOverride?: string;
  homeworkOverride?: string;
  localAttendance?: Record<string, 'present' | 'late' | 'absent'>;
  localReport?: Partial<LessonReport> | null;
}): ReportCardData {
  const { lesson, group, mode } = input;
  const localReport = input.localReport || null;
  const isGroup = String(mode || '').trim().toLowerCase() === 'group';
  // Team12: archived/deleted students inflated the group card's
  // present/total denominator (archived = does not exist).
  // R31: variant flags (deleted:'false' live, archived:'true' gone,
  // status ' Archived ') and padded duplicate rows inflated it too.
  const seenStudentIds = new Set<string>();
  const liveStudents = (input.students || []).filter((st) => {
    if (!st || isGoneEntityRow(st)) return false;
    const id = String((st as any).id || '').trim();
    if (id) {
      if (seenStudentIds.has(id)) return false;
      seenStudentIds.add(id);
    }
    return true;
  });
  const entryOf = (map: any, id: unknown): any => {
    if (!map || typeof map !== 'object') return undefined;
    const key = String(id || '').trim();
    if (map[key] !== undefined) return map[key];
    const found = Object.keys(map).find((k) => k.trim() === key);
    return found ? map[found] : undefined;
  };
  const studentsForCard = isGroup
    ? liveStudents
    : input.student
      ? [input.student]
      : liveStudents.slice(0, 1);
  const attendanceOf = (st: Student) =>
    resolveStudentReportAttendance(st.id, lesson, input.localAttendance, localReport, isGroup);
  const present = studentsForCard.filter((st) =>
    ['present', 'late'].includes(attendanceOf(st))
  ).length;
  // Team12: a partial localReport ({} maps) shadowed the saved maps
  // wholesale — merge per student, local entry wins.
  const hwMap = {
    ...(lesson.report?.studentHomeworkDone || {}),
    ...(localReport?.studentHomeworkDone || {}),
  } as Record<string, string>;
  // Team12: an absent student still got homework % and stars from
  // stale local entries — absent means no evaluation on the card.
  const hwEntries = isGroup
    ? []
    : studentsForCard
        .filter((st) => attendanceOf(st) !== 'absent')
        .map((st) => String(entryOf(hwMap, st.id) || '').trim().toLowerCase())
        .filter((v) => v === 'yes' || v === 'no'); // R31 padded key/' Yes '
  const perfMap = {
    ...(lesson.report?.studentPerformance || {}),
    ...(localReport?.studentPerformance || {}),
  } as Record<string, any>;
  const scores: number[] = [];
  if (!isGroup) {
    for (const st of studentsForCard) {
      if (attendanceOf(st) === 'absent') continue;
      const perf = entryOf(perfMap, st.id);
      if (!perf) continue;
      for (const k of SKILL_KEYS) {
        // Team12: NaN poisoned the average; out-of-range scores
        // (15/10, -3) skewed the stars. R31: string/Arabic scores
        // are recorded grades; boolean invents none.
        const score = parseHumanNumber(perf[k]);
        if (Number.isFinite(score) && score >= 0 && score <= 10) scores.push(score);
      }
    }
  }
  // Abdo 2026-12-11: NO new words on the card — the Grain words were
  // wrong anyway and their pills overflowed the card edge. Grain
  // vocabulary is no longer read here at all.
  const normType = (v: unknown) => String(v || '').trim().toLowerCase();
  const isOffline = normType(lesson.type) === 'offline'
    || (!normType(lesson.type) && normType(group?.type) === 'offline'); // R31
  return buildReportCardData({
    title: isGroup
      ? group?.name || lesson.groupName || lesson.title
      : input.student?.name || lesson.studentName || group?.name || lesson.title,
    dateLabel: reportCardDateLabel(lesson),
    grade: group?.grade ?? lesson.grade,
    isOnline: !isOffline,
    topic: input.topicOverride ?? resolveTaughtTodayTopic(lesson, localReport).text,
    homework: input.homeworkOverride
      ?? resolveReportHomework(lesson.report, localReport, 'ar').text,
    presentCount: present,
    totalCount: studentsForCard.length,
    homeworkDoneCount: hwEntries.filter((v) => v === 'yes').length,
    homeworkTotalCount: hwEntries.length,
    averageScore10: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
    // N9-L12: stars need coverage — pass how many skills the average
    // covers so one rated skill can never read as 5★.
    ratedSkillCount: scores.length
  });
}

export type ReportCardShareOutcome = 'shared' | 'shared-caption' | 'cancelled' | 'downloaded' | 'saved' | 'failed';

/**
 * How a GROUP report send reaches WhatsApp (Abdo 2026-12-12, second
 * complaint: "بيفتح واتس و بيقولي اختار إنت الجروب" — it opens
 * WhatsApp and asks HIM to choose the group).
 *
 * Root cause: the send ran the card-image share FIRST. An image
 * ACTION_SEND cannot name a group chat (no phone, and the group
 * `xxx@g.us` jid cannot be derived from an invite link), so WhatsApp
 * always answered with its chat picker — and when the report fit the
 * caption, that picker WAS the whole send; the invite-link text step
 * never ran. Routing the picker to the right WhatsApp app (2026-12-11
 * fix) did not remove the picker itself.
 *
 * With a saved invite link the group chat can be opened DIRECTLY, so
 * that is now the send: card PNG saved to the phone, report text on
 * the clipboard (callers already copy it), invite link opens the
 * group — no picker, no searching. The card image can be attached
 * from the gallery inside the already-open chat. Only a group with
 * NO saved link keeps the image-picker flow, because there is no
 * address that names its chat at all. Pure — unit-tested.
 */
export type GroupReportSendPlan = 'direct-open' | 'image-picker';
export function groupReportSendPlan(inviteLink?: string | null): GroupReportSendPlan {
  return resolveGroupInviteLink(inviteLink) ? 'direct-open' : 'image-picker';
}

interface WhatsAppDirectSharePlugin {
  shareImageToChat(options: { fileUri: string; phone: string; caption?: string; inviteLink?: string }): Promise<{ package: string }>;
}
const WhatsAppDirectShare = registerPlugin<WhatsAppDirectSharePlugin>('WhatsAppDirectShare');

/** Phone usable as a WhatsApp chat jid, or '' (username/group/none). Pure. */
export function whatsappDirectPhone(recipientPhone?: string | null): string {
  if (!recipientPhone || isWhatsAppUsername(recipientPhone)) return '';
  const digits = formatWhatsAppPhone(recipientPhone).replace(/[^0-9]/g, '');
  return digits.length >= 7 ? digits : '';
}

/** WhatsApp caption limit 1024 chars; JS length counts emoji as 2, so <=1024 is safe. */
export const REPORT_CAPTION_SAFE_LIMIT = 1024;
export function reportTextFitsCaption(text?: string | null): boolean {
  return !!text && text.length > 0 && text.length <= REPORT_CAPTION_SAFE_LIMIT;
}

/**
 * Group WhatsApp invite link usable as a direct deep-link into the
 * group's chat (Abdo 2026-12-11: tapping "An WhatsApp-Gruppe senden"
 * made him search for the group instead of opening it). A group has
 * no phone, so no `jid` / wa.me URL can ever name its chat — the
 * invite link (https://chat.whatsapp.com/…) is the ONLY address that
 * opens the group directly. Anything else (a wa.me link, a bare code,
 * a non-WhatsApp URL) is rejected so the send never silently falls
 * back to the contact picker. Pure — unit-tested.
 */

export function resolveGroupInviteLink(link?: string | null): string {
  return resolveGroupInviteLinkCanonical(link);
}

/**
 * Generate + save + share/download the card PNG. Never throws:
 * any failure returns 'failed' so the caller still sends the text.
 */
export async function shareLessonReportCard(input: {
  lesson: Lesson;
  group?: Group | null;
  students: Student[];
  student?: Student | null;
  mode: ReportCardMode;
  topicOverride?: string;
  homeworkOverride?: string;
  localAttendance?: Record<string, 'present' | 'late' | 'absent'>;
  localReport?: Partial<LessonReport> | null;
  recipientPhone?: string;
  captionText?: string;
  /**
   * Group invite link (chat.whatsapp.com/…). A group has no phone, so
   * the image share cannot name its chat with a `jid` — the native
   * plugin uses this link to route the share to the WhatsApp app that
   * actually handles the group's invite (i.e. where the group lives),
   * instead of blindly opening the picker in the first installed app.
   * Individual sends ignore it (their phone jid already names the chat).
   */
  groupInviteLink?: string;
  /**
   * Generate + save the card PNG only, share nothing (group
   * direct-open send: the invite link opens the group chat, so an
   * image share would only reintroduce WhatsApp's chat picker).
   */
  saveOnly?: boolean;
}): Promise<ReportCardShareOutcome> {
  try {
    const card = buildLessonReportCardData(input);
    const png = await renderReportCardPng(card);
    // N9-L8: same-second sends for two students collided on this name —
    // key the card file by student id in individual mode.
    const fileName = input.mode === 'individual' && input.student?.id
      ? `Report_Card_${input.student.id}_${input.lesson.date || 'lesson'}_${formatLocalTimeCompact()}.png`
      : `Report_Card_${input.lesson.date || 'lesson'}_${formatLocalTimeCompact()}.png`;
    const reg = await saveToPhoneSubfolderAndRegister({
      title: `صورة تقرير الحصة: ${card.title}`,
      fileName,
      category: 'parent_reports',
      actionType: 'whatsapp',
      format: 'png',
      base64OrDataUrl: png,
      studentId: input.mode === 'individual' ? input.student?.id : undefined,
      studentName: input.mode === 'individual' ? input.student?.name : undefined,
      groupId: input.lesson.groupId,
      groupName: input.group?.name || input.lesson.groupName,
      recipientPhone: input.recipientPhone || '',
      showNativeToast: false
    });
    if (input.saveOnly) return 'saved';
    const caption = reportTextFitsCaption(input.captionText) ? input.captionText : undefined;
    if (Capacitor.isNativePlatform() && reg.nativeUri) {
      // Direct to the parent/student WhatsApp chat when we have a phone
      // (Abdo 2026-12-10: random share sheet instead of the chat).
      // Group reports have no phone jid (invite link only): the native
      // plugin routes the image to the WhatsApp app that handles the
      // group's invite link, so the picker opens where the group
      // actually lives instead of the other installed WhatsApp app
      // (Abdo 2026-12-11: the picker made him search for the group).
      // Any direct-share failure still falls back to the generic sheet.
      const directPhone = whatsappDirectPhone(input.recipientPhone);
      const inviteLink = resolveGroupInviteLink(input.groupInviteLink);
      try {
        // Phone -> direct parent/student chat via jid. No phone
        // (group report): still WhatsApp-targeted, and the invite
        // link tells the plugin which WhatsApp app holds the group.
        await WhatsAppDirectShare.shareImageToChat({
          fileUri: reg.nativeUri,
          phone: directPhone,
          ...(caption ? { caption } : {}),
          ...(inviteLink ? { inviteLink } : {})
        });
        return caption ? 'shared-caption' : 'shared';
      } catch (err) {
        console.warn('WhatsApp direct share failed, falling back to share sheet:', err);
      }
      const r = await shareFileNative(reg.nativeUri, fileName, 'مشاركة صورة التقرير', caption);
      return r === 'shared' && caption ? 'shared-caption' : r;
    }
    if (caption && typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        const blob = await (await fetch(png)).blob();
        const file = new File([blob], fileName, { type: 'image/png' });
        if (!('canShare' in navigator) || (navigator as any).canShare({ files: [file], text: caption })) {
          await (navigator as any).share({ files: [file], text: caption });
          return 'shared-caption';
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return 'cancelled';
        // fall through to download + separate text
      }
    }
    const a = document.createElement('a');
    a.href = png;
    a.download = fileName;
    a.click();
    return 'downloaded';
  } catch (err) {
    console.warn('Report card image failed (text report still sends):', err);
    return 'failed';
  }
}

/**
 * Send orchestration: card image first; report text opens exactly
 * once UNLESS it already rode as the image caption
 * ('shared-caption' = one message). Cancel/failure/download still
 * open the text — no duplicates, graceful fallback. Unit-tested.
 */
export async function accompanyReportSend(
  shareCard: () => Promise<ReportCardShareOutcome>,
  openText: () => void
): Promise<ReportCardShareOutcome> {
  let outcome: ReportCardShareOutcome;
  try {
    outcome = await shareCard();
  } catch {
    outcome = 'failed';
  }
  if (outcome !== 'shared-caption') openText();
  return outcome;
}
