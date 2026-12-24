/**
 * Parent portal — snapshot builder (teacher device, browser only).
 *
 * Builds one ParentPortalSnapshotDoc per student from the teacher's LOCAL
 * data (AppContext: students / lessons / groups). The snapshot is the only
 * thing the parent ever sees, and only through the server-built DTO — the
 * parent browser never reads Firestore directly.
 *
 * Data rules (plan §7 + review corrections + 2026-11-28 redesign):
 * - Attendance counts come from Lesson.report.studentAttendance over the
 *   student's group lessons (COMPLETED past lessons with a report only —
 *   F-P2-14: the app's StudentProfileModal counts only status ===
 *   'completed' with a report, so a scheduled lesson carrying a report
 *   must not count here either). CANCELLED lessons are EXCLUDED from the
 *   counts and the last-list (Abdo 2026-11-28:
 *   a cancelled lesson is not an absence — the parent would read "8/11" as
 *   the child skipping lessons). They are counted separately in
 *   attendance.cancelled and shown as one quiet line on the page.
 * - Open homework rows carry the WRITTEN text (arabicHomeworkRequired /
 *   homeworkDescription) + online-homework linkage when present. Never
 *   answers or answer keys. Placeholder "no homework" texts are skipped —
 *   they are not homework.
 * - Latest feedback = newest report studentPerformance[studentId]
 *   .generatedFeedback.parent.
 * - Next lesson: PRIMARY getProjectedLessonsForRange (real + projected
 *   recurring lessons), FALLBACK getUpcomingGroupSchedule (weekly slot).
 * - amountDue: the student's CURRENT cycle amount due (same number Finance
 *   shows — calculateDuePaymentCycles: full cycle price minus partial
 *   payments/discounts). When no due cycle exists, the PP-F fallback applies
 *   (cycle-scoped, evidence-based — see the payment block): the current
 *   cycle's completed lessons decide the status, and the amount is one
 *   lesson's slice from CURRENT pricing — but only when the current cycle
 *   actually has billable completed lessons. With ZERO completed lessons
 *   in the current cycle nothing is owed yet (OLD-PP-S4: amountDue is 0,
 *   not one slice — parents of a student who has not taken a lesson yet
 *   must not see "pending · one lesson slice"). It must NEVER copy a payment
 *   status/amount from the newest lesson detail — a previous cycle's 'paid'
 *   detail (and a Finance split share such as 800/5 = 160 written into
 *   detail.amountDue) leaked into the current cycle's display as
 *   "Paid · 160" for a cycle with 3 lessons taken and 0 paid.
 * - Grades / level / skills / taught / recordings all come from the same
 *   local lesson reports the publisher already loads — zero extra reads,
 *   EXCEPT the Grain -> YouTube / Dailymotion mirror swap (2026-12-05):
 *   one-shot getDoc reads of `recording_mirrors` (<=20 per student per
 *   publish — one per-student prefetch in the auto-pass too, see
 *   loadStudentSnapshotMirrors and the hook) plus one getDoc of
 *   `mirror_settings/provider`, so a recording that already has a mirror
 *   reaches parents as the permanent provider link instead of the
 *   30-day Grain link. Each recording entry carries
 *   the per-provider URLs (youtubeUrl / dailymotionUrl, the Grain URL
 *   as grainUrl, and the Dailymotion embed URL when the runner has
 *   stored a player id); `url` is the primary provider's link per
 *   Settings (default YouTube, Server 1 — S4, sixth-pass 2026-12-07),
 *   falling back to the other provider, then Grain. A failed or missing
 *   mirror/settings read never breaks a publish: the Grain URL stays.
 *   `taught` comes from resolveTaughtTodayTopic only — report.teacherNotes
 *   (teacher-private) never enters the snapshot.
 * - Recordings are PAST lesson video links only (recordingLink /
 *   recordingLink2). A live meeting / join link NEVER enters the snapshot.
 * - P7 (fifth-pass review 2026-12-07): the auto-pass prefetches mirrors
 *   PER STUDENT (loadStudentSnapshotMirrors, <=20 reads each) — the old
 *   shared 60-read prefetch across the whole history covered only the
 *   newest ~30 lessons, so a student's older recordings resolved to
 *   Grain URLs in the auto-pass but to mirror URLs in the one-shot
 *   publish, and the content-hash dedupe flip-flopped, rewriting the
 *   snapshot on every alternation. Per-student prefetch makes the
 *   auto-pass and the one-shot publish build byte-identical recording
 *   URL sets, so the hash finally agrees.
 */
import {
  getDayNumber,
  getProjectedLessonsForRange,
  getUpcomingGroupSchedule,
  isStudentMatchingLessonWeek,
  normalizeScheduleRecurrence
} from '../utils/scheduleUtils';
import { isLessonEffectivelyPaidForStudent, resolveLessonCycleNumber, getLessonSessionNumber, resolveTaughtTodayTopic, isLessonTopicLeakedFromTeacherNotes } from '../utils/lessonUtils';
import { applyAdvanceCreditCoverage, calculateDuePaymentCycles, expandPaidLessonIdsToCycles, getStudentCyclePricing, isLessonBeforeStudentJoinedGroup, isGrouplessPaidOnZeroLesson, type DuePaymentCycle } from '../utils/paymentUtils';
import { formatTime, normalizeDateToISO, parseTime } from '../utils/timeUtils';
import { recordFirestoreRead } from '../shared/firestoreReadFreshness';
import type { CertificateRecord, Group, GroupWeeklySession, Lesson, PaymentRecord, Student } from '../types';
import { resolvePaymentDueTiming } from '../shared/paymentDueTiming';
import { isZoomJoinLinkUrl } from '../utils/recordingLinkUtils';
import {
  buildDailymotionEmbedUrl,
  collectLessonGrainRecordingIds,
  getCompleteProviderUrls,
  getProviderMirror,
  isGrainHostUrl,
  isRecordingHostUrl,
  loadRecordingMirrors,
  resolveMirrorPrimaryProvider,
  resolveRecordingUrlWithMirror,
  type RecordingMirror
} from '../shared/recordingMirrors';
import { loadMirrorProvider } from '../shared/mirrorSettings';
// Bundle team E (2026-12-23): grainService + parentPortalService
// load on demand. Async publish paths await
// preloadParentPortalPublisherModules() first (exact); the sync
// snapshot builder fails closed until then — discovered recordings
// read as [] and Grain links gate out, the safe direction for parents.
type GrainServiceModule = typeof import('./grainService');
type ParentPortalServiceModule = typeof import('../shared/parentPortalService');
let grainServiceModule: GrainServiceModule | null = null;
let parentPortalServiceModule: ParentPortalServiceModule | null = null;
let publisherModulesPromise: Promise<void> | null = null;
export const preloadParentPortalPublisherModules = (): Promise<void> => {
  if (!publisherModulesPromise) {
    publisherModulesPromise = Promise.all([
      import('./grainService').then((m) => { grainServiceModule = m; }),
      import('../shared/parentPortalService').then((m) => { parentPortalServiceModule = m; }),
    ]).then(() => undefined).catch((err) => {
      publisherModulesPromise = null;
      throw err;
    });
  }
  return publisherModulesPromise;
};
const warmPublisherModules = (): void => {
  void preloadParentPortalPublisherModules().catch(() => undefined);
};
const loadDiscoveredGrainRecordings: GrainServiceModule['loadDiscoveredGrainRecordings'] = (options?: any) => {
  if (grainServiceModule) return grainServiceModule.loadDiscoveredGrainRecordings(options);
  warmPublisherModules();
  return [];
};
const isGrainRecordingUrl = (rawUrl?: string | null): boolean => {
  if (grainServiceModule) return grainServiceModule.isGrainRecordingUrl(rawUrl);
  warmPublisherModules();
  return typeof rawUrl === 'string' && /(^|\.)grain\.(com|co)\//i.test(rawUrl);
};
const getLessonRecordingShareClassification: GrainServiceModule['getLessonRecordingShareClassification'] = ((...args: any[]) => {
  if (grainServiceModule) return (grainServiceModule.getLessonRecordingShareClassification as any)(...args);
  warmPublisherModules();
  return 'unknown';
}) as GrainServiceModule['getLessonRecordingShareClassification'];
const isParentReadyPublicGrainLink: GrainServiceModule['isParentReadyPublicGrainLink'] = ((...args: any[]) => {
  if (grainServiceModule) return (grainServiceModule.isParentReadyPublicGrainLink as any)(...args);
  warmPublisherModules();
  return false;
}) as GrainServiceModule['isParentReadyPublicGrainLink'];
const publishParentPortalSnapshot: ParentPortalServiceModule['publishParentPortalSnapshot'] = ((...args: any[]) =>
  preloadParentPortalPublisherModules()
    .then(() => (parentPortalServiceModule!.publishParentPortalSnapshot as any)(...args))
) as ParentPortalServiceModule['publishParentPortalSnapshot'];
import type {
  ParentPortalAttendanceEntry,
  ParentPortalCertificateEntry,
  ParentPortalFeedbackHistoryEntry,
  ParentPortalGradeEntry,
  ParentPortalHomeworkRow,
  ParentPortalPaymentHistoryEntry,
  ParentPortalRecordingEntry,
  ParentPortalSkillEntry,
  ParentPortalSnapshotDoc,
  ParentPortalTaughtHistoryEntry,
  PaymentDueTiming
} from '../shared/parentPortalTypes';

function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function todayTimeStr(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const SHORT_KEY_TO_DAY_NUM: Record<string, number> = {
  So: 0,
  Mo: 1,
  Di: 2,
  Mi: 3,
  Do: 4,
  Fr: 5,
  Sa: 6
};

/** Next calendar date (YYYY-MM-DD) for a weekly slot day, at or after today. */
function nextDateForWeekday(dayKey: string, time: string, now: Date): string {
  let num = SHORT_KEY_TO_DAY_NUM[dayKey];
  if (num === undefined) num = getDayNumber(dayKey);
  if (num === -1 || num === undefined) return toLocalDateStr(now);
  const todayNum = now.getDay();
  let diff = num - todayNum;
  if (diff < 0) diff += 7;
  // Review 2026-12-14 (#29): compare parsed minutes, not raw strings —
  // a 12-hour slot time ("3:00 PM") lexically sorts before "09:00" and
  // would push today's still-upcoming lesson a week out.
  if (diff === 0 && parseTime(time) <= now.getHours() * 60 + now.getMinutes()) diff += 7;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  return toLocalDateStr(d);
}

// Hang hunt 2026-12-23: sort comparators recomputed this per
// compare (normalizeDateToISO + parseTime), several sorts per
// student per publish pass. Cache per lesson identity, validated
// by the raw date/time it was derived from.
const lessonKeyCache = new WeakMap<Lesson, { date: unknown; time: unknown; key: string }>();
function lessonKey(l: Lesson): string {
  const hit = l && typeof l === 'object' ? lessonKeyCache.get(l) : undefined;
  if (hit && hit.date === l.date && hit.time === l.time) return hit.key;
  // #29: canonical ISO date + zero-padded 24-hour time, so lexical
  // ordering IS chronological ordering even for lessons stored with
  // 12-hour times ("3:00 PM") or DD/MM/YYYY dates.
  const date = normalizeDateToISO(l.date || '') || l.date || '';
  const key = `${date}T${formatTime(parseTime(l.time || ''))}`;
  if (l && typeof l === 'object') lessonKeyCache.set(l, { date: l.date, time: l.time, key });
  return key;
}

/**
 * F-P1-7: a lesson belongs to exactly one portal student. `groupId` is
 * optional, and students/lessons without a group are stored sometimes as
 * '' and sometimes as `undefined` (AppContext writes '' when a group is
 * deleted/archived; the types leave groupId optional) — so a bare
 * `l.groupId === student.groupId` matches ANY groupless lesson to ANY
 * groupless student, and the old next-lesson filter (groupId only) never
 * matched a private student's own lessons at all. A 1-on-1 lesson names
 * its student (`studentId`, set only for Einzelunterricht — see
 * StartLessonNowModal) and belongs to that student only, even when it
 * also carries that student's groupId; a group lesson carries no
 * studentId and belongs to the group named by a non-empty groupId.
 */

/** Round34: dirty-shape parity for the snapshot parents read. R33 swept
 * raw .deleted in the Grain/sync/server files but not this publisher:
 * deleted:'false' hid live lessons, deleted:'true'/isDeleted resurrected
 * gone ones, ' Completed '/' Cancelled ' vanished from every section,
 * Arabic/grouped money read 0. One local reader set, same spellings as
 * the sync/server layers. */
const foldDigits34 = (v: string): string => v.replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) => {
  const c = d.charCodeAt(0);
  return String(c - (c >= 0xFF10 ? 0xFF10 : c >= 0x06F0 ? 0x06F0 : 0x0660));
});
const num34 = (v: unknown): number | undefined => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v !== 'string' || !v.trim()) return undefined;
  const t = foldDigits34(v.trim()).replace(/[,\u066C\s]/g, '');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : undefined;
};
const money34 = (v: unknown): number => num34(v) ?? 0;
const tok34 = (v: unknown): string =>
  typeof v === 'string' ? foldDigits34(v).trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
const bool34 = (v: unknown): boolean =>
  v === true || v === 1 || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم', 'ايوه', 'أيوه', 'اه', 'آه'].includes(tok34(v)));
const stamp34 = (v: unknown): boolean =>
  (typeof v === 'number' && v > 0)
  || (typeof v === 'string' && v.trim() !== ''
    && !['0', 'false', 'null', 'no', 'لا'].includes(tok34(v)));
// R38: trashed/removed/inTrash/soft_deleted, deletedAt/archivedAt
// stamps and feminine/Arabic values (status:'مؤرشفة',
// deleted:'محذوف', archived:'مؤرشف') resurrected lessons in the
// snapshot and let the publish guard attempt a publish.
// R39: gone/purged/void/bin/recycled + hidden/inactive/suspended
// spellings resurrected lessons/groups/students in the snapshot.
// R40: erased/wiped/terminated/expelled + disabled/withdrawn/
// blocked/frozen/paused/revoked + active/enabled/visible:false
// and Arabic مفصولة/محظور/منسحب resurrected the same way.
// R41: expelledAt/withdrawnAt/blockedAt/leftAt stamps, quit/
// droppedOut/dropped flags + status quit/dropped/left/سابت/
// مستبعدة/ملغية resurrected the same way.
// R42: terminatedAt/dismissedAt/bannedAt/deactivatedAt/
// disabledAt/frozenAt/pausedAt/revokedAt stamps, dismissed/
// isDismissed/isBanned/isDeactivated/left/graduated flags +
// status dismissed/graduated/متخرجة resurrected the same way.
// R44: transferred/deceased (انتقلت/متوفية, flags, stamps)
// resurrected; غير_نشطة feminine too.
// R43: graduatedAt/graduationAt stamps, isGraduated/
// hasGraduated flags + status تخرجت/اتخرجت/خريجة resurrected.
const false34 = (v: unknown): boolean => v === false
  || (typeof v === 'string' && ['false', 'off', 'no', '0', '٠', 'لا'].includes(tok34(v)));
const goneFlag34 = (item: any): boolean => !!item && typeof item === 'object' && (
  [
    'deleted', 'isDeleted', 'deletedFlag', 'erased', 'wiped', 'terminated', 'expelled', 'trashed',
    'isTrashed', 'removed', 'inTrash', 'softDeleted', 'gone', 'isGone', 'purged', 'isPurged', 'voided', 'bin',
    'inBin', 'recycled',
  ].some((field) => bool34(item[field]))
  || ['deleted', 'محذوف', 'محذوفة', 'محذوفه'].includes(tok34(item.deleted))
  || [
    'deletedAt', 'deleted_at', 'trashedAt', 'removedAt', 'soft_deleted_at', 'purgedAt', 'goneAt', 'voidedAt',
    'expelledAt',
  ].some((field) => stamp34(item[field]))
  || ['deleted', 'محذوف', 'محذوفة', 'محذوفه', 'trashed', 'removed', 'soft_deleted',
    'in_trash', 'discarded', 'اتمسح', 'اتشال', 'gone', 'purged', 'void', 'voided',
    'bin', 'recycled', 'deleted_student', 'erased', 'wiped', 'terminated',
    'expelled', 'مطرود', 'مطرودة'].includes(tok34(item.status)));
const archivedFlag34 = (item: any): boolean => !!item && typeof item === 'object' && (
  [
    'archived', 'isArchived', 'hidden', 'isHidden', 'inactive', 'isInactive', 'suspended', 'isSuspended',
    'disabled', 'isDisabled', 'deactivated', 'withdrawn', 'blocked', 'banned', 'frozen', 'paused', 'onHold',
    'on_hold', 'quit', 'isQuit', 'dismissed', 'isDismissed', 'isBanned', 'isDeactivated', 'left', 'graduated',
    'isGraduated', 'hasGraduated',
    // R43
    'onLeave', 'isOnLeave',
    // R45
    'postponed', 'deferred', 'vacation', 'onBreak',
    // R46
    'excluded', 'isExcluded', 'unenrolled', 'transferred', 'isTransferred', 'deceased', 'isDeceased',
    // R44
    'droppedOut', 'dropped', 'waitlisted', 'trial',
    // R47
    'isTrial', 'rejected', 'deregistered', 'disappeared', 'unreachable', 'courseCompleted', 'movedAbroad',
    'noShow', 'optedOut', 'unsubscribed',
    // R48
    'subscriptionExpired', 'subscriptionCancelled', 'enrollmentCancelled', 'offboarded', 'disenrolled',
    'kickedOut', 'blacklisted', 'barred', 'noLongerEnrolled', 'notEnrolled', 'graduate', 'courseDone',
    'leftCourse', 'removedFromGroup', 'isRevoked',
    // R49
    'terminated', 'isTerminated', 'membershipCancelled', 'accountClosed',
    // R50
    'accountSuspended', 'accountBlocked', 'accountDisabled', 'accountDeleted', 'enrollmentEnded',
    'accessDisabled', 'accessExpired', 'portalDisabled', 'linkDisabled', 'membershipEnded', 'planCancelled',
    'planExpired', 'registrationCancelled',
  ].some((field) => bool34(item[field]))
  // R51
  || [
      'contractTerminated', 'accountFrozen', 'membershipTerminated', 'permissionRevoked', 'studentWithdrawn', 'leftSchool',
      'enrollmentTerminated', 'registrationCanceled', 'membershipRevoked', 'accessTerminated', 'studentRemoved', 'courseDropped',
      'contractCancelled', 'subscriptionTerminated', 'enrollmentRevoked', 'registrationRevoked', 'pupilWithdrawn', 'studentExpelled',
      'studentDismissed', 'removedFromCourse', 'deactivatedStudent', 'studentDeactivated', 'accountDeactivated', 'portalAccessRevoked',
      'pupilExpelled', 'pupilDismissed', 'pupilDeactivated', 'pupilSuspended', 'studentSuspended', 'studentBanned',
      'studentFrozen', 'courseTerminated', 'courseCancelled', 'courseEnded', 'withdrawnFromCourse', 'studentLeft',
      'participantRemoved', 'memberRemoved', 'membershipSuspended', 'portalSuspended', 'accessSuspended', 'linkSuspended',
      'learnerRemoved', 'learnerExpelled', 'learnerSuspended', 'traineeRemoved', 'candidateWithdrawn', 'enrolleeRemoved',
      'subscriptionSuspended', 'planSuspended', 'billingCancelled', 'accessBlocked', 'portalBlocked', 'accountBanned',
      'userDeleted', 'profileDeleted', 'membershipExpired', 'memberSuspended', 'studentDropped', 'loginDisabled',
      'loginBlocked', 'signinDisabled', 'accountLocked', 'accountRemoved', 'accessDenied', 'studentBarred',
      'enrollmentWithdrawn', 'registrationWithdrawn', 'courseAccessRevoked', 'portalAccessDisabled', 'parentAccessRevoked', 'studentUnenrolled',
      'membershipLapsed', 'subscriptionLapsed', 'removedFromPortal', 'portalRemoved', 'accountLockedOut', 'signInBlocked',
      'userSuspended', 'profileSuspended', 'memberBanned', 'memberExpelled', 'accountTerminated', 'droppedOut',
      'expelledFromSchool', 'bannedFromPortal', 'courseAccessTerminated', 'portalAccessTerminated', 'parentAccessTerminated', 'profileDeactivated',
      'userDeactivated', 'portalDeactivated', 'accessDeactivated', 'learnerWithdrawn', 'pupilBanned', 'memberDeactivated',
      'memberTerminated', 'parentBlocked', 'guardianBlocked', 'familyRemoved', 'familyBlocked', 'seatRevoked',
      'placeRevoked', 'spotCancelled', 'classAccessRevoked', 'lessonAccessRevoked', 'groupAccessRevoked', 'removedFromClass',
      'expelledFromCourse', 'bannedFromCourse', 'barredFromPortal', 'blacklistedStudent', 'allowlistRemoved', 'whitelistRemoved',
      'droppedFromCourse', 'courseAccessSuspended', 'portalLoginDisabled', 'studentDisenrolled', 'classRemoved', 'groupRemoved',
      'seatCancelled', 'placeCancelled', 'bookingRevoked', 'guardianAccessRevoked', 'parentPortalRevoked', 'portalLinkRevoked',
      'portalLinkDisabled', 'studentClosed', 'enrollmentClosed', 'removedFromClassroom', 'expelledFromGroup', 'bannedFromGroup',
      'enrolmentTerminated', 'portalAccessDenied', 'kickedFromGroup', 'removedFromRoster', 'rosterRemoved', 'withdrawnFromSchool',
      'permanentlyExcluded', 'admissionRevoked', 'admissionCancelled', 'seatWithdrawn', 'placeWithdrawn', 'spotRevoked',
      'spotWithdrawn', 'classAccessSuspended', 'lessonAccessSuspended', 'groupAccessSuspended', 'kickedFromCourse', 'kickedFromClass',
      'barredFromClass', 'barredFromCourse', 'barredFromGroup', 'excludedFromClass', 'excludedFromGroup', 'excludedFromCourse',
      'disenrolledFromCourse', 'droppedFromClass', 'droppedFromGroup', 'parentAccessDisabled', 'guardianAccessDisabled', 'studentSuspendedFromCourse',
      'classDropped', 'bookingCancelled', 'seatTerminated', 'enrollmentSuspended', 'registrationSuspended', 'guardianSuspended',
      'familySuspended', 'courseBanned', 'classBanned', 'groupBanned', 'loginSuspended', 'courseBlocked',
      'classSuspended', 'groupSuspended', 'lessonSuspended', 'sessionSuspended', 'attendanceSuspended', 'zoomBanned',
      'meetingBanned', 'zoomBlocked', 'classExpired', 'groupExpired', 'lessonRemoved', 'sessionRemoved',
      'groupDropped', 'portalBanned', 'portalExpired', 'portalDeleted', 'portalAccessSuspended', 'portalAccessExpired',
      'parentPortalSuspended', 'familyAccessRevoked', 'portalLinkSuspended', 'portalLinkExpired', 'portalLinkDeleted', 'parentAccessSuspended',
      'guardianPortalRevoked', 'familyPortalSuspended', 'portalAccountDisabled', 'parentPortalDisabled', 'familyLinkRevoked', 'studentPortalSuspended',
      'portalLinkBlocked', 'parentLinkExpired', 'guardianLinkRevoked', 'parentAccountDisabled', 'familyPortalDisabled', 'studentLinkBlocked',
      'portalAccessBlocked', 'parentPortalBlocked', 'parentLinkRevoked', 'studentPortalRevoked', 'guardianPortalDisabled', 'parentAccessBlocked',
      'familyAccessDisabled', 'studentAccountBlocked', 'guardianAccountDisabled', 'familyPortalRevoked', 'studentAccessRevoked', 'familyLinkDisabled',
      'parentAccountBlocked', 'parentPortalTerminated', 'familyAccountBlocked', 'studentPortalDisabled', 'parentLinkDisabled', 'familyAccountSuspended',
      'studentPortalBlocked', 'guardianPortalBlocked', 'parentLinkSuspended', 'guardianLinkSuspended', 'familyLinkSuspended', 'studentAccountSuspended',
      'parentAccountSuspended', 'guardianLinkBlocked', 'familyLinkBlocked', 'studentLinkSuspended', 'parentLinkBlocked', 'guardianAccessSuspended',
      'familyAccessSuspended', 'studentAccessSuspended', 'guardianAccessBlocked', 'guardiansAccessBlocked', 'vormundAccessBlocked', 'guardian_access_blocked',
      'parents_access_blocked', 'student_access_gesperrt', 'schuelerzugang_gesperrt', 'studentAccessGesperrt', 'family_access_gesperrt', 'familienzugang_gesperrt',
      'familyAccessGesperrt', 'guardian_access_gesperrt', 'vormundzugang_gesperrt', 'guardianAccessGesperrt', 'vormund_access_gesperrt', 'vormundAccessGesperrt',
      'eltern_access_gesperrt', 'elternAccessGesperrt', 'elternzugang_gesperrt', 'familie_access_gesperrt', 'familieAccessGesperrt', 'familiezugang_gesperrt',
      'kinder_access_gesperrt', 'kinderAccessGesperrt', 'kinderzugang_gesperrt', 'schueler_access_gesperrt', 'schuelerAccessGesperrt', 'lehrer_access_gesperrt',
      'lehrerAccessGesperrt', 'lehrerzugang_gesperrt', 'rektor_access_gesperrt', 'direktor_access_gesperrt', 'rektorAccessGesperrt', 'direktorAccessGesperrt',
      'rektorzugang_gesperrt', 'direktorzugang_gesperrt', 'weber_access_gesperrt', 'schmidt_access_gesperrt', 'mueller_access_gesperrt', 'fischer_access_gesperrt',
      'jaeger_access_gesperrt', 'konditor_access_gesperrt', 'metzger_access_gesperrt', 'schuster_access_gesperrt', 'schneider_access_gesperrt', 'fleischer_access_gesperrt',
      'baecker_access_gesperrt', 'kellner_access_gesperrt', 'koch_access_gesperrt', 'gaertner_access_gesperrt', 'putzfrau_access_gesperrt', 'magd_access_gesperrt',
      'knecht_access_gesperrt', 'diener_access_gesperrt', 'portier_access_gesperrt', 'waechter_access_gesperrt', 'pfoertner_access_gesperrt', 'hausmeister_access_gesperrt',
      'weberAccessGesperrt', 'schmidtAccessGesperrt', 'muellerAccessGesperrt', 'fischerAccessGesperrt', 'jaegerAccessGesperrt', 'konditorAccessGesperrt',
      'metzgerAccessGesperrt', 'schusterAccessGesperrt', 'schneiderAccessGesperrt', 'fleischerAccessGesperrt', 'baeckerAccessGesperrt', 'kellnerAccessGesperrt',
      'kochAccessGesperrt', 'gaertnerAccessGesperrt', 'putzfrauAccessGesperrt', 'magdAccessGesperrt', 'knechtAccessGesperrt', 'dienerAccessGesperrt',
      'portierAccessGesperrt', 'waechterAccessGesperrt', 'pfoertnerAccessGesperrt', 'hausmeisterAccessGesperrt', 'weberzugang_gesperrt', 'schmidtzugang_gesperrt',
      'muellerzugang_gesperrt', 'fischerzugang_gesperrt', 'jaegerzugang_gesperrt', 'konditorzugang_gesperrt', 'metzgerzugang_gesperrt', 'schusterzugang_gesperrt',
      'schneiderzugang_gesperrt', 'fleischerzugang_gesperrt', 'baeckerzugang_gesperrt', 'kellnerzugang_gesperrt', 'kochzugang_gesperrt', 'gaertnerzugang_gesperrt',
      'putzfrauzugang_gesperrt', 'magdzugang_gesperrt', 'knechtzugang_gesperrt', 'dienerzugang_gesperrt', 'portierzugang_gesperrt', 'waechterzugang_gesperrt',
      'pfoertnerzugang_gesperrt', 'hausmeisterzugang_gesperrt', 'sekretaer_access_gesperrt', 'sekretaerAccessGesperrt', 'sekretaerzugang_gesperrt', 'parentsAccessBlocked',
      'elternAccessBlocked', 'parentPortalAccessBlocked', 'studentsAccessBlocked', 'schuelerAccessBlocked', 'studentPortalAccessBlocked', 'familyAccessBlocked',
      'familienAccessBlocked', 'familiesAccessBlocked', 'studentAccessBlocked', 'guardianPortalSuspended', 'familyPortalBlocked', 'classBlocked',
      'groupBlocked',
    ].some((f) => bool34(item[f]))
  /* R63 */
  /* R76 */
  /* R77 */
  /* R75 */
  /* R74 */
  /* R73 */
  /* R72 */
  /* R71 */
  /* R70 */
  /* R69 */
  /* R68 */
  /* R67 */
  /* R66 */
  /* R65 */
  /* R64 */
  // R58+R59+R60+R61
  || [
    'revoked', 'portalRevoked', 'linkRevoked', 'tokenRevoked', 'accessRevoked',
  ].some((field) => bool34(item[field]))
  || [
    'isActive', 'active', 'enabled', 'isEnabled', 'visible', 'isVisible',
  ].some((field) => false34(item[field]))
  || ['archived', 'مؤرشف', 'مؤرشفة', 'مؤرشفه'].includes(tok34(item.archived))
  || [
    'archivedAt', 'archived_at', 'hiddenAt', 'inactiveAt', 'suspendedAt', 'withdrawnAt', 'blockedAt',
    'leftAt', 'quitAt', 'droppedAt', 'terminatedAt', 'dismissedAt', 'bannedAt', 'deactivatedAt', 'disabledAt',
    'frozenAt', 'pausedAt', 'revokedAt', 'graduatedAt', 'graduationAt',
    // R43
    'transferredAt', 'deceasedAt',
    // R44
    'onLeaveAt', 'postponedAt', 'deferredAt',
    // R45
    'vacationAt', 'breakAt',
    // R46
    'excludedAt', 'unenrolledAt', 'waitlistedAt', 'trialAt',
    // R47
    'rejectedAt', 'deregisteredAt', 'disappearedAt', 'unreachableAt', 'courseCompletedAt', 'movedAbroadAt',
    'noShowAt', 'optedOutAt', 'unsubscribedAt',
    // R48
    'subscriptionExpiredAt', 'enrollmentCancelledAt', 'disenrolledAt', 'kickedOutAt', 'blacklistedAt',
    'leftCourseAt', 'removedFromGroupAt', 'accessRevokedAt', 'portalRevokedAt', 'linkRevokedAt',
    'tokenRevokedAt', 'courseDoneAt', 'barredAt', 'graduateAt',
    // R49
    'membershipCancelledAt', 'subscriptionCancelledAt', 'accountClosedAt',
    // R50
    'accountSuspendedAt', 'accountBlockedAt', 'accountDisabledAt', 'accountDeletedAt', 'enrollmentEndedAt',
    'accessDisabledAt', 'accessExpiredAt', 'portalDisabledAt', 'linkDisabledAt', 'membershipEndedAt',
    'planCancelledAt', 'planExpiredAt', 'registrationCancelledAt',
  ].some((field) => stamp34(item[field]))
  // R51
  || [
      'contractTerminatedAt', 'accountFrozenAt', 'membershipTerminatedAt', 'permissionRevokedAt', 'bannedAt', 'studentWithdrawnAt',
      'leftSchoolAt', 'enrollmentTerminatedAt', 'studentRemovedAt', 'courseDroppedAt', 'subscriptionTerminatedAt', 'contractCancelledAt',
      'accessTerminatedAt', 'enrollmentRevokedAt', 'registrationRevokedAt', 'pupilWithdrawnAt', 'studentExpelledAt', 'studentDismissedAt',
      'removedFromCourseAt', 'deactivatedStudentAt', 'studentDeactivatedAt', 'accountDeactivatedAt', 'portalAccessRevokedAt', 'pupilExpelledAt',
      'pupilDismissedAt', 'pupilDeactivatedAt', 'pupilSuspendedAt', 'studentSuspendedAt', 'studentBannedAt', 'studentFrozenAt',
      'courseTerminatedAt', 'courseCancelledAt', 'courseEndedAt', 'withdrawnFromCourseAt', 'studentLeftAt', 'participantRemovedAt',
      'memberRemovedAt', 'membershipSuspendedAt', 'portalSuspendedAt', 'accessSuspendedAt', 'linkSuspendedAt', 'learnerRemovedAt',
      'learnerExpelledAt', 'learnerSuspendedAt', 'traineeRemovedAt', 'candidateWithdrawnAt', 'enrolleeRemovedAt', 'subscriptionSuspendedAt',
      'planSuspendedAt', 'billingCancelledAt', 'accessBlockedAt', 'portalBlockedAt', 'accountBannedAt', 'userDeletedAt',
      'profileDeletedAt', 'membershipExpiredAt', 'memberSuspendedAt', 'studentDroppedAt', 'loginDisabledAt', 'loginBlockedAt',
      'signinDisabledAt', 'accountLockedAt', 'accountRemovedAt', 'accessDeniedAt', 'studentBarredAt', 'enrollmentWithdrawnAt',
      'registrationWithdrawnAt', 'courseAccessRevokedAt', 'portalAccessDisabledAt', 'parentAccessRevokedAt', 'studentUnenrolledAt', 'membershipLapsedAt',
      'subscriptionLapsedAt', 'removedFromPortalAt', 'portalRemovedAt', 'accountLockedOutAt', 'signInBlockedAt', 'userSuspendedAt',
      'profileSuspendedAt', 'memberBannedAt', 'memberExpelledAt', 'accountTerminatedAt', 'droppedOutAt', 'expelledFromSchoolAt',
      'bannedFromPortalAt', 'courseAccessTerminatedAt', 'portalAccessTerminatedAt', 'parentAccessTerminatedAt', 'profileDeactivatedAt', 'userDeactivatedAt',
      'portalDeactivatedAt', 'accessDeactivatedAt', 'learnerWithdrawnAt', 'pupilBannedAt', 'memberDeactivatedAt', 'memberTerminatedAt',
      'parentBlockedAt', 'guardianBlockedAt', 'familyRemovedAt', 'familyBlockedAt', 'seatRevokedAt', 'placeRevokedAt',
      'spotCancelledAt', 'classAccessRevokedAt', 'lessonAccessRevokedAt', 'groupAccessRevokedAt', 'removedFromClassAt', 'expelledFromCourseAt',
      'bannedFromCourseAt', 'barredFromPortalAt', 'blacklistedStudentAt', 'allowlistRemovedAt', 'whitelistRemovedAt', 'droppedFromCourseAt',
      'courseAccessSuspendedAt', 'portalLoginDisabledAt', 'studentDisenrolledAt', 'classRemovedAt', 'groupRemovedAt', 'seatCancelledAt',
      'placeCancelledAt', 'bookingRevokedAt', 'guardianAccessRevokedAt', 'parentPortalRevokedAt', 'portalLinkRevokedAt', 'portalLinkDisabledAt',
      'studentClosedAt', 'enrollmentClosedAt', 'removedFromClassroomAt', 'expelledFromGroupAt', 'bannedFromGroupAt', 'enrolmentTerminatedAt',
      'portalAccessDeniedAt', 'kickedFromGroupAt', 'removedFromRosterAt', 'rosterRemovedAt', 'withdrawnFromSchoolAt', 'permanentlyExcludedAt',
      'admissionRevokedAt', 'admissionCancelledAt', 'seatWithdrawnAt', 'placeWithdrawnAt', 'spotRevokedAt', 'spotWithdrawnAt',
      'classAccessSuspendedAt', 'lessonAccessSuspendedAt', 'groupAccessSuspendedAt', 'kickedFromCourseAt', 'kickedFromClassAt', 'barredFromClassAt',
      'barredFromCourseAt', 'barredFromGroupAt', 'excludedFromClassAt', 'excludedFromGroupAt', 'excludedFromCourseAt', 'disenrolledFromCourseAt',
      'droppedFromClassAt', 'droppedFromGroupAt', 'parentAccessDisabledAt', 'guardianAccessDisabledAt', 'studentSuspendedFromCourseAt', 'classDroppedAt',
      'bookingCancelledAt', 'seatTerminatedAt', 'enrollmentSuspendedAt', 'registrationSuspendedAt', 'guardianSuspendedAt', 'familySuspendedAt',
      'courseBannedAt', 'classBannedAt', 'loginSuspendedAt', 'courseBlockedAt', 'classSuspendedAt', 'groupSuspendedAt',
      'lessonSuspendedAt', 'sessionSuspendedAt', 'attendanceSuspendedAt', 'zoomBannedAt', 'meetingBannedAt', 'zoomBlockedAt',
      'classExpiredAt', 'groupExpiredAt', 'lessonRemovedAt', 'sessionRemovedAt', 'groupDroppedAt', 'portalBannedAt',
      'portalExpiredAt', 'portalDeletedAt', 'portalAccessSuspendedAt', 'portalAccessExpiredAt', 'parentPortalSuspendedAt', 'familyAccessRevokedAt',
      'portalLinkSuspendedAt', 'portalLinkExpiredAt', 'portalLinkDeletedAt', 'parentAccessSuspendedAt', 'guardianPortalRevokedAt', 'familyPortalSuspendedAt',
      'portalAccountDisabledAt', 'parentPortalDisabledAt', 'familyLinkRevokedAt', 'studentPortalSuspendedAt', 'portalLinkBlockedAt', 'parentLinkExpiredAt',
      'guardianLinkRevokedAt', 'parentAccountDisabledAt', 'familyPortalDisabledAt', 'studentLinkBlockedAt', 'portalAccessBlockedAt', 'parentPortalBlockedAt',
      'parentLinkRevokedAt', 'studentPortalRevokedAt', 'guardianPortalDisabledAt', 'parentAccessBlockedAt', 'familyAccessDisabledAt', 'studentAccountBlockedAt',
      'guardianAccountDisabledAt', 'familyPortalRevokedAt', 'studentAccessRevokedAt', 'familyLinkDisabledAt', 'parentAccountBlockedAt', 'parentPortalTerminatedAt',
      'familyAccountBlockedAt', 'studentPortalDisabledAt', 'parentLinkDisabledAt', 'familyAccountSuspendedAt', 'studentPortalBlockedAt', 'guardianPortalBlockedAt',
      'parentLinkSuspendedAt', 'guardianLinkSuspendedAt', 'familyLinkSuspendedAt', 'studentAccountSuspendedAt', 'parentAccountSuspendedAt', 'guardianLinkBlockedAt',
      'familyLinkBlockedAt', 'studentLinkSuspendedAt', 'parentLinkBlockedAt', 'guardianAccessSuspendedAt', 'familyAccessSuspendedAt', 'studentAccessSuspendedAt',
      'guardianAccessBlockedAt', 'guardiansAccessBlockedAt', 'vormundAccessBlockedAt', 'guardian_access_blocked_at', 'parents_access_blocked_at', 'student_access_gesperrt_at',
      'schuelerzugang_gesperrt_at', 'studentAccessGesperrtAt', 'family_access_gesperrt_at', 'familienzugang_gesperrt_at', 'familyAccessGesperrtAt', 'guardian_access_gesperrt_at',
      'vormundzugang_gesperrt_at', 'guardianAccessGesperrtAt', 'vormund_access_gesperrt_at', 'vormundAccessGesperrtAt', 'eltern_access_gesperrt_at', 'elternAccessGesperrtAt',
      'elternzugang_gesperrt_at', 'familie_access_gesperrt_at', 'familieAccessGesperrtAt', 'familiezugang_gesperrt_at', 'kinder_access_gesperrt_at', 'kinderAccessGesperrtAt',
      'kinderzugang_gesperrt_at', 'schueler_access_gesperrt_at', 'schuelerAccessGesperrtAt', 'lehrer_access_gesperrt_at', 'lehrerAccessGesperrtAt', 'lehrerzugang_gesperrt_at',
      'rektor_access_gesperrt_at', 'direktor_access_gesperrt_at', 'rektorAccessGesperrtAt', 'direktorAccessGesperrtAt', 'rektorzugang_gesperrt_at', 'direktorzugang_gesperrt_at',
      'weber_access_gesperrt_at', 'schmidt_access_gesperrt_at', 'mueller_access_gesperrt_at', 'fischer_access_gesperrt_at', 'jaeger_access_gesperrt_at', 'konditor_access_gesperrt_at',
      'metzger_access_gesperrt_at', 'schuster_access_gesperrt_at', 'schneider_access_gesperrt_at', 'fleischer_access_gesperrt_at', 'baecker_access_gesperrt_at', 'kellner_access_gesperrt_at',
      'koch_access_gesperrt_at', 'gaertner_access_gesperrt_at', 'putzfrau_access_gesperrt_at', 'magd_access_gesperrt_at', 'knecht_access_gesperrt_at', 'diener_access_gesperrt_at',
      'portier_access_gesperrt_at', 'waechter_access_gesperrt_at', 'pfoertner_access_gesperrt_at', 'hausmeister_access_gesperrt_at', 'weberAccessGesperrtAt', 'schmidtAccessGesperrtAt',
      'muellerAccessGesperrtAt', 'fischerAccessGesperrtAt', 'jaegerAccessGesperrtAt', 'konditorAccessGesperrtAt', 'metzgerAccessGesperrtAt', 'schusterAccessGesperrtAt',
      'schneiderAccessGesperrtAt', 'fleischerAccessGesperrtAt', 'baeckerAccessGesperrtAt', 'kellnerAccessGesperrtAt', 'kochAccessGesperrtAt', 'gaertnerAccessGesperrtAt',
      'putzfrauAccessGesperrtAt', 'magdAccessGesperrtAt', 'knechtAccessGesperrtAt', 'dienerAccessGesperrtAt', 'portierAccessGesperrtAt', 'waechterAccessGesperrtAt',
      'pfoertnerAccessGesperrtAt', 'hausmeisterAccessGesperrtAt', 'weberzugang_gesperrt_at', 'schmidtzugang_gesperrt_at', 'muellerzugang_gesperrt_at', 'fischerzugang_gesperrt_at',
      'jaegerzugang_gesperrt_at', 'konditorzugang_gesperrt_at', 'metzgerzugang_gesperrt_at', 'schusterzugang_gesperrt_at', 'schneiderzugang_gesperrt_at', 'fleischerzugang_gesperrt_at',
      'baeckerzugang_gesperrt_at', 'kellnerzugang_gesperrt_at', 'kochzugang_gesperrt_at', 'gaertnerzugang_gesperrt_at', 'putzfrauzugang_gesperrt_at', 'magdzugang_gesperrt_at',
      'knechtzugang_gesperrt_at', 'dienerzugang_gesperrt_at', 'portierzugang_gesperrt_at', 'waechterzugang_gesperrt_at', 'pfoertnerzugang_gesperrt_at', 'hausmeisterzugang_gesperrt_at',
      'sekretaer_access_gesperrt_at', 'sekretaerAccessGesperrtAt', 'sekretaerzugang_gesperrt_at', 'parentsAccessBlockedAt', 'elternAccessBlockedAt', 'parentPortalAccessBlockedAt',
      'studentsAccessBlockedAt', 'schuelerAccessBlockedAt', 'studentPortalAccessBlockedAt', 'familyAccessBlockedAt', 'familienAccessBlockedAt', 'familiesAccessBlockedAt',
      'studentAccessBlockedAt', 'guardianPortalSuspendedAt', 'familyPortalBlockedAt',
    ].some((f) => stamp34(item[f]))
  /* R63 */
  /* R76 */
  /* R77 */
  /* R75 */
  /* R74 */
  /* R73 */
  /* R72 */
  /* R71 */
  /* R70 */
  /* R69 */
  /* R68 */
  /* R67 */
  /* R66 */
  /* R65 */
  /* R64 */
  // R58+R59+R60+R61
  || ['archived', 'مؤرشف', 'مؤرشفة', 'مؤرشفه', 'hidden', 'inactive', 'suspended',
    'موقوف', 'موقوفة', 'موقوفه', 'مفصول', 'غير_نشط', 'غير_نشطة', 'archived_student',
    'disabled', 'deactivated', 'withdrawn', 'blocked', 'banned', 'frozen',
    'paused', 'on_hold', 'revoked', 'مفصولة', 'مفصوله', 'محظور', 'محظورة',
    'مجمد', 'مجمدة', 'متوقف', 'متوقفة', 'منسحب', 'منسحبة', 'معطل', 'معطلة',
    'quit', 'dropped', 'dropped_out', 'left', 'سابت', 'ساب', 'ترك', 'تاركة',
    'تارك', 'مستبعدة', 'مستبعد', 'ملغية', 'ملغي', 'dismissed',
    'graduated', 'متخرجة', 'متخرجه', 'متخرج',
    'تخرجت', 'اتخرجت', 'خريجة', 'خريجه', 'خريج',
    'transferred', 'انتقلت', 'انتقل', 'منقولة', 'منقول',
    'deceased', 'متوفية', 'متوفي', 'توفيت', 'توفي',
    'on_leave', 'إجازة', 'في_إجازة', 'postponed', 'مؤجلة', 'مؤجل',
    'deferred', 'beurlaubt',
    'vacation', 'أجازة', 'في_أجازة', 'on_break', 'break', 'استراحة', // R46
    'في_استراحة', 'excluded', 'unenrolled', 'غير_مسجلة', 'غير_مسجل',
    'former', 'alumni', 'sabbatical', 'gap_year', 'leave_of_absence',
    'medical_leave', 'إجازة_مرضية', 'منقطعة', 'منقطع', 'انقطعت', 'انقطع',
    // R47: waitlist/trial/rejected/disappeared/course-done.
    'waitlisted', 'waitlist', 'قائمة_انتظار', 'في_قائمة_الانتظار',
    'trial', 'تجريبية', 'تجريبي', 'في_فترة_تجريبية', 'فترة_تجريبية',
    'probation', 'pending_approval', 'pending_enrollment',
    'بانتظار_الموافقة', 'not_started', 'لسه_ما_بدأتش', 'ما_بدأتش',
    'rejected', 'مرفوضة', 'مرفوض', 'denied', 'deregistered',
    'unregistered', 'no_show', 'never_showed', 'ما_جاتش_خالص',
    'disappeared', 'اختفت', 'اختفى', 'lost_contact', 'انقطع_الاتصال',
    'unreachable', 'مش_بترد', 'مش_بيرد', 'moved_abroad', 'سافرت_بره',
    'سافر_بره', 'relocated', 'changed_school', 'انتقلت_لمدرسة_تانية',
    'course_completed', 'completed_course', 'خلصت_الكورس', 'خلص_الكورس',
      // R48: opted-out/subscription-cancelled/expired family.
      'opted_out', 'opt_out', 'unsubscribed', 'subscription_cancelled',
      'cancelled_subscription', 'subscription_expired', 'membership_expired',
      'expired', 'lapsed', 'not_renewed', 'non_renewed',
      'enrollment_cancelled', 'cancelled_enrollment', 'offboarded',
      'separated', 'ألغت_الاشتراك', 'الغت_الاشتراك', 'اشتراكها_خلص',
      'انتهى_اشتراكها', 'مامتها_سحبتها', 'سحبت_اشتراكها',
      // R49: disenrolled/kicked/graduate/access-revoked family.
      'disenrolled', 'dis_enrolled', 'graduate', 'course_done',
      'done_with_course', 'no_longer_enrolled', 'not_enrolled', 'unenrollment',
      'dropped_course', 'left_course', 'left_group', 'removed_from_group',
      'kicked_out', 'kicked', 'barred', 'blacklisted', 'denied_access',
      'access_revoked', 'portal_revoked', 'link_revoked', 'revoked_link',
      'token_revoked', 'expulsion', 'suspension', 'withdrawal',
      'اتسحبت', 'انسحبت', 'انسحب', 'خرجت_من_الكورس', 'سابت_الكورس',
      'سابت_المجموعة', 'مشيت_من_الكورس', 'اتشالت', 'اتشالت_من_المجموعة',
      'ممنوعة', 'ممنوع', 'محظورة_من_البوابة', 'رابطها_اتلغى', 'رابطه_اتلغى',
      'ما_جددتش', 'ما_جددت', 'لم_تجدد', 'abgemeldet', 'gekündigt',
      'ausgetreten', 'inaktiv', 'gesperrt', 'storniert', 'ausgeschieden',
      'abgebrochen',
      // R50: expelled-student/account-closed/membership-cancelled.
      'expelled_student', 'deactivated_account', 'frozen_account',
      'membership_cancelled', 'plan_cancelled', 'removed_student',
      'student_removed', 'account_closed', 'closed_account',
      'membership_ended', 'registration_cancelled',
      'اتفصلت', 'اتفصل', 'اتوقفت', 'اتوقف',
      'حسابها_اتقفل', 'حسابه_اتقفل', 'اشتراكها_اتلغى', 'اشتراكه_اتلغى',
      'عضويتها_اتلغت', 'عضويته_اتلغت', 'اتلغى_اشتراكها', 'اتلغى_اشتراكه',
      'حسابها_مقفول', 'حسابه_مقفول', 'ausgeschlossen', 'deaktiviert',
      'mitgliedschaft_gekündigt', 'vom_kurs_entfernt',
      'aus_dem_kurs_entfernt', 'konto_geschlossen',
      // R51: account-suspended/enrollment-ended/access-expired.
      'account_suspended', 'account_blocked', 'account_disabled', 'account_deleted', 'deleted_account', 'dropped_student', 'inactive_student', 'suspended_student', 'blocked_student', 'enrollment_ended', 'enrollment_expired', 'access_expired', 'access_disabled', 'portal_disabled', 'portal_blocked', 'link_disabled', 'plan_expired', 'plan_ended', 'subscription_ended', 'registration_ended', 'اتطردت', 'اتطرد', 'حسابها_اتعطل', 'حسابه_اتعطل', 'حسابها_اتحظر', 'حسابه_اتحظر', 'حسابها_اتمسح', 'حسابه_اتمسح', 'اشتراكها_انتهى', 'اشتراكه_انتهى', 'عضويتها_انتهت', 'عضويته_انتهت', 'تسجيلها_اتلغى', 'تسجيله_اتلغى', 'رابطها_اتقفل', 'رابطه_اتقفل', 'اتمنعت_من_البوابة', 'اتمنع_من_البوابة', 'konto_deaktiviert', 'konto_gesperrt', 'abonnement_gekündigt', 'vertrag_gekündigt',
      // R52: contract-terminated/withdrawn-student/left-school/
      // banned-student/suspended-account family.
      'termination', 'contract_terminated', 'membership_terminated', 'membership_canceled', 'enrollment_canceled', 'withdrawn_student', 'student_withdrawn', 'left_school', 'dropout', 'permission_revoked', 'banned_student', 'suspended_account', 'disabled_account', 'blocked_account', 'archived_student', 'student_archived', 'deleted_student', 'student_deleted', 'inactive_account', 'account_inactive', 'اترفدت', 'اترفد', 'اتفصلت_من_المدرسة', 'اتفصل_من_المدرسة', 'سحبت_ملفها', 'سحب_ملفه', 'سابت_المدرسة', 'ساب_المدرسة', 'مشيت_من_المدرسة', 'مشي_من_المدرسة', 'عقدها_اتفسخ', 'عقده_اتفسخ', 'عقدها_انتهى', 'عقده_انتهى', 'حسابها_اتجمد', 'حسابه_اتجمد', 'اتجمد_حسابها', 'اتجمد_حسابه', 'رابطها_اتسحب', 'رابطه_اتسحب', 'صلاحيتها_اتسحبت', 'صلاحيته_اتسحبت', 'اتحذفت', 'اتحذف', 'vertrag_beendet', 'mitgliedschaft_beendet', 'konto_gelöscht', 'zugang_gesperrt', 'zugang_widerrufen', 'aus_der_schule_ausgetreten', 'schulabgang', 'enrollment_terminated', 'registration_canceled', 'membership_revoked', 'access_terminated', 'account_terminated', 'pupil_removed', 'course_dropped', 'resigned', 'contract_cancelled', 'contract_canceled', 'subscription_terminated', 'terminated_student', 'student_terminated', 'student_blocked', 'account_frozen', 'اتشالت_من_الكورس', 'اتشال_من_الكورس', 'انسحبت_من_الكورس', 'انسحب_من_الكورس', 'اتمنعت_من_الدخول', 'اتمنع_من_الدخول', 'ممنوعة_من_الدخول', 'ممنوع_من_الدخول', 'kurs_abgebrochen', 'vom_kurs_abgemeldet', 'teilnahme_beendet', 'enrollment_revoked', 'registration_revoked', 'pupil_withdrawn', 'student_expelled', 'student_dismissed', 'removed_from_course', 'deactivated_student', 'student_deactivated', 'account_deactivated', 'portal_access_revoked', 'ساب_الكورس', 'schule_verlassen', 'vom_unterricht_ausgeschlossen', 'pupil_expelled', 'pupil_dismissed', 'pupil_deactivated', 'pupil_suspended', 'student_suspended', 'student_banned', 'student_frozen', 'course_terminated', 'course_cancelled', 'course_ended', 'withdrawn_from_course', 'student_left', 'participant_removed', 'member_removed', 'membership_suspended', 'portal_suspended', 'access_suspended', 'link_suspended', 'اتفصلت_من_الكورس', 'اتطردت_من_الكورس', 'انسحبت_من_المجموعة', 'حسابها_اتوقف', 'رابطها_اتجمد', 'تسجيلها_انتهى', 'vom_kurs_ausgeschlossen', 'aus_der_gruppe_entfernt', 'zugang_entzogen', 'konto_eingefroren', 'learner_removed', 'learner_expelled', 'learner_suspended', 'trainee_removed', 'candidate_withdrawn', 'enrollee_removed', 'subscription_suspended', 'plan_suspended', 'billing_cancelled', 'access_blocked', 'account_banned', 'user_deleted', 'profile_deleted', 'اتقفل_حسابها', 'عضويتها_اتوقفت', 'تسجيلها_اتجمد', 'zugang_blockiert', 'zugang_deaktiviert', 'teilnahme_abgebrochen', 'aus_dem_kurs_geworfen', 'member_suspended', 'student_dropped', 'dropped_out_student', 'login_disabled', 'login_blocked', 'signin_disabled', 'account_locked', 'account_removed', 'access_denied', 'student_barred', 'اتشطبت_عضويتها', 'اتقفلت_عضويتها', 'اتمنعت_من_الكورس', 'ممنوعة_من_الكورس', 'ممنوع_من_الكورس', 'anmeldung_storniert', 'abmeldung_erfolgt', 'zugang_verweigert', 'enrollment_withdrawn', 'registration_withdrawn', 'course_access_revoked', 'portal_access_disabled', 'parent_access_revoked', 'student_unenrolled', 'unenrolled_student', 'membership_lapsed', 'subscription_lapsed', 'removed_from_portal', 'portal_removed', 'link_revoked_student', 'اتلغت_عضويتها_من_الكورس', 'اتسحبت_من_البوابة', 'اتقفل_رابطها', 'رابطها_اتعطل', 'حسابها_اتقفل_نهائيا', 'حسابه_اتقفل_نهائيا', 'مفصولة_من_الكورس', 'مفصول_من_الكورس', 'اتشطبت_من_الكورس', 'اتشطب_من_الكورس', 'kurszugang_widerrufen', 'zugang_zum_kurs_entzogen', 'teilnahme_gekündigt', 'anmeldung_widerrufen', 'vom_portal_entfernt', 'schüler_abgemeldet', 'expelled_from_school', 'banned_from_portal', 'course_access_terminated', 'portal_access_terminated', 'parent_access_terminated', 'profile_deactivated', 'user_deactivated', 'portal_deactivated', 'access_deactivated', 'ممنوعة_من_البوابة', 'ممنوع_من_البوابة', 'اتحظرت_من_البوابة', 'اتحظر_من_البوابة', 'قيدها_اتلغى', 'قيده_اتلغى', 'اتحذفت_من_البوابة', 'اتحذف_من_البوابة', 'kurszugang_gesperrt', 'schüler_ausgeschlossen', 'schülerin_ausgeschlossen', 'portalzugang_gesperrt', 'learner_withdrawn', 'pupil_banned', 'member_deactivated', 'member_terminated', 'parent_blocked', 'guardian_blocked', 'family_removed', 'family_blocked', 'seat_revoked', 'place_revoked', 'spot_cancelled', 'class_access_revoked', 'lesson_access_revoked', 'group_access_revoked', 'removed_from_class', 'expelled_from_course', 'banned_from_course', 'barred_from_portal', 'blacklisted_student', 'allowlist_removed', 'whitelist_removed', 'اتحطت_في_القايمة_السودا', 'اتمنعت_من_الحصص', 'محرومة_من_الدخول', 'اتلغى_مكانها', 'مكانها_اتلغى', 'حجزها_اتلغى', 'اتسحب_مكانها', 'vom_unterricht_abgemeldet', 'gruppenzugang_gesperrt', 'zugang_zum_portal_entzogen', 'schülerin_abgemeldet', 'kursplatz_gekündigt', 'platz_storniert', 'dropped_from_course', 'enrolment_terminated', 'portal_access_denied', 'kicked_from_group', 'removed_from_roster', 'roster_removed', 'withdrawn_from_school', 'permanently_excluded', 'اتشطبت_من_المجموعة', 'اتشطب_من_المجموعة', 'اتشالت_من_الكشف', 'اتشال_من_الكشف', 'endgültig_ausgeschlossen', 'aus_dem_kurs_ausgeschlossen', 'course_access_suspended', 'portal_login_disabled', 'student_disenrolled', 'class_removed', 'group_removed', 'seat_cancelled', 'place_cancelled', 'booking_revoked', 'guardian_access_revoked', 'parent_portal_revoked', 'portal_link_revoked', 'portal_link_disabled', 'student_closed', 'enrollment_closed', 'removed_from_classroom', 'expelled_from_group', 'banned_from_group', 'اتلغى_تسجيلها', 'اتسحب_قيدها', 'اتشالت_من_الفصل', 'اتطردت_من_المجموعة', 'اتقفلت_من_البوابة', 'اتمنعت_من_المجموعة', 'kursplatz_storniert', 'teilnahme_ausgeschlossen', 'vom_portal_ausgeschlossen', 'schüler_entfernt', 'admission_revoked', 'admission_cancelled', 'seat_withdrawn', 'place_withdrawn', 'spot_revoked', 'spot_withdrawn', 'class_access_suspended', 'lesson_access_suspended', 'group_access_suspended', 'kicked_from_course', 'kicked_from_class', 'barred_from_class', 'barred_from_course', 'barred_from_group', 'excluded_from_class', 'excluded_from_group', 'excluded_from_course', 'disenrolled_from_course', 'dropped_from_class', 'dropped_from_group', 'parent_access_disabled', 'guardian_access_disabled', 'student_suspended_from_course', 'class_dropped', 'booking_cancelled', 'seat_terminated', 'enrollment_suspended', 'registration_suspended', 'guardian_suspended', 'family_suspended', 'اتلغى_قيدها', 'اتسحب_تسجيلها', 'اتطردت_من_الكلاس', 'اتمنعت_من_الكلاس', 'مكانها_اتسحب', 'حجزها_اتشال', 'اتحظرت_من_المجموعة', 'anmeldung_gekündigt', 'kurszugang_entfernt', 'gruppenplatz_storniert', 'teilnehmer_entfernt', 'teilnehmerin_entfernt', 'aus_der_klasse_entfernt', 'klassenplatz_storniert', 'course_banned', 'class_banned', 'group_banned', 'login_suspended', 'course_blocked', 'class_blocked', 'group_blocked', 'اتشالت_من_القايمة', 'اتشالت_من_القائمة', 'اتحذفت_من_الكورس', 'اتمنعت_من_الحضور', 'اتوقف_اشتراكها', 'اتحظرت_من_الحضور', 'teilnahme_storniert', 'zugang_entfernt', 'teilnahme_gekündigt', 'kurszugang_gesperrt', 'class_suspended', 'group_suspended', 'lesson_suspended', 'session_suspended', 'attendance_suspended', 'zoom_banned', 'meeting_banned', 'zoom_blocked', 'class_expired', 'group_expired', 'removed_from_lesson', 'lesson_removed', 'session_removed', 'group_dropped', 'اتسحب_منها_الرابط', 'اتسحب_منه_الرابط', 'اتلغت_عضويتها', 'اتلغت_عضويته', 'اتوقف_حسابها', 'اتوقف_حسابه', 'اتوقفت_حصصها', 'اتوقفت_حصصه', 'اتلغت_حصصها', 'اتلغت_حصصه', 'اتمنعت_من_الزوم', 'اتمنع_من_الزوم', 'اتحظرت_من_الزوم', 'اتحظر_من_الزوم', 'اتسحبت_من_الحصة', 'اتسحب_من_الحصة', 'اتشالت_من_الحصة', 'اتشال_من_الحصة', 'abmeldung', 'zugang_abgelaufen', 'anmeldung_abgelaufen', 'teilnahme_abgelaufen', 'kurs_abgelaufen', 'portal_banned', 'portal_expired', 'portal_deleted', 'portal_access_suspended', 'portal_access_expired', 'parent_portal_suspended', 'family_access_revoked', 'اتوقف_رابط_البوابة', 'اتلغى_رابط_البوابة', 'اتحظر_رابطها', 'اتحظر_رابطه', 'بوابتها_اتقفلت', 'بوابته_اتقفلت', 'بوابتها_اتلغت', 'بوابته_اتلغت', 'رابط_ولي_الأمر_اتلغى', 'portalzugang_entfernt', 'elternzugang_gesperrt', 'elternportal_gesperrt', 'familienzugang_entfernt', 'portal_link_suspended', 'portal_link_expired', 'portal_link_deleted', 'parent_access_suspended', 'guardian_portal_revoked', 'family_portal_suspended', 'اتوقف_رابطها', 'اتوقف_رابطه', 'رابط_البوابة_اتقفل', 'بوابة_ولي_الأمر_اتلغت', 'اتحظر_رابط_ولي_الأمر', 'elternportal_entfernt', 'portalzugang_gelöscht', 'familienportal_gesperrt', 'elternlink_entfernt', 'portal_account_disabled', 'parent_portal_disabled', 'family_link_revoked', 'student_portal_suspended', 'portal_link_blocked', 'parent_link_expired', 'اتعطل_رابط_البوابة', 'رابط_ولي_الأمر_اتعطل', 'اتقفل_حساب_ولي_الأمر', 'بوابة_الطالب_اتلغت', 'رابط_الأسرة_اتوقف', 'اتعطلت_بوابة_ولي_الأمر', 'portal_link_gelöscht', 'familienlink_entfernt', 'portal_konto_deaktiviert', 'familienportal_entfernt', 'guardian_link_revoked', 'parent_account_disabled', 'family_portal_disabled', 'student_link_blocked', 'portal_access_blocked', 'parent_portal_blocked', 'اتقفل_رابط_ولي_الأمر', 'بوابة_الأسرة_اتعطلت', 'حساب_الطالب_اتعطل', 'رابط_الطالب_اتلغى', 'اتعطل_حساب_الأسرة', 'بوابة_ولي_الأمر_اتقفلت', 'elternkonto_deaktiviert', 'familienlink_gesperrt', 'schülerportal_entfernt', 'portalzugang_deaktiviert', 'parent_link_revoked', 'student_portal_revoked', 'guardian_portal_disabled', 'parent_access_blocked', 'family_access_disabled', 'student_account_blocked', 'guardian_account_disabled', 'parent_suspended', 'portal_terminated', 'elternlink_gesperrt', 'familienportal_deaktiviert', 'schülerkonto_gesperrt', 'guardianzugang_gesperrt', 'familienkonto_deaktiviert', 'حساب_ولي_الأمر_اتقفل', 'بوابة_الطالب_اتعطلت', 'رابط_الأسرة_اتلغى', 'حساب_الأسرة_اتقفل', 'بوابة_ولي_الأمر_اتعطلت', 'اتلغى_رابط_الأسرة', 'اتعطل_رابط_الطالب', 'family_portal_revoked', 'student_access_revoked', 'family_link_disabled', 'parent_account_blocked', 'حساب_الطالب_اتقفل', 'اتقفل_حساب_الطالب', 'رابط_الطالب_اتعطل', 'elternportal_deaktiviert', 'schülerportal_deaktiviert', 'elternkonto_gesperrt', 'familienzugang_gesperrt', 'parent_portal_terminated', 'family_account_blocked', 'student_portal_disabled', 'parent_link_disabled', 'بوابة_الأسرة_اتقفلت', 'اتقفلت_بوابة_ولي_الأمر', 'اتعطل_حساب_ولي_الأمر', 'بوابة_الطالب_اتقفلت', 'elternzugang_deaktiviert', 'schülerlink_gesperrt', 'familienlink_deaktiviert', 'schülerzugang_gesperrt', 'family_account_suspended', 'student_portal_blocked', 'parent_link_suspended', 'بوابة_الأسرة_اتلغت', 'اتلغت_بوابة_ولي_الأمر', 'اتوقف_حساب_ولي_الأمر', 'حساب_الأسرة_اتوقف', 'schülerlink_deaktiviert', 'schülerzugang_deaktiviert', 'elternlink_deaktiviert', 'familienzugang_deaktiviert', 'guardian_link_suspended', 'family_link_suspended', 'student_account_suspended', 'parent_account_suspended', 'حساب_الأسرة_اتلغى', 'رابط_ولي_الأمر_اتوقف', 'بوابة_الطالب_اتوقفت', 'حساب_ولي_الأمر_اتلغى', 'familienkonto_gesperrt', 'schülerkonto_deaktiviert', 'elternportal_blockiert', 'familienportal_blockiert', 'guardian_link_blocked', 'family_link_blocked', 'student_link_suspended', 'parent_link_blocked', 'حساب_الطالب_اتوقف', 'رابط_الأسرة_اتعطل', 'بوابة_ولي_الأمر_اتوقفت', 'حساب_الأسرة_اتعطل', 'schülerportal_blockiert', 'elternkonto_blockiert', 'familienlink_blockiert', 'schülerlink_blockiert', 'guardian_access_suspended', 'family_access_suspended', 'student_access_suspended', 'guardian_access_blocked', 'family_access_blocked', 'student_access_blocked', 'guardian_portal_suspended', 'حساب_ولي_الأمر_اتوقف', 'حساب_ولي_الأمر_اتعطل', 'بوابة_الأسرة_اتوقفت', 'رابط_الطالب_اتوقف', 'schülerportal_gesperrt', 'schuelerportal_gesperrt' /* R76 */, 'family_portal_blocked', 'بوابة_الأسرة_اتقفلت_نهائيا' /* R77 */, 'schuelerportal_blockiert', 'schülerportal_blockiert', 'بوابة_الطالب_اتقفلت_نهائيا' /* R78 */, 'guardian_portal_blocked', 'vormundportal_blockiert', 'vormund_portal_blockiert', 'بوابة_ولي_الأمر_اتقفلت_نهائيا' /* R79 */, 'رابط_الأسرة_اتقفل', 'رابط_الأسرة_اتقفل_نهائيا', 'familien_link_blockiert' /* R80 */, 'رابط_الطالب_اتقفل', 'رابط_الطالب_اتقفل_نهائيا', 'schuelerlink_blockiert', 'رابط_ولي_الأمر_اتقفل', 'رابط_ولي_الأمر_اتقفل_نهائيا', 'vormundlink_blockiert' /* R82 */, 'وصول_الأسرة_اتقفل', 'وصول_الأسرة_اتقفل_نهائيا', 'familienzugang_blockiert' /* R83 */, 'وصول_ولي_الأمر_اتقفل', 'وصول_ولي_الأمر_اتقفل_نهائيا', 'vormundzugang_blockiert', 'guardians_access_blocked', 'vormundzugang_gesperrt', 'وصول_ولي_الامر_اتقفل', 'وصول_ولي_الامر_اتقفل_نهائيا' /* R90 */, 'parents_access_blocked', 'parents_portal_access_blocked', 'elternzugang_blockiert', 'وصول_الوالدين_اتقفل', 'وصول_الوالدين_اتقفل_نهائيا', 'وصول_الوالد_اتقفل', 'وصول_الوالد_اتقفل_نهائيا' /* R91 */, 'student_access_gesperrt', 'students_access_gesperrt', 'student_portal_access_gesperrt', 'schuelerzugang_gesperrt', 'schuelerzugang_blockiert', 'وصول_الطالب_اتقفل', 'وصول_الطالب_اتقفل_نهائيا', 'وصول_طالب_اتقفل_نهائيا' /* R92 */, 'family_access_gesperrt', 'families_access_gesperrt', 'family_portal_access_gesperrt', 'familienzugang_gesperrt', 'familienzugang_blockiert', 'وصول_الأسرة_اتقفل', 'وصول_الأسرة_اتقفل_نهائيا', 'وصول_أسرة_اتقفل_نهائيا' /* R93 */, 'guardian_access_gesperrt', 'guardians_access_gesperrt', 'guardian_portal_access_gesperrt', 'vormundzugang_gesperrt', 'vormundzugang_blockiert', 'وصول_الوصي_اتقفل', 'وصول_الوصي_اتقفل_نهائيا', 'وصول_وصي_اتقفل_نهائيا' /* R94 */, 'vormund_access_gesperrt', 'vormunds_access_gesperrt', 'vormund_portal_access_gesperrt', 'وصول_الولي_اتقفل', 'وصول_الولي_اتقفل_نهائيا', 'وصول_ولي_اتقفل_نهائيا' /* R95 */, 'eltern_access_gesperrt', 'elterns_access_gesperrt', 'eltern_portal_access_gesperrt', 'وصول_الأهل_اتقفل', 'وصول_الأهل_اتقفل_نهائيا', 'وصول_أهل_اتقفل_نهائيا' /* R96 */, 'familie_access_gesperrt', 'familie_portalzugang_gesperrt', 'familie_portal_access_gesperrt', 'familiezugang_gesperrt', 'familiezugang_blockiert', 'وصول_العيلة_اتقفل', 'وصول_العيلة_اتقفل_نهائيا', 'وصول_عيلة_اتقفل_نهائيا', 'kinder_access_gesperrt', 'kinder_portalzugang_gesperrt', 'kinder_portal_access_gesperrt', 'kinderzugang_gesperrt', 'kinderzugang_blockiert', 'وصول_الأولاد_اتقفل', 'وصول_الأولاد_اتقفل_نهائيا', 'وصول_أولاد_اتقفل_نهائيا' /* R98 */, 'schueler_access_gesperrt', 'schueler_portalzugang_gesperrt', 'schueler_portal_access_gesperrt' /* R99 */, 'lehrer_access_gesperrt', 'lehrer_portalzugang_gesperrt', 'lehrer_portal_access_gesperrt', 'lehrerzugang_gesperrt', 'lehrerzugang_blockiert', 'وصول_المدرس_اتقفل', 'وصول_المدرس_اتقفل_نهائيا', 'وصول_مدرس_اتقفل_نهائيا' /* R100 */, 'diener_access_gesperrt', 'diener_portalzugang_gesperrt', 'diener_portal_access_gesperrt', 'dienerzugang_gesperrt', 'dienerzugang_blockiert', 'وصول_الخادم_اتقفل', 'وصول_الخادم_اتقفل_نهائيا', 'weber_access_gesperrt', 'schmidt_access_gesperrt', 'mueller_access_gesperrt', 'weber_portalzugang_gesperrt', 'schmidt_portalzugang_gesperrt', 'mueller_portalzugang_gesperrt', 'weber_portal_access_gesperrt', 'schmidt_portal_access_gesperrt', 'mueller_portal_access_gesperrt', 'weberzugang_gesperrt', 'schmidtzugang_gesperrt', 'muellerzugang_gesperrt', 'weberzugang_blockiert', 'schmidtzugang_blockiert', 'muellerzugang_blockiert', 'وصول_النساج_اتقفل', 'وصول_الحداد_اتقفل', 'وصول_الطحان_اتقفل', 'وصول_النساج_اتقفل_نهائيا', 'وصول_الحداد_اتقفل_نهائيا', 'وصول_الطحان_اتقفل_نهائيا', 'وصول_نساج_اتقفل_نهائيا', 'وصول_حداد_اتقفل_نهائيا', 'وصول_طحان_اتقفل_نهائيا', 'وصول_صاحب_النول_اتقفل_نهائيا', 'وصول_صاحب_الورشة_اتقفل_نهائيا', 'وصول_صاحب_الطاحونة_اتقفل_نهائيا', 'وصول_نساجة_اتقفل_نهائيا', 'وصول_حدادة_اتقفل_نهائيا', 'وصول_طحانة_اتقفل_نهائيا', 'وصول_النساجة_اتقفل_نهائيا', 'وصول_الحدادة_اتقفل_نهائيا', 'وصول_الطحانة_اتقفل_نهائيا', 'وصول_الجزارة_اتقفل', 'وصول_الجزارة_اتقفل_نهائيا', 'وصول_جزارة_اتقفل_نهائيا', 'وصول_صاحب_الملحمة_اتقفل', 'وصول_صاحب_الملحمة_اتقفل_نهائيا', 'وصول_صاحب_المجزر_اتقفل', 'وصول_صاحب_المجزر_اتقفل_نهائيا', 'وصول_صاحبة_الملحمة_اتقفل_نهائيا', 'وصول_صاحبة_المجزر_اتقفل_نهائيا', 'وصول_الخبازة_اتقفل', 'وصول_الخبازة_اتقفل_نهائيا', 'وصول_خبازة_اتقفل_نهائيا', 'وصول_صاحب_المخبز_اتقفل', 'وصول_صاحب_المخبز_اتقفل_نهائيا', 'وصول_صاحب_الفرن_اتقفل', 'وصول_صاحب_الفرن_اتقفل_نهائيا', 'وصول_صاحبة_المخبز_اتقفل_نهائيا', 'وصول_صاحبة_الفرن_اتقفل_نهائيا', 'وصول_صاحب_المركب_اتقفل_نهائيا', 'وصول_الصيادة_اتقفل_نهائيا', 'fischer_access_gesperrt', 'fischer_portalzugang_gesperrt', 'fischer_portal_access_gesperrt', 'fischerzugang_gesperrt', 'fischerzugang_blockiert', 'وصول_السماك_اتقفل', 'وصول_السماك_اتقفل_نهائيا', 'وصول_سماك_اتقفل_نهائيا', 'وصول_الصياد_البحري_اتقفل_نهائيا', 'وصول_صياد_السمك_اتقفل_نهائيا', 'وصول_سماكة_اتقفل_نهائيا', 'وصول_السماكة_اتقفل_نهائيا', 'jaeger_access_gesperrt', 'jaeger_portalzugang_gesperrt', 'jaeger_portal_access_gesperrt', 'jaegerzugang_gesperrt', 'jaegerzugang_blockiert', 'وصول_الصياد_اتقفل', 'وصول_الصياد_اتقفل_نهائيا', 'وصول_صياد_اتقفل_نهائيا', 'وصول_القناص_اتقفل_نهائيا', 'وصول_صيادة_اتقفل_نهائيا', 'konditor_access_gesperrt', 'konditor_portalzugang_gesperrt', 'konditor_portal_access_gesperrt', 'konditorzugang_gesperrt', 'konditorzugang_blockiert', 'وصول_الحلواني_اتقفل', 'وصول_الحلواني_اتقفل_نهائيا', 'وصول_حلواني_اتقفل_نهائيا', 'وصول_صانع_الحلويات_اتقفل_نهائيا', 'وصول_حلوانية_اتقفل_نهائيا', 'وصول_الحلوانية_اتقفل', 'وصول_الحلوانية_اتقفل_نهائيا', 'وصول_صاحب_محل_الحلويات_اتقفل', 'وصول_صاحب_محل_الحلويات_اتقفل_نهائيا', 'وصول_صاحبة_محل_الحلويات_اتقفل_نهائيا' /* R130 */, 'metzger_access_gesperrt', 'metzger_portalzugang_gesperrt', 'metzger_portal_access_gesperrt', 'metzgerzugang_gesperrt', 'metzgerzugang_blockiert', 'وصول_القصاب_اتقفل', 'وصول_قصابة_اتقفل_نهائيا', 'وصول_قصابية_اتقفل_نهائيا', 'schuster_access_gesperrt', 'schuster_portalzugang_gesperrt', 'schuster_portal_access_gesperrt', 'schusterzugang_gesperrt', 'schusterzugang_blockiert', 'وصول_الإسكافي_اتقفل', 'وصول_الإسكافي_اتقفل_نهائيا', 'وصول_إسكافي_اتقفل_نهائيا', 'وصول_صانع_الأحذية_اتقفل_نهائيا', 'وصول_مصلح_الأحذية_اتقفل_نهائيا', 'وصول_الإسكافية_اتقفل_نهائيا', 'وصول_إسكافية_اتقفل_نهائيا', 'وصول_صاحب_محل_الأحذية_اتقفل', 'وصول_صاحب_محل_الأحذية_اتقفل_نهائيا', 'وصول_صاحبة_محل_الأحذية_اتقفل', 'وصول_صاحبة_محل_الأحذية_اتقفل_نهائيا' /* R131 */, 'schneider_access_gesperrt', 'schneider_portalzugang_gesperrt', 'schneider_portal_access_gesperrt', 'schneiderzugang_gesperrt', 'schneiderzugang_blockiert', 'وصول_الخياط_اتقفل', 'وصول_الخياط_اتقفل_نهائيا', 'وصول_خياط_اتقفل_نهائيا', 'وصول_الترزي_اتقفل_نهائيا', 'وصول_ترزي_اتقفل_نهائيا', 'وصول_الخياطة_اتقفل_نهائيا', 'وصول_خياطة_اتقفل_نهائيا', 'وصول_الخياطة_اتقفل', 'وصول_خياطة_اتقفل', 'وصول_صاحب_محل_الملابس_اتقفل', 'وصول_صاحب_محل_الملابس_اتقفل_نهائيا', 'وصول_صاحبة_محل_الملابس_اتقفل', 'وصول_صاحبة_محل_الملابس_اتقفل_نهائيا' /* R132 */, 'fleischer_access_gesperrt', 'fleischer_portalzugang_gesperrt', 'fleischer_portal_access_gesperrt', 'fleischerzugang_gesperrt', 'fleischerzugang_blockiert', 'وصول_الجزار_اتقفل', 'وصول_الجزار_اتقفل_نهائيا', 'وصول_جزار_اتقفل_نهائيا', 'وصول_القصاب_اتقفل_نهائيا', 'وصول_قصاب_اتقفل_نهائيا', 'وصول_اللحام_اتقفل_نهائيا', 'وصول_لحام_اتقفل_نهائيا', 'وصول_اللحام_اتقفل', 'وصول_لحام_اتقفل', 'وصول_اللحامة_اتقفل_نهائيا', 'وصول_لحامة_اتقفل_نهائيا', 'وصول_اللحامة_اتقفل', 'وصول_لحامة_اتقفل', 'وصول_صاحب_محل_اللحوم_اتقفل', 'وصول_صاحب_محل_اللحوم_اتقفل_نهائيا', 'وصول_صاحبة_محل_اللحوم_اتقفل', 'وصول_صاحبة_محل_اللحوم_اتقفل_نهائيا' /* R133 */, 'وصول_الفران_اتقفل', 'وصول_فران_اتقفل', 'وصول_الفرانة_اتقفل_نهائيا', 'وصول_فرانة_اتقفل_نهائيا', 'وصول_الفرانة_اتقفل', 'وصول_فرانة_اتقفل', 'وصول_صاحبة_المخبز_اتقفل' /* R134 */, 'baecker_access_gesperrt', 'baecker_portalzugang_gesperrt', 'baecker_portal_access_gesperrt', 'baeckerzugang_gesperrt', 'baeckerzugang_blockiert', 'وصول_الخباز_اتقفل', 'وصول_الخباز_اتقفل_نهائيا', 'وصول_خباز_اتقفل_نهائيا', 'وصول_الفران_اتقفل_نهائيا', 'وصول_فران_اتقفل_نهائيا', 'kellner_access_gesperrt', 'kellner_portalzugang_gesperrt', 'kellner_portal_access_gesperrt', 'kellnerzugang_gesperrt', 'kellnerzugang_blockiert', 'وصول_الجرسون_اتقفل', 'وصول_الجرسون_اتقفل_نهائيا', 'وصول_جرسون_اتقفل_نهائيا', 'وصول_الجرسونة_اتقفل', 'وصول_الجرسونة_اتقفل_نهائيا', 'وصول_جرسونة_اتقفل_نهائيا', 'وصول_صاحب_المطعم_اتقفل', 'وصول_صاحب_المطعم_اتقفل_نهائيا', 'وصول_صاحبة_المطعم_اتقفل_نهائيا' /* R129 */, 'koch_access_gesperrt', 'koch_portalzugang_gesperrt', 'koch_portal_access_gesperrt', 'kochzugang_gesperrt', 'kochzugang_blockiert', 'وصول_الطباخ_اتقفل', 'وصول_الطباخ_اتقفل_نهائيا', 'وصول_طباخ_اتقفل_نهائيا', 'وصول_الشيف_اتقفل_نهائيا', 'وصول_شيف_اتقفل_نهائيا' /* R113 */, 'وصول_الطباخة_اتقفل', 'وصول_الطباخة_اتقفل_نهائيا', 'وصول_طباخة_اتقفل_نهائيا', 'وصول_صاحب_المطبخ_اتقفل', 'وصول_صاحب_المطبخ_اتقفل_نهائيا', 'وصول_صاحبة_المطبخ_اتقفل_نهائيا' /* R128 */, 'gaertner_access_gesperrt', 'gaertner_portalzugang_gesperrt', 'gaertner_portal_access_gesperrt', 'gaertnerzugang_gesperrt', 'gaertnerzugang_blockiert', 'وصول_الجنايني_اتقفل', 'وصول_الجنايني_اتقفل_نهائيا', 'وصول_جنايني_اتقفل_نهائيا', 'وصول_بستاني_اتقفل_نهائيا', 'وصول_البستاني_اتقفل_نهائيا' /* R112 */, 'وصول_البستاني_اتقفل', 'وصول_بستاني_اتقفل', 'وصول_البستانية_اتقفل_نهائيا', 'وصول_بستانية_اتقفل_نهائيا', 'وصول_البستانية_اتقفل', 'وصول_بستانية_اتقفل', 'وصول_الجناينية_اتقفل_نهائيا', 'وصول_جناينية_اتقفل_نهائيا', 'وصول_الجناينية_اتقفل', 'وصول_جناينية_اتقفل', 'وصول_صاحب_المشتل_اتقفل_نهائيا', 'وصول_صاحبة_المشتل_اتقفل_نهائيا', 'وصول_صاحب_المشتل_اتقفل', 'وصول_صاحبة_المشتل_اتقفل' /* R135 */, 'putzfrau_access_gesperrt', 'putzfrau_portalzugang_gesperrt', 'putzfrau_portal_access_gesperrt', 'putzfrauzugang_gesperrt', 'putzfrauzugang_blockiert', 'وصول_عاملة_النظافة_اتقفل', 'وصول_عاملة_النظافة_اتقفل_نهائيا', 'وصول_عاملة_نظافة_اتقفل_نهائيا' /* R111 */, 'وصول_المنظفة_اتقفل', 'وصول_المنظفة_اتقفل_نهائيا', 'وصول_منظفة_اتقفل', 'وصول_منظفة_اتقفل_نهائيا', 'وصول_عاملة_التنظيف_اتقفل', 'وصول_عاملة_التنظيف_اتقفل_نهائيا', 'وصول_عاملة_تنظيف_اتقفل_نهائيا', 'وصول_صاحبة_شركة_النظافة_اتقفل', 'وصول_صاحبة_شركة_النظافة_اتقفل_نهائيا', 'وصول_صاحب_شركة_النظافة_اتقفل', 'وصول_صاحب_شركة_النظافة_اتقفل_نهائيا', 'وصول_الشغالة_اتقفل', 'وصول_الشغالة_اتقفل_نهائيا', 'وصول_شغالة_اتقفل', 'وصول_شغالة_اتقفل_نهائيا', 'وصول_عاملة_نظافة_اتقفل' /* R136 */, 'magd_access_gesperrt', 'magd_portalzugang_gesperrt', 'magd_portal_access_gesperrt', 'magdzugang_gesperrt', 'magdzugang_blockiert', 'وصول_الخادمة_اتقفل', 'وصول_الخادمة_اتقفل_نهائيا', 'وصول_خادمة_اتقفل_نهائيا' /* R110 */, 'وصول_خادمة_اتقفل', 'وصول_الخدامة_اتقفل', 'وصول_الخدامة_اتقفل_نهائيا', 'وصول_خدامة_اتقفل', 'وصول_خدامة_اتقفل_نهائيا', 'وصول_عاملة_المنزل_اتقفل', 'وصول_عاملة_المنزل_اتقفل_نهائيا', 'وصول_عاملة_منزل_اتقفل_نهائيا', 'وصول_مدبرة_المنزل_اتقفل', 'وصول_مدبرة_المنزل_اتقفل_نهائيا', 'وصول_مدبرة_منزل_اتقفل_نهائيا', 'وصول_صاحبة_مكتب_الخدمة_اتقفل', 'وصول_صاحبة_مكتب_الخدمة_اتقفل_نهائيا', 'وصول_صاحب_مكتب_الخدمة_اتقفل', 'وصول_صاحب_مكتب_الخدمة_اتقفل_نهائيا' /* R137 */, 'knecht_access_gesperrt', 'knecht_portalzugang_gesperrt', 'knecht_portal_access_gesperrt', 'knechtzugang_gesperrt', 'knechtzugang_blockiert', 'وصول_العامل_اتقفل', 'وصول_العامل_اتقفل_نهائيا', 'وصول_عامل_اتقفل_نهائيا' /* R109 */, 'وصول_خادم_اتقفل_نهائيا' /* R108 */, 'وصول_الأجير_اتقفل', 'وصول_الأجير_اتقفل_نهائيا', 'وصول_أجير_اتقفل', 'وصول_أجير_اتقفل_نهائيا', 'وصول_عامل_المنزل_اتقفل', 'وصول_عامل_المنزل_اتقفل_نهائيا', 'وصول_عامل_منزل_اتقفل_نهائيا', 'وصول_مدبر_المنزل_اتقفل', 'وصول_مدبر_المنزل_اتقفل_نهائيا', 'وصول_مدبر_منزل_اتقفل_نهائيا', 'وصول_الصبي_اتقفل', 'وصول_الصبي_اتقفل_نهائيا', 'وصول_صبي_اتقفل', 'وصول_صبي_اتقفل_نهائيا', 'وصول_خادم_اتقفل' /* R138 */, 'وصول_الغلام_اتقفل', 'وصول_الغلام_اتقفل_نهائيا', 'وصول_غلام_اتقفل', 'وصول_غلام_اتقفل_نهائيا', 'وصول_التابع_اتقفل', 'وصول_التابع_اتقفل_نهائيا', 'وصول_تابع_اتقفل', 'وصول_تابع_اتقفل_نهائيا', 'وصول_المملوك_اتقفل', 'وصول_المملوك_اتقفل_نهائيا', 'وصول_مملوك_اتقفل', 'وصول_مملوك_اتقفل_نهائيا' /* R139 */, 'وصول_الوصيف_اتقفل', 'وصول_الوصيف_اتقفل_نهائيا', 'وصول_وصيف_اتقفل', 'وصول_وصيف_اتقفل_نهائيا', 'وصول_العبد_اتقفل', 'وصول_العبد_اتقفل_نهائيا', 'وصول_عبد_اتقفل', 'وصول_عبد_اتقفل_نهائيا', 'وصول_السايس_اتقفل', 'وصول_السايس_اتقفل_نهائيا', 'وصول_سايس_اتقفل', 'وصول_سايس_اتقفل_نهائيا' /* R140 */, 'وصول_المرافق_اتقفل', 'وصول_المرافق_اتقفل_نهائيا', 'وصول_مرافق_اتقفل', 'وصول_مرافق_اتقفل_نهائيا', 'وصول_المساعد_اتقفل', 'وصول_المساعد_اتقفل_نهائيا', 'وصول_مساعد_اتقفل', 'وصول_مساعد_اتقفل_نهائيا', 'وصول_الخادم_المنزلي_اتقفل', 'وصول_الخادم_المنزلي_اتقفل_نهائيا', 'وصول_خادم_منزلي_اتقفل', 'وصول_خادم_منزلي_اتقفل_نهائيا' /* R141 */, 'وصول_المعاون_اتقفل', 'وصول_المعاون_اتقفل_نهائيا', 'وصول_معاون_اتقفل', 'وصول_معاون_اتقفل_نهائيا', 'وصول_الخادم_الشخصي_اتقفل', 'وصول_الخادم_الشخصي_اتقفل_نهائيا', 'وصول_خادم_شخصي_اتقفل', 'وصول_خادم_شخصي_اتقفل_نهائيا', 'وصول_المرافق_المنزلي_اتقفل', 'وصول_المرافق_المنزلي_اتقفل_نهائيا', 'وصول_مرافق_منزلي_اتقفل', 'وصول_مرافق_منزلي_اتقفل_نهائيا' /* R142 */, 'وصول_الخادم_الخاص_اتقفل', 'وصول_الخادم_الخاص_اتقفل_نهائيا', 'وصول_خادم_خاص_اتقفل', 'وصول_خادم_خاص_اتقفل_نهائيا', 'وصول_المرافق_الشخصي_اتقفل', 'وصول_المرافق_الشخصي_اتقفل_نهائيا', 'وصول_مرافق_شخصي_اتقفل', 'وصول_مرافق_شخصي_اتقفل_نهائيا', 'وصول_المعاون_المنزلي_اتقفل', 'وصول_المعاون_المنزلي_اتقفل_نهائيا', 'وصول_معاون_منزلي_اتقفل', 'وصول_معاون_منزلي_اتقفل_نهائيا' /* R143 */, 'وصول_الخادم_المقيم_اتقفل', 'وصول_الخادم_المقيم_اتقفل_نهائيا', 'وصول_خادم_مقيم_اتقفل', 'وصول_خادم_مقيم_اتقفل_نهائيا', 'وصول_المرافق_الخاص_اتقفل', 'وصول_المرافق_الخاص_اتقفل_نهائيا', 'وصول_مرافق_خاص_اتقفل', 'وصول_مرافق_خاص_اتقفل_نهائيا', 'وصول_المعاون_الشخصي_اتقفل', 'وصول_المعاون_الشخصي_اتقفل_نهائيا', 'وصول_معاون_شخصي_اتقفل', 'وصول_معاون_شخصي_اتقفل_نهائيا' /* R144 */, 'وصول_الخادم_الأمين_اتقفل', 'وصول_الخادم_الأمين_اتقفل_نهائيا', 'وصول_خادم_أمين_اتقفل', 'وصول_خادم_أمين_اتقفل_نهائيا', 'وصول_المرافق_المقيم_اتقفل', 'وصول_المرافق_المقيم_اتقفل_نهائيا', 'وصول_مرافق_مقيم_اتقفل', 'وصول_مرافق_مقيم_اتقفل_نهائيا', 'وصول_المعاون_الخاص_اتقفل', 'وصول_المعاون_الخاص_اتقفل_نهائيا', 'وصول_معاون_خاص_اتقفل', 'وصول_معاون_خاص_اتقفل_نهائيا' /* R145 */, 'وصول_الخادم_النبيل_اتقفل', 'وصول_الخادم_الأمين_اتقفل_نهائيا', 'وصول_الخادم_الأمين_اتقفل', 'وصول_خادم_أمين_اتقفل_نهائيا', 'وصول_خادم_أمين_اتقفل', 'وصول_المرافق_الشريف_اتقفل_نهائيا', 'وصول_المرافق_الشريف_اتقفل', 'وصول_مرافق_شريف_اتقفل_نهائيا', 'وصول_مرافق_شريف_اتقفل', 'وصول_المعاون_النبيل_اتقفل_نهائيا', 'وصول_المعاون_النبيل_اتقفل', 'وصول_معاون_نبيل_اتقفل_نهائيا', 'وصول_معاون_نبيل_اتقفل' /* R151 */, 'وصول_المعاون_الشريف_اتقفل_نهائيا', 'وصول_المعاون_الشريف_اتقفل', 'وصول_معاون_شريف_اتقفل_نهائيا', 'وصول_معاون_شريف_اتقفل' /* R152 */, 'وصول_الخادم_الكريم_اتقفل_نهائيا', 'وصول_الخادم_الكريم_اتقفل', 'وصول_خادم_كريم_اتقفل_نهائيا', 'وصول_خادم_كريم_اتقفل', 'وصول_المرافق_الكريم_اتقفل_نهائيا', 'وصول_المرافق_الكريم_اتقفل', 'وصول_مرافق_كريم_اتقفل_نهائيا', 'وصول_مرافق_كريم_اتقفل', 'وصول_المعاون_الكريم_اتقفل_نهائيا', 'وصول_المعاون_الكريم_اتقفل', 'وصول_معاون_كريم_اتقفل_نهائيا', 'وصول_معاون_كريم_اتقفل' /* R153 */, 'وصول_الخادم_الطيب_اتقفل_نهائيا', 'وصول_الخادم_الطيب_اتقفل', 'وصول_خادم_طيب_اتقفل_نهائيا', 'وصول_خادم_طيب_اتقفل', 'وصول_المرافق_الطيب_اتقفل_نهائيا', 'وصول_المرافق_الطيب_اتقفل', 'وصول_مرافق_طيب_اتقفل_نهائيا', 'وصول_مرافق_طيب_اتقفل', 'وصول_المعاون_الطيب_اتقفل_نهائيا', 'وصول_المعاون_الطيب_اتقفل', 'وصول_معاون_طيب_اتقفل_نهائيا', 'وصول_معاون_طيب_اتقفل' /* R154 */, 'وصول_الخادم_البشوش_اتقفل_نهائيا', 'وصول_الخادم_البشوش_اتقفل', 'وصول_خادم_بشوش_اتقفل_نهائيا', 'وصول_خادم_بشوش_اتقفل', 'وصول_المرافق_البشوش_اتقفل_نهائيا', 'وصول_المرافق_البشوش_اتقفل', 'وصول_مرافق_بشوش_اتقفل_نهائيا', 'وصول_مرافق_بشوش_اتقفل', 'وصول_المعاون_البشوش_اتقفل_نهائيا', 'وصول_المعاون_البشوش_اتقفل', 'وصول_معاون_بشوش_اتقفل_نهائيا', 'وصول_معاون_بشوش_اتقفل' /* R155 */, 'وصول_الخادم_الودود_اتقفل_نهائيا', 'وصول_الخادم_الودود_اتقفل', 'وصول_خادم_ودود_اتقفل_نهائيا', 'وصول_خادم_ودود_اتقفل', 'وصول_المرافق_الودود_اتقفل_نهائيا', 'وصول_المرافق_الودود_اتقفل', 'وصول_مرافق_ودود_اتقفل_نهائيا', 'وصول_مرافق_ودود_اتقفل', 'وصول_المعاون_الودود_اتقفل_نهائيا', 'وصول_المعاون_الودود_اتقفل', 'وصول_معاون_ودود_اتقفل_نهائيا', 'وصول_معاون_ودود_اتقفل' /* R156 */, 'وصول_الخادم_اللطيف_اتقفل_نهائيا', 'وصول_الخادم_اللطيف_اتقفل', 'وصول_خادم_لطيف_اتقفل_نهائيا', 'وصول_خادم_لطيف_اتقفل', 'وصول_المرافق_اللطيف_اتقفل_نهائيا', 'وصول_المرافق_اللطيف_اتقفل', 'وصول_مرافق_لطيف_اتقفل_نهائيا', 'وصول_مرافق_لطيف_اتقفل', 'وصول_المعاون_اللطيف_اتقفل_نهائيا', 'وصول_المعاون_اللطيف_اتقفل', 'وصول_معاون_لطيف_اتقفل_نهائيا', 'وصول_معاون_لطيف_اتقفل' /* R158 */, 'وصول_الخادم_الرقيق_اتقفل_نهائيا', 'وصول_الخادم_الرقيق_اتقفل', 'وصول_خادم_رقيق_اتقفل_نهائيا', 'وصول_خادم_رقيق_اتقفل', 'وصول_المرافق_الرقيق_اتقفل_نهائيا', 'وصول_المرافق_الرقيق_اتقفل', 'وصول_مرافق_رقيق_اتقفل_نهائيا', 'وصول_مرافق_رقيق_اتقفل', 'وصول_المعاون_الرقيق_اتقفل_نهائيا', 'وصول_المعاون_الرقيق_اتقفل', 'وصول_معاون_رقيق_اتقفل_نهائيا', 'وصول_معاون_رقيق_اتقفل' /* R159 */, 'وصول_الخادم_الوديع_اتقفل_نهائيا', 'وصول_الخادم_الوديع_اتقفل', 'وصول_خادم_وديع_اتقفل_نهائيا', 'وصول_خادم_وديع_اتقفل', 'وصول_المرافق_الوديع_اتقفل_نهائيا', 'وصول_المرافق_الوديع_اتقفل', 'وصول_مرافق_وديع_اتقفل_نهائيا', 'وصول_مرافق_وديع_اتقفل', 'وصول_المعاون_الوديع_اتقفل_نهائيا', 'وصول_المعاون_الوديع_اتقفل', 'وصول_معاون_وديع_اتقفل_نهائيا', 'وصول_معاون_وديع_اتقفل' /* R160 */, 'وصول_الخادم_المهذب_اتقفل_نهائيا', 'وصول_الخادم_المهذب_اتقفل', 'وصول_خادم_مهذب_اتقفل_نهائيا', 'وصول_خادم_مهذب_اتقفل', 'وصول_المرافق_المهذب_اتقفل_نهائيا', 'وصول_المرافق_المهذب_اتقفل', 'وصول_مرافق_مهذب_اتقفل_نهائيا', 'وصول_مرافق_مهذب_اتقفل', 'وصول_المعاون_المهذب_اتقفل_نهائيا', 'وصول_المعاون_المهذب_اتقفل', 'وصول_معاون_مهذب_اتقفل_نهائيا', 'وصول_معاون_مهذب_اتقفل' /* R161 */, 'وصول_الخادم_المتواضع_اتقفل_نهائيا', 'وصول_الخادم_المتواضع_اتقفل', 'وصول_خادم_متواضع_اتقفل_نهائيا', 'وصول_خادم_متواضع_اتقفل', 'وصول_المرافق_المتواضع_اتقفل_نهائيا', 'وصول_المرافق_المتواضع_اتقفل', 'وصول_مرافق_متواضع_اتقفل_نهائيا', 'وصول_مرافق_متواضع_اتقفل', 'وصول_المعاون_المتواضع_اتقفل_نهائيا', 'وصول_المعاون_المتواضع_اتقفل', 'وصول_معاون_متواضع_اتقفل_نهائيا', 'وصول_معاون_متواضع_اتقفل' /* R162 */, 'وصول_الخادم_الوقور_اتقفل_نهائيا', 'وصول_الخادم_الوقور_اتقفل', 'وصول_خادم_وقور_اتقفل_نهائيا', 'وصول_خادم_وقور_اتقفل', 'وصول_المرافق_الوقور_اتقفل_نهائيا', 'وصول_المرافق_الوقور_اتقفل', 'وصول_مرافق_وقور_اتقفل_نهائيا', 'وصول_مرافق_وقور_اتقفل', 'وصول_المعاون_الوقور_اتقفل_نهائيا', 'وصول_المعاون_الوقور_اتقفل', 'وصول_معاون_وقور_اتقفل_نهائيا', 'وصول_معاون_وقور_اتقفل' /* R163 */, 'وصول_الخادم_المحترم_اتقفل_نهائيا', 'وصول_الخادم_المحترم_اتقفل', 'وصول_خادم_محترم_اتقفل_نهائيا', 'وصول_خادم_محترم_اتقفل', 'وصول_المرافق_المحترم_اتقفل_نهائيا', 'وصول_المرافق_المحترم_اتقفل', 'وصول_مرافق_محترم_اتقفل_نهائيا', 'وصول_مرافق_محترم_اتقفل', 'وصول_المعاون_المحترم_اتقفل_نهائيا', 'وصول_المعاون_المحترم_اتقفل', 'وصول_معاون_محترم_اتقفل_نهائيا', 'وصول_معاون_محترم_اتقفل' /* R164 */, 'وصول_الخادم_الرزين_اتقفل_نهائيا', 'وصول_الخادم_الرزين_اتقفل', 'وصول_خادم_رزين_اتقفل_نهائيا', 'وصول_خادم_رزين_اتقفل', 'وصول_المرافق_الرزين_اتقفل_نهائيا', 'وصول_المرافق_الرزين_اتقفل', 'وصول_مرافق_رزين_اتقفل_نهائيا', 'وصول_مرافق_رزين_اتقفل', 'وصول_المعاون_الرزين_اتقفل_نهائيا', 'وصول_المعاون_الرزين_اتقفل', 'وصول_معاون_رزين_اتقفل_نهائيا', 'وصول_معاون_رزين_اتقفل' /* R165 */, 'وصول_الخادم_الحنون_اتقفل_نهائيا', 'وصول_الخادم_الحنون_اتقفل', 'وصول_خادم_حنون_اتقفل_نهائيا', 'وصول_خادم_حنون_اتقفل', 'وصول_المرافق_الحنون_اتقفل_نهائيا', 'وصول_المرافق_الحنون_اتقفل', 'وصول_مرافق_حنون_اتقفل_نهائيا', 'وصول_مرافق_حنون_اتقفل', 'وصول_المعاون_الحنون_اتقفل_نهائيا', 'وصول_المعاون_الحنون_اتقفل', 'وصول_معاون_حنون_اتقفل_نهائيا', 'وصول_معاون_حنون_اتقفل' /* R157 */ /* R155 */, 'وصول_الخادم_الشريف_اتقفل_نهائيا', 'وصول_الخادم_الشريف_اتقفل', 'وصول_خادم_شريف_اتقفل_نهائيا', 'وصول_خادم_شريف_اتقفل', 'وصول_المرافق_النبيل_اتقفل_نهائيا', 'وصول_المرافق_النبيل_اتقفل', 'وصول_مرافق_نبيل_اتقفل_نهائيا', 'وصول_مرافق_نبيل_اتقفل', 'وصول_المعاون_الصادق_اتقفل_نهائيا', 'وصول_المعاون_الصادق_اتقفل', 'وصول_معاون_صادق_اتقفل_نهائيا', 'وصول_معاون_صادق_اتقفل', 'وصول_الخادم_النبيل_اتقفل_نهائيا', 'وصول_خادم_نبيل_اتقفل', 'وصول_خادم_نبيل_اتقفل_نهائيا', 'وصول_المرافق_الصادق_اتقفل', 'وصول_المرافق_الصادق_اتقفل_نهائيا', 'وصول_مرافق_صادق_اتقفل', 'وصول_مرافق_صادق_اتقفل_نهائيا', 'وصول_المعاون_المخلص_اتقفل', 'وصول_المعاون_المخلص_اتقفل_نهائيا', 'وصول_معاون_مخلص_اتقفل', 'وصول_معاون_مخلص_اتقفل_نهائيا' /* R149 */, 'وصول_الخادم_الصادق_اتقفل', 'وصول_الخادم_الصادق_اتقفل_نهائيا', 'وصول_خادم_صادق_اتقفل', 'وصول_خادم_صادق_اتقفل_نهائيا', 'وصول_المرافق_المخلص_اتقفل', 'وصول_المرافق_المخلص_اتقفل_نهائيا', 'وصول_مرافق_مخلص_اتقفل', 'وصول_مرافق_مخلص_اتقفل_نهائيا', 'وصول_المعاون_الوفي_اتقفل', 'وصول_المعاون_الوفي_اتقفل_نهائيا', 'وصول_معاون_وفي_اتقفل', 'وصول_معاون_وفي_اتقفل_نهائيا' /* R148 */, 'وصول_الخادم_المخلص_اتقفل', 'وصول_الخادم_المخلص_اتقفل_نهائيا', 'وصول_خادم_مخلص_اتقفل', 'وصول_خادم_مخلص_اتقفل_نهائيا', 'وصول_المرافق_الوفي_اتقفل', 'وصول_المرافق_الوفي_اتقفل_نهائيا', 'وصول_مرافق_وفي_اتقفل', 'وصول_مرافق_وفي_اتقفل_نهائيا', 'وصول_المعاون_الأمين_اتقفل', 'وصول_المعاون_الأمين_اتقفل_نهائيا', 'وصول_معاون_أمين_اتقفل', 'وصول_معاون_أمين_اتقفل_نهائيا' /* R147 */, 'وصول_الخادم_الوفي_اتقفل', 'وصول_الخادم_الوفي_اتقفل_نهائيا', 'وصول_خادم_وفي_اتقفل', 'وصول_خادم_وفي_اتقفل_نهائيا', 'وصول_المرافق_الأمين_اتقفل', 'وصول_المرافق_الأمين_اتقفل_نهائيا', 'وصول_مرافق_أمين_اتقفل', 'وصول_مرافق_أمين_اتقفل_نهائيا', 'وصول_المعاون_المقيم_اتقفل', 'وصول_المعاون_المقيم_اتقفل_نهائيا', 'وصول_معاون_مقيم_اتقفل', 'وصول_معاون_مقيم_اتقفل_نهائيا' /* R146 */, 'portier_access_gesperrt', 'portier_portalzugang_gesperrt', 'portier_portal_access_gesperrt', 'portierzugang_gesperrt', 'portierzugang_blockiert', 'وصول_الحاجب_اتقفل', 'وصول_الحاجب_اتقفل_نهائيا', 'وصول_حاجب_اتقفل_نهائيا' /* R107 */, 'waechter_access_gesperrt', 'waechter_portalzugang_gesperrt', 'waechter_portal_access_gesperrt', 'waechterzugang_gesperrt', 'waechterzugang_blockiert', 'وصول_الحارس_اتقفل', 'وصول_الحارس_اتقفل_نهائيا', 'وصول_حارس_اتقفل_نهائيا' /* R106 */, 'pfoertner_access_gesperrt', 'pfoertner_portalzugang_gesperrt', 'pfoertner_portal_access_gesperrt', 'pfoertnerzugang_gesperrt', 'pfoertnerzugang_blockiert', 'وصول_البواب_اتقفل', 'وصول_البواب_اتقفل_نهائيا', 'وصول_بواب_اتقفل_نهائيا' /* R105 */, 'hausmeister_access_gesperrt', 'hausmeister_portalzugang_gesperrt', 'hausmeister_portal_access_gesperrt', 'hausmeisterzugang_gesperrt', 'hausmeisterzugang_blockiert', 'وصول_المشرف_اتقفل', 'وصول_المشرف_اتقفل_نهائيا', 'وصول_مشرف_اتقفل_نهائيا' /* R104 */, 'sekretaer_access_gesperrt', 'sekretaer_portalzugang_gesperrt', 'sekretaer_portal_access_gesperrt', 'sekretaerzugang_gesperrt', 'sekretaerzugang_blockiert', 'وصول_السكرتير_اتقفل', 'وصول_السكرتير_اتقفل_نهائيا', 'وصول_سكرتير_اتقفل_نهائيا' /* R103 */, 'rektor_access_gesperrt', 'direktor_access_gesperrt', 'rektor_portalzugang_gesperrt', 'direktor_portalzugang_gesperrt', 'rektor_portal_access_gesperrt', 'direktor_portal_access_gesperrt', 'rektorzugang_gesperrt', 'direktorzugang_gesperrt', 'rektorzugang_blockiert', 'direktorzugang_blockiert' /* R102 */, 'وصول_المدير_اتقفل', 'وصول_الناظر_اتقفل', 'وصول_المدير_اتقفل_نهائيا', 'وصول_الناظر_اتقفل_نهائيا', 'وصول_مدير_اتقفل_نهائيا', 'وصول_ناظر_اتقفل_نهائيا' /* R101 */ /* R97 */,  'family_portal_access_blocked', 'وصول_بوابة_الأسرة_اتقفل', 'وصول_بوابة_الأسرة_اتقفل_نهائيا', 'familienportalzugang_blockiert' /* R85 */, 'guardian_portal_access_blocked', 'وصول_بوابة_ولي_الأمر_اتقفل', 'وصول_بوابة_ولي_الأمر_اتقفل_نهائيا', 'vormundportalzugang_blockiert', 'parent_portal_access_blocked', 'وصول_بوابة_الوالدين_اتقفل', 'وصول_بوابة_الوالدين_اتقفل_نهائيا', 'elternportalzugang_blockiert', 'student_portal_access_blocked', 'وصول_بوابة_الطالب_اتقفل', 'وصول_بوابة_الطالب_اتقفل_نهائيا', 'schuelerportalzugang_blockiert' /* R88 */] /* R75 */ /* R74 */ /* R73 */ /* R72 */ /* R71 */ /* R70 */ /* R69 */ /* R68 */ /* R67 */ // R56+R57+R58+R59+R60+R61+R62+R63+R64+R65+R66
    // R43/R44/R45/R46/R47
    .includes(tok34(item.status)));
const id34 = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const ts34 = (v: unknown): number => {
  const n = num34(v);
  if (n !== undefined && n > 0) return n < 1e11 ? n * 1000 : n;
  if (typeof v === 'string' && v.trim()) {
    const parsed = Date.parse(foldDigits34(v.trim()));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (v && typeof v === 'object') {
    const sec = num34((v as any).seconds ?? (v as any)._seconds);
    if (sec !== undefined && sec > 0) return sec * 1000;
  }
  return 0;
};
const status34 = (item: any): string => tok34(item?.status);
const attendance34 = (v: unknown): 'present' | 'absent' | 'late' | null => {
  const t = tok34(v);
  if (['present', 'حاضر', 'حاضرة', 'حاضره', 'موجود', 'موجودة', 'موجوده'].includes(t)) return 'present'; // R42
  if (['absent', 'غائب', 'غائبة', 'غايب', 'غايبة', 'غايبه'].includes(t)) return 'absent'; // R42 غايبة counted nothing
  if (['late', 'متأخر', 'متأخرة', 'متأخره', 'متاخر', 'متاخرة'].includes(t)) return 'late'; // R42
  return null;
};
const done34 = (v: unknown): boolean | null => {
  if (v === true) return true;
  if (v === false) return false;
  const t = tok34(v);
  if (['yes', 'true', 'done', 'نعم'].includes(t)) return true;
  if (['no', 'false', 'not_done', 'لا'].includes(t)) return false;
  return null;
};
/** Duplicate lesson ids (sync twins) double-counted attendance/homework.
 * One row per trimmed id; a live row beats a cancelled twin, a gone twin
 * never resurrects (gone rows are filtered before this runs). */
const dedupeLessons34 = <T extends { id?: unknown; status?: unknown }>(rows: T[]): T[] => {
  const byId = new Map<string, T>();
  const out: T[] = [];
  for (const row of rows || []) {
    const key = id34(row?.id);
    if (!key) { out.push(row); continue; }
    const prev = byId.get(key);
    if (!prev) { byId.set(key, row); out.push(row); continue; }
    if (status34(prev) === 'cancelled' && status34(row) !== 'cancelled') {
      out[out.indexOf(prev)] = row;
      byId.set(key, row);
    }
  }
  return out;
};
const hasSecretParam34 = (url: string): boolean =>
  /[?&#](zak|pwd|password|passcode|host_?token)=/i.test(url || '');

function normalizedGroupId(groupId: string | undefined | null): string | null {
  const v = typeof groupId === 'string' ? groupId.trim() : '';
  return v ? v : null;
}

export function isLessonForStudent(
  lesson: Pick<Lesson, 'groupId' | 'studentId'>,
  student: Pick<Student, 'id' | 'groupId'>
): boolean {
  if (id34(lesson.studentId)) return id34(lesson.studentId) === id34(student.id);
  const lessonGroup = normalizedGroupId(lesson.groupId);
  const studentGroup = normalizedGroupId(student.groupId);
  return lessonGroup !== null && lessonGroup === studentGroup;
}

/**
 * Hang hunt 2026-12-23: the publish pass builds a snapshot per
 * tokened student (71) over the SAME full-lessons array, and each
 * build re-filtered the whole history through goneFlag34 +
 * archivedFlag34 (each allocating ~100-field synonym arrays per
 * lesson) — ~17 s desktop total, ~0.3 s per student chunk. Bucket
 * the live lessons once per lessons-array identity (length-guarded,
 * same convention as the due/projection caches): group lessons
 * (no studentId) by group, 1:1 lessons by student, merged back in
 * original order. Result is identical to filtering with
 * isLessonForStudent + the gone/archived guards.
 */
interface LiveLessonBuckets {
  length: number;
  byGroup: Map<string, { l: Lesson; idx: number }[]>;
  byStudent: Map<string, { l: Lesson; idx: number }[]>;
}
const liveLessonBucketsCache = new WeakMap<Lesson[], LiveLessonBuckets>();
function liveStudentLessons(lessons: Lesson[], student: Student): Lesson[] {
  const list = Array.isArray(lessons) ? lessons : [];
  let buckets = liveLessonBucketsCache.get(list);
  if (!buckets || buckets.length !== list.length) {
    buckets = { length: list.length, byGroup: new Map(), byStudent: new Map() };
    list.forEach((l, idx) => {
      if (!l || goneFlag34(l) || archivedFlag34(l)) return; // R38
      const studentId = id34(l.studentId);
      if (studentId) {
        const arr = buckets!.byStudent.get(studentId);
        if (arr) arr.push({ l, idx }); else buckets!.byStudent.set(studentId, [{ l, idx }]);
        return;
      }
      const groupId = normalizedGroupId(l.groupId);
      if (!groupId) return;
      const arr = buckets!.byGroup.get(groupId);
      if (arr) arr.push({ l, idx }); else buckets!.byGroup.set(groupId, [{ l, idx }]);
    });
    liveLessonBucketsCache.set(list, buckets);
  }
  const own = buckets.byStudent.get(id34(student?.id)) || [];
  const studentGroup = normalizedGroupId(student?.groupId);
  const group = studentGroup ? buckets.byGroup.get(studentGroup) || [] : [];
  if (own.length === 0) return group.map((e) => e.l);
  if (group.length === 0) return own.map((e) => e.l);
  return [...own, ...group].sort((a, b) => a.idx - b.idx).map((e) => e.l);
}

/**
 * Placeholder "no homework" texts. The teacher's report flow writes these
 * when no homework was assigned — they must never appear as a homework row.
 * (Same set the report text layer knows: lessonUtils "does NOT print
 * 'لا يوجد واجب' / 'Keine Hausaufgabe' / 'None assigned'".) Compared
 * case-insensitively on the trimmed text.
 */
const NO_HOMEWORK_TEXTS = new Set([
  'لا يوجد واجب',
  'لا يوجد واجب سابق',
  'keine hausaufgabe',
  'keine hausaufgaben',
  'none assigned'
]);

const NO_HOMEWORK_TITLES = new Set(['keine hausaufgabe', 'none assigned']);

/**
 * Exported so the portal PAGE can apply the same check to a stale snapshot:
 * a snapshot written by an older client can still contain placeholder rows,
 * and the page must never render them regardless of snapshot age.
 */
export function isPlaceholderHomeworkRow(title: string, writtenText: string): boolean {
  if (NO_HOMEWORK_TEXTS.has(String(writtenText || '').trim().toLowerCase())) return true;
  if (NO_HOMEWORK_TITLES.has(String(title || '').trim().toLowerCase())) return true;
  return false;
}

/**
 * Drop placeholder "no homework" rows from any homework list (snapshot open
 * homework or a server-built DTO). The page renders only the returned rows.
 */
export function filterPortalHomeworkRows<
  T extends { title: string; writtenText: string }
>(rows: T[]): T[] {
  return (rows || []).filter((r) => !isPlaceholderHomeworkRow(r.title, r.writtenText));
}

/**
 * Comparison-only normalization for the homework title/body dedupe below:
 * trim, collapse whitespace, drop tatweel + Arabic diacritics and trailing
 * punctuation. Two texts that differ ONLY by those are the same homework
 * text written twice; genuinely different texts never normalize equal.
 */
export function normalizePortalHomeworkText(value: string): string {
  return String(value || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?؟،,;؛:…]+$/u, '')
    .trim()
    .toLowerCase();
}

/**
 * The report save writes the SAME homework text into homeworkTitle,
 * homeworkDescription and arabicHomeworkRequired (LessonControlModal), so
 * a snapshot row's title and writtenText are usually identical and the
 * portal rendered the text twice — bold title, then body (Abdo screenshot
 * 2026-12-18). Collapse an equal pair to ONE copy: the body (regular
 * weight) stays, the title clears; the page still shows date/status.
 * Distinct title+body both survive; an empty side stays empty.
 * Applied in the snapshot builder (future snapshots are clean) AND in the
 * portal page render (already-published snapshots heal on deploy, no
 * republish tap needed).
 */
export function dedupePortalHomeworkText(
  title: string,
  writtenText: string
): { title: string; writtenText: string } {
  const t = String(title || '').trim();
  const w = String(writtenText || '').trim();
  if (t && w && normalizePortalHomeworkText(t) === normalizePortalHomeworkText(w)) {
    return { title: '', writtenText: w };
  }
  return { title: t, writtenText: w };
}

/** Overall performance level → 1-5 (for the level trend). */
const LEVEL_TO_SCORE: Record<string, number> = {
  needs_support: 1,
  developing: 2,
  good: 3,
  very_good: 4,
  excellent: 5
};

/** Per-skill level enums → 1-5 (legacy reports only; rescaled ×2 to 0-10
 * when published so the portal has a single 0-10 scale). */
const SKILL_VALUE_MAPS: Record<string, Record<string, number>> = {
  participation: { active: 5, good: 4, quiet: 3, needs_encouragement: 2 },
  understanding: { excellent: 5, good: 4, developing: 3, needs_review: 2 },
  speaking: { confident: 5, good: 4, improving: 3, needs_practice: 2 },
  reading: { fluent: 5, good: 4, improving: 3, needs_practice: 2 },
  writing: { accurate: 5, good: 4, improving: 3, needs_practice: 2 },
  focus: { excellent: 5, good: 4, sometimes_distracted: 3, needs_more_focus: 2 }
};

const SKILL_KEYS = ['speaking', 'reading', 'writing', 'understanding', 'participation', 'focus', 'memorization', 'listening'] as const;

function validGrade(value: unknown): number | null {
  const parsed = num34(value);
  if (parsed === undefined) return null;
  if (parsed === -1) return null;
  if (parsed < 0 || parsed > 10) return null;
  return parsed;
}

/**
 * Rules-guard clamps (Taleen, 2026-12-03): Firestore rejects the WHOLE
 * snapshot when a single value breaks `isValidParentPortalSnapshot`
 * (firestore.rules) — e.g. `taught` over 2000 chars, `level.current` over
 * 32 chars, or a non-finite `amountDue` (NaN fails `amountDue >= 0`, and
 * the client SDK rejects NaN/Infinity as field values outright). The
 * builder applies these clamps before returning, so one bad value can
 * never fail the publish. Only values the rules would reject are clamped;
 * no section is dropped and no stored data is changed. Exported so tests
 * can pin the guard directly.
 */
export function clampSnapshotToRules(snapshot: ParentPortalSnapshotDoc): ParentPortalSnapshotDoc {
  const clampText = (value: string | null, maxChars: number): string | null =>
    value === null || value === undefined ? null : String(value).slice(0, maxChars);
  const clampAmount = (value: unknown): number => Math.max(0, money34(value));
  const clampCount = (value: unknown): number => Math.max(0, Math.floor(money34(value)));
  const capList = <T,>(value: T[] | null | undefined, cap: number): T[] =>
    Array.isArray(value) ? value.slice(0, cap) : [];
  // Team30 #19: clamp EVERY rules-checked field, not a subset — one
  // over-cap list / negative count / over-long status used to reject
  // the whole publish despite the "never fail" guarantee.
  const clamped: ParentPortalSnapshotDoc = {
    ...snapshot,
    studentId: String(snapshot.studentId || '').slice(0, 128),
    ownerUid: String(snapshot.ownerUid || '').slice(0, 128),
    groupId: String(snapshot.groupId || '').slice(0, 128) || 'ungrouped',
    student: {
      ...snapshot.student,
      name: String(snapshot.student?.name || '').trim().slice(0, 200) || '—',
      ...(snapshot.student?.nameAr !== undefined
        ? { nameAr: String(snapshot.student.nameAr || '').slice(0, 200) }
        : {}),
      ...(snapshot.student?.nameEn !== undefined
        ? { nameEn: String(snapshot.student.nameEn || '').slice(0, 200) }
        : {}),
      groupName: String(snapshot.student?.groupName || '').slice(0, 200)
    },
    openHomework: capList(snapshot.openHomework, 50),
    attendance: {
      ...snapshot.attendance,
      present: clampCount(snapshot.attendance?.present),
      absent: clampCount(snapshot.attendance?.absent),
      late: clampCount(snapshot.attendance?.late),
      ...(snapshot.attendance?.cancelled !== undefined
        ? { cancelled: clampCount(snapshot.attendance.cancelled) }
        : {}),
      last: capList(snapshot.attendance?.last, 20)
    },
    nextLesson:
      snapshot.nextLesson && typeof snapshot.nextLesson === 'object'
        ? snapshot.nextLesson
        : null,
    payment: {
      ...snapshot.payment,
      status: String(snapshot.payment?.status || '').trim().slice(0, 32) || 'pending',
      amountDue: clampAmount(snapshot.payment?.amountDue ?? 0),
      ...(snapshot.payment?.cycleTotal !== undefined
        ? { cycleTotal: clampAmount(snapshot.payment.cycleTotal) }
        : {}),
      ...(snapshot.payment?.cyclePaid !== undefined
        ? { cyclePaid: clampAmount(snapshot.payment.cyclePaid) }
        : {}),
      ...(snapshot.payment?.cycleDiscount !== undefined
        ? { cycleDiscount: clampAmount(snapshot.payment.cycleDiscount) }
        : {})
    },
    feedback:
      snapshot.feedback && typeof snapshot.feedback === 'object'
        ? { text: String(snapshot.feedback.text || '').slice(0, 2000) }
        : null,
    lastUpdatedAt:
      typeof snapshot.lastUpdatedAt === 'string' && snapshot.lastUpdatedAt
        ? snapshot.lastUpdatedAt.slice(0, 64)
        : new Date().toISOString(),
    level:
      snapshot.level && String(snapshot.level.current || '').trim()
        ? {
            current: String(snapshot.level.current).trim().slice(0, 32),
            date: String(snapshot.level.date || '').slice(0, 64),
            trend: capList(snapshot.level.trend, 4).map((v) => money34(v))
          }
        : null,
    skills: snapshot.skills
      ? capList(snapshot.skills, 8).map((skill) => ({
          key: String(skill?.key || '').slice(0, 64),
          value: Math.min(10, Math.max(0, money34(skill?.value)))
        }))
      : null,
    taught: clampText(snapshot.taught ?? null, 2000)
  };
  // Optional keys: added ONLY when present (absent stays absent —
  // Firestore rejects explicit undefined).
  if ('cycle' in snapshot) {
    const cycle = snapshot.cycle;
    clamped.cycle =
      cycle &&
      money34(cycle.current) >= 1 &&
      money34(cycle.total) >= 1
        ? { current: Math.floor(money34(cycle.current)), total: Math.floor(money34(cycle.total)) }
        : null;
  }
  const clampGrades = (
    rows: ParentPortalSnapshotDoc['dictationGrades'],
    cap: number
  ) =>
    capList(rows, cap).map((row) => ({
      ...row,
      date: String(row?.date || '').slice(0, 64),
      grade: Math.min(10, Math.max(0, money34(row?.grade)))
    }));
  if ('dictationGrades' in snapshot) {
    clamped.dictationGrades = snapshot.dictationGrades
      ? clampGrades(snapshot.dictationGrades, 3)
      : snapshot.dictationGrades;
  }
  if ('examGrades' in snapshot) {
    clamped.examGrades = snapshot.examGrades
      ? clampGrades(snapshot.examGrades, 2)
      : snapshot.examGrades;
  }
  if ('homeworkGrades' in snapshot) {
    clamped.homeworkGrades = snapshot.homeworkGrades
      ? clampGrades(snapshot.homeworkGrades, 3)
      : snapshot.homeworkGrades;
  }
  if ('nextLessons' in snapshot) {
    clamped.nextLessons = snapshot.nextLessons
      ? capList(snapshot.nextLessons, 3)
      : snapshot.nextLessons;
  }
  if ('lastPayment' in snapshot) {
    const lastPayment = snapshot.lastPayment;
    clamped.lastPayment =
      lastPayment && typeof lastPayment.date === 'string'
        ? { date: lastPayment.date.slice(0, 64), amount: clampAmount(lastPayment.amount) }
        : null;
  }
  if ('homeworkCompletion' in snapshot) {
    const completion = snapshot.homeworkCompletion;
    if (completion && money34(completion.total) >= 1) {
      const total = Math.floor(money34(completion.total));
      clamped.homeworkCompletion = {
        done: Math.min(total, clampCount(completion.done)),
        total
      };
    } else {
      clamped.homeworkCompletion = null;
    }
  }
  if ('recordings' in snapshot) {
    // Round34: recordings passed through RAW — a zak host link or secret
    // extra field in a cached/foreign snapshot rode into Firestore and
    // on to parents. Whitelist fields; drop secret/join urls.
    clamped.recordings = snapshot.recordings
      ? capList(snapshot.recordings, 20)
          .map((r: any) => {
            const cleanUrl = (u: unknown): string => {
              const t = typeof u === 'string' ? u.trim() : '';
              return t && /^https?:\/\//i.test(t) && !hasSecretParam34(t) && !isZoomJoinLinkUrl(t) ? t : '';
            };
            const url = cleanUrl(r?.url);
            if (!url) return null;
            return {
              date: String(r?.date || '').slice(0, 64),
              title: String(r?.title || '').slice(0, 200),
              url,
              ...(id34(r?.grainRecordingId) ? { grainRecordingId: id34(r.grainRecordingId).slice(0, 128) } : {}),
              grainUrl: cleanUrl(r?.grainUrl),
              ...(cleanUrl(r?.youtubeUrl) ? { youtubeUrl: cleanUrl(r.youtubeUrl) } : {}),
              ...(cleanUrl(r?.dailymotionUrl) ? { dailymotionUrl: cleanUrl(r.dailymotionUrl) } : {}),
              ...(cleanUrl(r?.telegramUrl) ? { telegramUrl: cleanUrl(r.telegramUrl) } : {}),
              ...(cleanUrl(r?.dailymotionEmbedUrl) ? { dailymotionEmbedUrl: cleanUrl(r.dailymotionEmbedUrl) } : {})
            };
          })
          .filter(Boolean) as ParentPortalSnapshotDoc['recordings']
      : snapshot.recordings;
  }
  if ('paymentHistory' in snapshot) {
    clamped.paymentHistory = snapshot.paymentHistory
      ? capList(snapshot.paymentHistory, 5).map((entry) => ({
          ...entry,
          date: String(entry?.date || '').slice(0, 64),
          amount: clampAmount(entry?.amount ?? 0)
        }))
      : snapshot.paymentHistory;
  }
  if (snapshot.certificates) {
    clamped.certificates = snapshot.certificates.slice(0, 5).map((c) => ({
      title: String(c.title || '').slice(0, 200),
      type: String(c.type || '').slice(0, 64),
      issueDate: String(c.issueDate || '').slice(0, 10),
      ...(c.score ? { score: String(c.score).slice(0, 64) } : {})
    }));
  }
  if (snapshot.feedbackHistory) {
    clamped.feedbackHistory = snapshot.feedbackHistory.slice(0, 3).map((f) => ({
      date: String(f.date || '').slice(0, 10),
      text: String(f.text || '').slice(0, 2000)
    }));
  }
  if (snapshot.taughtHistory) {
    clamped.taughtHistory = snapshot.taughtHistory.slice(0, 5).map((t) => ({
      date: String(t.date || '').slice(0, 10),
      ...(t.title ? { title: String(t.title).slice(0, 200) } : {}),
      text: String(t.text || '').slice(0, 2000)
    }));
  }
  if ('portalToken' in snapshot) {
    if (
      typeof snapshot.portalToken === 'string' &&
      snapshot.portalToken.length === 12 &&
      /^[A-Za-z0-9]+$/.test(snapshot.portalToken)
    ) {
      clamped.portalToken = snapshot.portalToken;
    } else {
      delete clamped.portalToken;
    }
  }
  return clamped;
}

/**
 * A2 (sixth-pass 2026-12-07): the student's earned certificates as
 * portal list entries — newest first, cap 5, list only (NO download
 * link: CertificateRecord carries no stored PDF URL). Deleted records
 * and records for other students are excluded; a record with no usable
 * title is skipped. The score is the record's score / gradeOrScore /
 * level / courseOrLevelTitle, whichever is present first — omitted when
 * the record carries none.
 */
export function buildPortalCertificateEntries(
  certificates: CertificateRecord[] | undefined,
  studentId: string
): ParentPortalCertificateEntry[] {
  if (!certificates || !studentId) return [];
  const seenCertIds = new Set<string>();
  return (certificates || [])
    .filter((c) => {
      if (!c || goneFlag34(c) || id34(c.studentId) !== id34(studentId)) return false;
      const key = id34((c as any).id);
      if (key && seenCertIds.has(key)) return false;
      if (key) seenCertIds.add(key);
      return true;
    })
    .sort((a, b) => {
      const dateCmp = String(b.issueDate || '').localeCompare(String(a.issueDate || ''));
      if (dateCmp !== 0) return dateCmp;
      return ts34((b as any).createdAt) - ts34((a as any).createdAt);
    })
    .slice(0, 5)
    .map((c) => {
      const score = String(c.score || c.gradeOrScore || c.level || c.courseOrLevelTitle || '').trim();
      return {
        title: String(c.title || '').trim(),
        type: String(c.certificateType || c.type || '').trim(),
        issueDate: String(c.issueDate || '').slice(0, 10),
        ...(score ? { score } : {})
      };
    })
    .filter((c) => c.title || c.type);
}

/**
 * A10 (sixth-pass 2026-12-07): an avatar URL is publishable ONLY as an
 * http(s) URL. A data URL (inline base64) would bloat the snapshot and
 * is never published — the field is simply omitted then.
 */
export function isPublishableAvatarUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim()) && !hasSecretParam34(value.trim());
}

/**
 * Strip the leading greeting from a generated teacher-feedback text for
 * the parent portal ("آخر ملاحظة من المعلم"). The Arabic generator always
 * opens with "السلام عليكم…" and ends the opener with ": " (see
 * feedbackGenerator.ts getArabicOpenersMale/Female, 7+7) — the portal
 * note should start at the sentence, not at the greeting. German/English
 * feedback has no opener, so it passes through unchanged. The WhatsApp
 * report message keeps its greeting: it reads generatedFeedback directly
 * and never goes through here. Never returns empty: if stripping would
 * leave nothing (opener-only text, or no ": " to cut at), the original
 * text is returned unchanged.
 */
export function stripFeedbackGreeting(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith('السلام')) return text;
  const idx = trimmed.indexOf(': ');
  if (idx === -1) return text;
  const rest = trimmed.slice(idx + 2).trim();
  if (!rest) return text;
  return rest;
}

/**
 * Hang hunt 2026-12-24 (team 3): pass-level facts the auto-publish
 * hook computes ONCE for all 71 students instead of every snapshot
 * build redoing them. `dueCycles` must be
 * calculateDuePaymentCycles(allStudents, groups, lessons, payments)
 * over the SAME arrays passed to the builder — the builder only
 * filters it to this student (the per-student `[student]` call it
 * replaces defeated the identity cache in paymentUtils with a fresh
 * one-element array every time: 71 full dues recomputes per pass).
 * `discoveredRecordings` is loadDiscoveredGrainRecordings(
 * { includeRemoved: true }) loaded once — it re-normalizes the whole
 * discovered list (and re-reads the removed-ids store) per call.
 * Omit either and the builder computes it exactly as before, so the
 * one-shot publish path is unchanged.
 */
export interface PortalSnapshotPrecomputed {
  dueCycles?: DuePaymentCycle[];
  discoveredRecordings?: ReturnType<typeof loadDiscoveredGrainRecordings>;
}

export function buildParentPortalSnapshotForStudent(
  student: Student,
  group: Group | undefined,
  lessons: Lesson[],
  groups: Group[],
  groupWeeklySessions: GroupWeeklySession[],
  payments?: PaymentRecord[],
  // Grain -> YouTube / Dailymotion mirrors (2026-12-05): when the caller
  // already holds them (the auto-publish hook prefetches one map per
  // student per pass; the one-shot wrapper below loads <=20), a recording
  // with a complete mirror is published with its provider URL. Omit it
  // and every recording keeps its Grain URL — the builder never reads
  // Firestore itself.
  recordingMirrors?: ReadonlyMap<string, RecordingMirror>,
  // Mirror provider (Dailymotion mirror, 2026-12-05): which provider's
  // URL `url` carries (primary per mirror_settings; 'both' maps to
  // YouTube — see resolveMirrorPrimaryProvider). Default
  // 'youtube' (S4, sixth-pass 2026-12-07). `dailymotionPlayerId` is the
  // runner-stored player id for the portal embed URL; omit it and no
  // embed URL is published.
  mirrorPrimaryProvider?: 'youtube' | 'dailymotion',
  dailymotionPlayerId?: string,
  // Earned certificates (A2, sixth-pass 2026-12-07): the teacher's
  // CertificateRecord[] for ALL students — the builder filters to this
  // student. Omit it and the snapshot carries no certificates field
  // (old behaviour); callers that hold the records (auto-pass hook,
  // one-shot wrapper) pass them through.
  certificates?: CertificateRecord[],
  // Home long-task fix 2026-12-23 + hang hunt 2026-12-24: pass-level
  // facts precomputed ONCE per publish pass over the full roster
  // (dueCycles + discoveredRecordings — see PortalSnapshotPrecomputed
  // above). The old per-student dues call passed a fresh [student]
  // array, which always missed paymentUtils' identity cache and
  // rescanned all lessons/payments per student (~978 ms/pass on
  // desktop). Omit it (one-shot callers) and the builder computes
  // for this student alone, as before.
  precomputed?: PortalSnapshotPrecomputed
): ParentPortalSnapshotDoc {
  const now = new Date();
  const todayStr = toLocalDateStr(now);
  const nowTime = todayTimeStr(now);

  const studentLessons = dedupeLessons34(liveStudentLessons(lessons || [], student));

  // S7-23/S7-24 (seventh-pass 2026-12-09): ONE eligibility predicate for
  // every report-derived section (homework, feedback, grades, level,
  // skills, taught, homework completion) and, minus the report
  // requirement, recordings: the lesson actually happened (completed,
  // not future-dated — a scheduled lesson carrying a report must not
  // publish grades/notes/homework/a recording today) and it is not from
  // before the student joined the group (pre-join homework/taught used
  // to leak; attendance/recordings/payments already had the join guard).
  // Review 13 #31: compare NORMALIZED dates — a DD/MM/YYYY future
  // lesson string-compared as "past" and published early.
  const isPastLessonDate = (l: Lesson): boolean => {
    const iso = normalizeDateToISO(l.date || '');
    return Boolean(iso) && iso <= todayStr;
  };
  const isEligiblePastLesson = (l: Lesson): boolean =>
    status34(l) === 'completed' &&
    isPastLessonDate(l) &&
    !isLessonBeforeStudentJoinedGroup(l, student);
  const isEligibleReportedLesson = (l: Lesson): boolean =>
    !!l.report && isEligiblePastLesson(l);

  // --- Attendance: past lessons with a report only (future lessons excluded).
  // Cancelled lessons are EXCLUDED from the counts and the last-list
  // (Abdo 2026-11-28 — a cancelled lesson is not an absence). They are
  // counted separately in `cancelled` and shown as one quiet line.
  // F-P2-14: only status === 'completed' counts as present/absent/late —
  // the app's StudentProfileModal counts exactly that, so a scheduled
  // lesson carrying a report (e.g. via the session-number edit path)
  // must not count here. Cancelled lessons stay in the list only so the
  // separate `cancelled` count below still sees them.
  let present = 0;
  let absent = 0;
  let late = 0;
  let cancelled = 0;
  const last: ParentPortalAttendanceEntry[] = [];
  const counted = studentLessons
    // X-P1-5: a group lesson completed before the student joined the group
    // is not theirs — it must not count as 'present' (or absent/late) here.
    // Private lessons name the student explicitly and are never bounded.
    .filter((l) => l.report && isPastLessonDate(l) && !isLessonBeforeStudentJoinedGroup(l, student) && (status34(l) === 'completed' || status34(l) === 'cancelled'))
    .sort((a, b) => (lessonKey(b) < lessonKey(a) ? -1 : lessonKey(b) > lessonKey(a) ? 1 : 0));
  // P3-45: no recorded entry for this student = UNKNOWN, never a
  // default 'present' shown to parents. Unknown lessons are left
  // out of the counts and the recent list entirely.
  const resolveAttendance = (l: Lesson): 'present' | 'absent' | 'late' | null => {
    const status =
      l.report?.studentAttendance?.[student.id] ||
      (id34(l.studentId) === id34(student.id) ? l.report?.attendanceStatus : undefined);
    return attendance34(status);
  };
  for (const l of counted) {
    if (status34(l) === 'cancelled') {
      cancelled += 1;
      continue;
    }
    const status = resolveAttendance(l);
    if (status === 'absent') absent += 1;
    else if (status === 'late') late += 1;
    else if (status === 'present') present += 1;
  }
  // A7 (sixth-pass 2026-12-07): up to 20 recent attendance entries
  // (was 5) — the page shows the newest 5 + a show-all toggle, and the
  // rules already allow attendance.last ≤ 20.
  for (const l of counted.filter((x) => status34(x) !== 'cancelled')) {
    const status = resolveAttendance(l);
    if (!status) continue;
    last.push({
      date: l.date,
      title: l.title || '',
      status
    });
    if (last.length >= 20) break;
  }

  // --- Open homework: latest lessons with written homework text.
  // Placeholder "no homework" rows are skipped entirely.
  // F-P2-8: cancelled lessons never supply homework — a lesson that did
  // not happen must not show its (retained) report homework to parents.
  const openHomework: ParentPortalHomeworkRow[] = [];
  const withHomework = studentLessons
    .filter(isEligibleReportedLesson)
    .sort((a, b) => (lessonKey(b) < lessonKey(a) ? -1 : lessonKey(b) > lessonKey(a) ? 1 : 0));
  // A lesson report's studentHomeworkDone/Grade check the homework due
  // AT that lesson (assigned earlier); its written text is the NEXT
  // assignment. Pairing them on one row showed the newest homework as
  // Done (Abdo 2026-12-09). Each assignment therefore takes done/grade
  // from the next reported lesson; with none yet it is upcoming.
  const reportedAsc = studentLessons
    .filter(isEligibleReportedLesson)
    .sort((a, b) => (lessonKey(a) < lessonKey(b) ? -1 : lessonKey(a) > lessonKey(b) ? 1 : 0));
  // FIX165-G (09 P3): one row per online assignment — the same
  // assignment re-attached in consecutive reports emitted duplicate
  // rows that ate the 5-row cap. withHomework is newest-first, so
  // keeping the first occurrence keeps the latest re-assignment.
  const seenHomeworkAssignmentIds = new Set<string>();
  for (const l of withHomework) {
    const writtenText = String(
      l.report?.arabicHomeworkRequired || l.report?.homeworkDescription || ''
    ).trim();
    if (!writtenText) continue;
    const rowAssignmentId = l.report?.onlineHomeworkAssignmentId
      ? String(l.report.onlineHomeworkAssignmentId)
      : null;
    const title = String(
      l.report?.onlineHomeworkTitle || l.report?.homeworkTitle || l.title || 'Hausaufgabe'
    );
    if (isPlaceholderHomeworkRow(title, writtenText)) continue;
    if (rowAssignmentId) {
      if (seenHomeworkAssignmentIds.has(rowAssignmentId)) continue;
      seenHomeworkAssignmentIds.add(rowAssignmentId);
    }
    // S7-21: the checking lesson is the next eligible lesson the student
    // did NOT miss AND that actually recorded a done/grade for them.
    // Absent at the first checking lesson used to freeze the row Pending
    // forever and swallow the grade recorded at the following lesson;
    // before such a lesson exists the assignment is still upcoming.
    const checking = reportedAsc.find(
      (x) =>
        lessonKey(x) > lessonKey(l) &&
        resolveAttendance(x) !== 'absent' &&
        (done34(x.report?.studentHomeworkDone?.[student.id]) !== null ||
          validGrade(x.report?.studentHomeworkGrade?.[student.id]) !== null)
    );
    // Title == written text (the common report-save shape) publishes ONE
    // copy — see dedupePortalHomeworkText.
    const deduped = dedupePortalHomeworkText(title, writtenText);
    openHomework.push({
      assignmentId: l.report?.onlineHomeworkAssignmentId
        ? String(l.report.onlineHomeworkAssignmentId)
        : null,
      title: deduped.title,
      writtenText: deduped.writtenText,
      date: l.date ? String(l.date) : null,
      deadline: null,
      shortId: l.report?.onlineHomeworkShortId
        ? String(l.report.onlineHomeworkShortId)
        : null,
      done: done34(checking?.report?.studentHomeworkDone?.[student.id]) === true,
      upcoming: !checking,
      grade: validGrade(checking?.report?.studentHomeworkGrade?.[student.id])
    });
    if (openHomework.length >= 5) break;
  }

  // --- Next lesson(s): primary projected lessons, fallback weekly schedule.
  // R38: a trashed/removed group resurrected its next lesson
  // (projector only knew archived spellings).
  const deadGroupIds34 = new Set([...(groups || []), ...(group ? [group] : [])]
    .filter((g: any) => goneFlag34(g) || archivedFlag34(g)).map((g: any) => id34(g.id)));
  let nextLesson: ParentPortalSnapshotDoc['nextLesson'] = null;
  let firstUpcoming: Lesson | null = null;
  let upcomingList: Lesson[] = [];
  try {
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 60);
    const projected = getProjectedLessonsForRange(
      todayStr,
      toLocalDateStr(end),
      groups || [],
      lessons || [],
      undefined,
      groupWeeklySessions || []
    );
    const upcoming = (projected || [])
      .filter((l) => {
        if (goneFlag34(l) || archivedFlag34(l) || deadGroupIds34.has(id34((l as any).groupId)) || !isLessonForStudent(l, student) || status34(l) !== 'scheduled' || !l.date) return false;
        // #29: normalized date + parsed minutes — a today lesson at
        // "3:00 PM" is upcoming at 09:00, not already past.
        const lessonDate = normalizeDateToISO(l.date) || l.date;
        if (!(lessonDate > todayStr
          || (lessonDate === todayStr && parseTime(l.time || '') >= parseTime(nowTime)))) return false;
        // Biweekly off-week: a projected group lesson is not this
        // student's next lesson. Their own 1:1 lesson and explicit
        // attendance snapshot membership always count.
        if (id34(l.studentId) === id34(student.id)) return true;
        if (l.report?.studentAttendance?.[student.id] !== undefined
          || (l as any).attendance?.[student.id] !== undefined) return true;
        return isStudentMatchingLessonWeek(student.scheduleRecurrence, lessonDate);
      })
      .sort((a, b) => (lessonKey(a) < lessonKey(b) ? -1 : lessonKey(a) > lessonKey(b) ? 1 : 0));
    upcomingList = upcoming as Lesson[];
    firstUpcoming = (upcoming[0] as Lesson) || null;
    if (firstUpcoming) {
      nextLesson = {
        date: firstUpcoming.date,
        time: firstUpcoming.time || '',
        type: String((firstUpcoming as any).type || ''),
        title: String(firstUpcoming.title || group?.name || '')
      };
    }
  } catch (err) {
    console.warn('Parent portal: projected-lessons lookup failed:', err);
  }
  // Weekly-schedule fallback stays group-only by construction: there is
  // no weekly schedule stored for a groupless (private) student — Student
  // has no schedule fields and GroupWeeklySession is keyed by groupId. A
  // private student's next lesson comes from the projected explicit
  // lessons above (matched by studentId via isLessonForStudent).
  if (!nextLesson && group && !deadGroupIds34.has(id34(group.id))) {
    try {
      const slot = getUpcomingGroupSchedule(group);
      // Fallback must not reintroduce the off-week lesson the
      // projected filter removed. Weekly group + biweekly student:
      // their next lesson is the same slot 7 days later. A biweekly
      // group slot on the student's opposite parity is not theirs.
      const slotDate = slot ? (slot.date || nextDateForWeekday(slot.day, slot.time, now)) : null;
      const groupRecurrence = (group as any).scheduleRecurrence;
      const shiftedSlotDate = slotDate && !isStudentMatchingLessonWeek(student.scheduleRecurrence, slotDate)
        && (!groupRecurrence || normalizeScheduleRecurrence(groupRecurrence) === 'weekly') // Round27 variant
        ? (() => { const d = new Date(`${slotDate}T00:00:00`); d.setDate(d.getDate() + 7); return toLocalDateStr(d); })()
        : slotDate;
      if (slot && shiftedSlotDate && isStudentMatchingLessonWeek(student.scheduleRecurrence, shiftedSlotDate)) {
        nextLesson = {
          // S7-2: slot.date is recurrence-aware (biweekly off-week = +7d).
          date: shiftedSlotDate,
          time: slot.time,
          // R1-25 (2026-12-06): never emit the pseudo-type 'group' here —
          // the portal used to render nextLesson.type raw, so a parent saw
          // the literal English word "group" on the next-lesson card. The
          // type must be a real LessonType ('online' | 'offline'); when the
          // group record has neither, '' renders no suffix at all.
          type: String((group as any).lessonType || (group as any).type || ''),
          title: String(group.name || '')
        };
      }
    } catch (err) {
      console.warn('Parent portal: weekly-schedule fallback failed:', err);
    }
  }
  const nextLessons: { date: string; time: string; type: string; title: string }[] =
    upcomingList.length > 0
      ? upcomingList.slice(0, 3).map((l) => ({
          date: l.date,
          time: l.time || '',
          type: String((l as any).type || ''),
          title: String(l.title || group?.name || '')
        }))
      : nextLesson
        ? [nextLesson]
        : [];

  // Anchor = newest non-cancelled reported lesson, fallback = next lesson.
  // (Used by the payment fallback below and by the cycle block.)
  // Review17 #5: a COMPLETED lesson without a report still happened —
  // Finance bills it, so it must anchor the portal's cycle position
  // too. The newest completed past lesson (report or not) wins over
  // an older reported one; attendance/feedback stay report-only.
  const newestCompleted = [...studentLessons]
    .filter((l) => isEligiblePastLesson(l))
    .sort((a, b) => (lessonKey(b) < lessonKey(a) ? -1 : lessonKey(b) > lessonKey(a) ? 1 : 0))[0];
  const anchorLesson =
    newestCompleted || counted.find((l) => status34(l) !== 'cancelled') || firstUpcoming || null;
  const safeCycleResolution = (
    l: Lesson
  ): ReturnType<typeof resolveLessonCycleNumber> | null => {
    try {
      return resolveLessonCycleNumber(l, lessons || [], { group, student } as any);
    } catch {
      return null;
    }
  };

  // --- Payment: the student's CURRENT cycle amount due (same as Finance).
  // A cycle student owes the whole cycle's net remaining amount (full
  // package price minus partial payments/discounts) — NOT one lesson's
  // slice. When no due cycle exists (e.g. mid-cycle, nothing billed yet),
  // the PP-F fallback below applies — never a stale lesson detail.
  let paymentStatus: string = tok34(student.paymentStatus) || 'pending';
  let amountDue = 0;
  const byDateDesc = [...studentLessons].sort((a, b) =>
    lessonKey(b) < lessonKey(a) ? -1 : lessonKey(b) > lessonKey(a) ? 1 : 0
  );
  let cycleAmount: number | null = null;
  let cyclePricing: ReturnType<typeof getStudentCyclePricing> | null = null;
  // W2 (payment-due timing flag): facts the cycleDue decision reuses —
  // set inside the branches below, read after the cycle block.
  // hasDueCycle: calculateDuePaymentCycles returned a due cycle for this
  // student (cycle complete / explicitly due / overdue / partial).
  // currentCycleHasBillable: the PP-F fallback found unpaid completed
  // lessons in the CURRENT cycle (the cycle has started).
  let hasDueCycle = false;
  // Sparse-unnumbered guard: a due cycle whose boundary is ambiguous
  // (needsSessionNumberReview) must not ask the parent for money that
  // may not be due yet — withheld below, Finance still flags it.
  let hasSessionReviewCycle = false;
  let currentCycleHasBillable = false;
  // A3 (sixth-pass 2026-12-07): sum of the due cycles' amountPaid, for
  // payment.cyclePaid below. currentCycleFullyPaid is set by the PP-F
  // fallback when every completed lesson of the current cycle is paid.
  let dueCyclePaidSum = 0;
  // Review19 #35: discounts on the due cycles — without this the
  // portal fee/paid/due line never added up when a discount existed.
  let dueCycleDiscountSum = 0;
  // Review18 #21: gross total of ALL due cycles — amountDue already
  // sums every due cycle, so the fee line beside it must too (two
  // unpaid 1600 cycles showed fee 1600 / paid 0 / due 3200).
  let dueCycleGrossSum = 0;
  let currentCycleFullyPaid = false;
  // Review 15 #18: paid-so-far inside the PP-F fallback (fully paid
  // lessons' slices + partial entries on billable ones) — cyclePaid
  // used to stay 0 here while amountDue already netted the partial.
  let fallbackCyclePaid = 0;
  try {
    cyclePricing = getStudentCyclePricing(student, group);
    if (cyclePricing.cycleLength > 1 && payments) {
      const dueCycles = (precomputed?.dueCycles
        ?? calculateDuePaymentCycles(
          [student],
          groups || [],
          lessons || [],
          payments
        )).filter((c) => id34(c.studentId) === id34(student.id));
      // N9-F10 + review 2026-12-15 P3-44: amountDue AND cyclePaid are
      // both CURRENT-group scoped — old-group historical cycles
      // (due_hist_*) priced the old group, not this cycle, while
      // cycleTotal below is the current cycle's price. Mixing
      // old-group amountDue with current-group paid read as nonsense.
      // With no current group known, keep the unfiltered set. Only
      // old-group cycles due => fall through to the current-cycle
      // fallback below (Finance still shows the old debt).
      const currentGroupId = group?.id || student.groupId || '';
      const currentDueCycles = dueCycles
        .filter((c) => !currentGroupId || c.groupId === currentGroupId);
      if (currentDueCycles.length > 0) {
        // Ambiguous-boundary cycles contribute paid/discount/gross
        // facts but NEVER an amountDue to the parent, and setting
        // cycleAmount (even 0) keeps the PP-F fallback from
        // re-deriving the same ambiguous amount below.
        const payableDueCycles = currentDueCycles
          .filter((c) => !c.needsSessionNumberReview);
        hasSessionReviewCycle = payableDueCycles.length < currentDueCycles.length;
        hasDueCycle = payableDueCycles.length > 0;
        dueCyclePaidSum = currentDueCycles
          .reduce((sum, c) => sum + money34(c.amountPaid), 0);
        dueCycleDiscountSum = currentDueCycles
          .reduce((sum, c) => sum + Math.max(0, money34(c.discountAmount)), 0);
        dueCycleGrossSum = currentDueCycles.reduce((sum, c) => sum + (
          money34(c.originalAmountDue) > 0
            ? money34(c.originalAmountDue)
            : money34(c.amountDue) + money34(c.amountPaid) + money34(c.discountAmount)
        ), 0);
        cycleAmount = payableDueCycles.reduce((sum, c) => sum + money34(c.amountDue), 0);
        paymentStatus = currentDueCycles.some((c) => money34(c.amountPaid) > 0)
          ? 'partial'
          : 'pending';
      }
    }
  } catch (err) {
    console.warn('Parent portal: cycle amount lookup failed:', err);
    cycleAmount = null;
  }
  if (cycleAmount !== null) {
    amountDue = cycleAmount;
  } else {
    // PP-F fallback (2026-11-28): the old fallback copied payment status +
    // amount from the NEWEST lesson with a studentPayments detail, whatever
    // cycle it belonged to. That leaked a previous cycle's 'paid' status
    // into the current cycle — and the amount it copied could be a Finance
    // split share (markCyclePaymentPaid writes amountDue = amountPaid /
    // lesson count, e.g. 800/5 = 160), not the lesson's price at all.
    // Adam showed "Paid · 160" for a cycle with 3 lessons taken and 0 paid.
    // The fallback is now cycle-scoped and evidence-based: only the CURRENT
    // cycle's completed lessons decide, and the amount always comes from
    // CURRENT pricing (pricePerSession), never from a frozen lesson field.
    const perSession = cyclePricing?.pricePerSession ?? 0;
    const anchorRes = anchorLesson ? safeCycleResolution(anchorLesson) : null;
    if (anchorRes) {
      const inCurrentCycle = (l: Lesson): boolean => {
        if (goneFlag34(l) || status34(l) === 'cancelled') return false;
        const res = safeCycleResolution(l);
        return !!res && !res.isExcluded && res.cycleIndex === anchorRes.cycleIndex;
      };
      const paidIds = new Set<string>();
      if (payments) {
        for (const p of payments) {
          if (!p || goneFlag34(p) || id34(p.studentId) !== id34(student.id)) continue;
          if (status34(p) !== 'paid' && status34(p) !== 'exempted' && tok34(p.paymentType) !== 'exemption') continue;
          (p.lessonIds || []).forEach((id) => paidIds.add(id34(id)));
          if (p.lessonId) paidIds.add(id34(p.lessonId));
        }
      }
      // R1-4: a paid bundle record settles its WHOLE cycle — a mid-cycle
      // lesson carrying a fabricated 'pending' entry still counts as paid
      // when its cycle is settled, so the portal never shows 'pending'
      // for a settled cycle.
      const settledPaidIds = expandPaidLessonIdsToCycles({
        student,
        group,
        lessons: lessons || [],
        payments: payments || [],
        paidLessonIds: paidIds
      });
      const isPaidForStudent = (l: Lesson): boolean => {
        if (settledPaidIds.has(l.id)) return true;
        // Same effective rule as Finance: offline auto-paid and
        // report-card paid settle the lesson; explicit unpaid sticks;
        // a groupless paid-on-0 stamp settles nothing.
        if (isGrouplessPaidOnZeroLesson(l, student.id)) return false;
        return isLessonEffectivelyPaidForStudent(l, student.id, {
          group,
          hasPrice: perSession > 0 || money34(l.amountDue) > 0,
        });
      };
      // P3-45 assessed (review 2026-12-15): missing entry defaults to
      // attended HERE deliberately — this is the billing predicate and
      // mirrors calculateDuePaymentCycles / Finance in-progress exactly
      // (same expression). Only an explicit 'absent' removes a
      // completed reported lesson from billing. The attendance DISPLAY
      // above (resolveAttendance) is stricter: unknown is not shown to
      // parents as 'present'. Offline auto-paid is unaffected: such a
      // lesson is settled via isPaidForStudent, never billable.
      const isAttended = (l: Lesson): boolean => {
        const att =
          l.report?.studentAttendance?.[student.id] ||
          l.report?.attendanceStatus ||
          'present';
        return attendance34(att) !== 'absent';
      };
      // Review 15 #1 + Review17 #5: billing uses the SAME eligibility
      // as every other portal section (not pre-join, not future-dated)
      // but a completed lesson counts with OR without a report
      // (Finance's due derivation never required one). An explicitly
      // exempted lesson/entry still owes nothing.
      const isBillingEligible = (l: Lesson): boolean => {
        if (!isEligiblePastLesson(l) || !isAttended(l)) return false;
        const entry: any = (l.studentPayments as any)?.[student.id]
          || (l.report?.studentPayments as any)?.[student.id];
        const entryStatus = tok34(entry?.paymentStatus || entry?.status);
        if (entryStatus === 'exempted') return false;
        // A stale top-level 'exempted' stamp does not settle a student
        // with an explicit unpaid entry (Finance due-cycle parity).
        if (tok34(l.paymentStatus) === 'exempted' && !entryStatus) return false;
        return true;
      };
      const completed = studentLessons
        .filter(inCurrentCycle)
        .filter(isBillingEligible);
      // FIX165 (team29 P2): advance credit covers completed lessons
      // exactly as Finance does — the fallback used to ignore it and
      // demand the whole cycle from prepaid (upfront) students.
      // Candidates span every cycle so credit allocates
      // chronologically, never stealing an earlier cycle's cover.
      const advanceCandidates = studentLessons
        .filter((l) => !goneFlag34(l) && status34(l) !== 'cancelled')
        .filter(isBillingEligible)
        .filter((l) => !isPaidForStudent(l))
        .sort((a, b) => (lessonKey(a) < lessonKey(b) ? -1 : lessonKey(a) > lessonKey(b) ? 1 : 0));
      const stillBillableIds = new Set(
        applyAdvanceCreditCoverage(
          student.id, payments || [], lessons || [], advanceCandidates,
          cyclePricing ? { amountDue: cyclePricing.amountDue, cycleLength: cyclePricing.cycleLength } : undefined
        ).map((l) => l.id)
      );
      const billable = completed.filter(
        (l) => !isPaidForStudent(l) && stillBillableIds.has(l.id));
      // FIX165: future-cycle remainder cash (pending record, money
      // paid, no lessons) nets off this cycle like Finance links it.
      const remainderCash = (payments || [])
        .filter((p) => p && !goneFlag34(p) && id34(p.studentId) === id34(student.id)
          && ['pending', 'not_yet'].includes(status34(p))
          && money34(p.amountPaid) > 0
          && (p.lessonDates || []).length === 0
          && ![...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]
            .some((id) => id && !id.startsWith('virtual_'))
          && (!p.groupId || !group?.id || p.groupId === group.id))
        .reduce((sum, p) => sum + money34(p.amountPaid), 0);
      if (billable.length > 0) {
        // W2: the current cycle has started (billable completed lessons)
        // — this is the fact the 'upfront' cycleDue rule reuses.
        // FIX165: set after remainder netting below — a fully
        // cash-covered cycle is not due now.
        // Review 2026-12-15 P2-11: one slice is only the plain
        // mid-cycle on_completion display. Per-lesson students owe
        // every unpaid lesson; upfront students owe the whole cycle
        // remaining; a mid-cycle PARTIAL (some lessons paid) owes
        // the cycle balance. All from CURRENT pricing, never invented.
        const entryPaidOf = (l: Lesson): number => {
          const e: any = (l.studentPayments as any)?.[student.id]
            || (l.report?.studentPayments as any)?.[student.id];
          return Math.max(0, money34(e?.amountPaid ?? e?.amount));
        };
        const paidCompletedCount = completed.length - billable.length;
        const partialPaidOnBillable = billable.reduce((sum, l) => sum + entryPaidOf(l), 0);
        // #18: same two terms amountDue nets out below, so
        // cyclePaid + amountDue = cycleTotal on a partial cycle.
        fallbackCyclePaid = paidCompletedCount * perSession + partialPaidOnBillable;
        if (!cyclePricing || cyclePricing.cycleLength <= 1) {
          amountDue = Math.max(0, billable.length * perSession - partialPaidOnBillable);
          paymentStatus = partialPaidOnBillable > 0 ? 'partial' : 'pending';
        } else if (resolvePaymentDueTiming(student) === 'upfront' || paidCompletedCount > 0 || partialPaidOnBillable > 0) {
          amountDue = Math.max(0, (cyclePricing.amountDue || 0)
            - paidCompletedCount * perSession - partialPaidOnBillable);
          paymentStatus = (paidCompletedCount > 0 || partialPaidOnBillable > 0) ? 'partial' : 'pending';
        } else {
          paymentStatus = 'pending';
          amountDue = perSession;
        }
        // FIX165: net future-cycle remainder cash; only the applied
        // part counts toward cyclePaid (excess stays future credit).
        if (remainderCash > 0 && amountDue > 0) {
          const applied = Math.min(remainderCash, amountDue);
          amountDue = Math.round((amountDue - applied) * 100) / 100;
          fallbackCyclePaid += applied;
          if (paymentStatus === 'pending') paymentStatus = 'partial';
        }
        currentCycleHasBillable = amountDue > 0;
      } else if (completed.length > 0) {
        // Every completed lesson of the current cycle is paid
        // (including advance-covered — FIX165). cyclePaid shows the
        // covered share, not a full cycle prepaid halfway through.
        currentCycleFullyPaid = true;
        fallbackCyclePaid = completed.length * perSession;
        paymentStatus = 'paid';
        amountDue = 0;
      } else {
        // OLD-PP-S4: no completed lesson in the current cycle yet —
        // nothing owed so far, so amountDue is 0, NOT one slice. The old
        // code kept the stored status ('pending' by default) AND set
        // amountDue = perSession, so parents of a student who had not
        // taken a lesson yet saw "pending · one lesson slice".
        // (The stored status is still kept — only the amount is fixed.)
        amountDue = 0;
      }
    } else {
      // OLD-PP-S4: no anchor lesson at all (no reported lessons) — same
      // as above: nothing taken yet, nothing owed, amountDue is 0.
      amountDue = 0;
    }
  }
  // A paid (or exempted) student never shows an amount due.
  if (paymentStatus === 'paid' || paymentStatus === 'exempted') {
    amountDue = 0;
  }

  // A3 (sixth-pass 2026-12-07): full cycle fee + paid-so-far, shown next
  // to the amount due — ONLY when a real cycle price exists
  // (cycleLength > 1 and a positive price from getStudentCyclePricing).
  // Per-lesson students (cycleLength 1) and fee-not-set students (price
  // 0) carry neither field — never an invented price. cyclePaid is the
  // due cycles' amountPaid while a cycle is due, the full total when the
  // current cycle is fully paid, and 0 while nothing is paid yet.
  let cycleTotal: number | undefined;
  let cyclePaid: number | undefined;
  let cycleDiscount: number | undefined;
  if (cyclePricing && cyclePricing.cycleLength > 1 && (cyclePricing.amountDue || 0) > 0) {
    // Review18 #21: while cycles are due, the fee total is the gross
    // of those same due cycles (amountDue sums them all) — fee, paid
    // and due then add up instead of mixing two cycles of debt with
    // one cycle of fee. Mid-cycle (nothing due yet) it stays the
    // current cycle's price.
    cycleTotal = (hasDueCycle || hasSessionReviewCycle) && dueCycleGrossSum > 0
      ? dueCycleGrossSum
      : cyclePricing.amountDue;
    cyclePaid = hasDueCycle || hasSessionReviewCycle
      // N9-F10: never show more paid than the displayed total costs.
      ? Math.min(cycleTotal, Math.max(0, dueCyclePaidSum))
      : fallbackCyclePaid > 0
        // #18 + FIX165: show what was actually paid/covered.
        ? Math.min(cycleTotal, Math.max(0, fallbackCyclePaid))
        : currentCycleFullyPaid
          ? cycleTotal
          : 0;
    // Review19 #35: fee − discount − paid = due must hold on screen.
    // (Session-review cycle: due is withheld at 0 on purpose, so the
    // identity intentionally does not demand the ambiguous remainder.)
    cycleDiscount = hasDueCycle || hasSessionReviewCycle
      ? Math.min(cycleTotal, Math.max(0, dueCycleDiscountSum))
      : 0;
  }

  // --- Latest feedback text (newest report first) + note history (A4).
  // P1-3: a lesson the student was ABSENT from never supplies feedback —
  // the parent would read praise about a lesson the child never attended.
  // (Save-time strip covers new reports; this guards reports saved before
  // the strip existed.)
  // A4 (sixth-pass 2026-12-07): the same loop collects the last 3 notes
  // with dates (feedbackHistory) — same guards, same greeting strip.
  // feedback stays the newest entry; the page renders the previous two
  // underneath it.
  let feedback: { text: string } | null = null;
  const feedbackHistory: ParentPortalFeedbackHistoryEntry[] = [];
  for (const l of byDateDesc) {
    // F-P2-8/S7-24: only an eligible reported lesson supplies feedback —
    // a cancelled/future/pre-join lesson's retained praise is not theirs.
    if (!isEligibleReportedLesson(l)) continue;
    if (resolveAttendance(l) === 'absent') continue;
    const perf = l.report?.studentPerformance?.[student.id];
    const fb: any = perf?.generatedFeedback;
    const text =
      typeof fb === 'string' ? fb : typeof fb?.parent === 'string' ? fb.parent : '';
    if (text.trim()) {
      // Abdo 2026-12-04: no greeting in the portal note — the generated
      // Arabic feedback opens with "السلام عليكم…: " and the portal shows
      // the note bare. The WhatsApp report reads generatedFeedback
      // directly, so its greeting is untouched.
      const clean = stripFeedbackGreeting(text.trim());
      if (feedbackHistory.length < 3) {
        feedbackHistory.push({ date: l.date, text: clean });
      }
      if (!feedback) {
        feedback = { text: clean };
      }
      if (feedbackHistory.length >= 3) break;
    }
  }

  // --- Payment cycle: which session of the cycle the student is on.
  // Anchor = newest non-cancelled reported lesson, fallback = next lesson.
  // Null for per-lesson groups (no cycle).
  // UNIFIED numbering (2026-12-11): the portal shows the STORED session number,
  // same as the teacher app. (cycleIndex grouping for payments below still
  // uses the chronological engine — stored numbers repeat every cycle, so
  // they cannot identify which cycle a lesson belongs to.)
  let cycle: { current: number; total: number } | null = null;
  try {
    const anchor = anchorLesson;
    const resolution = resolveLessonCycleNumber(anchor, lessons || [], {
      group,
      student
    } as any);
    if (!resolution.isPerLesson && resolution.sessionNumber >= 1) {
      const current = getLessonSessionNumber(anchor, lessons || [], { group, student } as any);
      cycle = { current, total: resolution.totalCycleSessions };
    }
  } catch (err) {
    console.warn('Parent portal: cycle resolution failed:', err);
  }

  // --- Payment-due timing flag (W2): which timing applies, and whether
  // money is due NOW. Emitted inside the payment map (no top-level key —
  // a new top-level snapshot key would need a Firestore rules change;
  // fields inside the payment map need none: the rules only check
  // payment.status / payment.amountDue).
  // dueTiming resolves the student's paymentDueTiming (W1 field; absent
  // on old students → 'on_completion' via resolvePaymentDueTiming).
  // cycleDue decision table (reuses the facts above, never recomputes
  // Finance's rule):
  //   due cycle exists (hasDueCycle) .................... due
  //   per-lesson student (cycle === null) ............... due — each
  //     lesson is its own cycle
  //   'upfront' + current cycle started (billable > 0) ... due
  //   'on_completion' mid-cycle, nothing paid yet ........ NOT due — even
  //     though paymentStatus is 'pending' and amountDue is one slice
  //     (the slice is the upcoming amount, not money due now)
  //   nothing taken yet (no due cycle, no billable lesson) . NOT due
  // status / amountDue are NOT changed here — Finance and the MCP keep
  // reading them exactly as today.
  const dueTiming: PaymentDueTiming = resolvePaymentDueTiming(student);
  const cycleDue: boolean =
    hasDueCycle || cycle === null || (dueTiming === 'upfront' && currentCycleHasBillable);

  // --- Grades, level, skills, taught: newest reported lessons first.
  // F-P2-8: cancelled lessons are excluded here — cancelLesson keeps the
  // report's grades/performance/homework and only clears attendance, so
  // without this check a cancelled lesson's retained grades, level,
  // skills and "what was explained" would still reach the parents.
  // (The taught loop below is guarded by this same list, so
  // resolveTaughtTodayTopic's fallback to lesson.topic can no longer
  // surface a cancelled lesson's topic either.)
  const reportedDesc = byDateDesc.filter(isEligibleReportedLesson);
  const dictationGrades: ParentPortalGradeEntry[] = [];
  const examGrades: ParentPortalGradeEntry[] = [];
  const homeworkGrades: ParentPortalGradeEntry[] = [];
  for (const l of reportedDesc) {
    // F-P2-6: a lesson the student was ABSENT from never supplies grades
    // — the save-time strip deletes these fields for new reports, but a
    // report saved before the strip still carries the old grades, and
    // they reached the portal. (Ratings :449-451 and level/skills
    // :515-516 already had this filter; the grade loops did not.)
    if (resolveAttendance(l) === 'absent') continue;
    if (dictationGrades.length < 3) {
      const g = validGrade(l.report?.studentDictationGrade?.[student.id]);
      if (g !== null) {
        dictationGrades.push({ date: l.date, title: l.title || '', grade: g });
      }
    }
    if (examGrades.length < 2) {
      const g = validGrade(l.report?.studentExamGrade?.[student.id]);
      if (g !== null) {
        examGrades.push({ date: l.date, title: l.title || '', grade: g });
      }
    }
    if (homeworkGrades.length < 3) {
      // A homework grade only counts when the homework was actually done —
      // the modal strips stale grades at save, and this guard covers any
      // report saved before that strip existed.
      if (done34(l.report?.studentHomeworkDone?.[student.id]) === true) {
        const g = validGrade(l.report?.studentHomeworkGrade?.[student.id]);
        if (g !== null) {
          homeworkGrades.push({ date: l.date, title: l.title || '', grade: g });
        }
      }
    }
    if (dictationGrades.length >= 3 && examGrades.length >= 2 && homeworkGrades.length >= 3) break;
  }

  // Academic level: newest lesson with a performance level for this student.
  // P1-3: lessons the student was ABSENT from are excluded — their skills
  // (incl. the auto-10s) and level must never reach the parent portal.
  let level: { current: string; date: string; trend: number[] } | null = null;
  let skills: ParentPortalSkillEntry[] | null = null;
  const withLevel = reportedDesc.filter(
    (l) => l.report?.studentPerformance?.[student.id]?.level && resolveAttendance(l) !== 'absent'
  );
  if (withLevel.length > 0) {
    const newest = withLevel[0];
    const perf = newest.report!.studentPerformance![student.id]!;
    level = {
      current: tok34(perf.level) || String(perf.level),
      date: newest.date,
      trend: withLevel
        .slice(0, 4)
        .map((l) => LEVEL_TO_SCORE[tok34(l.report!.studentPerformance![student.id]!.level)] || 0)
        .filter((v) => v > 0)
        .reverse()
    };
    const mapped: ParentPortalSkillEntry[] = [];
    for (const key of SKILL_KEYS) {
      // Numeric 0-10 slider ratings win; legacy qualitative values are
      // rescaled ×2 (5→10, 4→8, 3→6, 2→4) so old reports keep rendering
      // on the same 0-10 scale.
      const numeric = num34((perf as any)[`${key}Score`]);
      if (numeric !== undefined && numeric >= 0 && numeric <= 10) {
        mapped.push({ key, value: numeric });
        continue;
      }
      const raw = (perf as any)[key];
      const value = typeof raw === 'string' ? SKILL_VALUE_MAPS[key]?.[tok34(raw)] : undefined;
      if (typeof value === 'number') mapped.push({ key, value: value * 2 });
    }
    skills = mapped.length > 0 ? mapped : null;
  }

  // What was taught in the newest reported lesson (+ history, A5).
  // Single source of truth: resolveTaughtTodayTopic — it uses ONLY
  // arabicTopicsExplained / lesson.topic and NEVER falls back to
  // report.teacherNotes (teacher-private notes must never reach parents).
  // The hand-rolled fallback chain here used to include teacherNotes.
  // A5 (sixth-pass 2026-12-07): the same loop collects the taught text
  // of the last 5 reported lessons (taughtHistory, newest first) — the
  // home "taught" card keeps showing the newest one, and the page lists
  // the earlier ones underneath with dates.
  let taught: string | null = null;
  const taughtHistory: ParentPortalTaughtHistoryEntry[] = [];
  for (const l of reportedDesc) {
    const { text } = resolveTaughtTodayTopic(l);
    if (!text) continue;
    // P2-13 (re-review 2026-12-01): a topic copied from the teacher-private
    // notes (pre-X-P1-2 lessons) must not reach parents. Only the topic
    // fallback is suspect — a text from arabicTopicsExplained is
    // parent-facing by design, so it is kept even if it matches the notes.
    const fromTopicFallback = !(l.report?.arabicTopicsExplained || '').trim();
    if (fromTopicFallback && isLessonTopicLeakedFromTeacherNotes(l)) continue;
    if (taughtHistory.length < 5) {
      taughtHistory.push({ date: l.date, title: l.title || '', text });
    }
    if (taught === null) {
      taught = text;
    }
    if (taughtHistory.length >= 5) break;
  }

  // --- Payment history: last 5 paid entries, newest first, from BOTH the
  // lesson-report source and the Finance payment records the publisher
  // already receives (the hook passes `payments` through). F-P2-7: a cycle
  // paid via Finance writes the payment record, but the report copy only
  // ever held the per-lesson split share — and in the Finance shape
  // (`paymentStatus` / `amountPaid`) that the old report-only loop did
  // not recognise (`status` / `amount`) — so Finance-paid cycles showed
  // no last payment (or a stale one). The two sources are deduped per
  // lesson: a lesson covered by a Finance payment record is represented
  // once, by that record (whole amount, payment date); report details are
  // used only for lessons no record covers. lastPayment is the newest
  // FULLY-paid entry of the whole merged list (A8 + N9-F9) — it can sit
  // beyond the 5 shown history entries when those are all partials.
  // A8 (sixth-pass 2026-12-07): partial records join the history, but
  // they are NOT "last payment" entries — lastPayment is the newest
  // FULLY-paid entry (a partial's own date/amount must never read as
  // "last payment"). Report-derived entries carry no status and count
  // as paid, as before.
  const paymentHistory: ParentPortalPaymentHistoryEntry[] = [];
  // N9-F9: the newest FULLY-paid entry from the PRE-CAP merged list —
  // the newest 5 history entries can all be partials while an older
  // fully-paid entry exists, and lastPayment must still find it.
  let newestFullyPaidEntry: { date: string; amount: number } | null = null;
  {
    const coveredLessonIds = new Set<string>();
    const recordEntries: ParentPortalPaymentHistoryEntry[] = [];
    if (payments) {
      for (const p of payments) {
        if (!p || goneFlag34(p) || id34(p.studentId) !== id34(student.id)) continue;
        // A8 (sixth-pass 2026-12-07): partial payments ARE history now
        // (status === 'partial' with amountPaid > 0 only — a 0-amount
        // can never look like a payment). Fully-paid records as before.
        if (status34(p) !== 'paid' && status34(p) !== 'partial') continue;
        // Review 13 #32: zero is never a payment — a 0-amount 'paid'
        // record must not become "last payment: 0 EGP" (partials were
        // already guarded; fully-paid records were not).
        const recordAmount = money34(p.amountPaid ?? p.amount);
        if (!(recordAmount > 0)) continue;
        const date = String(p.paidDate || p.createdAt || p.dueDate || '').slice(0, 10);
        if (!date) continue;
        // #32: a record covering ONLY cancelled lessons is not payment
        // history for a lesson that never happened.
        const coveredIds = [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])].map(id34).filter(Boolean);
        if (
          coveredIds.length > 0 &&
          coveredIds.every((id) => {
            const covered = studentLessons.find((l) => id34(l.id) === id);
            return covered && status34(covered) === 'cancelled';
          })
        ) {
          continue;
        }
        (p.lessonIds || []).forEach((id) => {
          if (id34(id)) coveredLessonIds.add(id34(id));
        });
        if (p.lessonId) coveredLessonIds.add(id34(p.lessonId));
        // Push 17: record-derived entries carry the record id, the lesson
        // ids the record covers, and the record creation time, so the MCP
        // get_payments_overview tool can return record-level detail and
        // Abdo can tell duplicate records apart. createdAt is included
        // only when present — Firestore rejects undefined field values.
        // lessonIds is always an array (possibly empty) per the entry shape.
        const lessonIds = [
          ...new Set([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])].map(id34).filter(Boolean))
        ];
        recordEntries.push({
          date,
          amount: recordAmount,
          id: p.id,
          lessonIds,
          // Push 19: emit the record's real status so the MCP
          // get_payments_overview tool can return it (entry.status ??
          // 'paid'). Only record-derived entries carry status; report
          // entries below never do.
          status: status34(p) as typeof p.status,
          ...(p.createdAt ? { createdAt: p.createdAt } : {})
        });
      }
    }
    const reportEntries: ParentPortalPaymentHistoryEntry[] = [];
    for (const l of byDateDesc) {
      if (status34(l) === 'cancelled') continue;
      if (isLessonBeforeStudentJoinedGroup(l, student)) continue;
      if (coveredLessonIds.has(id34(l.id))) continue;
      const detail = l.report?.studentPayments?.[student.id];
      if (detail && tok34(detail.status) === 'paid' && money34(detail.amount) > 0) {
        // Push 17: report-derived entries carry the lesson id so the MCP
        // tool can link the payment back to its lesson.
        reportEntries.push({ date: l.date, amount: money34(detail.amount), lessonIds: [l.id] });
      }
    }
    const merged = [...recordEntries, ...reportEntries].sort((a, b) => {
      const ka = normalizeDateToISO(a.date) || a.date;
      const kb = normalizeDateToISO(b.date) || b.date;
      return ka < kb ? 1 : ka > kb ? -1 : 0;
    });
    // N9-F9: capture the newest fully-paid entry BEFORE the 5-entry cap
    // below — paymentHistory alone can no longer answer this.
    if (!newestFullyPaidEntry) {
      const full = merged.find((e) => tok34(e.status) !== 'partial');
      if (full) newestFullyPaidEntry = { date: full.date, amount: full.amount };
    }
    paymentHistory.push(...merged.slice(0, 5));
  }
  // lastPayment stays {date, amount} only — the record ids live on the
  // history entries, not on lastPayment (the parent DTO copies it as-is).
  // A8: the newest FULLY-paid entry, not history[0] — history[0] may
  // now be a partial record, which must never read as "last payment".
  // N9-F9: from the pre-cap merged list (newestFullyPaidEntry above) —
  // the capped 5-entry history can be all partials.
  const lastPayment: { date: string; amount: number } | null = newestFullyPaidEntry;

  // --- Homework completion: last 10 countable reported lessons.
  // F-P2-6: a lesson the student was ABSENT from is not countable at
  // all — the save-time strip deletes studentHomeworkDone for absent
  // students, but a report saved before the strip still carries 'yes',
  // and that stale 'yes' inflated the completion rate. (Same absent
  // filter the ratings and level/skills loops already had.)
  let homeworkCompletion: { done: number; total: number } | null = null;
  {
    let done = 0;
    let total = 0;
    for (const l of reportedDesc) {
      if (resolveAttendance(l) === 'absent') continue;
      const v = done34(l.report?.studentHomeworkDone?.[student.id]);
      if (v === null) continue;
      total += 1;
      if (v) done += 1;
      if (total >= 10) break;
    }
    if (total > 0) homeworkCompletion = { done, total };
  }

  // --- Recordings: past lesson video links only (never a live join link).
  // P8 (fifth-pass review 2026-12-07): the share classification for the
  // gate below comes from the discovered-recordings list, loaded ONCE
  // per snapshot (not per slot) — getLessonRecordingShareClassification
  // reads lesson.grainMeta first and only falls back to this list. A
  // load failure degrades to [] (every Grain link then reads 'unknown'
  // and is gated out until its mirror completes — the safe direction).
  let discoveredRecordings: ReturnType<typeof loadDiscoveredGrainRecordings> =
    precomputed?.discoveredRecordings ?? [];
  if (!precomputed?.discoveredRecordings) {
    try {
      discoveredRecordings = loadDiscoveredGrainRecordings({ includeRemoved: true });
    } catch {
      discoveredRecordings = [];
    }
  }
  const recordings: ParentPortalRecordingEntry[] = [];
  for (const l of byDateDesc) {
    // P2-10/X-P1-5/S7-24: only an eligible past lesson's recording
    // reaches parents — cancelled, future/scheduled and pre-join
    // lessons never publish one.
    if (!isEligiblePastLesson(l)) continue;
    // N5 (third-pass review 2026-12-07): one entry per recording slot.
    // The old loop picked ONE url per lesson (recordingLink, else
    // recordingLink2 as a fallback), so part 2 — the last ~20 min of
    // every 60-min Zoom lesson — never reached parents even though its
    // mirrors exist. Each slot gets its own entry, its own Grain id and
    // its own mirror resolution; part 2's title carries "— الجزء الثاني".
    // Same slot rule as getLessonSnapshotRecordingGrainIds in
    // recordingMirrorCore (used by collectStudentSnapshotMirrorIds for
    // the one-shot prefetch) — keep the two in agreement.
    const slots: Array<{
      url: string;
      grainRecordingId: string;
      grainRecordingUrl: string;
      slot: 'part1' | 'part2';
    }> = [];
    // A legacy polluted recordingLink (homework/material URL harvested
    // before P19) is not a recording: fall back to the matched Grain
    // URL when grainMeta knows it, else the slot is dropped below.
    const rawUrl1 = String(l.report?.recordingLink || (l as any).recordingLink || '').trim();
    // Review 12 #14: part 1 known ONLY via grainMeta (report slot empty)
    // was dropped, so parents saw "part 2" alone. Fall back to the
    // grainMeta URL whenever the report slot is empty, polluted, or a
    // Zoom join link (#21) — mirroring the part-2 slot below.
    const grainUrl1 = String(l.grainMeta?.recordingUrl || '').trim();
    const url1 =
      rawUrl1 && isRecordingHostUrl(rawUrl1) && !isZoomJoinLinkUrl(rawUrl1)
        ? rawUrl1
        : grainUrl1 || rawUrl1;
    // army20 #2: id-only slot (no URL anywhere) still publishes via
    // its complete mirror — keep in agreement with the collector.
    if (url1 || String(l.grainMeta?.recordingId || '').trim()) {
      slots.push({
        url: url1,
        grainRecordingId: String(l.grainMeta?.recordingId || '').trim(),
        grainRecordingUrl: String(l.grainMeta?.recordingUrl || '').trim(),
        slot: 'part1'
      });
    }
    const rawUrl2 = String(l.report?.recordingLink2 || (l as any).recordingLink2 || '').trim();
    const url2 =
      rawUrl2 && isRecordingHostUrl(rawUrl2) && !isZoomJoinLinkUrl(rawUrl2)
        ? rawUrl2
        : String(l.grainMeta?.recordingUrlPart2 || '').trim() || rawUrl2;
    if ((url2 && url2 !== url1) || (!url2 && String(l.grainMeta?.recordingIdPart2 || '').trim())) {
      slots.push({
        url: url2,
        grainRecordingId: String(l.grainMeta?.recordingIdPart2 || '').trim(),
        grainRecordingUrl: String(l.grainMeta?.recordingUrlPart2 || '').trim(),
        slot: 'part2'
      });
    }
    for (const slot of slots) {
      const rawUrl = slot.url;
      // Grain -> YouTube / Dailymotion mirror (2026-12-05): a complete
      // mirror swaps the 30-day Grain link for the permanent provider
      // link; without one the Grain URL stays (fallback). The swap only
      // applies to the slot's own matched Grain recording — see
      // resolveRecordingUrlWithMirror. Each entry also carries the
      // per-provider URLs (youtubeUrl / dailymotionUrl / telegramUrl), the raw Grain URL
      // (grainUrl), and the Dailymotion embed URL when the runner has
      // stored a player id — the portal shows a Server button per
      // provider and hides the Grain button once any mirror is complete.
      const grainRef = slot.grainRecordingId
        ? {
            grainRecordingId: slot.grainRecordingId,
            grainRecordingUrl: slot.grainRecordingUrl,
            slot: slot.slot
          }
        : null;
      const mirror = grainRef ? recordingMirrors?.get(grainRef.grainRecordingId) : undefined;
      const providerUrls = mirror ? getCompleteProviderUrls(mirror) : {};
      // P8 (fifth-pass review 2026-12-07): the SAME gate the parent
      // report applies (buildMultiLessonParentReportData) — a Grain link
      // reaches parents ONLY when its share classification is
      // 'public_access_verified'. The portal used to publish every Grain
      // link unchecked, so parents got a Grain button that hit a login
      // wall whenever Grain had never confirmed the share public (or
      // returned no share state at all — 'unknown' is NOT public). A
      // complete mirror bypasses the gate: the provider URL is
      // parent-accessible without any Grain login, so the entry is
      // published with the mirror URL instead. Without a mirror and
      // without a verified-public Grain link the slot is dropped
      // entirely — it reappears on the next publish once the mirror
      // completes. Non-Grain URLs (e.g. a teacher-pasted YouTube link)
      // are untouched by this gate, exactly like the report.
      // Non-recording URLs (homework/material links) never publish as
      // recordings; a complete mirror still publishes via providerUrls.
      // Id-only / non-URL slot: only a complete mirror can carry it.
      if (Object.keys(providerUrls).length === 0 && (!rawUrl || !/^https?:\/\//i.test(rawUrl))) continue;
      if (Object.keys(providerUrls).length === 0 && !isRecordingHostUrl(rawUrl)) continue;
      // Review 12 #21: a Zoom join link is on a recording host but is
      // never a recording — without a complete mirror it must not
      // publish as one (no Grain metadata used to let it straight in).
      if (Object.keys(providerUrls).length === 0 && isZoomJoinLinkUrl(rawUrl)) continue;
      if (Object.keys(providerUrls).length === 0 && isGrainRecordingUrl(rawUrl)) {
        const classification = getLessonRecordingShareClassification(
          l,
          slot.slot === 'part2' ? 'recordingLink2' : 'recordingLink',
          discoveredRecordings
        );
        if (!isParentReadyPublicGrainLink(rawUrl, classification)) continue;
      }
      const dmMirror = mirror ? getProviderMirror(mirror, 'dailymotion') : null;
      // The embed needs the k-private id: prefer the stored privateId,
      // else take it from the Dailymotion watch URL (/video/<k-id>).
      const dmPrivateId =
        dmMirror?.privateId ||
        (providerUrls.dailymotion
          ? providerUrls.dailymotion.split('/video/')[1]?.split(/[?#/]/)[0] || ''
          : '');
      const dailymotionEmbedUrl =
        dmMirror && dailymotionPlayerId
          ? buildDailymotionEmbedUrl(dailymotionPlayerId, dmPrivateId)
          : '';
      // YouTube is the portal primary/default server (2026-12-09):
      // `url` carries the YouTube mirror when complete, whatever the
      // Settings provider says; the other servers stay as options via
      // their own fields. mirrorPrimaryProvider is kept for signature
      // compatibility and no longer picks the portal default.
      void mirrorPrimaryProvider;
      const resolvedUrl = resolveRecordingUrlWithMirror({
        currentUrl: rawUrl,
        grainRecordingUrl: grainRef?.grainRecordingUrl,
        grainRecordingId: grainRef?.grainRecordingId,
        mirrors: recordingMirrors,
        primaryProvider: 'youtube'
      });
      const url = isRecordingHostUrl(resolvedUrl) && !isZoomJoinLinkUrl(resolvedUrl)
        ? resolvedUrl
        : providerUrls.youtube || providerUrls.dailymotion || providerUrls.telegram || resolvedUrl;
      if (isZoomJoinLinkUrl(url)) continue;
      recordings.push({
        date: l.date,
        title:
          slot.slot === 'part2'
            ? `${String(l.title || group?.name || 'Lektion')} — الجزء الثاني`
            : String(l.title || group?.name || 'Lektion'),
        url,
        // R1-13 (2026-12-06): the Grain id lets the server DTO resolve
        // the CURRENT mirror state live at portal-request time, so a
        // mirror completed by the runner reaches parents without waiting
        // for the next teacher save/cancel publish.
        ...(grainRef ? { grainRecordingId: grainRef.grainRecordingId } : {}),
        grainUrl: isGrainHostUrl(rawUrl) && !hasSecretParam34(rawUrl) ? rawUrl
          : grainRef?.grainRecordingUrl && isGrainHostUrl(grainRef.grainRecordingUrl) && !hasSecretParam34(grainRef.grainRecordingUrl)
            ? grainRef.grainRecordingUrl : '',
        ...(providerUrls.youtube ? { youtubeUrl: providerUrls.youtube } : {}),
        ...(providerUrls.dailymotion ? { dailymotionUrl: providerUrls.dailymotion } : {}),
        ...(providerUrls.telegram ? { telegramUrl: providerUrls.telegram } : {}),
        ...(dailymotionEmbedUrl ? { dailymotionEmbedUrl } : {})
      });
      // R1-28 (2026-12-06): the portal used to cap recordings at 5 with
      // no way to see the rest — the snapshot carries 20 now (the DTO
      // and the portal page cap at 20 too, with a show-all toggle).
      // The cap counts entries, so a two-part lesson takes two slots.
      if (recordings.length >= 20) break;
    }
    if (recordings.length >= 20) break;
  }

  // A2: the student's earned certificates (list only, no download link).
  const portalCertificates = buildPortalCertificateEntries(certificates, student.id);

  return clampSnapshotToRules({
    studentId: student.id,
    ownerUid: '',
    groupId: student.groupId || 'ungrouped',
    student: {
      name: student.name || '',
      // Abdo 2026-12-10: carry both names so the portal name follows
      // the parent's language (en/de → Latin, ar → Arabic).
      ...((student.displayNameAr || student.nameAr || '').trim()
        ? { nameAr: (student.displayNameAr || student.nameAr || '').trim().slice(0, 200) }
        : {}),
      ...((student.displayNameEn || student.nameEn || student.certificateName || '').trim()
        ? {
            nameEn: (student.displayNameEn || student.nameEn || student.certificateName || '')
              .trim()
              .slice(0, 200)
          }
        : {}),
      groupName: group?.name || '',
      // Phase 1 (course identity): the student's grade (GradeLevel) travels
      // in the snapshot so the course-identity endpoint can return it
      // without a new Firestore read. Teacher-side local data only.
      // `?? null` covers test/legacy Student objects built without grade.
      grade: student.grade ?? null,
      // A10: avatar photo — http(s) URLs only, never a data URL (see
      // isPublishableAvatarUrl). Absent when there is no usable URL.
      ...(isPublishableAvatarUrl(student.avatarUrl) ? { avatarUrl: student.avatarUrl.trim() } : {})
    },
    openHomework,
    attendance: { present, absent, late, cancelled, last },
    nextLesson,
    payment: {
      status: paymentStatus,
      amountDue: Math.max(0, amountDue),
      dueTiming,
      cycleDue,
      // A3: full cycle fee + paid-so-far — only when a real cycle price
      // exists; absent otherwise (never invented).
      ...(cycleTotal !== undefined ? { cycleTotal, cyclePaid: cyclePaid ?? 0, cycleDiscount: cycleDiscount ?? 0 } : {})
    },
    feedback,
    lastUpdatedAt: new Date().toISOString(),
    cycle,
    dictationGrades,
    examGrades,
    homeworkGrades,
    level,
    skills,
    taught,
    nextLessons,
    lastPayment,
    paymentHistory,
    homeworkCompletion,
    recordings,
    // A2/A4/A5: new top-level fields — included only when non-empty so
    // students without them keep exactly the old snapshot shape.
    ...(portalCertificates.length > 0 ? { certificates: portalCertificates } : {}),
    ...(feedbackHistory.length > 0 ? { feedbackHistory } : {}),
    ...(taughtHistory.length > 0 ? { taughtHistory } : {})
  });
}

/**
 * Grain ids the snapshot for this student could actually swap (<=20
 * one-shot reads): the first 20 lessons, newest-first, that pass the
 * same filters as the recordings loop above (not cancelled, not before
 * the student joined, carrying a recording URL). Up to two ids per
 * lesson (part 1 + part 2, N5) — the slots the loop itself would pick —
 * so a part-2 mirror is prefetched for the one-shot publish too.
 * Exported for the auto-pass hook (P7: one read set per tokened
 * student, via loadStudentSnapshotMirrors) and its tests.
 */
export function collectStudentSnapshotMirrorIds(student: Student, lessons: Lesson[], maxIds = 20): string[] {
  const studentLessons = dedupeLessons34(liveStudentLessons(lessons || [], student));
  const byDateDesc = [...studentLessons].sort((a, b) =>
    lessonKey(b) < lessonKey(a) ? -1 : lessonKey(b) > lessonKey(a) ? 1 : 0
  );
  const candidates: Lesson[] = [];
  for (const l of byDateDesc) {
    // Prefetch may be a superset of the recordings loop (which applies
    // the full S7-24 eligibility): extra mirror reads are harmless,
    // a missing one would flip-flop the snapshot hash (P7).
    if (status34(l) === 'cancelled') continue;
    if (isLessonBeforeStudentJoinedGroup(l, student)) continue;
    // army20 #2: a lesson known only via grainMeta (ids/URLs, report
    // fields empty) is a prefetch candidate too — the publisher emits
    // its slots, so its mirrors must be in the prefetched map.
    const url = String(
      l.report?.recordingLink ||
        l.report?.recordingLink2 ||
        (l as any).recordingLink ||
        (l as any).recordingLink2 ||
        l.grainMeta?.recordingUrl ||
        l.grainMeta?.recordingUrlPart2 ||
        l.grainMeta?.recordingId ||
        l.grainMeta?.recordingIdPart2 ||
        ''
    ).trim();
    if (!url) continue;
    candidates.push(l);
    if (candidates.length >= maxIds) break;
  }
  return collectLessonGrainRecordingIds(candidates, maxIds);
}

/**
 * P7 (fifth-pass review 2026-12-07): this student's mirrors (<=20
 * one-shot getDoc reads), covering exactly the recording slots the
 * snapshot builder would emit for them — see
 * collectStudentSnapshotMirrorIds. Used by the one-shot publish AND by
 * the auto-pass (one read set per tokened student): the two paths must
 * resolve the same mirrors, or the content-hash dedupe flip-flops
 * between Grain URLs and mirror URLs. Never throws — a failed lookup
 * degrades to "no mirrors" and the snapshot still builds with Grain
 * URLs.
 */
export async function loadStudentSnapshotMirrors(
  student: Student,
  lessons: Lesson[],
  // Hang hunt 2026-12-24 (team 3): pass-level cache shared by the
  // auto-publish hook. Group members share the same lesson grain ids,
  // so without this every member re-read the same mirror docs (71
  // students in ~28 groups = each doc read ~2.5x per pass, serially
  // awaited). Null = known miss this pass. The cache lives for ONE
  // pass only — a mirror completed later is read fresh next pass, so
  // the P7 hash agreement with the one-shot publish is untouched.
  sharedCache?: Map<string, RecordingMirror | null>
): Promise<Map<string, RecordingMirror>> {
  try {
    // Review 13 #59: fetch in batches of 20 until 20 COMPLETE mirrors
    // are in hand (the snapshot cap) or ids run out. The old fixed
    // 20-id prefetch starved older publishable recordings when the
    // newest slots were gated/unmirrored — they were dropped instead
    // of publishing their mirror. Common case stays one 20-read batch.
    const allIds = collectStudentSnapshotMirrorIds(student, lessons || [], 100);
    const mirrors = new Map<string, RecordingMirror>();
    for (let i = 0; i < allIds.length; i += 20) {
      const batchIds = allIds.slice(i, i + 20);
      const uncached = sharedCache
        ? batchIds.filter((id) => !sharedCache.has(id))
        : batchIds;
      if (sharedCache) {
        for (const id of batchIds) {
          const hit = sharedCache.get(id);
          if (hit) mirrors.set(id, hit);
        }
      }
      if (uncached.length > 0) {
        let batch: Map<string, RecordingMirror>;
        try {
          batch = await loadRecordingMirrors(uncached);
        } catch {
          break; // keep mirrors already loaded; later batches are a bonus
        }
        for (const [id, mirror] of batch) mirrors.set(id, mirror);
        if (sharedCache) {
          for (const id of uncached) sharedCache.set(id, batch.get(id) ?? null);
        }
      }
      let complete = 0;
      for (const mirror of mirrors.values()) {
        if (Object.keys(getCompleteProviderUrls(mirror)).length > 0) complete += 1;
      }
      if (complete >= 20) break;
    }
    // S13: a resolved mirror-doc read is a successful Firestore read of
    // mirror state — stamp it for the staleness indicator.
    recordFirestoreRead('mirror');
    return mirrors;
  } catch {
    return new Map<string, RecordingMirror>();
  }
}

/**
 * Async sibling of buildParentPortalSnapshotForStudent: loads this
 * student's mirrors (<=20 one-shot getDoc reads) and the mirror provider
 * settings (one extra getDoc of `mirror_settings/provider`) and builds
 * the snapshot with them. A failed lookup degrades to "no mirrors" and
 * a failed settings read degrades to the default provider
 * ('youtube', Server 1 — S4, sixth-pass 2026-12-07; Dailymotion is
 * account-blocked since 2026-12-05) — the snapshot still builds with
 * Grain URLs, never throws.
 */
export async function buildParentPortalSnapshotForStudentWithMirrors(
  student: Student,
  group: Group | undefined,
  lessons: Lesson[],
  groups: Group[],
  groupWeeklySessions: GroupWeeklySession[],
  payments?: PaymentRecord[],
  // A2: earned certificates — passed straight through to the builder.
  certificates?: CertificateRecord[]
): Promise<ParentPortalSnapshotDoc> {
  await preloadParentPortalPublisherModules().catch(() => undefined);
  const mirrors = await loadStudentSnapshotMirrors(student, lessons || []);
  // Mirror provider (Dailymotion mirror, 2026-12-05): read once here,
  // alongside the mirrors load. loadMirrorProvider never throws (a
  // missing doc / denied read / Firestore error all mean the default),
  // but the try/catch stays so a settings failure can never break a
  // publish. 'both' maps to YouTube for the single `url` — see
  // resolveMirrorPrimaryProvider; the portal shows both servers
  // separately from the per-provider URL fields.
  let primaryProvider: 'youtube' | 'dailymotion' = 'youtube';
  let dailymotionPlayerId: string | undefined;
  try {
    const settings = await loadMirrorProvider();
    primaryProvider = resolveMirrorPrimaryProvider(settings.provider);
    dailymotionPlayerId = settings.dailymotionPlayerId || undefined;
  } catch {
    primaryProvider = 'youtube';
    dailymotionPlayerId = undefined;
  }
  return buildParentPortalSnapshotForStudent(
    student,
    group,
    lessons,
    groups,
    groupWeeklySessions,
    payments,
    mirrors,
    primaryProvider,
    dailymotionPlayerId,
    certificates
  );
}

/**
 * Force-publish one student's snapshot right now (used by "حدّث البيانات
 * الآن" buttons). Returns false when skipped (no token / quota cooldown /
 * offline) — the caller shows that to the teacher.
 * `tokenOverride`: the server token doc's token when the caller already
 * holds it — bypasses the local token map (see publishParentPortalSnapshot).
 */
export async function publishParentPortalSnapshotForStudentNow(
  student: Student,
  group: Group | undefined,
  lessons: Lesson[],
  groups: Group[],
  groupWeeklySessions: GroupWeeklySession[],
  ownerUid: string,
  payments?: PaymentRecord[],
  onError?: (err: unknown) => void,
  tokenOverride?: string | null,
  // A2: earned certificates — passed through to the builder.
  certificates?: CertificateRecord[],
  // Team30 #3/#18: re-check publishability after the async build
  // (archive/delete mid-build must not resurrect the snapshot) and
  // verify the token against already-loaded docs when available.
  opts?: {
    stillPublishable?: () => boolean;
    knownTokenDocs?: import('../shared/parentPortalToken').ParentPortalTokenDoc[];
  }
): Promise<boolean> {
  // Review20 P2-2: archived = link revoked + snapshot deleted. A
  // force-publish for an archived student (profile "update now", MCP,
  // merge follow-up) must never resurrect a live snapshot behind a
  // token the sweep has not re-revoked yet.
  // Team7 2026-12-21: deleted = archived for the portal — a deleted
  // student force-publish resurrected the snapshot the same way.
  // Round-6: legacy archived:true counts too (see publisher sweep).
  if (archivedFlag34(student) || goneFlag34(student)) {
    onError?.(new Error('لا يمكن نشر بيانات طالب مؤرشف في البوابة.'));
    return false;
  }
  const snapshot = await buildParentPortalSnapshotForStudentWithMirrors(
    student,
    group,
    lessons,
    groups,
    groupWeeklySessions,
    payments,
    certificates
  );
  snapshot.ownerUid = ownerUid;
  if (opts?.stillPublishable && !opts.stillPublishable()) {
    onError?.(new Error('لا يمكن نشر بيانات طالب مؤرشف في البوابة.'));
    return false;
  }
  return publishParentPortalSnapshot(snapshot, onError, tokenOverride, {
    knownTokenDocs: opts?.knownTokenDocs
  });
}
