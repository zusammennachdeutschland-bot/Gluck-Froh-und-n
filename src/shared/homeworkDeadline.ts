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
// R23 R33: fullwidth/ZWSP/slash/single-digit date-only deadlines
// never closed (and prefilled blank, so an edit cleared the close).
const foldDeadlineDate = (raw: string): string => raw.normalize('NFKC')
  .replace(/[\u200b-\u200f\ufeff]/g, '')
  .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
  .trim().replace(/\//g, '-').replace(/^(\d{4})\.(\d{1,2})\.(\d{1,2})(?=$|[T ])/, '$1-$2-$3'); // checkpoint: dot-fold must not eat ISO millis
export function cairoEndOfDayMs(raw: string): number {
  // R23 R32: direct Arabic-digit date read NaN here while
  // parseHomeworkDateMs folded it — the two deadline paths disagreed.
  const m = foldDeadlineDate(String(raw || ''))
    .match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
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
  // R23 R26: an epoch-ms deadline (synced doc) was ignored, so the
  // homework never closed; Arabic-Indic digits likewise.
  // R23 R28: numeric-string / seconds-epoch / Firestore-shape
  // deadlines (same synced shapes parseTimestampMs accepts) never
  // closed either — or, as seconds, closed in 1970.
  const epochMs = (n: number): number => {
    if (!Number.isFinite(n) || n <= 0) return NaN;
    return n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
  };
  if (typeof raw === 'number') return epochMs(raw);
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    // R29: {seconds:'…'} string shape (JSON round-trip) never closed.
    const asNum = (v: unknown): number | null => {
      if (typeof v === 'number') return Number.isFinite(v) ? v : null;
      if (typeof v === 'string' && v.trim()) {
        const t = v.trim().replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10));
        if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
      }
      return null;
    };
    const seconds = asNum(rec.seconds) ?? asNum(rec._seconds);
    if (seconds !== null && seconds > 0) {
      const nanos = asNum(rec.nanoseconds) ?? asNum(rec._nanoseconds) ?? 0;
      return Math.round(seconds * 1000 + (Number.isFinite(nanos) ? nanos / 1e6 : 0));
    }
    return NaN;
  }
  if (typeof raw !== 'string' || !raw.trim()) return NaN;
  const trimmed = foldDeadlineDate(raw);
  if (/^\d+(\.\d+)?$/.test(trimmed)) return epochMs(Number(trimmed));
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(trimmed)) return cairoEndOfDayMs(trimmed);
  // Review23 R6: Date.parse rolls an impossible ISO instant over
  // (2026-02-31T10:00Z -> Mar 3) and accepts loose strings
  // ('March 3 2026', server-timezone dependent), so a corrupt/synced
  // deadline silently closed on a different day than stored. Only a
  // real ISO date-time with in-range components parses.
  const m = trimmed.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?$/i
  );
  if (!m) return NaN;
  const [, y, mo, d, hh, mm, ss] = m;
  if (!Number.isFinite(cairoEndOfDayMs(`${y}-${mo}-${d}`))) return NaN;
  if (Number(hh) > 23 || Number(mm) > 59 || Number(ss || 0) > 59) return NaN;
  const canonical = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm}${ss ? `:${ss}` : ''}${m[7] || ''}`;
  return Date.parse(canonical);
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
  // R23 R28: epoch/shape deadlines (accepted by the close rule since
  // R26) prefilled blank here, and saving any edit then cleared the
  // hard close. Every shape parseHomeworkDateMs accepts prefills.
  if (typeof raw === 'string') {
    const folded = foldDeadlineDate(raw);
    const dm = folded.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (dm) {
      const canonical = `${dm[1]}-${dm[2].padStart(2, '0')}-${dm[3].padStart(2, '0')}`;
      return Number.isFinite(cairoEndOfDayMs(canonical)) ? canonical : '';
    }
  }
  const ms = parseHomeworkDateMs(raw);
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
  // Review23 R6: NaN/Infinity manualReopenedAt compared false
  // against closeAtMs, so junk permanently held the homework open.
  // Review23 R21: a far-FUTURE stamp (clock skew / corrupt synced
  // doc) did the same — a reopen that has not happened yet cannot
  // hold the assignment open.
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  // R23 R24: numeric-string reopen stamp from sync was ignored, so a
  // reopened assignment stayed closed for students.
  // R23 R26: an ISO-string reopen stamp parsed as NaN and the
  // reopened assignment stayed closed.
  const reopenedRaw = typeof hw?.manualReopenedAt === 'string' && hw.manualReopenedAt.trim()
    ? (Number.isFinite(Number(hw.manualReopenedAt))
      ? Number(hw.manualReopenedAt)
      : parseHomeworkDateMs(hw.manualReopenedAt))
    : hw?.manualReopenedAt;
  const reopenedAt = typeof reopenedRaw === 'number'
    && Number.isFinite(reopenedRaw) && reopenedRaw <= now
    ? reopenedRaw : 0;
  return now > closeAtMs && reopenedAt < closeAtMs;
}
