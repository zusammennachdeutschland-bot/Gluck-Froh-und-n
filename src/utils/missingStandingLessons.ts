import { getGroupScheduleSlots, getDayNumber, isDateMatchingGroupRecurrence } from './scheduleUtils';
import { formatLocalDate, normalizeDateToISO, parseHumanNumber, parseLocalDate } from './timeUtils';
import { isGoneEntityRow, isGoneLessonRow, normalizeTime } from './lessonUtils';

// Review21: the old local regex read "5:00 PM" / Arabic-digit times as
// 05:00, so the heal looked at (and regenerated) the wrong slot.
const normTime = (t?: string) => normalizeTime(t) || String(t || '').trim();
// R31 recorded forms: deleted:'false' live, variant tombstones gone,
// padded ids, Arabic/string horizon.
const trimId = (v: unknown): string => typeof v === 'string' ? v.trim()
  : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const trimSet = (set?: Set<string>) => new Set([...(set || [])].map(trimId).filter(Boolean));
// R36: a deleted ملغاة/canceled row is a handled slot — raw compare
// restored the cancelled lesson on pull-to-refresh.
// R38: ملغاه/إلغاء forms were resurrecting the cancelled slot too.
const isCancelled36 = (l: any): boolean => ['cancelled', 'canceled', 'ملغاة', 'ملغاه', 'الملغاة', 'ملغية', 'ملغي', 'اتلغت', 'إلغاء', 'الغاء', 'ألغيت', 'الغيت'].includes(String(l?.status || '').trim().toLowerCase());

/**
 * Toast dedupe (2026-12-22): pull-to-refresh runs the heal twice
 * and a sync echo can re-delete a healed lesson between pulls, so
 * the same restored lessons toasted again and again. Each healed
 * lesson id toasts at most once per session; the heal itself still
 * runs — only the announcement is deduped.
 */
export function takeUntoastedHealedLessons<T extends { id: string }>(
  healed: T[], shownIds: Set<string>
): T[] {
  const fresh = (healed || []).filter(l => l && l.id && !shownIds.has(String(l.id)));
  for (const l of healed || []) if (l && l.id) shownIds.add(String(l.id));
  return fresh;
}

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
  // Team09: cap the heal horizon — an unbounded value looped forever.
  const horizonRaw = parseHumanNumber(opts.horizonDays ?? 14);
  const horizon = Math.min(366, Math.max(0, Number.isFinite(horizonRaw) ? Math.floor(horizonRaw) : 0));
  const purged = trimSet(opts.purgedLessonIds);
  const autoDeleted = trimSet(opts.automaticDeletedIds);
  const teacherDeleted = trimSet(opts.teacherDeletedIds);
  const out: MissingStandingLesson[] = [];
  const bySlot = new Map<string, any[]>();
  // Team2 2026-12-22: a legacy name-only lesson (groupId '' +
  // groupName, the shape scope/projection numbering already honour)
  // sitting live on the slot means the slot is NOT missing — the
  // heal restored a deleted duplicate beside it on pull-to-refresh.
  const liveNameOnlySlots = new Set<string>();
  for (const l of lessons || []) {
    if (!l?.date || !l.time) continue;
    if (!trimId(l.groupId)) {
      const nm = String(l.groupName || '').trim().toLowerCase();
      if (nm && !isGoneLessonRow(l)) {
        liveNameOnlySlots.add(`${nm}_${normalizeDateToISO(l.date) || l.date}_${normTime(l.time)}`);
      }
      continue;
    }
    const key = `${trimId(l.groupId)}_${normalizeDateToISO(l.date) || l.date}_${normTime(l.time)}`;
    bySlot.set(key, [...(bySlot.get(key) || []), l]);
  }
  const seenGroupIds = new Set<string>();
  for (const group of groups || []) {
    if (!group || isGoneEntityRow(group)) continue; // R31
    // Duplicate group rows (same id twice) must heal each slot once.
    if (trimId(group.id)) {
      if (seenGroupIds.has(trimId(group.id))) continue;
      seenGroupIds.add(trimId(group.id));
    }
    const slots = getGroupScheduleSlots(group);
    if (!slots.length) continue;
    for (let offset = 0; offset <= horizon; offset++) {
      const d = parseLocalDate(today); d.setDate(d.getDate() + offset);
      if (!isDateMatchingGroupRecurrence(group.scheduleRecurrence, d)) continue;
      const date = formatLocalDate(d);
      const seenSlotTimes = new Set<string>();
      for (const slot of slots.filter(s => getDayNumber(s.day) === d.getDay())) {
        const time = normTime(slot.time || group.scheduleTime || '17:00');
        // Team09: a corrupt slot time heals nothing (it regenerated a
        // lesson at time '' / '25:00' on audit evidence for that id).
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) continue;
        // Review21: duplicate standing slots (same day+time listed
        // twice) must heal once, not report/restore the slot twice.
        if (seenSlotTimes.has(time)) continue;
        seenSlotTimes.add(time);
        const rows = bySlot.get(`${trimId(group.id)}_${date}_${time}`) || [];
        if (rows.some(l => !isGoneLessonRow(l))) continue; // live incl. cancelled/completed: present/handled R31
        if (liveNameOnlySlots.has(`${String(group.name || '').trim().toLowerCase()}_${date}_${time}`)) continue; // Team2 name-only live row
        const lessonId = `l_auto_${trimId(group.id)}_${date}_${time.replace(':', '')}`;
        // Review22 P1: a slot tombstone means the teacher moved this
        // occurrence off the slot (updateLesson/Boody reschedule) —
        // the slot is deliberately empty. The tombstone row itself,
        // or its purge record, blocks every heal action here.
        if (rows.some(l => trimId(l.id).endsWith('__slot_tombstone'))) continue;
        if (purged.has(`${lessonId}__slot_tombstone`)) continue;
        // Team40: a purged row whose id encodes THIS slot under a
        // different id (moved lesson / slot-tombstone variant) also
        // blocks regeneration — the deterministic-id check alone
        // let it come back.
        const purgedEncodesSlot = [...purged].some((pid) => {
          const base = String(pid).replace(/__slot_tombstone$/, '');
          const m = base.match(/^l_auto_(.+)_(\d{4}-\d{2}-\d{2})_(\d{3,4})$/);
          if (!m) return false;
          const t = m[3].padStart(4, '0');
          return m[1] === trimId(group.id) && m[2] === date && `${t.slice(0, 2)}:${t.slice(2)}` === time;
        });
        if (purgedEncodesSlot) continue;
        // Permanent purge is final — never restore or regenerate,
        // even with automatic-deletion audit evidence.
        if (purged.has(lessonId)) continue;
        // Any row at this slot carrying a purge tombstone or a
        // teacher-delete audit entry makes the whole slot deliberate
        // — an older duplicate row must not heal around it.
        if (rows.some(l => purged.has(trimId(l.id)) || teacherDeleted.has(trimId(l.id)))) continue;
        // Team40: a deleted CANCELLED row at the slot means the slot
        // was handled — a deleted-scheduled duplicate beside it must
        // not restore around the cancellation.
        if (rows.some(l => isGoneLessonRow(l) && isCancelled36(l))) continue; // R31
        // Review21: a deleted CANCELLED row is a handled slot, not a
        // missing scheduled lesson. Tombstone rows never qualify.
        const deletedRow = rows.find(l => isGoneLessonRow(l) && !isCancelled36(l)
          && !trimId(l.id).endsWith('__slot_tombstone')
          && !purged.has(trimId(l.id))
          && !teacherDeleted.has(trimId(l.id))); // R31
        if (!deletedRow) {
          // Only cancelled / teacher-deleted / purged rows: handled
          // or deliberate — stay deleted. (A teacher-deleted row
          // also blocks regeneration under the deterministic id.)
          if (rows.some(l => isGoneLessonRow(l))) continue; // R31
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
        const reason = autoDeleted.has(trimId(deletedRow.id)) || autoDeleted.has(lessonId)
          ? 'automatic-deletion-evidence'
          : 'pre-audit-standing-slot-missing';
        out.push({ group, date, time, action: 'restore', lessonId: deletedRow.id, existing: deletedRow, reason });
      }
    }
  }
  return out;
}
