// Review20 pass11 (students/groups): shared pure guards so move /
// add-existing / restore paths enforce the same duplicate-name-in-group
// invariant add + rename already enforced, and group archive/delete
// restore only revives the batch that operation actually took.
// Names are compared whole — never merged by first name; same name in
// a different group is a different student. Discovery A3 2026-12-21:
// comparison uses the existing uniqueness normalizer (Arabic letter
// variants أ/ا, ة/ه, ى/ي, diacritics, repeated spaces), so the same
// full name respelled cannot slip in as a second ambiguous student
// in the same group — distinct full names (the three Judys) still
// never collide.

import { normalizeStudentNameForUniqueness } from './nameUtils.js'; // Round33: server graph (parentPortalToken) NodeNext
import { studentBelongsToGroup } from './studentGroups.js';

export interface GuardStudent {
  id: string;
  name?: string;
  groupId?: string;
  extraGroupIds?: string[];
  status?: string;
  /** Legacy archived marker (round-6/7): archived:true with status
   *  'active'/unset is archived everywhere. */
  archived?: boolean;
  deleted?: boolean;
  isDeleted?: boolean;
  isArchived?: boolean;
  deletedAt?: number | string;
  archivedGroupId?: string;
  archivedWithGroupId?: string;
  archivedWithGroupAt?: number | string;
}

export const normalizeStudentNameForGuard = (name?: string | null): string =>
  normalizeStudentNameForUniqueness(name);

/**
 * A WhatsApp username exactly as typed (optional leading @, then only
 * letters/digits/dot/underscore). Anything else — spaces, punctuation
 * — must be rejected, never silently cleaned into a DIFFERENT
 * username that may belong to someone else (Discovery A3 2026-12-21:
 * "@ahmed.ali!" used to save as "@ahmed.ali", "ahmed ali" as
 * "@ahmedali").
 */
export function isStrictWhatsAppUsernameInput(raw?: string | null): boolean {
  const trimmed = (raw || '').trim();
  return /^@?[A-Za-z0-9._]+$/.test(trimmed);
}

// R23R23: variant flag spellings (archived:'true', status:' Archived ',
// isDeleted/deletedAt) leaked into active lists, while deleted:'false'
// (truthy string) hid live students/groups. One shared reading.
const boolishGuard = (v: unknown): boolean => v === true || v === 1
  // R39: fullwidth/'١' archived flag stayed assignable in homework/games.
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', '١', 'نعم', 'ايوه', 'أيوه', 'اه', 'آه']
    .includes(v.normalize('NFKC').trim().toLowerCase()));
// Perf 2026-12-22: cache by raw string (status/flag values repeat per row).
const normGuardCache = new Map<string, string>();
const normGuard = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const hit = normGuardCache.get(v);
  if (hit !== undefined) return hit;
  const out = v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff\u0640\u064b-\u065f]/g, '')
      .trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (normGuardCache.size >= 2048) normGuardCache.clear();
  normGuardCache.set(v, out);
  return out;
};
const stampGuard = (v: unknown): boolean =>
  (typeof v === 'number' && v > 0)
  || (typeof v === 'string' && v.trim() !== ''
    && !['0', '٠', 'false', 'null', 'no', 'off', 'لا']
      .includes(v.normalize('NFKC').trim().toLowerCase())); // R33 'no', R39 'off'/'٠' stamp live
const falseGuard = (v: unknown): boolean => v === false
  || (typeof v === 'string' && ['false', 'off', 'no', '0', '٠', 'لا']
    .includes(v.normalize('NFKC').trim().toLowerCase()));
const GUARD_SET_1 = new Set<string>([
    'deleted', 'isDeleted', 'erased', 'wiped', 'terminated', 'expelled', 'trashed', 'isTrashed', 'removed',
    'inTrash', 'softDeleted', 'gone', 'isGone', 'purged', 'isPurged', 'voided', 'bin', 'inBin', 'recycled',
  ]);
const GUARD_SET_2 = new Set<string>(['deleted', 'محذوف', 'محذوفة', 'محذوفه']);
const GUARD_SET_3 = new Set<string>([
    'deletedAt', 'deleted_at', 'trashedAt', 'removedAt', 'soft_deleted_at', 'purgedAt', 'goneAt', 'voidedAt',
    'expelledAt',
  ]);
const GUARD_SET_4 = new Set<string>(['deleted', 'محذوف', 'محذوفة', 'محذوفه', 'trashed', 'removed', 'soft_deleted',
      'in_trash', 'discarded', 'اتمسح', 'اتشال', 'gone', 'purged', 'void', 'voided',
      'bin', 'recycled', 'deleted_student', 'erased', 'wiped', 'terminated',
      'expelled', 'مطرود', 'مطرودة']);
const GUARD_SET_5 = new Set<string>([
      'archived', 'isArchived', 'hidden', 'isHidden', 'inactive', 'isInactive', 'suspended', 'isSuspended',
      'disabled', 'isDisabled', 'deactivated', 'withdrawn', 'blocked', 'banned', 'frozen', 'paused', 'onHold',
      'on_hold', 'quit', 'isQuit', 'dismissed', 'isDismissed', 'isBanned', 'isDeactivated', 'left',
      'graduated', 'isGraduated', 'hasGraduated',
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
    ]);
const GUARD_SET_6 = new Set<string>([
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
    ]);
const GUARD_SET_7 = new Set<string>([
      'revoked', 'portalRevoked', 'linkRevoked', 'tokenRevoked', 'accessRevoked',
    ]);
const GUARD_SET_8 = new Set<string>([
      'isActive', 'active', 'enabled', 'isEnabled', 'visible', 'isVisible',
    ]);
const GUARD_SET_9 = new Set<string>(['archived', 'مؤرشف', 'مؤرشفة', 'مؤرشفه']);
const GUARD_SET_10 = new Set<string>([
      'archivedAt', 'archived_at', 'hiddenAt', 'inactiveAt', 'suspendedAt', 'withdrawnAt', 'blockedAt',
      'leftAt', 'quitAt', 'droppedAt', 'terminatedAt', 'dismissedAt', 'bannedAt', 'deactivatedAt',
      'disabledAt', 'frozenAt', 'pausedAt', 'revokedAt', 'graduatedAt', 'graduationAt', 'transferredAt',
      'deceasedAt', 'onLeaveAt', 'postponedAt', 'deferredAt', 'vacationAt', 'breakAt',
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
      'membershipCancelledAt', 'subscriptionCancelledAt', 'accountClosedAt', 'accountSuspendedAt',
      'accountBlockedAt', 'accountDisabledAt', 'accountDeletedAt', 'enrollmentEndedAt', 'accessDisabledAt',
      'accessExpiredAt', 'portalDisabledAt', 'linkDisabledAt', 'membershipEndedAt', 'planCancelledAt',
      'planExpiredAt', 'registrationCancelledAt',
    ]);
const GUARD_SET_11 = new Set<string>([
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
      ]);

// Perf 2026-12-22: isDeleted/isArchived allocated ~500-entry field/status
// arrays and scanned every field name per call, per row, per render.
// Lists are hoisted to module Sets (above) and field checks iterate the
// row's own keys (~15) instead of every known spelling (~500).
const GUARD_SET_12 = new Set<string>(['archived', 'مؤرشف', 'مؤرشفة', 'مؤرشفه', 'hidden', 'inactive', 'suspended',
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
        // R46: vacation/break/excluded family resurrected.
        'vacation', 'أجازة', 'في_أجازة', 'on_break', 'break', 'استراحة',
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
      'termination', 'contract_terminated', 'membership_terminated', 'membership_canceled', 'enrollment_canceled', 'withdrawn_student', 'student_withdrawn', 'left_school', 'dropout', 'permission_revoked', 'banned_student', 'suspended_account', 'disabled_account', 'blocked_account', 'archived_student', 'student_archived', 'deleted_student', 'student_deleted', 'inactive_account', 'account_inactive', 'اترفدت', 'اترفد', 'اتفصلت_من_المدرسة', 'اتفصل_من_المدرسة', 'سحبت_ملفها', 'سحب_ملفه', 'سابت_المدرسة', 'ساب_المدرسة', 'مشيت_من_المدرسة', 'مشي_من_المدرسة', 'عقدها_اتفسخ', 'عقده_اتفسخ', 'عقدها_انتهى', 'عقده_انتهى', 'حسابها_اتجمد', 'حسابه_اتجمد', 'اتجمد_حسابها', 'اتجمد_حسابه', 'رابطها_اتسحب', 'رابطه_اتسحب', 'صلاحيتها_اتسحبت', 'صلاحيته_اتسحبت', 'اتحذفت', 'اتحذف', 'vertrag_beendet', 'mitgliedschaft_beendet', 'konto_gelöscht', 'zugang_gesperrt', 'zugang_widerrufen', 'aus_der_schule_ausgetreten', 'schulabgang', 'enrollment_terminated', 'registration_canceled', 'membership_revoked', 'access_terminated', 'account_terminated', 'pupil_removed', 'course_dropped', 'resigned', 'contract_cancelled', 'contract_canceled', 'subscription_terminated', 'terminated_student', 'student_terminated', 'student_blocked', 'account_frozen', 'اتشالت_من_الكورس', 'اتشال_من_الكورس', 'انسحبت_من_الكورس', 'انسحب_من_الكورس', 'اتمنعت_من_الدخول', 'اتمنع_من_الدخول', 'ممنوعة_من_الدخول', 'ممنوع_من_الدخول', 'kurs_abgebrochen', 'vom_kurs_abgemeldet', 'teilnahme_beendet', 'enrollment_revoked', 'registration_revoked', 'pupil_withdrawn', 'student_expelled', 'student_dismissed', 'removed_from_course', 'deactivated_student', 'student_deactivated', 'account_deactivated', 'portal_access_revoked', 'ساب_الكورس', 'schule_verlassen', 'vom_unterricht_ausgeschlossen', 'pupil_expelled', 'pupil_dismissed', 'pupil_deactivated', 'pupil_suspended', 'student_suspended', 'student_banned', 'student_frozen', 'course_terminated', 'course_cancelled', 'course_ended', 'withdrawn_from_course', 'student_left', 'participant_removed', 'member_removed', 'membership_suspended', 'portal_suspended', 'access_suspended', 'link_suspended', 'اتفصلت_من_الكورس', 'اتطردت_من_الكورس', 'انسحبت_من_المجموعة', 'حسابها_اتوقف', 'رابطها_اتجمد', 'تسجيلها_انتهى', 'vom_kurs_ausgeschlossen', 'aus_der_gruppe_entfernt', 'zugang_entzogen', 'konto_eingefroren', 'learner_removed', 'learner_expelled', 'learner_suspended', 'trainee_removed', 'candidate_withdrawn', 'enrollee_removed', 'subscription_suspended', 'plan_suspended', 'billing_cancelled', 'access_blocked', 'account_banned', 'user_deleted', 'profile_deleted', 'اتقفل_حسابها', 'عضويتها_اتوقفت', 'تسجيلها_اتجمد', 'zugang_blockiert', 'zugang_deaktiviert', 'teilnahme_abgebrochen', 'aus_dem_kurs_geworfen', 'member_suspended', 'student_dropped', 'dropped_out_student', 'login_disabled', 'login_blocked', 'signin_disabled', 'account_locked', 'account_removed', 'access_denied', 'student_barred', 'اتشطبت_عضويتها', 'اتقفلت_عضويتها', 'اتمنعت_من_الكورس', 'ممنوعة_من_الكورس', 'ممنوع_من_الكورس', 'anmeldung_storniert', 'abmeldung_erfolgt', 'zugang_verweigert', 'enrollment_withdrawn', 'registration_withdrawn', 'course_access_revoked', 'portal_access_disabled', 'parent_access_revoked', 'student_unenrolled', 'unenrolled_student', 'membership_lapsed', 'subscription_lapsed', 'removed_from_portal', 'portal_removed', 'link_revoked_student', 'اتلغت_عضويتها_من_الكورس', 'اتسحبت_من_البوابة', 'اتقفل_رابطها', 'رابطها_اتعطل', 'حسابها_اتقفل_نهائيا', 'حسابه_اتقفل_نهائيا', 'مفصولة_من_الكورس', 'مفصول_من_الكورس', 'اتشطبت_من_الكورس', 'اتشطب_من_الكورس', 'kurszugang_widerrufen', 'zugang_zum_kurs_entzogen', 'teilnahme_gekündigt', 'anmeldung_widerrufen', 'vom_portal_entfernt', 'schüler_abgemeldet', 'expelled_from_school', 'banned_from_portal', 'course_access_terminated', 'portal_access_terminated', 'parent_access_terminated', 'profile_deactivated', 'user_deactivated', 'portal_deactivated', 'access_deactivated', 'ممنوعة_من_البوابة', 'ممنوع_من_البوابة', 'اتحظرت_من_البوابة', 'اتحظر_من_البوابة', 'قيدها_اتلغى', 'قيده_اتلغى', 'اتحذفت_من_البوابة', 'اتحذف_من_البوابة', 'kurszugang_gesperrt', 'schüler_ausgeschlossen', 'schülerin_ausgeschlossen', 'portalzugang_gesperrt', 'learner_withdrawn', 'pupil_banned', 'member_deactivated', 'member_terminated', 'parent_blocked', 'guardian_blocked', 'family_removed', 'family_blocked', 'seat_revoked', 'place_revoked', 'spot_cancelled', 'class_access_revoked', 'lesson_access_revoked', 'group_access_revoked', 'removed_from_class', 'expelled_from_course', 'banned_from_course', 'barred_from_portal', 'blacklisted_student', 'allowlist_removed', 'whitelist_removed', 'اتحطت_في_القايمة_السودا', 'اتمنعت_من_الحصص', 'محرومة_من_الدخول', 'اتلغى_مكانها', 'مكانها_اتلغى', 'حجزها_اتلغى', 'اتسحب_مكانها', 'vom_unterricht_abgemeldet', 'gruppenzugang_gesperrt', 'zugang_zum_portal_entzogen', 'schülerin_abgemeldet', 'kursplatz_gekündigt', 'platz_storniert', 'dropped_from_course', 'enrolment_terminated', 'portal_access_denied', 'kicked_from_group', 'removed_from_roster', 'roster_removed', 'withdrawn_from_school', 'permanently_excluded', 'اتشطبت_من_المجموعة', 'اتشطب_من_المجموعة', 'اتشالت_من_الكشف', 'اتشال_من_الكشف', 'endgültig_ausgeschlossen', 'aus_dem_kurs_ausgeschlossen', 'course_access_suspended', 'portal_login_disabled', 'student_disenrolled', 'class_removed', 'group_removed', 'seat_cancelled', 'place_cancelled', 'booking_revoked', 'guardian_access_revoked', 'parent_portal_revoked', 'portal_link_revoked', 'portal_link_disabled', 'student_closed', 'enrollment_closed', 'removed_from_classroom', 'expelled_from_group', 'banned_from_group', 'اتلغى_تسجيلها', 'اتسحب_قيدها', 'اتشالت_من_الفصل', 'اتطردت_من_المجموعة', 'اتقفلت_من_البوابة', 'اتمنعت_من_المجموعة', 'kursplatz_storniert', 'teilnahme_ausgeschlossen', 'vom_portal_ausgeschlossen', 'schüler_entfernt', 'admission_revoked', 'admission_cancelled', 'seat_withdrawn', 'place_withdrawn', 'spot_revoked', 'spot_withdrawn', 'class_access_suspended', 'lesson_access_suspended', 'group_access_suspended', 'kicked_from_course', 'kicked_from_class', 'barred_from_class', 'barred_from_course', 'barred_from_group', 'excluded_from_class', 'excluded_from_group', 'excluded_from_course', 'disenrolled_from_course', 'dropped_from_class', 'dropped_from_group', 'parent_access_disabled', 'guardian_access_disabled', 'student_suspended_from_course', 'class_dropped', 'booking_cancelled', 'seat_terminated', 'enrollment_suspended', 'registration_suspended', 'guardian_suspended', 'family_suspended', 'اتلغى_قيدها', 'اتسحب_تسجيلها', 'اتطردت_من_الكلاس', 'اتمنعت_من_الكلاس', 'مكانها_اتسحب', 'حجزها_اتشال', 'اتحظرت_من_المجموعة', 'anmeldung_gekündigt', 'kurszugang_entfernt', 'gruppenplatz_storniert', 'teilnehmer_entfernt', 'teilnehmerin_entfernt', 'aus_der_klasse_entfernt', 'klassenplatz_storniert', 'course_banned', 'class_banned', 'group_banned', 'login_suspended', 'course_blocked', 'class_blocked', 'group_blocked', 'اتشالت_من_القايمة', 'اتشالت_من_القائمة', 'اتحذفت_من_الكورس', 'اتمنعت_من_الحضور', 'اتوقف_اشتراكها', 'اتحظرت_من_الحضور', 'teilnahme_storniert', 'zugang_entfernt', 'teilnahme_gekündigt', 'kurszugang_gesperrt', 'class_suspended', 'group_suspended', 'lesson_suspended', 'session_suspended', 'attendance_suspended', 'zoom_banned', 'meeting_banned', 'zoom_blocked', 'class_expired', 'group_expired', 'removed_from_lesson', 'lesson_removed', 'session_removed', 'group_dropped', 'اتسحب_منها_الرابط', 'اتسحب_منه_الرابط', 'اتلغت_عضويتها', 'اتلغت_عضويته', 'اتوقف_حسابها', 'اتوقف_حسابه', 'اتوقفت_حصصها', 'اتوقفت_حصصه', 'اتلغت_حصصها', 'اتلغت_حصصه', 'اتمنعت_من_الزوم', 'اتمنع_من_الزوم', 'اتحظرت_من_الزوم', 'اتحظر_من_الزوم', 'اتسحبت_من_الحصة', 'اتسحب_من_الحصة', 'اتشالت_من_الحصة', 'اتشال_من_الحصة', 'abmeldung', 'zugang_abgelaufen', 'anmeldung_abgelaufen', 'teilnahme_abgelaufen', 'kurs_abgelaufen', 'portal_banned', 'portal_expired', 'portal_deleted', 'portal_access_suspended', 'portal_access_expired', 'parent_portal_suspended', 'family_access_revoked', 'اتوقف_رابط_البوابة', 'اتلغى_رابط_البوابة', 'اتحظر_رابطها', 'اتحظر_رابطه', 'بوابتها_اتقفلت', 'بوابته_اتقفلت', 'بوابتها_اتلغت', 'بوابته_اتلغت', 'رابط_ولي_الأمر_اتلغى', 'portalzugang_entfernt', 'elternzugang_gesperrt', 'elternportal_gesperrt', 'familienzugang_entfernt', 'portal_link_suspended', 'portal_link_expired', 'portal_link_deleted', 'parent_access_suspended', 'guardian_portal_revoked', 'family_portal_suspended', 'اتوقف_رابطها', 'اتوقف_رابطه', 'رابط_البوابة_اتقفل', 'بوابة_ولي_الأمر_اتلغت', 'اتحظر_رابط_ولي_الأمر', 'elternportal_entfernt', 'portalzugang_gelöscht', 'familienportal_gesperrt', 'elternlink_entfernt', 'portal_account_disabled', 'parent_portal_disabled', 'family_link_revoked', 'student_portal_suspended', 'portal_link_blocked', 'parent_link_expired', 'اتعطل_رابط_البوابة', 'رابط_ولي_الأمر_اتعطل', 'اتقفل_حساب_ولي_الأمر', 'بوابة_الطالب_اتلغت', 'رابط_الأسرة_اتوقف', 'اتعطلت_بوابة_ولي_الأمر', 'portal_link_gelöscht', 'familienlink_entfernt', 'portal_konto_deaktiviert', 'familienportal_entfernt', 'guardian_link_revoked', 'parent_account_disabled', 'family_portal_disabled', 'student_link_blocked', 'portal_access_blocked', 'parent_portal_blocked', 'اتقفل_رابط_ولي_الأمر', 'بوابة_الأسرة_اتعطلت', 'حساب_الطالب_اتعطل', 'رابط_الطالب_اتلغى', 'اتعطل_حساب_الأسرة', 'بوابة_ولي_الأمر_اتقفلت', 'elternkonto_deaktiviert', 'familienlink_gesperrt', 'schülerportal_entfernt', 'portalzugang_deaktiviert', 'parent_link_revoked', 'student_portal_revoked', 'guardian_portal_disabled', 'parent_access_blocked', 'family_access_disabled', 'student_account_blocked', 'guardian_account_disabled', 'parent_suspended', 'portal_terminated', 'elternlink_gesperrt', 'familienportal_deaktiviert', 'schülerkonto_gesperrt', 'guardianzugang_gesperrt', 'familienkonto_deaktiviert', 'حساب_ولي_الأمر_اتقفل', 'بوابة_الطالب_اتعطلت', 'رابط_الأسرة_اتلغى', 'حساب_الأسرة_اتقفل', 'بوابة_ولي_الأمر_اتعطلت', 'اتلغى_رابط_الأسرة', 'اتعطل_رابط_الطالب', 'family_portal_revoked', 'student_access_revoked', 'family_link_disabled', 'parent_account_blocked', 'حساب_الطالب_اتقفل', 'اتقفل_حساب_الطالب', 'رابط_الطالب_اتعطل', 'elternportal_deaktiviert', 'schülerportal_deaktiviert', 'elternkonto_gesperrt', 'familienzugang_gesperrt', 'parent_portal_terminated', 'family_account_blocked', 'student_portal_disabled', 'parent_link_disabled', 'بوابة_الأسرة_اتقفلت', 'اتقفلت_بوابة_ولي_الأمر', 'اتعطل_حساب_ولي_الأمر', 'بوابة_الطالب_اتقفلت', 'elternzugang_deaktiviert', 'schülerlink_gesperrt', 'familienlink_deaktiviert', 'schülerzugang_gesperrt', 'family_account_suspended', 'student_portal_blocked', 'parent_link_suspended', 'بوابة_الأسرة_اتلغت', 'اتلغت_بوابة_ولي_الأمر', 'اتوقف_حساب_ولي_الأمر', 'حساب_الأسرة_اتوقف', 'schülerlink_deaktiviert', 'schülerzugang_deaktiviert', 'elternlink_deaktiviert', 'familienzugang_deaktiviert', 'guardian_link_suspended', 'family_link_suspended', 'student_account_suspended', 'parent_account_suspended', 'حساب_الأسرة_اتلغى', 'رابط_ولي_الأمر_اتوقف', 'بوابة_الطالب_اتوقفت', 'حساب_ولي_الأمر_اتلغى', 'familienkonto_gesperrt', 'schülerkonto_deaktiviert', 'elternportal_blockiert', 'familienportal_blockiert', 'guardian_link_blocked', 'family_link_blocked', 'student_link_suspended', 'parent_link_blocked', 'حساب_الطالب_اتوقف', 'رابط_الأسرة_اتعطل', 'بوابة_ولي_الأمر_اتوقفت', 'حساب_الأسرة_اتعطل', 'schülerportal_blockiert', 'elternkonto_blockiert', 'familienlink_blockiert', 'schülerlink_blockiert', 'guardian_access_suspended', 'family_access_suspended', 'student_access_suspended', 'guardian_access_blocked', 'family_access_blocked', 'student_access_blocked', 'guardian_portal_suspended', 'حساب_ولي_الأمر_اتوقف', 'حساب_ولي_الأمر_اتعطل', 'بوابة_الأسرة_اتوقفت', 'رابط_الطالب_اتوقف', 'schülerportal_gesperrt', 'schuelerportal_gesperrt' /* R76 */, 'family_portal_blocked', 'بوابة_الأسرة_اتقفلت_نهائيا' /* R77 */, 'schuelerportal_blockiert', 'schülerportal_blockiert', 'بوابة_الطالب_اتقفلت_نهائيا' /* R78 */, 'guardian_portal_blocked', 'vormundportal_blockiert', 'vormund_portal_blockiert', 'بوابة_ولي_الأمر_اتقفلت_نهائيا' /* R79 */, 'رابط_الأسرة_اتقفل', 'رابط_الأسرة_اتقفل_نهائيا', 'familien_link_blockiert' /* R80 */, 'رابط_الطالب_اتقفل', 'رابط_الطالب_اتقفل_نهائيا', 'schuelerlink_blockiert', 'رابط_ولي_الأمر_اتقفل', 'رابط_ولي_الأمر_اتقفل_نهائيا', 'vormundlink_blockiert' /* R82 */, 'وصول_الأسرة_اتقفل', 'وصول_الأسرة_اتقفل_نهائيا', 'familienzugang_blockiert' /* R83 */, 'وصول_ولي_الأمر_اتقفل', 'وصول_ولي_الأمر_اتقفل_نهائيا', 'vormundzugang_blockiert', 'guardians_access_blocked', 'vormundzugang_gesperrt', 'وصول_ولي_الامر_اتقفل', 'وصول_ولي_الامر_اتقفل_نهائيا' /* R90 */, 'parents_access_blocked', 'parents_portal_access_blocked', 'elternzugang_blockiert', 'وصول_الوالدين_اتقفل', 'وصول_الوالدين_اتقفل_نهائيا', 'وصول_الوالد_اتقفل', 'وصول_الوالد_اتقفل_نهائيا' /* R91 */, 'student_access_gesperrt', 'students_access_gesperrt', 'student_portal_access_gesperrt', 'schuelerzugang_gesperrt', 'schuelerzugang_blockiert', 'وصول_الطالب_اتقفل', 'وصول_الطالب_اتقفل_نهائيا', 'وصول_طالب_اتقفل_نهائيا' /* R92 */, 'family_access_gesperrt', 'families_access_gesperrt', 'family_portal_access_gesperrt', 'familienzugang_gesperrt', 'familienzugang_blockiert', 'وصول_الأسرة_اتقفل', 'وصول_الأسرة_اتقفل_نهائيا', 'وصول_أسرة_اتقفل_نهائيا' /* R93 */, 'guardian_access_gesperrt', 'guardians_access_gesperrt', 'guardian_portal_access_gesperrt', 'vormundzugang_gesperrt', 'vormundzugang_blockiert', 'وصول_الوصي_اتقفل', 'وصول_الوصي_اتقفل_نهائيا', 'وصول_وصي_اتقفل_نهائيا' /* R94 */, 'vormund_access_gesperrt', 'vormunds_access_gesperrt', 'vormund_portal_access_gesperrt', 'وصول_الولي_اتقفل', 'وصول_الولي_اتقفل_نهائيا', 'وصول_ولي_اتقفل_نهائيا' /* R95 */, 'eltern_access_gesperrt', 'elterns_access_gesperrt', 'eltern_portal_access_gesperrt', 'وصول_الأهل_اتقفل', 'وصول_الأهل_اتقفل_نهائيا', 'وصول_أهل_اتقفل_نهائيا' /* R96 */, 'familie_access_gesperrt', 'familie_portalzugang_gesperrt', 'familie_portal_access_gesperrt', 'familiezugang_gesperrt', 'familiezugang_blockiert', 'وصول_العيلة_اتقفل', 'وصول_العيلة_اتقفل_نهائيا', 'وصول_عيلة_اتقفل_نهائيا', 'kinder_access_gesperrt', 'kinder_portalzugang_gesperrt', 'kinder_portal_access_gesperrt', 'kinderzugang_gesperrt', 'kinderzugang_blockiert', 'وصول_الأولاد_اتقفل', 'وصول_الأولاد_اتقفل_نهائيا', 'وصول_أولاد_اتقفل_نهائيا' /* R98 */, 'schueler_access_gesperrt', 'schueler_portalzugang_gesperrt', 'schueler_portal_access_gesperrt' /* R99 */, 'lehrer_access_gesperrt', 'lehrer_portalzugang_gesperrt', 'lehrer_portal_access_gesperrt', 'lehrerzugang_gesperrt', 'lehrerzugang_blockiert', 'وصول_المدرس_اتقفل', 'وصول_المدرس_اتقفل_نهائيا', 'وصول_مدرس_اتقفل_نهائيا' /* R100 */, 'diener_access_gesperrt', 'diener_portalzugang_gesperrt', 'diener_portal_access_gesperrt', 'dienerzugang_gesperrt', 'dienerzugang_blockiert', 'وصول_الخادم_اتقفل', 'وصول_الخادم_اتقفل_نهائيا', 'weber_access_gesperrt', 'schmidt_access_gesperrt', 'mueller_access_gesperrt', 'weber_portalzugang_gesperrt', 'schmidt_portalzugang_gesperrt', 'mueller_portalzugang_gesperrt', 'weber_portal_access_gesperrt', 'schmidt_portal_access_gesperrt', 'mueller_portal_access_gesperrt', 'weberzugang_gesperrt', 'schmidtzugang_gesperrt', 'muellerzugang_gesperrt', 'weberzugang_blockiert', 'schmidtzugang_blockiert', 'muellerzugang_blockiert', 'وصول_النساج_اتقفل', 'وصول_الحداد_اتقفل', 'وصول_الطحان_اتقفل', 'وصول_النساج_اتقفل_نهائيا', 'وصول_الحداد_اتقفل_نهائيا', 'وصول_الطحان_اتقفل_نهائيا', 'وصول_نساج_اتقفل_نهائيا', 'وصول_حداد_اتقفل_نهائيا', 'وصول_طحان_اتقفل_نهائيا', 'وصول_صاحب_النول_اتقفل_نهائيا', 'وصول_صاحب_الورشة_اتقفل_نهائيا', 'وصول_صاحب_الطاحونة_اتقفل_نهائيا', 'وصول_نساجة_اتقفل_نهائيا', 'وصول_حدادة_اتقفل_نهائيا', 'وصول_طحانة_اتقفل_نهائيا', 'وصول_النساجة_اتقفل_نهائيا', 'وصول_الحدادة_اتقفل_نهائيا', 'وصول_الطحانة_اتقفل_نهائيا', 'وصول_الجزارة_اتقفل', 'وصول_الجزارة_اتقفل_نهائيا', 'وصول_جزارة_اتقفل_نهائيا', 'وصول_صاحب_الملحمة_اتقفل', 'وصول_صاحب_الملحمة_اتقفل_نهائيا', 'وصول_صاحب_المجزر_اتقفل', 'وصول_صاحب_المجزر_اتقفل_نهائيا', 'وصول_صاحبة_الملحمة_اتقفل_نهائيا', 'وصول_صاحبة_المجزر_اتقفل_نهائيا', 'وصول_الخبازة_اتقفل', 'وصول_الخبازة_اتقفل_نهائيا', 'وصول_خبازة_اتقفل_نهائيا', 'وصول_صاحب_المخبز_اتقفل', 'وصول_صاحب_المخبز_اتقفل_نهائيا', 'وصول_صاحب_الفرن_اتقفل', 'وصول_صاحب_الفرن_اتقفل_نهائيا', 'وصول_صاحبة_المخبز_اتقفل_نهائيا', 'وصول_صاحبة_الفرن_اتقفل_نهائيا', 'وصول_صاحب_المركب_اتقفل_نهائيا', 'وصول_الصيادة_اتقفل_نهائيا', 'fischer_access_gesperrt', 'fischer_portalzugang_gesperrt', 'fischer_portal_access_gesperrt', 'fischerzugang_gesperrt', 'fischerzugang_blockiert', 'وصول_السماك_اتقفل', 'وصول_السماك_اتقفل_نهائيا', 'وصول_سماك_اتقفل_نهائيا', 'وصول_الصياد_البحري_اتقفل_نهائيا', 'وصول_صياد_السمك_اتقفل_نهائيا', 'وصول_سماكة_اتقفل_نهائيا', 'وصول_السماكة_اتقفل_نهائيا', 'jaeger_access_gesperrt', 'jaeger_portalzugang_gesperrt', 'jaeger_portal_access_gesperrt', 'jaegerzugang_gesperrt', 'jaegerzugang_blockiert', 'وصول_الصياد_اتقفل', 'وصول_الصياد_اتقفل_نهائيا', 'وصول_صياد_اتقفل_نهائيا', 'وصول_القناص_اتقفل_نهائيا', 'وصول_صيادة_اتقفل_نهائيا', 'konditor_access_gesperrt', 'konditor_portalzugang_gesperrt', 'konditor_portal_access_gesperrt', 'konditorzugang_gesperrt', 'konditorzugang_blockiert', 'وصول_الحلواني_اتقفل', 'وصول_الحلواني_اتقفل_نهائيا', 'وصول_حلواني_اتقفل_نهائيا', 'وصول_صانع_الحلويات_اتقفل_نهائيا', 'وصول_حلوانية_اتقفل_نهائيا', 'وصول_الحلوانية_اتقفل', 'وصول_الحلوانية_اتقفل_نهائيا', 'وصول_صاحب_محل_الحلويات_اتقفل', 'وصول_صاحب_محل_الحلويات_اتقفل_نهائيا', 'وصول_صاحبة_محل_الحلويات_اتقفل_نهائيا' /* R130 */, 'metzger_access_gesperrt', 'metzger_portalzugang_gesperrt', 'metzger_portal_access_gesperrt', 'metzgerzugang_gesperrt', 'metzgerzugang_blockiert', 'وصول_القصاب_اتقفل', 'وصول_قصابة_اتقفل_نهائيا', 'وصول_قصابية_اتقفل_نهائيا', 'schuster_access_gesperrt', 'schuster_portalzugang_gesperrt', 'schuster_portal_access_gesperrt', 'schusterzugang_gesperrt', 'schusterzugang_blockiert', 'وصول_الإسكافي_اتقفل', 'وصول_الإسكافي_اتقفل_نهائيا', 'وصول_إسكافي_اتقفل_نهائيا', 'وصول_صانع_الأحذية_اتقفل_نهائيا', 'وصول_مصلح_الأحذية_اتقفل_نهائيا', 'وصول_الإسكافية_اتقفل_نهائيا', 'وصول_إسكافية_اتقفل_نهائيا', 'وصول_صاحب_محل_الأحذية_اتقفل', 'وصول_صاحب_محل_الأحذية_اتقفل_نهائيا', 'وصول_صاحبة_محل_الأحذية_اتقفل', 'وصول_صاحبة_محل_الأحذية_اتقفل_نهائيا' /* R131 */, 'schneider_access_gesperrt', 'schneider_portalzugang_gesperrt', 'schneider_portal_access_gesperrt', 'schneiderzugang_gesperrt', 'schneiderzugang_blockiert', 'وصول_الخياط_اتقفل', 'وصول_الخياط_اتقفل_نهائيا', 'وصول_خياط_اتقفل_نهائيا', 'وصول_الترزي_اتقفل_نهائيا', 'وصول_ترزي_اتقفل_نهائيا', 'وصول_الخياطة_اتقفل_نهائيا', 'وصول_خياطة_اتقفل_نهائيا', 'وصول_الخياطة_اتقفل', 'وصول_خياطة_اتقفل', 'وصول_صاحب_محل_الملابس_اتقفل', 'وصول_صاحب_محل_الملابس_اتقفل_نهائيا', 'وصول_صاحبة_محل_الملابس_اتقفل', 'وصول_صاحبة_محل_الملابس_اتقفل_نهائيا' /* R132 */, 'fleischer_access_gesperrt', 'fleischer_portalzugang_gesperrt', 'fleischer_portal_access_gesperrt', 'fleischerzugang_gesperrt', 'fleischerzugang_blockiert', 'وصول_الجزار_اتقفل', 'وصول_الجزار_اتقفل_نهائيا', 'وصول_جزار_اتقفل_نهائيا', 'وصول_القصاب_اتقفل_نهائيا', 'وصول_قصاب_اتقفل_نهائيا', 'وصول_اللحام_اتقفل_نهائيا', 'وصول_لحام_اتقفل_نهائيا', 'وصول_اللحام_اتقفل', 'وصول_لحام_اتقفل', 'وصول_اللحامة_اتقفل_نهائيا', 'وصول_لحامة_اتقفل_نهائيا', 'وصول_اللحامة_اتقفل', 'وصول_لحامة_اتقفل', 'وصول_صاحب_محل_اللحوم_اتقفل', 'وصول_صاحب_محل_اللحوم_اتقفل_نهائيا', 'وصول_صاحبة_محل_اللحوم_اتقفل', 'وصول_صاحبة_محل_اللحوم_اتقفل_نهائيا' /* R133 */, 'وصول_الفران_اتقفل', 'وصول_فران_اتقفل', 'وصول_الفرانة_اتقفل_نهائيا', 'وصول_فرانة_اتقفل_نهائيا', 'وصول_الفرانة_اتقفل', 'وصول_فرانة_اتقفل', 'وصول_صاحبة_المخبز_اتقفل' /* R134 */, 'baecker_access_gesperrt', 'baecker_portalzugang_gesperrt', 'baecker_portal_access_gesperrt', 'baeckerzugang_gesperrt', 'baeckerzugang_blockiert', 'وصول_الخباز_اتقفل', 'وصول_الخباز_اتقفل_نهائيا', 'وصول_خباز_اتقفل_نهائيا', 'وصول_الفران_اتقفل_نهائيا', 'وصول_فران_اتقفل_نهائيا', 'kellner_access_gesperrt', 'kellner_portalzugang_gesperrt', 'kellner_portal_access_gesperrt', 'kellnerzugang_gesperrt', 'kellnerzugang_blockiert', 'وصول_الجرسون_اتقفل', 'وصول_الجرسون_اتقفل_نهائيا', 'وصول_جرسون_اتقفل_نهائيا', 'وصول_الجرسونة_اتقفل', 'وصول_الجرسونة_اتقفل_نهائيا', 'وصول_جرسونة_اتقفل_نهائيا', 'وصول_صاحب_المطعم_اتقفل', 'وصول_صاحب_المطعم_اتقفل_نهائيا', 'وصول_صاحبة_المطعم_اتقفل_نهائيا' /* R129 */, 'koch_access_gesperrt', 'koch_portalzugang_gesperrt', 'koch_portal_access_gesperrt', 'kochzugang_gesperrt', 'kochzugang_blockiert', 'وصول_الطباخ_اتقفل', 'وصول_الطباخ_اتقفل_نهائيا', 'وصول_طباخ_اتقفل_نهائيا', 'وصول_الشيف_اتقفل_نهائيا', 'وصول_شيف_اتقفل_نهائيا' /* R113 */, 'وصول_الطباخة_اتقفل', 'وصول_الطباخة_اتقفل_نهائيا', 'وصول_طباخة_اتقفل_نهائيا', 'وصول_صاحب_المطبخ_اتقفل', 'وصول_صاحب_المطبخ_اتقفل_نهائيا', 'وصول_صاحبة_المطبخ_اتقفل_نهائيا' /* R128 */, 'gaertner_access_gesperrt', 'gaertner_portalzugang_gesperrt', 'gaertner_portal_access_gesperrt', 'gaertnerzugang_gesperrt', 'gaertnerzugang_blockiert', 'وصول_الجنايني_اتقفل', 'وصول_الجنايني_اتقفل_نهائيا', 'وصول_جنايني_اتقفل_نهائيا', 'وصول_بستاني_اتقفل_نهائيا', 'وصول_البستاني_اتقفل_نهائيا' /* R112 */, 'وصول_البستاني_اتقفل', 'وصول_بستاني_اتقفل', 'وصول_البستانية_اتقفل_نهائيا', 'وصول_بستانية_اتقفل_نهائيا', 'وصول_البستانية_اتقفل', 'وصول_بستانية_اتقفل', 'وصول_الجناينية_اتقفل_نهائيا', 'وصول_جناينية_اتقفل_نهائيا', 'وصول_الجناينية_اتقفل', 'وصول_جناينية_اتقفل', 'وصول_صاحب_المشتل_اتقفل_نهائيا', 'وصول_صاحبة_المشتل_اتقفل_نهائيا', 'وصول_صاحب_المشتل_اتقفل', 'وصول_صاحبة_المشتل_اتقفل' /* R135 */, 'putzfrau_access_gesperrt', 'putzfrau_portalzugang_gesperrt', 'putzfrau_portal_access_gesperrt', 'putzfrauzugang_gesperrt', 'putzfrauzugang_blockiert', 'وصول_عاملة_النظافة_اتقفل', 'وصول_عاملة_النظافة_اتقفل_نهائيا', 'وصول_عاملة_نظافة_اتقفل_نهائيا' /* R111 */, 'وصول_المنظفة_اتقفل', 'وصول_المنظفة_اتقفل_نهائيا', 'وصول_منظفة_اتقفل', 'وصول_منظفة_اتقفل_نهائيا', 'وصول_عاملة_التنظيف_اتقفل', 'وصول_عاملة_التنظيف_اتقفل_نهائيا', 'وصول_عاملة_تنظيف_اتقفل_نهائيا', 'وصول_صاحبة_شركة_النظافة_اتقفل', 'وصول_صاحبة_شركة_النظافة_اتقفل_نهائيا', 'وصول_صاحب_شركة_النظافة_اتقفل', 'وصول_صاحب_شركة_النظافة_اتقفل_نهائيا', 'وصول_الشغالة_اتقفل', 'وصول_الشغالة_اتقفل_نهائيا', 'وصول_شغالة_اتقفل', 'وصول_شغالة_اتقفل_نهائيا', 'وصول_عاملة_نظافة_اتقفل' /* R136 */, 'magd_access_gesperrt', 'magd_portalzugang_gesperrt', 'magd_portal_access_gesperrt', 'magdzugang_gesperrt', 'magdzugang_blockiert', 'وصول_الخادمة_اتقفل', 'وصول_الخادمة_اتقفل_نهائيا', 'وصول_خادمة_اتقفل_نهائيا' /* R110 */, 'وصول_خادمة_اتقفل', 'وصول_الخدامة_اتقفل', 'وصول_الخدامة_اتقفل_نهائيا', 'وصول_خدامة_اتقفل', 'وصول_خدامة_اتقفل_نهائيا', 'وصول_عاملة_المنزل_اتقفل', 'وصول_عاملة_المنزل_اتقفل_نهائيا', 'وصول_عاملة_منزل_اتقفل_نهائيا', 'وصول_مدبرة_المنزل_اتقفل', 'وصول_مدبرة_المنزل_اتقفل_نهائيا', 'وصول_مدبرة_منزل_اتقفل_نهائيا', 'وصول_صاحبة_مكتب_الخدمة_اتقفل', 'وصول_صاحبة_مكتب_الخدمة_اتقفل_نهائيا', 'وصول_صاحب_مكتب_الخدمة_اتقفل', 'وصول_صاحب_مكتب_الخدمة_اتقفل_نهائيا' /* R137 */, 'knecht_access_gesperrt', 'knecht_portalzugang_gesperrt', 'knecht_portal_access_gesperrt', 'knechtzugang_gesperrt', 'knechtzugang_blockiert', 'وصول_العامل_اتقفل', 'وصول_العامل_اتقفل_نهائيا', 'وصول_عامل_اتقفل_نهائيا' /* R109 */, 'وصول_خادم_اتقفل_نهائيا' /* R108 */, 'وصول_الأجير_اتقفل', 'وصول_الأجير_اتقفل_نهائيا', 'وصول_أجير_اتقفل', 'وصول_أجير_اتقفل_نهائيا', 'وصول_عامل_المنزل_اتقفل', 'وصول_عامل_المنزل_اتقفل_نهائيا', 'وصول_عامل_منزل_اتقفل_نهائيا', 'وصول_مدبر_المنزل_اتقفل', 'وصول_مدبر_المنزل_اتقفل_نهائيا', 'وصول_مدبر_منزل_اتقفل_نهائيا', 'وصول_الصبي_اتقفل', 'وصول_الصبي_اتقفل_نهائيا', 'وصول_صبي_اتقفل', 'وصول_صبي_اتقفل_نهائيا', 'وصول_خادم_اتقفل' /* R138 */, 'وصول_الغلام_اتقفل', 'وصول_الغلام_اتقفل_نهائيا', 'وصول_غلام_اتقفل', 'وصول_غلام_اتقفل_نهائيا', 'وصول_التابع_اتقفل', 'وصول_التابع_اتقفل_نهائيا', 'وصول_تابع_اتقفل', 'وصول_تابع_اتقفل_نهائيا', 'وصول_المملوك_اتقفل', 'وصول_المملوك_اتقفل_نهائيا', 'وصول_مملوك_اتقفل', 'وصول_مملوك_اتقفل_نهائيا' /* R139 */, 'وصول_الوصيف_اتقفل', 'وصول_الوصيف_اتقفل_نهائيا', 'وصول_وصيف_اتقفل', 'وصول_وصيف_اتقفل_نهائيا', 'وصول_العبد_اتقفل', 'وصول_العبد_اتقفل_نهائيا', 'وصول_عبد_اتقفل', 'وصول_عبد_اتقفل_نهائيا', 'وصول_السايس_اتقفل', 'وصول_السايس_اتقفل_نهائيا', 'وصول_سايس_اتقفل', 'وصول_سايس_اتقفل_نهائيا' /* R140 */, 'وصول_المرافق_اتقفل', 'وصول_المرافق_اتقفل_نهائيا', 'وصول_مرافق_اتقفل', 'وصول_مرافق_اتقفل_نهائيا', 'وصول_المساعد_اتقفل', 'وصول_المساعد_اتقفل_نهائيا', 'وصول_مساعد_اتقفل', 'وصول_مساعد_اتقفل_نهائيا', 'وصول_الخادم_المنزلي_اتقفل', 'وصول_الخادم_المنزلي_اتقفل_نهائيا', 'وصول_خادم_منزلي_اتقفل', 'وصول_خادم_منزلي_اتقفل_نهائيا' /* R141 */, 'وصول_المعاون_اتقفل', 'وصول_المعاون_اتقفل_نهائيا', 'وصول_معاون_اتقفل', 'وصول_معاون_اتقفل_نهائيا', 'وصول_الخادم_الشخصي_اتقفل', 'وصول_الخادم_الشخصي_اتقفل_نهائيا', 'وصول_خادم_شخصي_اتقفل', 'وصول_خادم_شخصي_اتقفل_نهائيا', 'وصول_المرافق_المنزلي_اتقفل', 'وصول_المرافق_المنزلي_اتقفل_نهائيا', 'وصول_مرافق_منزلي_اتقفل', 'وصول_مرافق_منزلي_اتقفل_نهائيا' /* R142 */, 'وصول_الخادم_الخاص_اتقفل', 'وصول_الخادم_الخاص_اتقفل_نهائيا', 'وصول_خادم_خاص_اتقفل', 'وصول_خادم_خاص_اتقفل_نهائيا', 'وصول_المرافق_الشخصي_اتقفل', 'وصول_المرافق_الشخصي_اتقفل_نهائيا', 'وصول_مرافق_شخصي_اتقفل', 'وصول_مرافق_شخصي_اتقفل_نهائيا', 'وصول_المعاون_المنزلي_اتقفل', 'وصول_المعاون_المنزلي_اتقفل_نهائيا', 'وصول_معاون_منزلي_اتقفل', 'وصول_معاون_منزلي_اتقفل_نهائيا' /* R143 */, 'وصول_الخادم_المقيم_اتقفل', 'وصول_الخادم_المقيم_اتقفل_نهائيا', 'وصول_خادم_مقيم_اتقفل', 'وصول_خادم_مقيم_اتقفل_نهائيا', 'وصول_المرافق_الخاص_اتقفل', 'وصول_المرافق_الخاص_اتقفل_نهائيا', 'وصول_مرافق_خاص_اتقفل', 'وصول_مرافق_خاص_اتقفل_نهائيا', 'وصول_المعاون_الشخصي_اتقفل', 'وصول_المعاون_الشخصي_اتقفل_نهائيا', 'وصول_معاون_شخصي_اتقفل', 'وصول_معاون_شخصي_اتقفل_نهائيا' /* R144 */, 'وصول_الخادم_الأمين_اتقفل', 'وصول_الخادم_الأمين_اتقفل_نهائيا', 'وصول_خادم_أمين_اتقفل', 'وصول_خادم_أمين_اتقفل_نهائيا', 'وصول_المرافق_المقيم_اتقفل', 'وصول_المرافق_المقيم_اتقفل_نهائيا', 'وصول_مرافق_مقيم_اتقفل', 'وصول_مرافق_مقيم_اتقفل_نهائيا', 'وصول_المعاون_الخاص_اتقفل', 'وصول_المعاون_الخاص_اتقفل_نهائيا', 'وصول_معاون_خاص_اتقفل', 'وصول_معاون_خاص_اتقفل_نهائيا' /* R145 */, 'وصول_الخادم_النبيل_اتقفل', 'وصول_الخادم_الأمين_اتقفل_نهائيا', 'وصول_الخادم_الأمين_اتقفل', 'وصول_خادم_أمين_اتقفل_نهائيا', 'وصول_خادم_أمين_اتقفل', 'وصول_المرافق_الشريف_اتقفل_نهائيا', 'وصول_المرافق_الشريف_اتقفل', 'وصول_مرافق_شريف_اتقفل_نهائيا', 'وصول_مرافق_شريف_اتقفل', 'وصول_المعاون_النبيل_اتقفل_نهائيا', 'وصول_المعاون_النبيل_اتقفل', 'وصول_معاون_نبيل_اتقفل_نهائيا', 'وصول_معاون_نبيل_اتقفل' /* R151 */, 'وصول_المعاون_الشريف_اتقفل_نهائيا', 'وصول_المعاون_الشريف_اتقفل', 'وصول_معاون_شريف_اتقفل_نهائيا', 'وصول_معاون_شريف_اتقفل' /* R152 */, 'وصول_الخادم_الكريم_اتقفل_نهائيا', 'وصول_الخادم_الكريم_اتقفل', 'وصول_خادم_كريم_اتقفل_نهائيا', 'وصول_خادم_كريم_اتقفل', 'وصول_المرافق_الكريم_اتقفل_نهائيا', 'وصول_المرافق_الكريم_اتقفل', 'وصول_مرافق_كريم_اتقفل_نهائيا', 'وصول_مرافق_كريم_اتقفل', 'وصول_المعاون_الكريم_اتقفل_نهائيا', 'وصول_المعاون_الكريم_اتقفل', 'وصول_معاون_كريم_اتقفل_نهائيا', 'وصول_معاون_كريم_اتقفل' /* R153 */, 'وصول_الخادم_الطيب_اتقفل_نهائيا', 'وصول_الخادم_الطيب_اتقفل', 'وصول_خادم_طيب_اتقفل_نهائيا', 'وصول_خادم_طيب_اتقفل', 'وصول_المرافق_الطيب_اتقفل_نهائيا', 'وصول_المرافق_الطيب_اتقفل', 'وصول_مرافق_طيب_اتقفل_نهائيا', 'وصول_مرافق_طيب_اتقفل', 'وصول_المعاون_الطيب_اتقفل_نهائيا', 'وصول_المعاون_الطيب_اتقفل', 'وصول_معاون_طيب_اتقفل_نهائيا', 'وصول_معاون_طيب_اتقفل' /* R154 */, 'وصول_الخادم_البشوش_اتقفل_نهائيا', 'وصول_الخادم_البشوش_اتقفل', 'وصول_خادم_بشوش_اتقفل_نهائيا', 'وصول_خادم_بشوش_اتقفل', 'وصول_المرافق_البشوش_اتقفل_نهائيا', 'وصول_المرافق_البشوش_اتقفل', 'وصول_مرافق_بشوش_اتقفل_نهائيا', 'وصول_مرافق_بشوش_اتقفل', 'وصول_المعاون_البشوش_اتقفل_نهائيا', 'وصول_المعاون_البشوش_اتقفل', 'وصول_معاون_بشوش_اتقفل_نهائيا', 'وصول_معاون_بشوش_اتقفل' /* R155 */, 'وصول_الخادم_الودود_اتقفل_نهائيا', 'وصول_الخادم_الودود_اتقفل', 'وصول_خادم_ودود_اتقفل_نهائيا', 'وصول_خادم_ودود_اتقفل', 'وصول_المرافق_الودود_اتقفل_نهائيا', 'وصول_المرافق_الودود_اتقفل', 'وصول_مرافق_ودود_اتقفل_نهائيا', 'وصول_مرافق_ودود_اتقفل', 'وصول_المعاون_الودود_اتقفل_نهائيا', 'وصول_المعاون_الودود_اتقفل', 'وصول_معاون_ودود_اتقفل_نهائيا', 'وصول_معاون_ودود_اتقفل' /* R156 */, 'وصول_الخادم_اللطيف_اتقفل_نهائيا', 'وصول_الخادم_اللطيف_اتقفل', 'وصول_خادم_لطيف_اتقفل_نهائيا', 'وصول_خادم_لطيف_اتقفل', 'وصول_المرافق_اللطيف_اتقفل_نهائيا', 'وصول_المرافق_اللطيف_اتقفل', 'وصول_مرافق_لطيف_اتقفل_نهائيا', 'وصول_مرافق_لطيف_اتقفل', 'وصول_المعاون_اللطيف_اتقفل_نهائيا', 'وصول_المعاون_اللطيف_اتقفل', 'وصول_معاون_لطيف_اتقفل_نهائيا', 'وصول_معاون_لطيف_اتقفل' /* R158 */, 'وصول_الخادم_الرقيق_اتقفل_نهائيا', 'وصول_الخادم_الرقيق_اتقفل', 'وصول_خادم_رقيق_اتقفل_نهائيا', 'وصول_خادم_رقيق_اتقفل', 'وصول_المرافق_الرقيق_اتقفل_نهائيا', 'وصول_المرافق_الرقيق_اتقفل', 'وصول_مرافق_رقيق_اتقفل_نهائيا', 'وصول_مرافق_رقيق_اتقفل', 'وصول_المعاون_الرقيق_اتقفل_نهائيا', 'وصول_المعاون_الرقيق_اتقفل', 'وصول_معاون_رقيق_اتقفل_نهائيا', 'وصول_معاون_رقيق_اتقفل' /* R159 */, 'وصول_الخادم_الوديع_اتقفل_نهائيا', 'وصول_الخادم_الوديع_اتقفل', 'وصول_خادم_وديع_اتقفل_نهائيا', 'وصول_خادم_وديع_اتقفل', 'وصول_المرافق_الوديع_اتقفل_نهائيا', 'وصول_المرافق_الوديع_اتقفل', 'وصول_مرافق_وديع_اتقفل_نهائيا', 'وصول_مرافق_وديع_اتقفل', 'وصول_المعاون_الوديع_اتقفل_نهائيا', 'وصول_المعاون_الوديع_اتقفل', 'وصول_معاون_وديع_اتقفل_نهائيا', 'وصول_معاون_وديع_اتقفل' /* R160 */, 'وصول_الخادم_المهذب_اتقفل_نهائيا', 'وصول_الخادم_المهذب_اتقفل', 'وصول_خادم_مهذب_اتقفل_نهائيا', 'وصول_خادم_مهذب_اتقفل', 'وصول_المرافق_المهذب_اتقفل_نهائيا', 'وصول_المرافق_المهذب_اتقفل', 'وصول_مرافق_مهذب_اتقفل_نهائيا', 'وصول_مرافق_مهذب_اتقفل', 'وصول_المعاون_المهذب_اتقفل_نهائيا', 'وصول_المعاون_المهذب_اتقفل', 'وصول_معاون_مهذب_اتقفل_نهائيا', 'وصول_معاون_مهذب_اتقفل' /* R161 */, 'وصول_الخادم_المتواضع_اتقفل_نهائيا', 'وصول_الخادم_المتواضع_اتقفل', 'وصول_خادم_متواضع_اتقفل_نهائيا', 'وصول_خادم_متواضع_اتقفل', 'وصول_المرافق_المتواضع_اتقفل_نهائيا', 'وصول_المرافق_المتواضع_اتقفل', 'وصول_مرافق_متواضع_اتقفل_نهائيا', 'وصول_مرافق_متواضع_اتقفل', 'وصول_المعاون_المتواضع_اتقفل_نهائيا', 'وصول_المعاون_المتواضع_اتقفل', 'وصول_معاون_متواضع_اتقفل_نهائيا', 'وصول_معاون_متواضع_اتقفل' /* R162 */, 'وصول_الخادم_الوقور_اتقفل_نهائيا', 'وصول_الخادم_الوقور_اتقفل', 'وصول_خادم_وقور_اتقفل_نهائيا', 'وصول_خادم_وقور_اتقفل', 'وصول_المرافق_الوقور_اتقفل_نهائيا', 'وصول_المرافق_الوقور_اتقفل', 'وصول_مرافق_وقور_اتقفل_نهائيا', 'وصول_مرافق_وقور_اتقفل', 'وصول_المعاون_الوقور_اتقفل_نهائيا', 'وصول_المعاون_الوقور_اتقفل', 'وصول_معاون_وقور_اتقفل_نهائيا', 'وصول_معاون_وقور_اتقفل' /* R163 */, 'وصول_الخادم_المحترم_اتقفل_نهائيا', 'وصول_الخادم_المحترم_اتقفل', 'وصول_خادم_محترم_اتقفل_نهائيا', 'وصول_خادم_محترم_اتقفل', 'وصول_المرافق_المحترم_اتقفل_نهائيا', 'وصول_المرافق_المحترم_اتقفل', 'وصول_مرافق_محترم_اتقفل_نهائيا', 'وصول_مرافق_محترم_اتقفل', 'وصول_المعاون_المحترم_اتقفل_نهائيا', 'وصول_المعاون_المحترم_اتقفل', 'وصول_معاون_محترم_اتقفل_نهائيا', 'وصول_معاون_محترم_اتقفل' /* R164 */, 'وصول_الخادم_الرزين_اتقفل_نهائيا', 'وصول_الخادم_الرزين_اتقفل', 'وصول_خادم_رزين_اتقفل_نهائيا', 'وصول_خادم_رزين_اتقفل', 'وصول_المرافق_الرزين_اتقفل_نهائيا', 'وصول_المرافق_الرزين_اتقفل', 'وصول_مرافق_رزين_اتقفل_نهائيا', 'وصول_مرافق_رزين_اتقفل', 'وصول_المعاون_الرزين_اتقفل_نهائيا', 'وصول_المعاون_الرزين_اتقفل', 'وصول_معاون_رزين_اتقفل_نهائيا', 'وصول_معاون_رزين_اتقفل' /* R165 */, 'وصول_الخادم_الحنون_اتقفل_نهائيا', 'وصول_الخادم_الحنون_اتقفل', 'وصول_خادم_حنون_اتقفل_نهائيا', 'وصول_خادم_حنون_اتقفل', 'وصول_المرافق_الحنون_اتقفل_نهائيا', 'وصول_المرافق_الحنون_اتقفل', 'وصول_مرافق_حنون_اتقفل_نهائيا', 'وصول_مرافق_حنون_اتقفل', 'وصول_المعاون_الحنون_اتقفل_نهائيا', 'وصول_المعاون_الحنون_اتقفل', 'وصول_معاون_حنون_اتقفل_نهائيا', 'وصول_معاون_حنون_اتقفل' /* R157 */ /* R155 */, 'وصول_الخادم_الشريف_اتقفل_نهائيا', 'وصول_الخادم_الشريف_اتقفل', 'وصول_خادم_شريف_اتقفل_نهائيا', 'وصول_خادم_شريف_اتقفل', 'وصول_المرافق_النبيل_اتقفل_نهائيا', 'وصول_المرافق_النبيل_اتقفل', 'وصول_مرافق_نبيل_اتقفل_نهائيا', 'وصول_مرافق_نبيل_اتقفل', 'وصول_المعاون_الصادق_اتقفل_نهائيا', 'وصول_المعاون_الصادق_اتقفل', 'وصول_معاون_صادق_اتقفل_نهائيا', 'وصول_معاون_صادق_اتقفل', 'وصول_الخادم_النبيل_اتقفل_نهائيا', 'وصول_خادم_نبيل_اتقفل', 'وصول_خادم_نبيل_اتقفل_نهائيا', 'وصول_المرافق_الصادق_اتقفل', 'وصول_المرافق_الصادق_اتقفل_نهائيا', 'وصول_مرافق_صادق_اتقفل', 'وصول_مرافق_صادق_اتقفل_نهائيا', 'وصول_المعاون_المخلص_اتقفل', 'وصول_المعاون_المخلص_اتقفل_نهائيا', 'وصول_معاون_مخلص_اتقفل', 'وصول_معاون_مخلص_اتقفل_نهائيا' /* R149 */, 'وصول_الخادم_الصادق_اتقفل', 'وصول_الخادم_الصادق_اتقفل_نهائيا', 'وصول_خادم_صادق_اتقفل', 'وصول_خادم_صادق_اتقفل_نهائيا', 'وصول_المرافق_المخلص_اتقفل', 'وصول_المرافق_المخلص_اتقفل_نهائيا', 'وصول_مرافق_مخلص_اتقفل', 'وصول_مرافق_مخلص_اتقفل_نهائيا', 'وصول_المعاون_الوفي_اتقفل', 'وصول_المعاون_الوفي_اتقفل_نهائيا', 'وصول_معاون_وفي_اتقفل', 'وصول_معاون_وفي_اتقفل_نهائيا' /* R148 */, 'وصول_الخادم_المخلص_اتقفل', 'وصول_الخادم_المخلص_اتقفل_نهائيا', 'وصول_خادم_مخلص_اتقفل', 'وصول_خادم_مخلص_اتقفل_نهائيا', 'وصول_المرافق_الوفي_اتقفل', 'وصول_المرافق_الوفي_اتقفل_نهائيا', 'وصول_مرافق_وفي_اتقفل', 'وصول_مرافق_وفي_اتقفل_نهائيا', 'وصول_المعاون_الأمين_اتقفل', 'وصول_المعاون_الأمين_اتقفل_نهائيا', 'وصول_معاون_أمين_اتقفل', 'وصول_معاون_أمين_اتقفل_نهائيا' /* R147 */, 'وصول_الخادم_الوفي_اتقفل', 'وصول_الخادم_الوفي_اتقفل_نهائيا', 'وصول_خادم_وفي_اتقفل', 'وصول_خادم_وفي_اتقفل_نهائيا', 'وصول_المرافق_الأمين_اتقفل', 'وصول_المرافق_الأمين_اتقفل_نهائيا', 'وصول_مرافق_أمين_اتقفل', 'وصول_مرافق_أمين_اتقفل_نهائيا', 'وصول_المعاون_المقيم_اتقفل', 'وصول_المعاون_المقيم_اتقفل_نهائيا', 'وصول_معاون_مقيم_اتقفل', 'وصول_معاون_مقيم_اتقفل_نهائيا' /* R146 */, 'portier_access_gesperrt', 'portier_portalzugang_gesperrt', 'portier_portal_access_gesperrt', 'portierzugang_gesperrt', 'portierzugang_blockiert', 'وصول_الحاجب_اتقفل', 'وصول_الحاجب_اتقفل_نهائيا', 'وصول_حاجب_اتقفل_نهائيا' /* R107 */, 'waechter_access_gesperrt', 'waechter_portalzugang_gesperrt', 'waechter_portal_access_gesperrt', 'waechterzugang_gesperrt', 'waechterzugang_blockiert', 'وصول_الحارس_اتقفل', 'وصول_الحارس_اتقفل_نهائيا', 'وصول_حارس_اتقفل_نهائيا' /* R106 */, 'pfoertner_access_gesperrt', 'pfoertner_portalzugang_gesperrt', 'pfoertner_portal_access_gesperrt', 'pfoertnerzugang_gesperrt', 'pfoertnerzugang_blockiert', 'وصول_البواب_اتقفل', 'وصول_البواب_اتقفل_نهائيا', 'وصول_بواب_اتقفل_نهائيا' /* R105 */, 'hausmeister_access_gesperrt', 'hausmeister_portalzugang_gesperrt', 'hausmeister_portal_access_gesperrt', 'hausmeisterzugang_gesperrt', 'hausmeisterzugang_blockiert', 'وصول_المشرف_اتقفل', 'وصول_المشرف_اتقفل_نهائيا', 'وصول_مشرف_اتقفل_نهائيا' /* R104 */, 'sekretaer_access_gesperrt', 'sekretaer_portalzugang_gesperrt', 'sekretaer_portal_access_gesperrt', 'sekretaerzugang_gesperrt', 'sekretaerzugang_blockiert', 'وصول_السكرتير_اتقفل', 'وصول_السكرتير_اتقفل_نهائيا', 'وصول_سكرتير_اتقفل_نهائيا' /* R103 */, 'rektor_access_gesperrt', 'direktor_access_gesperrt', 'rektor_portalzugang_gesperrt', 'direktor_portalzugang_gesperrt', 'rektor_portal_access_gesperrt', 'direktor_portal_access_gesperrt', 'rektorzugang_gesperrt', 'direktorzugang_gesperrt', 'rektorzugang_blockiert', 'direktorzugang_blockiert' /* R102 */, 'وصول_المدير_اتقفل', 'وصول_الناظر_اتقفل', 'وصول_المدير_اتقفل_نهائيا', 'وصول_الناظر_اتقفل_نهائيا', 'وصول_مدير_اتقفل_نهائيا', 'وصول_ناظر_اتقفل_نهائيا' /* R101 */ /* R97 */,  'family_portal_access_blocked', 'وصول_بوابة_الأسرة_اتقفل', 'وصول_بوابة_الأسرة_اتقفل_نهائيا', 'familienportalzugang_blockiert' /* R85 */, 'guardian_portal_access_blocked', 'وصول_بوابة_ولي_الأمر_اتقفل', 'وصول_بوابة_ولي_الأمر_اتقفل_نهائيا', 'vormundportalzugang_blockiert', 'parent_portal_access_blocked', 'وصول_بوابة_الوالدين_اتقفل', 'وصول_بوابة_الوالدين_اتقفل_نهائيا', 'elternportalzugang_blockiert', 'student_portal_access_blocked', 'وصول_بوابة_الطالب_اتقفل', 'وصول_بوابة_الطالب_اتقفل_نهائيا', 'schuelerportalzugang_blockiert' /* R88 */]);
const hasBoolishField = (x: any, fields: Set<string>): boolean => {
  for (const k of Object.keys(x)) if (fields.has(k) && boolishGuard(x[k])) return true;
  return false;
};
const hasStampField = (x: any, fields: Set<string>): boolean => {
  for (const k of Object.keys(x)) if (fields.has(k) && stampGuard(x[k])) return true;
  return false;
};
const hasFalseField = (x: any, fields: Set<string>): boolean => {
  for (const k of Object.keys(x)) if (fields.has(k) && falseGuard(x[k])) return true;
  return false;
};
export function isDeletedRecord(x: any): boolean {
  // R38: trashed/removed/inTrash/soft_deleted + feminine/Arabic
  // value spellings (deleted:'محذوف', status:'محذوفة') resurrected
  // in Boody + the parent portal.
  // R39: gone/purged/void/bin/recycled spellings (backupEngine/
  // hodRecordUtils already read them) resurrected in Boody+portal.
  // R40: erased/wiped/terminated/expelled + Arabic مطرود resurrected.
  // R41: expelledAt stamp resurrected.
  return !!x && (hasBoolishField(x, GUARD_SET_1)
  || GUARD_SET_2.has(normGuard(x.deleted))
  || hasStampField(x, GUARD_SET_3)
  || GUARD_SET_4.has(normGuard(x.status)));
}
export function isArchivedRecord(x: any): boolean {
  // R39: hidden/inactive/suspended (+Arabic موقوف/مفصول/غير نشط)
  // students/groups/lessons still published and Boody acted.
  // R40: disabled/deactivated/withdrawn/blocked/banned/frozen/
  // paused/onHold/revoked + active/enabled/visible:false and
  // Arabic مفصولة/محظور/مجمد/متوقف/منسحب/معطل resurrected.
  // R41: withdrawnAt/blockedAt/leftAt stamps, quit/droppedOut/
  // dropped flags + status quit/dropped/left/سابت/مستبعدة/ملغية.
  // R42: terminatedAt/dismissedAt/bannedAt/deactivatedAt/
  // disabledAt/frozenAt/pausedAt/revokedAt stamps, dismissed/
  // isDismissed/isBanned/isDeactivated/left/graduated flags +
  // status dismissed/graduated/متخرجة resurrected.
  // R44: transferred/deceased (انتقلت/متوفية, flags, stamps)
  // resurrected in Boody + portal; غير_نشطة feminine too.
  // R43: graduatedAt/graduationAt stamps, isGraduated/
  // hasGraduated flags + status تخرجت/اتخرجت/خريجة resurrected
  // (Boody still carded a portal link for them).
  return !!x && !isDeletedRecord(x)
    && (GUARD_SET_12.has(normGuard(x.status))
    || hasBoolishField(x, GUARD_SET_5)
    // R51
    || hasBoolishField(x, GUARD_SET_6)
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
    || hasBoolishField(x, GUARD_SET_7)
    || hasFalseField(x, GUARD_SET_8)
    || GUARD_SET_9.has(normGuard(x.archived))
    || hasStampField(x, GUARD_SET_10)
    // R51
    || hasStampField(x, GUARD_SET_11)); /* R63 */ /* R76 */ /* R77 */ /* R75 */ /* R74 */ /* R73 */ /* R72 */ /* R71 */ /* R70 */ /* R69 */ /* R68 */ /* R67 */ /* R66 */ /* R65 */ /* R64 */ // R58+R59+R60+R61
}
// Round-7: legacy archived:true is not live-active — it must not
// block a duplicate name nor move as if active.
export function isLiveActiveRecord(x: any): boolean {
  return !!x && !isDeletedRecord(x) && !isArchivedRecord(x);
}
const isLiveActive = (s: GuardStudent): boolean => isLiveActiveRecord(s);

/** A live, active student (not in `excludeIds`) already carrying `name`
 *  in `groupId`, if any. Archived students do not exist for this check:
 *  they hold no groupId and must not block a name. */
export function findDuplicateNameInGroup<T extends GuardStudent>(
  students: T[] | null | undefined,
  name: string | null | undefined,
  groupId: string,
  excludeIds: ReadonlySet<string> = new Set()
): T | undefined {
  const key = normalizeStudentNameForGuard(name);
  if (!key) return undefined;
  // R33: padded ids (' g1 ', ' s1 ') slipped the collision check —
  // a second same-name student landed in the same group.
  const excluded = new Set([...excludeIds].map((id) => String(id || '').trim()));
  return (students || []).find(
    (s) =>
      isLiveActive(s) &&
      !excluded.has(String(s.id || '').trim()) &&
      studentBelongsToGroup(s as any, groupId) && // two-groups: extra membership counts
      normalizeStudentNameForGuard(s.name) === key
  );
}

export interface MoveDuplicateConflict {
  /** The student who would collide. */
  studentId: string;
  studentName: string;
  /** Name of the student already in (or also moving into) the target. */
  conflictName: string;
}

/**
 * First duplicate-name collision a move of `movingIds` into
 * `targetGroupId` would create: against live members already there,
 * and within the moving set itself (two same-name students from
 * different groups bulk-moved together). Students already in the
 * target group are not collisions with themselves/each other beyond
 * what already exists there.
 */
export function findMoveDuplicateConflict(
  students: GuardStudent[] | null | undefined,
  movingIds: string[],
  targetGroupId: string
): MoveDuplicateConflict | null {
  const all = students || [];
  const moving = new Set(movingIds.map((id) => String(id || '').trim())); // R33 padded
  const seenMovingNames = new Map<string, GuardStudent>();
  for (const id of movingIds) {
    const student = all.find((s) => String(s.id || '').trim() === String(id || '').trim());
    if (!student || !isLiveActive(student)) continue;
    if (studentBelongsToGroup(student, targetGroupId)) continue; // two-groups: already a member
    const key = normalizeStudentNameForGuard(student.name);
    if (!key) continue;
    const existing = findDuplicateNameInGroup(all, student.name, targetGroupId, moving);
    if (existing) {
      return { studentId: student.id, studentName: student.name || '', conflictName: existing.name || '' };
    }
    const peer = seenMovingNames.get(key);
    if (peer) {
      return { studentId: student.id, studentName: student.name || '', conflictName: peer.name || '' };
    }
    seenMovingNames.set(key, student);
  }
  return null;
}

/**
 * Students a group-archive restore may revive: only the batch that
 * archive took (stamped archivedWithGroupId/At by archiveGroup).
 * A student archived individually has no stamp (archiveStudent and
 * updateStudent clear it) and stays archived. Legacy groups archived
 * before stamping (no archivedBatchAt on the group) fall back to the
 * old archivedGroupId linkage so their students are not stranded.
 */
export function selectGroupArchiveRestoreBatch<T extends GuardStudent>(
  students: T[] | null | undefined,
  group: { id: string; archivedBatchAt?: number }
): T[] {
  // Round-7: a batch member carrying only the legacy archived:true
  // flag (status 'active') is still part of the batch to revive;
  // restore payloads clear the flag (archived:false).
  // R33: padded archivedGroupId stranded the batch archived forever.
  const gid = String(group.id || '').trim();
  const archived = (students || []).filter(
    (s) => isArchivedRecord(s) && String(s.archivedGroupId || '').trim() === gid // R23R23 variants
  );
  // R23R23: a numeric-string batch stamp is the same stamp.
  // R33: Arabic-Indic digits too ('١٧٦٦…').
  const stamp = (v: unknown): number => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v !== 'string' || !v.trim()) return 0;
    const digits = v.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
    return Number.isFinite(Number(digits)) ? Number(digits) : 0;
  };
  if (!stamp(group.archivedBatchAt)) return archived;
  return archived.filter(
    (s) => String(s.archivedWithGroupId || '').trim() === gid && stamp(s.archivedWithGroupAt) === stamp(group.archivedBatchAt)
  );
}

export interface TrashBatchEntry {
  cascadeStudentIds?: string[];
  cascadeLessonIds?: string[];
  cascadePaymentIds?: string[];
}

/** True when a group trash entry carries an explicit batch stamp
 *  (cascade delete, or plain delete which stamps an empty student/
 *  payment batch + its future lessons). Legacy entries have none and
 *  restore by linkage as before. */
export function hasTrashBatchStamp(entry: TrashBatchEntry | null | undefined): boolean {
  return Boolean(
    entry &&
      (Array.isArray(entry.cascadeStudentIds) ||
        Array.isArray(entry.cascadeLessonIds) ||
        Array.isArray(entry.cascadePaymentIds))
  );
}

/** Keep only trash entries whose item id is in the stamped batch. */
export function filterTrashBatch<T extends { item: { id: string } }>(
  entries: T[],
  batchIds: string[] | undefined
): T[] {
  const ids = new Set((batchIds || []).map((id) => (id || '').trim()).filter(Boolean));
  return entries.filter((d) => ids.has((d.item.id || '').trim()));
}
