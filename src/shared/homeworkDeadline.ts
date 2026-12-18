// S7-34: one deadline rule for client, API server and cacheability check.
// - `deadline` is a HARD close: date-only values close at end of that day
//   in Africa/Cairo (the teacher's timezone), not server-local/UTC.
// - `dueDate` keeps the established 14-day grace after Cairo end-of-day.
// Full ISO instants are taken as-is in both fields.
export const HOMEWORK_TIME_ZONE = 'Africa/Cairo';
export const HOMEWORK_DUE_GRACE_MS = 14 * 24 * 60 * 60 * 1000;

function cairoOffsetMs(utcMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: HOMEWORK_TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Instant of 23:59:59.999 Africa/Cairo on a YYYY-MM-DD date, or NaN. */
export function cairoEndOfDayMs(raw: string): number {
  const m = String(raw || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return NaN;
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
  const wallAsUtc = Date.UTC(y, mo - 1, d, 23, 59, 59, 999);
  // Reject overflow dates (2026-02-31) by round-tripping the wall date.
  const check = new Date(wallAsUtc);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return NaN;
  let instant = wallAsUtc - cairoOffsetMs(wallAsUtc);
  // Re-derive once in case a DST transition sits between guess and instant.
  instant = wallAsUtc - cairoOffsetMs(instant);
  return instant;
}

function parseHomeworkDateMs(raw: unknown): number {
  if (typeof raw !== 'string' || !raw.trim()) return NaN;
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? cairoEndOfDayMs(trimmed) : Date.parse(trimmed);
}

/**
 * The instant the assignment closes for students (earliest of hard deadline
 * and dueDate+grace), or null when neither field parses.
 */
export function getHomeworkCloseAtMs(
  hw: { deadline?: unknown; dueDate?: unknown } | null | undefined
): number | null {
  if (!hw) return null;
  const candidates: number[] = [];
  const deadlineMs = parseHomeworkDateMs(hw.deadline);
  if (Number.isFinite(deadlineMs)) candidates.push(deadlineMs);
  const dueMs = parseHomeworkDateMs(hw.dueDate);
  if (Number.isFinite(dueMs)) candidates.push(dueMs + HOMEWORK_DUE_GRACE_MS);
  return candidates.length ? Math.min(...candidates) : null;
}

/** Review20 fix3 (army19 #5): a stored deadline as a `YYYY-MM-DD`
 * date-input value in Africa/Cairo. Date-only values pass through;
 * a legacy full-ISO instant converts via Cairo date parts (slicing
 * the UTC date shifted the day and silently converted an instant
 * deadline into Cairo end-of-day on the wrong day). '' when absent/
 * unparseable. */
export function homeworkDeadlineToCairoDateInput(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return Number.isFinite(cairoEndOfDayMs(trimmed)) ? trimmed : '';
  }
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return '';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: HOMEWORK_TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  const y = get('year'); const mo = get('month'); const d = get('day');
  return y && mo && d ? `${y}-${mo}-${d}` : '';
}

export function isHomeworkClosedByDate(
  hw: { deadline?: unknown; dueDate?: unknown; manualReopenedAt?: unknown } | null | undefined,
  nowMs: number = Date.now()
): boolean {
  const closeAtMs = getHomeworkCloseAtMs(hw);
  if (closeAtMs === null) return false;
  const reopenedAt = typeof hw?.manualReopenedAt === 'number' ? hw.manualReopenedAt : 0;
  return nowMs > closeAtMs && reopenedAt < closeAtMs;
}
