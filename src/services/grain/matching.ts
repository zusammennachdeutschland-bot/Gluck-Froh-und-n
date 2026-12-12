// Grain matching: lesson matching, two-part pairs, group learning, sync.

import { GrainDiscoveredRecording, GrainGroupLearningCorrectionEntry, GrainGroupLearningRecord, GrainLessonMatchCandidate, GrainLessonMetadata, GrainMatchEvidence, GrainMatchStatus, GrainPart2DetectionConfig, GrainShareAccessClassification, GrainWorkflowStatusBadge, GrainZoomLinkVerificationStatus, GrainMatchTier, GrainConfidenceLevel, GrainRecordingMatch, GroupWeeklySession, ZoomMeetingHistory, Group, Lesson, Student } from '../../types';
import { extractNumericZoomMeetingId, normalizeWeekdayIndex, parseStandardizedZoomTopic } from '../zoomSessionStandardizer';
import { getGroupMeetingLink } from '../../utils/groupPlatformUtils';
import { isDateMatchingGroupRecurrence } from '../../utils/scheduleUtils';
import { loadGrainRecordingMatches, loadGroupWeeklySessions, loadZoomMeetingHistory, saveGrainRecordingMatches } from '../zoomService';
import type { ConfirmGrainMatchResult } from './types';
import { GRAIN_GROUP_LEARNING_STORAGE_KEY, GRAIN_REMOVED_LIBRARY_IDS_KEY, dispatchGrainLibraryChanged, grainMemoryFallbacks } from './storage';
import { redactGrainSecrets, loadGrainIntegrationMeta, saveGrainIntegrationMeta, formatGrainIso8601Timestamp, executeScopedGrainOperation } from './api';
import { loadRemovedGrainLibraryIds, buildGrainRecordingUnlinkPatch, loadDiscoveredGrainRecordings, saveDiscoveredGrainRecordings, isGrainRecordingUrl, classifyGrainRecordingShareAccess } from './library';
import { extractGrainAiSummaryText, extractStructuredLessonContentForLesson, applyExtractedLessonContentToLesson } from './aiNotes';

// ==========================================
// PART 10: SMART RECURRING LESSON & GROUP LEARNING ENGINE (`GrainGroupLearningRecord`)
// ==========================================

export const DEFAULT_PART2_DETECTION_CONFIG: GrainPart2DetectionConfig = {
  expectedGapMinutes: 40,
  minGapMinutes: 32,
  maxGapMinutes: 52
};

export function normalizePart2DetectionConfig(
  raw?: Partial<GrainPart2DetectionConfig> | null
): GrainPart2DetectionConfig {
  const expected = Number(raw?.expectedGapMinutes);
  const min = Number(raw?.minGapMinutes);
  const max = Number(raw?.maxGapMinutes);
  const expectedGapMinutes = Number.isFinite(expected) && expected >= 15 && expected <= 90 ? expected : 40;
  const minGapMinutes =
    Number.isFinite(min) && min >= 10 && min <= expectedGapMinutes
      ? min
      : Math.max(20, expectedGapMinutes - 8);
  const maxGapMinutes =
    Number.isFinite(max) && max >= expectedGapMinutes && max <= 120
      ? max
      : Math.min(90, expectedGapMinutes + 12);
  return {
    expectedGapMinutes,
    minGapMinutes,
    maxGapMinutes
  };
}

export function sanitizeGrainGroupLearningRecord(raw: any, activeGroups?: Group[]): GrainGroupLearningRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const grainRecordingId = String(raw.grainRecordingId || '').trim();
  const lessonId = String(raw.lessonId || '').trim();
  const groupId = String(raw.groupId || '').trim();
  if (!id || !grainRecordingId || !lessonId || !groupId) return null;

  let obsoleteGroup = Boolean(raw.obsoleteGroup);
  if (Array.isArray(activeGroups) && activeGroups.length > 0) {
    const groupExists = activeGroups.some((g) => g && !g.deleted && g.id === groupId);
    if (!groupExists) {
      obsoleteGroup = true;
    }
  }

  const correctionHistory: GrainGroupLearningCorrectionEntry[] | undefined = Array.isArray(raw.correctionHistory)
    ? raw.correctionHistory
        .filter((c: any) => c && typeof c === 'object' && typeof c.chosenGroupId === 'string')
        .slice(0, 15)
        .map((c: any) => ({
          correctedAt: String(c.correctedAt || new Date().toISOString()),
          ...(typeof c.previousSuggestedGroupId === 'string' && c.previousSuggestedGroupId
            ? { previousSuggestedGroupId: c.previousSuggestedGroupId.slice(0, 128) }
            : {}),
          ...(typeof c.previousSuggestedLessonId === 'string' && c.previousSuggestedLessonId
            ? { previousSuggestedLessonId: c.previousSuggestedLessonId.slice(0, 128) }
            : {}),
          chosenGroupId: String(c.chosenGroupId).slice(0, 128),
          chosenLessonId: String(c.chosenLessonId || lessonId).slice(0, 128)
        }))
    : undefined;

  const recDayOfWeek = Number.isFinite(Number(raw.recordingDayOfWeek)) ? Number(raw.recordingDayOfWeek) : 0;
  const lessonWeekday = Number.isFinite(Number(raw.lessonWeekday)) ? Number(raw.lessonWeekday) : recDayOfWeek;
  const recStartTime = String(raw.recordingStartTime || '00:00').slice(0, 8);
  const lessonScheduledStartTime =
    typeof raw.lessonScheduledStartTime === 'string' && raw.lessonScheduledStartTime.trim()
      ? raw.lessonScheduledStartTime.trim().slice(0, 8)
      : recStartTime;

  const scheduleRecurrence =
    raw.scheduleRecurrence === 'weekly' ||
    raw.scheduleRecurrence === 'biweekly_a' ||
    raw.scheduleRecurrence === 'biweekly_b'
      ? raw.scheduleRecurrence
      : undefined;

  return {
    id: redactGrainSecrets(id).slice(0, 128),
    grainRecordingId: redactGrainSecrets(grainRecordingId).slice(0, 128),
    lessonId: redactGrainSecrets(lessonId).slice(0, 128),
    groupId: redactGrainSecrets(groupId).slice(0, 128),
    studentIds: Array.isArray(raw.studentIds)
      ? raw.studentIds.map((s: any) => String(s || '').trim().slice(0, 128)).filter(Boolean).slice(0, 50)
      : [],
    recordingDate: String(raw.recordingDate || '').slice(0, 10),
    recordingDayOfWeek: recDayOfWeek,
    lessonWeekday,
    recordingStartTime: recStartTime,
    lessonScheduledStartTime,
    recordingDuration: Math.max(1, Number(raw.recordingDuration) || 60),
    ...(Number.isFinite(Number(raw.lessonScheduledDuration)) && Number(raw.lessonScheduledDuration) > 0
      ? { lessonScheduledDuration: Math.max(15, Number(raw.lessonScheduledDuration)) }
      : {}),
    ...(scheduleRecurrence ? { scheduleRecurrence } : {}),
    normalizedTitle: redactGrainSecrets(String(raw.normalizedTitle || '')).slice(0, 160),
    participantSignatures: Array.isArray(raw.participantSignatures)
      ? raw.participantSignatures.map((p: any) => normalizeNameForComparison(String(p || '')).slice(0, 60)).filter(Boolean).slice(0, 25)
      : [],
    matchingEvidence: Array.isArray(raw.matchingEvidence)
      ? raw.matchingEvidence.map((m: any) => redactGrainSecrets(String(m || '')).slice(0, 140)).filter(Boolean).slice(0, 10)
      : [],
    teacherConfirmed: Boolean(raw.teacherConfirmed),
    confirmedAt: String(raw.confirmedAt || new Date().toISOString()),
    ...(typeof raw.updatedAt === 'string' && raw.updatedAt ? { updatedAt: String(raw.updatedAt) } : {}),
    ruleEnabled: raw.ruleEnabled !== false,
    ...(raw.part2GapToleranceMinutes
      ? { part2GapToleranceMinutes: normalizePart2DetectionConfig(raw.part2GapToleranceMinutes) }
      : {}),
    ...(obsoleteGroup ? { obsoleteGroup: true } : {}),
    ...(correctionHistory && correctionHistory.length > 0 ? { correctionHistory } : {})
  };
}

export function loadGrainGroupLearningRecords(activeGroups?: Group[]): GrainGroupLearningRecord[] {
  let rawList: any[] = grainMemoryFallbacks.learning;
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(GRAIN_GROUP_LEARNING_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          rawList = parsed;
        }
      }
    } catch {
      // Fallback to in-memory
    }
  }
  const sanitized = rawList
    .map((item) => sanitizeGrainGroupLearningRecord(item, activeGroups))
    .filter((item): item is GrainGroupLearningRecord => Boolean(item));
  grainMemoryFallbacks.learning = sanitized;
  return sanitized;
}

export function saveGrainGroupLearningRecords(records: GrainGroupLearningRecord[], activeGroups?: Group[]): GrainGroupLearningRecord[] {
  const sanitized = (records || [])
    .map((item) => sanitizeGrainGroupLearningRecord(item, activeGroups))
    .filter((item): item is GrainGroupLearningRecord => Boolean(item))
    .slice(0, 300);

  // S6: only a real content change is a sync event — the P2P receive
  // path re-saves the merged list here, and re-bumping on an identical
  // save would ping-pong the settings record between devices forever.
  const previousJson = JSON.stringify(grainMemoryFallbacks.learning);
  const changed = JSON.stringify(sanitized) !== previousJson;
  grainMemoryFallbacks.learning = sanitized;
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(GRAIN_GROUP_LEARNING_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore storage quota errors
    }
  }
  if (changed) dispatchGrainLibraryChanged();
  return sanitized;
}

export function setGrainLearningRuleEnabled(
  ruleId: string,
  enabled: boolean,
  activeGroups?: Group[]
): GrainGroupLearningRecord[] {
  const cleanId = String(ruleId || '').trim();
  const current = loadGrainGroupLearningRecords(activeGroups);
  const updated = current.map((r) =>
    r.id === cleanId
      ? {
          ...r,
          ruleEnabled: Boolean(enabled),
          updatedAt: new Date().toISOString()
        }
      : r
  );
  return saveGrainGroupLearningRecords(updated, activeGroups);
}

export function deleteGrainLearningRule(
  ruleId: string,
  activeGroups?: Group[]
): GrainGroupLearningRecord[] {
  const cleanId = String(ruleId || '').trim();
  const current = loadGrainGroupLearningRecords(activeGroups);
  const filtered = current.filter((r) => r.id !== cleanId);
  return saveGrainGroupLearningRecords(filtered, activeGroups);
}

export function __resetGrainGroupLearningForTesting(): void {
  grainMemoryFallbacks.learning = [];
  grainMemoryFallbacks.removed.clear();
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(GRAIN_GROUP_LEARNING_STORAGE_KEY);
      localStorage.removeItem(GRAIN_REMOVED_LIBRARY_IDS_KEY);
    } catch {
      // Ignore
    }
  }
}

/**
 * Requirement 1 & 2 & 6: First-Time Manual Assignment = Permanent Recurring Learning.
 * Records a teacher-confirmed recording-to-lesson/group match into `GrainGroupLearningRecord`
 * keyed by stable `group.id`, recurring weekday, local scheduled start time, and student IDs.
 * - If the teacher corrects a previous suggestion or automatic match (`previousSuggestedGroupId !== lesson.groupId`),
 *   records a correction in `correctionHistory` on both the new record and any conflicting rule for the old group
 *   so the same mistake is never repeated.
 * - If the teacher confirms a lesson after a recurring schedule change, updates the learned schedule for `group.id`.
 * - Survives group name changes because `groupId` (`group.id`) is the primary identity.
 */
export function recordConfirmedGrainGroupLearning(options: {
  recording: GrainDiscoveredRecording;
  lesson: Lesson;
  groups: Group[];
  students: Student[];
  previousSuggestedGroupId?: string;
  previousSuggestedLessonId?: string;
  part2GapToleranceMinutes?: Partial<GrainPart2DetectionConfig>;
}): GrainGroupLearningRecord | null {
  const { recording, lesson, groups, students } = options;
  const groupId = String(lesson.groupId || '').trim();
  if (!groupId) return null;

  const groupObj = (groups || []).find((g) => g && !g.deleted && g.id === groupId);
  const groupExists = Boolean(groupObj);
  const groupStudents = (students || []).filter(
    (s) => s && !s.deleted && (s.groupId === groupId || (lesson.studentId && s.id === lesson.studentId))
  );
  const studentIds = groupStudents.map((s) => s.id);

  const recTime = formatLocalYmdAndTimeFromIso(recording.startDatetime);
  const dt = new Date(recording.startDatetime);
  const recDayOfWeek = !isNaN(dt.getTime()) ? dt.getDay() : 0;

  const lessonParsed = parseLessonDateTimeMinutes(lesson.date, lesson.time);
  const lessonWeekday = lessonParsed.valid
    ? new Date(
        Number(lesson.date.slice(0, 4)),
        Number(lesson.date.slice(5, 7)) - 1,
        Number(lesson.date.slice(8, 10))
      ).getDay()
    : recDayOfWeek;
  const lessonScheduledStartTime = lessonParsed.valid
    ? `${String(Math.floor(lessonParsed.minutesOfDay / 60)).padStart(2, '0')}:${String(
        lessonParsed.minutesOfDay % 60
      ).padStart(2, '0')}`
    : recTime.valid
    ? recTime.timeHm
    : lesson.time || '00:00';

  const existingRecords = loadGrainGroupLearningRecords(groups);
  const existingIdx = existingRecords.findIndex((r) => r.grainRecordingId === recording.id);
  const prevSuggestedGroupId =
    options.previousSuggestedGroupId ||
    recording.matchedGroupId ||
    recording.candidates?.[0]?.groupId ||
    (recording.suggestedLessonId
      ? (groups || []).find((g) => g.name === recording.candidates?.[0]?.groupName)?.id
      : undefined);

  const nowIso = new Date().toISOString();
  const prevHistory = existingIdx >= 0 ? existingRecords[existingIdx].correctionHistory || [] : [];
  const nextCorrections: GrainGroupLearningCorrectionEntry[] = [...prevHistory];

  if (prevSuggestedGroupId && prevSuggestedGroupId !== groupId) {
    nextCorrections.push({
      correctedAt: nowIso,
      previousSuggestedGroupId: prevSuggestedGroupId,
      ...(options.previousSuggestedLessonId ? { previousSuggestedLessonId: options.previousSuggestedLessonId } : {}),
      chosenGroupId: groupId,
      chosenLessonId: lesson.id
    });
  }

  const newRecord: GrainGroupLearningRecord = {
    id: existingIdx >= 0 ? existingRecords[existingIdx].id : `glr_${recording.id}_${groupId}`,
    grainRecordingId: recording.id,
    lessonId: lesson.id,
    groupId,
    studentIds,
    recordingDate: recTime.valid ? recTime.dateYmd : lesson.date,
    recordingDayOfWeek: recDayOfWeek,
    lessonWeekday,
    recordingStartTime: recTime.valid ? recTime.timeHm : lessonScheduledStartTime,
    lessonScheduledStartTime,
    recordingDuration: recording.durationMinutes || lesson.durationMinutes || 60,
    lessonScheduledDuration: Math.max(15, Number(lesson.durationMinutes || groupObj?.lessonDurationMinutes || 60)),
    scheduleRecurrence: lesson.scheduleRecurrence || groupObj?.scheduleRecurrence || 'weekly',
    normalizedTitle: normalizeNameForComparison(recording.title),
    participantSignatures: (recording.participantNames || [])
      .map(normalizeNameForComparison)
      .filter((p) => p.length >= 3)
      .slice(0, 20),
    matchingEvidence: (recording.matchReasons || []).slice(0, 8),
    teacherConfirmed: true,
    confirmedAt: nowIso,
    updatedAt: nowIso,
    ruleEnabled: true,
    part2GapToleranceMinutes: normalizePart2DetectionConfig(options.part2GapToleranceMinutes),
    ...(groupExists ? {} : { obsoleteGroup: true }),
    ...(nextCorrections.length > 0 ? { correctionHistory: nextCorrections } : {})
  };

  // Update existing records:
  // 1) If teacher confirmed a schedule change for this groupId, update older active rules for the same groupId
  //    so the new recurring schedule is learned without stale schedule-change warnings.
  // 2) If teacher corrected away from prevSuggestedGroupId at this time slot, append the correction entry
  //    to any matching rule of prevSuggestedGroupId.
  const nextList = existingRecords.map((item) => {
    if (item.grainRecordingId === recording.id) {
      return newRecord;
    }
    if (item.groupId === groupId && !item.obsoleteGroup && item.ruleEnabled !== false) {
      return {
        ...item,
        lessonWeekday,
        recordingDayOfWeek: recDayOfWeek,
        lessonScheduledStartTime,
        recordingStartTime: recTime.valid ? recTime.timeHm : lessonScheduledStartTime,
        studentIds: studentIds.length > 0 ? studentIds : item.studentIds,
        updatedAt: nowIso
      };
    }
    if (prevSuggestedGroupId && item.groupId === prevSuggestedGroupId) {
      const itemHistory = item.correctionHistory || [];
      return {
        ...item,
        correctionHistory: [
          ...itemHistory,
          {
            correctedAt: nowIso,
            previousSuggestedGroupId: prevSuggestedGroupId,
            chosenGroupId: groupId,
            chosenLessonId: lesson.id
          }
        ].slice(-15),
        updatedAt: nowIso
      };
    }
    return item;
  });

  if (existingIdx < 0) {
    nextList.unshift(newRecord);
  }

  saveGrainGroupLearningRecords(nextList, groups);
  return newRecord;
}

function parseTimeHmToMinutes(timeHm?: string | null): number | null {
  if (!timeHm || typeof timeHm !== 'string') return null;
  const parsed = parseLessonDateTimeMinutes('2026-01-01', timeHm);
  return parsed.valid ? parsed.minutesOfDay : null;
}

/**
 * Evaluates Smart Recurring Group Learning history for a candidate group (`group.id`) on a given recording and lesson.
 * - Only uses active (`teacherConfirmed && !obsoleteGroup && ruleEnabled !== false`) learning records.
 * - Compares recurring weekday + start-time window (including Part 2 offset window), recurring participant signatures, and title patterns.
 * - Detects if a group's recurring schedule has changed (`scheduleChangedRequiresConfirmation: true`) so Glück asks for confirmation once instead of silently learning an uncertain schedule change.
 * - Penalizes and blocks auto-assignment for a group if the teacher previously corrected away from it at that weekday/time slot.
 */
export function evaluateGroupLearningBoostForCandidate(options: {
  groupId: string;
  recordingDayOfWeek: number;
  recordingMinutesOfDay: number;
  recordingDurationMinutes: number;
  lessonWeekday?: number;
  lessonMinutesOfDay?: number;
  normalizedTitle: string;
  normalizedParticipants: string[];
  learningRecords: GrainGroupLearningRecord[];
  activeGroups: Group[];
}): {
  boostPoints: number;
  learnedRecurringRuleId?: string;
  scheduleChangedRequiresConfirmation: boolean;
  wasCorrectedAway: boolean;
  reasons: string[];
} {
  const {
    groupId,
    recordingDayOfWeek,
    recordingMinutesOfDay,
    recordingDurationMinutes,
    lessonWeekday = recordingDayOfWeek,
    lessonMinutesOfDay = recordingMinutesOfDay,
    normalizedTitle,
    normalizedParticipants,
    learningRecords,
    activeGroups
  } = options;

  if (!groupId) {
    return {
      boostPoints: 0,
      scheduleChangedRequiresConfirmation: false,
      wasCorrectedAway: false,
      reasons: []
    };
  }
  const isGroupActive = activeGroups.some((g) => g && !g.deleted && g.status !== 'archived' && g.id === groupId);
  if (!isGroupActive) {
    return {
      boostPoints: 0,
      scheduleChangedRequiresConfirmation: false,
      wasCorrectedAway: false,
      reasons: []
    };
  }

  let boost = 0;
  const reasons: string[] = [];
  let learnedRecurringRuleId: string | undefined;
  let scheduleChangedRequiresConfirmation = false;

  // Check correction history first: did the teacher explicitly reassign this weekday/time slot away from groupId?
  const correctedAwayRecords = learningRecords.filter((r) => {
    const rDay = r.lessonWeekday ?? r.recordingDayOfWeek;
    if (rDay !== recordingDayOfWeek && rDay !== lessonWeekday) return false;
    const learnedMin =
      parseTimeHmToMinutes(r.lessonScheduledStartTime) ??
      parseTimeHmToMinutes(r.recordingStartTime) ??
      0;
    if (Math.abs(learnedMin - recordingMinutesOfDay) > 55 && Math.abs(learnedMin - lessonMinutesOfDay) > 55) {
      return false;
    }
    return (r.correctionHistory || []).some(
      (c) => c.previousSuggestedGroupId === groupId && c.chosenGroupId !== groupId
    );
  });

  // Check if teacher later re-confirmed this group at this slot after the correction
  const confirmedForGroup = learningRecords.filter(
    (r) => r.teacherConfirmed && !r.obsoleteGroup && r.ruleEnabled !== false && r.groupId === groupId
  );

  const latestConfirmationMs = confirmedForGroup.reduce((max, r) => {
    const t = Date.parse(r.updatedAt || r.confirmedAt || '');
    return Number.isFinite(t) && t > max ? t : max;
  }, 0);

  const latestCorrectionAwayMs = correctedAwayRecords.reduce((max, r) => {
    for (const c of r.correctionHistory || []) {
      if (c.previousSuggestedGroupId === groupId && c.chosenGroupId !== groupId) {
        const t = Date.parse(c.correctedAt || '');
        if (Number.isFinite(t) && t > max) max = t;
      }
    }
    return max;
  }, 0);

  const wasCorrectedAway =
    correctedAwayRecords.length > 0 && latestCorrectionAwayMs >= latestConfirmationMs;

  if (confirmedForGroup.length > 0 && !wasCorrectedAway) {
    // 1. Check Recurring Weekday + Start-Time slot alignment with previous teacher confirmations for this group.id
    const timeSlotMatches = confirmedForGroup.filter((r) => {
      const learnedWeekday = r.lessonWeekday ?? r.recordingDayOfWeek;
      if (learnedWeekday !== lessonWeekday && r.recordingDayOfWeek !== recordingDayOfWeek) {
        return false;
      }
      const learnedLessonMin =
        parseTimeHmToMinutes(r.lessonScheduledStartTime) ??
        parseTimeHmToMinutes(r.recordingStartTime);
      const learnedRecMin = parseTimeHmToMinutes(r.recordingStartTime) ?? learnedLessonMin;
      if (learnedLessonMin === null || learnedRecMin === null) return false;

      const part2Cfg = normalizePart2DetectionConfig(r.part2GapToleranceMinutes);
      const matchesLessonTime = Math.abs(learnedLessonMin - lessonMinutesOfDay) <= 25;
      const matchesRecPart1Time = Math.abs(learnedRecMin - recordingMinutesOfDay) <= 30;
      const recGapFromLearnedStart = recordingMinutesOfDay - learnedLessonMin;
      const matchesRecPart2Time =
        recGapFromLearnedStart >= part2Cfg.minGapMinutes &&
        recGapFromLearnedStart <= part2Cfg.maxGapMinutes;

      return matchesLessonTime && (matchesRecPart1Time || matchesRecPart2Time);
    });

    if (timeSlotMatches.length > 0) {
      learnedRecurringRuleId = timeSlotMatches[0].id;
      boost += 18;
      reasons.push(
        `Smart Recurring Rule: matches confirmed weekly slot for group (${timeSlotMatches.length} prior confirmation(s))`
      );
    } else {
      // This group has active learned recurring rules, but this lesson's weekday or start time shifted (> 25m or different weekday).
      // Requirement 2: "If a recurring schedule changes, do not silently learn the new schedule from an uncertain match. Ask for confirmation once, then update the learned rule."
      scheduleChangedRequiresConfirmation = true;
      boost += 4;
      reasons.push(
        'Recurring schedule changed from previously learned weekday/time slot — teacher confirmation required once to update rule'
      );
    }

    // 2. Check recurring participant signatures confirmed for this group.id
    if (normalizedParticipants.length > 0) {
      const learnedParticipants = new Set<string>();
      for (const r of confirmedForGroup) {
        for (const sig of r.participantSignatures || []) {
          if (sig.length >= 3) learnedParticipants.add(sig);
        }
      }
      let sigOverlap = 0;
      for (const p of normalizedParticipants) {
        if (
          learnedParticipants.has(p) ||
          Array.from(learnedParticipants).some((lp) => lp.includes(p) || p.includes(lp))
        ) {
          sigOverlap++;
        }
      }
      if (sigOverlap > 0) {
        boost += Math.min(8, sigOverlap * 4);
        reasons.push(
          `Smart Group Learning: ${sigOverlap} participant(s) match previously confirmed group sessions`
        );
      }
    }

    // 3. Check normalized title pattern from prior confirmed sessions (stable across group renames because keyed by groupId)
    if (normalizedTitle.length >= 3) {
      const titleMatched = confirmedForGroup.some(
        (r) =>
          r.normalizedTitle &&
          r.normalizedTitle.length >= 3 &&
          (normalizedTitle.includes(r.normalizedTitle) || r.normalizedTitle.includes(normalizedTitle))
      );
      if (titleMatched) {
        boost += 6;
        reasons.push(
          'Smart Group Learning: recording title pattern matches prior confirmed sessions for this group'
        );
      }
    }

    // 4. Duration similarity with learned group duration
    // X-P2-3: only when this recording actually has a duration — an unknown
    // duration must never match a learned one (and earn the +2 below).
    const durMatched =
      recordingDurationMinutes > 0 &&
      confirmedForGroup.some(
        (r) => Math.abs((r.recordingDuration || 60) - recordingDurationMinutes) <= 15
      );
    if (durMatched && boost > 0) {
      boost += 2;
    }
  }

  if (wasCorrectedAway) {
    boost -= Math.min(24, correctedAwayRecords.length * 14);
    learnedRecurringRuleId = undefined;
    reasons.push(
      'Smart Group Learning: teacher previously corrected and reassigned this time slot to another group'
    );
  }

  return {
    boostPoints: Math.max(-24, Math.min(26, boost)),
    learnedRecurringRuleId,
    scheduleChangedRequiresConfirmation,
    wasCorrectedAway,
    reasons
  };
}

// ==========================================
// PART 9: SMART LESSON MATCHING & AUTOMATIC RECURRING ASSIGNMENT
// ==========================================

/**
 * Safely normalizes a Zoom meeting URL for comparison without discarding meaningful meeting identifiers.
 * Returns null if the URL is a Grain recording URL, invalid, or not a Zoom meeting URL.
 */
export function normalizeZoomMeetingUrl(rawUrl?: string | null): {
  canonicalUrl: string;
  meetingId: string | null;
} | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || isGrainRecordingUrl(trimmed)) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const isZoomHost = host === 'zoom.us' || host.endsWith('.zoom.us') || host === 'zoom.com' || host.endsWith('.zoom.com');
    if (!isZoomHost) {
      return null;
    }

    // Extract numeric meeting ID from /j/<id>, /wc/<id>, /w/<id>, /s/<id> or ?confno=<id>
    const pathMatch = /\/(?:j|wc|w|s)\/(\d{8,13})/i.exec(parsed.pathname);
    const confnoParam = parsed.searchParams.get('confno');
    const meetingId = pathMatch?.[1] || (confnoParam && /^\d{8,13}$/.test(confnoParam) ? confnoParam : null);

    // Normalize path (strip trailing slashes, keep personal meeting room name like /my/roomname if no numeric ID)
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (meetingId) {
      return {
        canonicalUrl: `https://zoom.us/j/${meetingId}`,
        meetingId
      };
    }
    if (cleanPath && cleanPath !== '/') {
      return {
        canonicalUrl: `https://${host}${cleanPath.toLowerCase()}`,
        meetingId: null
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Extracts the Google Meet meeting code from a Meet URL
 * (meet.google.com/xxx-yyyy-zzz). Returns the lowercased code or null when
 * the input is not a Meet URL. The group's one stable Meet link is a genuine
 * programmatic identifier — the same role the Zoom meeting ID plays — so a
 * Grain recording whose meeting_url carries the same code is a strong match
 * for a Meet lesson.
 */
export function normalizeMeetCode(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || isGrainRecordingUrl(trimmed)) return null;
  // A bare code (already extracted, e.g. from a stored field) is fine too.
  if (/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(trimmed)) return trimmed.toLowerCase();
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'meet.google.com' && !host.endsWith('.meet.google.com')) return null;
    const code = parsed.pathname.replace(/^\/+/, '').split('/')[0].toLowerCase();
    return /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

export function parseLessonDateTimeMinutes(dateStr: string, timeStr?: string): {
  valid: boolean;
  dateYmd: string;
  minutesOfDay: number;
  weekday: number;
  epochMsLocal: number;
} {
  const cleanDate = String(dateStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return { valid: false, dateYmd: '', minutesOfDay: 0, weekday: 0, epochMsLocal: 0 };
  }

  let hours = 0;
  let minutes = 0;
  const rawTime = String(timeStr || '00:00').trim();
  const amPmMatch = /^(\d{1,2}):(\d{2})\s*(AM|PM|ص|م)?$/i.exec(rawTime);
  if (amPmMatch) {
    hours = parseInt(amPmMatch[1], 10);
    minutes = parseInt(amPmMatch[2], 10);
    const mer = (amPmMatch[3] || '').toUpperCase();
    if ((mer === 'PM' || mer === 'م') && hours < 12) hours += 12;
    if ((mer === 'AM' || mer === 'ص') && hours === 12) hours = 0;
  }

  const [y, m, d] = cleanDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d, hours, minutes, 0, 0);
  return {
    valid: !isNaN(dt.getTime()),
    dateYmd: cleanDate,
    minutesOfDay: hours * 60 + minutes,
    weekday: !isNaN(dt.getTime()) ? dt.getDay() : 0,
    epochMsLocal: dt.getTime()
  };
}

function formatLocalYmdAndTimeFromIso(isoStr: string): {
  valid: boolean;
  dateYmd: string;
  timeHm: string;
  minutesOfDay: number;
  dayOfWeek: number;
  epochMs: number;
  utcDateYmd: string;
  utcMinutesOfDay: number;
  utcDayOfWeek: number;
} {
  const dt = new Date(isoStr);
  if (isNaN(dt.getTime())) {
    return {
      valid: false,
      dateYmd: '',
      timeHm: '',
      minutesOfDay: 0,
      dayOfWeek: 0,
      epochMs: 0,
      utcDateYmd: '',
      utcMinutesOfDay: 0,
      utcDayOfWeek: 0
    };
  }
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const min = String(dt.getMinutes()).padStart(2, '0');

  const utcY = dt.getUTCFullYear();
  const utcM = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const utcD = String(dt.getUTCDate()).padStart(2, '0');

  return {
    valid: true,
    dateYmd: `${yyyy}-${mm}-${dd}`,
    timeHm: `${hh}:${min}`,
    minutesOfDay: dt.getHours() * 60 + dt.getMinutes(),
    dayOfWeek: dt.getDay(),
    epochMs: dt.getTime(),
    utcDateYmd: `${utcY}-${utcM}-${utcD}`,
    utcMinutesOfDay: dt.getUTCHours() * 60 + dt.getUTCMinutes(),
    utcDayOfWeek: dt.getUTCDay()
  };
}

function normalizeNameForComparison(name?: string | null): string {
  return String(name || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Token-boundary name match (L3, 2026-12-06): the old substring check
 * (`pn.includes(sn)`) matched "Ali" inside "Salim", inflating match
 * scores toward the 78/80 auto-match thresholds. Both sides are
 * normalizeNameForComparison outputs (lowercase, single spaces); a
 * match needs the shorter side's tokens to appear as a contiguous
 * token run in the longer side — "Mohamed" matches "Mohamed Osama",
 * "Ali" never matches "Salim".
 */
export function nameTokensMatch(a: string, b: string): boolean {
  const ta = String(a || '').split(/\s+/).filter(Boolean);
  const tb = String(b || '').split(/\s+/).filter(Boolean);
  if (ta.length === 0 || tb.length === 0) return false;
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  for (let i = 0; i + short.length <= long.length; i += 1) {
    let ok = true;
    for (let j = 0; j < short.length; j += 1) {
      if (long[i + j] !== short[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

/**
 * Evaluates a single Grain recording against all candidate Glück lessons.
 * - Uses confirmed recurring group rules (`GrainGroupLearningRecord` keyed by stable `group.id`),
 *   weekday, start time, student-group relationships, duration, title, and participants.
 * - Never assigns a recording based on a student's name alone when date/time conflicts.
 * - Never assigns based on time alone if multiple lessons or groups could match (`multiple_possible_lessons`).
 * - If a recurring schedule changes, asks for confirmation once (`needs_confirmation`) instead of silently learning the new schedule.
 * - If the match is strong, unambiguous, and backed by an active confirmed recurring rule, marks it `'automatically_matched'`.
 */
/**
 * Cancelled-lesson detection (2026-12-01, Abdo's Grain-library complaint):
 * a recording that belongs to a CANCELLED lesson must never be searched for,
 * matched, or shown on the Grain recordings page. Cancelled lessons are
 * already excluded from the matcher's candidates (activeLessons filter), so
 * such a recording would otherwise land in the review queue as "unmatched"
 * and keep asking for review. This helper identifies it — using ONLY
 * programmatic identifiers (Zoom meeting ID, Meet code, calendar UID, or
 * the standardized topic) on the SAME date and group — and the matcher flags
 * it via `cancelledLessonId` so the library shows it in the review queue
 * instead of matching it. Date/time alone is never enough (same rule as
 * the matcher itself). An active lesson of the same group at the same slot
 * (or nearer) always wins over a cancelled duplicate — even on an exact
 * standardized-topic match — so a cancelled duplicate row can never hide
 * the real lesson's recording.
 */
export function findCancelledLessonForRecording(
  recording: {
    startDatetime: string;
    title?: string;
    calendarEventTitle?: string;
    zoomMeetingId?: string;
    zoomMeetingUrl?: string;
    meetCode?: string;
    calendarEventUid?: string;
  },
  lessons: Lesson[],
  groups: Group[],
  weeklySessions: GroupWeeklySession[],
  zoomHistory: ZoomMeetingHistory[]
): Lesson | undefined {
  const cancelled = (lessons || []).filter((l) => l && !l.deleted && l.status === 'cancelled');
  if (cancelled.length === 0) return undefined;
  const recTime = formatLocalYmdAndTimeFromIso(recording.startDatetime);
  if (!recTime.valid) return undefined;
  const parsedTopic =
    parseStandardizedZoomTopic(recording.title) ||
    parseStandardizedZoomTopic(recording.calendarEventTitle);
  const grainZoomId =
    extractNumericZoomMeetingId(recording.zoomMeetingId) ||
    normalizeZoomMeetingUrl(recording.zoomMeetingUrl)?.meetingId ||
    extractNumericZoomMeetingId(recording.zoomMeetingUrl);
  const grainMeetCode =
    normalizeMeetCode(recording.meetCode) || normalizeMeetCode(recording.zoomMeetingUrl);
  const cleanUid = String(recording.calendarEventUid || '').trim();
  const activeGroups = (groups || []).filter((g) => g && !g.deleted);
  const sessions = (weeklySessions || []).filter((s) => s && !s.deleted);
  const history = (zoomHistory || []).filter((h) => h && !h.deleted);
  const topicMinutes = (() => {
    if (!parsedTopic) return -1;
    const [h, m] = parsedTopic.startTime.split(':').map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : -1;
  })();

  for (const lesson of cancelled) {
    // Same local date only: a cancelled lesson on another date is a
    // different lesson, and date/time alone never identifies a recording.
    const lessonTime = parseLessonDateTimeMinutes(lesson.date, lesson.time);
    if (!lessonTime.valid || lessonTime.dateYmd !== recTime.dateYmd) continue;
    // P2-19 (review round 3): with a fixed group Zoom/Meet link, the
    // identifier alone cannot tell two same-day lessons apart — a
    // recording of an ACTIVE lesson later that day would be flagged as
    // the cancelled one's and hidden. Require the recording to start
    // near the cancelled lesson's scheduled start too. A recording far
    // from the scheduled start is never hidden: at worst it shows in
    // review as unmatched instead of disappearing.
    // S8-66: the window must also cover the Part-2 offset (+32..+52 by
    // default): a cancelled lesson's second part starts there, outside
    // the old ±30 window, so it escaped cancelled detection and the
    // standardized-session path could auto-confirm it. The active-closer
    // guard below still protects a nearer active lesson's recording.
    const signedFromCancelledStart = recTime.minutesOfDay - lessonTime.minutesOfDay;
    const part2Window = normalizePart2DetectionConfig(undefined);
    const withinCancelledWindow =
      Math.abs(signedFromCancelledStart) <= 30 ||
      (signedFromCancelledStart >= part2Window.minGapMinutes &&
        signedFromCancelledStart <= part2Window.maxGapMinutes);
    if (!withinCancelledWindow) continue;
    const group = activeGroups.find((g) => g.id === lesson.groupId);
    const groupSessions = sessions.filter((s) => s.groupId === lesson.groupId);
    const slotSession = groupSessions.find(
      (s) =>
        s.weekday === lessonTime.weekday &&
        Math.abs(
          Number(s.startTime.slice(0, 2)) * 60 +
            Number(s.startTime.slice(3, 5)) -
            lessonTime.minutesOfDay
        ) <= 30
    );

    // 1. Zoom meeting ID: the lesson's slot session, the lesson/group link,
    //    or the immutable Zoom history for the group.
    let zoomMatched = false;
    if (grainZoomId) {
      const effectiveLessonZoomId =
        slotSession?.zoomMeetingId ||
        normalizeZoomMeetingUrl(
          lesson.zoomMeetingLink || lesson.meetingLink || group?.zoomLink || ''
        )?.meetingId;
      if (effectiveLessonZoomId && effectiveLessonZoomId === grainZoomId) zoomMatched = true;
      else if (
        history.some(
          (h) =>
            h.groupId === lesson.groupId &&
            (h.previousZoomMeetingId === grainZoomId || h.newZoomMeetingId === grainZoomId)
        )
      ) {
        zoomMatched = true;
      }
    }

    // 2. Meet code: the group's one stable Meet link identifies the group;
    //    the slot is disambiguated by the same-date requirement above.
    const rawLessonMeet =
      lesson.meetingLink ||
      lesson.zoomMeetingLink ||
      getGroupMeetingLink(group) ||
      slotSession?.zoomJoinUrl ||
      '';
    const lessonMeetCode = normalizeMeetCode(rawLessonMeet);
    const meetMatched = Boolean(grainMeetCode && lessonMeetCode && grainMeetCode === lessonMeetCode);

    // 3. Calendar UID: the slot session's Google iCalUID.
    const uidMatched = Boolean(
      cleanUid &&
        slotSession &&
        (slotSession.calendarEventUid === cleanUid ||
          (slotSession.googleCalendarIcalUid
            ? slotSession.googleCalendarIcalUid === cleanUid
            : false))
    );

    // 4. Standardized topic: same group name + start time + weekday, same date.
    let topicMatched = false;
    if (parsedTopic && topicMinutes >= 0) {
      const topicGroupNorm = normalizeNameForComparison(parsedTopic.groupName);
      const lessonGroupNorm = normalizeNameForComparison(group?.name || lesson.groupName || '');
      topicMatched = Boolean(
        topicGroupNorm &&
          lessonGroupNorm &&
          topicGroupNorm === lessonGroupNorm &&
          topicMinutes === lessonTime.minutesOfDay &&
          parsedTopic.weekdayIndex === lessonTime.weekday
      );
    }

    // L13 (2026-12-06) + cancelled-duplicate fix (2026-12-11): with one
    // shared Meet/Zoom link for the whole group, a shared-identifier
    // match cannot tell two same-day lessons apart — a recording of an
    // ACTIVE lesson starting nearer its own slot (cancelled 17:30,
    // active 18:00, recording 17:55) matched the cancelled lesson's
    // Meet code and was hidden. When an active lesson of the SAME group
    // on the SAME date starts at least as close to the recording as
    // this cancelled one, this is not the cancelled lesson's recording
    // — keep looking. The guard applies to EVERY match kind, including
    // an exact standardized-topic match: a cancelled duplicate row at
    // the SAME slot as the active lesson (equal distance) must never
    // hide the active lesson's recording — the active lesson wins the
    // tie. Only when NO active lesson matches (same group + date +
    // time window) may a recording be flagged as cancelled-tied.
    const activeAtLeastAsClose = (lessons || []).some((l) => {
      if (!l || l.deleted || l.status === 'cancelled') return false;
      if (l.groupId !== lesson.groupId) return false;
      const lt = parseLessonDateTimeMinutes(l.date, l.time);
      if (!lt.valid || lt.dateYmd !== recTime.dateYmd) return false;
      return (
        Math.abs(recTime.minutesOfDay - lt.minutesOfDay) <=
        Math.abs(recTime.minutesOfDay - lessonTime.minutesOfDay)
      );
    });
    if (activeAtLeastAsClose) continue;

    if (zoomMatched || meetMatched || uidMatched || topicMatched) return lesson;
  }
  return undefined;
}

export function evaluateRecordingMatchAgainstLessons(
  recording: {
    id: string;
    title: string;
    startDatetime: string;
    endDatetime?: string;
    durationSeconds: number;
    recordingUrl: string;
    shareAccessClassification?: GrainShareAccessClassification;
    rawShareState?: string;
    sourcePlatform: string;
    zoomMeetingUrl?: string;
    zoomMeetingId?: string;
    meetCode?: string;
    calendarEventTitle?: string;
    calendarEventUid?: string;
    participantNames?: string[];
    hasAiSummary?: boolean;
    aiSummaryExcerpt?: string;
    importedAt?: string;
    removedFromLibrary?: boolean;
    detectedPartSlot?: 'part1' | 'part2';
    pairedRecordingId?: string;
    part2StartGapMinutes?: number;
  },
  lessons: Lesson[],
  groups: Group[],
  students: Student[],
  explicitLearningRecords?: GrainGroupLearningRecord[],
  part2ConfigInput?: Partial<GrainPart2DetectionConfig>,
  explicitWeeklySessions?: GroupWeeklySession[],
  explicitZoomHistory?: ZoomMeetingHistory[]
): GrainDiscoveredRecording {
  // X-P2-3: a recording with no duration from Grain must earn ZERO duration
  // points — never invent one. hasDuration is false when durationSeconds is
  // missing, 0, or non-positive; durationMinutes is then 0 (unknown).
  const hasDuration =
    typeof recording.durationSeconds === 'number' && recording.durationSeconds > 0;
  const durationMinutes = hasDuration ? Math.max(1, Math.round(recording.durationSeconds / 60)) : 0;
  const cleanRecUrl = String(recording.recordingUrl || '').trim();
  const part2Config = normalizePart2DetectionConfig(part2ConfigInput);

  const shareInfo = classifyGrainRecordingShareAccess({
    recordingUrl: cleanRecUrl,
    share_state: recording.rawShareState,
    teacherVerifiedPublic: recording.shareAccessClassification === 'public_access_verified'
  });
  const effectiveShareClassification: GrainShareAccessClassification =
    recording.shareAccessClassification || shareInfo.classification;

  if (!cleanRecUrl) {
    return {
      ...recording,
      durationMinutes,
      shareAccessClassification: 'link_unavailable',
      matchStatus: 'inaccessible',
      cancelledLessonId: undefined,
      confidenceScore: 0,
      confidenceLevel: 'low',
      matchReasons: ['Recording URL is missing or inaccessible in Grain.'],
      candidates: [],
      workflowStatuses: ['needs_teacher_confirmation'],
      lastSyncedAt: new Date().toISOString()
    };
  }

  const activeGroups = (groups || []).filter((g) => g && !g.deleted);
  const learningRecords = explicitLearningRecords || loadGrainGroupLearningRecords(activeGroups);
  const weeklySessions = (explicitWeeklySessions || []).filter((s) => s && !s.deleted);
  const zoomHistory = (explicitZoomHistory || []).filter((h) => h && !h.deleted);

  // Check if already linked to any non-deleted lesson
  const activeLessons = (lessons || []).filter((l) => l && !l.deleted && l.status !== 'cancelled');
  const alreadyLinkedLesson = activeLessons.find((l) => {
    const r1 = (l.recordingLink || l.report?.recordingLink || '').trim();
    const r2 = (l.recordingLink2 || l.report?.recordingLink2 || '').trim();
    const gId1 = l.grainMeta?.recordingId;
    const gId2 = l.grainMeta?.recordingIdPart2;
    return (
      (r1 && r1 === cleanRecUrl) ||
      (r2 && r2 === cleanRecUrl) ||
      (gId1 && gId1 === recording.id) ||
      (gId2 && gId2 === recording.id)
    );
  });

  const recTime = formatLocalYmdAndTimeFromIso(recording.startDatetime);
  const normalizedGrainZoom = normalizeZoomMeetingUrl(recording.zoomMeetingUrl);
  const grainZoomMeetingId =
    extractNumericZoomMeetingId(recording.zoomMeetingId) ||
    normalizedGrainZoom?.meetingId ||
    extractNumericZoomMeetingId(recording.zoomMeetingUrl);
  // Meet code tier: Grain exposes the Meet meeting URL (meeting_url /
  // calendar_event.meeting_url / location) for Meet recordings. The group's
  // one stable Meet link is a programmatic identifier — the Meet equivalent
  // of the Zoom meeting ID. It identifies the GROUP; the slot within the
  // group is disambiguated by date/time, exactly like the standardized topic.
  const grainMeetCode =
    normalizeMeetCode(recording.meetCode) || normalizeMeetCode(recording.zoomMeetingUrl);
  const parsedStdTopic =
    parseStandardizedZoomTopic(recording.title) ||
    parseStandardizedZoomTopic(recording.calendarEventTitle);
  const cleanRecCalendarUid = String(recording.calendarEventUid || '').trim();
  // The recording's UID is Google's real iCalUID (from calendar_event.ical_uid),
  // so it must be compared against the session's stored Google iCalUID too —
  // NOT only the program-internal calendarEventUid, which is never sent to
  // Google and therefore can never match what Grain returns.
  const sessionMatchesCalendarUid = (s: GroupWeeklySession) =>
    s.calendarEventUid === cleanRecCalendarUid ||
    (s.googleCalendarIcalUid ? s.googleCalendarIcalUid === cleanRecCalendarUid : false);
  const normRecTitle = normalizeNameForComparison(`${recording.title} ${recording.calendarEventTitle || ''}`);
  const normParticipants = (recording.participantNames || []).map(normalizeNameForComparison).filter(Boolean);

  // Resolve global identifier owners across active/historical Zoom sessions to detect cross-identifier conflicts
  const zoomIdActiveOwner = grainZoomMeetingId
    ? weeklySessions.find((s) => s.zoomMeetingId === grainZoomMeetingId)
    : undefined;
  const zoomIdHistoryOwner =
    grainZoomMeetingId && !zoomIdActiveOwner
      ? zoomHistory.find(
          (h) => h.previousZoomMeetingId === grainZoomMeetingId || h.newZoomMeetingId === grainZoomMeetingId
        )
      : undefined;
  const zoomIdOwnerGroupId = zoomIdActiveOwner?.groupId || zoomIdHistoryOwner?.groupId;
  const zoomIdOwnerSessionId = zoomIdActiveOwner?.id || zoomIdHistoryOwner?.sessionId;

  const calendarUidOwner = cleanRecCalendarUid
    ? weeklySessions.find(sessionMatchesCalendarUid)
    : undefined;

  let parsedTopicOwnerGroupId: string | undefined;
  let parsedTopicOwnerWeekday: number | undefined;
  if (parsedStdTopic) {
    const topicGroupNorm = normalizeNameForComparison(parsedStdTopic.groupName);
    const topicFullLabel = normalizeNameForComparison(
      `${parsedStdTopic.weekdayName} - ${parsedStdTopic.startTime} - ${parsedStdTopic.groupName}`
    );
    const matchedGroupsByTopic = activeGroups.filter((g) => {
      const gNorm = normalizeNameForComparison(g.name);
      if (gNorm && gNorm === topicGroupNorm) return true;
      return zoomHistory.some(
        (h) =>
          h.groupId === g.id &&
          (normalizeNameForComparison(h.previousTopic) === topicFullLabel ||
            normalizeNameForComparison(h.newTopic) === topicFullLabel)
      );
    });
    if (matchedGroupsByTopic.length === 1) {
      parsedTopicOwnerGroupId = matchedGroupsByTopic[0].id;
      parsedTopicOwnerWeekday = normalizeWeekdayIndex(parsedStdTopic.weekdayName);
    }
  }

  const hasCrossIdentifierConflict = Boolean(
    (zoomIdOwnerGroupId && parsedTopicOwnerGroupId && zoomIdOwnerGroupId !== parsedTopicOwnerGroupId) ||
      (zoomIdOwnerGroupId && calendarUidOwner?.groupId && zoomIdOwnerGroupId !== calendarUidOwner.groupId) ||
      (parsedTopicOwnerGroupId && calendarUidOwner?.groupId && parsedTopicOwnerGroupId !== calendarUidOwner.groupId) ||
      (zoomIdOwnerSessionId && calendarUidOwner?.id && zoomIdOwnerSessionId !== calendarUidOwner.id)
  );

  const candidates: GrainLessonMatchCandidate[] = [];

  for (const lesson of activeLessons) {
    // Offline (in-person) lessons have no recording: never match a Grain
    // recording to them — date/time coincidence alone is never a link.
    if (lesson.type === 'offline') continue;
    const lessonTime = parseLessonDateTimeMinutes(lesson.date, lesson.time);
    if (!lessonTime.valid || !recTime.valid) continue;

    // Account for local date/time as well as timezone / DST offsets
    const epochDiffMinutes = Math.round(Math.abs(recTime.epochMs - lessonTime.epochMsLocal) / 60000);
    const sameLocalDate = recTime.dateYmd === lessonTime.dateYmd;
    const sameUtcDate = recTime.utcDateYmd === lessonTime.dateYmd;
    const localClockDiff = Math.abs(recTime.minutesOfDay - lessonTime.minutesOfDay);
    const utcClockDiff = Math.abs(recTime.utcMinutesOfDay - lessonTime.minutesOfDay);

    // Handle DST / timezone 60-minute shift when ISO string has explicit UTC offset
    const effectiveTimeDeltaMinutes = sameLocalDate
      ? Math.min(localClockDiff, epochDiffMinutes)
      : sameUtcDate
      ? Math.min(epochDiffMinutes, utcClockDiff)
      : epochDiffMinutes;

    const signedMinutesFromLessonStart = sameLocalDate
      ? recTime.minutesOfDay - lessonTime.minutesOfDay
      : Math.round((recTime.epochMs - lessonTime.epochMsLocal) / 60000);

    const lessonDuration = Math.max(15, Number(lesson.durationMinutes || lesson.duration || 60));
    const isWithinPart2OffsetWindow =
      signedMinutesFromLessonStart >= part2Config.minGapMinutes &&
      signedMinutesFromLessonStart <= part2Config.maxGapMinutes;

    const isDateAndTimeAligned =
      (sameLocalDate || sameUtcDate || epochDiffMinutes <= 180) &&
      (effectiveTimeDeltaMinutes <= Math.max(75, lessonDuration + 20) || isWithinPart2OffsetWindow);

    // Never assign a recording based on student/participant name or title alone when date/time conflicts!
    if (!isDateAndTimeAligned) {
      continue;
    }

    const group = activeGroups.find((g) => g.id === lesson.groupId);
    const groupSessions = weeklySessions.filter((s) => s.groupId === lesson.groupId);
    const matchedActiveSessionBySlot = groupSessions.find(
      (s) => s.weekday === lessonTime.weekday && Math.abs(Number(s.startTime.slice(0, 2)) * 60 + Number(s.startTime.slice(3, 5)) - lessonTime.minutesOfDay) <= 30
    );

    const rawLessonZoom =
      lesson.zoomMeetingLink ||
      lesson.meetingLink ||
      matchedActiveSessionBySlot?.zoomJoinUrl ||
      group?.zoomLink ||
      '';
    const normalizedLessonZoom = normalizeZoomMeetingUrl(rawLessonZoom);
    const effectiveLessonZoomId =
      matchedActiveSessionBySlot?.zoomMeetingId ||
      normalizedLessonZoom?.meetingId;

    // Meet code tier (the Meet equivalent of the Zoom meeting ID): the
    // lesson's Meet link comes from the lesson itself, the matched weekly
    // session's join URL, or the group's stable Meet link. A group's Meet
    // link is ONE code shared by all its sessions, so this identifies the
    // group — the slot is disambiguated by date/time below.
    const rawLessonMeet =
      lesson.meetingLink ||
      lesson.zoomMeetingLink ||
      getGroupMeetingLink(group) ||
      matchedActiveSessionBySlot?.zoomJoinUrl ||
      '';
    const lessonMeetCode = normalizeMeetCode(rawLessonMeet);
    const meetCodeMatched = Boolean(
      grainMeetCode && lessonMeetCode && grainMeetCode === lessonMeetCode
    );
    let meetCodeStatus: 'verified_match' | 'mismatch' | 'not_exposed' = 'not_exposed';
    if (meetCodeMatched) {
      meetCodeStatus = 'verified_match';
    } else if (grainMeetCode && lessonMeetCode) {
      meetCodeStatus = 'mismatch';
    }

    // Tier 1 check: Zoom Meeting ID (active session, lesson/group link, or immutable ZoomMeetingHistory)
    let matchedFromHistory = false;
    let matchedZoomSession: GroupWeeklySession | undefined = matchedActiveSessionBySlot;
    let tier1ZoomIdMatched = false;
    let sessionSlotZoomConflict = false;

    if (grainZoomMeetingId) {
      const slotActiveMatch =
        matchedActiveSessionBySlot && matchedActiveSessionBySlot.zoomMeetingId === grainZoomMeetingId
          ? matchedActiveSessionBySlot
          : undefined;
      const anyActiveSessionMatch =
        slotActiveMatch || groupSessions.find((s) => s.zoomMeetingId === grainZoomMeetingId);

      if (anyActiveSessionMatch) {
        // Distinguish multiple weekly sessions belonging to the same group
        if (matchedActiveSessionBySlot && anyActiveSessionMatch.id !== matchedActiveSessionBySlot.id) {
          sessionSlotZoomConflict = true;
        } else {
          tier1ZoomIdMatched = true;
          matchedZoomSession = anyActiveSessionMatch;
        }
      } else if (lesson.groupId) {
        const groupHistMatches = zoomHistory.filter(
          (h) =>
            h.groupId === lesson.groupId &&
            (h.previousZoomMeetingId === grainZoomMeetingId || h.newZoomMeetingId === grainZoomMeetingId)
        );
        const slotHistoryMatch = matchedActiveSessionBySlot
          ? groupHistMatches.find((h) => h.sessionId === matchedActiveSessionBySlot.id)
          : undefined;
        const historyMatch = slotHistoryMatch || groupHistMatches[0];
        if (historyMatch) {
          if (
            !slotHistoryMatch &&
            matchedActiveSessionBySlot &&
            historyMatch.sessionId &&
            historyMatch.sessionId !== matchedActiveSessionBySlot.id &&
            groupSessions.some((s) => s.id === historyMatch.sessionId)
          ) {
            sessionSlotZoomConflict = true;
          } else {
            tier1ZoomIdMatched = true;
            matchedFromHistory = true;
            matchedZoomSession =
              groupSessions.find((s) => s.id === historyMatch.sessionId) || matchedActiveSessionBySlot;
          }
        }
      }
      if (!tier1ZoomIdMatched && !sessionSlotZoomConflict && effectiveLessonZoomId && effectiveLessonZoomId === grainZoomMeetingId) {
        tier1ZoomIdMatched = true;
      }
    }

    let zoomLinkStatus: GrainZoomLinkVerificationStatus = 'not_exposed_by_grain';
    if (sessionSlotZoomConflict || hasCrossIdentifierConflict) {
      zoomLinkStatus = 'mismatch';
    } else if (tier1ZoomIdMatched) {
      zoomLinkStatus = 'verified_match';
    } else if (!normalizedLessonZoom && groupSessions.length === 0) {
      zoomLinkStatus = 'missing_on_lesson';
    } else if (!normalizedGrainZoom && !grainZoomMeetingId) {
      zoomLinkStatus = 'not_exposed_by_grain';
    } else {
      const idMatch =
        effectiveLessonZoomId &&
        grainZoomMeetingId &&
        effectiveLessonZoomId === grainZoomMeetingId;
      const urlMatch =
        normalizedLessonZoom &&
        normalizedGrainZoom &&
        normalizedLessonZoom.canonicalUrl === normalizedGrainZoom.canonicalUrl;
      zoomLinkStatus = idMatch || urlMatch ? 'verified_match' : 'mismatch';
    }

    if (zoomLinkStatus === 'mismatch' && effectiveTimeDeltaMinutes > 30) {
      continue;
    }

    // A Meet recording whose code belongs to a different group is not this
    // lesson's recording — same guard as the Zoom mismatch, mirrored.
    if (meetCodeStatus === 'mismatch' && effectiveTimeDeltaMinutes > 30) {
      continue;
    }

    let score = 0;
    const reasons: string[] = [];

    // 1. Primary Evidence: Lesson Date & Start Time alignment (or Part 2 ~40m offset alignment)
    if (effectiveTimeDeltaMinutes <= 10) {
      score += 64;
      reasons.push(`Exact date & start time match (${lesson.date} ${lesson.time}, Δ ${effectiveTimeDeltaMinutes}m)`);
    } else if (effectiveTimeDeltaMinutes <= 25) {
      score += 52;
      reasons.push(`Date & close start time match (${lesson.date} ${lesson.time}, Δ ${effectiveTimeDeltaMinutes}m)`);
    } else if (isWithinPart2OffsetWindow) {
      score += 54;
      reasons.push(
        `Date & Part 2 start-time offset match (+${signedMinutesFromLessonStart}m after ${lesson.time})`
      );
    } else if (effectiveTimeDeltaMinutes <= 50) {
      score += 36;
      reasons.push(`Date & overlapping session window (${lesson.date} ${lesson.time}, Δ ${effectiveTimeDeltaMinutes}m)`);
    } else {
      score += 22;
      reasons.push(`Same date within extended window (${lesson.date} ${lesson.time}, Δ ${effectiveTimeDeltaMinutes}m)`);
    }

    // 2. Primary Evidence: Student-to-Group Relationship & Participant Identity (up to 16 points)
    const lessonStudents = (students || []).filter(
      (s) =>
        s &&
        !s.deleted &&
        ((lesson.groupId && s.groupId === lesson.groupId) || (lesson.studentId && s.id === lesson.studentId))
    );
    const matchedStudentIds: string[] = [];
    for (const st of lessonStudents) {
      const stNames = [st.name, st.nameEn, st.nameAr, st.displayNameEn, st.displayNameAr]
        .map(normalizeNameForComparison)
        .filter((n) => n.length >= 3);
      const matchedInParticipants = stNames.some((sn) =>
        normParticipants.some((pn) => nameTokensMatch(sn, pn))
      );
      const matchedInTitle = stNames.some((sn) => nameTokensMatch(sn, normRecTitle));
      if (matchedInParticipants || matchedInTitle) {
        matchedStudentIds.push(st.id);
      }
    }

    if (matchedStudentIds.length > 0) {
      const studentRelationshipBoost = Math.min(16, 10 + (matchedStudentIds.length - 1) * 3);
      score += studentRelationshipBoost;
      if (lesson.groupId && group) {
        reasons.push(
          `Matched ${matchedStudentIds.length} student(s) belonging to group "${group.name}"`
        );
      } else {
        reasons.push(`Matched individual lesson student identity`);
      }
    }

    // 3. Primary/Learned Evidence: Smart Recurring Group Learning History (keyed by stable group.id)
    let learnedGroupMatchBoost = 0;
    let learnedRecurringRuleId: string | undefined;
    let scheduleChangedRequiresConfirmation = false;
    let wasCorrectedAway = false;

    if (lesson.groupId) {
      const learnedEval = evaluateGroupLearningBoostForCandidate({
        groupId: lesson.groupId,
        recordingDayOfWeek: sameLocalDate ? recTime.dayOfWeek : lessonTime.weekday,
        recordingMinutesOfDay: sameLocalDate ? recTime.minutesOfDay : lessonTime.minutesOfDay + signedMinutesFromLessonStart,
        recordingDurationMinutes: durationMinutes,
        lessonWeekday: lessonTime.weekday,
        lessonMinutesOfDay: lessonTime.minutesOfDay,
        normalizedTitle: normRecTitle,
        normalizedParticipants: normParticipants,
        learningRecords,
        activeGroups
      });
      learnedGroupMatchBoost = learnedEval.boostPoints;
      learnedRecurringRuleId = learnedEval.learnedRecurringRuleId;
      scheduleChangedRequiresConfirmation = learnedEval.scheduleChangedRequiresConfirmation;
      wasCorrectedAway = learnedEval.wasCorrectedAway;
      if (learnedGroupMatchBoost !== 0 || learnedEval.reasons.length > 0) {
        score += learnedGroupMatchBoost;
        reasons.push(...learnedEval.reasons);
      }
    }

    // 4. Secondary Evidence: Duration consistency (up to 14 points)
    // X-P2-3: only when Grain actually reported a duration. Without one,
    // durationDiff is -1 (no comparison made) and no points are awarded.
    const durationDiff = hasDuration ? Math.abs(durationMinutes - lessonDuration) : -1;
    const isLikelySplitPart =
      hasDuration &&
      (Math.abs(durationMinutes - Math.round(lessonDuration / 2)) <= 15 ||
        (durationMinutes >= 25 && durationMinutes <= 45));
    if (hasDuration && durationDiff <= 15) {
      score += 14;
      reasons.push(`Duration matches lesson (${durationMinutes}m vs ${lessonDuration}m)`);
    } else if (hasDuration && isLikelySplitPart) {
      score += 12;
      reasons.push(`Duration matches multi-part session segment (${durationMinutes}m of ${lessonDuration}m)`);
    } else if (hasDuration && durationDiff <= 30) {
      score += 6;
      reasons.push(`Duration reasonably close (${durationMinutes}m vs ${lessonDuration}m)`);
    }

    // 5. Tier 2 Standardized Topic Check & Secondary Title Evidence
    const normLessonTitle = normalizeNameForComparison(lesson.title);
    const normGroupName = normalizeNameForComparison(group?.name || lesson.groupName);
    const normStudentName = normalizeNameForComparison(lesson.studentName);

    let standardizedTopicMatched = false;
    const parsedStdTopicLabel = parsedStdTopic
      ? `${parsedStdTopic.weekdayName} - ${parsedStdTopic.startTime} - ${parsedStdTopic.groupName}`
      : '';
    if (parsedStdTopic && group?.name) {
      const topicGroupNorm = normalizeNameForComparison(parsedStdTopic.groupName);
      const exactGroupMatch =
        topicGroupNorm === normGroupName ||
        zoomHistory.some(
          (h) =>
            h.groupId === group.id &&
            (normalizeNameForComparison(h.previousTopic) === normalizeNameForComparison(parsedStdTopicLabel) ||
              normalizeNameForComparison(h.newTopic) === normalizeNameForComparison(parsedStdTopicLabel))
        );
      if (exactGroupMatch) {
        const topicWeekday = normalizeWeekdayIndex(parsedStdTopic.weekdayName);
        // S8-67: the title's slot time must be THIS lesson's time (or its
        // matched weekly slot's start, for a rescheduled lesson). Name +
        // weekday alone let another same-day slot's recording earn the
        // standardized-topic evidence (+26 / identifier gate) here.
        const [topicH, topicM] = parsedStdTopic.startTime.split(':').map(Number);
        const topicMinutes = topicH * 60 + topicM;
        const slotMinutes = matchedActiveSessionBySlot
          ? Number(matchedActiveSessionBySlot.startTime.slice(0, 2)) * 60 +
            Number(matchedActiveSessionBySlot.startTime.slice(3, 5))
          : -1;
        if (
          topicWeekday === lessonTime.weekday &&
          (topicMinutes === lessonTime.minutesOfDay || topicMinutes === slotMinutes)
        ) {
          standardizedTopicMatched = true;
        }
      }
    }

    // Tier 4 Calendar Event UID Match
    let calendarUidMatched = false;
    const matchedCalendarSession = cleanRecCalendarUid
      ? groupSessions.find(sessionMatchesCalendarUid)
      : undefined;
    if (matchedCalendarSession) {
      calendarUidMatched = true;
      matchedZoomSession = matchedZoomSession || matchedCalendarSession;
    }

    const secondaryTitleMatched = Boolean(
      standardizedTopicMatched ||
        (normGroupName && normGroupName.length >= 3 && nameTokensMatch(normGroupName, normRecTitle)) ||
        (normLessonTitle && normLessonTitle.length >= 3 && nameTokensMatch(normLessonTitle, normRecTitle)) ||
        (normStudentName && normStudentName.length >= 3 && nameTokensMatch(normStudentName, normRecTitle))
    );

    if (standardizedTopicMatched) {
      score += 26;
      reasons.push(`Standardized Zoom title matched ("${parsedStdTopicLabel}")`);
    } else if (secondaryTitleMatched) {
      score += 10;
      reasons.push('Recording title supports lesson/group name');
    }

    if (calendarUidMatched) {
      score += 18;
      reasons.push(`Calendar Event UID matched (${cleanRecCalendarUid})`);
    }

    // 6. Tier 1 Zoom Meeting ID Boost / Mismatch Check
    if (tier1ZoomIdMatched) {
      score += matchedFromHistory ? 28 : 34;
      reasons.push(
        matchedFromHistory
          ? `Zoom Meeting ID matched via session history (${grainZoomMeetingId})`
          : `Zoom Meeting ID matched active weekly session (${grainZoomMeetingId})`
      );
    } else if (zoomLinkStatus === 'verified_match') {
      score += 15;
      reasons.push(
        `Optional Zoom Meeting ID verified (${normalizedLessonZoom?.meetingId || normalizedLessonZoom?.canonicalUrl})`
      );
    } else if (zoomLinkStatus === 'mismatch') {
      score -= 22;
      reasons.push('Warning: Zoom Meeting ID differs from lesson Zoom link');
    }

    // 6b. Meet code tier: the Meet equivalent of the Zoom meeting ID (+34,
    // same weight as Tier 1). A code mismatch is a hard warning (-22),
    // mirroring the Zoom mismatch penalty.
    if (meetCodeMatched) {
      score += 34;
      reasons.push(`Google Meet code matched (${grainMeetCode})`);
    } else if (meetCodeStatus === 'mismatch') {
      score -= 22;
      reasons.push('Warning: Google Meet code differs from lesson Meet link');
    }

    const clampedScore = Math.max(0, Math.min(100, score));
    const matchTier: GrainMatchTier = meetCodeMatched
      ? 'meet_code'
      : tier1ZoomIdMatched
      ? 'zoom_meeting_id'
      : standardizedTopicMatched
      ? 'standardized_topic'
      : calendarUidMatched
      ? 'calendar_uid'
      : effectiveTimeDeltaMinutes <= 25 || isWithinPart2OffsetWindow
      ? 'date_and_session'
      : 'metadata_heuristic';
    const confidenceLevel: GrainConfidenceLevel =
      clampedScore >= 82 ? 'high' : clampedScore >= 55 ? 'medium' : 'low';

    const detectedPartSlot: 'part1' | 'part2' =
      recording.detectedPartSlot || (isWithinPart2OffsetWindow && effectiveTimeDeltaMinutes > 25 ? 'part2' : 'part1');

    const evidence: GrainMatchEvidence = {
      lessonDateMatch: sameLocalDate || sameUtcDate,
      recordingDateLocal: recTime.dateYmd,
      recordingStartTimeLocal: recTime.timeHm,
      timeDeltaMinutes: effectiveTimeDeltaMinutes,
      withinTimeWindow: isDateAndTimeAligned,
      zoomLinkStatus,
      normalizedLessonZoomId: effectiveLessonZoomId || normalizedLessonZoom?.canonicalUrl,
      normalizedGrainZoomId: grainZoomMeetingId || normalizedGrainZoom?.canonicalUrl,
      meetCodeStatus,
      matchedMeetCode: meetCodeMatched ? grainMeetCode : undefined,
      durationMinutesRecording: durationMinutes,
      durationMinutesLesson: lessonDuration,
      durationDiffMinutes: durationDiff,
      secondaryTitleMatched,
      secondaryParticipantsMatchedCount: matchedStudentIds.length,
      matchedStudentIds: matchedStudentIds.length > 0 ? matchedStudentIds : undefined,
      matchedGroupId: lesson.groupId || undefined,
      learnedGroupMatchBoost: learnedGroupMatchBoost !== 0 ? learnedGroupMatchBoost : undefined,
      learnedRecurringRuleId,
      scheduleChangedRequiresConfirmation: scheduleChangedRequiresConfirmation || undefined,
      detectedPartSlot,
      pairedRecordingId: recording.pairedRecordingId,
      part2StartGapMinutes: recording.part2StartGapMinutes,
      matchTier,
      confidenceLevel,
      matchedSessionId: matchedZoomSession?.id,
      matchedSessionCode: matchedZoomSession?.sessionCode,
      matchedFromHistory: matchedFromHistory || undefined,
      reasons
    };

    const existingR1 = (lesson.recordingLink || lesson.report?.recordingLink || '').trim() || undefined;
    const existingR2 = (lesson.recordingLink2 || lesson.report?.recordingLink2 || '').trim() || undefined;
    const recommendedSlot: 'recordingLink' | 'recordingLink2' =
      detectedPartSlot === 'part2' ? 'recordingLink2' : 'recordingLink';

    if (hasCrossIdentifierConflict) {
      reasons.push('Conflicting identifiers detected across Zoom meeting ID, standardized topic, or calendar UID — review required');
    } else if (sessionSlotZoomConflict) {
      reasons.push('Zoom meeting ID belongs to a different weekly session of this group — review required');
    } else if (parsedTopicOwnerWeekday !== undefined && parsedTopicOwnerWeekday !== lessonTime.weekday) {
      reasons.push('Standardized topic weekday differs from scheduled lesson weekday');
    }

    const hasStrongStandardizedEvidence =
      !hasCrossIdentifierConflict &&
      !sessionSlotZoomConflict &&
      ((tier1ZoomIdMatched && Boolean(matchedZoomSession || matchedFromHistory)) ||
        meetCodeMatched ||
        standardizedTopicMatched ||
        calendarUidMatched) &&
      zoomLinkStatus !== 'mismatch' &&
      meetCodeStatus !== 'mismatch' &&
      clampedScore >= 80;

    const canAutoAssign = Boolean(
      !wasCorrectedAway &&
        !hasCrossIdentifierConflict &&
        !sessionSlotZoomConflict &&
        zoomLinkStatus !== 'mismatch' &&
        meetCodeStatus !== 'mismatch' &&
        ((learnedRecurringRuleId && !scheduleChangedRequiresConfirmation && clampedScore >= 78) ||
          hasStrongStandardizedEvidence)
    );

    // Identifier gate (automatic matching, no confirmation UI): a recording
    // only becomes a candidate for a lesson when it carries at least one
    // program identifier for that lesson — a matching Zoom Meeting ID, a
    // matching Google Meet code, a matching standardized Zoom topic, a
    // matching calendar UID, or a teacher-confirmed recurring-learning rule
    // for the group. A rule exists only because the teacher explicitly
    // confirmed a previous link, keyed by the stable groupId (it is
    // auto-revoked when corrected away); a changed schedule keeps the
    // candidate but still returns needs_confirmation below, never a silent
    // auto-link. Date/time + duration + participants alone are never
    // enough: without an identifier, a recording from another lesson (same
    // day, close in time) would be suggested and picked up by the title
    // picker as if it belonged to this lesson.
    const hasProgramIdentifier =
      tier1ZoomIdMatched ||
      meetCodeMatched ||
      standardizedTopicMatched ||
      calendarUidMatched ||
      Boolean(learnedRecurringRuleId) ||
      scheduleChangedRequiresConfirmation;
    if (!hasProgramIdentifier) {
      continue;
    }

    candidates.push({
      lessonId: lesson.id,
      lessonTitle: lesson.title || group?.name || lesson.groupName,
      groupId: lesson.groupId || undefined,
      groupName: group?.name || lesson.groupName || '',
      studentId: lesson.studentId,
      studentName: lesson.studentName,
      lessonDate: lesson.date,
      lessonTime: lesson.time,
      lessonDurationMinutes: lessonDuration,
      confidenceScore: clampedScore,
      matchTier,
      confidenceLevel,
      evidence,
      existingRecordingLink: existingR1,
      existingRecordingLink2: existingR2,
      canAutoAssign,
      recommendedSlot
    });
  }

  candidates.sort((a, b) => b.confidenceScore - a.confidenceScore);

  if (alreadyLinkedLesson) {
    const linkedGroup = activeGroups.find((g) => g.id === alreadyLinkedLesson.groupId);
    // F-P2-15: an already-linked result must report the confidence the LINK
    // itself deserves — never a hardcoded 100/high, and never evidence
    // borrowed from another lesson's candidate. The only evidence this
    // result may carry is the recomputed candidate for the linked lesson
    // itself (real programmatic evidence under the X-P2-3/X-P2-4 rules:
    // identifier-gated, no time-based confidence, no match without
    // evidence). A manual, legacy, or unconfirmed link has no such
    // candidate and reports 0/low with no evidence instead of 100/high.
    const ownCandidate = candidates.find((c) => c.lessonId === alreadyLinkedLesson.id);
    const isLinkedInPart2 =
      (alreadyLinkedLesson.recordingLink2 || alreadyLinkedLesson.report?.recordingLink2 || '').trim() === cleanRecUrl ||
      alreadyLinkedLesson.grainMeta?.recordingIdPart2 === recording.id;
    const partSlot: 'part1' | 'part2' = isLinkedInPart2 ? 'part2' : 'part1';
    const statuses: GrainWorkflowStatusBadge[] = [
      ...(alreadyLinkedLesson.grainMeta?.matchedAutomatically ? (['automatically_matched'] as const) : []),
      partSlot === 'part2' ? 'part2_detected' : 'part1_detected'
    ];
    if (alreadyLinkedLesson.grainMeta?.extractedLessonContent) {
      if (alreadyLinkedLesson.grainMeta.extractedLessonContent.transcriptStatus === 'transcript_unavailable') {
        statuses.push('transcript_unavailable');
      } else {
        statuses.push('lesson_content_extracted');
      }
    }
    const noVerifiableEvidenceReason = !ownCandidate
      ? alreadyLinkedLesson.grainMeta?.matchingStatus === 'unconfirmed'
        ? 'Link was recorded without match evidence (unconfirmed) — confidence not verified.'
        : alreadyLinkedLesson.grainMeta?.matchedAutomatically
          ? 'Previously linked automatically, but the match evidence cannot be verified from the current recording and lesson data.'
          : 'Linked manually by the teacher — no automatic match evidence recorded.'
      : undefined;
    return {
      ...recording,
      durationMinutes,
      shareAccessClassification: effectiveShareClassification,
      matchStatus: 'already_linked',
      cancelledLessonId: undefined,
      suggestedLessonId: alreadyLinkedLesson.id,
      confirmedLessonId: alreadyLinkedLesson.id,
      matchedGroupId: alreadyLinkedLesson.groupId || undefined,
      matchedGroupName: linkedGroup?.name || alreadyLinkedLesson.groupName || undefined,
      matchedStudentIds: ownCandidate?.evidence?.matchedStudentIds,
      confidenceScore: ownCandidate ? ownCandidate.confidenceScore : 0,
      // No tier is claimed when the link has no verifiable evidence — the
      // old 'date_and_session' fallback overstated it the same way 100 did.
      matchTier: ownCandidate?.matchTier,
      confidenceLevel: ownCandidate ? ownCandidate.confidenceLevel : 'low',
      matchedSessionId: ownCandidate?.evidence?.matchedSessionId,
      matchedSessionCode: ownCandidate?.evidence?.matchedSessionCode,
      matchReasons: [
        `Already linked to lesson "${alreadyLinkedLesson.title || linkedGroup?.name || alreadyLinkedLesson.groupName}" (${alreadyLinkedLesson.date})`,
        ...(noVerifiableEvidenceReason ? [noVerifiableEvidenceReason] : [])
      ],
      evidence: ownCandidate?.evidence,
      candidates,
      detectedPartSlot: partSlot,
      workflowStatuses: statuses,
      lastSyncedAt: new Date().toISOString()
    };
  }

  if (candidates.length === 0) {
    // A cancelled lesson's recording must never be searched for or matched:
    // if the recording's programmatic identifiers point at a cancelled
    // lesson (same date + Zoom ID / Meet code / calendar UID / standardized
    // topic) and no active lesson matches the same slot, flag it so the
    // library shows it in the review queue instead of matching it.
    // It is NOT a candidate — matchStatus stays 'unmatched' with no
    // suggestion and no confidence.
    const cancelledLesson = findCancelledLessonForRecording(
      recording,
      lessons,
      groups,
      weeklySessions,
      zoomHistory
    );
    if (!cancelledLesson && parsedStdTopic && recTime.valid && !hasCrossIdentifierConflict) {
      // Standardized-session auto-confirm (2026-12-09, Abdo): the app
      // created the Zoom meeting with the standardized title
      // '{Weekday} - {HH:mm} - {GroupName}' — when that title exactly
      // names ONE weekly session (exact group + weekday + slot time),
      // the recording starts within tolerance of the slot, and any
      // exposed Zoom/Meet/calendar identifier agrees with that
      // session/group (app-created link is primary evidence), the
      // recording is confirmed even when no lesson row exists yet for
      // that date (projected lesson never materialized). Ambiguous
      // (two sessions/groups share the title), conflicting identifiers,
      // offline sessions/lessons, and cancelled lessons (handled
      // above) never auto-confirm.
      const topicLabel = `${parsedStdTopic.weekdayName} - ${parsedStdTopic.startTime} - ${parsedStdTopic.groupName}`;
      const topicLabelNorm = normalizeNameForComparison(topicLabel);
      const topicGroupNorm = normalizeNameForComparison(parsedStdTopic.groupName);
      const [topicH, topicM] = parsedStdTopic.startTime.split(':').map(Number);
      const topicMinutes = topicH * 60 + topicM;
      const signedFromSlot = recTime.minutesOfDay - topicMinutes;
      const withinSlotTolerance =
        Math.abs(signedFromSlot) <= 30 ||
        (signedFromSlot >= part2Config.minGapMinutes && signedFromSlot <= part2Config.maxGapMinutes);
      const sessionMatches = weeklySessions.filter((s) => {
        if (s.sessionMode === 'offline') return false;
        const grp = activeGroups.find((g) => g.id === s.groupId);
        if (!grp) return false;
        const [sh, sm] = String(s.startTime || '').split(':').map(Number);
        if (sh * 60 + sm !== topicMinutes) return false;
        if (s.weekday !== parsedStdTopic.weekdayIndex) return false;
        // S7-18: a biweekly session only meets on its A/B week — an
        // off-week recording with the standardized title must not
        // auto-confirm against it.
        if (!isDateMatchingGroupRecurrence(s.recurrence || grp.scheduleRecurrence, recTime.dateYmd)) return false;
        return (
          normalizeNameForComparison(s.standardizedTitle || '') === topicLabelNorm ||
          normalizeNameForComparison(grp.name) === topicGroupNorm
        );
      });
      const uniqueSessionIds = Array.from(new Set(sessionMatches.map((s) => s.id)));
      if (
        withinSlotTolerance &&
        parsedStdTopic.weekdayIndex === recTime.dayOfWeek &&
        uniqueSessionIds.length === 1
      ) {
        const sess = sessionMatches[0];
        const grp = activeGroups.find((g) => g.id === sess.groupId)!;
        const groupZoomId = normalizeZoomMeetingUrl(grp.zoomLink || '')?.meetingId;
        const zoomAgrees =
          !grainZoomMeetingId ||
          grainZoomMeetingId === sess.zoomMeetingId ||
          grainZoomMeetingId === groupZoomId ||
          zoomHistory.some(
            (h) =>
              h.groupId === grp.id &&
              (h.previousZoomMeetingId === grainZoomMeetingId ||
                h.newZoomMeetingId === grainZoomMeetingId)
          );
        const sessionMeetCode =
          normalizeMeetCode(sess.zoomJoinUrl) || normalizeMeetCode(getGroupMeetingLink(grp));
        const meetAgrees = !grainMeetCode || grainMeetCode === sessionMeetCode;
        const uidAgrees =
          !cleanRecCalendarUid ||
          sessionMatchesCalendarUid(sess) ||
          !calendarUidOwner;
        const offlineLessonSameSlot = (lessons || []).some((l) => {
          if (!l || l.deleted || l.status === 'cancelled' || l.type !== 'offline') return false;
          if (l.groupId !== grp.id) return false;
          const lt = parseLessonDateTimeMinutes(l.date, l.time);
          return lt.valid && lt.dateYmd === recTime.dateYmd && Math.abs(lt.minutesOfDay - topicMinutes) <= 30;
        });
        if (zoomAgrees && meetAgrees && uidAgrees && !offlineLessonSameSlot) {
          const partSlot: 'part1' | 'part2' =
            recording.detectedPartSlot ||
            (signedFromSlot >= part2Config.minGapMinutes && signedFromSlot > 30 ? 'part2' : 'part1');
          const reasons = [
            `Standardized Zoom title matched weekly session ("${topicLabel}")`,
            ...(grainZoomMeetingId
              ? [`Zoom Meeting ID matched app-created session link (${grainZoomMeetingId})`]
              : []),
            'No lesson row for this date yet — confirmed against the weekly session slot'
          ];
          return {
            ...recording,
            durationMinutes,
            shareAccessClassification: effectiveShareClassification,
            matchStatus: 'automatically_matched',
            cancelledLessonId: undefined,
            matchedGroupId: grp.id,
            matchedGroupName: grp.name,
            matchedSessionId: sess.id,
            matchedSessionCode: sess.sessionCode,
            confidenceScore: grainZoomMeetingId ? 96 : 90,
            matchTier: grainZoomMeetingId ? 'zoom_meeting_id' : 'standardized_topic',
            confidenceLevel: 'high',
            matchReasons: reasons,
            evidence: {
              lessonDateMatch: true,
              recordingDateLocal: recTime.dateYmd,
              recordingStartTimeLocal: recTime.timeHm,
              timeDeltaMinutes: Math.abs(signedFromSlot),
              withinTimeWindow: true,
              zoomLinkStatus: grainZoomMeetingId ? 'verified_match' : 'not_exposed_by_grain',
              normalizedLessonZoomId: sess.zoomMeetingId || groupZoomId,
              normalizedGrainZoomId: grainZoomMeetingId || normalizedGrainZoom?.canonicalUrl,
              meetCodeStatus: grainMeetCode ? 'verified_match' : 'not_exposed',
              matchedMeetCode: grainMeetCode || undefined,
              durationMinutesRecording: durationMinutes,
              durationMinutesLesson: sess.durationMinutes || 60,
              durationDiffMinutes: hasDuration
                ? Math.abs(durationMinutes - (sess.durationMinutes || 60))
                : -1,
              secondaryTitleMatched: true,
              secondaryParticipantsMatchedCount: 0,
              matchedGroupId: grp.id,
              detectedPartSlot: partSlot,
              matchTier: grainZoomMeetingId ? 'zoom_meeting_id' : 'standardized_topic',
              confidenceLevel: 'high',
              matchedSessionId: sess.id,
              matchedSessionCode: sess.sessionCode,
              reasons
            },
            candidates: [],
            detectedPartSlot: partSlot,
            workflowStatuses: [
              'automatically_matched',
              partSlot === 'part2' ? 'part2_detected' : 'part1_detected'
            ],
            lastSyncedAt: new Date().toISOString()
          };
        }
      }
    }
    return {
      ...recording,
      durationMinutes,
      shareAccessClassification: effectiveShareClassification,
      matchStatus: 'unmatched',
      cancelledLessonId: cancelledLesson?.id,
      confidenceScore: 0,
      confidenceLevel: 'low',
      matchReasons: cancelledLesson
        ? [
            `Recording belongs to cancelled lesson "${cancelledLesson.title || cancelledLesson.groupName || ''}" (${cancelledLesson.date}) — shown in the library review queue for the teacher to check.`
          ]
        : ['No scheduled lesson matched the recording date and time window.'],
      candidates: [],
      workflowStatuses: ['needs_teacher_confirmation'],
      lastSyncedAt: new Date().toISOString()
    };
  }

  // Requirement 2: Never assign based on time alone if multiple lessons or groups could match!
  // L1 (2026-12-06): the guard ignored a second candidate scoring 44
  // even when it was backed by a programmatic identifier (Zoom meeting
  // ID / Meet code / standardized topic / calendar UID) — the top
  // candidate then auto-assigned over a genuine conflict. An
  // identifier-backed second candidate counts as ambiguous from 30
  // points up (an identifier match alone is worth 18-34, so a real one
  // never scores below that floor); the <=14 gap rule still applies.
  const secondIsIdentifierBacked =
    candidates.length >= 2 &&
    (candidates[1].matchTier === 'zoom_meeting_id' ||
      candidates[1].matchTier === 'meet_code' ||
      candidates[1].matchTier === 'standardized_topic' ||
      candidates[1].matchTier === 'calendar_uid');
  if (
    candidates.length >= 2 &&
    (candidates[1].confidenceScore >= 45 ||
      (secondIsIdentifierBacked && candidates[1].confidenceScore >= 30)) &&
    Math.abs(candidates[0].confidenceScore - candidates[1].confidenceScore) <= 14
  ) {
    return {
      ...recording,
      durationMinutes,
      shareAccessClassification: effectiveShareClassification,
      matchStatus: 'multiple_possible_lessons',
      cancelledLessonId: undefined,
      suggestedLessonId: candidates[0].lessonId,
      matchedGroupId: candidates[0].groupId,
      matchedGroupName: candidates[0].groupName,
      matchedStudentIds: candidates[0].evidence.matchedStudentIds,
      confidenceScore: candidates[0].confidenceScore,
      matchTier: candidates[0].matchTier,
      confidenceLevel: candidates[0].confidenceLevel,
      matchedSessionId: candidates[0].evidence.matchedSessionId,
      matchedSessionCode: candidates[0].evidence.matchedSessionCode,
      matchReasons: [
        `Multiple possible lessons (${candidates.length}) overlap this date/time window. Teacher selection required.`,
        ...candidates[0].evidence.reasons
      ],
      evidence: candidates[0].evidence,
      candidates: candidates.map((c) => ({ ...c, canAutoAssign: false })),
      workflowStatuses: ['needs_teacher_confirmation'],
      lastSyncedAt: new Date().toISOString()
    };
  }

  const best = candidates[0];

  // Requirement 2: If a recurring schedule changes, do NOT silently auto-assign; ask for confirmation once!
  if (best.evidence.scheduleChangedRequiresConfirmation) {
    return {
      ...recording,
      durationMinutes,
      shareAccessClassification: effectiveShareClassification,
      matchStatus: 'needs_confirmation',
      cancelledLessonId: undefined,
      suggestedLessonId: best.lessonId,
      matchedGroupId: best.groupId,
      matchedGroupName: best.groupName,
      matchedStudentIds: best.evidence.matchedStudentIds,
      confidenceScore: best.confidenceScore,
      matchTier: best.matchTier,
      confidenceLevel: best.confidenceLevel,
      matchedSessionId: best.evidence.matchedSessionId,
      matchedSessionCode: best.evidence.matchedSessionCode,
      matchReasons: best.evidence.reasons,
      evidence: best.evidence,
      candidates: candidates.map((c) => ({ ...c, canAutoAssign: false })),
      detectedPartSlot: best.evidence.detectedPartSlot || 'part1',
      workflowStatuses: ['needs_teacher_confirmation'],
      lastSyncedAt: new Date().toISOString()
    };
  }

  // Auto-match when backed by active confirmed recurring rule OR strong Tier 1/2/4 standardized identity
  if (
    best.canAutoAssign &&
    (best.evidence.learnedRecurringRuleId ||
      best.evidence.matchedSessionId ||
      best.evidence.matchedFromHistory ||
      best.matchTier === 'meet_code' ||
      best.matchTier === 'standardized_topic' ||
      best.matchTier === 'calendar_uid')
  ) {
    const partSlot = best.evidence.detectedPartSlot || 'part1';
    return {
      ...recording,
      durationMinutes,
      shareAccessClassification: effectiveShareClassification,
      matchStatus: 'automatically_matched',
      cancelledLessonId: undefined,
      suggestedLessonId: best.lessonId,
      matchedGroupId: best.groupId,
      matchedGroupName: best.groupName,
      matchedStudentIds: best.evidence.matchedStudentIds,
      confidenceScore: best.confidenceScore,
      matchTier: best.matchTier,
      confidenceLevel: best.confidenceLevel,
      matchedSessionId: best.evidence.matchedSessionId,
      matchedSessionCode: best.evidence.matchedSessionCode,
      matchReasons: best.evidence.reasons,
      evidence: best.evidence,
      candidates,
      detectedPartSlot: partSlot,
      learnedRecurringRuleId: best.evidence.learnedRecurringRuleId,
      workflowStatuses: [
        'automatically_matched',
        partSlot === 'part2' ? 'part2_detected' : 'part1_detected'
      ],
      lastSyncedAt: new Date().toISOString()
    };
  }

  const status: GrainMatchStatus =
    best.confidenceScore >= 75
      ? 'strong_match'
      : best.confidenceScore >= 58
      ? 'suggested_match'
      : 'needs_confirmation';

  return {
    ...recording,
    durationMinutes,
    shareAccessClassification: effectiveShareClassification,
    matchStatus: status,
    cancelledLessonId: undefined,
    suggestedLessonId: best.lessonId,
    matchedGroupId: best.groupId,
    matchedGroupName: best.groupName,
    matchedStudentIds: best.evidence.matchedStudentIds,
    confidenceScore: best.confidenceScore,
    matchTier: best.matchTier,
    confidenceLevel: best.confidenceLevel,
    matchedSessionId: best.evidence.matchedSessionId,
    matchedSessionCode: best.evidence.matchedSessionCode,
    matchReasons: best.evidence.reasons,
    evidence: best.evidence,
    candidates,
    detectedPartSlot: best.evidence.detectedPartSlot || 'part1',
    workflowStatuses: [
      best.evidence.detectedPartSlot === 'part2' ? 'part2_detected' : 'part1_detected',
      'needs_teacher_confirmation'
    ],
    lastSyncedAt: new Date().toISOString()
  };
}

/**
 * Requirement 3: Automatic Second-Part Detection (`detectGrainTwoPartRecordingPairs`).
 * - Identifies Part 1 and Part 2 pairs belonging to the same lesson, date, and group.
 * - Expected start-time difference: ~40 minutes (accepts 40, 41, 42 minutes and configurable `[minGapMinutes, maxGapMinutes]`).
 * - Supports recordings imported in either order (Part 1 before Part 2, or Part 2 before Part 1).
 * - Checks all other lessons on that date to avoid confusing Part 2 with another independent lesson starting ~40 minutes later.
 * - Marks ambiguous second recordings as `'needs_confirmation'` (`'needs_teacher_confirmation'`) instead of auto-assigning.
 */
export function detectGrainTwoPartRecordingPairs(options: {
  recordings: GrainDiscoveredRecording[];
  lessons: Lesson[];
  groups: Group[];
  students: Student[];
  learningRecords?: GrainGroupLearningRecord[];
  part2Config?: Partial<GrainPart2DetectionConfig>;
}): GrainDiscoveredRecording[] {
  const { recordings, lessons, groups } = options;
  const cfg = normalizePart2DetectionConfig(options.part2Config);
  const activeLessons = (lessons || []).filter((l) => l && !l.deleted && l.status !== 'cancelled');
  const activeGroups = (groups || []).filter((g) => g && !g.deleted);

  const byId = new Map<string, GrainDiscoveredRecording>();
  for (const r of recordings || []) {
    byId.set(r.id, {
      ...r,
      workflowStatuses: Array.isArray(r.workflowStatuses) ? [...r.workflowStatuses] : []
    });
  }

  // Group recordings by candidate/confirmed lessonId
  for (const lesson of activeLessons) {
    // Offline (in-person) lessons have no recording: never pair a Part 2 to them.
    if (lesson.type === 'offline') continue;
    const lessonTime = parseLessonDateTimeMinutes(lesson.date, lesson.time);
    if (!lessonTime.valid) continue;

    // Collect all recordings that either are already linked to this lesson or have this lesson as top candidate on the same date
    const lessonRecordings: GrainDiscoveredRecording[] = [];
    for (const rec of byId.values()) {
      if (rec.removedFromLibrary) continue;
      const isLinkedToLesson = rec.confirmedLessonId === lesson.id;
      const isTopCandidateForLesson =
        !rec.confirmedLessonId &&
        rec.suggestedLessonId === lesson.id &&
        rec.candidates.some((c) => c.lessonId === lesson.id);

      if (isLinkedToLesson || isTopCandidateForLesson) {
        lessonRecordings.push(rec);
      }
    }

    // Also check if the lesson already has Part 1 stored in `lesson.grainMeta` (even if only Part 2 is in the current batch)
    const existingPart1Id = lesson.grainMeta?.recordingId;
    const existingPart1Timestamp = lesson.grainMeta?.startTimestamp;

    // Sort chronologically by start timestamp so order of import (Part 2 before Part 1 or vice-versa) does not matter!
    lessonRecordings.sort((a, b) => {
      const msA = Date.parse(a.startDatetime || '');
      const msB = Date.parse(b.startDatetime || '');
      if (Number.isFinite(msA) && Number.isFinite(msB) && msA !== msB) {
        return msA - msB;
      }
      return String(a.startDatetime || '').localeCompare(String(b.startDatetime || ''));
    });

    // Helper: check if another independent lesson starts near `part2Rec`'s start time
    const checkIndependentLessonConflictAtPart2Time = (part2Rec: GrainDiscoveredRecording): {
      belongsToAnotherLesson: boolean;
      ambiguousWithAnotherLesson: boolean;
      conflictingLessonId?: string;
    } => {
      const p2Time = formatLocalYmdAndTimeFromIso(part2Rec.startDatetime);
      if (!p2Time.valid) return { belongsToAnotherLesson: false, ambiguousWithAnotherLesson: false };

      const normP2Title = normalizeNameForComparison(`${part2Rec.title} ${part2Rec.calendarEventTitle || ''}`);
      const lessonGroup = activeGroups.find((g) => g.id === lesson.groupId);
      const normLessonGroupName = normalizeNameForComparison(lessonGroup?.name || lesson.groupName);

      for (const other of activeLessons) {
        if (other.id === lesson.id) continue;
        if (other.date !== lesson.date && other.date !== p2Time.dateYmd && other.date !== p2Time.utcDateYmd) {
          continue;
        }
        const otherTime = parseLessonDateTimeMinutes(other.date, other.time);
        if (!otherTime.valid) continue;

        const diffToOtherStart =
          other.date === p2Time.dateYmd
            ? Math.abs(p2Time.minutesOfDay - otherTime.minutesOfDay)
            : Math.round(Math.abs(p2Time.epochMs - otherTime.epochMsLocal) / 60000);

        if (diffToOtherStart <= 18) {
          const otherGroup = activeGroups.find((g) => g.id === other.groupId);
          const normOtherGroupName = normalizeNameForComparison(otherGroup?.name || other.groupName);
          const normOtherTitle = normalizeNameForComparison(other.title);

          // Does part2Rec's title explicitly match the other lesson's group/title?
          const matchesOtherTitle = Boolean(
            (normOtherGroupName && normOtherGroupName.length >= 3 && normP2Title.includes(normOtherGroupName)) ||
              (normOtherTitle && normOtherTitle.length >= 3 && normP2Title.includes(normOtherTitle))
          );
          const matchesTargetLessonTitle = Boolean(
            normLessonGroupName && normLessonGroupName.length >= 3 && normP2Title.includes(normLessonGroupName)
          );

          if (matchesOtherTitle && !matchesTargetLessonTitle) {
            return {
              belongsToAnotherLesson: true,
              ambiguousWithAnotherLesson: false,
              conflictingLessonId: other.id
            };
          }

          if (!matchesTargetLessonTitle) {
            return {
              belongsToAnotherLesson: false,
              ambiguousWithAnotherLesson: true,
              conflictingLessonId: other.id
            };
          }
        }
      }

      return { belongsToAnotherLesson: false, ambiguousWithAnotherLesson: false };
    };

    if (lessonRecordings.length >= 2) {
      // Find a pair (earlier, later) separated by [cfg.minGapMinutes, cfg.maxGapMinutes] (e.g. 40, 41, 42 minutes)
      for (let i = 0; i < lessonRecordings.length; i++) {
        for (let j = i + 1; j < lessonRecordings.length; j++) {
          const earlier = byId.get(lessonRecordings[i].id)!;
          const later = byId.get(lessonRecordings[j].id)!;

          const ms1 = Date.parse(earlier.startDatetime);
          const ms2 = Date.parse(later.startDatetime);
          if (!Number.isFinite(ms1) || !Number.isFinite(ms2)) continue;

          const gapMinutes = Math.round((ms2 - ms1) / 60000);
          if (gapMinutes < cfg.minGapMinutes || gapMinutes > cfg.maxGapMinutes) {
            continue;
          }

          // Check Zoom ID consistency if both have Zoom meeting URLs
          const z1 = normalizeZoomMeetingUrl(earlier.zoomMeetingUrl);
          const z2 = normalizeZoomMeetingUrl(later.zoomMeetingUrl);
          if (z1?.meetingId && z2?.meetingId && z1.meetingId !== z2.meetingId) {
            continue;
          }

          // Check if later recording actually belongs to another independent lesson starting at ~17:40
          const conflictCheck = checkIndependentLessonConflictAtPart2Time(later);
          if (conflictCheck.belongsToAnotherLesson) {
            continue;
          }

          const earlierStatuses = new Set<GrainWorkflowStatusBadge>(earlier.workflowStatuses || []);
          earlierStatuses.add('part1_detected');

          const laterStatuses = new Set<GrainWorkflowStatusBadge>(later.workflowStatuses || []);
          laterStatuses.add('part2_detected');

          let nextLaterMatchStatus: GrainMatchStatus = later.matchStatus;
          if (conflictCheck.ambiguousWithAnotherLesson) {
            nextLaterMatchStatus = 'needs_confirmation';
            laterStatuses.delete('automatically_matched');
            laterStatuses.add('needs_teacher_confirmation');
          } else if (
            later.matchStatus !== 'already_linked' &&
            (earlier.matchStatus === 'already_linked' || earlier.matchStatus === 'automatically_matched')
          ) {
            nextLaterMatchStatus = 'automatically_matched';
            laterStatuses.delete('needs_teacher_confirmation');
            laterStatuses.add('automatically_matched');
          }

          byId.set(earlier.id, {
            ...earlier,
            detectedPartSlot: 'part1',
            pairedRecordingId: later.id,
            part2StartGapMinutes: gapMinutes,
            workflowStatuses: Array.from(earlierStatuses),
            matchReasons: Array.from(
              new Set([
                ...earlier.matchReasons,
                `Part 1 of two-part lesson (paired with Part 2 starting +${gapMinutes}m later)`
              ])
            )
          });

          byId.set(later.id, {
            ...later,
            detectedPartSlot: 'part2',
            pairedRecordingId: earlier.id,
            part2StartGapMinutes: gapMinutes,
            suggestedLessonId: lesson.id,
            matchedGroupId: lesson.groupId || later.matchedGroupId,
            matchedGroupName: lesson.groupName || later.matchedGroupName,
            matchStatus: nextLaterMatchStatus,
            workflowStatuses: Array.from(laterStatuses),
            matchReasons: Array.from(
              new Set([
                ...later.matchReasons,
                conflictCheck.ambiguousWithAnotherLesson
                  ? `Potential Part 2 (+${gapMinutes}m after Part 1), but overlaps another scheduled lesson — teacher confirmation required`
                  : `Part 2 detected (+${gapMinutes}m after Part 1 on ${lesson.date})`
              ])
            )
          });
        }
      }
    } else if (lessonRecordings.length === 1 && existingPart1Id && existingPart1Timestamp) {
      // Lesson already had Part 1 linked from an earlier sync, and only Part 2 is in this sync
      const rec = byId.get(lessonRecordings[0].id)!;
      if (rec.id !== existingPart1Id) {
        const ms1 = Date.parse(existingPart1Timestamp);
        const ms2 = Date.parse(rec.startDatetime);
        if (Number.isFinite(ms1) && Number.isFinite(ms2)) {
          const gapMinutes = Math.round((ms2 - ms1) / 60000);
          if (gapMinutes >= cfg.minGapMinutes && gapMinutes <= cfg.maxGapMinutes) {
            const conflictCheck = checkIndependentLessonConflictAtPart2Time(rec);
            if (!conflictCheck.belongsToAnotherLesson) {
              const statuses = new Set<GrainWorkflowStatusBadge>(rec.workflowStatuses || []);
              statuses.add('part2_detected');
              let nextStatus: GrainMatchStatus = rec.matchStatus;
              if (conflictCheck.ambiguousWithAnotherLesson) {
                nextStatus = 'needs_confirmation';
                statuses.delete('automatically_matched');
                statuses.add('needs_teacher_confirmation');
              } else if (rec.matchStatus !== 'already_linked') {
                nextStatus = 'automatically_matched';
                statuses.delete('needs_teacher_confirmation');
                statuses.add('automatically_matched');
              }
              byId.set(rec.id, {
                ...rec,
                detectedPartSlot: 'part2',
                pairedRecordingId: existingPart1Id,
                part2StartGapMinutes: gapMinutes,
                suggestedLessonId: lesson.id,
                matchedGroupId: lesson.groupId || rec.matchedGroupId,
                matchStatus: nextStatus,
                workflowStatuses: Array.from(statuses),
                matchReasons: Array.from(
                  new Set([
                    ...rec.matchReasons,
                    `Part 2 detected (+${gapMinutes}m after confirmed Part 1 on ${lesson.date})`
                  ])
                )
              });
            }
          }
        }
      }
    }
  }

  return Array.from(byId.values());
}

/**
 * Computes a deterministic fingerprint from recording IDs and normalized source content
 * so repeated syncs do not re-run or duplicate extraction unless Part 2 or a new transcript arrives.
 */
export function computeGrainLessonSourceFingerprint(
  items: Array<{ recordingId: string; text: string }>
): string {
  const canonical = items
    .map((i) => `${String(i.recordingId || '').trim()}:${String(i.text || '').trim().replace(/\s+/g, ' ')}`)
    .join('||');
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `gfp_${items.map((x) => x.recordingId).join('_')}_${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}`;
}

/**
 * Applies automatic matching and two-part pairing across discovered recordings and lessons:
 * - Automatically attaches unambiguous `'automatically_matched'` Part 1 (`recordingLink`) and Part 2 (`recordingLink2`) links.
 * - Handles reverse import order (if Part 2 arrived in an earlier sync and was temporarily placed in `recordingLink`,
 *   and Part 1 arrives ~40-42m earlier on the same date/lesson with `recordingLink2` empty, shifts Part 2 to `recordingLink2`
 *   and places Part 1 in `recordingLink`).
 * - Never overwrites an unrelated existing recording link without explicit teacher confirmation (marks recording `'needs_confirmation'`).
 */
export function applyAutomaticGrainMatchesAndTwoPartPairs(options: {
  recordings: GrainDiscoveredRecording[];
  lessons: Lesson[];
  groups: Group[];
  students: Student[];
  learningRecords?: GrainGroupLearningRecord[];
  part2Config?: Partial<GrainPart2DetectionConfig>;
  weeklySessions?: GroupWeeklySession[];
  zoomMeetingHistory?: ZoomMeetingHistory[];
}): {
  recordings: GrainDiscoveredRecording[];
  updatedLessons: Lesson[];
  lessonPatches: Record<string, Partial<Lesson>>;
} {
  const cfg = normalizePart2DetectionConfig(options.part2Config);
  const learningRecords =
    options.learningRecords ||
    loadGrainGroupLearningRecords((options.groups || []).filter((g) => g && !g.deleted));

  // Step 1: Evaluate all recordings against current lessons (forwarding standardized Zoom sessions & history!)
  const evaluated = (options.recordings || []).map((rec) =>
    evaluateRecordingMatchAgainstLessons(
      rec,
      options.lessons,
      options.groups,
      options.students,
      learningRecords,
      cfg,
      options.weeklySessions,
      options.zoomMeetingHistory
    )
  );

  // Step 2: Detect two-part pairs (~40-42 min gap, same date & lesson, independent-lesson conflict check)
  const pairedRecordings = detectGrainTwoPartRecordingPairs({
    recordings: evaluated,
    lessons: options.lessons,
    groups: options.groups,
    students: options.students,
    learningRecords,
    part2Config: cfg
  });

  const recById = new Map<string, GrainDiscoveredRecording>();
  for (const r of pairedRecordings) {
    recById.set(r.id, { ...r });
  }

  const lessonById = new Map<string, Lesson>();
  for (const l of options.lessons || []) {
    if (l) lessonById.set(l.id, { ...l });
  }

  const lessonPatches: Record<string, Partial<Lesson>> = {};

  // Group candidate automatic recordings by target lesson
  for (const lesson of options.lessons || []) {
    if (!lesson || lesson.deleted || lesson.status === 'cancelled' || lesson.type === 'offline') continue;

    let workingLesson = lessonById.get(lesson.id)!;
    let lessonModified = false;

    const autoRecordingsForLesson = Array.from(recById.values())
      .filter(
        (r) =>
          !r.removedFromLibrary &&
          (r.confirmedLessonId === lesson.id ||
            (r.suggestedLessonId === lesson.id && r.matchStatus === 'automatically_matched'))
      )
      .sort((a, b) => {
        const msA = Date.parse(a.startDatetime || '');
        const msB = Date.parse(b.startDatetime || '');
        if (Number.isFinite(msA) && Number.isFinite(msB) && msA !== msB) return msA - msB;
        return String(a.startDatetime || '').localeCompare(String(b.startDatetime || ''));
      });

    if (autoRecordingsForLesson.length === 0) continue;

    // Check reverse arrival order case:
    // If workingLesson currently has a single Grain recording in `recordingLink` that actually starts ~40-42m AFTER
    // a newly arrived recording in `autoRecordingsForLesson` on the same date, and `recordingLink2` is empty,
    // shift the later recording to `recordingLink2` and put the earlier recording in `recordingLink`!
    if (autoRecordingsForLesson.length >= 2) {
      const firstRec = autoRecordingsForLesson[0];
      const secondRec = autoRecordingsForLesson[1];
      const ms1 = Date.parse(firstRec.startDatetime);
      const ms2 = Date.parse(secondRec.startDatetime);
      const gap = Number.isFinite(ms1) && Number.isFinite(ms2) ? Math.round((ms2 - ms1) / 60000) : -1;

      const curR1 = (workingLesson.recordingLink || workingLesson.report?.recordingLink || '').trim();
      const curR2 = (workingLesson.recordingLink2 || workingLesson.report?.recordingLink2 || '').trim();

      if (
        gap >= cfg.minGapMinutes &&
        gap <= cfg.maxGapMinutes &&
        curR1 === secondRec.recordingUrl.trim() &&
        (!curR2 || curR2 === firstRec.recordingUrl.trim())
      ) {
        // Reorder so Part 1 is in recordingLink and Part 2 is in recordingLink2
        const share1 = firstRec.shareAccessClassification || 'unknown';
        const share2 = secondRec.shareAccessClassification || 'unknown';
        const statuses = Array.from(
          new Set<GrainWorkflowStatusBadge>([
            ...(workingLesson.grainMeta?.workflowStatuses || []),
            'automatically_matched',
            'part1_detected',
            'part2_detected'
          ])
        );
        const reorderedMeta: GrainLessonMetadata = {
          ...(workingLesson.grainMeta || {
            source: firstRec.sourcePlatform || 'zoom',
            matchingStatus: 'confirmed',
            confirmedLessonId: workingLesson.id,
            lastSyncedAt: new Date().toISOString()
          }),
          recordingId: firstRec.id,
          recordingTitle: firstRec.title,
          startTimestamp: firstRec.startDatetime,
          endTimestamp: firstRec.endDatetime,
          durationMinutes: firstRec.durationMinutes,
          recordingUrl: firstRec.recordingUrl.trim(),
          shareAccessClassification: share1,
          recordingIdPart2: secondRec.id,
          recordingTitlePart2: secondRec.title,
          startTimestampPart2: secondRec.startDatetime,
          endTimestampPart2: secondRec.endDatetime,
          durationMinutesPart2: secondRec.durationMinutes,
          recordingUrlPart2: secondRec.recordingUrl.trim(),
          shareAccessClassificationPart2: share2,
          part2StartGapMinutes: gap,
          matchedAutomatically: true,
          learnedRecurringRuleId:
            firstRec.learnedRecurringRuleId ||
            secondRec.learnedRecurringRuleId ||
            workingLesson.grainMeta?.learnedRecurringRuleId,
          workflowStatuses: statuses,
          groupId: workingLesson.groupId || workingLesson.grainMeta?.groupId,
          matchingStatus: 'confirmed',
          confirmedLessonId: workingLesson.id,
          lastSyncedAt: new Date().toISOString()
        };

        const reorderPatch: Partial<Lesson> = {
          recordingLink: firstRec.recordingUrl.trim(),
          recordingLink2: secondRec.recordingUrl.trim(),
          grainMeta: reorderedMeta,
          ...(workingLesson.report
            ? {
                report: {
                  ...workingLesson.report,
                  recordingLink: firstRec.recordingUrl.trim(),
                  recordingLink2: secondRec.recordingUrl.trim(),
                  grainMeta: reorderedMeta
                }
              }
            : {})
        };
        assertLessonAttendanceUnchanged(workingLesson, reorderPatch);
        workingLesson = { ...workingLesson, ...reorderPatch };
        lessonPatches[workingLesson.id] = { ...(lessonPatches[workingLesson.id] || {}), ...reorderPatch };
        lessonModified = true;

        recById.set(firstRec.id, {
          ...firstRec,
          confirmedLessonId: workingLesson.id,
          detectedPartSlot: 'part1',
          pairedRecordingId: secondRec.id,
          part2StartGapMinutes: gap
        });
        recById.set(secondRec.id, {
          ...secondRec,
          confirmedLessonId: workingLesson.id,
          detectedPartSlot: 'part2',
          pairedRecordingId: firstRec.id,
          part2StartGapMinutes: gap
        });
      }
    }

    for (const rec of autoRecordingsForLesson) {
      const currentRec = recById.get(rec.id)!;
      if (currentRec.confirmedLessonId === workingLesson.id) {
        continue;
      }

      const preferredSlot: 'recordingLink' | 'recordingLink2' =
        currentRec.detectedPartSlot === 'part2' ? 'recordingLink2' : 'recordingLink';

      const attachment = prepareConfirmedGrainLessonAttachment({
        lesson: workingLesson,
        recording: currentRec,
        preferredSlot,
        allowOverwrite: false,
        matchedAutomatically: true
      });

      if (attachment.requiresOverwriteConfirmation) {
        // Requirement 3: Never overwrite an existing recording link without explicit confirmation!
        const updatedStatuses = new Set<GrainWorkflowStatusBadge>(currentRec.workflowStatuses || []);
        updatedStatuses.delete('automatically_matched');
        updatedStatuses.add('needs_teacher_confirmation');
        recById.set(currentRec.id, {
          ...currentRec,
          matchStatus: 'needs_confirmation',
          workflowStatuses: Array.from(updatedStatuses),
          matchReasons: [
            `Target slot (${attachment.targetSlot}) already contains an existing recording link. Teacher confirmation required before overwriting.`,
            ...currentRec.matchReasons
          ]
        });
        continue;
      }

      workingLesson = { ...workingLesson, ...attachment.proposedLessonPatch };
      lessonPatches[workingLesson.id] = {
        ...(lessonPatches[workingLesson.id] || {}),
        ...attachment.proposedLessonPatch
      };
      lessonModified = true;

      const updatedStatuses = new Set<GrainWorkflowStatusBadge>(currentRec.workflowStatuses || []);
      updatedStatuses.add('automatically_matched');
      updatedStatuses.add(attachment.targetSlot === 'recordingLink2' ? 'part2_detected' : 'part1_detected');
      recById.set(currentRec.id, {
        ...currentRec,
        confirmedLessonId: workingLesson.id,
        matchStatus: 'automatically_matched',
        workflowStatuses: Array.from(updatedStatuses)
      });
    }

    if (lessonModified) {
      lessonById.set(workingLesson.id, workingLesson);
    }
  }

  return {
    recordings: Array.from(recById.values()),
    updatedLessons: Array.from(lessonById.values()),
    lessonPatches
  };
}

/**
 * Incremental synchronization of Grain recordings (Section 7 & Smart Recurring Matching Upgrade).
 * Retrieves recordings since last successful sync (or optional date filter),
 * handles pagination, deduplicates by recording ID, classifies public share access,
 * matches against lessons using Smart Group Learning, detects Part 1 / Part 2 pairs,
 * automatically links unambiguous recurring lessons, and extracts 7-section German lesson content.
 */
export async function syncGrainRecordingsIncrementally(options: {
  lessons: Lesson[];
  groups: Group[];
  students: Student[];
  weeklySessions?: GroupWeeklySession[];
  zoomMeetingHistory?: ZoomMeetingHistory[];
  afterDatetime?: string;
  beforeDatetime?: string;
  titleSearch?: string;
  maxPages?: number;
  part2Config?: Partial<GrainPart2DetectionConfig>;
  autoExtractContent?: boolean;
  onUpdateLesson?: (lessonId: string, patch: Partial<Lesson>) => void;
  signal?: AbortSignal;
}): Promise<{
  success: boolean;
  recordings: GrainDiscoveredRecording[];
  newCount: number;
  lessonPatches?: Record<string, Partial<Lesson>>;
  autoMatchedLessonIds?: string[];
  error?: string;
  errorCode?: string;
}> {
  const meta = loadGrainIntegrationMeta();
  if (!meta.enabled) {
    return {
      success: false,
      recordings: loadDiscoveredGrainRecordings(),
      newCount: 0,
      error: 'Grain integration is currently disabled in settings.',
      errorCode: 'INTEGRATION_DISABLED'
    };
  }

  const existingRecordings = loadDiscoveredGrainRecordings({ includeRemoved: true });
  const existingById = new Map<string, GrainDiscoveredRecording>();
  for (const r of existingRecordings) {
    existingById.set(r.id, r);
  }
  const removedSet = new Set(loadRemovedGrainLibraryIds());

  const filter: Record<string, string> = {};
  if (options.afterDatetime) {
    const formattedAfter = formatGrainIso8601Timestamp(options.afterDatetime);
    if (formattedAfter) filter.after_datetime = formattedAfter;
  }
  if (options.beforeDatetime) {
    const formattedBefore = formatGrainIso8601Timestamp(options.beforeDatetime);
    if (formattedBefore) filter.before_datetime = formattedBefore;
  }
  if (options.titleSearch && options.titleSearch.trim()) {
    filter.title_search = options.titleSearch.trim().slice(0, 200);
  }

  // Incremental window (Abdo 2026-12-10: yesterday's online lessons
  // missing from the library): 7-day overlap before lastSuccessfulSyncAt,
  // sent to Grain as after_datetime. The old code fetched the UNFILTERED
  // list capped at 2 pages and only used the cutoff to stop paging —
  // assuming newest-first order — so recent recordings could never be
  // fetched at all, yet lastSuccessfulSyncAt still advanced. A server
  // filter makes the window order-independent; dedupe by id makes the
  // overlap harmless, and 7 days covers Grain processing delays.
  const incrementalCutoffMs =
    !options.afterDatetime && !options.beforeDatetime && !options.titleSearch && meta.lastSuccessfulSyncAt
      ? Date.parse(meta.lastSuccessfulSyncAt) - 7 * 24 * 60 * 60 * 1000
      : NaN;
  if (Number.isFinite(incrementalCutoffMs)) {
    const formattedAfter = formatGrainIso8601Timestamp(new Date(incrementalCutoffMs).toISOString());
    if (formattedAfter) filter.after_datetime = formattedAfter;
  }

  // Grain lists oldest-first within the filtered window, so the newest
  // recording sits on the LAST page. The old 3-page default (5 cap) could
  // stop before reaching today once the 7-day window held more than
  // 3 pages of recordings — the report then never saw its link. Page
  // until the cursor is exhausted, bounded at 20 pages.
  const maxPages = Math.min(20, Math.max(1, options.maxPages || 20));
  let cursor: string | undefined = undefined;
  let useMinimalPayloadFallback = false;
  const fetchedRaw: any[] = [];

  for (let page = 0; page < maxPages; page++) {
    if (options.signal?.aborted) {
      return {
        success: false,
        recordings: existingRecordings.filter((r) => !r.removedFromLibrary),
        newCount: 0,
        error: 'Grain sync cancelled.',
        errorCode: 'ABORTED'
      };
    }
    let res = await executeScopedGrainOperation({
      operation: 'list_recordings',
      signal: options.signal,
      payload: useMinimalPayloadFallback
        ? {
            ...(cursor ? { cursor } : {})
          }
        : {
            ...(cursor ? { cursor } : {}),
            ...(Object.keys(filter).length > 0 ? { filter } : {}),
            include: {
              participants: true,
              ai_summary: true,
              calendar_event: true
            }
          }
    });

    if (!res.ok && page === 0 && !useMinimalPayloadFallback) {
      // Fallback to documented minimal "{}" request if optional include/filter was rejected
      useMinimalPayloadFallback = true;
      res = await executeScopedGrainOperation({
        operation: 'list_recordings',
        signal: options.signal,
        payload: {}
      });
    }

    if (!res.ok) {
      saveGrainIntegrationMeta({
        lastError: res.errorMessage || 'Recording sync failed.',
        lastErrorCode: res.errorCode || 'SYNC_FAILED'
      });
      return {
        success: false,
        recordings: existingRecordings.filter((r) => !r.removedFromLibrary),
        newCount: 0,
        error: res.errorMessage,
        errorCode: res.errorCode
      };
    }

    const pageItems = Array.isArray(res.data?.recordings) ? res.data.recordings : [];
    fetchedRaw.push(...pageItems);

    if (Number.isFinite(incrementalCutoffMs) && pageItems.length > 0) {
      // Order-safe stop: only when the page is newest-first AND its last
      // (oldest) item is already before the cutoff. An oldest-first page
      // must never stop paging before reaching the newest recordings.
      const firstStartMs = Date.parse(String(pageItems[0]?.start_datetime || ''));
      const lastStartMs = Date.parse(
        String(pageItems[pageItems.length - 1]?.start_datetime || '')
      );
      if (
        Number.isFinite(firstStartMs) &&
        Number.isFinite(lastStartMs) &&
        firstStartMs >= lastStartMs &&
        lastStartMs < incrementalCutoffMs
      ) {
        break;
      }
    }

    const nextCursor = typeof res.data?.cursor === 'string' ? res.data.cursor.trim() : '';
    if (nextCursor && pageItems.length > 0) {
      cursor = nextCursor;
    } else {
      break;
    }
  }

  const activeGroups = (options.groups || []).filter((g) => g && !g.deleted);
  const learningRecords = loadGrainGroupLearningRecords(activeGroups);
  const weeklySessions =
    Array.isArray(options.weeklySessions) && options.weeklySessions.length > 0
      ? options.weeklySessions
      : await loadGroupWeeklySessions();
  const zoomHistory =
    Array.isArray(options.zoomMeetingHistory) && options.zoomMeetingHistory.length > 0
      ? options.zoomMeetingHistory
      : await loadZoomMeetingHistory();
  const nowIso = new Date().toISOString();

  let newCount = 0;
  for (const raw of fetchedRaw) {
    if (!raw || typeof raw !== 'object' || !raw.id) continue;
    const id = String(raw.id).trim();
    const prevRec = existingById.get(id);
    if (!prevRec) {
      newCount++;
    }

    // X-P2-3: NEVER invent a duration. When Grain reports no duration fields
    // the recording carries 0 seconds, and the matcher awards zero duration
    // points for it (the old 3600s fallback silently earned +14 toward the
    // auto-link threshold on every 60-minute lesson).
    const durationSec =
      typeof raw.duration_ms === 'number'
        ? Math.round(raw.duration_ms / 1000)
        : typeof raw.duration_seconds === 'number'
        ? raw.duration_seconds
        : typeof raw.duration === 'number'
        ? raw.duration
        : 0;

    const rawUrlCandidate = String(raw.share_url || raw.public_url || raw.url || '').trim();
    const shareClassified = classifyGrainRecordingShareAccess({
      url: raw.url,
      public_url: raw.public_url,
      share_url: raw.share_url,
      recordingUrl: rawUrlCandidate,
      share_state: raw.share_state,
      sharing: raw.sharing,
      access_level: raw.access_level,
      visibility: raw.visibility,
      is_public: raw.is_public,
      public_access: raw.public_access
    });

    const rawZoomCandidate =
      raw.zoom_meeting_url ||
      raw.meeting_url ||
      raw.calendar_event?.meeting_url ||
      raw.calendar_event?.zoom_url ||
      raw.calendar_event?.location ||
      '';
    const verifiedZoom = normalizeZoomMeetingUrl(rawZoomCandidate);
    // Meet code tier: the group's stable Meet link (meet.google.com/xxx-yyyy-zzz)
    // is a programmatic identifier like the Zoom meeting ID. Grain exposes
    // the meeting URL for Meet recordings in meeting_url / calendar_event.
    const grainMeetCode = normalizeMeetCode(rawZoomCandidate);
    const grainCalUid =
      typeof raw.calendar_event?.ical_uid === 'string'
        ? raw.calendar_event.ical_uid
        : typeof raw.calendar_event?.iCalUID === 'string'
        ? raw.calendar_event.iCalUID
        : typeof raw.calendar_event?.uid === 'string'
        ? raw.calendar_event.uid
        : undefined;

    const participantNames = Array.isArray(raw.participants)
      ? raw.participants
          .map((p: any) => (typeof p === 'string' ? p.trim() : String(p?.name || '').trim()))
          .filter(Boolean)
      : prevRec?.participantNames;

    const aiSummaryStr = extractGrainAiSummaryText(raw.ai_summary);

    const evaluated = evaluateRecordingMatchAgainstLessons(
      {
        id,
        title: String(raw.title || 'Grain Recording').trim(),
        startDatetime: String(raw.start_datetime || raw.created_at || nowIso),
        endDatetime: typeof raw.end_datetime === 'string' ? raw.end_datetime : undefined,
        durationSeconds: durationSec,
        recordingUrl: shareClassified.validGrainPageUrl || rawUrlCandidate,
        shareAccessClassification: shareClassified.classification,
        rawShareState: shareClassified.rawShareState,
        sourcePlatform: String(raw.source || 'zoom').toLowerCase(),
        zoomMeetingUrl: verifiedZoom?.canonicalUrl,
        zoomMeetingId: verifiedZoom?.meetingId,
        meetCode: grainMeetCode,
        calendarEventTitle:
          typeof raw.calendar_event?.title === 'string' ? raw.calendar_event.title : undefined,
        calendarEventUid: grainCalUid,
        participantNames,
        hasAiSummary: Boolean(aiSummaryStr),
        aiSummaryExcerpt: aiSummaryStr ? aiSummaryStr.slice(0, 400) : prevRec?.aiSummaryExcerpt,
        importedAt: prevRec?.importedAt || nowIso,
        removedFromLibrary: Boolean(prevRec?.removedFromLibrary || removedSet.has(id))
      },
      options.lessons,
      options.groups,
      options.students,
      learningRecords,
      options.part2Config,
      weeklySessions,
      zoomHistory
    );

    existingById.set(id, evaluated);
  }

  // Apply automatic recurring matching and Part 1 + Part 2 pairing across all recordings
  const preAutoList = Array.from(existingById.values()).map((rec) => ({
    ...rec,
    importedAt: rec.importedAt || nowIso,
    removedFromLibrary: Boolean(rec.removedFromLibrary || removedSet.has(rec.id))
  }));

  const autoApplied = applyAutomaticGrainMatchesAndTwoPartPairs({
    recordings: preAutoList,
    lessons: options.lessons,
    groups: options.groups,
    students: options.students,
    learningRecords,
    part2Config: options.part2Config,
    weeklySessions,
    zoomMeetingHistory: zoomHistory
  });

  const finalLessonPatches: Record<string, Partial<Lesson>> = { ...autoApplied.lessonPatches };
  const autoMatchedLessonIds = Object.keys(autoApplied.lessonPatches);

  // Also check already-linked lessons whose recordings appeared in this sync batch so late-arriving
  // Grain AI Notes or transcripts trigger reprocessing cleanly (fingerprint-idempotent & teacher-edit safe).
  const syncedRecordingIds = new Set(
    fetchedRaw
      .map((r: any) => (r && typeof r.id === 'string' ? r.id.trim() : ''))
      .filter(Boolean)
  );
  const candidateExtractionLessonIds = new Set<string>(autoMatchedLessonIds);
  for (const rec of autoApplied.recordings) {
    const linkedId = rec.confirmedLessonId;
    if (linkedId && syncedRecordingIds.has(rec.id)) {
      candidateExtractionLessonIds.add(linkedId);
    }
  }

  // Automatically extract 7-section German lesson content from Grain Transcript + AI Notes
  if (options.autoExtractContent !== false && candidateExtractionLessonIds.size > 0) {
    for (const lessonId of candidateExtractionLessonIds) {
      const updatedLesson = autoApplied.updatedLessons.find((l) => l.id === lessonId);
      if (!updatedLesson) continue;
      const extracted = await extractStructuredLessonContentForLesson({
        lesson: updatedLesson,
        recordings: autoApplied.recordings
      });
      const applied = applyExtractedLessonContentToLesson(updatedLesson, extracted);
      if (applied.updated) {
        finalLessonPatches[lessonId] = {
          ...(finalLessonPatches[lessonId] || {}),
          ...applied.lessonPatch
        };
      }
    }
  }

  // Notify caller (e.g. AppContext updateLesson) of any automatic lesson updates
  if (typeof options.onUpdateLesson === 'function') {
    for (const [lessonId, patch] of Object.entries(finalLessonPatches)) {
      options.onUpdateLesson(lessonId, patch);
    }
  }

  // Persist sanitized GrainRecordingMatch trace records (metadata-only, zero transcripts/secrets)
  try {
    const existingMatches = await loadGrainRecordingMatches();
    const matchMap = new Map<string, GrainRecordingMatch>();
    for (const m of existingMatches) {
      if (m && m.id) matchMap.set(m.id, m);
    }
    const nowMs = Date.now();
    for (const rec of autoApplied.recordings) {
      const targetLessonId = rec.confirmedLessonId || rec.suggestedLessonId;
      if (!targetLessonId) continue;
      const matchId = `grm_${rec.id}`;
      matchMap.set(matchId, {
        id: matchId,
        grainRecordingId: rec.id,
        grainRecordingTitle: redactGrainSecrets(rec.title).slice(0, 200),
        grainRecordingUrl: rec.recordingUrl,
        zoomMeetingId: extractNumericZoomMeetingId(rec.zoomMeetingUrl) || undefined,
        sessionId: rec.matchedSessionId || rec.evidence?.matchedSessionId,
        groupId: rec.matchedGroupId,
        lessonId: targetLessonId,
        matchTier: rec.matchTier || rec.evidence?.matchTier || 'date_and_session',
        confidenceScore: rec.confidenceScore || 0,
        confidenceLevel: rec.confidenceLevel || rec.evidence?.confidenceLevel || 'low',
        status: rec.confirmedLessonId
          ? rec.matchStatus === 'automatically_matched'
            ? 'auto_matched'
            : 'confirmed'
          : 'suggested',
        reasons: (rec.matchReasons || []).slice(0, 6),
        matchedAt: nowIso,
        updatedAt: nowMs,
        deleted: false
      });
    }
    await saveGrainRecordingMatches(Array.from(matchMap.values()));
  } catch {
    // Non-fatal match trace persistence
  }

  const mergedList = autoApplied.recordings.sort(
    (a, b) => (Date.parse(b.startDatetime || '') || 0) - (Date.parse(a.startDatetime || '') || 0)
  );

  saveDiscoveredGrainRecordings(mergedList);
  saveGrainIntegrationMeta({
    connected: true,
    lastSuccessfulSyncAt: nowIso,
    lastError: null,
    lastErrorCode: null
  });

  return {
    success: true,
    recordings: mergedList.filter((r) => !r.removedFromLibrary),
    newCount,
    lessonPatches: finalLessonPatches,
    autoMatchedLessonIds
  };
}

// ==========================================
// RULE 2 & RULE 5: TEACHER-CONFIRMED LESSON LINKING & ATTENDANCE IMMUTABILITY
// ==========================================

/**
 * Verifies that two lesson states have identical attendance records (Rule 2).
 * Throws an error if Grain linking or metadata updates attempt to alter attendance.
 */
export function assertLessonAttendanceUnchanged(beforeLesson: Lesson, afterUpdate: Partial<Lesson>): void {
  if ('attendance' in afterUpdate && JSON.stringify(afterUpdate.attendance) !== JSON.stringify(beforeLesson.attendance)) {
    throw new Error('RULE_2_VIOLATION: Grain integration is strictly forbidden from modifying lesson.attendance.');
  }
  if (afterUpdate.report) {
    const beforeAttStatus = beforeLesson.report?.attendanceStatus;
    const afterAttStatus = afterUpdate.report.attendanceStatus;
    if (afterAttStatus !== undefined && afterAttStatus !== beforeAttStatus) {
      throw new Error('RULE_2_VIOLATION: Grain integration is strictly forbidden from modifying report.attendanceStatus.');
    }
    const beforeMap = JSON.stringify(beforeLesson.report?.studentAttendance || {});
    const afterMap = JSON.stringify(afterUpdate.report.studentAttendance || {});
    if (afterUpdate.report.studentAttendance !== undefined && beforeMap !== afterMap) {
      throw new Error('RULE_2_VIOLATION: Grain integration is strictly forbidden from modifying report.studentAttendance.');
    }
  }
}

/**
 * Prepares a teacher-confirmed or automatic recurring recording link attachment for a specific Glück lesson.
 * Rule 2: Never modifies attendance.
 * Rule 5: Returns a proposed patch; requires explicit teacher confirmation if overwriting an existing link.
 * Part 2: Preserves `shareAccessClassification` and Part 1/Part 2 timestamps on `lesson.grainMeta`.
 */
export function prepareConfirmedGrainLessonAttachment(options: {
  lesson: Lesson;
  recording: GrainDiscoveredRecording;
  preferredSlot?: 'auto' | 'recordingLink' | 'recordingLink2';
  allowOverwrite?: boolean;
  matchedAutomatically?: boolean;
}): ConfirmGrainMatchResult {
  const {
    lesson,
    recording,
    preferredSlot = 'auto',
    allowOverwrite = false,
    matchedAutomatically = false
  } = options;
  const currentR1 = (lesson.recordingLink || lesson.report?.recordingLink || '').trim();
  const currentR2 = (lesson.recordingLink2 || lesson.report?.recordingLink2 || '').trim();
  const newUrl = recording.recordingUrl.trim();

  let targetSlot: 'recordingLink' | 'recordingLink2' = 'recordingLink';
  if (preferredSlot === 'recordingLink2') {
    targetSlot = 'recordingLink2';
  } else if (preferredSlot === 'recordingLink') {
    targetSlot = 'recordingLink';
  } else if (recording.detectedPartSlot === 'part2' && currentR1 && currentR1 !== newUrl) {
    targetSlot = 'recordingLink2';
  } else {
    if (!currentR1 || currentR1 === newUrl) {
      targetSlot = 'recordingLink';
    } else if (!currentR2 || currentR2 === newUrl) {
      targetSlot = 'recordingLink2';
    } else {
      targetSlot = 'recordingLink';
    }
  }

  const existingUrlInSlot = targetSlot === 'recordingLink' ? currentR1 : currentR2;
  const hasConflict = Boolean(existingUrlInSlot && existingUrlInSlot !== newUrl);

  const shareClass: GrainShareAccessClassification =
    recording.shareAccessClassification ||
    classifyGrainRecordingShareAccess({
      recordingUrl: newUrl,
      share_state: recording.rawShareState
    }).classification;

  const statuses = new Set<GrainWorkflowStatusBadge>(lesson.grainMeta?.workflowStatuses || []);
  statuses.delete('needs_teacher_confirmation');
  if (matchedAutomatically || recording.matchStatus === 'automatically_matched') {
    statuses.add('automatically_matched');
  }
  statuses.add(targetSlot === 'recordingLink2' ? 'part2_detected' : 'part1_detected');

  // Compute gap minutes if attaching either part when the paired timestamp exists
  let computedGapMinutes = recording.part2StartGapMinutes ?? lesson.grainMeta?.part2StartGapMinutes;
  if (targetSlot === 'recordingLink2' && lesson.grainMeta?.startTimestamp) {
    const ms1 = Date.parse(lesson.grainMeta.startTimestamp);
    const ms2 = Date.parse(recording.startDatetime);
    if (Number.isFinite(ms1) && Number.isFinite(ms2)) {
      computedGapMinutes = Math.round((ms2 - ms1) / 60000);
    }
  } else if (targetSlot === 'recordingLink' && lesson.grainMeta?.startTimestampPart2) {
    const ms1 = Date.parse(recording.startDatetime);
    const ms2 = Date.parse(lesson.grainMeta.startTimestampPart2);
    if (Number.isFinite(ms1) && Number.isFinite(ms2) && ms2 > ms1) {
      computedGapMinutes = Math.round((ms2 - ms1) / 60000);
    }
  }

  const nextGrainMeta: GrainLessonMetadata = {
    ...(lesson.grainMeta ||
      (targetSlot === 'recordingLink2'
        ? {
            // 2026-12-11 (Teil 1 missing): the old default stamped the
            // Part-1 fields (recordingId/recordingUrl/...) with the new
            // recording even for a lone Part 2, so grainMeta.recordingUrl
            // held the Part-2 URL while recordingLink stayed empty — and
            // the modal adoption (ext1 = grainMeta.recordingUrl) could
            // duplicate the Part-2 URL into the Teil-1 input. A lone
            // Part 2 now seeds only the Part-2 fields; the required
            // Part-1 fields stay empty (''/0, the codebase's cleared
            // convention — see the part-1 clearing in
            // correctGrainRecordingAssignment), never the Part-2 URL.
            recordingId: '',
            recordingTitle: '',
            startTimestamp: '',
            endTimestamp: '',
            durationMinutes: 0,
            recordingUrl: '',
            recordingIdPart2: recording.id,
            recordingTitlePart2: recording.title,
            startTimestampPart2: recording.startDatetime,
            endTimestampPart2: recording.endDatetime,
            durationMinutesPart2: recording.durationMinutes,
            recordingUrlPart2: newUrl,
            shareAccessClassificationPart2: shareClass,
            groupId: lesson.groupId || undefined,
            source: recording.sourcePlatform || 'zoom',
            matchingStatus: 'confirmed',
            confirmedLessonId: lesson.id,
            lastSyncedAt: new Date().toISOString()
          }
        : {
            recordingId: recording.id,
            recordingTitle: recording.title,
            startTimestamp: recording.startDatetime,
            endTimestamp: recording.endDatetime,
            durationMinutes: recording.durationMinutes,
            recordingUrl: newUrl,
            shareAccessClassification: shareClass,
            groupId: lesson.groupId || undefined,
            source: recording.sourcePlatform || 'zoom',
            matchingStatus: 'confirmed',
            confirmedLessonId: lesson.id,
            lastSyncedAt: new Date().toISOString()
          })),
    ...(targetSlot === 'recordingLink'
      ? {
          recordingId: recording.id,
          recordingTitle: recording.title,
          startTimestamp: recording.startDatetime,
          endTimestamp: recording.endDatetime,
          durationMinutes: recording.durationMinutes,
          recordingUrl: newUrl,
          shareAccessClassification: shareClass
        }
      : {
          recordingIdPart2: recording.id,
          recordingTitlePart2: recording.title,
          startTimestampPart2: recording.startDatetime,
          endTimestampPart2: recording.endDatetime,
          durationMinutesPart2: recording.durationMinutes,
          recordingUrlPart2: newUrl,
          shareAccessClassificationPart2: shareClass
        }),
    ...(typeof computedGapMinutes === 'number' ? { part2StartGapMinutes: computedGapMinutes } : {}),
    groupId: lesson.groupId || lesson.grainMeta?.groupId,
    matchingStatus: 'confirmed',
    matchedAutomatically: Boolean(matchedAutomatically || lesson.grainMeta?.matchedAutomatically),
    learnedRecurringRuleId:
      recording.learnedRecurringRuleId ||
      recording.evidence?.learnedRecurringRuleId ||
      lesson.grainMeta?.learnedRecurringRuleId,
    workflowStatuses: Array.from(statuses),
    confirmedLessonId: lesson.id,
    lastSyncedAt: new Date().toISOString(),
    supplementaryParticipantsObserved: recording.participantNames
      ? recording.participantNames.slice(0, 25)
      : lesson.grainMeta?.supplementaryParticipantsObserved
  };

  const nextR1 = targetSlot === 'recordingLink' ? newUrl : currentR1 || undefined;
  const nextR2 = targetSlot === 'recordingLink2' ? newUrl : currentR2 || undefined;

  const proposedLessonPatch: Partial<Lesson> = {
    recordingLink: nextR1,
    recordingLink2: nextR2,
    grainMeta: nextGrainMeta,
    ...(lesson.report
      ? {
          report: {
            ...lesson.report,
            recordingLink: nextR1,
            recordingLink2: nextR2,
            grainMeta: nextGrainMeta
          }
        }
      : {})
  };

  // Enforce Rule 2 before returning
  assertLessonAttendanceUnchanged(lesson, proposedLessonPatch);

  return {
    requiresOverwriteConfirmation: hasConflict && !allowOverwrite,
    existingUrlInTargetSlot: hasConflict ? existingUrlInSlot : undefined,
    targetSlot,
    proposedLessonPatch
  };
}

/**
 * Requirement 6 & Test 11: Handles a teacher correction when a recording is reassigned
 * from a suggested or previously auto-matched lesson/group to a teacher-chosen lesson/group.
 * - Detaches the recording from `previousLesson` if it was linked there.
 * - Attaches the recording to `targetLesson`.
 * - Records permanent recurring group learning AND penalizes the rejected group/lesson so the mistake is not repeated.
 */
export function correctGrainRecordingAssignment(options: {
  recording: GrainDiscoveredRecording;
  targetLesson: Lesson;
  previousLesson?: Lesson | null;
  groups: Group[];
  students: Student[];
  preferredSlot?: 'auto' | 'recordingLink' | 'recordingLink2';
  allowOverwrite?: boolean;
}): {
  requiresOverwriteConfirmation: boolean;
  targetSlot: 'recordingLink' | 'recordingLink2';
  targetLessonPatch: Partial<Lesson>;
  previousLessonPatch?: Partial<Lesson>;
  updatedLearningRecords: GrainGroupLearningRecord[];
} {
  const {
    recording,
    targetLesson,
    previousLesson,
    groups,
    students,
    preferredSlot = 'auto',
    allowOverwrite = false
  } = options;

  const attachment = prepareConfirmedGrainLessonAttachment({
    lesson: targetLesson,
    recording,
    preferredSlot,
    allowOverwrite,
    matchedAutomatically: false
  });

  let previousLessonPatch: Partial<Lesson> | undefined;
  if (previousLesson && previousLesson.id !== targetLesson.id) {
    const recUrl = recording.recordingUrl.trim();
    const prevR1 = (previousLesson.recordingLink || previousLesson.report?.recordingLink || '').trim();
    const prevR2 = (previousLesson.recordingLink2 || previousLesson.report?.recordingLink2 || '').trim();
    if (prevR1 === recUrl || prevR2 === recUrl) {
      const nextPrevR1 = prevR1 === recUrl ? undefined : prevR1 || undefined;
      const nextPrevR2 = prevR2 === recUrl ? undefined : prevR2 || undefined;
      const nextPrevMeta =
        prevR1 === recUrl && !nextPrevR2
          ? undefined
          : previousLesson.grainMeta
          ? (() => {
              const meta = { ...previousLesson.grainMeta };
              if (prevR2 === recUrl) {
                meta.recordingIdPart2 = undefined;
                meta.recordingTitlePart2 = undefined;
                meta.recordingUrlPart2 = undefined;
                meta.startTimestampPart2 = undefined;
                meta.endTimestampPart2 = undefined;
                meta.durationMinutesPart2 = undefined;
                meta.shareAccessClassificationPart2 = undefined;
                meta.part2StartGapMinutes = undefined;
              }
              if (prevR1 === recUrl) {
                // G1 (sixth-pass 2026-12-07): part 1 moves away but part 2
                // survives — the kept meta must NOT keep claiming the moved
                // recording. Clear every part-1 field (mirror of the part-2
                // branch above and of buildGrainRecordingUnlinkPatch, which
                // clears the unlinked slot unconditionally): ''/0 + drop the
                // classification key (never write `undefined` into a patch
                // Firestore rejects — delete the key instead). The gap to
                // part 2 is meaningless once part 1 is gone, so it goes too.
                meta.recordingId = '';
                meta.recordingTitle = '';
                meta.recordingUrl = '';
                meta.startTimestamp = '';
                meta.endTimestamp = '';
                meta.durationMinutes = 0;
                delete meta.shareAccessClassification;
                meta.part2StartGapMinutes = undefined;
                if (Array.isArray(meta.workflowStatuses)) {
                  meta.workflowStatuses = meta.workflowStatuses.filter((s) => s !== 'part1_detected');
                }
              }
              return meta;
            })()
          : undefined;
      previousLessonPatch = {
        recordingLink: nextPrevR1,
        recordingLink2: nextPrevR2,
        grainMeta: nextPrevMeta,
        ...(previousLesson.report
          ? {
              report: {
                ...previousLesson.report,
                recordingLink: nextPrevR1,
                recordingLink2: nextPrevR2,
                grainMeta: nextPrevMeta
              }
            }
          : {})
      };
      assertLessonAttendanceUnchanged(previousLesson, previousLessonPatch);
    }
  }

  let updatedLearningRecords = loadGrainGroupLearningRecords(
    (groups || []).filter((g) => g && !g.deleted)
  );

  if (!attachment.requiresOverwriteConfirmation) {
    const rejectedGroupId =
      previousLesson?.groupId ||
      (recording.matchedGroupId && recording.matchedGroupId !== targetLesson.groupId
        ? recording.matchedGroupId
        : undefined);
    const rejectedLessonId =
      previousLesson?.id ||
      (recording.suggestedLessonId && recording.suggestedLessonId !== targetLesson.id
        ? recording.suggestedLessonId
        : undefined);

    recordConfirmedGrainGroupLearning({
      lesson: targetLesson,
      groups,
      recording,
      students,
      previousSuggestedGroupId: rejectedGroupId,
      previousSuggestedLessonId: rejectedLessonId
    });
    updatedLearningRecords = loadGrainGroupLearningRecords(
      (groups || []).filter((g) => g && !g.deleted)
    );
  }

  return {
    requiresOverwriteConfirmation: attachment.requiresOverwriteConfirmation,
    targetSlot: attachment.targetSlot,
    targetLessonPatch: attachment.proposedLessonPatch,
    previousLessonPatch,
    updatedLearningRecords
  };
}
