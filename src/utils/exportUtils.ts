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
    // R23R17: C1 controls dropped; U+2028/U+2029/NEL are line
    // breaks to strict parsers and injected raw property lines.
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x84\x86-\x9F]/g, '')
    // R23R26: bidi embeddings/overrides/isolates + BOM survived
    // (display spoofing in calendar clients).
    .replace(/[\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    // R23R27: format chars (ALM/ZWSP/LRM/RLM/WJ/soft-hyphen/tag/
    // annotation/invisible operators) survived ICS text. ZWNJ/ZWJ
    // stay — Arabic/emoji joining needs them.
    .replace(/[\u061C\u200B\u200E\u200F\u2060-\u2064\u206A-\u206F\u00AD\u180E\u034F\uFFF9-\uFFFB\u{E0000}-\u{E00FF}]/gu, '')
    // R23R31: the format/blank spoof chars the CSV guard strips
    // (U+2065, U+FFF0-FFF8, U+061D, U+0890/0891, U+08E2, U+180F,
    // shorthand/Egyptian format controls, Hangul/Khmer fillers,
    // Braille blank, object-replacement, variation selectors)
    // survived ICS text the same way.
    .replace(/[\u2065\uFFF0-\uFFF8\u061D\u0890\u0891\u08E2\u180F\u{1BCA0}-\u{1BCA3}\u{13430}-\u{13438}\u115F\u1160\u17B4\u17B5\u2800\u3164\uFFA0\uFFFC\uFE00-\uFE0F\u{E0100}-\u{E01EF}]/gu, '')
    // R23R35: Mongolian free variation selectors (U+180B-180D)
    // and musical format controls (U+1D173-1D17A) survived ICS
    // text — the CSV guard already strips the musical family.
    .replace(/[\u180B-\u180D\u{1D173}-\u{1D17A}]/gu, '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n|\u2028|\u2029|\u0085/g, '\\n')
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
  // R23R19: fold by grapheme-ish clusters — a combining mark /
  // variation selector / ZWJ sequence split onto the continuation
  // line renders broken (and strict parsers may drop it).
  const clusters: string[] = [];
  for (const ch of line) {
    const cp = ch.codePointAt(0)!;
    // R23R23: Arabic harakat (U+064B–U+065F) and every other
    // combining mark split from its base letter — the ranges below
    // covered Latin/Greek marks only. \p{M} is the whole class.
    const joinsPrev = /\p{M}/u.test(ch)
      || (cp >= 0x0300 && cp <= 0x036f) || (cp >= 0x1ab0 && cp <= 0x1aff)
      || (cp >= 0x1dc0 && cp <= 0x1dff) || (cp >= 0x20d0 && cp <= 0x20ff)
      || (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef)
      // R23R22: emoji skin-tone modifiers, keycap and the second
      // half of a regional-indicator flag pair split onto the
      // continuation line the same way.
      || (cp >= 0x1f3fb && cp <= 0x1f3ff) || cp === 0x20e3
      || ((cp >= 0x1f1e6 && cp <= 0x1f1ff)
        && [...(clusters[clusters.length - 1] || '')].length % 2 === 1
        && [...(clusters[clusters.length - 1] || '')]
          .every((c) => { const p = c.codePointAt(0)!; return p >= 0x1f1e6 && p <= 0x1f1ff; }))
      // R23R33: subdivision-flag tag sequence (U+E0020–U+E007F)
      // split from its base flag across physical lines.
      || (cp >= 0xe0020 && cp <= 0xe007f)
      // R23R34: emoji hair components (U+1F9B0–1F9B3) and gender
      // signs (U+2640/U+2642) split from their base the same way.
      || (cp >= 0x1f9b0 && cp <= 0x1f9b3) || cp === 0x2640 || cp === 0x2642
      // R23R35: transgender sign (U+26A7) split from its base.
      || cp === 0x26a7
      || cp === 0x200d || clusters[clusters.length - 1]?.endsWith('\u200d');
    if (joinsPrev && clusters.length > 0) clusters[clusters.length - 1] += ch;
    else clusters.push(ch);
  }
  for (const ch of clusters) {
    const chBytes = utf8Encoder.encode(ch).length;
    // R23R30: a first cluster over budget (base + long combining
    // stack) pushed an empty first physical line.
    if (current && currentBytes + chBytes > budget) {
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
  // R23R8: a BOM/zero-width prefix hid the formula starter from
  // the guard while spreadsheet parsers strip it and evaluate.
  // R23R15: word-joiner / soft-hyphen prefixes hid the starter too.
  // R23R17: bidi/letter marks (LRM/RLM/ALM/embeddings/isolates)
  // hid the formula starter the same way.
  // R23R18: invisible math operators (U+2061–2064), deprecated
  // format chars (U+206A–206F), interlinear annotation anchors
  // (U+FFF9–FFFB) and variation selectors hid the starter too.
  // R23R31: fullwidth formula starters (＝＋－＠｜ — spreadsheet
  // parsers NFKC-fold them to = + - @ |), U+2212 minus and
  // U+FE66 small equals hid the formula from the guard.
  if (typeof value === 'string' && /^[\s\uFEFF\u200B-\u200F\u2060-\u2064\u206A-\u206F\uFFF9-\uFFFB\uFE00-\uFE0F\u00AD\u061C\u202A-\u202E\u2066-\u2069\u180E\u034F\u0085\u0000-\u001F\u007F-\u009F\u{1BCA0}-\u{1BCA3}\u{E0100}-\u{E01EF}\u{E0000}-\u{E00FF}\u061D\u0890\u0891\u08E2\u180B-\u180F\uFFF0-\uFFF8\u2065\u{1D173}-\u{1D17A}\u{13430}-\u{13438}\u115F\u1160\u17B4\u17B5\u2800\u3164\uFFA0\uFFFC]*[=+\-@|\t\r\uFF1D\uFF0B\uFF0D\uFF20\uFF5C\u2212\uFE66\uFE62\uFE63\uFE6B\u207A\u207B\u207C\u208A\u208B\u208C]/u.test(s)) s = `'${s}`; // R23R19: NEL + VS supplement; R23R20: FS/GS/RS/US; R23R27 format/blank; R23R29 C0/C1 prefixes
  // R23R31: U+2028/U+0085 line separators went unquoted and
  // split the row in strict CSV parsers.
  // (An apostrophe-guarded formula cell stays unquoted — the
  // guard is the text marker spreadsheet parsers honour.)
  // R23R32: ';' is the column separator in semicolon-locale Excel
  // and tab in TSV paste — an unquoted 'x;=cmd' split into a fresh
  // formula cell. Quote cells carrying either, like comma cells.
  // R23R33: U+2029 paragraph separator split the row like U+2028,
  // and '|' split it in pipe-delimited imports ('x|=cmd').
  // R23R34: VT/FF inside a cell split the row in strict parsers
  // the same way; small-form starters (﹢﹣﹫) hid the formula.
  if (/[",\r\n\u000B\u000C]/.test(s)
    || (/[;\t|]/.test(s) && !s.startsWith("'"))
    || (/[\u2028\u2029\u0085]/.test(s) && !s.startsWith("'"))) {
    s = `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildCsv(rows: Array<Array<string | number | null | undefined>>): string {
  return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
}
