import { getGroupScheduleSlots, getDayNumber, isDateMatchingGroupRecurrence } from './scheduleUtils';
import { formatLocalDate, normalizeDateToISO, parseLocalDate } from './timeUtils';
import { normalizeTime } from './lessonUtils';

// Review21: the old local regex read "5:00 PM" / Arabic-digit times as
// 05:00, so the heal looked at (and regenerated) the wrong slot.
const normTime = (t?: string) => normalizeTime(t) || String(t || '').trim();

export interface MissingStandingLesson {
  group: any; date: string; time: string;
  action: 'restore' | 'regenerate';
  lessonId: string; existing?: any; reason: string;
}

/**
 * Pull-to-refresh heal (Judy 2026-12-18): a standing group slot in
 * the rolling horizon with NO live lesson on calendar/home.
 *
 * Review22 P1: the previous version restored/regenerated ANY missing
 * standing slot, so a deliberate teacher delete (deleteLesson itself
 * triggers a refresh), a reschedule's __slot_tombstone, and even a
 * permanent purge all resurrected on the next pull. Now:
 * - Restore a deleted row ONLY with automatic-deletion audit
 *   evidence, or pre-audit (no audit entry at all for the row — the
 *   Judy case: deleted before the audit existed / on another device,
 *   with NO teacher-delete evidence). A teacher-delete audit entry
 *   (teacherDeletedIds, latest reason per id) never restores.
 * - Regenerate a missing row ONLY with automatic-deletion audit
 *   evidence for the deterministic id. No row + no evidence is not
 *   proof of an automatic disappearance (deliberate delete + trash
 *   purge, or generation simply has not reached it) — never invent.
 * - NEVER heal a slot covered by a __slot_tombstone (the lesson was
 *   deliberately moved off this slot; restoring duplicates it at the
 *   old time) or by a purge tombstone (permanent delete is final),
 *   whatever the audit says.
 * - A deleted CANCELLED row is a handled slot, never restored.
 */
export function findMissingStandingLessons(
  groups: any[], lessons: any[],
  opts: {
    today?: string; horizonDays?: number;
    purgedLessonIds?: Set<string>;
    automaticDeletedIds?: Set<string>;
    teacherDeletedIds?: Set<string>;
  } = {}
): MissingStandingLesson[] {
  const today = normalizeDateToISO(opts.today || '') || formatLocalDate();
  const horizon = Math.max(0, Math.floor(opts.horizonDays ?? 14) || 0);
  const purged = opts.purgedLessonIds || new Set<string>();
  const autoDeleted = opts.automaticDeletedIds || new Set<string>();
  const teacherDeleted = opts.teacherDeletedIds || new Set<string>();
  const out: MissingStandingLesson[] = [];
  const bySlot = new Map<string, any[]>();
  for (const l of lessons || []) {
    if (!l?.groupId || !l.date || !l.time) continue;
    const key = `${l.groupId}_${normalizeDateToISO(l.date) || l.date}_${normTime(l.time)}`;
    bySlot.set(key, [...(bySlot.get(key) || []), l]);
  }
  for (const group of groups || []) {
    if (!group || group.deleted || group.status === 'archived') continue;
    const slots = getGroupScheduleSlots(group);
    if (!slots.length) continue;
    for (let offset = 0; offset <= horizon; offset++) {
      const d = parseLocalDate(today); d.setDate(d.getDate() + offset);
      if (!isDateMatchingGroupRecurrence(group.scheduleRecurrence, d)) continue;
      const date = formatLocalDate(d);
      const seenSlotTimes = new Set<string>();
      for (const slot of slots.filter(s => getDayNumber(s.day) === d.getDay())) {
        const time = normTime(slot.time || group.scheduleTime || '17:00');
        // Review21: duplicate standing slots (same day+time listed
        // twice) must heal once, not report/restore the slot twice.
        if (seenSlotTimes.has(time)) continue;
        seenSlotTimes.add(time);
        const rows = bySlot.get(`${group.id}_${date}_${time}`) || [];
        if (rows.some(l => !l.deleted)) continue; // live incl. cancelled/completed: present/handled
        const lessonId = `l_auto_${group.id}_${date}_${time.replace(':', '')}`;
        // Review22 P1: a slot tombstone means the teacher moved this
        // occurrence off the slot (updateLesson/Boody reschedule) —
        // the slot is deliberately empty. The tombstone row itself,
        // or its purge record, blocks every heal action here.
        if (rows.some(l => String(l.id || '').endsWith('__slot_tombstone'))) continue;
        if (purged.has(`${lessonId}__slot_tombstone`)) continue;
        // Permanent purge is final — never restore or regenerate,
        // even with automatic-deletion audit evidence.
        if (purged.has(lessonId)) continue;
        // Any row at this slot carrying a purge tombstone or a
        // teacher-delete audit entry makes the whole slot deliberate
        // — an older duplicate row must not heal around it.
        if (rows.some(l => purged.has(String(l.id)) || teacherDeleted.has(String(l.id)))) continue;
        // Review21: a deleted CANCELLED row is a handled slot, not a
        // missing scheduled lesson. Prefer a non-cancelled deleted
        // row when both exist; tombstone rows never qualify.
        const deletedRow = rows.find(l => l.deleted && l.status !== 'cancelled'
          && !String(l.id || '').endsWith('__slot_tombstone')
          && !purged.has(String(l.id))
          && !teacherDeleted.has(String(l.id)));
        if (!deletedRow) {
          // Only cancelled / teacher-deleted / purged rows: handled
          // or deliberate — stay deleted. (A teacher-deleted row
          // also blocks regeneration under the deterministic id.)
          if (rows.some(l => l.deleted)) continue;
          // No row at all: regenerate ONLY on automatic-deletion
          // audit evidence for this exact slot id, and never when
          // the latest audit word on it is a teacher delete.
          if (autoDeleted.has(lessonId) && !teacherDeleted.has(lessonId)) {
            out.push({ group, date, time, action: 'regenerate', lessonId, reason: 'automatic-deletion-evidence' });
          }
          continue;
        }
        // Restore: automatic-deletion evidence, or pre-audit (the
        // row has no audit entry either way — Judy). Teacher-delete
        // evidence was filtered out above.
        const reason = autoDeleted.has(String(deletedRow.id)) || autoDeleted.has(lessonId)
          ? 'automatic-deletion-evidence'
          : 'pre-audit-standing-slot-missing';
        out.push({ group, date, time, action: 'restore', lessonId: deletedRow.id, existing: deletedRow, reason });
      }
    }
  }
  return out;
}
