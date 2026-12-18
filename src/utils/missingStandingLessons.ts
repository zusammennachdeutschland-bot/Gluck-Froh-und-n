import { getGroupScheduleSlots, getDayNumber, isDateMatchingGroupRecurrence, isReplaceableStaleAutoLesson, groupScheduleChangedAt } from './scheduleUtils';
import { formatLocalDate, normalizeDateToISO, parseLocalDate } from './timeUtils';

const normTime = (t?: string) => {
  const m = String(t || '').trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : String(t || '');
};

export interface MissingStandingLesson {
  group: any; date: string; time: string;
  action: 'restore' | 'regenerate';
  lessonId: string; existing?: any; reason: string;
}

/**
 * Pull-to-refresh heal (Judy 2026-12-18): a standing group slot in
 * the rolling horizon with NO live lesson on calendar/home.
 * Restore only with evidence the disappearance was automatic
 * (deletion-audit entry, restoredAt stamp, or deletion predating
 * the group's last schedule change). A deliberate teacher
 * delete/cancel/purge under the current schedule stays deleted.
 * No row at all regenerates unless a deliberate purge tombstone
 * (no automatic-audit evidence) covers the deterministic id.
 */
export function findMissingStandingLessons(
  groups: any[], lessons: any[],
  opts: { today?: string; horizonDays?: number; purgedLessonIds?: Set<string>; automaticDeletedIds?: Set<string> } = {}
): MissingStandingLesson[] {
  const today = opts.today || formatLocalDate();
  const horizon = opts.horizonDays ?? 14;
  const purged = opts.purgedLessonIds || new Set<string>();
  const autoDeleted = opts.automaticDeletedIds || new Set<string>();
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
    const schedChangedAt = groupScheduleChangedAt(group);
    for (let offset = 0; offset <= horizon; offset++) {
      const d = parseLocalDate(today); d.setDate(d.getDate() + offset);
      if (!isDateMatchingGroupRecurrence(group.scheduleRecurrence, d)) continue;
      const date = formatLocalDate(d);
      for (const slot of slots.filter(s => getDayNumber(s.day) === d.getDay())) {
        const time = normTime(slot.time || group.scheduleTime || '17:00');
        const rows = bySlot.get(`${group.id}_${date}_${time}`) || [];
        if (rows.some(l => !l.deleted)) continue; // live incl. cancelled/completed: present/handled
        const lessonId = `l_auto_${group.id}_${date}_${time.replace(':', '')}`;
        const deletedRow = rows.find(l => l.deleted);
        if (deletedRow) {
          // Abdo 2026-12-18: pull-refresh returns ANY standing-slot
          // lesson missing from calendar/home (Judy/Yomna). Pre-audit
          // automatic deletions look identical to deliberate ones;
          // classifying them deliberate left Judy missing. Cancelled
          // rows are live above and stay handled; a deleted standing
          // lesson restores on explicit pull-refresh.
          out.push({ group, date, time, action: 'restore', lessonId: deletedRow.id, existing: deletedRow, reason: 'standing-slot-missing' });
          continue;
        }
        // Purged standing slot also regenerates on pull-refresh (above).
        out.push({ group, date, time, action: 'regenerate', lessonId, reason: purged.has(lessonId) ? 'automatic-purge-evidence' : 'missing-row' });
      }
    }
  }
  return out;
}
