/**
 * Shared helpers for file exports (ICS calendar + CSV).
 * Review16: ICS folding must be by UTF-8 octets (RFC 5545 §3.1: lines
 * SHOULD NOT exceed 75 octets) — folding by JS chars let Arabic text
 * (2 bytes/char) blow past the limit and could split a surrogate pair.
 * CSV cells need RFC 4180 quoting plus Excel formula-injection guard.
 */

// Applies [pattern, replacement] pairs in order — the loop form of a long
// .replace() chain (giant chains overflow tsc's stack; see TSC-FIX D).
const applyReplacements = (
  value: string,
  replacements: ReadonlyArray<readonly [RegExp, string | ((substring: string, ...args: any[]) => string)]>,
): string => {
  let result = value;
  for (const [pattern, replacement] of replacements) {
    result = typeof replacement === 'string'
      ? result.replace(pattern, replacement)
      : result.replace(pattern, replacement);
  }
  return result;
};

export const ICS_TIMEZONE = 'Africa/Cairo';

export function escapeIcsText(value: string): string {
  return applyReplacements(String(value ?? ''), [
    // Review21: a lone CR (old-Mac / pasted text) is a line break to
    // strict ICS parsers — it injected raw property lines. Other C0
    // controls and lone surrogates (invalid UTF-8 in the .ics blob)
    // are dropped too.
    [/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, ''],
    // R23R17: C1 controls dropped; U+2028/U+2029/NEL are line
    // breaks to strict parsers and injected raw property lines.
    [/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x84\x86-\x9F]/g, ''],
    // R23R26: bidi embeddings/overrides/isolates + BOM survived
    // (display spoofing in calendar clients).
    [/[\u202A-\u202E\u2066-\u2069\uFEFF]/g, ''],
    // R23R27: format chars (ALM/ZWSP/LRM/RLM/WJ/soft-hyphen/tag/
    // annotation/invisible operators) survived ICS text. ZWNJ/ZWJ
    // stay — Arabic/emoji joining needs them.
    [/[\u061C\u200B\u200E\u200F\u2060-\u2064\u206A-\u206F\u00AD\u180E\u034F\uFFF9-\uFFFB\u{E0000}-\u{E00FF}]/gu, ''],
    // R23R31: the format/blank spoof chars the CSV guard strips
    // (U+2065, U+FFF0-FFF8, U+061D, U+0890/0891, U+08E2, U+180F,
    // shorthand/Egyptian format controls, Hangul/Khmer fillers,
    // Braille blank, object-replacement, variation selectors)
    // survived ICS text the same way.
    [/[\u2065\uFFF0-\uFFF8\u061D\u0890\u0891\u08E2\u180F\u{1BCA0}-\u{1BCA3}\u{13430}-\u{13447}\u115F\u1160\u17B4\u17B5\u2800\u3164\uFFA0\uFFFC\uFE00-\uFE0F\u{E0100}-\u{E01EF}]/gu, ''],
    // R23R35: Mongolian free variation selectors (U+180B-180D)
    // and musical format controls (U+1D173-1D17A) survived ICS
    // text — the CSV guard already strips the musical family.
    [/[\u180B-\u180D\u{1D173}-\u{1D17A}]/gu, ''],
    // R23R36: Arabic number signs (U+0600-0605), end-of-ayah
    // (U+06DD), Syriac abbreviation mark (U+070F) and Brahmi/
    // Egyptian format chars (U+110BD/U+110CD/U+13447) survived
    // ICS text the same way.
    // R23R37: Egyptian format gap U+13439–U+13446 (range above
    // now ends at U+13447) survived ICS text the same way.
    [/[\u0600-\u0605\u06DD\u070F\u{110BD}\u{110CD}]/gu, ''],
    // R23R44: Arabic signs U+0610–U+061A survived ICS text
    // (the CSV guard already strips them as formula prefixes).
    [/[\u0610-\u061A]/g, ''],
    // R23R45: Arabic math/verse signs U+0606–U+0608/U+060E/
    // U+060F survived ICS text the same way.
    [/[\u0606-\u0608\u060E\u060F]/g, ''],
    // R23R46: Arabic small marks U+0898–U+089F survived ICS
    // text the same way.
    [/[\u0898-\u089F]/g, ''],
    // R23R49: Arabic signs U+0609-060D/061B/061E/061F and
    // U+0892-0897 survived ICS text the same way.
    [/[\u0609-\u060D\u061B\u061E\u061F\u0892-\u0897]/g, ''],
    // R23R38: noncharacters (U+FDD0-FDEF, U+FFFE/U+FFFF)
    // survived ICS text.
    [/[\uFDD0-\uFDEF\uFFFE\uFFFF\uFFFD]/g, ''],
    // R23R38b U+FFFD too
    // R23R39: plane-end noncharacters (U+1FFFE/U+1FFFF/
    // U+2FFFE/U+10FFFF) survived ICS text.
    // R23R40: the remaining plane-end noncharacters
    // (U+3FFFE/U+4FFFE/U+5FFFF/U+FFFFE/U+FFFFF … every
    // plane) survived ICS text the same way.
    [/[\u{1FFFE}\u{1FFFF}\u{2FFFE}\u{2FFFF}\u{3FFFE}\u{3FFFF}\u{4FFFE}\u{4FFFF}\u{5FFFE}\u{5FFFF}\u{6FFFE}\u{6FFFF}\u{7FFFE}\u{7FFFF}\u{8FFFE}\u{8FFFF}\u{9FFFE}\u{9FFFF}\u{AFFFE}\u{AFFFF}\u{BFFFE}\u{BFFFF}\u{CFFFE}\u{CFFFF}\u{DFFFE}\u{DFFFF}\u{EFFFE}\u{EFFFF}\u{FFFFE}\u{FFFFF}\u{10FFFE}\u{10FFFF}]/gu, ''],
    // R23R50: Unicode spaces (NBSP/ogham/en/em/thin/hair/
    // narrow-NBSP/medium-math/ideographic) survived ICS text
    // as blank spoofing — fold to a plain space.
    [/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' '],
    // R23R52: private-use glyphs (U+E000-F8FF and the
    // supplementary planes) survived ICS text as blank/
    // icon-font spoofing.
    [/[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/gu, ''],
    // R23R53: unassigned codepoints (U+0378/0385/0530/0556/
    // 058B/05EB), the supplementary variation-selector
    // remainder (U+E01F0) and plane replacement chars
    // (U+1FFFD/U+EFFFD) survived ICS text as blank spoofing.
    [/[\u0378\u0385\u0530\u0556\u058B\u05EB\u{E01F0}\u{1FFFD}\u{2FFFD}\u{3FFFD}\u{4FFFD}\u{5FFFD}\u{6FFFD}\u{7FFFD}\u{8FFFD}\u{9FFFD}\u{AFFFD}\u{BFFFD}\u{CFFFD}\u{DFFFD}\u{EFFFD}]/gu, ''],
    // R23R54: unassigned codepoints (U+0379–0383/038B/038D/
    // 03A2/0557/0558/058C/0590) survived ICS text as blank
    // spoofing.
    [/[\u0379-\u0383\u038B\u038D\u03A2\u0557\u0558\u058C\u0590]/g, ''],
    // R23R55: unassigned codepoints (U+05EC-05EE/05F5-05FF,
    // U+1C89-1C8F, U+2FE0-2FEF, U+31EF, U+A7CB-A7CF)
    // survived ICS text as blank spoofing.
    [/[\u05EC-\u05EE\u05F5-\u05FF\u1C89-\u1C8F\u2FE0-\u2FEF\u31EF\uA7CB-\uA7CF]/g, ''],
    // R23R56: unassigned codepoints (U+05C8-05CF, U+070E,
    // U+074B-074C, U+07B2-07BF, U+07FB-07FC, U+082E-082F,
    // U+083F, U+085C-085D, U+085F, U+086B-086F) survived
    // ICS text as blank spoofing.
    [/[\u05C8-\u05CF\u070E\u074B\u074C\u07B2-\u07BF\u07FB\u07FC\u082E\u082F\u083F\u085C\u085D\u085F\u086B-\u086F]/g, ''],
    // R23R57: unassigned codepoints (U+088F, U+0984,
    // U+098D-098E, U+0991-0992, U+09A9, U+09B1,
    // U+09B3-09B5, U+09BA-09BB, U+09C5-09C6, U+09C9-09CA,
    // U+09CF-09D6, U+09D8-09DB, U+09DE, U+09E4-09E5,
    // U+09FF-0A00) survived ICS text as blank spoofing.
    [/[\u088F\u0984\u098D\u098E\u0991\u0992\u09A9\u09B1\u09B3-\u09B5\u09BA\u09BB\u09C5\u09C6\u09C9\u09CA\u09CF-\u09D6\u09D8-\u09DB\u09DE\u09E4\u09E5\u09FF\u0A00]/g, ''],
    // R23R58: Gurmukhi unassigned codepoints (U+0A04,
    // U+0A0B-0A0E, U+0A11-0A12, U+0A29, U+0A31, U+0A34,
    // U+0A37, U+0A3A-0A3B, U+0A3D, U+0A43-0A46,
    // U+0A49-0A4A, U+0A4E-0A50, U+0A52-0A58, U+0A5D,
    // U+0A5F) survived ICS text as blank spoofing.
    [/[\u0A04\u0A0B-\u0A0E\u0A11\u0A12\u0A29\u0A31\u0A34\u0A37\u0A3A\u0A3B\u0A3D\u0A43-\u0A46\u0A49\u0A4A\u0A4E-\u0A50\u0A52-\u0A58\u0A5D\u0A5F]/g, ''],
    // R23R59: Gujarati unassigned codepoints (U+0A80,
    // U+0A84, U+0A8E, U+0A92, U+0AA9, U+0AB1, U+0AB4,
    // U+0ABA-0ABB, U+0AC6, U+0ACA, U+0ACE-0ACF,
    // U+0AD1-0ADF, U+0AE4-0AE5, U+0AF2-0AF8) survived
    // ICS text as blank spoofing.
    [/[\u0A80\u0A84\u0A8E\u0A92\u0AA9\u0AB1\u0AB4\u0ABA\u0ABB\u0AC6\u0ACA\u0ACE\u0ACF\u0AD1-\u0ADF\u0AE4\u0AE5\u0AF2-\u0AF8]/g, ''],
    // R23R60: Oriya unassigned codepoints (U+0B00, U+0B04,
    // U+0B0D-0B0E, U+0B11-0B12, U+0B29, U+0B31, U+0B34,
    // U+0B3A-0B3B, U+0B45-0B46, U+0B49-0B4A, U+0B4E-0B54,
    // U+0B58-0B5B, U+0B5E, U+0B64-0B65, U+0B78-0B7F)
    // survived ICS text as blank spoofing.
    [/[\u0B00\u0B04\u0B0D\u0B0E\u0B11\u0B12\u0B29\u0B31\u0B34\u0B3A\u0B3B\u0B45\u0B46\u0B49\u0B4A\u0B4E-\u0B54\u0B58-\u0B5B\u0B5E\u0B64\u0B65\u0B78-\u0B7F]/g, ''],
    // R23R61: Tamil unassigned codepoints (U+0B80-0B81,
    // U+0B84, U+0B8B-0B8D, U+0B91, U+0B96-0B98, U+0B9B,
    // U+0B9D, U+0BA0-0BA2, U+0BA5-0BA7, U+0BAB-0BAD,
    // U+0BBA-0BBD, U+0BC3-0BC5, U+0BC9, U+0BCE-0BCF,
    // U+0BD1-0BD6, U+0BD8-0BE5, U+0BFB-0BFF) survived
    // ICS text as blank spoofing.
    [/[\u0B80\u0B81\u0B84\u0B8B-\u0B8D\u0B91\u0B96-\u0B98\u0B9B\u0B9D\u0BA0-\u0BA2\u0BA5-\u0BA7\u0BAB-\u0BAD\u0BBA-\u0BBD\u0BC3-\u0BC5\u0BC9\u0BCE\u0BCF\u0BD1-\u0BD6\u0BD8-\u0BE5\u0BFB-\u0BFF]/g, ''],
    // R23R62: Telugu unassigned codepoints (U+0C0D, U+0C11,
    // U+0C29, U+0C3A-0C3B, U+0C45, U+0C49, U+0C4E-0C54,
    // U+0C57, U+0C5B-0C5C, U+0C5E-0C5F, U+0C64-0C65,
    // U+0C70-0C76) survived ICS text as blank spoofing.
    [/[\u0C0D\u0C11\u0C29\u0C3A\u0C3B\u0C45\u0C49\u0C4E-\u0C54\u0C57\u0C5B\u0C5C\u0C5E\u0C5F\u0C64\u0C65\u0C70-\u0C76]/g, ''],
    // R23R63: Kannada unassigned codepoints (U+0C8D,
    // U+0C91, U+0CA9, U+0CB4, U+0CBA-0CBB, U+0CC5,
    // U+0CC9, U+0CCE-0CD4, U+0CD7-0CDC, U+0CDF,
    // U+0CE4-0CE5, U+0CF0, U+0CF4-0CFF) survived ICS
    // text as blank spoofing.
    [/[\u0C8D\u0C91\u0CA9\u0CB4\u0CBA\u0CBB\u0CC5\u0CC9\u0CCE-\u0CD4\u0CD7-\u0CDC\u0CDF\u0CE4\u0CE5\u0CF0\u0CF4-\u0CFF]/g, ''],
    // R23R64: Malayalam unassigned codepoints (U+0D0D,
    // U+0D11, U+0D45, U+0D49, U+0D50-0D53, U+0D64-0D65)
    // survived ICS text as blank spoofing.
    [/[\u0D0D\u0D11\u0D45\u0D49\u0D50-\u0D53\u0D64\u0D65]/g, ''],
    // R23R65: Thai unassigned codepoints (U+0E00,
    // U+0E3B-0E3E, U+0E5C-0E7F) survived ICS text as
    // blank spoofing.
    [/[\u0E00\u0E3B-\u0E3E\u0E5C-\u0E7F]/g, ''],
    // R23R66: Lao unassigned codepoints (U+0E80, U+0E83,
    // U+0E85, U+0E8B, U+0EA4, U+0EA6, U+0EBE-0EBF,
    // U+0EC5, U+0EC7, U+0ECF, U+0EDA-0EDB, U+0EE0-0EFF)
    // survived ICS text as blank spoofing.
    [/[\u0E80\u0E83\u0E85\u0E8B\u0EA4\u0EA6\u0EBE\u0EBF\u0EC5\u0EC7\u0ECF\u0EDA\u0EDB\u0EE0-\u0EFF]/g, ''],
    // R23R67: Tibetan unassigned codepoints (U+0F48,
    // U+0F6D-0F70, U+0F98, U+0FBD, U+0FCD, U+0FDB-0FFF)
    // survived as blank spoofing.
    [/[\u0F48\u0F6D-\u0F70\u0F98\u0FBD\u0FCD\u0FDB-\u0FFF]/g, ''],
    // R23R68: Georgian unassigned codepoints (U+10C6,
    // U+10C8-10CC, U+10CE/10CF) survived as blank
    // spoofing.
    [/[\u10C6\u10C8-\u10CC\u10CE\u10CF]/g, ''],
    // R23R69: Ethiopic unassigned codepoints (U+1249,
    // U+124E/124F, U+1257, U+1259, U+125E/125F, U+1289,
    // U+128E/128F, U+12B1, U+12B6/12B7, U+12BF, U+12C1,
    // U+12C6/12C7, U+12D7, U+1311, U+1316/1317,
    // U+135B/135C, U+137D-137F) survived as blank
    // spoofing.
    [/[\u1249\u124E\u124F\u1257\u1259\u125E\u125F\u1289\u128E\u128F\u12B1\u12B6\u12B7\u12BF\u12C1\u12C6\u12C7\u12D7\u1311\u1316\u1317\u135B\u135C\u137D-\u137F]/g, ''],
    // R23R70: Ethiopic Supplement/Cherokee/Ogham/Runic
    // unassigned codepoints (U+139A-139F, U+13F6/13F7/
    // 13FE/13FF, U+169D-169F, U+16F9-16FF) survived as
    // blank spoofing.
    [/[\u139A-\u139F\u13F6\u13F7\u13FE\u13FF\u169D-\u169F\u16F9-\u16FF]/g, ''],
    // R23R71: Tagalog/Hanunoo/Buhid/Tagbanwa/Limbu/
    // Buginese/Balinese/Lepcha unassigned codepoints
    // (U+1716-171E, U+1737-173F, U+1754-175F, U+176D,
    // U+1771, U+1774-177F, U+19DB-19DD, U+1A1C/1A1D,
    // U+1B4D, U+1C38-1C3A) survived as blank spoofing.
    [/[\u1716-\u171E\u1737-\u173F\u1754-\u175F\u176D\u1771\u1774-\u177F\u19DB-\u19DD\u1A1C\u1A1D\u1B4D\u1C38-\u1C3A]/g, ''],
    // R23R72: Cyrillic-ext-B/Greek-ext unassigned
    // codepoints (U+1CBB/1CBC, U+1CC8-1CCF,
    // U+1CFB-1CFF, U+1F16/1F17/1F1E/1F1F/1F46/1F47/
    // 1F4E/1F4F/1F58/1F5A/1F5C/1F5E/1F7E/1F7F/1FB5/
    // 1FC5/1FD4/1FD5/1FDC/1FF0/1FF1/1FF5/1FFF)
    // survived as blank spoofing.
    [/[\u1CBB\u1CBC\u1CC8-\u1CCF\u1CFB-\u1CFF\u1F16\u1F17\u1F1E\u1F1F\u1F46\u1F47\u1F4E\u1F4F\u1F58\u1F5A\u1F5C\u1F5E\u1F7E\u1F7F\u1FB5\u1FC5\u1FD4\u1FD5\u1FDC\u1FF0\u1FF1\u1FF5\u1FFF]/g, ''],
    // R23R73: superscript/currency/letterlike/control-
    // picture unassigned codepoints (U+2072/2073,
    // U+208F, U+209D–209F, U+20C1–20CF, U+20F1–20FF,
    // U+218C–218F, U+2427–243F, U+244B–245F) survived
    // ICS text as blank spoofing.
    [/[\u2072\u2073\u208F\u209D-\u209F\u20C1-\u20CF\u20F1-\u20FF\u218C-\u218F\u2427-\u243F\u244B-\u245F]/g, ''],
    // R23R74: misc-symbol/Coptic/supplemental-
    // punctuation/Kangxi unassigned codepoints
    // (U+2B74/2B75, U+2CF4–2CF8, U+2D26, U+2D28–2D2C,
    // U+2D2E/2D2F, U+2D68–2D6E, U+2D71–2D7E,
    // U+2D97–2D9F, U+2DA7, U+2DAF, U+2DB7, U+2DBF,
    // U+2DC7, U+2DCF, U+2DD7, U+2DDF, U+2E5E–2E7F,
    // U+2E9A, U+2EF4–2EFF, U+2FD6–2FDF) survived ICS
    // text as blank spoofing.
    [/[\u2B74\u2B75\u2CF4-\u2CF8\u2D26\u2D28-\u2D2C\u2D2E\u2D2F\u2D68-\u2D6E\u2D71-\u2D7E\u2D97-\u2D9F\u2DA7\u2DAF\u2DB7\u2DBF\u2DC7\u2DCF\u2DD7\u2DDF\u2E5E-\u2E7F\u2E9A\u2EF4-\u2EFF\u2FD6-\u2FDF]/g, ''],
    // R23R75: misc-symbol/Ideographic-description/
    // Hiragana/Bopomofo/Hangul-compat/CJK-strokes/
    // enclosed-CJK unassigned codepoints (U+2B96,
    // U+2FFC–2FFF, U+3040, U+3097/3098, U+3100–3104,
    // U+3130, U+318F, U+31E4–31EE, U+321F) survived
    // ICS text as blank spoofing.
    [/[\u2B96\u2FFC-\u2FFF\u3040\u3097\u3098\u3100-\u3104\u3130\u318F\u31E4-\u31EE\u321F]/g, ''],
    // R23R76: Yi/Lisu/Vai/Bamum unassigned codepoints
    // (U+A48D–A48F, U+A4C7–A4CF, U+A62C–A63F,
    // U+A6F8–A6FF) survived as blank spoofing.
    [/[\uA48D-\uA48F\uA4C7-\uA4CF\uA62C-\uA63F\uA6F8-\uA6FF]/g, ''],
    // R23R77: Tangut/Nushu/Khitan-block unassigned
    // codepoints (U+16FD0–16FDF, U+16FE5–16FEF,
    // U+16FF2–16FFF) survived as blank spoofing.
    [/[\u{16FD0}-\u{16FDF}\u{16FE5}-\u{16FEF}\u{16FF2}-\u{16FFF}]/gu, ''],
    // R23R78: Duployan/shorthand-block unassigned
    // codepoints (U+1BC9A–1BC9B, U+1BCA4–1BCAF,
    // U+1BFF0–1BFFF) survived as blank spoofing;
    // assigned U+1BC9C–1BC9F stay.
    [/[\u{1BC9A}\u{1BC9B}\u{1BCA4}-\u{1BCAF}\u{1BFF0}-\u{1BFFF}]/gu, ''],
    // R23R79: Latin-Extended-G-block unassigned tail
    // (U+1DFF0–1DFFF) survived as blank spoofing;
    // assigned U+1DF00–1DF2A and U+1E000 stay.
    [/[\u{1DFF0}-\u{1DFFF}]/gu, ''],
    // R23R80: Cyrillic Extended-D checked — assigned
    // U+1E030–1E06D stay; unassigned tail
    // U+1E06E–1E06F survived as blank spoofing.
    [/[\u{1E06E}\u{1E06F}]/gu, ''],
    // R23R81: Nag Mundari checked — assigned
    // U+1E4D0–1E4F9 stay; unassigned tail
    // U+1E4FA–1E4FF survived as blank spoofing.
    [/[\u{1E4FA}-\u{1E4FF}]/gu, ''],
    // R23R82: Ethiopic Extended-B checked — assigned
    // U+1E7E0–1E7FE stay; unassigned gaps U+1E7E7,
    // U+1E7EC, U+1E7EF, U+1E7FF survived as blank
    // spoofing.
    [/[\u{1E7E7}\u{1E7EC}\u{1E7EF}\u{1E7FF}]/gu, ''],
    // R23R83: Mende Kikakui checked — assigned
    // U+1E800–1E8C4 + U+1E8C7–1E8D6 stay; unassigned
    // U+1E8C5, U+1E8C6, U+1E8D7–1E8FF survived as
    // blank spoofing.
    [/[\u{1E8C5}\u{1E8C6}\u{1E8D7}-\u{1E8FF}]/gu, ''],
    // R23R84: Adlam checked — assigned U+1E900–1E94B +
    // U+1E950–1E959 + U+1E95E–1E95F stay; unassigned
    // U+1E94C–1E94F, U+1E95A–1E95D survived as blank
    // spoofing.
    [/[\u{1E94C}-\u{1E94F}\u{1E95A}-\u{1E95D}]/gu, ''],
    // R23R85: U+1E960–1E9FF checked — wholly
    // unassigned after Adlam; survived as blank
    // spoofing.
    [/[\u{1E960}-\u{1E9FF}]/gu, ''],
    // R23R86: U+1EA00–1EBFF checked — wholly
    // unassigned after the U+1E960–1E9FF tail;
    // survived as blank spoofing.
    [/[\u{1EA00}-\u{1EBFF}]/gu, ''],
    // R23R87: U+1EC00-1EC70 checked - unassigned head
    // before Indic Siyaq (assigned U+1EC71+ stays);
    // survived as blank spoofing.
    [/[\u{1EC00}-\u{1EC70}]/gu, ''],
    // R23R88: U+1ECB5-1ED00 checked - unassigned tail
    // after Indic Siyaq (assigned U+1EC71-1ECB4 and
    // Ottoman Siyaq U+1ED01+ stay); blank spoofing.
    [/[\u{1ECB5}-\u{1ED00}]/gu, ''],
    // R23R89: U+1ED3E-1EDFF checked - unassigned tail
    // after Ottoman Siyaq (assigned U+1ED01-1ED3D and
    // Arabic Mathematical U+1EE00+ stay); blank spoofing.
    [/[\u{1ED3E}-\u{1EDFF}]/gu, ''],
    // R23R90: unassigned gaps inside Arabic Mathematical
    // U+1EE00-1EFFF checked (assigned letters incl.
    // U+1EE00/U+1EEF0-1EEF1 stay); blank spoofing.
    [/[\u{1EE04}\u{1EE20}\u{1EE23}\u{1EE25}-\u{1EE26}\u{1EE28}\u{1EE33}\u{1EE38}\u{1EE3A}\u{1EE3C}-\u{1EE41}\u{1EE43}-\u{1EE46}\u{1EE48}\u{1EE4A}\u{1EE4C}\u{1EE50}\u{1EE53}\u{1EE55}-\u{1EE56}\u{1EE58}\u{1EE5A}\u{1EE5C}\u{1EE5E}\u{1EE60}\u{1EE63}\u{1EE65}-\u{1EE66}\u{1EE6B}\u{1EE73}\u{1EE78}\u{1EE7D}\u{1EE7F}\u{1EE8A}\u{1EE9C}-\u{1EEA0}\u{1EEA4}\u{1EEAA}\u{1EEBC}-\u{1EEEF}\u{1EEF2}-\u{1EFFF}]/gu, ''],
    // R23R91: Mahjong gap U+1F02C-1F02F and Domino
    // tail gap U+1F094-1F09F checked — unassigned
    // after Arabic Mathematical (assigned U+1F02B/
    // U+1F030/U+1F093/U+1F0A0 stay); blank spoofing.
    [/[\u{1F02C}-\u{1F02F}\u{1F094}-\u{1F09F}]/gu, ''],
    // R23R92: playing-card gaps U+1F0AF-1F0B0, U+1F0C0,
    // U+1F0D0 and tail U+1F0F6-1F0FF checked — unassigned
    // (assigned U+1F0AE/U+1F0B1/U+1F0BF/U+1F0C1/U+1F0F5/
    // U+1F100 stay); blank spoofing.
    [/[\u{1F0AF}-\u{1F0B0}\u{1F0C0}\u{1F0D0}\u{1F0F6}-\u{1F0FF}]/gu, ''],
    // R23R93: Enclosed Alphanumeric Supplement
    // unassigned tail U+1F1AE-1F1E5 (before regional
    // indicators) survived as blank spoofing
    // (assigned U+1F1AD/U+1F1E6 stay).
    [/[\u{1F1AE}-\u{1F1E5}]/gu, ''],
    // R23R94: Enclosed Ideographic Supplement
    // unassigned tail U+1F252-1F2FF survived as
    // blank spoofing (assigned U+1F250/U+1F251/
    // U+1F300 stay).
    [/[\u{1F252}-\u{1F2FF}]/gu, ''],
    // R23R95: Transport/Map unassigned gaps
    // U+1F6D9-1F6DB, U+1F6ED-1F6EF, U+1F6FD-1F6FF
    // survived as blank spoofing (assigned
    // U+1F6D8/U+1F6DC/U+1F6EC/U+1F6F0/U+1F6FC/
    // U+1F700 stay).
    [/[\u{1F6D9}-\u{1F6DB}\u{1F6ED}-\u{1F6EF}\u{1F6FD}-\u{1F6FF}]/gu, ''],
    // R23R96: Alchemical/Geometric unassigned gaps
    // U+1F777-1F77A, U+1F7DA-1F7DF, U+1F7EC-1F7EF,
    // U+1F7F1-1F7FF survived as blank spoofing
    // (assigned U+1F776/U+1F77B/U+1F7D9/U+1F7E0/
    // U+1F7EB/U+1F7F0/U+1F800 stay).
    [/[\u{1F777}-\u{1F77A}\u{1F7DA}-\u{1F7DF}\u{1F7EC}-\u{1F7EF}\u{1F7F1}-\u{1F7FF}]/gu, ''],
    // R23R97: Supplemental Arrows-C unassigned gaps
    // U+1F80C-1F80F, U+1F848-1F84F, U+1F85A-1F85F,
    // U+1F888-1F88F, U+1F8AE-1F8AF, U+1F8B2-1F8FF
    // survived as blank spoofing (assigned
    // U+1F800/U+1F80B/U+1F810/U+1F847/U+1F859/
    // U+1F887/U+1F8AD/U+1F8B1 stay).
    [/[\u{1F80C}-\u{1F80F}\u{1F848}-\u{1F84F}\u{1F85A}-\u{1F85F}\u{1F888}-\u{1F88F}\u{1F8AE}-\u{1F8AF}\u{1F8B2}-\u{1F8FF}]/gu, ''],
    // R23R98: Supplemental Symbols-B unassigned gaps
    // U+1FA58-1FA5F, U+1FA6E-1FA6F, U+1FA7D-1FA7F,
    // U+1FA8B-1FA8D, U+1FAC7, U+1FAC9-1FACC,
    // U+1FADD-1FADE, U+1FAEB-1FAEE, U+1FAF9-1FAFF
    // survived as blank spoofing (assigned
    // U+1FA57/U+1FA60/U+1FA6D/U+1FA7C/U+1FA8A/
    // U+1FA8E/U+1FAC6/U+1FAC8/U+1FACD/U+1FADC/
    // U+1FADF/U+1FAEA/U+1FAEF/U+1FAF8 stay).
    [/[\u{1FA58}-\u{1FA5F}\u{1FA6E}-\u{1FA6F}\u{1FA7D}-\u{1FA7F}\u{1FA8B}-\u{1FA8D}\u{1FAC7}\u{1FAC9}-\u{1FACC}\u{1FADD}-\u{1FADE}\u{1FAEB}-\u{1FAEE}\u{1FAF9}-\u{1FAFF}]/gu, ''],
    // R23R99: Symbols for Legacy Computing unassigned
    // gaps U+1FB93, U+1FBFB-1FBFF survived as blank
    // spoofing (assigned U+1FB00/U+1FB92/U+1FB94/
    // U+1FBF9/U+1FBFA stay).
    [/[\u{1FB93}\u{1FBFB}-\u{1FBFF}]/gu, ''],
    // R23R100: unassigned tail after Symbols for Legacy
    // Computing U+1FC00-U+1FFFD survived as blank
    // spoofing (assigned U+1FBFA stays).
    [/[\u{1FC00}-\u{1FFFD}]/gu, ''],
    // R23R101: unassigned gap after CJK Ext B
    // U+2A6E0-U+2A6FF survived as blank spoofing
    // (assigned U+2A6DF/U+2A700 stay).
    [/[\u{2A6E0}-\u{2A6FF}]/gu, ''],
    // R23R102: unassigned tail after CJK Ext C
    // U+2B73A-U+2B73F survived as blank spoofing
    // (assigned U+2B739/U+2B740 stay).
    [/[\u{2B73A}-\u{2B73F}]/gu, ''],
    // R23R103: unassigned gap after CJK Ext D
    // U+2B81E-U+2B81F survived as blank spoofing
    // (assigned U+2B81D/U+2B820 stay).
    [/[\u{2B81E}-\u{2B81F}]/gu, ''],
    // R23R104: unassigned gap after CJK Ext E
    // U+2CEA2-U+2CEAF survived as blank spoofing
    // (assigned U+2CEA1/U+2CEB0 stay).
    [/[\u{2CEA2}-\u{2CEAF}]/gu, ''],
    // R23R105: unassigned gap after CJK Ext F
    // U+2EBE1-U+2EBEF survived as blank spoofing
    // (assigned U+2EBE0/U+2EBF0 stay).
    [/[\u{2EBE1}-\u{2EBEF}]/gu, ''],
    // R23R106: unassigned gap after CJK Ext G
    // U+3134B-U+3134F survived as blank spoofing
    // (assigned U+3134A/U+31350 stay).
    [/[\u{3134B}-\u{3134F}]/gu, ''],
    // R23R107: unassigned gap after CJK Ext I
    // U+2EE5E-U+2F7FF survived as blank spoofing
    // (assigned U+2EE5D/U+2F800 stay).
    [/[\u{2EE5E}-\u{2F7FF}]/gu, ''],
    // R23R108: unassigned gap after CJK Ext J
    // U+3347A-U+3FFFC survived as blank spoofing
    // (assigned U+33479 stays).
    [/[\u{3347A}-\u{3FFFC}]/gu, ''],
    // R23R109: unassigned planes 4-13
    // U+40000-U+DFFFC survived as blank spoofing
    // (assigned U+33479 stays).
    [/[\u{40000}-\u{DFFFC}]/gu, ''],
    // R23R110: unassigned plane-14 tail
    // U+E01F1-U+EFFFC survived as blank spoofing
    // (tag/variation-selector chars already stripped).
    [/[\u{E01F1}-\u{EFFFC}]/gu, ''],
    // R23R111: Sinhala unassigned codepoints
    // (U+0D80, U+0D84, U+0D97-0D99, U+0DB2, U+0DBC,
    // U+0DBE-0DBF, U+0DC7-0DC9, U+0DCB-0DCE, U+0DD5,
    // U+0DD7, U+0DE0-0DE5, U+0DF0-0DF1, U+0DF5-0DFF
    // — skipped between the Malayalam and Thai
    // sweeps) survived as blank spoofing (assigned
    // U+0D81/U+0D85/U+0D9A/U+0DCA/U+0DD6/U+0DE6/
    // U+0DF2 stay).
    [/[\u0D80\u0D84\u0D97-\u0D99\u0DB2\u0DBC\u0DBE\u0DBF\u0DC7-\u0DC9\u0DCB-\u0DCE\u0DD5\u0DD7\u0DE0-\u0DE5\u0DF0\u0DF1\u0DF5-\u0DFF]/g, ''],
    // R23R112: Gurmukhi unassigned codepoints
    // (U+0A60-0A65, U+0A77-0A7F — earliest surviving
    // BMP Cn family) survived as blank spoofing
    // (assigned U+0A59/U+0A66/U+0A72/U+0A76 stay).
    [/[\u0A60-\u0A65\u0A77-\u0A7F]/g, ''],
    // R23R113: Khmer unassigned codepoints
    // (U+17DE-17DF, U+17EA-17EF, U+17FA-17FF — next
    // BMP Cn family) survived as blank spoofing
    // (assigned U+17DD/U+17E0/U+17E9/U+17F0/U+17F9 stay).
    [/[\u17DE\u17DF\u17EA-\u17EF\u17FA-\u17FF]/g, ''],
    // R23R114: Mongolian unassigned codepoints
    // (U+181A-181F, U+1879-187F, U+18AB-18AF,
    // U+18F6-18FF — next BMP Cn family after Khmer)
    // survived as blank spoofing (assigned
    // U+1819/U+1820/U+1878/U+1880/U+18AA/U+18B0/
    // U+18F5 stay).
    [/[\u181A-\u181F\u1879-\u187F\u18AB-\u18AF\u18F6-\u18FF]/g, ''],
    // R23R115: Limbu unassigned codepoints (U+191F,
    // U+192C-192F, U+193C-193F, U+1941-1943 — next
    // BMP Cn family after Mongolian) survived as
    // blank spoofing (assigned U+191E/U+1920/U+192B/
    // U+1930/U+193B/U+1940/U+1944/U+194F stay).
    [/[\u191F\u192C-\u192F\u193C-\u193F\u1941-\u1943]/g, ''],
    // R23R116: Tai Le unassigned codepoints
    // (U+196E-196F, U+1975-197F — next BMP Cn family
    // after Limbu) survived as blank spoofing
    // (assigned U+196D/U+1970/U+1974 stay).
    [/[\u196E\u196F\u1975-\u197F]/g, ''],
    // R23R117: New Tai Lue unassigned codepoints
    // (U+19AC-19AF, U+19CA-19CF, U+19DB-19DD — next
    // BMP Cn family after Tai Le) survived as blank
    // spoofing (assigned U+19AB/U+19B0/U+19C9/U+19D0/
    // U+19DA/U+19DE stay).
    [/[\u19AC-\u19AF\u19CA-\u19CF\u19DB-\u19DD]/g, ''],
    // R23R118 probe: Buginese gaps U+1A1C-1A1D (next
    // BMP Cn family after New Tai Lue) already stripped
    // above (assigned U+1A1B/U+1A1E/U+1A1F stay); next
    // ICS family is Tai Tham Cn gaps (U+1A5F,
    // U+1A7D-1A7E, U+1A8A-1A8F, U+1A9A-1A9F,
    // U+1AAE-1AAF).
    // R23R119: Tai Tham unassigned codepoints
    // (U+1A5F, U+1A7D-1A7E, U+1A8A-1A8F — next BMP
    // Cn family after Buginese) survived as blank
    // spoofing (assigned U+1A5E/U+1A60/U+1A7C/
    // U+1A7F/U+1A89/U+1A90 stay); next ICS family
    // is remaining Tai Tham gaps (U+1A9A-1A9F,
    // U+1AAE-1AAF).
    // R23R120: remaining Tai Tham unassigned
    // codepoints (U+1A9A-1A9F, U+1AAE-1AAF) survived
    // as blank spoofing (assigned U+1A99/U+1AA0/
    // U+1AAD stay); next ICS family is Combining
    // Diacritical Marks Extended gap U+1ACF-1AFF.
    // R23R121: Combining Diacritical Marks Extended
    // gap U+1ACF-1AFF survived as blank spoofing
    // (assigned U+1ACE and Tai Tham-gap U+1A9A stay/
    // stripped); next ICS family is Balinese gaps
    // U+1B4D-1B4F, U+1B7F.
    // R23R122: Balinese gaps U+1B4D-1B4F, U+1B7F
    // survived as blank spoofing (assigned
    // U+1B4C/U+1B7E stay); next ICS family is Batak
    // gaps U+1BF4-1BFB (Sundanese has none).
    // R23R123: Batak gaps U+1BF4-1BFB survived as
    // blank spoofing (assigned U+1BF3 stays); next
    // ICS family is Ol Chiki gaps U+1C7E-1C7F
    // (Lepcha U+1C38-1C3A already stripped).
    // R23R124: Ol Chiki gaps U+1C7E-1C7F survived as
    // blank spoofing (assigned U+1C7D stays); next
    // ICS family is Georgian Mtavruli gaps
    // U+1CBB-1CBC (Cyrillic Extended-C U+1C89-1C8F
    // already stripped).
    // R23R127: Syloti Nagri gaps U+A82D-A82F
    // survived as blank spoofing (scan-verified
    // Cn; assigned U+A82C/U+A830 stay); next
    // surviving ICS family is Common Indic
    // gaps U+A83A-A83F.
    // R23R128: Common Indic gaps U+A83A-A83F
    // survived as blank spoofing (scan-verified
    // Cn; assigned U+A839/U+A840 stay); next
    // surviving ICS family is Phags-pa gaps
    // U+A878-A87F.
    // R23R129: Phags-pa gaps U+A878-A87F
    // survived as blank spoofing (scan-verified
    // Cn; assigned U+A877/U+A880 stay).
    // R23R130: Saurashtra gaps U+A8C6-A8CD
    // survived as blank spoofing (scan-verified
    // Cn; assigned U+A8C5/U+A8CE stay).
    // R23R131: Saurashtra tail gaps U+A8DA-A8DF
    // survived as blank spoofing (scan-verified
    // Cn; assigned U+A8D9/U+A8E0 stay).
    // R23R132: Rejang gaps U+A954-A95E survived
    // as blank spoofing (scan-verified Cn;
    // assigned U+A953/U+A95F stay).
    // R23R134: Javanese gap U+A9CE survived
    // as blank spoofing (scan-verified Cn;
    // assigned U+A9CD/U+A9CF stay).
    // R23R135: Javanese tail U+A9DA-A9DF
    // survived as blank spoofing (assigned
    // U+A9D9/U+A9E0 stay).
    // R23R136: Myanmar gap U+A9FF survived
    // as blank spoofing (assigned
    // U+A9FE/U+AA00 stay).
    // R23R137: Cham gaps U+AA37-AA3F/
    // U+AA4E-AA4F/U+AA5A-AA5B survived as
    // blank spoofing (scan-verified Cn;
    // assigned U+AA36/U+AA40/U+AA4D/U+AA50/
    // U+AA59/U+AA5C stay).
    // R23R138: Tai Viet gaps U+AAC3-U+AADA
    // survived as blank spoofing (assigned
    // U+AAC2/U+AADB stay).
    // R23R139: Meetei Mayek Extensions gaps
    // U+AAF7-U+AAFF plus U+AB00 survived as
    // blank spoofing (assigned U+AAF6/U+AB01
    // stay).
    // R23R140: Ethiopic Extended-A gaps
    // U+AB07-AB08/AB0F-AB10/AB17-AB1F survived
    // as blank spoofing (assigned
    // U+AB06/AB09/AB0E/AB11/AB16/AB20 stay).
    // R23R141: Ethiopic Extended-A tail gaps
    // U+AB27/U+AB2F survived as blank spoofing
    // (assigned U+AB26/AB28/AB2E stay).
    // R23R142: Latin Extended-E gaps
    // U+AB6C-AB6F survived as blank spoofing
    // (AB30-AB6B all assigned, verified;
    // assigned U+AB30/AB6B/AB70 stay).
    // R23R143: Meetei Mayek gaps U+ABEE-ABEF
    // survived as blank spoofing (assigned
    // U+AB70/ABBF/ABED/ABF0 stay; next gaps
    // U+ABFA-ABFF after digits ABF0-ABF9).
    // R23R144: Meetei Mayek tail gaps
    // U+ABFA-ABFF survived as blank spoofing
    // (assigned U+ABF0/ABF9 stay).
    // R23R145: Hangul gaps U+D7A4-D7AF survived
    // as blank spoofing (assigned U+D7A3/D7B0 stay).
    // R23R146: Hangul tail gaps U+D7FC-D7FF
    // survived as blank spoofing (assigned
    // U+D7B0/D7CB/D7FB stay).
    // R23R133: Hangul Jamo Ext-A gaps
    // U+A97D-A97F survived as blank spoofing
    // (scan-verified Cn; assigned
    // U+A97C/U+A980 stay).
    // R23R126: Latin Extended-D unassigned
    // U+A7DD-A7F0 survived as blank spoofing
    // (scan-verified Cn in Unicode 17; assigned
    // U+A7DC/U+A7F1 stay); next surviving ICS
    // family is Syloti Nagri gaps U+A82D-A82F.
    // R23R125: Georgian Mtavruli gaps U+1CBB-1CBC
    // already stripped (R23R72); surviving kin was
    // Ol Chiki digit-block gaps U+1C4A-1C4C as blank
    // spoofing (assigned U+1C49/U+1CBA stay); next
    // surviving ICS family is U+A7DD-A7F0.
    [/[\u1A5F\u1A7D\u1A7E\u1A8A-\u1A8F\u1A9A-\u1A9F\u1AAE\u1AAF\u1ACF-\u1AFF\u1B4D-\u1B4F\u1B7F\u1BF4-\u1BFB\u1C4A-\u1C4C\u1C7E\u1C7F\uA7DD-\uA7F0\uA82D-\uA82F\uA83A-\uA83F\uA878-\uA87F\uA8C6-\uA8CD\uA8DA-\uA8DF\uA954-\uA95E\uA97D-\uA97F\uA9CE\uA9DA-\uA9DF\uA9FF\uAA37-\uAA3F\uAA4E\uAA4F\uAA5A\uAA5B\uAAC3-\uAADA\uAAF7-\uAB00\uAB07\uAB08\uAB0F\uAB10\uAB17-\uAB1F\uAB27\uAB2F\uAB6C-\uAB6F\uABEE\uABEF\uABFA-\uABFF\uD7A4-\uD7AF\uD7C7-\uD7CA\uD7FC-\uD7FF\uFA6E-\uFA6F\uFADA-\uFAFF\uFB07-\uFB12\uFB1D-\uFB1E\uFB37\uFB3D\uFB3F\uFB42\uFB45\uFBC3-\uFBD2\uFD90-\uFD91\uFDC8-\uFDCE\uFE1A-\uFE1F\uFE53\uFE67\uFE6C-\uFE6F\uFE75\uFEFD-\uFEFE\uFF00\uFFBF-\uFFC1\uFFC8\uFFC9\uFFD0\uFFD1\uFFD8\uFFD9\uFFDD-\uFFDF\uFFE7\uFFEF]/g, ''],
    [/[\u{1000C}\u{10027}\u{1003B}\u{1003E}\u{1004E}\u{1004F}\u{1005E}-\u{1007F}]/gu, ''],
    // R23R159 Linear B Cn gaps
    [/[\u{100FB}-\u{100FF}]/gu, ''],
    // R23R160 Cn gaps after Linear B ideograms (assigned U+100FA/U+10100 stay)
    [/[\u{10103}-\u{10106}\u{10134}-\u{10136}]/gu, ''],
    // R23R161 Aegean Cn gaps after U+100FF (assigned U+10102/U+10107/U+10133/U+10137 stay)
    [/[\u{1018F}\u{1019D}-\u{1019F}]/gu, ''],
    // R23R162 Aegean/Roman Cn gaps U+1018F/U+1019D-1019F (assigned U+1018E/U+10190/U+1019C/U+101A0 stay)
    [/[\u{101A1}-\u{101CF}]/gu, ''],
    // R23R163 Cn gap U+101A1-101CF (assigned U+101A0/U+101D0 stay; next CSV Tangut U+18A3F)
    [/[\u{101FE}-\u{1027F}]/gu, ''],
    // R23R164 Cn gap after Phaistos U+101FE-1027F (assigned U+101FD/U+10280 stay; next CSV Tangut U+18A58)
    [/\\/g, '\\\\'], [/\r\n|\r|\n|\u2028|\u2029|\u0085/g, '\\n'], [/,/g, '\\,'], [/;/g, '\\;'],
  ]);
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
  // R23R42: a cluster over the whole budget (base + long
  // combining stack, long ZWJ chain) folded to a physical line
  // over the 75-octet limit — split such clusters by code point
  // (unfolding still reproduces the logical line exactly).
  const units: string[] = [];
  for (const cluster of clusters) {
    if (utf8Encoder.encode(cluster).length <= 74) { units.push(cluster); continue; }
    let piece = '';
    for (const ch of cluster) {
      if (piece && utf8Encoder.encode(piece + ch).length > 74) {
        units.push(piece); piece = ch;
      } else piece += ch;
    }
    if (piece) units.push(piece);
  }
  for (const ch of units) {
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
  // R23R41: miscellaneous-math prefixes (U+27C0–U+27EF,
  // U+2980–U+29D8) hid the formula starter the same way
  // U+2A00–U+2AFF did.
  // R23R127: Ahom digits U+11730-11739 (next
  // digit family after Takri) hid a leading
  // formula starter; next CSV digit family is
  // Warang Citi U+118E0-118E9.
  // R23R128: Warang Citi digits U+118E0-118E9 (next
  // digit family after Ahom) hid a leading
  // formula starter; next CSV digit family is
  // Dives Akuru U+11950-11959.
  // R23R129: Dives Akuru digits U+11950-11959 (next
  // digit family after Warang Citi) hid a leading
  // formula starter.
  // R23R130: Bhaiksuki digits U+11C50-11C59 (next
  // digit family after Dives Akuru) hid a leading
  // formula starter.
  // R23R131: Masaram Gondi digits U+11D50-11D59
  // (next digit family after Bhaiksuki) hid a
  // leading formula starter.
  // R23R132: Gunjala Gondi digits U+11DA0-11DA9
  // (next digit family after Masaram Gondi) hid
  // a leading formula starter.
  // R23R134: Mro digits U+16A60-16A69 (next
  // digit family after Kawi) hid a leading
  // formula starter.
  // R23R135: Tangsa digits U+16AC0-16AC9 (next
  // digit family after Mro) hid a leading
  // formula starter.
  // R23R136: Pahaw Hmong digits U+16B50-16B59
  // (next digit family after Tangsa) hid a
  // leading formula starter.
  // R23R137: Wancho digits U+1E2F0-1E2F9 and
  // Kaktovik numerals U+1D2C0-1D2D3 (next digit
  // families after Pahaw Hmong) hid a leading
  // formula starter.
  // R23R138: Hanifi Rohingya digits
  // U+10D30-10D39 (next digit family after
  // Wancho/Kaktovik) hid a leading formula
  // starter.
  // R23R139: Nag Mundari digits U+1E4F0-1E4F9
  // (next digit family after Hanifi Rohingya)
  // hid a leading formula starter.
  // R23R140: Nyiakeng Puachue Hmong digits
  // U+1E140-1E149 (next digit family after
  // Nag Mundari) hid a leading formula
  // starter.
  // R23R141: Tangut numerals/components
  // U+18800-18818 hid a leading formula starter.
  // R23R142: Tangut numerals/components
  // U+18819-18831 hid a leading formula starter.
  // R23R143: Tangut components U+18832-1884A
  // hid a leading formula starter.
  // R23R144: Tangut components U+1884B-18863
  // hid a leading formula starter.
  // R23R145: Tangut components U+18864-1887C
  // hid a leading formula starter.
  // R23R146: Tangut components U+1887D-18895
  // hid a leading formula starter.
  // R23R147: Tangut components U+18896-188AE
  // hid a leading formula starter; ICS Hangul
  // gaps U+D7C7-D7CA blank spoofing.
  // R23R164: Tangut components U+18A3F-18A57
  // hid a leading formula starter; ICS Cn gap
  // after Phaistos U+101FE-1027F blank spoofing
  // (next CSV Tangut U+18A58).
  // R23R163: Tangut components U+18A26-18A3E
  // hid a leading formula starter; ICS Cn gap
  // U+101A1-101CF blank spoofing
  // (next CSV Tangut U+18A3F).
  // R23R162: Tangut components U+18A0D-18A25
  // hid a leading formula starter; ICS Cn gaps
  // U+1018F/U+1019D-1019F blank spoofing
  // (next CSV Tangut U+18A26).
  // R23R161: Tangut components U+189F4-18A0C
  // hid a leading formula starter; ICS Aegean Cn
  // gaps U+10103-10106/U+10134-10136 blank spoofing
  // (next CSV Tangut U+18A0D, ICS Cn U+1018F).
  // R23R160: Tangut components U+189DB-189F3
  // hid a leading formula starter; ICS Cn gaps
  // U+100FB-100FF blank spoofing (next CSV Tangut
  // U+189F4, ICS Cn next after U+100FF).
  // R23R159: Tangut components U+189C2-189DA
  // hid a leading formula starter; ICS Cn gaps
  // after U+FFFF (Linear B U+1000C/U+10027/
  // U+1003B/U+1003E/U+1004E-1004F/U+1005E-1007F)
  // blank spoofing (next CSV Tangut U+189DB,
  // ICS Cn next after U+1007F).
  // R23R158: Tangut components U+189A9-189C1
  // hid a leading formula starter; ICS Cn gaps
  // after U+FFEF (U+FFF0-FFF8/U+FFFE/U+FFFF)
  // already stripped — probe held.
  // R23R157: Tangut components U+18990-189A8
  // hid a leading formula starter; ICS Cn gaps
  // U+FF00/U+FFBF-FFC1/U+FFC8-FFC9/U+FFD0-FFD1/
  // U+FFD8-FFD9/U+FFDD-FFDF/U+FFE7/U+FFEF blank
  // spoofing (next CSV Tangut U+189A9, ICS Cn
  // next after FFEF).
  // R23R156: Tangut components U+18977-1898F
  // hid a leading formula starter; ICS Cn gaps
  // U+FEFD-FEFE blank spoofing (next CSV Tangut
  // U+18990, ICS Cn next after FEFE).
  // R23R155: Tangut components U+1895E-18976
  // hid a leading formula starter; ICS Cn gaps
  // U+FE53/U+FE67/U+FE6C-FE6F/U+FE75 blank
  // spoofing (next CSV Tangut U+18977, ICS Cn
  // next after FE75).
  // R23R154: Tangut components U+18945-1895D
  // hid a leading formula starter; ICS Cn gaps
  // U+FE1A-FE1F blank spoofing (next CSV Tangut
  // U+1895E, ICS Cn next after FE1F).
  // R23R153: Tangut components U+1892C-18944
  // hid a leading formula starter; ICS Cn gaps
  // U+FD90-FD91/U+FDC8-FDCE blank spoofing (next
  // CSV Tangut U+18945, ICS Cn U+FE1A-FE1F).
  // R23R152: Tangut components U+18913-1892B
  // hid a leading formula starter; ICS Cn gaps
  // U+FBC3-FBD2 blank spoofing (next CSV Tangut
  // U+1892C).
  // R23R151: Tangut components U+188FA-18912
  // hid a leading formula starter; ICS Cn gaps
  // U+FB37/FB3D/FB3F/FB42/FB45 blank spoofing
  // (next CSV Tangut U+18913-1892B).
  // R23R150: Tangut components U+188E1-188F9
  // hid a leading formula starter; ICS presentation
  // gaps U+FB1D-FB1E blank spoofing (next CSV Tangut
  // U+188FA, ICS Cn FB37/FB3D/FB3F/FB42/FB45).
  // R23R149: Tangut components U+188C8-188E0
  // hid a leading formula starter; ICS Alphabetic-
  // presentation gaps U+FB07-FB12 blank spoofing
  // (next CSV Tangut U+188E1, ICS Cn FB1D-FB1E).
  // R23R148: Tangut components U+188AF-188C7
  // hid a leading formula starter; ICS CJK-compat
  // gaps U+FA6E-FA6F/U+FADA-FAFF blank spoofing
  // (next ICS Cn family FB07-FB12).
  // R23R133: Kawi digits U+11F50-11F59 (next
  // digit family after Gunjala Gondi) hid a
  // leading formula starter.
  // R23R126: Takri digits U+116C0-116C9 (next
  // digit family after Modi) hid a leading
  // formula starter; next CSV digit family is
  // Ahom U+11730-11739.
  // R23R125: Modi digits U+11650-11659 (next
  // digit family after Tirhuta) hid a leading
  // formula starter; next CSV digit family is
  // Takri U+116C0-116C9.
  // R23R124: Tirhuta digits U+114D0-114D9 (next
  // digit family after Newa) hid a leading
  // formula starter; next CSV digit family is
  // Modi U+11650-11659.
  // R23R123: Newa digits U+11450-11459 (next
  // digit family after Khudawadi) hid a leading
  // formula starter; next CSV digit family is
  // Tirhuta U+114D0-114D9.
  // R23R122: Khudawadi digits U+112F0-112F9 (next
  // digit family after Sharada) hid a leading
  // formula starter; next CSV digit family is
  // Newa U+11450-11459.
  // R23R121: Sharada digits U+111D0-111D9 (next
  // digit family after Chakma) hid a leading
  // formula starter; next CSV digit family is
  // Khudawadi U+112F0-112F9.
  // R23R120: Chakma digits U+11136-1113F
  // (next digit family after Sora Sompeng) hid a
  // leading formula starter; next CSV digit family
  // is Sharada U+111D0-111D9.
  // R23R119: Sora Sompeng digits U+110F0-110F9
  // (next digit family after Brahmi) hid a leading
  // formula starter; next CSV digit family is
  // Chakma U+11136-1113F.
  // R23R118: Brahmi digits U+11066-1106F (next
  // digit family after Osmanya) hid a leading
  // formula starter.
  // R23R117: Osmanya digits U+104A0-104A9 (next
  // digit family after Fullwidth) hid a leading
  // formula starter.
  // R23R116: Fullwidth digits U+FF10-FF19 (next
  // digit family after Meetei Mayek) hid a leading
  // formula starter.
  // R23R115: Meetei Mayek digits U+ABF0-ABF9 (next
  // digit script after Cham) hid a leading formula
  // starter.
  // R23R114: Cham digits U+AA50-AA59 (next digit
  // script after Myanmar Tai Laing) hid a leading
  // formula starter.
  // R23R113: Myanmar Tai Laing digits U+A9F0-A9F9
  // (next digit script after Javanese) hid a
  // leading formula starter.
  // R23R112: Javanese digits U+A9D0-A9D9 (next
  // digit script after Kayah Li) hid a leading
  // formula starter.
  // R23R111: Kayah Li digits U+A900-A909 (next
  // digit script after Saurashtra) hid a leading
  // formula starter.
  // R23R110: Saurashtra digits U+A8D0-A8D9 (next
  // digit script after Syloti Nagri) hid a leading
  // formula starter.
  // R23R109: Syloti Nagri digits U+A830-A839 (next
  // digit script after Vai) hid a leading formula
  // starter.
  // R23R108: Vai digits U+A620-A629 (next digit
  // script after Ol Chiki) hid a leading formula
  // starter.
  // R23R107: Ol Chiki digits U+1C50-1C59 (next digit
  // script after Lepcha) hid a leading formula
  // starter.
  // R23R106: Lepcha digits U+1C40-1C49 (next digit
  // script after Sundanese) hid a leading formula
  // starter.
  // R23R105: Sundanese digits U+1BB0-1BB9 (next digit
  // script after Balinese) hid a leading formula
  // starter.
  // R23R104: Balinese digits U+1B50-1B59 (next digit
  // script after Tai Tham) hid a leading formula
  // starter.
  // R23R103: Tai Tham digits U+1A80-1A89 (next digit
  // script after New Tai Lue) hid a leading formula
  // starter.
  // R23R102: New Tai Lue digits U+19D0-19D9 (next digit
  // script after Limbu) hid a leading formula starter.
  // R23R101: Limbu digits U+1946-194F (next digit
  // script after Mongolian) hid a leading formula starter.
  // R23R100: Mongolian digits U+1810-1819 (next digit
  // script after Khmer) hid a leading formula starter.
  // R23R99: Khmer digits U+17E0-17E9 (next digit
  // script after Myanmar) hid a leading formula
  // starter.
  // R23R98: Myanmar digits U+1040-1049 (next digit
  // script after Tibetan) hid a leading formula
  // starter.
  // R23R97: Tibetan digits U+0F20-0F29 (next digit
  // script after Lao) hid a leading formula
  // starter.
  // R23R96: Lao digits U+0ED0-0ED9 (next digit
  // script after Thai) hid a leading formula
  // starter.
  // R23R95: Thai digits U+0E50-0E59 (next digit
  // script after Malayalam) hid a leading formula
  // starter.
  // R23R94: Malayalam digits U+0D66-0D6F (next digit
  // script after Telugu/Kannada) hid a leading
  // formula starter.
  // R23R93: Telugu digits U+0C66-0C6F (next digit
  // script after Tamil) split the row unquoted /
  // hid a leading formula starter.
  // R23R92: Tamil digits U+0BE6-0BEF (next digit
  // script after Oriya) split the row unquoted /
  // hid a leading formula starter.
  // R23R91: Oriya digits U+0B66-0B6F (next digit
  // script after Devanagari) split the row unquoted /
  // hid a leading formula starter.
  // R23R31: fullwidth formula starters (＝＋－＠｜ — spreadsheet
  // parsers NFKC-fold them to = + - @ |), U+2212 minus and
  // U+FE66 small equals hid the formula from the guard.
  if (typeof value === 'string' && /^[\s\uFEFF\u200B-\u200F\u2060-\u2064\u206A-\u206F\uFFF9-\uFFFB\uFE00-\uFE0F\u00AD\u061C\u202A-\u202E\u2066-\u2069\u180E\u034F\u0085\u0000-\u001F\u007F-\u009F\u{1BCA0}-\u{1BCA3}\u{E0100}-\u{E01EF}\u{E0000}-\u{E00FF}\u061D\u0890\u0891\u08E2\u180B-\u180F\uFFF0-\uFFF8\u2065\u{1D173}-\u{1D17A}\u{13430}-\u{13447}\u115F\u1160\u17B4\u17B5\u2800\u3164\uFFA0\uFFFC\u0600-\u061A\u061E\u06DD\u070F\u{110BD}\u{110CD}\uFDD0-\uFDEF\uFFFE\uFFFF\uFFFD\uFE4D-\uFE4F\uFF3F\u203F\u2040\u2054\uFE33\uFE34\uFF65\u00B7\u0387\u16EB-\u16ED\u2027\u22C5\u30FB\uFF0E\uFF61\u2024\uFF0C\u3002\uFF3B\uFF3D\uFF5B\uFF5D\uFF08\uFF09\u27C0-\u27EF\u2980-\u2AFF\u2052-\u2059\u205B\u205C\uFF04\uFF06\uFF0A\uFF1C\uFF1E\uFF1F\uFF40\uFF5E\uFF5F\uFF60\u3001\u3008\u3009\u3010\u3011\uFF62\uFF63\u2022\u25E6\u2E00-\u2E7F\u2041\u2042\u2047-\u2051\u2031\u2038\u203D\u00A1-\u00A9\u00AB\u00AC\u00AE-\u00B1\u00B4\u00B6-\u00B8\u00BB\u00BF\u2010-\u2027\u2030-\u2040\u2045\u2046\u205A\u205D\u205E\uFE30-\uFE6F\u3003\u3008-\u301F\uFF01\uFF02\uFF03\uFF05\uFF07\uFF1A\uFF1B\uFF3E\u060C\u060D-\u060F\u061B\u061D\u061E\u061F\u055A-\u055F\u0589\u05C0\u05C3\u05C6\u05F3\u05F4\u0700-\u070D\u1360-\u1368\u1800-\u180A\u104A\u104B\u17D4-\u17D6\u169B\u169C\u037E\u066A-\u066D\u06DE\u06E9\u3004-\u3007\u3020\u3030\u3036\u303D\u0964\u0965\u0F08\u0F0D\u0E4F\u10FB\u1735\u1736\u1944\u1945\u1B5A-\u1B60\uA4FE\uA4FF\uA60D-\uA60F\uA673\uA874\uA875\uA8CE\uA8CF\uA8F8\uA92E\uA95F\uA9DE\uA9DF\uAA5C-\uAA5F\uAADE\uAADF\uAAF0\uAAF1\u0387\u0609\u060A\u06D4\u07F7-\u07F9\u0830-\u083E\u085E\u0970\u09FD\u0A76\u0AF0\u0C77\u0C84\u0DF4\u0E5A\u0E5B\u0F04-\u0F07\u0F09-\u0F0C\u0F0E-\u0F12\u0F14\u0F85\u0FD0-\u0FD4\u0FD9\u0FDA\u104C-\u104F\u166E\u17D8-\u17DA\u{10A50}\u{10A51}\u{11047}-\u{1104D}\u{11140}-\u{11143}\u{11238}-\u{1123E}\u{11660}-\u{1166C}\u{16A6E}\u{16A6F}\u{16AF0}-\u{16AF4}\u{16B44}\u{16B45}\u{1BC9C}-\u{1BC9F}\u{1DA87}-\u{1DA8B}\u{1E14F}\u{1E2FF}\uA6F2-\uA6F7\uABEB\u058A\u05BE\u0F3A-\u0F3D\u1400\u1A1E\u1A1F\u1AA0-\u1AA6\u1AA8-\u1AAD\u1B4E\u1B4F\u1B7D-\u1B7F\u1BFC-\u1BFF\u1C3B-\u1C3F\u1C7E\u1C7F\u1CC0-\u1CC7\u1CD3\u1CD0-\u1CD5\u1CE1-\u1CE8\u1CF4\u1CF8\u1DFD\uA69E\uA69F\u1D2C\uA788\uA7F8\u1C7D\u0D79\u0981-\u0983\u09BC\u09BE\u09BF-\u09C4\u09C7\u09C8\u09CB-\u09CD\u09D7\u09E2\u09E3\u09FE\u0A01-\u0A03\u0A3C\u0A3E-\u0A4D\u0A51\u0A70\u0A71\u0A75\u0A81-\u0A83\u0ABC\u0ABE\u0ABF\u0AC0-\u0AC9\u0ACB-\u0ACD\u0AE2\u0AE3\u0AFA-\u0AFF\u0B01-\u0B03\u0B3C\u0B3E-\u0B4D\u0B55-\u0B57\u0B62\u0B63\u0B82\u0BBE-\u0BCD\u0BD7\u0C00-\u0C04\u0C3C\u0C3E-\u0C4D\u0C55\u0C56\u0C62\u0C63\u0C81-\u0C83\u0CBC\u0CBE-\u0CCD\u0CD5\u0CD6\u0CE2\u0CE3\u0CF3\u0D01-\u0D03\u0D3B\u0D3C\u0D3E-\u0D4D\u0D57\u0D62\u0D63\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\u0EB1\u0EB4-\u0EBC\u0EC8-\u0ECE\u0F18\u0F19\u0F35\u0F37\u0F39\u0F3E\u0F3F\u0F71-\u0F84\u0F86\u0F87\u0F8D-\u0F97\u0F99-\u0FBC\u0FC6\u102B-\u103E\u1056\u1057\u1058\u1059\u105E-\u1060\u1062-\u1064\u1067-\u106D\u1071-\u1074\u1082-\u108D\u108F\u109A-\u109D\u17B4-\u17D3\u17DD\u0900-\u0903\u093A-\u094F\u0951-\u0957\u0962\u0963\u0D81-\u0D83\u0CE6-\u0CEF\u0AE6-\u0AEF\u0A66-\u0A6F\u09E6-\u09EF\u0966-\u096F\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0D66-\u0D6F\u0E50-\u0E59\u0ED0-\u0ED9\u0F20-\u0F29\u1040-\u1049\u17E0-\u17E9\u1810-\u1819\u1946-\u194F\u19D0-\u19D9\u1A80-\u1A89\u1B50-\u1B59\u1BB0-\u1BB9\u1C40-\u1C49\u1C50-\u1C59\uA620-\uA629\uA830-\uA839\uA8D0-\uA8D9\uA900-\uA909\uA9D0-\uA9D9\uA9F0-\uA9F9\uAA50-\uAA59\uABF0-\uABF9\uFF10-\uFF19\u{104A0}-\u{104A9}\u{11066}-\u{1106F}\u{110F0}-\u{110F9}\u{11136}-\u{1113F}\u{111D0}-\u{111D9}\u{112F0}-\u{112F9}\u{11450}-\u{11459}\u{114D0}-\u{114D9}\u{11650}-\u{11659}\u{116C0}-\u{116C9}\u{11730}-\u{11739}\u{118E0}-\u{118E9}\u{11950}-\u{11959}\u{11C50}-\u{11C59}\u{11D50}-\u{11D59}\u{11DA0}-\u{11DA9}\u{11F50}-\u{11F59}\u{16A60}-\u{16A69}\u{16AC0}-\u{16AC9}\u{16B50}-\u{16B59}\u{1E2F0}-\u{1E2F9}\u{1D2C0}-\u{1D2D3}\u{10D30}-\u{10D39}\u{1E4F0}-\u{1E4F9}\u{1E140}-\u{1E149}\u{18800}-\u{18A57}\u0DCA\u0DCF-\u0DDF\u0DF2\u0DF3\u0711\u0730-\u074A\u07A6-\u07B0\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED\u0816-\u0819\u081B-\u0823\u0825-\u0827\u0829-\u082D\u0859-\u085B\u135D-\u135F\u1712-\u1715\u1732-\u1734\u1752\u1753\u1772\u1773\u1885\u1886\u18A9\u1920-\u192B\u1930-\u193B\u0860-\u089F\u08A0-\u08FF\u064B-\u065F\u05B0-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7\u1AB0-\u1ABE\u20D0-\u20F0\uFE20-\uFE2F\u0EB2\u0EB3\u1B34-\u1B44\uA9B3-\uA9C0]*[=+\-@|\t\r\uFF1D\uFF0B\uFF0D\uFF20\uFF5C\u2212\uFE66\uFE62\uFE63\uFE6B\u207A\u207B\u207C\u208A\u208B\u208C\u2A75\u2010\u2013\u2012\u2043\uFE58\u2014\u2015\u2795\u00A6\u2016\u2796\u2797\u2716\u2715\u2573\u29D6\u29D7\u2A2F\u2A30\uFF3D\uFF3C\u29F5\u29F8\uFF0F\u2044\u2215\u29F6\u00D7\u00F7\u2011]/u.test(s)) s = `'${s}`; // R23R38b underscore/middle-dot prefixes + heavy-minus/multiply/divide starters; R23R37 Egyptian U+13439-46 gap + figure-dash/hyphen-bullet/small-em-dash starters; R23R36 Arabic/Syriac/Brahmi format prefixes + double-equals/hyphen/en-dash starters; R23R19: NEL + VS supplement; R23R20: FS/GS/RS/US; R23R27 format/blank; R23R29 C0/C1 prefixes
  // R23R31: U+2028/U+0085 line separators went unquoted and
  // split the row in strict CSV parsers.
  // (An apostrophe-guarded formula cell stays unquoted — the
  // guard is the text marker spreadsheet parsers honour.)
  // R23R32: ';' is the column separator in semicolon-locale Excel
  // and tab in TSV paste — an unquoted 'x;=cmd' split into a fresh
  // formula cell. Quote cells carrying either, like comma cells.
  // R23R33: U+2029 paragraph separator split the row like U+2028,
  // and '|' split it in pipe-delimited imports ('x|=cmd').
  // R23R84: Telugu vowel-sign marks U+0C3E–0C4C —
  // the unassigned gaps U+0C45, U+0C49 split the row
  // unquoted / hid a formula starter (assigned held).
  // R23R83: Tamil vowel-sign marks U+0BBE–0BCD —
  // the unassigned gaps U+0BC3–0BC5 split the row
  // unquoted / hid a formula starter (assigned held).
  // R23R82: Oriya vowel-sign marks U+0B3E–0B4C —
  // the unassigned gaps U+0B45, U+0B46, U+0B49,
  // U+0B4A split the row unquoted / hid a formula
  // starter (assigned held).
  // R23R81: Malayalam vowel-sign marks U+0D3E–0D4C —
  // the unassigned gaps U+0D45, U+0D49 split the row
  // unquoted / hid a formula starter (assigned held).
  // R23R80: Kannada vowel-sign marks U+0CBE–0CCC —
  // the unassigned gaps U+0CC5, U+0CC9 split the row
  // unquoted / hid a formula starter (assigned held).
  // R23R79: Gurmukhi vowel-sign marks U+0A3E–0A4C —
  // the unassigned gaps U+0A43–0A46, U+0A49–0A4A
  // split the row unquoted / hid a formula starter
  // (assigned marks held).
  // R23R78: Gujarati vowel-sign marks U+0ABE–0AC9 —
  // the unassigned gap U+0AC6 split the row unquoted
  // / hid a formula starter (assigned marks held).
  // R23R77: Balinese/Javanese vowel-sign marks
  // (U+1B34–1B44, U+A9B3–A9C0) split the row
  // unquoted / hid a formula starter.
  // R23R76: Devanagari vowel-sign/stress marks
  // (U+093E–094F, U+0951–0957, U+0962/0963) split the
  // row unquoted / hid a formula starter.
  // R23R75: Syriac-Supplement/Arabic-Extended-B/A
  // marks (U+0860–0896, U+08A0–08C9) split the row
  // unquoted / hid a formula starter.
  // R23R74: Arabic Extended marks (U+0897–089F,
  // U+08CA–08FF) split the row unquoted / hid a
  // formula starter.
  // R23R73: Ethiopic/Philippine/Mongolian/Limbu marks
  // split the row unquoted / hid a formula starter.
  // R23R72: Sinhala/Syriac/Thaana/Arabic-Quranic/
  // Samaritan/Mandaic marks split the row unquoted /
  // hid a formula starter.
  // R23R71: Devanagari/Arabic-harakat/Hebrew-point/
  // combining-supplement/symbol/half/Lao marks split
  // the row unquoted / hid a formula starter.
  // R23R70: Khmer combining marks split the row
  // unquoted / hid a formula starter.
  // R23R69: Myanmar combining marks split the row
  // unquoted / hid a formula starter.
  // R23R68: Tibetan combining marks split the row
  // unquoted / hid a formula starter.
  // R23R67: Lao combining marks split the row
  // unquoted / hid a formula starter.
  // R23R66: Thai combining marks split the row
  // unquoted / hid a formula starter.
  // R23R65: Malayalam combining marks split the row
  // unquoted / hid a formula starter.
  // R23R64: Kannada combining marks split the row
  // unquoted / hid a formula starter.
  // R23R63: Telugu combining marks split the row
  // unquoted / hid a formula starter.
  // R23R62: Tamil combining marks split the row
  // unquoted / hid a formula starter.
  // R23R61: Oriya combining marks split the row
  // unquoted / hid a formula starter.
  // R23R60: Gujarati combining marks split the row
  // unquoted / hid a formula starter.
  // R23R59: Gurmukhi combining marks split the row
  // unquoted / hid a formula starter.
  // R23R58: Bengali combining marks split the row
  // unquoted / hid a formula starter.
  // R23R57: Vedic/Devanagari/combining/modifier marks
  // split the row unquoted / hid a formula starter.
  // R23R56: Armenian/Hebrew/Tibetan/Canadian/Buginese/
  // Tai Tham/Balinese/Lepcha/Saurashtra/Sundanese/Syloti/
  // Devanagari marks split the row unquoted / hid a
  // formula starter the same way.
  // R23R55: Kharoshthi/Brahmi/Mahajani/Khudawadi/Grantha/
  // Modi/Bhaiksuki/Marchen/Siddham/Nyiakeng/Wancho/Yi/
  // Meetei marks split the row unquoted / hid a formula
  // starter the same way.
  // R23R54: Greek/Arabic/Nko/Samaritan/Mandaic/Indic/Thai/
  // Tibetan/Myanmar/Canadian/Khmer marks split the row
  // unquoted / hid a formula starter the same way.
  // R23R53: Indic/Tibetan/Thai/Georgian/Philippine/Limbu/
  // Balinese/Lisu/Vai/Cyrillic-ext/Saurashtra/Kayah/Javanese/
  // Cham/Kana-ext marks split the row unquoted / hid a
  // formula starter the same way.
  // R23R52: script punctuation (Armenian/Hebrew/Syriac/
  // Ethiopic/Mongolian/Myanmar/Khmer/Ogham/Greek/Arabic-
  // percent/CJK-remainder marks) split the row unquoted /
  // hid a formula starter the same way.
  // R23R51: supplemental punctuation (U+2E50–U+2E7F) split
  // the row unquoted / hid a formula starter — the ranges
  // below now run to U+2E7F.
  // R23R50: CJK/fullwidth/Arabic punctuation and Unicode
  // spaces split the row unquoted / hid a formula starter.
  // R23R34: VT/FF inside a cell split the row in strict parsers
  // the same way; small-form starters (﹢﹣﹫) hid the formula.
  if (/[",\r\n\u000B\u000C]/.test(s)
    || (/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000\u3003\u3008-\u301F\uFF02\uFF03\uFF05\uFF07\uFF0A\uFF0B\uFF0D\uFF1C\uFF1D\uFF1E\uFF20\uFF3E\uFF5B\uFF5D\u060C\u060D-\u060F\u061B\u061D\u061E\u061F\u00A1-\u00A9\u00AB\u00AC\u00AE-\u00B1\u00B4\u00B6-\u00B8\u00BB\u00BF\u2010-\u2027\u2030-\u2040\u2045\u2046\u205A\u205D\u205E\uFE30-\uFE6F;\t|\uFF1B\uFF0C\uFF5C\u00A6\uFF1A\uFF1F\u3001\uFF0E\u00B7\u2022\uFF3B\uFF3D\uFF08\uFF09\u3002\uFF01\uFF3F\uFF40\uFF5E\uFF5F\uFF60\uFF04\uFF06\uFF62\uFF63\u3010\u3011\u2016\uFF3C\u29F5\u2044\u2215\uFF0F\u29F8\u30FB\uFF65\u2758\u2759\u275A\u2980\u2E3E\u2E40\uA789\uFE33-\uFE4F\u2571\u29F6\u29F7\u29F9\u204E\u205D\u2027\u22C5\u16EB-\u16ED\u2E31\u2023\u25E6\u205A\u205E\u2E2C\u2E2E\u2E30\u2E32\u2E34\u2E3A\u2E41\u2572\u27CB\u29B8\u2042\u2043\u2045\u2046\u2047\u2048\u2049\u204A\u204B\u204C\u204D\u204F\u2050\u2051\u2052-\u2059\u205B\u205C\u2E00-\u2E7F\u2041\u2031\u2038\u203D\u055A-\u055F\u0589\u05C0\u05C3\u05C6\u05F3\u05F4\u0700-\u070D\u1360-\u1368\u1800-\u180A\u104A\u104B\u17D4-\u17D6\u169B\u169C\u037E\u066A-\u066D\u06DE\u06E9\u3004-\u3007\u3020\u3030\u3036\u303D\u0964\u0965\u0F08\u0F0D\u0E4F\u10FB\u1735\u1736\u1944\u1945\u1B5A-\u1B60\uA4FE\uA4FF\uA60D-\uA60F\uA673\uA874\uA875\uA8CE\uA8CF\uA8F8\uA92E\uA95F\uA9DE\uA9DF\uAA5C-\uAA5F\uAADE\uAADF\uAAF0\uAAF1\u0387\u0609\u060A\u06D4\u07F7-\u07F9\u0830-\u083E\u085E\u0970\u09FD\u0A76\u0AF0\u0C77\u0C84\u0DF4\u0E5A\u0E5B\u0F04-\u0F07\u0F09-\u0F0C\u0F0E-\u0F12\u0F14\u0F85\u0FD0-\u0FD4\u0FD9\u0FDA\u104C-\u104F\u166E\u17D8-\u17DA\u{10A50}\u{10A51}\u{11047}-\u{1104D}\u{11140}-\u{11143}\u{11238}-\u{1123E}\u{11660}-\u{1166C}\u{16A6E}\u{16A6F}\u{16AF0}-\u{16AF4}\u{16B44}\u{16B45}\u{1BC9C}-\u{1BC9F}\u{1DA87}-\u{1DA8B}\u{1E14F}\u{1E2FF}\uA6F2-\uA6F7\uABEB\u058A\u05BE\u0F3A-\u0F3D\u1400\u1A1E\u1A1F\u1AA0-\u1AA6\u1AA8-\u1AAD\u1B4E\u1B4F\u1B7D-\u1B7F\u1BFC-\u1BFF\u1C3B-\u1C3F\u1C7E\u1C7F\u1CC0-\u1CC7\u1CD3\u1CD0-\u1CD5\u1CE1-\u1CE8\u1CF4\u1CF8\u1DFD\uA69E\uA69F\u1D2C\uA788\uA7F8\u1C7D\u0D79\u0981-\u0983\u09BC\u09BE\u09BF-\u09C4\u09C7\u09C8\u09CB-\u09CD\u09D7\u09E2\u09E3\u09FE\u0A01-\u0A03\u0A3C\u0A3E-\u0A4D\u0A51\u0A70\u0A71\u0A75\u0A81-\u0A83\u0ABC\u0ABE\u0ABF\u0AC0-\u0AC9\u0ACB-\u0ACD\u0AE2\u0AE3\u0AFA-\u0AFF\u0B01-\u0B03\u0B3C\u0B3E-\u0B4D\u0B55-\u0B57\u0B62\u0B63\u0B82\u0BBE-\u0BCD\u0BD7\u0C00-\u0C04\u0C3C\u0C3E-\u0C4D\u0C55\u0C56\u0C62\u0C63\u0C81-\u0C83\u0CBC\u0CBE-\u0CCD\u0CD5\u0CD6\u0CE2\u0CE3\u0CF3\u0D01-\u0D03\u0D3B\u0D3C\u0D3E-\u0D4D\u0D57\u0D62\u0D63\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\u0EB1\u0EB4-\u0EBC\u0EC8-\u0ECE\u0F18\u0F19\u0F35\u0F37\u0F39\u0F3E\u0F3F\u0F71-\u0F84\u0F86\u0F87\u0F8D-\u0F97\u0F99-\u0FBC\u0FC6\u102B-\u103E\u1056\u1057\u1058\u1059\u105E-\u1060\u1062-\u1064\u1067-\u106D\u1071-\u1074\u1082-\u108D\u108F\u109A-\u109D\u17B4-\u17D3\u17DD\u0900-\u0903\u093A-\u094F\u0951-\u0957\u0962\u0963\u0D81-\u0D83\u0CE6-\u0CEF\u0AE6-\u0AEF\u0A66-\u0A6F\u09E6-\u09EF\u0966-\u096F\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0D66-\u0D6F\u0E50-\u0E59\u0ED0-\u0ED9\u0F20-\u0F29\u1040-\u1049\u17E0-\u17E9\u1810-\u1819\u1946-\u194F\u19D0-\u19D9\u1A80-\u1A89\u1B50-\u1B59\u1BB0-\u1BB9\u1C40-\u1C49\u1C50-\u1C59\uA620-\uA629\uA830-\uA839\uA8D0-\uA8D9\uA900-\uA909\uA9D0-\uA9D9\uA9F0-\uA9F9\uAA50-\uAA59\uABF0-\uABF9\uFF10-\uFF19\u{104A0}-\u{104A9}\u{11066}-\u{1106F}\u{110F0}-\u{110F9}\u{11136}-\u{1113F}\u{111D0}-\u{111D9}\u{112F0}-\u{112F9}\u{11450}-\u{11459}\u{114D0}-\u{114D9}\u{11650}-\u{11659}\u{116C0}-\u{116C9}\u{11730}-\u{11739}\u{118E0}-\u{118E9}\u{11950}-\u{11959}\u{11C50}-\u{11C59}\u{11D50}-\u{11D59}\u{11DA0}-\u{11DA9}\u{11F50}-\u{11F59}\u{16A60}-\u{16A69}\u{16AC0}-\u{16AC9}\u{16B50}-\u{16B59}\u{1E2F0}-\u{1E2F9}\u{1D2C0}-\u{1D2D3}\u{10D30}-\u{10D39}\u{1E4F0}-\u{1E4F9}\u{1E140}-\u{1E149}\u{18800}-\u{18A57}\u0DCA\u0DCF-\u0DDF\u0DF2\u0DF3\u0711\u0730-\u074A\u07A6-\u07B0\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED\u0816-\u0819\u081B-\u0823\u0825-\u0827\u0829-\u082D\u0859-\u085B\u135D-\u135F\u1712-\u1715\u1732-\u1734\u1752\u1753\u1772\u1773\u1885\u1886\u18A9\u1920-\u192B\u1930-\u193B\u0860-\u089F\u08A0-\u08FF\u064B-\u065F\u05B0-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7\u1AB0-\u1ABE\u20D0-\u20F0\uFE20-\uFE2F\u0EB2\u0EB3\u1B34-\u1B44\uA9B3-\uA9C0]/u.test(s) && !s.startsWith("'")) // R23R47 general-punctuation delimiters split the row unquoted // R23R46 general-punctuation delimiter spellings split the row unquoted // R23R45 punctuation delimiter spellings split the row unquoted // R23R43 bar/colon delimiter spellings + small-form punctuation split the row unquoted // R23R42 double-vertical/backslash/slash/katakana-dot delimiters split the row unquoted // R23R40 fullwidth $/&/halfwidth brackets/lenticular brackets split the row unquoted // R23R38b fullwidth colon/question/ideographic-comma/full-stop + middle-dot/bullet delimiters; R23R38
    || (/[\u2028\u2029\u0085]/.test(s) && !s.startsWith("'"))) {
    s = `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildCsv(rows: Array<Array<string | number | null | undefined>>): string {
  return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
}
