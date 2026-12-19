/**
 * Shared helpers for file exports (ICS calendar + CSV).
 * Review16: ICS folding must be by UTF-8 octets (RFC 5545 §3.1: lines
 * SHOULD NOT exceed 75 octets) — folding by JS chars let Arabic text
 * (2 bytes/char) blow past the limit and could split a surrogate pair.
 * CSV cells need RFC 4180 quoting plus Excel formula-injection guard.
 */

export const ICS_TIMEZONE = 'Africa/Cairo';

export function escapeIcsText(value: string): string {
  return String(value ?? '')
    // Review21: a lone CR (old-Mac / pasted text) is a line break to
    // strict ICS parsers — it injected raw property lines. Other C0
    // controls and lone surrogates (invalid UTF-8 in the .ics blob)
    // are dropped too.
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

const utf8Encoder = new TextEncoder();

/** Fold one logical ICS line to ≤75-octet physical lines (CRLF + space). */
export function foldIcsLine(line: string): string {
  if (utf8Encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let currentBytes = 0;
  // Continuation lines spend 1 octet on the leading space.
  let budget = 75;
  for (const ch of line) {
    const chBytes = utf8Encoder.encode(ch).length;
    if (currentBytes + chBytes > budget) {
      parts.push(current);
      current = ch;
      currentBytes = chBytes;
      budget = 74;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current) parts.push(current);
  return parts.map((p, i) => (i === 0 ? p : ' ' + p)).join('\r\n');
}

/** Fold every logical line of an ICS document body. */
export function foldIcsLines(lines: string[]): string[] {
  return lines.map(foldIcsLine);
}

/**
 * One CSV cell: neutralise spreadsheet formula injection (a leading
 * =, +, -, @, tab or CR — after optional whitespace — gets a leading
 * apostrophe so Excel/Sheets show it as text), then RFC 4180 quoting
 * when the value contains a quote, comma or newline.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  let s = value === null || value === undefined ? '' : String(value);
  // Numbers are safe as-is (a real -5 must stay numeric); guard text only.
  // Review21: '|' starts a DDE command in Excel too.
  if (typeof value === 'string' && /^\s*[=+\-@|\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function buildCsv(rows: Array<Array<string | number | null | undefined>>): string {
  return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
}
