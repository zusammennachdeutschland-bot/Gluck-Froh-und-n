import type { Group, GroupWeeklySession, Lesson } from '../types';
import { normalize24HourTime, normalizeWeekdayIndex, parseIsoDateWeekday, resolveActiveWeeklySessionForLesson } from '../services/zoomSessionStandardizer';

export function shouldShowZoomSyncWarning(params: {
  isOnline: boolean;
  resolvedZoomLink?: string | null;
}): boolean {
  // Round15: a non-string link (synced junk object) stringified to
  // '[object Object]' and counted as a real link; 'false' counted
  // as online.
  // Round34: isOnline 'true' variant read offline, warning suppressed.
  const online = (params as any)?.isOnline;
  return (online === true || online === 1
    || (typeof online === 'string' && ['true', 'yes', 'on', '1'].includes(online.trim().toLowerCase())))
    && !(typeof params.resolvedZoomLink === 'string' && params.resolvedZoomLink.trim());
}

const diagText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
// Round34: variant spellings in weekly-session rows — deleted:'false'
// read deleted, ' Zoom_API '/' Synced ' read inactive, Arabic weekday NaN.
const diagTok = (value: unknown): string => diagText(value).toLowerCase().replace(/[\s-]+/g, '_');
const diagGone = (row: any): boolean => {
  const flag = (v: unknown) => v === true || v === 1
    || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(diagTok(v)));
  return !!row && (flag(row.deleted) || flag(row.isDeleted) || diagTok(row.status) === 'deleted');
};
const diagWeekday = (value: unknown): number => {
  const t = diagText(value).replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) => {
    const c = d.charCodeAt(0);
    return String(c - (c >= 0xFF10 ? 0xFF10 : c >= 0x06F0 ? 0x06F0 : 0x0660));
  });
  const n = typeof value === 'number' ? value : /^\d+$/.test(t) ? Number(t) : NaN;
  return Number.isFinite(n) ? Math.floor(n) : -1;
};

export type ZoomReminderIdentityReason = 'LESSON_GROUP_ID_MATCHED' | 'STALE_LESSON_GROUP_ID_USED_KNOWN_PROP_GROUP' | 'GROUP_PROP_MATCHED' | 'NO_TRUSTED_GROUP_OBJECT';

export function resolveReminderGroupIdentity(params: {
  lessonGroupId?: string | null;
  suppliedGroup?: Group | null;
  groups: Group[];
}): { group: Group | null; resolverGroupId?: string; identityReasonCode: ZoomReminderIdentityReason } {
  const lessonGroupId = diagText(params?.lessonGroupId);
  const suppliedGroupId = diagText(params?.suppliedGroup?.id);
  const groups = Array.isArray(params?.groups) ? params.groups : [];
  const groupIdOf = (group: any): string => diagText(group?.id);
  if (lessonGroupId) {
    const exactGroup = groups.find(group => groupIdOf(group) === lessonGroupId);
    if (exactGroup) return { group: exactGroup, resolverGroupId: groupIdOf(exactGroup), identityReasonCode: 'LESSON_GROUP_ID_MATCHED' };
  }
  if (suppliedGroupId) {
    const knownSuppliedGroup = groups.find(group => groupIdOf(group) === suppliedGroupId);
    if (knownSuppliedGroup) return {
      group: knownSuppliedGroup,
      resolverGroupId: groupIdOf(knownSuppliedGroup),
      identityReasonCode: lessonGroupId && lessonGroupId !== suppliedGroupId
        ? 'STALE_LESSON_GROUP_ID_USED_KNOWN_PROP_GROUP'
        : 'GROUP_PROP_MATCHED'
    };
    if (!lessonGroupId || suppliedGroupId === lessonGroupId) {
      return {
        group: params.suppliedGroup && params.suppliedGroup.id === suppliedGroupId
          ? params.suppliedGroup
          : { ...params.suppliedGroup, id: suppliedGroupId } as Group,
        resolverGroupId: suppliedGroupId,
        identityReasonCode: 'GROUP_PROP_MATCHED',
      };
    }
  }
  return { group: null, resolverGroupId: lessonGroupId || undefined, identityReasonCode: 'NO_TRUSTED_GROUP_OBJECT' };
}

export type ZoomReminderResolutionReason =
  | 'RESOLVED_EXACT_SLOT'
  | 'RESOLVED_GROUP_WIDE_FALLBACK'
  | 'NO_GROUP_ID'
  | 'NO_SESSION_COLLECTION'
  | 'INVALID_TARGET_WEEKDAY'
  | 'INVALID_TARGET_TIME'
  | 'NO_ROWS_FOR_GROUP_ID'
  | 'ROWS_NOT_ACTIVE_API_SYNCED'
  | 'ACTIVE_API_ROWS_MISSING_URL'
  | 'NO_MATCHING_GROUP_SESSION';

export interface ZoomReminderResolutionDiagnostics {
  reasonCode: ZoomReminderResolutionReason;
  targetGroupId?: string;
  lessonGroupId?: string;
  effectiveLessonGroupId?: string;
  lessonDate?: string;
  lessonTime?: string;
  normalizedWeekday: number;
  normalizedTime: string;
  matchingGroupRows: Array<{
    id: string;
    groupId: string;
    deleted: boolean;
    meetingSource: string;
    syncState: string;
    hasZoomJoinUrl: boolean;
    weekday: number;
    startTime: string;
  }>;
  resolvedSessionId?: string;
  resolverGroupId?: string;
  identityReasonCode?: ZoomReminderIdentityReason;
}

export function diagnoseZoomReminderResolution(params: {
  targetGroup?: Partial<Group> | null;
  lesson?: Partial<Lesson> | null;
  effectiveLesson?: Partial<Lesson> | null;
  groupWeeklySessions?: GroupWeeklySession[] | null;
  targetDay?: string | number | null;
  targetTime?: string | null;
  resolverGroupId?: string | null;
  identityReasonCode?: ZoomReminderIdentityReason;
}): ZoomReminderResolutionDiagnostics {
  const lesson = params.lesson || params.effectiveLesson;
  const effectiveLesson = params.effectiveLesson || lesson;
  const targetGroupId = diagText(params.targetGroup?.id) || undefined;
  const lessonGroupId = diagText(lesson?.groupId) || undefined;
  const effectiveLessonGroupId = diagText(effectiveLesson?.groupId) || undefined;
  // The effective lesson owns the group identity. The supplied group object is contextual
  // and may be stale when a lesson was opened from an imported/duplicate group record.
  const groupId = diagText(params.resolverGroupId) || effectiveLessonGroupId || lessonGroupId || targetGroupId;
  const date = diagText(effectiveLesson?.date) || diagText(lesson?.date) || undefined;
  const time = diagText(effectiveLesson?.time) || diagText(params.targetTime) || undefined;
  const weekdayFromDate = parseIsoDateWeekday(date);
  const normalizedWeekday = weekdayFromDate >= 0 ? weekdayFromDate : normalizeWeekdayIndex(params.targetDay);
  const normalizedTime = normalize24HourTime(time, '');
  const allRows = (Array.isArray(params.groupWeeklySessions) ? params.groupWeeklySessions : [])
    .filter((row) => row && typeof row === 'object');
  const rows = groupId ? allRows.filter(row => diagText(row.groupId) === groupId) : [];
  const rowHasUrl = (row: any): boolean => typeof row?.zoomJoinUrl === 'string' && Boolean(row.zoomJoinUrl.trim());
  const resolved = resolveActiveWeeklySessionForLesson({
    groupId,
    lesson: effectiveLesson,
    groupWeeklySessions: allRows,
    targetDay: params.targetDay,
    targetTime: time
  });

  let reasonCode: ZoomReminderResolutionReason;
  if (resolved) {
    const exact = resolved.weekday === normalizedWeekday &&
      normalize24HourTime(resolved.startTime, '') === normalizedTime;
    reasonCode = exact ? 'RESOLVED_EXACT_SLOT' : 'RESOLVED_GROUP_WIDE_FALLBACK';
  } else if (!groupId) reasonCode = 'NO_GROUP_ID';
  else if (!Array.isArray(params.groupWeeklySessions)) reasonCode = 'NO_SESSION_COLLECTION';
  else if (rows.length === 0) reasonCode = 'NO_ROWS_FOR_GROUP_ID';
  else if (!rows.some(row => !diagGone(row) && diagTok(row.meetingSource) === 'zoom_api' && diagTok(row.syncState) === 'synced')) {
    reasonCode = 'ROWS_NOT_ACTIVE_API_SYNCED';
  } else if (!rows.some(row => !diagGone(row) && diagTok(row.meetingSource) === 'zoom_api' && diagTok(row.syncState) === 'synced' && rowHasUrl(row))) {
    reasonCode = 'ACTIVE_API_ROWS_MISSING_URL';
  } else if (normalizedWeekday < 0) reasonCode = 'INVALID_TARGET_WEEKDAY';
  else if (!normalizedTime) reasonCode = 'INVALID_TARGET_TIME';
  else reasonCode = 'NO_MATCHING_GROUP_SESSION';

  return {
    reasonCode,
    targetGroupId,
    lessonGroupId,
    effectiveLessonGroupId,
    lessonDate: date,
    lessonTime: time || undefined,
    normalizedWeekday,
    normalizedTime,
    matchingGroupRows: rows.map(row => ({
      id: diagText(row.id),
      groupId: diagText(row.groupId),
      deleted: diagGone(row),
      meetingSource: diagText(row.meetingSource),
      syncState: diagText(row.syncState),
      hasZoomJoinUrl: rowHasUrl(row),
      // Round15: junk weekday was NaN (JSON null) in diagnostics.
      weekday: diagWeekday(row.weekday),
      startTime: diagText(row.startTime)
    })),
    resolvedSessionId: resolved?.id,
    resolverGroupId: groupId || undefined,
    identityReasonCode: params.identityReasonCode
  };
}

export function logZoomReminderPipeline(stage: string, payload: unknown): void {
  if (typeof console !== 'undefined') {
    console.info('[Zoom Reminder Pipeline]', stage, payload);
  }
}
