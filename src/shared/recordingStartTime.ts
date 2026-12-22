/**
 * Review23 round31: ONE parser for a recording's start instant.
 *
 * startDatetime reaches readers from the Grain API, Dexie/localStorage,
 * P2P/backup grainMeta, Firestore mirror docs and the mirror runners,
 * in every shape those round-trips produce: ISO with Z/offset/space
 * separator/lowercase z, Arabic-Indic digits, epoch seconds or ms as
 * number or numeric string, Firestore {seconds,nanoseconds} (string
 * seconds after a JSON round-trip), Date objects. Raw Date.parse read
 * most of those as NaN (part-2 pairing never fired, sort sank the
 * recording to 1970, mirror ended/floor checks deferred forever),
 * rolled impossible dates over (2026-02-31 -> Mar 3), accepted loose
 * locale strings server-timezone-dependently, and let far-future
 * poison (2099) sort newest forever / evict real recordings at caps.
 *
 * Returns epoch ms, or 0 for unknown/invalid — never an invented or
 * rolled-over instant. A start more than 30 days in the future is
 * poison, not clock skew (Grain retention itself is 30 days); near
 * future within that window still parses so pairing gaps survive a
 * fast device clock. Pre-2000 instants are junk for a recording.
 * Naive ISO (no offset) keeps the established local-wall reading.
 */
const MIN_START_MS = Date.UTC(2000, 0, 1);
const MAX_FUTURE_MS = 30 * 24 * 3600_000;

function foldDigits(s: string): string {
  return s.replace(/[٠-٩۰-۹０-９]/g, (d) => {
    const c = d.charCodeAt(0);
    return String(c - (c >= 0xff10 ? 0xff10 : c >= 0x06f0 ? 0x06f0 : 0x0660));
  });
}

function epochMs(n: number, nowMs: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  // Plausible modern seconds range (2001-2103 as seconds; as ms that
  // is Jan/Feb 1970) converts; everything else is already ms.
  const ms = n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
  if (ms < MIN_START_MS || ms > nowMs + MAX_FUTURE_MS) return 0;
  return ms;
}

function numericValue(val: unknown): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string' && val.trim()) {
    const t = foldDigits(val.trim());
    if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  }
  return null;
}

const ISO_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?\s*(Z|z|[+-]\d{2}(?::?\d{2})?)?)?$/;

export function parseRecordingStartMs(raw: unknown, nowMs: number = Date.now()): number {
  const now = Number.isFinite(nowMs) && nowMs > 0 ? nowMs : Date.now();
  if (typeof raw === 'number') return epochMs(raw, now);
  if (raw instanceof Date) return epochMs(raw.getTime(), now);
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    const seconds = numericValue(rec.seconds) ?? numericValue(rec._seconds);
    if (seconds !== null && seconds > 0) {
      const nanos = numericValue(rec.nanoseconds) ?? numericValue(rec._nanoseconds) ?? 0;
      return epochMs(seconds * 1000 + (Number.isFinite(nanos) ? nanos / 1e6 : 0), now);
    }
    try {
      if (typeof (rec as any).toMillis === 'function') {
        return epochMs((rec as any).toMillis(), now);
      }
      if (typeof (rec as any).toDate === 'function') {
        return epochMs((rec as any).toDate()?.getTime(), now);
      }
    } catch {
      return 0;
    }
    return 0;
  }
  if (typeof raw !== 'string' || !raw.trim()) return 0;
  // R38: fullwidth T/colon/Z, NBSP separator (NFKC folds both).
  const trimmed = foldDigits(raw.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim());
  if (/^\d+(\.\d+)?$/.test(trimmed)) return epochMs(Number(trimmed), now);
  const m = ISO_RE.exec(trimmed);
  if (!m) return 0;
  const [, y, mo, d, hh, mm, ss, frac, zone] = m;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  const hour = hh === undefined ? 0 : Number(hh);
  const minute = mm === undefined ? 0 : Number(mm);
  const second = ss === undefined ? 0 : Number(ss);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return 0;
  }
  // Reject overflow dates (2026-02-31) by round-tripping components.
  const wall = new Date(Date.UTC(year, month - 1, day));
  if (
    wall.getUTCFullYear() !== year ||
    wall.getUTCMonth() !== month - 1 ||
    wall.getUTCDate() !== day
  ) {
    return 0;
  }
  const fracMs = frac ? Number((frac + '000').slice(0, 3)) : 0;
  let ms: number;
  if (hh === undefined) {
    // Date-only: local midnight (no invented 02:00 from UTC parsing).
    ms = new Date(year, month - 1, day).getTime();
  } else if (!zone) {
    ms = new Date(year, month - 1, day, hour, minute, second, fracMs).getTime();
  } else if (zone === 'Z' || zone === 'z') {
    ms = Date.UTC(year, month - 1, day, hour, minute, second, fracMs);
  } else {
    const sign = zone[0] === '-' ? -1 : 1;
    const digits = zone.slice(1).replace(':', '');
    const offH = Number(digits.slice(0, 2));
    const offM = digits.length > 2 ? Number(digits.slice(2, 4)) : 0;
    if (offH > 14 || offM > 59) return 0;
    ms =
      Date.UTC(year, month - 1, day, hour, minute, second, fracMs) -
      sign * (offH * 60 + offM) * 60000;
  }
  if (!Number.isFinite(ms) || ms < MIN_START_MS || ms > now + MAX_FUTURE_MS) return 0;
  return ms;
}

/** Canonical ISO startDatetime for storage/mirror docs, '' if unknown.
 *  Junk (incl. secret-shaped text) never rides into a stored field. */
export function normalizeRecordingStartDatetime(
  raw: unknown,
  nowMs: number = Date.now()
): string {
  const ms = parseRecordingStartMs(raw, nowMs);
  return ms > 0 ? new Date(ms).toISOString() : '';
}
