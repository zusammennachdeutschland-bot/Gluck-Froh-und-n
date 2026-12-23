import { Student, Group, Lesson, PaymentRecord, PaymentStatus, ScheduleRecurrence } from '../types';
import { areDuplicateLessons, compareLessonsChronologically, doesLessonMatchScope, isEffectivelyOfflineLesson, isGroupPerLesson, isLessonEffectivelyPaidForStudent, normalizeName, normalizeTime, resolveLessonCycleNumber } from './lessonUtils';
import type { LessonCycleResolution } from './lessonUtils';
import { normalizeDigits, resolveStudentWhatsAppContact } from './phoneUtils';
import { normalizeDateToISO, formatLocalDate, parseHumanNumber } from './timeUtils';
import { alignStudentRecurrenceForGroup, getDayNumber, isDateMatchingGroupRecurrence } from './scheduleUtils';
import { resolvePaymentDueTiming } from '../shared/paymentDueTiming';
import { isArchivedRecord, isDeletedRecord, isLiveActiveRecord } from './studentGroupGuards';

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


/** Review23 round4: ONE lesson-label date extractor. Slash-only
 * regexes at the due-cycle/un-pay surfaces missed DD.MM.YYYY,
 * DD-MM-YYYY and Arabic-Indic labels ("٠١.١٢.٢٠٢٦") that round3
 * taught the overdue/signature surfaces — a paid cycle re-billed in
 * full and un-pay left the lesson paid. Returns ISO or ''. */
const extractLessonLabelIsoDateRaw = (label: unknown): string => {
  // R50: backslash/semicolon/colon/spaced numeric labels
  // ('حصة 21\\12\\2026', 'حصة 21 / 12 / 2026') extracted nothing.
  const cleaned50 = applyReplacements(normalizeDigits(String(label || '').replace(/[\u2013\u2014]/g, '-')), [
    [/(\d)\s*[\\;:~*+=#@&%!،^$?؛؟]\s*(?=\d)/g, '$1/'],
    // R53 @/&/%/!/، labels // R51 tilde/star/plus labels
    [/(\d)[(\[{<](\d{1,2})[)\]}>](?=\d)/g, '$1/$2/'],
    // R55 bracket labels
    [/(\d)["'`\u201c\u201d\u2018\u2019](\d{1,2})["'`\u201c\u201d\u2018\u2019](?=\d)/g, '$1/$2/'],
    // R56 quote labels
    [/(\d)(?:::|\.\.|--|\/\/)(?=\d)/g, '$1/'],
    // R56 double-separator labels
    [/(\d)[·•◦](?=\d)/g, '$1/'],
    // R57 middle-dot/bullet labels
    [/(\d)[«‹](\d{1,2})[»›](?=\d)/g, '$1/$2/'],
    // R57 guillemet labels
    [/(\d)(?:\.\.\.|\/\/\/|---)(?=\d)/g, '$1/'],
    // R57 triple-separator labels
    // R58: bracket-each-part ('[21][12][2026]'), CJK brackets,
    // fullwidth digits, double-underscore and same-side guillemet labels.
    [/[０-９]/g, (c) => String(c.charCodeAt(0) - 0xFF10)], [/(\d)[)\]}>][(\[{<](?=\d)/g, '$1/'],
    [/(\d)[【〔〚](\d{1,2})[】〕〛](?=\d)/g, '$1/$2/'], [/(\d)(?:__|\.\.|--)(?=\d)/g, '$1/'],
    [/(\d)[«»](?=\d)/g, '$1/'], [/(\d)\s+([./-])\s+(?=\d)/g, '$1$2'], [/(\d)([./-])\s+(?=\d)/g, '$1$2'],
    // R59: fraction/division/fullwidth slash-like and mixed
    // underscore-dash ('21_12-2026') labels extracted nothing.
    [/(\d)[\u2044\u2215\u2571\uFF0F\uFF3C\uFE73\u29F8\u27CB\u2AFD\u2016\u00A6\u2758](?=\d)/g, '$1/'],
    // R60: two-dot/ellipsis/low-quote/prime/dash-like labels.
    [/(\d)[\u2025\u2026\u201A\u201E\u2032\u2033\u2034\u2043\u2012\u2015\u2010\u2011\u2212\uFE63\uFF0D\u2024\u2035\u2036\u2E3A\u2E3B](?=\d)/g, '$1/'],
    // R61: small-comma/modifier-colon/full-stop-like labels.
    [/(\d)[\uFE50\uFE51\uFE10\uA789\u0589\u1362\u06D4\u2E3E\u2E41\u2E42\u2E34](?=\d)/g, '$1/'],
    // R62: hyphenation-point/dot-operator/fullwidth/Syriac/runic labels.
    [/(\d)[\u2027\u22C5\u30FB\uFF0E\uFF0C\u0701\u0702\u1803\u104A\u104B\u17D4\u1735\u1736\u16EB\u16EC\u16ED\u205A\u205D\u205E\u2E40\u058A\u1806\u2E17\u2E1A](?=\d)/g, '$1/'],
    // R63: supplemental-punctuation/Vai labels.
    [/(\d)[\u2E0F\u2E10\u2E11\u2E12\u2E13\u2E14\u2E15\u2E16\u2E18\u2E19\u2E1B\u2E1E\u2E1F\u2E20\u2E21\u2E22\u2E23\u2E24\u2E25\u2E26\u2E27\u2E28\u2E29\u2E2A\u2E2B\u2E2C\u2E2D\u2E2E\u2E2F\u2E30\u2E31\u2E32\u2E33\u2E35\u2E36\u2E37\u2E38\u2E39\u2E3C\u2E3D\u2E44\u2E45\uA60E\uA60F\uA6F2\uA6F3](?=\d)/g, '$1/'],
    // R64: Ethiopic/Tibetan/Devanagari/Armenian/Hebrew/NKo/Lisu labels.
    [/(\d)[\u1361\u1363\u1364\u1365\u1366\u1367\u1368\u0F0D\u0F14\u0964\u0965\u055D\u055E\u05C0\u05C3\u05C6\u07F7\u07F8\uA4F8\uA4F9\uA4FA\uA4FB\uA4FC\uA4FD\uA4FE\uA4FF](?=\d)/g, '$1/'],
    // R65: Gujarati/Oriya/Malayalam/Thai/Tibetan/Myanmar/Khmer/Mongolian/Limbu/Balinese/Javanese/TaiViet/Meetei labels.
    [/(\d)[\u0AF1\u0B70\u0D79\u0E4F\u0F08\u104F\u109E\u17D8\u1801\u1802\u1804\u1805\u1807\u1808\u1809\u180A\u1944\u1945\u1B5E\u1B5F\uA9DE\uA9DF\uAADE\uAAF0\uAAF1](?=\d)/g, '$1/'],
    // R66: Gurmukhi/Gujarati/Oriya/Telugu/Malayalam/Sinhala/Thai/Tibetan/Myanmar/Khmer/Mongolian/Limbu/Balinese/Cham labels.
    [/(\d)[\u0A76\u0AF0\u0B77\u0C77\u0D4F\u0DF4\u0E5A\u0E5B\u0F04\u0F05\u0F06\u0F07\u0F0E\u0F11\u0F12\u104C\u104D\u17D9\u17DA\u1800\u1940\u1B5D\uAA5C\uAA5D\uAA5E\uAA5F](?=\d)/g, '$1/'],
    [/(\d)[\u0387\u055C\u05F3\u05F4\u061E\u066A\u066B\u066C\u066D\u0700\u0703\u0704\u0705\u0706\u0707\u0708\u0709\u070A\u070B\u070C\u070D\u0830\u0831\u0832\u0833\u0834\u0835\u0836\u0837\u0838\u0839\u083A\u083B\u083C\u083D\u083E\u085E\u0970\u0C84\u0D4E\u1B4B\u1B4C\u1B74\u1B75\u1B76\u1B77\u1B78\u1B79\u1B7A\u1B7B\u1B7C\u1B7D\u1C3B\u1C3C\u1C3D\u1C3E\u1C3F\u1C7E\u1C7F\u2CF9\u2CFA\u2CFB\u2CFC\uA874\uA875\uA876\uA877\uA8CE\uA8CF\uA8F8\uA8F9\uA8FA\uA92E\uA92F\uA95F\uA9C1\uA9C2\uA9C3\uA9C4\uA9C5\uA9C6\uA9C7\uA9C8\uA9C9\uA9CA\uA9CB\uA9CC\uA9CD\uFE30\uFE31\uFE32\uFE4D\uFE4E\uFE4F\uFE54\uFE55\uFE56\uFE57\uFE5F\uFE60\uFE61\uFE68](?=\d)/g, '$1/'],
    // R67 Greek/Hebrew/Syriac/Samaritan/Balinese/Lepcha/Coptic/Javanese/small-form labels
    [/(\d)[\u1BAA\u1BAB\u1BAC\u1BEB\u1BEC\u1BED\u1BEE\u1BEF\u1BF0\u1BF1\u1A1E\u1A1F\u170D\u1714\u1715\u1752\u1753\u1772\u1773\u1950\u1951\u19DE\u19DF\u1A55\u1A56\u1A57\u1A58\u1A59\u1A5A\u1A5B\u1A5C\u1A5D\u1A5E\u1AA0\u1AA1\u1AA2\u1AA3\u1AA4\u1AA5\u1AA6\u1AA7\u1AA8\u1AA9\u1AAA\u1AAB\u1AAC\u1AAD\u168C\u168D\u2C70\u2D7F\u0859\u085A\u085B\u060D](?=\d)/g, '$1/'],
    // R68 Sundanese/Batak/TaiTham/TaiViet/Ogham/Mandaic labels
    [/(\d)[\uA836-\uA83F\u0F0B\u0F0C\u17D5\u17D6\u1360\u2CFD-\u2CFF](?=\d)/g, '$1/'],
    // R69 Phags-pa/Tibetan/Khmer/Ethiopic/Coptic labels
    [/(\d)\uD802[\uDE50-\uDE5F](?=\d)/g, '$1/'],
    // R69 Kharoshthi labels
    [/(\d)[\u1427-\u1429\u166E\u1400\u1B5A-\u1B5C\u1B60\u1B7E\u1BFC-\u1BFF\u1CC0-\u1CC7\uA60D\uA6F4-\uA6F7\uABEB\uAADF\u0F09\u0F0A\u0F0F\u0F10\u0F85\u0FD0-\u0FD4\u0FD9\u0FDA](?=\d)/g, '$1/'],
    // R70 Canadian/Balinese/Batak/Sundanese/Vai/Bamum/Meetei/TaiViet/Tibetan labels
    [/(\d)[\u142A-\u142F\u1430\u166D\u166F\u1670\u1401\u1B61\u1B62\u1CC8\u1CC9\uA60C\uA6F0\uA6F1\uABEA\uABEC\uAAD8-\uAADD\u0FD5-\u0FD8\u0FDB\u0FDC](?=\d)/g, '$1/'],
    // R71 Canadian/Balinese/Sundanese/Vai/Bamum/Meetei/Tibetan labels
    [/(\d)[\u055A\u055B\u055F\u058D-\u058F\u169B\u169C\u10FB\u1390-\u1399\u17DB\u1B4E\u1B4F\u104E\u109F\u07F6\u07F9\u07FE\u07FF\u0888\u05BE\u0F13\u0F34](?=\d)/g, '$1/'],
    // R72 Armenian/Ogham/Georgian/Ethiopic/Khmer/Balinese/Myanmar/NKo/Syriac/Hebrew/Tibetan labels
    [/(\d)[\u00A7\u2017\u2020\u2021\u203B\u203C\u203E\u2053\u2055\u2056\u2057\u2219\u0BFA\u2E01-\u2E0E\u2E1C\u2E1D\u2E3F\u2E43\u2E46](?=\d)/g, '$1/'],
    // R73 section/dagger/reference/swung-dash/Tamil/supplemental labels
    [/(\d)[\u00B6\u2023\u2042\u2045\u2046\u2050\u2051\u2052\u2054\u2058\u2059\u205B\u205C\u207A\u208A\u2100\u2116\u212E\u218A\u218B\u221A\u2236\u2237\u22A5\u23D0\u2E48-\u2E52](?=\d)/g, '$1/'],
    // R74 pilcrow/triangle/asterism/bracket/caret/letterlike/ratio/supplemental labels
    [/(\d)[\u2040\u2041\u2047-\u204F\u2101\u2102\u2103\u2105\u2106\u2107\u2108\u2109\u210A\u2117\u2118\u2119\u211A\u211B\u211C\u211D\u211F\u2120\u2121\u2122\u2123\u2125\u2127\u2128\u2129\u212A\u212C\u212D\u212F\u2130\u2131\u2132\u2133\u2135-\u213B\u213C-\u214A\u214C-\u214F\u2189\u2190\u21D2\u2200-\u220D\u220F\u2210\u2211\u2213\u2214\u2216\u2217\u2218\u221B-\u2225\u2E53-\u2E5D](?=\d)/g, '$1/'],
    // R75 tie/caret/question/bullet/letterlike/math/supplemental labels
    [/(\d)[\u2000-\u200F\u201B\u201F\u2028\u2029\u202F\u2037-\u203A\u203D\u203F\u205F\u2060\uFEFF\u2104\u210B-\u2115\u211E\u2124\u2126\u212B\u2134\u214B\u3001-\u3006\u3008-\u3011\u3014-\u301F\u3030\u3036\u3037\u303B-\u303F\uFE52\uFE53\uFE58-\uFE5E\uFE62\uFE64-\uFE67\uFE69-\uFE6F\uFF01-\uFF0B\uFF1A-\uFF20\uFF3B\uFF3D-\uFF40\uFF5B-\uFF60](?=\d)/g, '$1/'],
    // R76 space/ZW/general/letterlike/CJK/small-form/fullwidth labels
    [/(\d)[\u0085\u00A0\u00AD\u034F\u061C\u1680\u17B4\u17B5\u180B-\u180E\u202A-\u202E\u2066-\u206F\u3000\uFE00-\uFE0F\uFFF0-\uFFF8\uFFFC\uFFFD](?=\d)/g, '$1/'],
    // R77 NEL/NBSP/bidi/isolate/ideographic/variation/specials labels
    [/(\d)[\u0600-\u0605\u0890\u0891\u08E2\u180F\uFE18\uFFFB](?=\d)/g, '$1/'],
    // R78 Arabic-format/extended/Mongolian/presentation/interlinear labels
    [/(\d)(?:\uD82F[\uDCA0-\uDCA3]|\uD834[\uDD73-\uDD7A]|\uDB40[\uDC01\uDC20-\uDC7F])(?=\d)/g, '$1/'],
    // R78 shorthand/musical/tag-char labels
    [/(\d)[\u061D\u070F\u0897\u08E1\uFE19\uFFF9\uFFFA](?=\d)/g, '$1/'],
    // R79 Arabic/Syriac/extended/presentation/interlinear labels
    [/\uD834[\uDEC0-\uDED3]/g, (c) => String((c.codePointAt(0) || 0x1D2C0) - 0x1D2C0)],
    // R79 Kaktovik-digit labels
    [/(\u{13388}+)(\u{133EC}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 9)],
    [/(\u{13388}+)/gu, (_m: string, o: string) => String([...o].length * 10)],
    // R164 Egyptian hieroglyph V020B ten-variant additive labels (U+133ED stays invalid)
    [/(\u{13387}+)(\u{133EC}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 9)],
    [/(\u{13387}+)/gu, (_m: string, o: string) => String([...o].length * 10)],
    // R163 Egyptian hieroglyph V020A ten-variant additive labels (U+133ED invalid-by-design swapped; Z009/V020 R162 already read)
    [/(\u{13386}+)(\u{133EC}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 9)],
    [/(\u{133EC}+)/gu, (_m: string, o: string) => String([...o].length * 9)],
    // R162 Egyptian hieroglyph Z009 nine-stroke additive labels (Z008/V020 R161 already read)
    [/(\u{13386}+)(\u{133EB}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 8)],
    [/(\u{133EB}+)/gu, (_m: string, o: string) => String([...o].length * 8)],
    // R161 Egyptian hieroglyph Z008 eight-stroke additive labels (Z007/V020 R160 already read)
    [/(\u{13386}+)(\u{133EA}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 7)],
    [/(\u{133EA}+)/gu, (_m: string, o: string) => String([...o].length * 7)],
    // R160 Egyptian hieroglyph Z007 seven-stroke additive labels (Z006/V020 R159 already read)
    [/(\u{13386}+)(\u{133E9}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 6)],
    [/(\u{133E9}+)/gu, (_m: string, o: string) => String([...o].length * 6)],
    // R159 Egyptian hieroglyph Z006 six-stroke additive labels (Z005/V020 R158 already read)
    [/(\u{13386}+)(\u{133E8}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 5)],
    [/(\u{133E8}+)/gu, (_m: string, o: string) => String([...o].length * 5)],
    // R157 Egyptian hieroglyph Z004 four-stroke additive labels (Z003/V020 R156 already read)
    [/(\u{13386}+)(\u{133E7}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 4)],
    [/(\u{133E7}+)/gu, (_m: string, o: string) => String([...o].length * 4)],
    // R157 Egyptian hieroglyph Z004 four-stroke additive labels (Z003/V020 R156 already read)
    [/(\u{13386}+)(\u{133E6}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 3)],
    [/(\u{133E6}+)/gu, (_m: string, o: string) => String([...o].length * 3)],
    // R156 Egyptian hieroglyph Z003 three-stroke additive labels (Z002/V020 R155 already read)
    [/(\u{13386}+)(\u{133E5}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length * 2)],
    [/(\u{133E5}+)/gu, (_m: string, o: string) => String([...o].length * 2)],
    // R155 Egyptian hieroglyph Z002 two-stroke additive labels (Z001/V020 R154 already read)
    [/(\u{13386}+)(\u{133E4}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length)],
    [/(\u{133E4}+)/gu, (_m: string, o: string) => String([...o].length)],
    // R154 Egyptian hieroglyph V020/Z001 additive composite labels (V020/Z015 R152 already read)
    [/(\u{10FC9}+|\u{10FCA})(\u{10FC5}*)/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0) === 0x10FCA ? 20 : [...t].length * 10) + [...o].length)],
    [/(?<![\u{10FC5}-\u{10FC8}])(\u{10FC5}{2,})(?![\u{10FC5}-\u{10FC8}])/gu, (_m: string, o: string) => String([...o].length)],
    // R153 Chorasmian repeated tens/twenty+ones composite labels (hieroglyph V011/Z016 invalid-by-design; standalone ten/one/twenty already read, labels misread composites)
    [/(\u{13386}+)(\u{133FA}*)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length)],
    [/(\u{133FA}+)/gu, (_m: string, o: string) => String([...o].length)],
    // R152 Egyptian hieroglyph V020/Z015 additive composite labels (probe: ruled invalid R151, superseded; labels read '')
    [/(\u{10110}{2,})(\u{10107}*)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length)],
    // R151 Aegean repeated tens+ones composite labels (standalone/ten+one/twenty-glyph already read, labels misread repeats)
    [/([\u{10160}-\u{10164}]+)([\u{10159}\u{1015A}]*)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length)],
    [/([\u{10159}\u{1015A}]+)/gu, (_m: string, o: string) => String([...o].length)],
    // R150 Greek acrophonic repeated tens+ones composite labels (Samaritan/Mandaic letters only, labels read '')
    [/(\u{10917}{2,})(\u{10916}*)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length)],
    // R149 Phoenician repeated tens+ones composite labels (single ten/twenty+ones already read, labels misread repeats)
    [/(\u{108AD}+)(\u{108A7}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length)],
    // R148 Nabataean repeated tens+ones composite labels (single ten+one already read, labels misread repeats)
    [/(\u{1087E}+)(\u{10879}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length)],
    // R147 Palmyrene repeated tens+ones composite labels (single ten+one already read, labels misread repeats)
    [/(\u{1085B}+)(\u{10858}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length)],
    // R147 Imperial Aramaic repeated tens+ones composite labels (single ten+one already read, labels misread repeats)
    [/(\u{108FD}+)(\u{108FB}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length)],
    // R146 Hatran repeated tens+ones composite labels (Elymaic has no numerals; R136 single ten+one already read, labels misread repeats)
    [/(\u{10CFC}+)(\u{10CFA}+)/gu, (_m: string, t: string, o: string) => String([...t].length * 10 + [...o].length)],
    // R145 Old Hungarian tens+one composite labels (Ancient South Arabian has no tens; labels misread the tens)
    [/([\u{10AED}\u{10AEE}])(\u{10AEB}+)/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10AEC) * 10 + [...o].length)],
    // R144 Manichaean tens+one composite labels (labels dropped the tens)
    [/([\u{10A9E}\u{10A9F}])(\u{10A9D}+)/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10A9D) * 10 + [...o].length)],
    // R143 Old North Arabian tens+one composite labels (Lycian has no numerals; labels dropped the tens)
    [/([\u{10BAD}\u{10BAE}])(\u{10BA9}+|[\u{10BAA}-\u{10BAC}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10BAC) * 10 + ([...o].length > 1 || o.codePointAt(0)! === 0x10BA9 ? [...o].length : o.codePointAt(0)! - 0x10BA8))],
    // R142 Psalter Pahlavi tens+ones composite labels (labels dropped the tens)
    [/([\u{10B7C}\u{10B7D}])(\u{10B78}+|[\u{10B79}-\u{10B7B}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10B7B) * 10 + ([...o].length > 1 || o.codePointAt(0)! === 0x10B78 ? [...o].length : o.codePointAt(0)! - 0x10B77))],
    // R141 Inscriptional Pahlavi tens+ones composite labels (labels dropped the tens)
    [/([\u{10B5C}\u{10B5D}])(\u{10B58}+|[\u{10B59}-\u{10B5B}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10B5B) * 10 + ([...o].length > 1 || o.codePointAt(0)! === 0x10B58 ? [...o].length : o.codePointAt(0)! - 0x10B57))],
    // R140 Inscriptional Parthian tens+ones composite labels (labels dropped the tens)
    [/([\u{10F52}\u{10F53}])(\u{10F51}+)/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10F51) * 10 + [...o].length)],
    // R139 Sogdian tens+ones composite labels (labels dropped the tens)
    [/([\u{10F22}\u{10F23}])(\u{10F1D}+|[\u{10F1E}-\u{10F21}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10F21) * 10 + ([...o].length > 1 || o.codePointAt(0)! === 0x10F1D ? [...o].length : o.codePointAt(0)! - 0x10F1C))],
    // R139 Old Sogdian tens+ones composite labels (labels dropped the tens)
    [/([\u{10917}\u{10918}])(\u{10916}+)/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10916) * 10 + [...o].length)],
    // R138 Phoenician tens+ones composite labels (labels dropped the tens)
    [/([\u{108AD}\u{108AE}])([\u{108A7}-\u{108AC}])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const one = cp === 0x108AB ? 4 : cp === 0x108AC ? 5 : cp - 0x108A6 > 3 ? 3 : cp - 0x108A6; return String((t.codePointAt(0)! - 0x108AC) * 10 + one); }],
    // R137 Nabataean tens+ones composite labels (labels dropped the tens)
    [/([\u{1085B}\u{1085C}])([\u{10858}-\u{1085A}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1085A) * 10 + (o.codePointAt(0)! - 0x10857))],
    // R136 Imperial Aramaic tens+ones composite labels (labels dropped the tens)
    [/([\u{108FD}\u{108FE}])([\u{108FB}\u{108FC}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x108FC) * 10 + (o.codePointAt(0)! === 0x108FB ? 1 : 5))],
    // R136 Hatran tens+ones composite labels (labels dropped the tens)
    [/([\u{1087E}\u{1087F}])([\u{10879}-\u{1087D}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1087D) * 10 + (o.codePointAt(0)! - 0x10878))],
    // R135 Palmyrene tens+ones composite labels (labels dropped the tens)
    [/([\u{10A44}\u{10A45}])([\u{10A40}-\u{10A43}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10A43) * 10 + (o.codePointAt(0)! - 0x10A3F))],
    // R134 Kharoshthi tens+ones composite labels (labels dropped the tens)
    [/([\u{1EC7A}-\u{1EC7C}])([\u{1ECA5}-\u{1ECAB}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1EC79) * 10 + (o.codePointAt(0)! - 0x1ECA2))],
    // R133 Indic Siyaq tens + prefixed-ones 3-9 composite labels (labels read '')
    [/([\u{1EC7A}-\u{1EC7C}])([\u{1ECA3}\u{1ECA4}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1EC79) * 10 + (o.codePointAt(0)! - 0x1ECA2))],
    // R132 Indic Siyaq tens + prefixed-ones composite labels (labels dropped the tens)
    [/([\u{1EC7A}-\u{1EC7C}])([\u{1ECB1}\u{1ECB2}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1EC79) * 10 + (o.codePointAt(0)! - 0x1ECB0))],
    // R131 Indic Siyaq tens + alternate-ones composite labels (labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/(?:([\u{1ED37}])([\u{1ED01}-\u{1ED09}\u{1ED2F}-\u{1ED36}])|([\u{1ED0A}-\u{1ED0C}])([\u{1ED2F}-\u{1ED36}]))/gu, (_m: string, at: string, ao: string, t: string, o: string) => { const one = (c: string) => { const cp = c.codePointAt(0)!; return cp >= 0x1ED2F ? cp - 0x1ED2D : cp - 0x1ED00; }; return String(at ? 10 + one(ao) : (t.codePointAt(0)! - 0x1ED09) * 10 + one(o)); }],
    // R130 Ottoman Siyaq alternate-ten/ones composite labels (labels dropped the ten; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/([\u{1ED0A}-\u{1ED0C}])([\u{1ED01}-\u{1ED09}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1ED09) * 10 + (o.codePointAt(0)! - 0x1ED00))],
    // R129 Ottoman Siyaq tens+ones composite labels (labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/([\u{1EC7A}-\u{1EC7C}])([\u{1EC71}-\u{1EC79}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1EC79) * 10 + (o.codePointAt(0)! - 0x1EC70))],
    // R128 Indic Siyaq tens+ones composite labels (labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/([\u{1E8C7}-\u{1E8CF}])\u{1E8D1}([\u{1E8C7}-\u{1E8CF}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1E8C6) * 10 + (o.codePointAt(0)! - 0x1E8C6))],
    // R127 Mende tens+ones composite labels
    [/([\u{1E8C7}-\u{1E8CF}])\u{1E8D0}/gu, (_m: string, o: string) => String(10 + (o.codePointAt(0)! - 0x1E8C6))],
    // R127 Mende teens composite labels
    [/([\u{1E8C7}-\u{1E8CF}])\u{1E8D1}/gu, (_m: string, t: string) => String((t.codePointAt(0)! - 0x1E8C6) * 10)],
    // R127 Mende tens labels
    [/([\u{10E69}-\u{10E6B}])([\u{10E60}-\u{10E68}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x10E68) * 10 + (o.codePointAt(0)! - 0x10E5F))],
    // R126 Rumi tens+ones composite labels (labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/([\u{102EA}-\u{102EC}])([\u{102E1}-\u{102E9}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x102E9) * 10 + (o.codePointAt(0)! - 0x102E0))],
    // R125 Coptic Epact tens+ones composite labels (labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/([\u{109C9}-\u{109CB}])([\u{109C0}-\u{109C8}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x109C8) * 10 + (o.codePointAt(0)! - 0x109BF))],
    // R124 Meroitic Cursive tens+ones composite labels (labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/([\u{11C63}-\u{11C65}])([\u{11C5A}-\u{11C62}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x11C62) * 10 + (o.codePointAt(0)! - 0x11C59))],
    // R123 Bhaiksuki tens+ones composite labels (labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/([\u{118EA}-\u{118EC}])([\u{118E1}-\u{118E9}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x118E9) * 10 + (o.codePointAt(0)! - 0x118E0))],
    // R122 Warang Citi tens+ones composite labels (labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/([\u{111EA}-\u{111EC}])([\u{111E1}-\u{111E9}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x111E9) * 10 + (o.codePointAt(0)! - 0x111E0))],
    // R121 Sinhala archaic tens+ones composite labels (labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/[\u{104A0}-\u{104A9}\u{11066}-\u{1106F}\u{110F0}-\u{110F9}\u{11136}-\u{1113F}\u{111D0}-\u{111D9}\u{112F0}-\u{112F9}\u{11450}-\u{11459}\u{114D0}-\u{114D9}\u{11650}-\u{11659}\u{116C0}-\u{116C9}\u{11730}-\u{11739}\u{118E0}-\u{118E9}\u{11950}-\u{11959}\u{11C50}-\u{11C59}\u{11D50}-\u{11D59}\u{11DA0}-\u{11DA9}\u{11F50}-\u{11F59}]/gu, (c) => { const cp = c.codePointAt(0)!; const base = [0x104A0, 0x11066, 0x110F0, 0x11136, 0x111D0, 0x112F0, 0x11450, 0x114D0, 0x11650, 0x116C0, 0x11730, 0x118E0, 0x11950, 0x11C50, 0x11D50, 0x11DA0, 0x11F50].find((b) => cp >= b && cp <= b + 9)!; return String(cp - base); }],
    // R80 fresh-digit labels
    [/[\u{111E1}-\u{111E9}]/gu, (c) => String(c.codePointAt(0)! - 0x111E0)],
    // R80 Sinhala archaic-digit labels
    [/([\u{1105B}-\u{1105D}])([\u{11052}-\u{1105A}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1105A) * 10 + (o.codePointAt(0)! - 0x11051))],
    // R120 Brahmi tens+ones composite labels (labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/([\u{10110}-\u{10112}])([\u{10107}-\u{1010F}])/gu, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1010F) * 10 + (o.codePointAt(0)! - 0x10106))],
    // R119 Aegean tens+ones composite labels (labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/([\u1372-\u1374])([\u1369-\u1371])/g, (_m: string, t: string, o: string) => String((t.codePointAt(0)! - 0x1371) * 10 + (o.codePointAt(0)! - 0x1368))],
    // R118 Ethiopic tens+ones composite labels (date read '', labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/([〸〹〺])([\u{E0031}-\u{E0039}])/gu, (_m: string, t: string, o: string) => String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + (o.codePointAt(0)! - 0xE0030))],
    // R117 Suzhou tens + tag-digit ones composite labels (date read '', labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/([〸〹〺])([\uA8E1-\uA8E9])/g, (_m: string, t: string, o: string) => String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + (o.codePointAt(0)! - 0xA8E0))],
    // R116 Suzhou tens + combining Devanagari ones composite labels (date read '', labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/([〸〹〺])([\u{11367}-\u{1136C}])/gu, (_m: string, t: string, o: string) => String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + (o.codePointAt(0)! - 0x11366))],
    // R115 Suzhou tens + Grantha combining ones composite labels (date read '', labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/([〸〹〺])([\u{1241E}-\u{12422}\u{1242C}-\u{12431}\u{12434}-\u{12439}\u{1244F}-\u{12455}\u{12458}\u{12459}\u{1D377}\u{1D378}])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const one = ({ 0x1241E: 1, 0x1241F: 2, 0x12420: 3, 0x12421: 4, 0x12422: 5, 0x1242C: 1, 0x1242D: 2, 0x1242E: 3, 0x1242F: 3, 0x12430: 4, 0x12431: 5, 0x12434: 1, 0x12435: 2, 0x12436: 3, 0x12437: 3, 0x12438: 4, 0x12439: 5, 0x1244F: 1, 0x12450: 2, 0x12451: 3, 0x12452: 4, 0x12453: 4, 0x12454: 5, 0x12455: 5, 0x12458: 1, 0x12459: 2, 0x1D377: 1, 0x1D378: 5 } as Record<number, number>)[cp]; return String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + one); }],
    // R114 Suzhou tens + cuneiform-variant (geshu/sharu/buru/ban2/eshe3)/tally ones composite labels (date read right, labels dropped the tens; Greek acrophonic/Roman/fraction stay ruled invalid)
    [/([〸〹〺])([\u{10881}-\u{10889}\u{108E1}-\u{108E9}\u{10B61}-\u{10B69}\u{10351}-\u{10359}\u{11151}-\u{11159}\u{11591}-\u{11599}\u{11C71}-\u{11C79}])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const one = cp - [0x10880, 0x108E0, 0x10B60, 0x10350, 0x11150, 0x11590, 0x11C70].find((b) => cp > b && cp <= b + 9)!; return String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + one); }],
    // R113 Suzhou tens + Nabataean/Hatran/Pahlavi/OldPermic/Mahajani/Siddham/Marchen ones composite labels
    [/([〸〹〺])([\u{10501}-\u{10509}\u{10531}-\u{10539}\u{10571}-\u{10579}\u{10601}-\u{10609}\u{10801}-\u{10809}\u{10841}-\u{10849}\u{10861}-\u{10869}])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const one = cp - [0x10500, 0x10530, 0x10570, 0x10600, 0x10800, 0x10840, 0x10860].find((b) => cp > b && cp <= b + 9)!; return String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + one); }],
    // R112 Suzhou tens + Elbasan/CaucasianAlbanian/Vithkuqi/LinearA/Cypriot/ImperialAramaic/Palmyrene ones composite labels
    [/([〸〹〺])([\uA981-\uA989\uAA01-\uAA09\uABC1-\uABC9\u{16A41}-\u{16A49}\u{16AD1}-\u{16AD9}\u{16B01}-\u{16B09}\u{10481}-\u{10489}])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const one = cp - [0xA980, 0xAA00, 0xABC0, 0x16A40, 0x16AD0, 0x16B00, 0x10480].find((b) => cp > b && cp <= b + 9)!; return String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + one); }],
    // R111 Suzhou tens + Javanese/Cham/Meetei/Mro/BassaVah/PahawHmong/Osmanya ones composite labels
    [/([〸〹〺])([\u1A01-\u1A09\u1951-\u1959\u1A41-\u1A49\u1B01-\u1B09\u1B81-\u1B89\u1C01-\u1C09\uA921-\uA929])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const one = cp - [0x1A00, 0x1950, 0x1A40, 0x1B00, 0x1B80, 0x1C00, 0xA920].find((b) => cp > b && cp <= b + 9)!; return String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + one); }],
    // R110 Suzhou tens + Buginese/TaiLe/TaiTham/Balinese/Sundanese/Lepcha/KayahLi ones composite labels
    [/([〸〹〺])([\uA931-\uA939\u1711-\u1719\u1731-\u1739\u1751-\u1759\u1771-\u1779\u{10E60}-\u{10E68}\u{1ECB1}\u{1ECB2}\u{1ED2F}-\u{1ED36}])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const one = cp >= 0x1ED2F ? cp - 0x1ED2D : cp - [0xA930, 0x1710, 0x1730, 0x1750, 0x1770, 0x10E5F, 0x1ECB0].find((b) => cp > b && cp <= b + 9)!; return String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + one); }],
    // R109 Suzhou tens + Rejang/Tagalog/Hanunoo/Buhid/Tagbanwa/Rumi/Siyaq-alt ones composite labels
    [/([〸〹〺])([\u{16E81}-\u{16E89}\u{10D41}-\u{10D49}\u{116D1}-\u{116D9}\u{116DB}-\u{116E3}\u{11BF1}-\u{11BF9}\u{11DE1}-\u{11DE9}\u{16131}-\u{16139}\u{16D71}-\u{16D79}\u{1CCF1}-\u{1CCF9}\u{1E5F1}-\u{1E5F9}\u{10F1D}-\u{10F21}\u{10FC5}-\u{10FC8}\u{10B58}-\u{10B5B}\u{10B78}-\u{10B7B}\u{10BA9}-\u{10BAC}\u{16E94}-\u{16E96}\u{103D1}\u{103D2}\u{10916}\u{1091A}\u{1091B}\u{10F51}\u{10CFA}\u{10CFB}\u{10AEB}\u{10AEC}\u{10320}\u{10321}\u{10A7D}\u{10A9D}\u19DA\u{12415}])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const fixed: Record<number, number> = { 0x10916: 1, 0x1091A: 2, 0x1091B: 3, 0x10F51: 1, 0x10CFA: 1, 0x10CFB: 5, 0x10AEB: 1, 0x10AEC: 5, 0x10320: 1, 0x10321: 5, 0x10A7D: 1, 0x10A9D: 1, 0x19DA: 1, 0x12415: 1 }; let one = fixed[cp]; if (one === undefined) { const zb = [0x16E80, 0x10D40, 0x116D0, 0x116DA, 0x11BF0, 0x11DE0, 0x16130, 0x16D70, 0x1CCF0].find((b) => cp > b && cp <= b + 9); if (zb !== undefined) one = cp - zb; else { const ob = [0x1E5F1, 0x10F1D, 0x10FC5, 0x10B58, 0x10B78, 0x10BA9, 0x16E94, 0x103D1].find((b) => cp >= b && cp <= b + 8)!; one = cp - ob + 1; } } return String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + one); }],
    // R108 Suzhou tens + Medefaidrin/new-Nd/OlOnal/OldSogdian/Chorasmian/Parthian/Pahlavi/Psalter/Medefaidrin-alt/OldPersian/Phoenician/Sogdian/OldHungarian/Manichaean/OldItalic/OldSouthArabian/OldNorthArabian/TaiLueTham/Cuneiform ones composite labels (date read right, labels dropped the tens)
    [/([〸〹〺])([\u{102E1}-\u{102E9}\u{1D360}-\u{1D371}\u{10107}-\u{1010F}\u1369-\u1371\u{11052}-\u{1105A}\u{10A40}-\u{10A43}\u{10858}-\u{1085A}\u{10879}-\u{1087D}\u{108FB}\u{108FC}\u{109C0}-\u{109C8}\u{11C5A}-\u{11C62}\u{1E8C7}-\u{1E8CF}\u{108A7}-\u{108AC}\u{1D2E1}-\u{1D2E9}\u{1F102}-\u{1F10A}\u3192-\u3195\u3220-\u3228\u3280-\u3288\u{1D372}-\u{1D376}\u{1EC71}-\u{1EC79}\u{1ECA3}-\u{1ECAB}\u{1ED01}-\u{1ED09}\uA6E6-\uA6EE])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const one = cp === 0x108FB ? 1 : cp === 0x108FC ? 5 : cp === 0x108AB ? 4 : cp === 0x108AC ? 5 : cp - [0x102E1, 0x1D360, 0x1D369, 0x10107, 0x1369, 0x11052, 0x10A40, 0x10858, 0x10879, 0x109C0, 0x11C5A, 0x1E8C7, 0x108A7, 0x1D2E1, 0x1F102, 0x3192, 0x3220, 0x3280, 0x1D372, 0x1EC71, 0x1ECA3, 0x1ED01, 0xA6E6].find((b) => cp >= b && cp <= b + 8)! + 1; return String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + one); }],
    // R107 Suzhou tens + Coptic-epact/counting-rod/Aegean/Ethiopic/Brahmi-number/Kharoshthi/Aramaic/Palmyrene/Hatran/Meroitic/Bhaiksuki-number/Mende/Nabataean/Mayan/digit-comma/annotation/ideograph/tally/Siyaq/Bamum ones composite labels
    [/([〸〹〺])([\u{10D31}-\u{10D39}\u{1E951}-\u{1E959}\u{16A61}-\u{16A69}\u{16AC1}-\u{16AC9}\u{16B51}-\u{16B59}\u{1E141}-\u{1E149}\u{1E2F1}-\u{1E2F9}\u{1E4F1}-\u{1E4F9}\u{1FBF1}-\u{1FBF9}\u{1D7CF}-\u{1D7D7}\u{1D7D9}-\u{1D7E1}\u{1D7E3}-\u{1D7EB}\u{1D7ED}-\u{1D7F5}\u{1D7F7}-\u{1D7FF}])/gu, (_m: string, t: string, o: string) => { const cp = o.codePointAt(0)!; const base = [0x10D30, 0x1E950, 0x16A60, 0x16AC0, 0x16B50, 0x1E140, 0x1E2F0, 0x1E4F0, 0x1FBF0, 0x1D7CE, 0x1D7D8, 0x1D7E2, 0x1D7EC, 0x1D7F6].find((b) => cp > b && cp <= b + 9)!; return String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + (cp - base)); }],
    // R106 Suzhou tens + astral Hanifi/Adlam/Mro/Tangsa/Pahawh/Nyiakeng/Wancho/NagMundari/segmented/math ones composite labels
    [/([〸〹〺])([\u1C41-\u1C49\u1C51-\u1C59\uABF1-\uABF9\u19D1-\u19D9\u1A81-\u1A89\u1A91-\u1A99\u2776-\u277E\u278A-\u2792\uA9F1-\uA9F9\uAA51-\uAA59])/g, (_m: string, t: string, o: string) => String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + ('᱁᱂᱃᱄᱅᱆᱇᱈᱉᱑᱒᱓᱔᱕᱖᱗᱘᱙꯱꯲꯳꯴꯵꯶꯷꯸꯹᧑᧒᧓᧔᧕᧖᧗᧘᧙᪁᪂᪃᪄᪅᪆᪇᪈᪉᪑᪒᪓᪔᪕᪖᪗᪘᪙❶❷❸❹❺❻❼❽❾➊➋➌➍➎➏➐➑➒꧱꧲꧳꧴꧵꧶꧷꧸꧹꩑꩒꩓꩔꩕꩖꩗꩘꩙'.indexOf(o) % 9 + 1))],
    // R105 Suzhou tens + Lepcha/OlChiki/Meetei/NewTaiLue/TaiTham/dingbat-negative/TaiLaing/Cham ones composite labels
    [/([〸〹〺])([\u07C1-\u07C9\u0DE7-\u0DEF\u1091-\u1099\u17F1-\u17F9\u2780-\u2788\u24F5-\u24FD\u2488-\u2490\uA621-\uA629\uA8D1-\uA8D9\uA901-\uA909\uA9D1-\uA9D9\u1B51-\u1B59\u1BB1-\u1BB9\u1947-\u194F])/g, (_m: string, t: string, o: string) => String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + ('߁߂߃߄߅߆߇߈߉෧෨෩෪෫෬෭෮෯႑႒႓႔႕႖႗႘႙៱៲៳៴៵៶៷៸៹➀➁➂➃➄➅➆➇➈⓵⓶⓷⓸⓹⓺⓻⓼⓽⒈⒉⒊⒋⒌⒍⒎⒏⒐꘡꘢꘣꘤꘥꘦꘧꘨꘩꣑꣒꣓꣔꣕꣖꣗꣘꣙꤁꤂꤃꤄꤅꤆꤇꤈꤉꧑꧒꧓꧔꧕꧖꧗꧘꧙᭑᭒᭓᭔᭕᭖᭗᭘᭙᮱᮲᮳᮴᮵᮶᮷᮸᮹᥇᥈᥉᥊᥋᥌᥍᥎᥏'.indexOf(o) % 9 + 1))],
    // R104 Suzhou tens + NKo/Sinhala/Shan/KhmerLek/dingbat/double/fullstop/Vai/Saurashtra/Kayah/Javanese/Balinese/Sundanese/Limbu ones composite labels
    [/([〸〹〺])([\u0A67-\u0A6F\u0AE7-\u0AEF\u0B67-\u0B6F\u0BE7-\u0BEF\u0C67-\u0C6F\u0CE7-\u0CEF\u0D67-\u0D6F\u0ED1-\u0ED9\u0F21-\u0F29\u1041-\u1049\u17E1-\u17E9\u1811-\u1819\u2081-\u2089\u2474-\u247C])/g, (_m: string, t: string, o: string) => String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + ('੧੨੩੪੫੬੭੮੯૧૨૩૪૫૬૭૮૯୧୨୩୪୫୬୭୮୯௧௨௩௪௫௬௭௮௯౧౨౩౪౫౬౭౮౯೧೨೩೪೫೬೭೮೯൧൨൩൪൫൬൭൮൯໑໒໓໔໕໖໗໘໙༡༢༣༤༥༦༧༨༩၁၂၃၄၅၆၇၈၉១២៣៤៥៦៧៨៩᠑᠒᠓᠔᠕᠖᠗᠘᠙₁₂₃₄₅₆₇₈₉⑴⑵⑶⑷⑸⑹⑺⑻⑼'.indexOf(o) % 9 + 1))],
    // R103 Suzhou tens + Indic-2/subscript/parenthesized ones composite labels
    [/([〸〹〺])([\u0967-\u096F\u09E7-\u09EF\u0E51-\u0E59\u00B9\u00B2\u00B3\u2074-\u2079\u2460-\u2468])/g, (_m: string, t: string, o: string) => String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + ('१२३४५६७८९১২৩৪৫৬৭৮৯๑๒๓๔๕๖๗๘๙¹²³⁴⁵⁶⁷⁸⁹①②③④⑤⑥⑦⑧⑨'.indexOf(o) % 9 + 1))],
    // R102 Suzhou tens + Indic/Thai/superscript/circled ones composite labels
    [/([〸〹〺])([壹貳參肆伍陸柒捌玖一二三四五六七八九1-9])/g, (_m: string, t: string, o: string) => String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + ('壹貳參肆伍陸柒捌玖一二三四五六七八九123456789'.indexOf(o) % 9 + 1))],
    // R101 Suzhou tens + CJK ones composite labels
    [/([〸〹〺])([〡〢〣〤〥〦〧〨〩])/g, (_m: string, t: string, o: string) => String((({ '〸': 10, '〹': 20, '〺': 30 } as Record<string, number>)[t]) + ('〡〢〣〤〥〦〧〨〩'.indexOf(o) + 1))],
    // R100 Suzhou tens composite labels
    [/[壹一]十([壹貳參肆伍陸柒捌玖一二三四五六七八九1-9])?/g, (_m: string, o?: string) => String(10 + (o ? ('壹貳參肆伍陸柒捌玖一二三四五六七八九123456789'.indexOf(o) % 9 + 1) : 0))],
    // R99 CJK one+plain-ten composite labels
    [/[\u{1C40}-\u{1C49}\u{1C50}-\u{1C59}\u{A620}-\u{A629}\u{A8D0}-\u{A8D9}\u{A900}-\u{A909}\u{A9D0}-\u{A9D9}\u{A9F0}-\u{A9F9}\u{1A80}-\u{1A89}\u{1A90}-\u{1A99}\u{ABF0}-\u{ABF9}\u{1E4F0}-\u{1E4F9}\u{1FBF0}-\u{1FBF9}]/gu, (c) => { const cp = c.codePointAt(0)!; const base = [0x1C40, 0x1C50, 0xA620, 0xA8D0, 0xA900, 0xA9D0, 0xA9F0, 0x1A80, 0x1A90, 0xABF0, 0x1E4F0, 0x1FBF0].find((b) => cp >= b && cp <= b + 9)!; return String(cp - base); }],
    // R81 Lepcha/OlChiki/Vai/Saurashtra/Kayah/Javanese/TaiLaing/TaiTham/Meetei/NagMundari/Segmented labels
    [/[\u{10D30}-\u{10D39}\u{1E950}-\u{1E959}\u{16A60}-\u{16A69}\u{16AC0}-\u{16AC9}\u{16B50}-\u{16B59}\u{16E80}-\u{16E89}\u{1E140}-\u{1E149}\u{1E2F0}-\u{1E2F9}\u{AA50}-\u{AA59}\u{1B50}-\u{1B59}\u{1BB0}-\u{1BB9}\u{1946}-\u{194F}\u{19D0}-\u{19D9}\u{1D7CE}-\u{1D7D7}\u{1D7D8}-\u{1D7E1}\u{1D7E2}-\u{1D7EB}\u{1D7EC}-\u{1D7F5}\u{1D7F6}-\u{1D7FF}]/gu, (c) => { const cp = c.codePointAt(0)!; const base = [0x10D30, 0x1E950, 0x16A60, 0x16AC0, 0x16B50, 0x16E80, 0x1E140, 0x1E2F0, 0xAA50, 0x1B50, 0x1BB0, 0x1946, 0x19D0, 0x1D7CE, 0x1D7D8, 0x1D7E2, 0x1D7EC, 0x1D7F6].find((b) => cp >= b && cp <= b + 9)!; return String(cp - base); }],
    // R82 Hanifi/Adlam/Mro/Tangsa/Pahawh/Medefaidrin/Nyiakeng/Wancho/Cham/Balinese/Sundanese/Limbu/NewTaiLue/Mathematical labels
    [/[\u{102E1}-\u{102E9}\u2460-\u2468\u24EA\u2474-\u247C\u2488-\u2490\u2776-\u277E\u2780-\u2788\u278A-\u2792\u24F5-\u24FD\u24FF\u2070\u00B9\u00B2\u00B3\u2074-\u2079\u2080-\u2089]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp === 0x24EA || cp === 0x24FF || cp === 0x2070) return '0'; if (cp === 0x00B9) return '1'; if (cp === 0x00B2) return '2'; if (cp === 0x00B3) return '3'; const r = [[0x102E1, 1], [0x2460, 1], [0x2474, 1], [0x2488, 1], [0x2776, 1], [0x2780, 1], [0x278A, 1], [0x24F5, 1], [0x2074, 4], [0x2080, 0]].find(([lo, v]) => cp >= lo && cp <= lo + 9 - v)!; return String(cp - r[0] + r[1]); }],
    // R83 Coptic-epact/Circled/Parenthesized/FullStop/Dingbat/DoubleCircled/Superscript/Subscript labels
    [/[\u07C0-\u07C9\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F\u0DE6-\u0DEF\u0E50-\u0E59\u0ED0-\u0ED9\u0F20-\u0F29\u1040-\u1049\u1090-\u1099\u17E0-\u17E9\u1810-\u1819\u{1D360}-\u{1D371}]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp >= 0x1D360) return String(cp <= 0x1D368 ? cp - 0x1D360 + 1 : cp - 0x1D369 + 1); const base = [0x07C0, 0x0966, 0x09E6, 0x0A66, 0x0AE6, 0x0B66, 0x0BE6, 0x0C66, 0x0CE6, 0x0D66, 0x0DE6, 0x0E50, 0x0ED0, 0x0F20, 0x1040, 0x1090, 0x17E0, 0x1810].find((b) => cp >= b && cp <= b + 9)!; return String(cp - base); }],
    // R84 NKo/Devanagari/Bengali/Gurmukhi/Gujarati/Oriya/Tamil/Telugu/Kannada/Malayalam/SinhalaLith/Thai/Lao/Tibetan/Myanmar/Shan/Khmer/Mongolian/CountingRod labels
    [/[\u{10107}-\u{1010F}\u1369-\u1371\u{11052}-\u{1105A}\u{10A40}-\u{10A43}\u{10858}-\u{1085A}\u{10879}-\u{1087D}\u{108FB}\u{108FC}]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp === 0x108FB) return '1'; if (cp === 0x108FC) return '5'; const lo = [0x10107, 0x1369, 0x11052, 0x10A40, 0x10858, 0x10879].find((b) => cp >= b && cp <= b + 8)!; return String(cp - lo + 1); }],
    // R85 Aegean/Ethiopic/Brahmi-number/Kharoshthi/Aramaic/Palmyrene/Hatran labels
    [/[\u3021-\u3029\u{109C0}-\u{109C8}\u{11C5A}-\u{11C62}\u{1E8C7}-\u{1E8CF}\u{108A7}-\u{108AC}\u{10F1D}-\u{10F21}\u{10FC5}-\u{10FC8}\u{10B58}-\u{10B5B}\u{10B78}-\u{10B7B}\u{10BA9}-\u{10BAC}\u{16E94}-\u{16E96}\u{103D1}\u{103D2}\u{10916}\u{1091A}\u{1091B}\u{10320}\u{10321}\u{10AEB}\u{10AEC}\u{10CFA}\u{10CFB}\u{10A7D}\u{10A9D}\u{10F51}\u19DA\u{1D2E0}-\u{1D2F3}\u3007\u4E00\u4E8C\u4E09\u56DB\u4E94\u516D\u4E03\u516B\u4E5D\u{1F100}-\u{1F10C}]/gu, (c) => { const cp = c.codePointAt(0)!; const cjk = '〇一二三四五六七八九'.indexOf(c); if (cjk >= 0) return String(cjk); if (cp >= 0x1D2E0 && cp <= 0x1D2F3) return String(cp - 0x1D2E0); if (cp >= 0x1F100 && cp <= 0x1F10C) return String(cp <= 0x1F101 || cp >= 0x1F10B ? 0 : cp - 0x1F101); if (cp === 0x108AB) return '4'; if (cp === 0x108AC) return '5'; if (cp === 0x10916) return '1'; if (cp === 0x1091A) return '2'; if (cp === 0x1091B) return '3'; if ([0x10320, 0x10AEB, 0x10CFA, 0x10A7D, 0x10A9D, 0x10F51, 0x19DA].includes(cp)) return '1'; if ([0x10321, 0x10AEC, 0x10CFB].includes(cp)) return '5'; const r = [[0x3021, 9], [0x109C0, 9], [0x11C5A, 9], [0x1E8C7, 9], [0x108A7, 4], [0x10F1D, 5], [0x10FC5, 4], [0x10B58, 4], [0x10B78, 4], [0x10BA9, 4], [0x16E94, 3], [0x103D1, 2]].find(([lo, max]) => cp >= lo && cp <= lo + max - 1)!; return String(cp - r[0] + 1); }],
    // R86 Hangzhou/Meroitic/Bhaiksuki-number/Mende/Nabataean/OldSogdian/Chorasmian/Parthian/Pahlavi/Psalter/Phoenician/Medefaidrin-alt/OldPersian/OldItalic/Manichaean/OldHungarian/OldSouthArabian/OldNorthArabian/Sogdian/NewTaiLueTham/Mayan/CJK/digit-comma labels
    [/[\u17F0-\u17F9\u3192-\u3195\u3220-\u3229\u3280-\u3289\u{1D372}-\u{1D376}\u{1EC71}-\u{1EC79}\u{1ECA3}-\u{1ECAB}\u{1ECB1}\u{1ECB2}\u{1ED01}-\u{1ED09}]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp >= 0x17F0 && cp <= 0x17F9) return String(cp - 0x17F0); const r = [[0x3192, 4], [0x3220, 10], [0x3280, 10], [0x1D372, 5], [0x1EC71, 9], [0x1ECA3, 9], [0x1ECB1, 2], [0x1ED01, 9]].find(([lo, max]) => cp >= lo && cp <= lo + max - 1)!; return String(cp - r[0] + 1); }],
    // R87 Khmer-Lek/annotation/parenthesized+circled-ideograph/tally/Indic+Ottoman-Siyaq labels
    [/[\uA6E6-\uA6EF\u{1018A}\u{10D40}-\u{10D49}\u{116D0}-\u{116E3}\u{11BF0}-\u{11BF9}\u{11DE0}-\u{11DE9}\u{12400}-\u{12431}\u{12434}-\u{12459}\u{12469}-\u{1246E}\u{16130}-\u{16139}\u{16D70}-\u{16D79}\u{1CCF0}-\u{1CCF9}\u{1D377}\u{1D378}\u{1E5F1}-\u{1E5FA}\u{1ED2F}-\u{1ED36}]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp === 0x1018A) return '0'; if (cp >= 0xA6E6 && cp <= 0xA6EF) return String(cp === 0xA6EF ? 0 : cp - 0xA6E5); if (cp === 0x1D377) return '1'; if (cp === 0x1D378) return '5'; if (cp >= 0x1ED2F && cp <= 0x1ED36) return String(cp - 0x1ED2D); if (cp >= 0x1E5F1 && cp <= 0x1E5FA) return String(cp === 0x1E5FA ? 0 : cp - 0x1E5F0); const nd = [0x10D40, 0x116D0, 0x116DA, 0x11BF0, 0x11DE0, 0x16130, 0x16D70, 0x1CCF0].find((b) => cp >= b && cp <= b + 9); if (nd !== undefined) return String(cp - nd); if (cp >= 0x12423) { if (cp >= 0x12469) return String(cp - 0x12465); return '23345678912334512334533444467778899992345612344552312'[cp - 0x12423 - (cp > 0x12433 ? 2 : 0)]; } const r = [[0x12400, 2, 8], [0x12408, 3, 7], [0x1240F, 4, 6], [0x12415, 1, 9], [0x1241E, 1, 5]].find(([lo, , max]) => cp >= lo && cp <= lo + max - 1)!; return String(cp - r[0] + r[1]); }],
    // R88 Bamum/Greek-zero/Cuneiform/tally/Ottoman-alt/remaining-Nd labels
    [/[\u2469-\u2473\u247D-\u2487\u2491-\u249B\u24EB-\u24F4\u24FE\u277F\u2789\u2793\u3248-\u324F\u3251-\u325F\u32B1-\u32BF]/g, (c) => { const cp = c.codePointAt(0)!; if (cp >= 0x3248 && cp <= 0x324F) return String((cp - 0x3247) * 10); const r = [[0x2469, 10, 0x2473], [0x247D, 10, 0x2487], [0x2491, 10, 0x249B], [0x24EB, 11, 0x24F4], [0x3251, 21, 0x325F], [0x32B1, 36, 0x32BF]].find(([lo, , hi]) => cp >= lo && cp <= hi); return r ? String(cp - r[0] + r[1]) : '10'; }],
    // R89 enclosed multi-digit labels
    [/[\u3038-\u303A\u32C0-\u32CB\u33E0-\u33FE\u3199-\u319C\u{1F10D}]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp === 0x1F10D) return '0'; if (cp >= 0x3038 && cp <= 0x303A) return String((cp - 0x3037) * 10); const r = [[0x32C0, 1, 0x32CB], [0x33E0, 1, 0x33FE], [0x3199, 1, 0x319C]].find(([lo, , hi]) => cp >= lo && cp <= hi)!; return String(cp - r[0] + r[1]); }],
    // R90 Hangzhou-tens/telegraph-month+day/annotation-ordinal/circled-zero-slash labels
    [/[\u1372-\u137C\u0BF0-\u0BF2\u0D70-\u0D72\u16EE-\u16F0\u{10110}-\u{10119}\u{102EA}-\u{102F3}\u{109C9}-\u{109CF}\u{1105B}-\u{11065}\u{111EA}-\u{111F4}\u{1173A}\u{1173B}\u{118EA}-\u{118F2}\u{11C63}-\u{11C6B}\u{16B5B}-\u{16B5D}\u{16E8A}-\u{16E93}]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp >= 0x16E8A && cp <= 0x16E93) return String(cp - 0x16E8A + 10); if (cp >= 0x16EE && cp <= 0x16F0) return String(cp - 0x16EE + 17); const fixed: Record<number, number> = { 0x137B: 100, 0x137C: 10000, 0x10119: 100, 0x102F3: 100, 0x11064: 100, 0x11065: 1000, 0x111F3: 100, 0x111F4: 1000, 0x0BF0: 10, 0x0BF1: 100, 0x0BF2: 1000, 0x0D70: 10, 0x0D71: 100, 0x0D72: 1000, 0x16B5B: 10, 0x16B5C: 100, 0x16B5D: 10000, 0x1173A: 10, 0x1173B: 20 }; if (fixed[cp] !== undefined) return String(fixed[cp]); const lo = [0x1372, 0x10110, 0x102EA, 0x109C9, 0x1105B, 0x111EA, 0x118EA, 0x11C63].find((b) => cp >= b && cp <= b + 8)!; return String((cp - lo + 1) * 10); }],
    // R91 additive-tens/hundreds labels
    [/[\u{103D3}-\u{103D5}\u{1085B}-\u{1085F}\u{1087E}\u{1087F}\u{108AD}-\u{108AF}\u{108FD}-\u{108FF}\u{10917}-\u{10919}\u{10A44}-\u{10A47}\u{10A9E}\u{10A9F}\u{10B5C}-\u{10B5F}\u{10B7C}-\u{10B7F}\u{10BAD}-\u{10BAF}\u{10F22}-\u{10F25}\u{10FC9}-\u{10FCB}\u{1EC7A}-\u{1EC83}\u{1ED37}]/gu, (c) => String(({ 0x1085B: 10, 0x1085C: 20, 0x1085D: 100, 0x1085E: 1000, 0x1085F: 10000, 0x1087E: 10, 0x1087F: 20, 0x108AD: 10, 0x108AE: 20, 0x108AF: 100, 0x108FD: 10, 0x108FE: 20, 0x108FF: 100, 0x10917: 10, 0x10918: 20, 0x10919: 100, 0x10A44: 10, 0x10A45: 20, 0x10A46: 100, 0x10A47: 1000, 0x10A9E: 10, 0x10A9F: 20, 0x103D3: 10, 0x103D4: 20, 0x103D5: 100, 0x10B5C: 10, 0x10B5D: 20, 0x10B5E: 100, 0x10B5F: 1000, 0x10B7C: 10, 0x10B7D: 20, 0x10B7E: 100, 0x10B7F: 1000, 0x10BAD: 10, 0x10BAE: 20, 0x10BAF: 100, 0x10F22: 10, 0x10F23: 20, 0x10F24: 30, 0x10F25: 100, 0x10FC9: 10, 0x10FCA: 20, 0x10FCB: 100, 0x1EC7A: 10, 0x1EC7B: 20, 0x1EC7C: 30, 0x1EC7D: 40, 0x1EC7E: 50, 0x1EC7F: 60, 0x1EC80: 70, 0x1EC81: 80, 0x1EC82: 90, 0x1EC83: 100, 0x1ED37: 10 } as Record<number, number>)[c.codePointAt(0)!])],
    // R92 Aramaic/Palmyrene/Nabataean/Hatran/Phoenician/Kharoshthi/OldNorthArabian/OldPersian/Parthian/Pahlavi/Psalter/OldSogdian/Chorasmian/Siyaq tens labels
    [/([壹貳參肆伍陸柒捌玖一二三四五六七八九1-9])拾([壹貳參肆伍陸柒捌玖一二三四五六七八九1-9])?/g, (_m: string, t: string, o?: string) => String((('壹貳參肆伍陸柒捌玖一二三四五六七八九123456789'.indexOf(t) % 9 + 1) * 10) + (o ? ('壹貳參肆伍陸柒捌玖一二三四五六七八九123456789'.indexOf(o) % 9 + 1) : 0))],
    // R98 CJK digit+formal-ten composite labels
    [/([拾卄念廿卅丗])([壹貳參肆伍陸柒捌玖1-9])/g, (_m: string, t: string, o: string) => String((({ '拾': 10, '卄': 20, '念': 20, '廿': 20, '卅': 30, '丗': 30 } as Record<string, number>)[t]) + ('壹貳參肆伍陸柒捌玖123456789'.indexOf(o) % 9 + 1))],
    // R97 CJK formal-ten composite labels
    [/[\u{10E60}-\u{10E7A}\u{10F52}-\u{10F54}\u{10CFC}-\u{10CFF}\u{10A7E}\u{10AED}-\u{10AEF}\u{10322}\u{10323}\u62FE\u5EFF\u5345\u534C\u4F70\u4EDF\u842C]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp >= 0x10E60 && cp <= 0x10E68) return String(cp - 0x10E5F); if (cp >= 0x10E69 && cp <= 0x10E71) return String((cp - 0x10E68) * 10); if (cp >= 0x10E72 && cp <= 0x10E7A) return String((cp - 0x10E71) * 100); return String(({ 0x10F52: 10, 0x10F53: 20, 0x10F54: 100, 0x10CFC: 10, 0x10CFD: 50, 0x10CFE: 100, 0x10CFF: 1000, 0x10A7E: 50, 0x10AED: 10, 0x10AEE: 20, 0x10AEF: 100, 0x10322: 10, 0x10323: 50, 0x62FE: 10, 0x5EFF: 20, 0x5345: 30, 0x534C: 40, 0x4F70: 100, 0x4EDF: 1000, 0x842C: 10000 } as Record<number, number>)[cp]); }],
    // R93 Rumi/Sogdian/OldHungarian/OldSouthArabian/Manichaean/OldItalic/CJK-formal labels
    [/[\u58F9\u8CB3\u53C3\u8086\u4F0D\u9678\u67D2\u634C\u7396\u5FF5\u5344\u4E17\u{A8E0}-\u{A8E9}\u{11366}-\u{1136C}\u{E0030}-\u{E0039}]/gu, (c) => { const cp = c.codePointAt(0)!; if (cp >= 0xA8E0 && cp <= 0xA8E9) return String(cp - 0xA8E0); if (cp >= 0x11366 && cp <= 0x1136C) return String(cp - 0x11366); if (cp >= 0xE0030 && cp <= 0xE0039) return String(cp - 0xE0030); return String(({ 0x58F9: 1, 0x8CB3: 2, 0x53C3: 3, 0x8086: 4, 0x4F0D: 5, 0x9678: 6, 0x67D2: 7, 0x634C: 8, 0x7396: 9, 0x5FF5: 20, 0x5344: 20, 0x4E17: 30 } as Record<number, number>)[cp]); }],
    // R94 CJK-formal/combining/tag-digit labels
    [/([23])?\u5341([1-9])?/g, (_m: string, t?: string, o?: string) => String((t ? Number(t) : 1) * 10 + (o ? Number(o) : 0))],
    // R96 CJK-composite labels
    [/\u{1F51F}/gu, '10'],
    // R96 keycap-ten labels
    [/[\u2801\u2803\u2809\u2819\u2811\u280B\u281B\u2813\u280A\u281A\u2680-\u2685\u5341]/gu, (c) => String(({ 0x2801: 1, 0x2803: 2, 0x2809: 3, 0x2819: 4, 0x2811: 5, 0x280B: 6, 0x281B: 7, 0x2813: 8, 0x280A: 9, 0x281A: 0, 0x5341: 10 } as Record<number, number>)[c.codePointAt(0)!] ?? (c.codePointAt(0)! - 0x267F))],
    // R95 Braille/die-face/CJK-ten labels
    [/(\d)\uFE0F?\u20E3/g, '$1'],
    // R95 keycap-digit labels
    [/(?<!\d)(\d{1,2})[_-](\d{1,2})[_-](\d{4})(?!\d)/g, '$1/$2/$3'],
  ]);
  const match = cleaned50 // R48 en/em-dash labels
    // Round11: year-first slash/dot labels ("2026/12/21", "2026.12.21")
    // extracted nothing though normalizeDateToISO reads them.
    // R42: month-name ('حصة 21 ديسمبر 2026', 'Dec 21, 2026') and
    // 2-digit-year ('21/12/26') labels extracted nothing either.
    // R43: ordinal/month-first-Arabic/German-abbrev/Levantine and
    // 2-digit-year month-name labels extracted nothing.
    .match(/(\d{4}[./-]\d{1,2}[./-]\d{1,2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}[\s./-]+(?:يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر|كانون الثاني|كانون الأول|شباط|آذار|نيسان|أيار|حزيران|تموز|آب|أيلول|تشرين الأول|تشرين الثاني|january|february|march|april|may|june|july|august|september|october|november|december|januar|februar|märz|mai|juni|juli|oktober|dezember|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|mär|okt|dez)\.?[\s./-]+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)?\.?[\s./-]+(?:of\s+)?(?:يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر|كانون الثاني|كانون الأول|شباط|آذار|نيسان|أيار|حزيران|تموز|آب|أيلول|تشرين الأول|تشرين الثاني|january|february|march|april|may|june|july|august|september|october|november|december|januar|februar|märz|mai|juni|juli|oktober|dezember|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|mär|okt|dez)\.?[,،]?[\s./-]+'?\d{2,4}|(?:يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر|كانون الثاني|كانون الأول|شباط|آذار|نيسان|أيار|حزيران|تموز|آب|أيلول|تشرين الأول|تشرين الثاني|january|february|march|april|may|june|july|august|september|october|november|december|januar|februar|märz|mai|juni|juli|oktober|dezember|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|mär|okt|dez)\.?[\s./-]+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?[,،]?[\s./-]+'?\d{2,4})/i); // R45 slash/dot/dash + year-first month-name labels
  if (match) return normalizeDateToISO(match[1]);
  // R46: underscore/space numeric ('حصة 21_12_2026'), Roman-month
  // ('21/XII/2026') and Arabic من ('٢١ من ديسمبر ٢٠٢٦') labels
  // extracted nothing — normalizeDateToISO validates the capture.
  const alt46 = cleaned50.match(/(\d{8}|\d{4}[|,]\d{1,2}[|,]\d{1,2}|\d{1,2}[|,]\d{1,2}[|,]\d{2,4}|\d{4}[_ ]\d{1,2}[_ ]\d{1,2}|\d{1,2}[_ ]\d{1,2}[_ ]\d{2,4}|\d{1,2}[/.\s-]+(?:xii|xi|x|ix|viii|vii|vi|v|iv|iii|ii|i)[/.\s-]+\d{2,4}|(?:xii|xi|x|ix|viii|vii|vi|v|iv|iii|ii|i)[/.\s-]+\d{1,2}[/.\s-]+\d{2,4}|\d{4}[/.\s-]+(?:xii|xi|x|ix|viii|vii|vi|v|iv|iii|ii|i)[/.\s-]+\d{1,2}|\d{1,2}\s+من\s+\S+\s+\d{2,4})/i);
  return alt46 ? normalizeDateToISO(alt46[1]) : '';
};


// Hang regression 2026-12-22: the raw extractor runs ~250us of
// synthetic-round regex chains per call (desktop; several x on the
// phone WebView) and due-cycle computation calls it per payment
// lesson-date label, per student surface, on every array-identity
// change during startup hydration. Labels repeat (same lesson dates
// across students/records), and the function is pure, so memoize
// primitive inputs in a bounded cache. Objects bypass (identity /
// custom toString could collide); cache clears wholesale at the cap
// instead of growing with imported junk labels.
const extractLessonLabelIsoDateCache = new Map<string, string>();
export const extractLessonLabelIsoDate = (label: unknown): string => {
  const kind = typeof label;
  if (kind !== 'string' && kind !== 'number' && kind !== 'boolean' && label !== null && label !== undefined) {
    return extractLessonLabelIsoDateRaw(label);
  }
  const key = kind + ':' + String(label);
  const hit = extractLessonLabelIsoDateCache.get(key);
  if (hit !== undefined) return hit;
  const value = extractLessonLabelIsoDateRaw(label);
  if (extractLessonLabelIsoDateCache.size >= 4096) extractLessonLabelIsoDateCache.clear();
  extractLessonLabelIsoDateCache.set(key, value);
  return value;
};

// Round11: a recorded price/fee stored as a string ("400", legacy
// import/sync) is the same recorded money getStudentCyclePricing
// already honours via Number() — typeof-number guards elsewhere
// called it "missing"/0, dropping reminders and re-pricing history.
// Booleans/objects are not money; non-finite/negative read as none.
const recordedMoney = (v: unknown): number => {
  // Round26: grouped/Arabic-digit recorded money ('1,000', '٥٠٠')
  // read as missing/0 via Number() — a priced group warned as
  // unpriced and its cycle priced at 0. parseHumanNumber reads
  // every recorded form; boolean/missing stays 0, never invented.
  const n = parseHumanNumber(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const recordedPaidMoney = (v: unknown): number => recordedMoney(v);
// Round28: the same recorded-form reading for counts (bundleSize,
// cycleLength, session numbers) and signed finance amounts —
// Number('٤')/Number('1,600') read as 0/NaN while Number(true)
// invented 1 across advance-credit, prorate, startup reconcile,
// the due-cycle entry, forecast/reports and FIFO.
const recordedCount = (v: unknown): number => {
  const n = Math.floor(parseHumanNumber(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const signedMoney = (v: unknown): number => {
  const n = parseHumanNumber(v);
  return Number.isFinite(n) ? n : 0;
};
const boolishFlag = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase())); // R33
const trimId = (v: unknown): string => typeof v === 'string' ? v.trim()
  : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const realLessonIds = (ids?: unknown): string[] => [...new Set(
  (Array.isArray(ids) ? ids : []).map(trimId).filter(id => id && !id.startsWith('virtual_')))];
const entryForStudent = (map: any, studentId: string): any => {
  if (!map || typeof map !== 'object') return undefined;
  if (map[studentId] !== undefined) return map[studentId];
  const key = Object.keys(map).find(k => k.trim() === trimId(studentId));
  return key ? map[key] : undefined;
};
// Review23 round15: stored status/type tokens arrive capitalised or
// padded (" Paid ", "Advance_Payment") — raw compares re-billed them.
// R33: Arabic recorded tokens are the same state (مدفوع paid,
// معفي exempted, مكتملة completed, ملغاة cancelled — a مدفوع record
// re-billed and a ملغاة lesson kept owing), and space/hyphen
// spellings equal the underscored canonical (advance payment,
// custom bundle, per-lesson, not yet).
// R58: تم سداد المبلغ/settled the bill re-billed, لسه عليها فلوس
// owing, دفعت خمسة في المية partial, حاضرة من البداية present,
// Microsoft Teams/حصة زووم online, حصة وش لوش offline, اتلغت من
// عندهم cancelled, حصة مجانية بالكامل exempt, مرتب المدرسة/
// مصاريف مواصلات finance categories, كل تسعتاشر/عشرين/تمانين/
// تسعين frequencies read unknown/monthly.
// R59: الفلوس وصلت خلاص/payment received in full re-billed, المبلغ
// لسه مستحق owing, partially settled/سددت نصف المبلغ partial,
// attended the whole lesson present, جوجل ميت/per Google Meet
// online, حصة في المقر offline, الحصة اتلغت خلاص cancelled,
// هدية مني exempt, additional income/عوائد الاستثمار/إيجار السنتر
// finance categories, كل واحد وعشرين/خمسة وعشرين/مية/ميتين
// frequencies read unknown/monthly.
// R60: تم استلام الفلوس/alles beglichen re-billed, المبلغ ما
// اتحولش/balance remaining owing, حوّلت جزء من المبلغ partial,
// كانت موجودة طول الحصة present, غيبت عن الحصة absent, حصة
// مكالمة فيديو online, حصة حضورية في السنتر offline, اتلغت
// الحصة النهاردة cancelled, complimentary lesson exempt,
// مبيعات الكتب/عائد الإعلانات/أجرة القاعة/تأمين صحي finance
// categories, كل اتنين وعشرين/تلتمية frequencies unknown/monthly.
// R61: استلمت المبلغ كامل/المبلغ اتحول خلاص re-billed, amount not
// yet paid owing, دفعت مبلغ على الحساب partial, present throughout
// present, غابت النهاردة absent, حصة عن بعد بالفيديو online, حصة
// في الفصل offline, Stunde findet nicht statt cancelled, حصة بدون
// رسوم exempt, مبيعات المذكرات/cleaning costs finance categories,
// كل سبعة وعشرين/تلاتين/أربعمية frequencies unknown/monthly.
// R62: تم تحويل المبلغ بالكامل/الفلوس بقت عندي re-billed, لسه المبلغ
// ما وصلش owing, دفعت دفعة أولى partial, حضرت من أول الحصة present,
// ما جاتش الحصة absent, حصة لايف أونلاين online, in-person class
// session offline, der Unterricht fällt heute aus cancelled, حصة
// مجانا من غير مقابل exempt, مبيعات الكورسات/hospitality costs
// finance categories, كل اتنين وتلاتين/ستمية frequencies monthly.
// R63: الفلوس دخلت جيبي/وصلني التحويل كامل re-billed, لسه الحساب
// ما اتسددش owing, دفعت أول قسط partial, حضرت الدرس كامل present,
// ما حضرتش درس النهاردة absent, حصة عبر الإنترنت مباشرة online,
// on-site lesson offline, der Termin wurde gestrichen cancelled,
// حصة من غير فلوس خالص exempt, دخل الدروس الخصوصية/marketing
// expenses finance categories, كل أربعة وتلاتين/سبعمية frequencies.
// R65: استلمت فلوس الحصة كاملة/وصلني المبلغ على المحفظة re-billed,
// لسه ما دفعتش حاجة owing, دفعت نص المبلغ partial, حضرت الحصة كلها
// من الأول للآخر present, ما جاتش الحصة خالص absent, حصة لايف على
// زوم online, حصة في السنتر offline, der Unterricht ist ausgefallen
// cancelled, completely free lesson exempt, دخل حصص التقوية/مصاريف
// المواصلات finance categories, كل واحد وأربعين/تسعمية frequencies.
// R86: قبضت فلوس الحصة كلها/فلوس الحصة وصلتني كلها
// re-billed, لسه تمن الحصة ما وصلنيش خالص owing, دفع
// سبعتاشر تمن الحصة بس partial, حضر من أول لحظة في
// الدرس present, ما ظهرش في درس النهاردة خالص absent,
// درس لايف عبر ديسكورد online, وجاهية في مقر الأكاديمية
// الخاصة offline, اتمسح من الجدول الزمني cancelled,
// دراسة مجانية تماما exempt, دخل بيع الاختبارات/مصاريف
// شراء الكراسات finance categories, كل سبعة وسبعين
// شهر/ستة وسبعين يوم/اتناشر سنة وست شهور frequencies.
// R92: استلمت مبلغ الحصة كاملة re-billed, لسه مبلغ
// الحصة ما وصلنيش أبدا owing (AR already read —
// EN/DE fresh), دفع تلاتة وعشرين تمن الحصة بس
// partial, حضر من أول ثانية في الحصة present (R90
// kin already read — DE der Stunde fresh), ما طلعش
// في الحصة النهاردة خالص absent, درس لايف عبر
// جوتوميتينج online, وجاهية في مقر المدرسة الكندية
// offline, اتحذف من جدول الحصص cancelled, منحة
// مجانية تماما exempt (AR already read — EN/DE
// fresh), دخل بيع الدروس الصوتية/مصاريف شراء
// الأقلام الحبر finance categories, كل تلاتة
// وتمانين شهر/اتنين وتمانين يوم/تمنتاشر سنة وست
// شهور frequencies.
// R97: قبضت مبلغ الحصة بالكامل re-billed, لسه فلوس
// الحصة ما اتبعتليش خالص owing, دفع تمانية وعشرين
// تمن الحصة بس partial, حضر من لحظة بداية المحاضرة
// present, ما حضرش المحاضرة النهاردة خالص absent,
// درس لايف عبر جوتو online, وجاهية في مقر المدرسة
// اليابانية offline, انشال من جدول الحصص
// cancelled, معسكر مجاني تماما exempt, دخل بيع
// الحوارات الصوتية/مصاريف شراء البراجل finance
// categories, كل تمانية وتمانين شهر/سبعة وتمانين
// يوم/تلاتة وعشرين سنة وست شهور frequencies.
// R98: استلمت مبلغ الدرس بالكامل re-billed, لسه فلوس
// الحصة ما وصلتليش خالص owing, دفع تسعة وعشرين
// تمن الحصة بس partial, حضر من لحظة بداية الندوة
// present, ما حضرش الندوة النهاردة خالص absent,
// درس لايف عبر تشايم online, وجاهية في مقر المدرسة
// الكورية offline, انلغى من جدول الحصص
// cancelled, ملتقى مجاني تماما exempt, دخل بيع
// المناقشات الصوتية/مصاريف شراء المناقل finance
// categories, كل تسعة وتمانين شهر/تمانية وتمانين
// يوم/أربعة وعشرين سنة وست شهور frequencies.
// R99: قبضت مبلغ الدرس كاملا re-billed, لسه فلوس
// الحصة ما جاتليش خالص owing, دفع تلاتين تمن
// الحصة بس partial, حضر من لحظة بداية الورشة
// present, ما حضرش الورشة النهاردة خالص absent,
// درس لايف عبر لايف ستورم online, وجاهية في مقر
// المدرسة الصينية offline, انمسح من جدول الحصص
// cancelled, حلقة مجانية تماما exempt, دخل بيع
// التلخيصات الصوتية/مصاريف شراء المثلثات finance
// categories, كل تسعين شهر/تسعة وتمانين يوم/خمسة
// وعشرين سنة وست شهور frequencies.
// R108: قبضت مبلغ الحصة/المحاضرة التدريبية كاملا re-billed,
// لسه فلوس الحصة ما اتفهرستليش/ما اتبوبتليش خالص owing,
// دفع تسعة وتلاتين تمن الحصة بس partial, حضر من لحظة
// بداية المجلس present, ما حضرش المجلس النهاردة خالص
// absent, درس لايف عبر لايكي online, وجاهية في مقر
// المدرسة الإستونية/اللاتفية offline, اتزاح/اتدفع من
// جدول الحصص cancelled, جلسة مجانية تماما exempt
// (منتدى/مؤتمر مجاني already read — swapped), دخل بيع
// الأناشيد الصوتية/مصاريف شراء المبارد finance
// categories, كل تسعة وتسعين شهر/تمانية وتسعين
// يوم/أربعة وتلاتين سنة وست شهور frequencies.
// R142: قبضت مبلغ التجمع/اللقاء التأسيسي بالكامل
// re-billed (التمكيني already read — neighbour),
// لسه فلوس الحصة ما اتلهبتليش/ما اتشعللتليش خالص owing,
// دفع تلاتة وسبعين تمن الحصة بس partial, حضر من لحظة
// بداية التجمع/اللقاء التأسيسي present, ما حضرش التجمع/
// اللقاء التأسيسي النهاردة خالص absent, درس لايف عبر مامبل/
// تطبيق مامبل online, وجاهية في مقر المدرسة
// البرازيلية/الفنزويلية offline (الغيانية/السورينامية
// already read — neighbours), اترعب من جدول الحصص
// cancelled, تجمع/لقاء تأسيسي مجاني بالكامل exempt,
// عوائد بيع روايات رومانسية/تكاليف شراء دفاتر ملاحظات
// finance categories, كل مائة وتلاتة وتلاتين شهر/مائة
// واتنين وتلاتين يوم/تمانية وستين سنة وست شهور frequencies.
// R146: قبضت مبلغ التجمع/اللقاء التوعوي بالكامل
// re-billed (التثقيفي already read — neighbour),
// لسه فلوس الحصة ما اشتعلتليش/ما اتحمرتليش خالص owing
// (اتقدت/اتجمرت R145 + اتوهجت/اتلهبت already read —
// swapped), دفع سبعة وسبعين تمن الحصة بس partial, حضر
// من لحظة بداية التجمع/اللقاء التوعوي present, ما حضرش
// التجمع/اللقاء التوعوي النهاردة خالص absent, حصة لايف
// عبر جوتو ميتينج/تطبيق جوتو ميتينج online (درس لايف
// عبر جوتو ميتينج already read — swapped), وجاهية في
// مقر المدرسة الباراغوانية/الأوروغوانية offline
// (التشيلية/الأرجنتينية already read — neighbours),
// اتهز من جدول الحصص cancelled (اتزحزح R138 already
// read — swapped), تجمع/لقاء توعوي مجاني بالكامل
// exempt, عوائد بيع روايات رعب/تكاليف شراء مساطر
// معدنية finance categories, كل مائة وسبعة وتلاتين
// شهر/مائة وستة وتلاتين يوم/اتنين وسبعين سنة وست
// شهور frequencies.
// R151: قبضت مبلغ التجمع/اللقاء التمهيدي بالكامل
// re-billed (الإعدادي R150 + التوجيهي R149 already read —
// neighbours), لسه فلوس الحصة ما اترقرقتليش/ما
// اتزهرتليش خالص owing (اترونقت/اتوهجت/اتضوت/
// hervoraufgeflackert already read — swapped), دفع
// اتنين وتمانين تمن الحصة بس partial, حضر بداية
// التجمع/اللقاء التمهيدي present (حضر بداية التجمع
// الإعدادي already read — neighbour), ما حضرش
// التجمع/اللقاء التمهيدي خالص absent, حصة لايف عبر
// تطبيق لايف ستورم/بيج بلو باتن online (bare عبر لايف
// ستورم already read — swapped), وجاهية في مقر
// المدرسة الأوغندية/التنزانية offline
// (النيجيرية/الإثيوبية R150 already read —
// neighbours), اتكحت/اتسلخ من جدول الحصص cancelled
// (اتحش/اتقشط already read — swapped), تجمع/لقاء
// تمهيدي مجاني بالكامل exempt (preparatory free
// already read — neighbour), Geschichtsromane
// Verkaufserlöse/تكاليف شراء مناشير معدنية finance
// categories (روايات تاريخية already signed —
// neighbour), كل مائة واتنين وأربعين شهر/مائة وواحد
// وأربعين يوم/سبعة وسبعين سنة وست شهور frequencies.
// R164: قبضت مبلغ التجمع/اللقاء البيئي/الصحي
// بالكامل re-billed (السياسي/الاقتصادي R163 already
// read — neighbours), لسه فلوس الحصة ما اتهزهزليش/ما
// اتنططليش خالص owing (اتدغدغ/اتكركب/vibrated kin
// probe-failed fresh; quivered/shuddered held),
// دفع خمسة وتسعين تمن الحصة بس partial, حضر بداية
// التجمع/اللقاء البيئي/الصحي present, ما حضرش
// التجمع/اللقاء البيئي/الصحي خالص absent, حصة لايف
// على ديميو/هوبين online (إيرميت R163 already
// read — neighbour; live via hopin probe-held),
// وجاهية في مقر المدرسة النيجرية/البوركينية
// offline (البنينية/التوغولية R163 already read —
// neighbours), اتجلّى/اتورنش من جدول الحصص
// cancelled (اتلمّع/polished probe-held — swapped;
// varnished/galvanized kin probe-failed fresh),
// تجمع/لقاء بيئي/صحي مجاني بالكامل exempt,
// Generationenromane/Schelmenromane Verkaufserlöse/
// تكاليف شراء مفصلات/مقابض معدنية finance
// categories (Entwicklungsromane/صواميل already
// signed — neighbours), كل مائة وخمسة وخمسين
// شهر/مائة وأربعة وخمسين يوم/تسعين سنة وست شهور
// frequencies.
const R164_TOK: Record<string, string> = {
  "قبضت_مبلغ_التجمع_البيئي_بالكامل": "paid", "استلمت_مبلغ_التجمع_البيئي_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_البيئي_بالكامل": "paid", "استلمت_مبلغ_اللقاء_البيئي_بالكامل": "paid",
  "قبضت_مبلغ_التجمع_الصحي_بالكامل": "paid", "استلمت_مبلغ_التجمع_الصحي_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_الصحي_بالكامل": "paid", "استلمت_مبلغ_اللقاء_الصحي_بالكامل": "paid",
  "collected_the_environmental_gathering_amount_in_full": "paid", "received_the_environmental_gathering_amount_in_full": "paid",
  "collected_the_environmental_meeting_amount_in_full": "paid", "received_the_environmental_meeting_amount_in_full": "paid",
  "collected_the_health_gathering_amount_in_full": "paid", "received_the_health_gathering_amount_in_full": "paid",
  "collected_the_health_meeting_amount_in_full": "paid", "received_the_health_meeting_amount_in_full": "paid",
  "umwelttreffenbeitrag_komplett_bekommen": "paid", "umweltbegegnungsbeitrag_komplett_bekommen": "paid",
  "gesundheitstreffenbeitrag_komplett_bekommen": "paid", "gesundheitsbegegnungsbeitrag_komplett_bekommen": "paid",
  "لسه_فلوس_الحصه_ما_اتهزهزليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اتهزهزليش_خالص": "not_paid",
  "لسه_فلوس_الحصه_ما_اتنططليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اتنططليش_خالص": "not_paid",
  "session_money_has_still_not_vibrated_for_me_at_all": "not_paid", "lesson_money_has_still_not_vibrated_for_me_at_all": "not_paid",
  "session_money_has_still_not_shaken_for_me_at_all": "not_paid", "lesson_money_has_still_not_shaken_for_me_at_all": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgebrummt_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgebrummt_worden": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgesurrt_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgesurrt_worden": "not_paid",
  "دفع_خمسه_وتسعين_تمن_الحصه_بس": "partial", "paid_a_ninety_fifth_of_the_lesson_price": "partial",
  "nur_ein_fünfundneunzigstel_des_stundenpreises_bezahlt": "partial", "حضر_بدايه_التجمع_البيئي": "present",
  "حضر_بدايه_اللقاء_البيئي": "present", "حضر_بدايه_التجمع_الصحي": "present",
  "حضر_بدايه_اللقاء_الصحي": "present", "حضر_من_لحظه_بدايه_التجمع_البيئي": "present",
  "حضر_من_لحظه_بدايه_اللقاء_البيئي": "present", "حضر_من_لحظه_بدايه_التجمع_الصحي": "present",
  "حضر_من_لحظه_بدايه_اللقاء_الصحي": "present", "present_from_the_moment_the_environmental_gathering_started": "present",
  "present_from_the_moment_the_environmental_meeting_started": "present", "present_from_the_moment_the_health_gathering_started": "present",
  "present_from_the_moment_the_health_meeting_started": "present", "ab_dem_moment_des_umwelttreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_umweltbegegnungsbeginns_anwesend": "present", "ab_dem_moment_des_gesundheitstreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_gesundheitsbegegnungsbeginns_anwesend": "present", "ما_حضرش_التجمع_البيئي_خالص": "absent",
  "ما_حضرش_اللقاء_البيئي_خالص": "absent", "ما_حضرش_التجمع_الصحي_خالص": "absent",
  "ما_حضرش_اللقاء_الصحي_خالص": "absent", "ما_حضرش_التجمع_البيئي_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_البيئي_النهارده_خالص": "absent", "ما_حضرش_التجمع_الصحي_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_الصحي_النهارده_خالص": "absent", "did_not_attend_the_environmental_gathering_at_all_today": "absent",
  "did_not_attend_the_environmental_meeting_at_all_today": "absent", "did_not_attend_the_health_gathering_at_all_today": "absent",
  "did_not_attend_the_health_meeting_at_all_today": "absent", "war_überhaupt_nicht_bei_der_heutigen_umweltveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_umwelttreffen": "absent", "war_überhaupt_nicht_bei_der_heutigen_gesundheitsveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_gesundheitstreffen": "absent", "حصه_لايف_علي_ديميو": "online",
  "حصه_مباشره_عبر_تطبيق_ديميو": "online", "درس_مباشر_علي_ديميو": "online",
  "حصه_لايف_عبر_تطبيق_ديميو": "online", "درس_لايف_عبر_تطبيق_ديميو": "online",
  "حصه_لايف_علي_هوبين": "online", "حصه_مباشره_عبر_تطبيق_هوبين": "online",
  "درس_مباشر_علي_هوبين": "online", "حصه_لايف_عبر_تطبيق_هوبين": "online",
  "درس_مباشر_علي_هوب_إن": "online", "live_lesson_via_the_demio_app": "online",
  "online_lesson_via_demio_app": "online", "live_lesson_via_demio": "online",
  "online_lesson_via_the_hopin_app": "online", "live_lesson_via_hop_in": "online",
  "online_lesson_via_hop_in_app": "online", "online_stunde_über_demio_app": "online",
  "live_stunde_über_die_demio_app": "online", "live_stunde_über_hopin_app": "online",
  "online_stunde_über_die_hopin_app": "online", "وجاهيه_في_مقر_المدرسه_النيجريه": "offline",
  "حضوري_في_مقر_المدرسه_النيجريه": "offline", "وجاهيه_في_مقر_المدرسه_البوركينيه": "offline",
  "حضوري_في_مقر_المدرسه_البوركينيه": "offline", "face_to_face_at_the_nigerien_school": "offline",
  "präsenz_in_der_nigrischen_schule": "offline", "face_to_face_at_the_burkinabe_school": "offline",
  "präsenz_in_der_burkinischen_schule": "offline", "اتجلي_من_جدول_الحصص": "cancelled",
  "اتورنش_من_جدول_الحصص": "cancelled", "was_varnished_off_the_schedule": "cancelled",
  "aus_dem_stundenplan_abgeschmirgelt_worden": "cancelled", "was_galvanized_off_the_schedule": "cancelled",
  "aus_dem_stundenplan_abgehobelt_worden": "cancelled", "تجمع_بيئي_مجاني_بالكامل": "exempted",
  "لقاء_بيئي_مجاني_بالكامل": "exempted", "تجمع_صحي_مجاني_بالكامل": "exempted",
  "لقاء_صحي_مجاني_بالكامل": "exempted", "completely_free_environmental_gathering": "exempted",
  "wholly_free_environmental_gathering": "exempted", "completely_free_environmental_meeting": "exempted",
  "wholly_free_environmental_meeting": "exempted", "completely_free_health_gathering": "exempted",
  "wholly_free_health_gathering": "exempted", "completely_free_health_meeting": "exempted",
  "wholly_free_health_meeting": "exempted", "völlig_kostenlose_umweltveranstaltung": "exempted",
  "gänzlich_kostenloses_umwelttreffen": "exempted", "völlig_kostenloses_umwelttreffen": "exempted",
  "gänzlich_kostenlose_gesundheitsveranstaltung": "exempted", "gänzlich_kostenloses_gesundheitstreffen": "exempted",
  "völlig_kostenlose_gesundheitsveranstaltung": "exempted", "generationenromane_verkaufserlöse": "income",
  "schelmenromane_verkaufserlöse": "income", "stadtromane_verkaufserlöse": "income",
  "bergromane_verkaufserlöse": "income", "inselromane_verkaufserlöse": "income",
  "waldromane_verkaufserlöse": "income", "تكاليف_شراء_مفصلات_معدنيه": "expense",
  "metal_hinges_purchase_costs": "expense", "metallscharniere_anschaffungskosten": "expense",
  "تكاليف_شراء_مقابض_معدنيه": "expense", "metal_handles_purchase_costs": "expense",
  "metallgriffe_anschaffungskosten": "expense", "كل_مائه_وخمسه_وخمسين_شهر": "every_155_months",
  "كل_مائه_وخمسه_وخمسون_شهر": "every_155_months", "every_one_hundred_fifty_five_months": "every_155_months",
  "alle_einhundertfünfundfünfzig_monate": "every_155_months", "كل_مائه_وأربعه_وخمسين_يوم": "every_154_days",
  "every_one_hundred_fifty_four_days": "every_154_days", "alle_einhundertvierundfünfzig_tage": "every_154_days",
  "كل_تسعين_سنه_وست_شهور": "every_1086_months", "every_ninety_years_and_six_months": "every_1086_months",
  "alle_neunzig_jahre_und_sechs_monate": "every_1086_months", "كل_مائه_وأربعه_وخمسون_يوم": "every_154_days",
};
// R163: قبضت مبلغ التجمع/اللقاء السياسي/الاقتصادي
// بالكامل re-billed (الديني/الوطني R162 already
// read — neighbours), لسه فلوس الحصة ما اتدغدغليش/ما
// اتكركبليش خالص owing (اترجف/اتلجلج/throbbed kin
// probe-failed fresh), دفع أربعة وتسعين تمن
// الحصة بس partial, حضر بداية التجمع/اللقاء
// السياسي/الاقتصادي present, ما حضرش التجمع/اللقاء
// السياسي/الاقتصادي خالص absent, حصة لايف على
// إيرميت/ايرميت online (إي زد تولكس R162 already
// read — neighbour), وجاهية في مقر المدرسة
// البنينية/التوغولية offline (الإيفوارية/الليبيرية
// R162 already read — neighbours), اتنعّم/اتحفّ من
// جدول الحصص cancelled (اتشحذ/اتدعك/buffed kin
// probe-failed fresh), تجمع/لقاء سياسي/اقتصادي
// مجاني بالكامل exempt, Entwicklungsromane/
// Bildungsromane Verkaufserlöse/تكاليف شراء صواميل/
// أسلاك معدنية finance categories (Spionageromane/
// مسامير already signed — neighbours), كل مائة
// وأربعة وخمسين شهر/مائة وتلاتة وخمسين يوم/تسعة
// وتمانين سنة وست شهور frequencies.
const R163_TOK: Record<string, string> = {
  "قبضت_مبلغ_التجمع_السياسي_بالكامل": "paid", "استلمت_مبلغ_التجمع_السياسي_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_السياسي_بالكامل": "paid", "استلمت_مبلغ_اللقاء_السياسي_بالكامل": "paid",
  "قبضت_مبلغ_التجمع_الاقتصادي_بالكامل": "paid", "استلمت_مبلغ_التجمع_الاقتصادي_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_الاقتصادي_بالكامل": "paid", "استلمت_مبلغ_اللقاء_الاقتصادي_بالكامل": "paid",
  "collected_the_political_gathering_amount_in_full": "paid", "received_the_political_gathering_amount_in_full": "paid",
  "collected_the_political_meeting_amount_in_full": "paid", "received_the_political_meeting_amount_in_full": "paid",
  "collected_the_economic_gathering_amount_in_full": "paid", "received_the_economic_gathering_amount_in_full": "paid",
  "collected_the_economic_meeting_amount_in_full": "paid", "received_the_economic_meeting_amount_in_full": "paid",
  "politiktreffenbeitrag_komplett_bekommen": "paid", "politikbegegnungsbeitrag_komplett_bekommen": "paid",
  "wirtschaftstreffenbeitrag_komplett_bekommen": "paid", "wirtschaftsbegegnungsbeitrag_komplett_bekommen": "paid",
  "لسه_فلوس_الحصه_ما_اتدغدغليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اتدغدغليش_خالص": "not_paid",
  "لسه_فلوس_الحصه_ما_اتكركبليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اتكركبليش_خالص": "not_paid",
  "session_money_has_still_not_throbbed_for_me_at_all": "not_paid", "lesson_money_has_still_not_throbbed_for_me_at_all": "not_paid",
  "session_money_has_still_not_pulsated_for_me_at_all": "not_paid", "lesson_money_has_still_not_pulsated_for_me_at_all": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgedonnert_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgedonnert_worden": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeknattert_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeknattert_worden": "not_paid",
  "دفع_أربعه_وتسعين_تمن_الحصه_بس": "partial", "paid_a_ninety_fourth_of_the_lesson_price": "partial",
  "nur_ein_vierundneunzigstel_des_stundenpreises_bezahlt": "partial", "حضر_بدايه_التجمع_السياسي": "present",
  "حضر_بدايه_اللقاء_السياسي": "present", "حضر_بدايه_التجمع_الاقتصادي": "present",
  "حضر_بدايه_اللقاء_الاقتصادي": "present", "حضر_من_لحظه_بدايه_التجمع_السياسي": "present",
  "حضر_من_لحظه_بدايه_اللقاء_السياسي": "present", "حضر_من_لحظه_بدايه_التجمع_الاقتصادي": "present",
  "حضر_من_لحظه_بدايه_اللقاء_الاقتصادي": "present", "present_from_the_moment_the_political_gathering_started": "present",
  "present_from_the_moment_the_political_meeting_started": "present", "present_from_the_moment_the_economic_gathering_started": "present",
  "present_from_the_moment_the_economic_meeting_started": "present", "ab_dem_moment_des_politiktreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_politikbegegnungsbeginns_anwesend": "present", "ab_dem_moment_des_wirtschaftstreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_wirtschaftsbegegnungsbeginns_anwesend": "present", "ما_حضرش_التجمع_السياسي_خالص": "absent",
  "ما_حضرش_اللقاء_السياسي_خالص": "absent", "ما_حضرش_التجمع_الاقتصادي_خالص": "absent",
  "ما_حضرش_اللقاء_الاقتصادي_خالص": "absent", "ما_حضرش_التجمع_السياسي_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_السياسي_النهارده_خالص": "absent", "ما_حضرش_التجمع_الاقتصادي_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_الاقتصادي_النهارده_خالص": "absent", "did_not_attend_the_political_gathering_at_all_today": "absent",
  "did_not_attend_the_political_meeting_at_all_today": "absent", "did_not_attend_the_economic_gathering_at_all_today": "absent",
  "did_not_attend_the_economic_meeting_at_all_today": "absent", "war_überhaupt_nicht_bei_der_heutigen_politikveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_politiktreffen": "absent", "war_überhaupt_nicht_bei_der_heutigen_wirtschaftsveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_wirtschaftstreffen": "absent", "حصه_لايف_علي_إيرميت": "online",
  "حصه_لايف_علي_ايرميت": "online", "حصه_مباشره_عبر_تطبيق_إيرميت": "online",
  "حصه_لايف_عبر_تطبيق_ايرميت": "online", "حصه_مباشره_علي_أيرميت": "online",
  "درس_مباشر_علي_إيرميت": "online", "درس_مباشر_علي_اير_ميت": "online",
  "درس_مباشر_علي_إير_ميت": "online", "درس_لايف_عبر_تطبيق_إيرميت": "online",
  "حصه_لايف_عبر_تطبيق_أيرميت": "online", "live_lesson_via_the_airmeet_app": "online",
  "online_lesson_via_airmeet_app": "online", "live_lesson_via_airmeet": "online",
  "online_lesson_via_the_airmeet_app": "online", "live_lesson_via_air_meet": "online",
  "online_lesson_via_air_meet_app": "online", "online_stunde_über_airmeet_app": "online",
  "live_stunde_über_die_airmeet_app": "online", "live_stunde_über_airmeet_app": "online",
  "online_stunde_über_die_airmeet_app": "online", "وجاهيه_في_مقر_المدرسه_البنينيه": "offline",
  "حضوري_في_مقر_المدرسه_البنينيه": "offline", "وجاهيه_في_مقر_المدرسه_التوغوليه": "offline",
  "حضوري_في_مقر_المدرسه_التوغوليه": "offline", "face_to_face_at_the_beninese_school": "offline",
  "präsenz_in_der_beninischen_schule": "offline", "face_to_face_at_the_togolese_school": "offline",
  "präsenz_in_der_togoischen_schule": "offline", "اتنعم_من_جدول_الحصص": "cancelled",
  "اتحف_من_جدول_الحصص": "cancelled", "was_buffed_off_the_schedule": "cancelled",
  "aus_dem_stundenplan_abgerieben_worden": "cancelled", "was_whetted_off_the_schedule": "cancelled",
  "aus_dem_stundenplan_abgescheuert_worden": "cancelled", "تجمع_سياسي_مجاني_بالكامل": "exempted",
  "لقاء_سياسي_مجاني_بالكامل": "exempted", "تجمع_اقتصادي_مجاني_بالكامل": "exempted",
  "لقاء_اقتصادي_مجاني_بالكامل": "exempted", "completely_free_political_gathering": "exempted",
  "wholly_free_political_gathering": "exempted", "completely_free_political_meeting": "exempted",
  "wholly_free_political_meeting": "exempted", "completely_free_economic_gathering": "exempted",
  "wholly_free_economic_gathering": "exempted", "completely_free_economic_meeting": "exempted",
  "wholly_free_economic_meeting": "exempted", "völlig_kostenlose_politikveranstaltung": "exempted",
  "gänzlich_kostenloses_politiktreffen": "exempted", "völlig_kostenloses_politiktreffen": "exempted",
  "gänzlich_kostenlose_wirtschaftsveranstaltung": "exempted", "gänzlich_kostenloses_wirtschaftstreffen": "exempted",
  "völlig_kostenlose_wirtschaftsveranstaltung": "exempted", "entwicklungsromane_verkaufserlöse": "income",
  "bildungsromane_verkaufserlöse": "income", "familienromane_verkaufserlöse": "income",
  "gesellschaftsromane_verkaufserlöse": "income", "zeitromane_verkaufserlöse": "income",
  "künstlerromane_verkaufserlöse": "income", "تكاليف_شراء_صواميل_معدنيه": "expense",
  "metal_nuts_purchase_costs": "expense", "metallmuttern_anschaffungskosten": "expense",
  "تكاليف_شراء_أسلاك_معدنيه": "expense", "metal_wires_purchase_costs": "expense",
  "metalldrähte_anschaffungskosten": "expense", "كل_مائه_وأربعه_وخمسين_شهر": "every_154_months",
  "كل_مائه_وأربعه_وخمسون_شهر": "every_154_months", "every_one_hundred_fifty_four_months": "every_154_months",
  "alle_einhundertvierundfünfzig_monate": "every_154_months", "كل_مائه_وتلاته_وخمسين_يوم": "every_153_days",
  "كل_مائه_وثلاثه_وخمسين_يوم": "every_153_days", "every_one_hundred_fifty_three_days": "every_153_days",
  "alle_einhundertdreiundfünfzig_tage": "every_153_days", "كل_تسعه_وتمانين_سنه_وست_شهور": "every_1074_months",
  "كل_تسعه_وثمانين_سنه_وست_شهور": "every_1074_months", "every_eighty_nine_years_and_six_months": "every_1074_months",
  "alle_neunundachtzig_jahre_und_sechs_monate": "every_1074_months", "كل_مائه_وتلاته_وخمسون_يوم": "every_153_days",
};
// R162: قبضت مبلغ التجمع/اللقاء الديني/الوطني
// بالكامل re-billed (العلمي/الأدبي R161 already
// read — neighbours), لسه فلوس الحصة ما اترجفليش/ما
// اتلجلجليش خالص owing (اترعش/اتنفض/shivered kin
// already read — swapped; shuddered/quaked probe
// held), دفع تلاتة وتسعين تمن الحصة بس partial, حضر
// بداية التجمع/اللقاء الديني/الوطني present, ما
// حضرش التجمع/اللقاء الديني/الوطني خالص absent, حصة
// لايف على إي زد تولكس/ازتولكس online (زوهو ميتينج/
// جو تو ميتينج R161 already read — neighbours),
// وجاهية في مقر المدرسة الإيفوارية/الليبيرية
// offline (الموزمبيقية/الزامبية probe held —
// swapped; الجيبوتية/المدغشقرية R161 already read —
// neighbours), اتشحذ/اتدعك من جدول الحصص cancelled
// (اتجلخ/اتصقل/ground already read — swapped;
// اتلمع/polished probe held), تجمع/لقاء ديني/وطني
// مجاني بالكامل exempt, Spionageromane/Kriegsromane
// Verkaufserlöse/تكاليف شراء مسامير/براغي معدنية
// finance categories (Science-Fiction-Romane/سلاسل
// already signed — neighbours swapped;
// Abenteuerromane probe held), كل مائة وتلاتة وخمسين
// شهر/مائة واتنين وخمسين يوم/تمانية وتمانين سنة وست
// شهور frequencies.
const R162_TOK: Record<string, string> = {
  "قبضت_مبلغ_التجمع_الديني_بالكامل": "paid", "استلمت_مبلغ_التجمع_الديني_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_الديني_بالكامل": "paid", "استلمت_مبلغ_اللقاء_الديني_بالكامل": "paid",
  "قبضت_مبلغ_التجمع_الوطني_بالكامل": "paid", "استلمت_مبلغ_التجمع_الوطني_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_الوطني_بالكامل": "paid", "استلمت_مبلغ_اللقاء_الوطني_بالكامل": "paid",
  "collected_the_religious_gathering_amount_in_full": "paid", "received_the_religious_gathering_amount_in_full": "paid",
  "collected_the_religious_meeting_amount_in_full": "paid", "received_the_religious_meeting_amount_in_full": "paid",
  "collected_the_national_gathering_amount_in_full": "paid", "received_the_national_gathering_amount_in_full": "paid",
  "collected_the_national_meeting_amount_in_full": "paid", "received_the_national_meeting_amount_in_full": "paid",
  "religionstreffenbeitrag_komplett_bekommen": "paid", "religionsbegegnungsbeitrag_komplett_bekommen": "paid",
  "nationaltreffenbeitrag_komplett_bekommen": "paid", "nationalbegegnungsbeitrag_komplett_bekommen": "paid",
  "لسه_فلوس_الحصه_ما_اترجفليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اترجفليش_خالص": "not_paid",
  "لسه_فلوس_الحصه_ما_اتلجلجليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اتلجلجليش_خالص": "not_paid",
  "session_money_has_still_not_juddered_for_me_at_all": "not_paid", "lesson_money_has_still_not_juddered_for_me_at_all": "not_paid",
  "session_money_has_still_not_twitched_for_me_at_all": "not_paid", "lesson_money_has_still_not_twitched_for_me_at_all": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgepoltert_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgepoltert_worden": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgerumpelt_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgerumpelt_worden": "not_paid",
  "دفع_تلاته_وتسعين_تمن_الحصه_بس": "partial", "paid_a_ninety_third_of_the_lesson_price": "partial",
  "nur_ein_dreiundneunzigstel_des_stundenpreises_bezahlt": "partial", "حضر_بدايه_التجمع_الديني": "present",
  "حضر_بدايه_اللقاء_الديني": "present", "حضر_بدايه_التجمع_الوطني": "present",
  "حضر_بدايه_اللقاء_الوطني": "present", "حضر_من_لحظه_بدايه_التجمع_الديني": "present",
  "حضر_من_لحظه_بدايه_اللقاء_الديني": "present", "حضر_من_لحظه_بدايه_التجمع_الوطني": "present",
  "حضر_من_لحظه_بدايه_اللقاء_الوطني": "present", "present_from_the_moment_the_religious_gathering_started": "present",
  "present_from_the_moment_the_religious_meeting_started": "present", "present_from_the_moment_the_national_gathering_started": "present",
  "present_from_the_moment_the_national_meeting_started": "present", "ab_dem_moment_des_religionstreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_religionsbegegnungsbeginns_anwesend": "present", "ab_dem_moment_des_nationaltreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_nationalbegegnungsbeginns_anwesend": "present", "ما_حضرش_التجمع_الديني_خالص": "absent",
  "ما_حضرش_اللقاء_الديني_خالص": "absent", "ما_حضرش_التجمع_الوطني_خالص": "absent",
  "ما_حضرش_اللقاء_الوطني_خالص": "absent", "ما_حضرش_التجمع_الديني_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_الديني_النهارده_خالص": "absent", "ما_حضرش_التجمع_الوطني_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_الوطني_النهارده_خالص": "absent", "did_not_attend_the_religious_gathering_at_all_today": "absent",
  "did_not_attend_the_religious_meeting_at_all_today": "absent", "did_not_attend_the_national_gathering_at_all_today": "absent",
  "did_not_attend_the_national_meeting_at_all_today": "absent", "war_überhaupt_nicht_bei_der_heutigen_religionsveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_religionstreffen": "absent", "war_überhaupt_nicht_bei_der_heutigen_nationalveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_nationaltreffen": "absent", "حصه_لايف_علي_إي_زد_تولكس": "online",
  "حصه_لايف_علي_ازتولكس": "online", "حصه_مباشره_عبر_تطبيق_إي_زد_تولكس": "online",
  "حصه_لايف_عبر_تطبيق_ازتولكس": "online", "حصه_مباشره_علي_إيزتولكس": "online",
  "درس_مباشر_علي_إيزدتولكس": "online", "درس_مباشر_علي_از_تولكس": "online",
  "درس_مباشر_علي_إي_زد_تولكس": "online", "درس_لايف_عبر_تطبيق_إي_زد_تولكس": "online",
  "حصه_لايف_عبر_تطبيق_إيزتولكس": "online", "live_lesson_via_the_eztalks_app": "online",
  "online_lesson_via_eztalks_app": "online", "live_lesson_via_eztalks": "online",
  "online_lesson_via_the_eztalks_app": "online", "live_lesson_via_ez_talks": "online",
  "online_lesson_via_ez_talks_app": "online", "online_stunde_über_eztalks_app": "online",
  "live_stunde_über_die_eztalks_app": "online", "live_stunde_über_eztalks_app": "online",
  "online_stunde_über_die_eztalks_app": "online", "وجاهيه_في_مقر_المدرسه_الإيفواريه": "offline",
  "حضوري_في_مقر_المدرسه_الإيفواريه": "offline", "وجاهيه_في_مقر_المدرسه_الليبيريه": "offline",
  "حضوري_في_مقر_المدرسه_الليبيريه": "offline", "face_to_face_at_the_ivorian_school": "offline",
  "präsenz_in_der_ivorischen_schule": "offline", "face_to_face_at_the_liberian_school": "offline",
  "präsenz_in_der_liberianischen_schule": "offline", "اتشحذ_من_جدول_الحصص": "cancelled",
  "اتدعك_من_جدول_الحصص": "cancelled", "was_honed_off_the_schedule": "cancelled",
  "aus_dem_stundenplan_abgeschärft_worden": "cancelled", "was_sharpened_off_the_schedule": "cancelled",
  "aus_dem_stundenplan_abgewetzt_worden": "cancelled", "تجمع_ديني_مجاني_بالكامل": "exempted",
  "لقاء_ديني_مجاني_بالكامل": "exempted", "تجمع_وطني_مجاني_بالكامل": "exempted",
  "لقاء_وطني_مجاني_بالكامل": "exempted", "completely_free_religious_gathering": "exempted",
  "wholly_free_religious_gathering": "exempted", "completely_free_religious_meeting": "exempted",
  "wholly_free_religious_meeting": "exempted", "completely_free_national_gathering": "exempted",
  "wholly_free_national_gathering": "exempted", "completely_free_national_meeting": "exempted",
  "wholly_free_national_meeting": "exempted", "völlig_kostenlose_religionsveranstaltung": "exempted",
  "gänzlich_kostenloses_religionstreffen": "exempted", "völlig_kostenloses_religionstreffen": "exempted",
  "gänzlich_kostenlose_nationalveranstaltung": "exempted", "gänzlich_kostenloses_nationaltreffen": "exempted",
  "völlig_kostenlose_nationalveranstaltung": "exempted", "spionageromane_verkaufserlöse": "income",
  "kriegsromane_verkaufserlöse": "income", "heimatromane_verkaufserlöse": "income",
  "schauerromane_verkaufserlöse": "income", "vampirromane_verkaufserlöse": "income",
  "märchenromane_verkaufserlöse": "income", "تكاليف_شراء_مسامير_معدنيه": "expense",
  "metal_screws_purchase_costs": "expense", "metallschrauben_anschaffungskosten": "expense",
  "تكاليف_شراء_براغي_معدنيه": "expense", "metal_bolts_purchase_costs": "expense",
  "metallbolzen_anschaffungskosten": "expense", "كل_مائه_وتلاته_وخمسين_شهر": "every_153_months",
  "كل_مائه_وثلاثه_وخمسين_شهر": "every_153_months", "every_one_hundred_fifty_three_months": "every_153_months",
  "alle_einhundertdreiundfünfzig_monate": "every_153_months", "كل_مائه_واتنين_وخمسين_يوم": "every_152_days",
  "كل_مائه_واتنين_وخمسون_يوم": "every_152_days", "every_one_hundred_fifty_two_days": "every_152_days",
  "alle_einhundertzweiundfünfzig_tage": "every_152_days", "كل_تمانيه_وتمانين_سنه_وست_شهور": "every_1062_months",
  "كل_ثمانيه_وثمانين_سنه_وست_شهور": "every_1062_months", "every_eighty_eight_years_and_six_months": "every_1062_months",
  "alle_achtundachtzig_jahre_und_sechs_monate": "every_1062_months", "كل_مائه_واثنين_وخمسين_يوم": "every_152_days",
};
// R161: قبضت مبلغ التجمع/اللقاء العلمي/الأدبي
// بالكامل re-billed (الثقافي/الاجتماعي R160 already
// read — neighbours), لسه فلوس الحصة ما اترعشليش/ما
// اتنفضليش خالص owing (اترفرفت/اتخبطت/fluttered kin
// already read — swapped), دفع اتنين وتسعين تمن
// الحصة بس partial, حضر بداية التجمع/اللقاء
// العلمي/الأدبي present, ما حضرش التجمع/اللقاء
// العلمي/الأدبي خالص absent, حصة لايف على زوهو
// ميتينج/جو تو ميتينج online (تروكونف/كليك ميتينج
// R160 already read — neighbours; some GoTo forms
// probe held — swapped), وجاهية في مقر المدرسة
// الجيبوتية/المدغشقرية offline (الإريترية/الصومالية
// R160 already read — neighbours), اتجلخ/اتصقل من
// جدول الحصص cancelled (اتبرد/اتخرط/filed already
// read — swapped), تجمع/لقاء علمي/أدبي مجاني
// بالكامل exempt, Science-Fiction-Romane/Thriller
// Verkaufserlöse/تكاليف شراء سلاسل/أقفال معدنية
// finance categories (Kinderromane/ملاقط already
// signed — neighbours swapped), كل مائة واتنين
// وخمسين شهر/مائة وواحد وخمسين يوم/سبعة وتمانين
// سنة وست شهور frequencies.
const R161_TOK: Record<string, string> = {
  "قبضت_مبلغ_التجمع_العلمي_بالكامل": "paid", "استلمت_مبلغ_التجمع_العلمي_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_العلمي_بالكامل": "paid", "استلمت_مبلغ_اللقاء_العلمي_بالكامل": "paid",
  "قبضت_مبلغ_التجمع_الأدبي_بالكامل": "paid", "استلمت_مبلغ_التجمع_الأدبي_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_الأدبي_بالكامل": "paid", "استلمت_مبلغ_اللقاء_الأدبي_بالكامل": "paid",
  "collected_the_scientific_gathering_amount_in_full": "paid", "received_the_scientific_gathering_amount_in_full": "paid",
  "collected_the_scientific_meeting_amount_in_full": "paid", "received_the_scientific_meeting_amount_in_full": "paid",
  "collected_the_literary_gathering_amount_in_full": "paid", "received_the_literary_gathering_amount_in_full": "paid",
  "collected_the_literary_meeting_amount_in_full": "paid", "received_the_literary_meeting_amount_in_full": "paid",
  "wissenschaftstreffenbeitrag_komplett_bekommen": "paid", "wissenschaftsbegegnungsbeitrag_komplett_bekommen": "paid",
  "literaturtreffenbeitrag_komplett_bekommen": "paid", "literaturbegegnungsbeitrag_komplett_bekommen": "paid",
  "لسه_فلوس_الحصه_ما_اترعشليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اترعشليش_خالص": "not_paid",
  "لسه_فلوس_الحصه_ما_اتنفضليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اتنفضليش_خالص": "not_paid",
  "session_money_has_still_not_shivered_for_me_at_all": "not_paid", "lesson_money_has_still_not_shivered_for_me_at_all": "not_paid",
  "session_money_has_still_not_jiggled_for_me_at_all": "not_paid", "lesson_money_has_still_not_jiggled_for_me_at_all": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgezappelt_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgezappelt_worden": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeklappert_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeklappert_worden": "not_paid",
  "دفع_اتنين_وتسعين_تمن_الحصه_بس": "partial", "paid_a_ninety_second_of_the_lesson_price": "partial",
  "nur_ein_zweiundneunzigstel_des_stundenpreises_bezahlt": "partial", "حضر_بدايه_التجمع_العلمي": "present",
  "حضر_بدايه_اللقاء_العلمي": "present", "حضر_بدايه_التجمع_الأدبي": "present",
  "حضر_بدايه_اللقاء_الأدبي": "present", "حضر_من_لحظه_بدايه_التجمع_العلمي": "present",
  "حضر_من_لحظه_بدايه_اللقاء_العلمي": "present", "حضر_من_لحظه_بدايه_التجمع_الأدبي": "present",
  "حضر_من_لحظه_بدايه_اللقاء_الأدبي": "present", "present_from_the_moment_the_scientific_gathering_started": "present",
  "present_from_the_moment_the_scientific_meeting_started": "present", "present_from_the_moment_the_literary_gathering_started": "present",
  "present_from_the_moment_the_literary_meeting_started": "present", "ab_dem_moment_des_wissenschaftstreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_wissenschaftsbegegnungsbeginns_anwesend": "present", "ab_dem_moment_des_literaturtreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_literaturbegegnungsbeginns_anwesend": "present", "ما_حضرش_التجمع_العلمي_خالص": "absent",
  "ما_حضرش_اللقاء_العلمي_خالص": "absent", "ما_حضرش_التجمع_الأدبي_خالص": "absent",
  "ما_حضرش_اللقاء_الأدبي_خالص": "absent", "ما_حضرش_التجمع_العلمي_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_العلمي_النهارده_خالص": "absent", "ما_حضرش_التجمع_الأدبي_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_الأدبي_النهارده_خالص": "absent", "did_not_attend_the_scientific_gathering_at_all_today": "absent",
  "did_not_attend_the_scientific_meeting_at_all_today": "absent", "did_not_attend_the_literary_gathering_at_all_today": "absent",
  "did_not_attend_the_literary_meeting_at_all_today": "absent", "war_überhaupt_nicht_bei_der_heutigen_wissenschaftsveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_wissenschaftstreffen": "absent", "war_überhaupt_nicht_bei_der_heutigen_literaturveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_literaturtreffen": "absent", "حصه_لايف_علي_زوهو_ميتينج": "online",
  "حصه_لايف_علي_جو_تو_ميتينج": "online", "حصه_مباشره_عبر_تطبيق_زوهو_ميتينج": "online",
  "حصه_لايف_عبر_تطبيق_جو_تو_ميتينج": "online", "حصه_مباشره_علي_زوهوميتينج": "online",
  "درس_مباشر_علي_جوتوميتينج": "online", "درس_مباشر_علي_جو_تو_ميتينج": "online",
  "درس_مباشر_علي_زوهو_ميتينج": "online", "درس_لايف_عبر_تطبيق_زوهوميتينج": "online",
  "حصه_لايف_عبر_تطبيق_جوتوميتينج": "online", "live_lesson_via_the_zoho_meeting_app": "online",
  "online_lesson_via_goto_meeting_app": "online", "live_lesson_via_zoho_meeting": "online",
  "online_lesson_via_goto_meeting": "online", "live_lesson_via_goto_meeting": "online",
  "online_lesson_via_the_zoho_meeting_app": "online", "online_stunde_über_zoho_meeting_app": "online",
  "live_stunde_über_die_goto_meeting_app": "online", "live_stunde_über_zoho_meeting_app": "online",
  "online_stunde_über_die_goto_meeting_app": "online", "وجاهيه_في_مقر_المدرسه_الجيبوتيه": "offline",
  "حضوري_في_مقر_المدرسه_الجيبوتيه": "offline", "وجاهيه_في_مقر_المدرسه_المدغشقريه": "offline",
  "حضوري_في_مقر_المدرسه_المدغشقريه": "offline", "face_to_face_at_the_djiboutian_school": "offline",
  "präsenz_in_der_dschibutischen_schule": "offline", "face_to_face_at_the_madagascan_school": "offline",
  "face_to_face_at_the_malagasy_school": "offline", "präsenz_in_der_madagassischen_schule": "offline",
  "اتجلخ_من_جدول_الحصص": "cancelled", "اتصقل_من_جدول_الحصص": "cancelled",
  "was_ground_off_the_schedule": "cancelled", "aus_dem_stundenplan_abpoliert_worden": "cancelled",
  "was_burnished_off_the_schedule": "cancelled", "aus_dem_stundenplan_abgeraspelt_worden": "cancelled",
  "تجمع_علمي_مجاني_بالكامل": "exempted", "لقاء_علمي_مجاني_بالكامل": "exempted",
  "تجمع_أدبي_مجاني_بالكامل": "exempted", "لقاء_أدبي_مجاني_بالكامل": "exempted",
  "completely_free_scientific_gathering": "exempted", "wholly_free_scientific_gathering": "exempted",
  "completely_free_scientific_meeting": "exempted", "wholly_free_scientific_meeting": "exempted",
  "completely_free_literary_gathering": "exempted", "wholly_free_literary_gathering": "exempted",
  "completely_free_literary_meeting": "exempted", "wholly_free_literary_meeting": "exempted",
  "völlig_kostenlose_wissenschaftsveranstaltung": "exempted", "gänzlich_kostenloses_wissenschaftstreffen": "exempted",
  "völlig_kostenloses_wissenschaftstreffen": "exempted", "gänzlich_kostenlose_literaturveranstaltung": "exempted",
  "gänzlich_kostenloses_literaturtreffen": "exempted", "völlig_kostenlose_literaturveranstaltung": "exempted",
  "science_fiction_romane_verkaufserlöse": "income", "science_fiction_roman_verkaufserlöse": "income",
  "sci_fi_romane_verkaufserlöse": "income", "thriller_verkaufserlöse": "income",
  "thrillerromane_verkaufserlöse": "income", "spannungsromane_verkaufserlöse": "income",
  "تكاليف_شراء_سلاسل_معدنيه": "expense", "metal_chains_purchase_costs": "expense",
  "metallketten_anschaffungskosten": "expense", "تكاليف_شراء_أقفال_معدنيه": "expense",
  "metal_locks_purchase_costs": "expense", "metallschlösser_anschaffungskosten": "expense",
  "كل_مائه_واتنين_وخمسين_شهر": "every_152_months", "كل_مائه_واثنين_وخمسين_شهر": "every_152_months",
  "every_one_hundred_fifty_two_months": "every_152_months", "alle_einhundertzweiundfünfzig_monate": "every_152_months",
  "كل_مائه_وواحد_وخمسين_يوم": "every_151_days", "كل_مائه_وواحد_وخمسون_يوم": "every_151_days",
  "every_one_hundred_fifty_one_days": "every_151_days", "alle_einhunderteinundfünfzig_tage": "every_151_days",
  "كل_سبعه_وتمانين_سنه_وست_شهور": "every_1050_months", "كل_سبعه_وثمانين_سنه_وست_شهور": "every_1050_months",
  "every_eighty_seven_years_and_six_months": "every_1050_months", "alle_siebenundachtzig_jahre_und_sechs_monate": "every_1050_months",
};
// R160: قبضت مبلغ التجمع/اللقاء الثقافي/الاجتماعي
// بالكامل re-billed (الرياضي/الفني R159 already
// read — neighbours), لسه فلوس الحصة ما اترفرفتليش/ما
// اتخبطتليش خالص owing (اتهزهزت/trembled kin
// already read — swapped), دفع واحد وتسعين تمن
// الحصة بس partial, حضر بداية التجمع/اللقاء
// الثقافي/الاجتماعي present, ما حضرش التجمع/اللقاء
// الثقافي/الاجتماعي خالص absent, حصة لايف على
// تروكونف/كليك ميتينج online (أني ميتينج/فوناج R159
// already read — neighbours), وجاهية في مقر
// المدرسة الإريترية/الصومالية offline (الإثيوبية/
// الأنجولية probe held — swapped; المالية/التشادية
// R159 already read — neighbours), اتبرد/اتخرط من
// جدول الحصص cancelled (اتنحت/carved already read
// — swapped), تجمع/لقاء ثقافي/اجتماعي مجاني
// بالكامل exempt, Kinderromane Verkaufserlöse/تكاليف
// شراء ملاقط معدنية finance categories (Liebesromane/
// مناشير already signed — neighbours swapped), كل
// مائة وواحد وخمسين شهر/مائة وخمسين يوم/ستة وتمانين
// سنة وست شهور frequencies.
const R160_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الثقافي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الثقافي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الثقافي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الثقافي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_الاجتماعي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الاجتماعي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الاجتماعي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الاجتماعي_بالكامل': 'paid',
  'collected_the_cultural_gathering_amount_in_full': 'paid', 'received_the_cultural_gathering_amount_in_full': 'paid',
  'collected_the_cultural_meeting_amount_in_full': 'paid', 'received_the_cultural_meeting_amount_in_full': 'paid',
  'collected_the_social_gathering_amount_in_full': 'paid', 'received_the_social_gathering_amount_in_full': 'paid',
  'collected_the_social_meeting_amount_in_full': 'paid', 'received_the_social_meeting_amount_in_full': 'paid',
  'kulturtreffenbeitrag_komplett_bekommen': 'paid', 'kulturbegegnungsbeitrag_komplett_bekommen': 'paid',
  'sozialtreffenbeitrag_komplett_bekommen': 'paid', 'sozialbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اترفرفتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اترفرفتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتخبطتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتخبطتليش_خالص': 'not_paid',
  'session_money_has_still_not_fluttered_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_fluttered_for_me_at_all': 'not_paid',
  'session_money_has_still_not_wiggled_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_wiggled_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflattert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflattert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschüttelt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschüttelt_worden': 'not_paid',
  'دفع_واحد_وتسعين_تمن_الحصه_بس': 'partial', 'paid_a_ninety_first_of_the_lesson_price': 'partial',
  'nur_ein_einundneunzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الثقافي': 'present',
  'حضر_بدايه_اللقاء_الثقافي': 'present', 'حضر_بدايه_التجمع_الاجتماعي': 'present',
  'حضر_بدايه_اللقاء_الاجتماعي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الثقافي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الثقافي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الاجتماعي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الاجتماعي': 'present', 'present_from_the_moment_the_cultural_gathering_started': 'present',
  'present_from_the_moment_the_cultural_meeting_started': 'present', 'present_from_the_moment_the_social_gathering_started': 'present',
  'present_from_the_moment_the_social_meeting_started': 'present', 'ab_dem_moment_des_kulturtreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_kulturbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_sozialtreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_sozialbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الثقافي_خالص': 'absent',
  'ما_حضرش_اللقاء_الثقافي_خالص': 'absent', 'ما_حضرش_التجمع_الاجتماعي_خالص': 'absent',
  'ما_حضرش_اللقاء_الاجتماعي_خالص': 'absent', 'ما_حضرش_التجمع_الثقافي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الثقافي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الاجتماعي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الاجتماعي_النهارده_خالص': 'absent', 'did_not_attend_the_cultural_gathering_at_all_today': 'absent',
  'did_not_attend_the_cultural_meeting_at_all_today': 'absent', 'did_not_attend_the_social_gathering_at_all_today': 'absent',
  'did_not_attend_the_social_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_kulturveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_kulturtreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_sozialveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_sozialtreffen': 'absent', 'حصه_لايف_علي_تروكونف': 'online',
  'حصه_لايف_علي_كليك_ميتينج': 'online', 'حصه_مباشره_عبر_تطبيق_تروكونف': 'online',
  'درس_لايف_عبر_تطبيق_كليك_ميتينج': 'online', 'حصه_مباشره_علي_ترو_كونف': 'online',
  'درس_مباشر_علي_كليكميتينج': 'online', 'حصه_مباشره_علي_كليك_ميتينج': 'online',
  'درس_مباشر_علي_تروكونف': 'online', 'درس_لايف_عبر_تطبيق_ترو_كونف': 'online',
  'حصه_لايف_عبر_تطبيق_كليكميتينج': 'online', 'live_lesson_via_the_trueconf_app': 'online',
  'online_lesson_via_clickmeeting_app': 'online', 'live_lesson_via_trueconf': 'online',
  'online_lesson_via_the_clickmeeting_app': 'online', 'live_lesson_via_clickmeeting': 'online',
  'online_lesson_via_the_trueconf_app': 'online', 'online_stunde_über_trueconf_app': 'online',
  'live_stunde_über_die_clickmeeting_app': 'online', 'live_stunde_über_trueconf_app': 'online',
  'online_stunde_über_die_clickmeeting_app': 'online', 'وجاهيه_في_مقر_المدرسه_الإريتريه': 'offline',
  'حضوري_في_مقر_المدرسه_الإريتريه': 'offline', 'وجاهيه_في_مقر_المدرسه_الصوماليه': 'offline',
  'حضوري_في_مقر_المدرسه_الصوماليه': 'offline', 'face_to_face_at_the_eritrean_school': 'offline',
  'präsenz_in_der_eritreischen_schule': 'offline', 'face_to_face_at_the_somali_school': 'offline',
  'präsenz_in_der_somalischen_schule': 'offline', 'اتبرد_من_جدول_الحصص': 'cancelled',
  'اتخرط_من_جدول_الحصص': 'cancelled', 'was_filed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgefeilt_worden': 'cancelled', 'was_lathed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgedreht_worden': 'cancelled', 'تجمع_ثقافي_مجاني_بالكامل': 'exempted',
  'لقاء_ثقافي_مجاني_بالكامل': 'exempted', 'تجمع_اجتماعي_مجاني_بالكامل': 'exempted',
  'لقاء_اجتماعي_مجاني_بالكامل': 'exempted', 'completely_free_cultural_gathering': 'exempted',
  'wholly_free_cultural_gathering': 'exempted', 'completely_free_cultural_meeting': 'exempted',
  'wholly_free_cultural_meeting': 'exempted', 'completely_free_social_gathering': 'exempted',
  'wholly_free_social_gathering': 'exempted', 'completely_free_social_meeting': 'exempted',
  'wholly_free_social_meeting': 'exempted', 'völlig_kostenlose_kulturveranstaltung': 'exempted',
  'gänzlich_kostenloses_kulturtreffen': 'exempted', 'völlig_kostenloses_kulturtreffen': 'exempted',
  'gänzlich_kostenlose_sozialveranstaltung': 'exempted', 'gänzlich_kostenloses_sozialtreffen': 'exempted',
  'völlig_kostenlose_sozialveranstaltung': 'exempted', 'kinderromane_verkaufserlöse': 'income',
  'jugendromane_verkaufserlöse': 'income', 'kinderroman_verkaufserlöse': 'income',
  'تكاليف_شراء_ملاقط_معدنيه': 'expense', 'metal_tweezers_purchase_costs': 'expense',
  'metallpinzetten_anschaffungskosten': 'expense', 'كل_مائه_وواحد_وخمسين_شهر': 'every_151_months',
  'every_one_hundred_fifty_one_months': 'every_151_months', 'alle_einhunderteinundfünfzig_monate': 'every_151_months',
  'كل_مائه_وخمسين_يوم': 'every_150_days', 'كل_مائه_وخمسون_يوم': 'every_150_days',
  'every_one_hundred_fifty_days': 'every_150_days', 'alle_einhundertfünfzig_tage': 'every_150_days',
  'كل_سته_وتمانين_سنه_وست_شهور': 'every_1038_months', 'كل_سته_وثمانين_سنه_وست_شهور': 'every_1038_months',
  'every_eighty_six_years_and_six_months': 'every_1038_months', 'alle_sechsundachtzig_jahre_und_sechs_monate': 'every_1038_months',
};
// R159: قبضت مبلغ التجمع/اللقاء الرياضي/الفني
// بالكامل re-billed (الترفيهي/التسلوي R158 already
// read — neighbours), لسه فلوس الحصة ما اتنططتليش/ما
// اتقافزتليش خالص owing (اتدحرجت/اتزحلقت/rolled kin
// already read — swapped), دفع تسعين تمن الحصة بس
// partial, حضر بداية التجمع/اللقاء الرياضي/الفني
// present, ما حضرش التجمع/اللقاء الرياضي/الفني خالص
// absent, حصة لايف على أني ميتينج/فوناج online
// (لايف سايز/بيكسيب R158 already read; some Vonage
// forms already read — neighbours), وجاهية في مقر
// المدرسة المالية/التشادية offline (الجابونية/
// الكونغولية R158 already read — neighbours),
// اتصنفر/اتلمع من جدول الحصص cancelled (اتقشع/
// brushed/abgeschabt already read — swapped),
// تجمع/لقاء رياضي/فني مجاني بالكامل exempt,
// Horrorromane Verkaufserlöse/تكاليف شراء فؤوس
// معدنية finance categories (Fantasyromane/مجارف
// already signed — neighbours), كل مائة وخمسين
// شهر/مائة وتسعة وأربعين يوم/خمسة وتمانين سنة وست
// شهور frequencies.
const R159_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الرياضي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الرياضي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الرياضي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الرياضي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_الفني_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الفني_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الفني_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الفني_بالكامل': 'paid',
  'collected_the_sporty_gathering_amount_in_full': 'paid', 'received_the_sporty_gathering_amount_in_full': 'paid',
  'collected_the_sporty_meeting_amount_in_full': 'paid', 'received_the_sporty_meeting_amount_in_full': 'paid',
  'collected_the_artistic_gathering_amount_in_full': 'paid', 'received_the_artistic_gathering_amount_in_full': 'paid',
  'collected_the_artistic_meeting_amount_in_full': 'paid', 'received_the_artistic_meeting_amount_in_full': 'paid',
  'sporttreffenbeitrag_komplett_bekommen': 'paid', 'sportbegegnungsbeitrag_komplett_bekommen': 'paid',
  'kunsttreffenbeitrag_komplett_bekommen': 'paid', 'kunstbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتنططتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتنططتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتقافزتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتقافزتليش_خالص': 'not_paid',
  'session_money_has_still_not_bounced_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_bounced_for_me_at_all': 'not_paid',
  'session_money_has_still_not_jumped_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_jumped_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgehüpft_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgehüpft_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgesprungen_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgesprungen_worden': 'not_paid',
  'دفع_تسعين_تمن_الحصه_بس': 'partial', 'paid_a_ninetieth_of_the_lesson_price': 'partial',
  'nur_ein_neunzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الرياضي': 'present',
  'حضر_بدايه_اللقاء_الرياضي': 'present', 'حضر_بدايه_التجمع_الفني': 'present',
  'حضر_بدايه_اللقاء_الفني': 'present', 'حضر_من_لحظه_بدايه_التجمع_الرياضي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الرياضي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الفني': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الفني': 'present', 'present_from_the_moment_the_sporty_gathering_started': 'present',
  'present_from_the_moment_the_sporty_meeting_started': 'present', 'present_from_the_moment_the_artistic_gathering_started': 'present',
  'present_from_the_moment_the_artistic_meeting_started': 'present', 'ab_dem_moment_des_sporttreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_sportbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_kunsttreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_kunstbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الرياضي_خالص': 'absent',
  'ما_حضرش_اللقاء_الرياضي_خالص': 'absent', 'ما_حضرش_التجمع_الفني_خالص': 'absent',
  'ما_حضرش_اللقاء_الفني_خالص': 'absent', 'ما_حضرش_التجمع_الرياضي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الرياضي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الفني_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الفني_النهارده_خالص': 'absent', 'did_not_attend_the_sporty_gathering_at_all_today': 'absent',
  'did_not_attend_the_sporty_meeting_at_all_today': 'absent', 'did_not_attend_the_artistic_gathering_at_all_today': 'absent',
  'did_not_attend_the_artistic_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_sportveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_sporttreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_kunstveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_kunsttreffen': 'absent', 'حصه_لايف_علي_أني_ميتينج': 'online',
  'حصه_لايف_علي_فوناج': 'online', 'حصه_مباشره_عبر_تطبيق_أني_ميتينج': 'online',
  'درس_لايف_عبر_تطبيق_فوناج': 'online', 'حصه_مباشره_علي_أنيميتينج': 'online',
  'درس_مباشر_علي_فوناج': 'online', 'حصه_مباشره_علي_فوناج': 'online',
  'درس_مباشر_علي_أني_ميتينج': 'online', 'درس_لايف_عبر_تطبيق_أنيميتينج': 'online',
  'حصه_لايف_عبر_تطبيق_فوناج': 'online', 'live_lesson_via_the_anymeeting_app': 'online',
  'online_lesson_via_vonage_app': 'online', 'live_lesson_via_anymeeting': 'online',
  'online_lesson_via_the_vonage_app': 'online', 'live_lesson_via_vonage': 'online',
  'online_lesson_via_the_anymeeting_app': 'online', 'online_stunde_über_anymeeting_app': 'online',
  'live_stunde_über_die_vonage_app': 'online', 'live_stunde_über_anymeeting_app': 'online',
  'online_stunde_über_die_vonage_app': 'online', 'وجاهيه_في_مقر_المدرسه_الماليه': 'offline',
  'حضوري_في_مقر_المدرسه_الماليه': 'offline', 'وجاهيه_في_مقر_المدرسه_التشاديه': 'offline',
  'حضوري_في_مقر_المدرسه_التشاديه': 'offline', 'face_to_face_at_the_malian_school': 'offline',
  'präsenz_in_der_malischen_schule': 'offline', 'face_to_face_at_the_chadian_school': 'offline',
  'präsenz_in_der_tschadischen_schule': 'offline', 'اتصنفر_من_جدول_الحصص': 'cancelled',
  'اتلمع_من_جدول_الحصص': 'cancelled', 'was_sanded_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgeschliffen_worden': 'cancelled', 'was_polished_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgerissen_worden': 'cancelled', 'تجمع_رياضي_مجاني_بالكامل': 'exempted',
  'لقاء_رياضي_مجاني_بالكامل': 'exempted', 'تجمع_فني_مجاني_بالكامل': 'exempted',
  'لقاء_فني_مجاني_بالكامل': 'exempted', 'completely_free_sporty_gathering': 'exempted',
  'wholly_free_sporty_gathering': 'exempted', 'completely_free_sporty_meeting': 'exempted',
  'wholly_free_sporty_meeting': 'exempted', 'completely_free_artistic_gathering': 'exempted',
  'wholly_free_artistic_gathering': 'exempted', 'completely_free_artistic_meeting': 'exempted',
  'wholly_free_artistic_meeting': 'exempted', 'völlig_kostenlose_sportveranstaltung': 'exempted',
  'gänzlich_kostenloses_sporttreffen': 'exempted', 'völlig_kostenloses_sporttreffen': 'exempted',
  'gänzlich_kostenlose_kunstveranstaltung': 'exempted', 'gänzlich_kostenloses_kunsttreffen': 'exempted',
  'völlig_kostenlose_kunstveranstaltung': 'exempted', 'horrorromane_verkaufserlöse': 'income',
  'gruselromane_verkaufserlöse': 'income', 'horrorroman_verkaufserlöse': 'income',
  'تكاليف_شراء_فؤوس_معدنيه': 'expense', 'metal_axes_purchase_costs': 'expense',
  'metalläxte_anschaffungskosten': 'expense', 'كل_مائه_وخمسين_شهر': 'every_150_months',
  'every_one_hundred_fifty_months': 'every_150_months', 'alle_einhundertfünfzig_monate': 'every_150_months',
  'كل_مائه_وتسعه_وأربعين_يوم': 'every_149_days', 'every_one_hundred_forty_nine_days': 'every_149_days',
  'alle_einhundertneunundvierzig_tage': 'every_149_days', 'كل_خمسه_وتمانين_سنه_وست_شهور': 'every_1026_months',
  'كل_خمسه_وثمانين_سنه_وست_شهور': 'every_1026_months', 'every_eighty_five_years_and_six_months': 'every_1026_months',
  'alle_fünfundachtzig_jahre_und_sechs_monate': 'every_1026_months',
};
// R158: قبضت مبلغ التجمع/اللقاء الترفيهي/التسلوي
// بالكامل re-billed (التشجيعي/التحفيزي R157 already
// read — neighbours), لسه فلوس الحصة ما اتدحرجتليش/ما
// اتزحلقتليش خالص owing (اتأرجحت/اتمايلت/swung kin
// already read — swapped), دفع تسعة وتمانين تمن
// الحصة بس partial, حضر بداية التجمع/اللقاء
// الترفيهي/التسلوي present, ما حضرش التجمع/اللقاء
// الترفيهي/التسلوي خالص absent, حصة لايف على لايف
// سايز/بيكسيب online (دايالباد/بلوي جينز R157
// already read — neighbours), وجاهية في مقر المدرسة
// الجابونية/الكونغولية offline (الكاميرونية probe
// held — swapped; الموريتانية/الغينية R157 already
// read — neighbours), اتقشع/اتفرك من جدول الحصص
// cancelled (اتجرف/scraped/weggefegt already read —
// swapped), تجمع/لقاء ترفيهي/تسلوي مجاني بالكامل
// exempt, Fantasyromane Verkaufserlöse/تكاليف شراء
// مجارف معدنية finance categories (Abenteuerromane/
// Detektivromane Verkaufserlöse already signed —
// neighbours), كل مائة وتسعة وأربعين شهر/مائة
// وثمانية وأربعين يوم/أربعة وتمانين سنة وست شهور
// frequencies.
const R158_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الترفيهي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الترفيهي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الترفيهي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الترفيهي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_التسلوي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التسلوي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التسلوي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التسلوي_بالكامل': 'paid',
  'collected_the_entertaining_gathering_amount_in_full': 'paid', 'received_the_entertaining_gathering_amount_in_full': 'paid',
  'collected_the_entertaining_meeting_amount_in_full': 'paid', 'received_the_entertaining_meeting_amount_in_full': 'paid',
  'collected_the_amusing_gathering_amount_in_full': 'paid', 'received_the_amusing_gathering_amount_in_full': 'paid',
  'collected_the_amusing_meeting_amount_in_full': 'paid', 'received_the_amusing_meeting_amount_in_full': 'paid',
  'unterhaltungstreffenbeitrag_komplett_bekommen': 'paid', 'unterhaltungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'vergnügungstreffenbeitrag_komplett_bekommen': 'paid', 'vergnügungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتدحرجتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتدحرجتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتزحلقتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتزحلقتليش_خالص': 'not_paid',
  'session_money_has_still_not_rolled_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_rolled_for_me_at_all': 'not_paid',
  'session_money_has_still_not_slid_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_slid_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgerollt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgerollt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgerutscht_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgerutscht_worden': 'not_paid',
  'دفع_تسعه_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_ninth_of_the_lesson_price': 'partial',
  'nur_ein_neunundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الترفيهي': 'present',
  'حضر_بدايه_اللقاء_الترفيهي': 'present', 'حضر_بدايه_التجمع_التسلوي': 'present',
  'حضر_بدايه_اللقاء_التسلوي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الترفيهي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الترفيهي': 'present', 'حضر_من_لحظه_بدايه_التجمع_التسلوي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التسلوي': 'present', 'present_from_the_moment_the_entertaining_gathering_started': 'present',
  'present_from_the_moment_the_entertaining_meeting_started': 'present', 'present_from_the_moment_the_amusing_gathering_started': 'present',
  'present_from_the_moment_the_amusing_meeting_started': 'present', 'ab_dem_moment_des_unterhaltungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_unterhaltungsbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_vergnügungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_vergnügungsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الترفيهي_خالص': 'absent',
  'ما_حضرش_اللقاء_الترفيهي_خالص': 'absent', 'ما_حضرش_التجمع_التسلوي_خالص': 'absent',
  'ما_حضرش_اللقاء_التسلوي_خالص': 'absent', 'ما_حضرش_التجمع_الترفيهي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الترفيهي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التسلوي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التسلوي_النهارده_خالص': 'absent', 'did_not_attend_the_entertaining_gathering_at_all_today': 'absent',
  'did_not_attend_the_entertaining_meeting_at_all_today': 'absent', 'did_not_attend_the_amusing_gathering_at_all_today': 'absent',
  'did_not_attend_the_amusing_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_unterhaltungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_unterhaltungstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_vergnügungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_vergnügungstreffen': 'absent', 'حصه_لايف_علي_لايف_سايز': 'online',
  'حصه_لايف_علي_بيكسيب': 'online', 'حصه_مباشره_عبر_تطبيق_لايف_سايز': 'online',
  'درس_لايف_عبر_تطبيق_بيكسيب': 'online', 'حصه_مباشره_علي_لايفسايز': 'online',
  'درس_مباشر_علي_بيكسيب': 'online', 'حصه_مباشره_علي_بيكسيب': 'online',
  'درس_مباشر_علي_لايف_سايز': 'online', 'درس_لايف_عبر_تطبيق_لايفسايز': 'online',
  'حصه_لايف_عبر_تطبيق_بيكسيب': 'online', 'live_lesson_via_the_lifesize_app': 'online',
  'online_lesson_via_pexip_app': 'online', 'live_lesson_via_lifesize': 'online',
  'online_lesson_via_the_pexip_app': 'online', 'live_lesson_via_pexip': 'online',
  'online_lesson_via_the_lifesize_app': 'online', 'online_stunde_über_lifesize_app': 'online',
  'live_stunde_über_die_pexip_app': 'online', 'live_stunde_über_lifesize_app': 'online',
  'online_stunde_über_die_pexip_app': 'online', 'وجاهيه_في_مقر_المدرسه_الجابونيه': 'offline',
  'حضوري_في_مقر_المدرسه_الجابونيه': 'offline', 'وجاهيه_في_مقر_المدرسه_الكونغوليه': 'offline',
  'حضوري_في_مقر_المدرسه_الكونغوليه': 'offline', 'face_to_face_at_the_gabonese_school': 'offline',
  'präsenz_in_der_gabunischen_schule': 'offline', 'face_to_face_at_the_congolese_school': 'offline',
  'präsenz_in_der_kongolesischen_schule': 'offline', 'اتقشع_من_جدول_الحصص': 'cancelled',
  'اتفرك_من_جدول_الحصص': 'cancelled', 'was_brushed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgeschabt_worden': 'cancelled', 'was_scrubbed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgekratzt_worden': 'cancelled', 'تجمع_ترفيهي_مجاني_بالكامل': 'exempted',
  'لقاء_ترفيهي_مجاني_بالكامل': 'exempted', 'تجمع_تسلوي_مجاني_بالكامل': 'exempted',
  'لقاء_تسلوي_مجاني_بالكامل': 'exempted', 'completely_free_entertaining_gathering': 'exempted',
  'wholly_free_entertaining_gathering': 'exempted', 'completely_free_entertaining_meeting': 'exempted',
  'wholly_free_entertaining_meeting': 'exempted', 'completely_free_amusing_gathering': 'exempted',
  'wholly_free_amusing_gathering': 'exempted', 'completely_free_amusing_meeting': 'exempted',
  'wholly_free_amusing_meeting': 'exempted', 'völlig_kostenlose_unterhaltungsveranstaltung': 'exempted',
  'gänzlich_kostenloses_unterhaltungstreffen': 'exempted', 'völlig_kostenloses_unterhaltungstreffen': 'exempted',
  'gänzlich_kostenlose_vergnügungsveranstaltung': 'exempted', 'gänzlich_kostenloses_vergnügungstreffen': 'exempted',
  'völlig_kostenlose_vergnügungsveranstaltung': 'exempted', 'fantasyromane_verkaufserlöse': 'income',
  'fantastische_romane_verkaufserlöse': 'income', 'fantasyroman_verkaufserlöse': 'income',
  'تكاليف_شراء_مجارف_معدنيه': 'expense', 'metal_shovels_purchase_costs': 'expense',
  'metallschaufeln_anschaffungskosten': 'expense', 'كل_مائه_وتسعه_وأربعين_شهر': 'every_149_months',
  'every_one_hundred_forty_nine_months': 'every_149_months', 'alle_einhundertneunundvierzig_monate': 'every_149_months',
  'كل_مائه_وثمانيه_وأربعين_يوم': 'every_148_days', 'every_one_hundred_forty_eight_days': 'every_148_days',
  'alle_einhundertachtundvierzig_tage': 'every_148_days', 'كل_أربعه_وتمانين_سنه_وست_شهور': 'every_1014_months',
  'كل_أربعه_وثمانين_سنه_وست_شهور': 'every_1014_months', 'every_eighty_four_years_and_six_months': 'every_1014_months',
  'alle_vierundachtzig_jahre_und_sechs_monate': 'every_1014_months',
};
// R157: قبضت مبلغ التجمع/اللقاء التشجيعي بالكامل
// re-billed (التحفيزي/الترحيبي R156 already read —
// neighbours), لسه فلوس الحصة ما اتأرجحتليش/ما
// اتمايلتليش خالص owing (اتزلزلت/اتهزت/rocked kin
// already read — swapped), دفع تمانية وتمانين تمن
// الحصة بس partial, حضر بداية التجمع/اللقاء
// التشجيعي present, ما حضرش التجمع/اللقاء
// التشجيعي خالص absent, حصة لايف على دايالباد/
// بلوي جينز online (بلوجينز/bluejeans/جو تو R156
// already read — neighbours), وجاهية في مقر المدرسة
// الموريتانية/الغينية offline (السنغالية probe held
// — swapped; المالاوية/الليسوتية R156 already read
// — neighbours), اتقلع/اتجذب من جدول الحصص
// cancelled (اتفكك/اتحلل R156 already read —
// swapped), تجمع/لقاء تشجيعي مجاني بالكامل exempt,
// Detektivromane Verkaufserlöse/تكاليف شراء معاول
// معدنية finance categories (Piratenromane
// Verkaufserlöse already signed — neighbour), كل
// مائة وثمانية وأربعين شهر/مائة وسبعة وأربعين
// يوم/تلاتة وتمانين سنة وست شهور frequencies.
const R157_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التشجيعي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التشجيعي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التشجيعي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التشجيعي_بالكامل': 'paid',
  'collected_the_encouraging_gathering_amount_in_full': 'paid', 'received_the_encouraging_gathering_amount_in_full': 'paid',
  'collected_the_encouraging_meeting_amount_in_full': 'paid', 'received_the_encouraging_meeting_amount_in_full': 'paid',
  'ermutigungstreffenbeitrag_komplett_bekommen': 'paid', 'ermutigungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتأرجحتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتأرجحتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتمايلتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتمايلتليش_خالص': 'not_paid',
  'session_money_has_still_not_swung_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_swung_for_me_at_all': 'not_paid',
  'session_money_has_still_not_wobbled_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_wobbled_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschwungen_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschwungen_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgewankt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgewankt_worden': 'not_paid',
  'دفع_تمانيه_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_eighth_of_the_lesson_price': 'partial',
  'nur_ein_achtundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_التشجيعي': 'present',
  'حضر_بدايه_اللقاء_التشجيعي': 'present', 'حضر_من_لحظه_بدايه_التجمع_التشجيعي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التشجيعي': 'present', 'present_from_the_moment_the_encouraging_gathering_started': 'present',
  'present_from_the_moment_the_encouraging_meeting_started': 'present', 'ab_dem_moment_des_ermutigungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_ermutigungsbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_motivationstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_motivationsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التشجيعي_خالص': 'absent',
  'ما_حضرش_اللقاء_التشجيعي_خالص': 'absent', 'ما_حضرش_التجمع_التشجيعي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التشجيعي_النهارده_خالص': 'absent', 'did_not_attend_the_encouraging_gathering_at_all_today': 'absent',
  'did_not_attend_the_encouraging_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_ermutigungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_ermutigungstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_motivationsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_motivationstreffen': 'absent', 'حصه_لايف_علي_دايالباد': 'online',
  'حصه_لايف_علي_بلوي_جينز': 'online', 'حصه_مباشره_عبر_تطبيق_دايال_باد': 'online',
  'درس_لايف_عبر_تطبيق_بلوي_جينز': 'online', 'حصه_مباشره_علي_دايالباد': 'online',
  'درس_مباشر_علي_بلوي_جينز': 'online', 'حصه_مباشره_علي_دايال_باد': 'online',
  'درس_مباشر_علي_دايالباد': 'online', 'درس_لايف_عبر_تطبيق_دايالباد': 'online',
  'حصه_لايف_عبر_تطبيق_بلوي_جينز': 'online', 'live_lesson_via_the_dialpad_app': 'online',
  'online_lesson_via_dialpad_app': 'online', 'live_lesson_via_dialpad_app': 'online',
  'online_lesson_via_the_dialpad_app': 'online', 'online_stunde_über_dialpad_app': 'online',
  'live_stunde_über_die_dialpad_app': 'online', 'live_stunde_über_dialpad_app': 'online',
  'online_stunde_über_die_dialpad_app': 'online', 'وجاهيه_في_مقر_المدرسه_الموريتانيه': 'offline',
  'حضوري_في_مقر_المدرسه_الموريتانيه': 'offline', 'وجاهيه_في_مقر_المدرسه_الغينيه': 'offline',
  'حضوري_في_مقر_المدرسه_الغينيه': 'offline', 'face_to_face_at_the_mauritanian_school': 'offline',
  'präsenz_in_der_mauretanischen_schule': 'offline', 'face_to_face_at_the_guinean_school': 'offline',
  'präsenz_in_der_guineischen_schule': 'offline', 'اتقلع_من_جدول_الحصص': 'cancelled',
  'اتجذب_من_جدول_الحصص': 'cancelled', 'was_levered_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_herausgelöst_worden': 'cancelled', 'was_wrenched_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_herausgezwängt_worden': 'cancelled', 'تجمع_تشجيعي_مجاني_بالكامل': 'exempted',
  'لقاء_تشجيعي_مجاني_بالكامل': 'exempted', 'completely_free_encouraging_gathering': 'exempted',
  'wholly_free_encouraging_gathering': 'exempted', 'completely_free_encouraging_meeting': 'exempted',
  'wholly_free_encouraging_meeting': 'exempted', 'völlig_kostenlose_ermutigungsveranstaltung': 'exempted',
  'gänzlich_kostenloses_ermutigungstreffen': 'exempted', 'völlig_kostenloses_ermutigungstreffen': 'exempted',
  'gänzlich_kostenlose_motivationsveranstaltung': 'exempted', 'gänzlich_kostenloses_motivationstreffen': 'exempted',
  'völlig_kostenlose_motivationsveranstaltung': 'exempted', 'detektivromane_verkaufserlöse': 'income',
  'detektivische_romane_verkaufserlöse': 'income', 'detektivroman_verkaufserlöse': 'income',
  'تكاليف_شراء_معاول_معدنيه': 'expense', 'metal_pickaxes_purchase_costs': 'expense',
  'metallspitzhacken_anschaffungskosten': 'expense', 'كل_مائه_وثمانيه_وأربعين_شهر': 'every_148_months',
  'every_one_hundred_forty_eight_months': 'every_148_months', 'alle_einhundertachtundvierzig_monate': 'every_148_months',
  'كل_مائه_وسبعه_وأربعين_يوم': 'every_147_days', 'every_one_hundred_forty_seven_days': 'every_147_days',
  'alle_einhundertsiebenundvierzig_tage': 'every_147_days', 'كل_تلاته_وتمانين_سنه_وست_شهور': 'every_1002_months',
  'كل_ثلاثه_وثمانين_سنه_وست_شهور': 'every_1002_months', 'every_eighty_three_years_and_six_months': 'every_1002_months',
  'alle_dreiundachtzig_jahre_und_sechs_monate': 'every_1002_months',
};
// R156: قبضت مبلغ التجمع/اللقاء الترحيبي/الاستقبالي
// بالكامل re-billed (التكريمي/الاحتفالي R155 already
// read — neighbours), لسه فلوس الحصة ما اتزلزلتليش/ما
// اتهزتليش خالص owing (اترجفت/اترجرجت/quaked kin
// already read — swapped), دفع سبعة وتمانين تمن الحصة
// بس partial, حضر بداية التجمع/اللقاء
// الترحيبي/الاستقبالي present, ما حضرش التجمع/اللقاء
// الترحيبي/الاستقبالي خالص absent, حصة لايف على جو
// تو/ستارليف online (تشايم/رينجسنترال R155 already
// read — neighbours), وجاهية في مقر المدرسة
// المالاوية/الليسوتية offline (البوتسوانية/الناميبية
// R155 already read — neighbours), اتفكك/اتحلل من
// جدول الحصص cancelled (اتنسل/اتفتل R155 already
// read — swapped), تجمع/لقاء ترحيبي/استقبالي مجاني
// بالكامل exempt, Piratenromane Verkaufserlöse/
// تكاليف شراء مناجل معدنية finance categories
// (Westernromane Verkaufserlöse already signed —
// neighbour), كل مائة وسبعة وأربعين شهر/مائة وستة
// وأربعين يوم/اتنين وتمانين سنة وست شهور frequencies.
const R156_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الترحيبي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الترحيبي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الترحيبي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الترحيبي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_الاستقبالي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الاستقبالي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الاستقبالي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الاستقبالي_بالكامل': 'paid',
  'collected_the_welcoming_gathering_amount_in_full': 'paid', 'received_the_welcoming_gathering_amount_in_full': 'paid',
  'collected_the_welcoming_meeting_amount_in_full': 'paid', 'received_the_welcoming_meeting_amount_in_full': 'paid',
  'collected_the_reception_gathering_amount_in_full': 'paid', 'received_the_reception_gathering_amount_in_full': 'paid',
  'collected_the_reception_meeting_amount_in_full': 'paid', 'received_the_reception_meeting_amount_in_full': 'paid',
  'willkommenstreffenbeitrag_komplett_bekommen': 'paid', 'willkommensbegegnungsbeitrag_komplett_bekommen': 'paid',
  'empfangstreffenbeitrag_komplett_bekommen': 'paid', 'empfangsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتزلزلتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتزلزلتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتهزتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتهزتليش_خالص': 'not_paid',
  'session_money_has_still_not_rocked_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_rocked_for_me_at_all': 'not_paid',
  'session_money_has_still_not_swayed_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_swayed_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschwankt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschwankt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgependelt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgependelt_worden': 'not_paid',
  'دفع_سبعه_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_seventh_of_the_lesson_price': 'partial',
  'nur_ein_siebenundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الترحيبي': 'present',
  'حضر_بدايه_اللقاء_الترحيبي': 'present', 'حضر_بدايه_التجمع_الاستقبالي': 'present',
  'حضر_بدايه_اللقاء_الاستقبالي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الترحيبي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الترحيبي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الاستقبالي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الاستقبالي': 'present', 'present_from_the_moment_the_welcoming_gathering_started': 'present',
  'present_from_the_moment_the_welcoming_meeting_started': 'present', 'present_from_the_moment_the_reception_gathering_started': 'present',
  'present_from_the_moment_the_reception_meeting_started': 'present', 'ab_dem_moment_des_willkommenstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_willkommensbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_empfangstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_empfangsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الترحيبي_خالص': 'absent',
  'ما_حضرش_اللقاء_الترحيبي_خالص': 'absent', 'ما_حضرش_التجمع_الاستقبالي_خالص': 'absent',
  'ما_حضرش_اللقاء_الاستقبالي_خالص': 'absent', 'ما_حضرش_التجمع_الترحيبي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الترحيبي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الاستقبالي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الاستقبالي_النهارده_خالص': 'absent', 'did_not_attend_the_welcoming_gathering_at_all_today': 'absent',
  'did_not_attend_the_welcoming_meeting_at_all_today': 'absent', 'did_not_attend_the_reception_gathering_at_all_today': 'absent',
  'did_not_attend_the_reception_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_willkommensveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_willkommenstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_empfangsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_empfangstreffen': 'absent', 'حصه_لايف_علي_جو_تو': 'online',
  'حصه_لايف_علي_ستارليف': 'online', 'حصه_مباشره_عبر_تطبيق_جو_تو': 'online',
  'درس_لايف_عبر_تطبيق_ستار_ليف': 'online', 'حصه_مباشره_علي_جو_تو_ميتينج': 'online',
  'درس_مباشر_علي_ستارليف': 'online', 'حصه_مباشره_علي_ستار_ليف': 'online',
  'درس_مباشر_علي_جو_تو': 'online', 'درس_لايف_عبر_تطبيق_جو_تو_ميتينج': 'online',
  'حصه_لايف_عبر_تطبيق_ستارليف': 'online', 'live_lesson_via_the_goto_app': 'online',
  'online_lesson_via_goto_meeting': 'online', 'live_lesson_via_goto_meeting_app': 'online',
  'online_lesson_via_the_goto_meeting_app': 'online', 'live_lesson_via_starleaf': 'online',
  'online_lesson_via_starleaf_app': 'online', 'live_lesson_via_the_starleaf_app': 'online',
  'online_lesson_via_the_starleaf_app': 'online', 'online_stunde_über_goto_app': 'online',
  'live_stunde_über_die_starleaf_app': 'online', 'live_stunde_über_goto_meeting_app': 'online',
  'online_stunde_über_starleaf_app': 'online', 'وجاهيه_في_مقر_المدرسه_المالاويه': 'offline',
  'حضوري_في_مقر_المدرسه_المالاويه': 'offline', 'وجاهيه_في_مقر_المدرسه_الليسوتيه': 'offline',
  'حضوري_في_مقر_المدرسه_الليسوتيه': 'offline', 'face_to_face_at_the_malawian_school': 'offline',
  'präsenz_in_der_malawischen_schule': 'offline', 'face_to_face_at_the_lesotho_school': 'offline',
  'präsenz_in_der_lesothischen_schule': 'offline', 'اتفكك_من_جدول_الحصص': 'cancelled',
  'اتحلل_من_جدول_الحصص': 'cancelled', 'was_disentangled_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_entwirrt_worden': 'cancelled', 'was_unwound_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgewickelt_worden': 'cancelled', 'تجمع_ترحيبي_مجاني_بالكامل': 'exempted',
  'لقاء_ترحيبي_مجاني_بالكامل': 'exempted', 'تجمع_استقبالي_مجاني_بالكامل': 'exempted',
  'لقاء_استقبالي_مجاني_بالكامل': 'exempted', 'completely_free_welcoming_gathering': 'exempted',
  'wholly_free_welcoming_gathering': 'exempted', 'completely_free_welcoming_meeting': 'exempted',
  'wholly_free_welcoming_meeting': 'exempted', 'completely_free_reception_gathering': 'exempted',
  'wholly_free_reception_gathering': 'exempted', 'completely_free_reception_meeting': 'exempted',
  'wholly_free_reception_meeting': 'exempted', 'völlig_kostenlose_willkommensveranstaltung': 'exempted',
  'gänzlich_kostenloses_willkommenstreffen': 'exempted', 'völlig_kostenloses_willkommenstreffen': 'exempted',
  'gänzlich_kostenlose_empfangsveranstaltung': 'exempted', 'völlig_kostenloses_empfangstreffen': 'exempted',
  'piratenromane_verkaufserlöse': 'income', 'piratische_romane_verkaufserlöse': 'income',
  'piratenroman_verkaufserlöse': 'income', 'تكاليف_شراء_مناجل_معدنيه': 'expense',
  'metal_sickles_purchase_costs': 'expense', 'metallsicheln_anschaffungskosten': 'expense',
  'كل_مائه_وسبعه_وأربعين_شهر': 'every_147_months', 'every_one_hundred_forty_seven_months': 'every_147_months',
  'alle_einhundertsiebenundvierzig_monate': 'every_147_months', 'كل_مائه_وسته_وأربعين_يوم': 'every_146_days',
  'every_one_hundred_forty_six_days': 'every_146_days', 'alle_einhundertsechsundvierzig_tage': 'every_146_days',
  'كل_اتنين_وتمانين_سنه_وست_شهور': 'every_990_months', 'كل_اثنين_وثمانين_سنه_وست_شهور': 'every_990_months',
  'every_eighty_two_years_and_six_months': 'every_990_months', 'alle_zweiundachtzig_jahre_und_sechs_monate': 'every_990_months',
};
// R155: قبضت مبلغ التجمع/اللقاء التكريمي/الاحتفالي
// بالكامل re-billed (الوداعي/التوديعي R154 already
// read — neighbours), لسه فلوس الحصة ما اترجفتليش/ما
// اترجرجتليش خالص owing (اتنفضت/اتهزهزت/quivered kin
// already read — swapped), دفع ستة وتمانين تمن الحصة
// بس partial, حضر بداية التجمع/اللقاء
// التكريمي/الاحتفالي present, ما حضرش التجمع/اللقاء
// التكريمي/الاحتفالي خالص absent, حصة لايف على
// تشايم/رينجسنترال online (على رينج سنترال/bare chime/
// ringcentral app already read — swapped), وجاهية في
// مقر المدرسة البوتسوانية/الناميبية offline
// (الزامبية/الزيمبابوية R154 already read —
// neighbours), اتنسل/اتفتل من جدول الحصص cancelled
// (اتمط/اتشد R154 already read — swapped), تجمع/لقاء
// تكريمي/احتفالي مجاني بالكامل exempt,
// Westernromane Verkaufserlöse/تكاليف شراء كماشات
// معدنية finance categories (Abenteuerromane
// Verkaufserlöse already signed — neighbour), كل مائة
// وستة وأربعين شهر/مائة وخمسة وأربعين يوم/واحد
// وتمانين سنة وست شهور frequencies.
const R155_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التكريمي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التكريمي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التكريمي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التكريمي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_الاحتفالي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الاحتفالي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الاحتفالي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الاحتفالي_بالكامل': 'paid',
  'collected_the_honorary_gathering_amount_in_full': 'paid', 'received_the_honorary_gathering_amount_in_full': 'paid',
  'collected_the_honorary_meeting_amount_in_full': 'paid', 'received_the_honorary_meeting_amount_in_full': 'paid',
  'collected_the_celebratory_gathering_amount_in_full': 'paid', 'received_the_celebratory_gathering_amount_in_full': 'paid',
  'collected_the_celebratory_meeting_amount_in_full': 'paid', 'received_the_celebratory_meeting_amount_in_full': 'paid',
  'ehrungstreffenbeitrag_komplett_bekommen': 'paid', 'ehrungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'feiertreffenbeitrag_komplett_bekommen': 'paid', 'feierbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اترجفتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اترجفتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اترجرجتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اترجرجتليش_خالص': 'not_paid',
  'session_money_has_still_not_quaked_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_quaked_for_me_at_all': 'not_paid',
  'session_money_has_still_not_jolted_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_jolted_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgebebt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgebebt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgewackelt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgewackelt_worden': 'not_paid',
  'دفع_سته_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_sixth_of_the_lesson_price': 'partial',
  'nur_ein_sechsundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_التكريمي': 'present',
  'حضر_بدايه_اللقاء_التكريمي': 'present', 'حضر_بدايه_التجمع_الاحتفالي': 'present',
  'حضر_بدايه_اللقاء_الاحتفالي': 'present', 'حضر_من_لحظه_بدايه_التجمع_التكريمي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التكريمي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الاحتفالي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الاحتفالي': 'present', 'present_from_the_moment_the_honorary_gathering_started': 'present',
  'present_from_the_moment_the_honorary_meeting_started': 'present', 'present_from_the_moment_the_celebratory_gathering_started': 'present',
  'present_from_the_moment_the_celebratory_meeting_started': 'present', 'ab_dem_moment_des_ehrungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_ehrungsbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_feiertreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_feierbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التكريمي_خالص': 'absent',
  'ما_حضرش_اللقاء_التكريمي_خالص': 'absent', 'ما_حضرش_التجمع_الاحتفالي_خالص': 'absent',
  'ما_حضرش_اللقاء_الاحتفالي_خالص': 'absent', 'ما_حضرش_التجمع_التكريمي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التكريمي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الاحتفالي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الاحتفالي_النهارده_خالص': 'absent', 'did_not_attend_the_honorary_gathering_at_all_today': 'absent',
  'did_not_attend_the_honorary_meeting_at_all_today': 'absent', 'did_not_attend_the_celebratory_gathering_at_all_today': 'absent',
  'did_not_attend_the_celebratory_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_ehrungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_ehrungstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_feierveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_feiertreffen': 'absent', 'حصه_لايف_علي_تشايم': 'online',
  'حصه_لايف_علي_رينجسنترال': 'online', 'حصه_مباشره_عبر_تطبيق_تشايم': 'online',
  'درس_لايف_عبر_تطبيق_تشايم': 'online', 'حصه_مباشره_علي_تشايم': 'online',
  'درس_مباشر_علي_تشايم': 'online', 'درس_لايف_عبر_تطبيق_رينج_سنترال': 'online',
  'حصه_مباشره_علي_رينج_سنترال': 'online', 'درس_مباشر_علي_رينج_سنترال': 'online',
  'حصه_لايف_عبر_تطبيق_رينجسنترال': 'online', 'live_lesson_via_the_chime_app': 'online',
  'online_lesson_via_chime_app': 'online', 'live_lesson_via_chime_app': 'online',
  'online_lesson_via_the_chime_app': 'online', 'live_lesson_via_amazon_chime': 'online',
  'online_lesson_via_amazon_chime': 'online', 'live_lesson_via_the_amazon_chime_app': 'online',
  'online_lesson_via_the_amazon_chime_app': 'online', 'online_stunde_über_chime_app': 'online',
  'live_stunde_über_die_chime_app': 'online', 'live_stunde_über_chime_app': 'online',
  'online_stunde_über_die_chime_app': 'online', 'وجاهيه_في_مقر_المدرسه_البوتسوانيه': 'offline',
  'حضوري_في_مقر_المدرسه_البوتسوانيه': 'offline', 'وجاهيه_في_مقر_المدرسه_الناميبيه': 'offline',
  'حضوري_في_مقر_المدرسه_الناميبيه': 'offline', 'face_to_face_at_the_botswanan_school': 'offline',
  'präsenz_in_der_botsuanischen_schule': 'offline', 'face_to_face_at_the_namibian_school': 'offline',
  'präsenz_in_der_namibischen_schule': 'offline', 'اتنسل_من_جدول_الحصص': 'cancelled',
  'اتفتل_من_جدول_الحصص': 'cancelled', 'was_unraveled_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_aufgefasert_worden': 'cancelled', 'was_untwisted_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_aufgedreht_worden': 'cancelled', 'تجمع_تكريمي_مجاني_بالكامل': 'exempted',
  'لقاء_تكريمي_مجاني_بالكامل': 'exempted', 'تجمع_احتفالي_مجاني_بالكامل': 'exempted',
  'لقاء_احتفالي_مجاني_بالكامل': 'exempted', 'completely_free_honorary_gathering': 'exempted',
  'wholly_free_honorary_gathering': 'exempted', 'completely_free_honorary_meeting': 'exempted',
  'wholly_free_honorary_meeting': 'exempted', 'completely_free_celebratory_gathering': 'exempted',
  'wholly_free_celebratory_gathering': 'exempted', 'completely_free_celebratory_meeting': 'exempted',
  'wholly_free_celebratory_meeting': 'exempted', 'völlig_kostenlose_ehrungsveranstaltung': 'exempted',
  'gänzlich_kostenloses_ehrungstreffen': 'exempted', 'völlig_kostenloses_ehrungstreffen': 'exempted',
  'gänzlich_kostenlose_feierveranstaltung': 'exempted', 'völlig_kostenloses_feiertreffen': 'exempted',
  'westernromane_verkaufserlöse': 'income', 'westliche_romane_verkaufserlöse': 'income',
  'westernroman_verkaufserlöse': 'income', 'تكاليف_شراء_كماشات_معدنيه': 'expense',
  'metal_pliers_purchase_costs': 'expense', 'metallzangen_anschaffungskosten': 'expense',
  'كل_مائه_وسته_وأربعين_شهر': 'every_146_months', 'every_one_hundred_forty_six_months': 'every_146_months',
  'alle_einhundertsechsundvierzig_monate': 'every_146_months', 'كل_مائه_وخمسه_وأربعين_يوم': 'every_145_days',
  'every_one_hundred_forty_five_days': 'every_145_days', 'alle_einhundertfünfundvierzig_tage': 'every_145_days',
  'كل_واحد_وتمانين_سنه_وست_شهور': 'every_978_months', 'كل_واحد_وثمانين_سنه_وست_شهور': 'every_978_months',
  'every_eighty_one_years_and_six_months': 'every_978_months', 'alle_einundachtzig_jahre_und_sechs_monate': 'every_978_months',
};
// R154: قبضت مبلغ التجمع/اللقاء الوداعي/التوديعي
// بالكامل re-billed (الختامي/النهائي R153 already
// read — neighbours), لسه فلوس الحصة ما اتنفضتليش/ما
// اتهزهزتليش خالص owing (اترعشت/اتخفقت/trembled kin
// hervoraufgeflimmert already read — swapped), دفع
// خمسة وتمانين تمن الحصة بس partial, حضر بداية
// التجمع/اللقاء الوداعي/التوديعي present, ما حضرش
// التجمع/اللقاء الوداعي/التوديعي خالص absent, حصة
// لايف على ويرباي/ايت باي ايت online (عبر تطبيق
// ويرباي/bare whereby already read — swapped),
// وجاهية في مقر المدرسة الزامبية/الزيمبابوية
// offline (الموزمبيقية/الأنجولية R153 already read —
// neighbours), اتمط/اتشد من جدول الحصص cancelled
// (اتكشط R153 already read — swapped), تجمع/لقاء
// وداعي/توديعي مجاني بالكامل exempt,
// Kriminalromane Verkaufserlöse/تكاليف شراء مفكات
// معدنية finance categories (عوائد روايات بوليسية/
// crime novels already signed — neighbours), كل مائة
// وخمسة وأربعين شهر/مائة وأربعة وأربعين يوم/تمانين
// سنة وست شهور frequencies.
const R154_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الوداعي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الوداعي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الوداعي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الوداعي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_التوديعي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التوديعي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التوديعي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التوديعي_بالكامل': 'paid',
  'collected_the_farewell_gathering_amount_in_full': 'paid', 'received_the_farewell_gathering_amount_in_full': 'paid',
  'collected_the_farewell_meeting_amount_in_full': 'paid', 'received_the_farewell_meeting_amount_in_full': 'paid',
  'collected_the_valedictory_gathering_amount_in_full': 'paid', 'received_the_valedictory_gathering_amount_in_full': 'paid',
  'collected_the_valedictory_meeting_amount_in_full': 'paid', 'received_the_valedictory_meeting_amount_in_full': 'paid',
  'abschiedstreffenbeitrag_komplett_bekommen': 'paid', 'abschiedsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'verabschiedungstreffenbeitrag_komplett_bekommen': 'paid', 'verabschiedungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتنفضتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتنفضتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتهزهزتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتهزهزتليش_خالص': 'not_paid',
  'session_money_has_still_not_trembled_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_trembled_for_me_at_all': 'not_paid',
  'session_money_has_still_not_shuddered_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_shuddered_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgezittert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgezittert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschauert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschauert_worden': 'not_paid',
  'دفع_خمسه_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_fifth_of_the_lesson_price': 'partial',
  'nur_ein_fünfundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الوداعي': 'present',
  'حضر_بدايه_اللقاء_الوداعي': 'present', 'حضر_بدايه_التجمع_التوديعي': 'present',
  'حضر_بدايه_اللقاء_التوديعي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الوداعي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الوداعي': 'present', 'حضر_من_لحظه_بدايه_التجمع_التوديعي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التوديعي': 'present', 'present_from_the_moment_the_farewell_gathering_started': 'present',
  'present_from_the_moment_the_farewell_meeting_started': 'present', 'present_from_the_moment_the_valedictory_gathering_started': 'present',
  'present_from_the_moment_the_valedictory_meeting_started': 'present', 'ab_dem_moment_des_abschiedstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_abschiedsbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_verabschiedungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_verabschiedungsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الوداعي_خالص': 'absent',
  'ما_حضرش_اللقاء_الوداعي_خالص': 'absent', 'ما_حضرش_التجمع_التوديعي_خالص': 'absent',
  'ما_حضرش_اللقاء_التوديعي_خالص': 'absent', 'ما_حضرش_التجمع_الوداعي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الوداعي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التوديعي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التوديعي_النهارده_خالص': 'absent', 'did_not_attend_the_farewell_gathering_at_all_today': 'absent',
  'did_not_attend_the_farewell_meeting_at_all_today': 'absent', 'did_not_attend_the_valedictory_gathering_at_all_today': 'absent',
  'did_not_attend_the_valedictory_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_abschiedsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_abschiedstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_verabschiedungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_verabschiedungstreffen': 'absent', 'حصه_لايف_علي_ويرباي': 'online',
  'حصه_لايف_علي_ايت_باي_ايت': 'online', 'حصه_مباشره_عبر_تطبيق_ايت_باي_ايت': 'online',
  'درس_لايف_عبر_تطبيق_ايت_باي_ايت': 'online', 'حصه_مباشره_علي_ايت_باي_ايت': 'online',
  'درس_مباشر_علي_ايت_باي_ايت': 'online', 'حصه_لايف_عبر_تطبيق_ايت_باي_ايت': 'online',
  'live_lesson_via_the_whereby_app': 'online', 'online_lesson_via_whereby_app': 'online',
  'live_lesson_via_8x8_app': 'online', 'online_lesson_via_8x8_app': 'online',
  'live_lesson_via_the_8x8_app': 'online', 'online_lesson_via_the_8x8_app': 'online',
  'live_lesson_via_8x8': 'online', 'online_stunde_über_whereby_app': 'online',
  'live_stunde_über_die_whereby_app': 'online', 'live_stunde_über_8x8_app': 'online',
  'online_stunde_über_die_8x8_app': 'online', 'وجاهيه_في_مقر_المدرسه_الزامبيه': 'offline',
  'حضوري_في_مقر_المدرسه_الزامبيه': 'offline', 'face_to_face_at_the_zambian_school': 'offline',
  'präsenz_in_der_sambischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الزيمبابويه': 'offline',
  'حضوري_في_مقر_المدرسه_الزيمبابويه': 'offline', 'face_to_face_at_the_zimbabwean_school': 'offline',
  'präsenz_in_der_simbabwischen_schule': 'offline', 'اتمط_من_جدول_الحصص': 'cancelled',
  'اتشد_من_جدول_الحصص': 'cancelled', 'was_stretched_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gedehnt_worden': 'cancelled', 'was_pulled_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gezogen_worden': 'cancelled', 'تجمع_وداعي_مجاني_بالكامل': 'exempted',
  'لقاء_وداعي_مجاني_بالكامل': 'exempted', 'تجمع_توديعي_مجاني_بالكامل': 'exempted',
  'لقاء_توديعي_مجاني_بالكامل': 'exempted', 'completely_free_farewell_gathering': 'exempted',
  'wholly_free_farewell_gathering': 'exempted', 'completely_free_farewell_meeting': 'exempted',
  'wholly_free_farewell_meeting': 'exempted', 'completely_free_valedictory_gathering': 'exempted',
  'wholly_free_valedictory_gathering': 'exempted', 'completely_free_valedictory_meeting': 'exempted',
  'wholly_free_valedictory_meeting': 'exempted', 'völlig_kostenlose_abschiedsveranstaltung': 'exempted',
  'gänzlich_kostenloses_abschiedstreffen': 'exempted', 'völlig_kostenloses_abschiedstreffen': 'exempted',
  'gänzlich_kostenlose_verabschiedungsveranstaltung': 'exempted', 'völlig_kostenloses_verabschiedungstreffen': 'exempted',
  'kriminalromane_verkaufserlöse': 'income', 'kriminelle_romane_verkaufserlöse': 'income',
  'kriminalroman_verkaufserlöse': 'income', 'تكاليف_شراء_مفكات_معدنيه': 'expense',
  'metal_screwdrivers_purchase_costs': 'expense', 'metallschraubendreher_anschaffungskosten': 'expense',
  'كل_مائه_وخمسه_وأربعين_شهر': 'every_145_months', 'every_one_hundred_forty_five_months': 'every_145_months',
  'alle_einhundertfünfundvierzig_monate': 'every_145_months', 'كل_مائه_وأربعه_وأربعين_يوم': 'every_144_days',
  'كل_مائه_واربعه_وأربعين_يوم': 'every_144_days', 'every_one_hundred_forty_four_days': 'every_144_days',
  'alle_einhundertvierundvierzig_tage': 'every_144_days', 'كل_تمانين_سنه_وست_شهور': 'every_966_months',
  'كل_ثمانين_سنه_وست_شهور': 'every_966_months', 'every_eighty_years_and_six_months': 'every_966_months',
  'alle_achtzig_jahre_und_sechs_monate': 'every_966_months',
};
// R153: قبضت مبلغ التجمع/اللقاء الختامي/النهائي
// بالكامل re-billed (الافتتاحي/الاستهلالي R152 already
// read — neighbours), لسه فلوس الحصة ما اترعشتليش/ما
// اتخفقتليش خالص owing (اتوهجت/اتشعشعت/incandesced/
// hervoraufgeglüht already read — swapped), دفع أربعة
// وتمانين تمن الحصة بس partial, حضر بداية التجمع/
// اللقاء الختامي/النهائي present, ما حضرش التجمع/
// اللقاء الختامي/النهائي خالص absent, حصة لايف عبر
// تطبيق فوناج/بلوجينز online (bare vonage/bluejeans-
// app already read — swapped), وجاهية في مقر المدرسة
// الموزمبيقية/الأنجولية offline (الرواندية/البوروندية
// R152 already read — neighbours), اتكشط/اتحك من جدول
// الحصص cancelled (اتقشر R152/was scraped already
// read — swapped), تجمع/لقاء ختامي/نهائي مجاني
// بالكامل exempt, Fantasieromane Verkaufserlöse/
// تكاليف شراء مطارق معدنية finance categories (fantasy
// novels already signed — neighbour), كل مائة وأربعة
// وأربعين شهر/مائة وتلاتة وأربعين يوم/تسعة وسبعين
// سنة وست شهور frequencies.
const R153_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الختامي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الختامي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الختامي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الختامي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_النهائي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_النهائي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_النهائي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_النهائي_بالكامل': 'paid',
  'collected_the_closing_gathering_amount_in_full': 'paid', 'received_the_closing_gathering_amount_in_full': 'paid',
  'collected_the_closing_meeting_amount_in_full': 'paid', 'received_the_closing_meeting_amount_in_full': 'paid',
  'collected_the_final_gathering_amount_in_full': 'paid', 'received_the_final_gathering_amount_in_full': 'paid',
  'collected_the_final_meeting_amount_in_full': 'paid', 'received_the_final_meeting_amount_in_full': 'paid',
  'abschlusstreffenbeitrag_komplett_bekommen': 'paid', 'abschlussbegegnungsbeitrag_komplett_bekommen': 'paid',
  'endtreffenbeitrag_komplett_bekommen': 'paid', 'endbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اترعشتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اترعشتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتخفقتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتخفقتليش_خالص': 'not_paid',
  'session_money_has_still_not_quivered_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_quivered_for_me_at_all': 'not_paid',
  'session_money_has_still_not_palpitated_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_palpitated_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschimmert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschimmert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeblinkt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeblinkt_worden': 'not_paid',
  'دفع_أربعه_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_fourth_of_the_lesson_price': 'partial',
  'nur_ein_vierundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الختامي': 'present',
  'حضر_بدايه_اللقاء_الختامي': 'present', 'حضر_بدايه_التجمع_النهائي': 'present',
  'حضر_بدايه_اللقاء_النهائي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الختامي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الختامي': 'present', 'حضر_من_لحظه_بدايه_التجمع_النهائي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_النهائي': 'present', 'present_from_the_moment_the_closing_gathering_started': 'present',
  'present_from_the_moment_the_closing_meeting_started': 'present', 'present_from_the_moment_the_final_gathering_started': 'present',
  'present_from_the_moment_the_final_meeting_started': 'present', 'ab_dem_moment_des_abschlusstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_abschlussbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_endtreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_endbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الختامي_خالص': 'absent',
  'ما_حضرش_اللقاء_الختامي_خالص': 'absent', 'ما_حضرش_التجمع_النهائي_خالص': 'absent',
  'ما_حضرش_اللقاء_النهائي_خالص': 'absent', 'ما_حضرش_التجمع_الختامي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الختامي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_النهائي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_النهائي_النهارده_خالص': 'absent', 'did_not_attend_the_closing_gathering_at_all_today': 'absent',
  'did_not_attend_the_closing_meeting_at_all_today': 'absent', 'did_not_attend_the_final_gathering_at_all_today': 'absent',
  'did_not_attend_the_final_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_abschlussveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_abschlusstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_endveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_endtreffen': 'absent', 'حصه_لايف_عبر_تطبيق_فوناج': 'online',
  'درس_مباشر_عبر_تطبيق_فوناج': 'online', 'درس_لايف_علي_تطبيق_فوناج': 'online',
  'حصه_لايف_علي_تطبيق_فوناج': 'online', 'حصه_لايف_علي_فوناج': 'online',
  'حصه_لايف_علي_بلوجينز': 'online', 'حصه_مباشره_عبر_تطبيق_بلوجينز': 'online',
  'درس_لايف_عبر_تطبيق_بلوجينز': 'online', 'حصه_مباشره_علي_بلوجينز': 'online',
  'درس_مباشر_علي_بلوجينز': 'online', 'online_lesson_via_the_vonage_app': 'online',
  'live_lesson_via_the_vonage_app': 'online', 'live_lesson_via_vonage_app': 'online',
  'online_lesson_via_vonage_app': 'online', 'live_lesson_via_blue_jeans_app': 'online',
  'online_lesson_via_blue_jeans_app': 'online', 'live_lesson_via_the_blue_jeans_app': 'online',
  'online_lesson_via_the_blue_jeans_app': 'online', 'live_stunde_über_vonage_app': 'online',
  'online_stunde_über_vonage_app': 'online', 'live_stunde_über_die_vonage_app': 'online',
  'online_stunde_über_die_vonage_app': 'online', 'وجاهيه_في_مقر_المدرسه_الموزمبيقيه': 'offline',
  'حضوري_في_مقر_المدرسه_الموزمبيقيه': 'offline', 'face_to_face_at_the_mozambican_school': 'offline',
  'präsenz_in_der_mosambikanischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الأنجوليه': 'offline',
  'حضوري_في_مقر_المدرسه_الأنجوليه': 'offline', 'face_to_face_at_the_angolan_school': 'offline',
  'präsenz_in_der_angolanischen_schule': 'offline', 'اتكشط_من_جدول_الحصص': 'cancelled',
  'اتحك_من_جدول_الحصص': 'cancelled', 'was_rubbed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gekratzt_worden': 'cancelled', 'was_grazed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gerieben_worden': 'cancelled', 'تجمع_ختامي_مجاني_بالكامل': 'exempted',
  'لقاء_ختامي_مجاني_بالكامل': 'exempted', 'تجمع_نهائي_مجاني_بالكامل': 'exempted',
  'لقاء_نهائي_مجاني_بالكامل': 'exempted', 'completely_free_closing_gathering': 'exempted',
  'wholly_free_closing_gathering': 'exempted', 'completely_free_closing_meeting': 'exempted',
  'wholly_free_closing_meeting': 'exempted', 'completely_free_final_gathering': 'exempted',
  'wholly_free_final_gathering': 'exempted', 'completely_free_final_meeting': 'exempted',
  'wholly_free_final_meeting': 'exempted', 'völlig_kostenlose_abschlussveranstaltung': 'exempted',
  'gänzlich_kostenloses_abschlusstreffen': 'exempted', 'völlig_kostenloses_abschlusstreffen': 'exempted',
  'gänzlich_kostenlose_endveranstaltung': 'exempted', 'völlig_kostenloses_endtreffen': 'exempted',
  'fantasieromane_verkaufserlöse': 'income', 'fantastische_romane_verkaufserlöse': 'income',
  'fantasieroman_verkaufserlöse': 'income', 'عوائد_بيع_روايات_خياليه': 'income',
  'einnahmen_aus_verkauf_von_fantasieromanen': 'income', 'تكاليف_شراء_مطارق_معدنيه': 'expense',
  'metal_hammers_purchase_costs': 'expense', 'metallhämmer_anschaffungskosten': 'expense',
  'كل_مائه_وأربعه_وأربعين_شهر': 'every_144_months', 'كل_مائه_واربعه_وأربعين_شهر': 'every_144_months',
  'every_one_hundred_forty_four_months': 'every_144_months', 'alle_einhundertvierundvierzig_monate': 'every_144_months',
  'كل_مائه_وتلاته_وأربعين_يوم': 'every_143_days', 'كل_مائه_وثلاثه_وأربعين_يوم': 'every_143_days',
  'every_one_hundred_forty_three_days': 'every_143_days', 'alle_einhundertdreiundvierzig_tage': 'every_143_days',
  'كل_تسعه_وسبعين_سنه_وست_شهور': 'every_954_months', 'every_seventy_nine_years_and_six_months': 'every_954_months',
  'alle_neunundsiebzig_jahre_und_sechs_monate': 'every_954_months',
};
// R152: قبضت مبلغ التجمع/اللقاء الافتتاحي/الاستهلالي
// بالكامل re-billed (التمهيدي R151 already read —
// neighbour), لسه فلوس الحصة ما اتبهرتليش/ما
// اتوهوهتليش خالص owing (اتنورت/اتلمعت/scintillated/
// hervoraufgeleuchtet already read — swapped), دفع
// تلاتة وتمانين تمن الحصة بس partial, حضر بداية
// التجمع/اللقاء الافتتاحي/الاستهلالي present, ما حضرش
// التجمع/اللقاء الافتتاحي/الاستهلالي خالص absent,
// حصة لايف عبر تطبيق ريستريم/ستريم لابز online (bare
// via restream already read — swapped), وجاهية في مقر
// المدرسة الرواندية/البوروندية offline (الأوغندية/
// التنزانية R151 already read — neighbours), اتقشر/
// اتنحت من جدول الحصص cancelled (اتكحت R151 already
// read — swapped), تجمع/لقاء افتتاحي/استهلالي مجاني
// بالكامل exempt, Liebesromane Verkaufserlöse/تكاليف
// شراء مثاقب معدنية finance categories (روايات
// رومانسية already signed — neighbour), كل مائة
// وتلاتة وأربعين شهر/مائة واتنين وأربعين يوم/تمانية
// وسبعين سنة وست شهور frequencies.
const R152_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الافتتاحي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الافتتاحي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الافتتاحي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الافتتاحي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_الاستهلالي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الاستهلالي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الاستهلالي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الاستهلالي_بالكامل': 'paid',
  'collected_the_opening_gathering_amount_in_full': 'paid', 'received_the_opening_gathering_amount_in_full': 'paid',
  'collected_the_opening_meeting_amount_in_full': 'paid', 'received_the_opening_meeting_amount_in_full': 'paid',
  'collected_the_inaugural_gathering_amount_in_full': 'paid', 'received_the_inaugural_gathering_amount_in_full': 'paid',
  'collected_the_inaugural_meeting_amount_in_full': 'paid', 'received_the_inaugural_meeting_amount_in_full': 'paid',
  'eröffnungstreffenbeitrag_komplett_bekommen': 'paid', 'eröffnungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'einleitungstreffenbeitrag_komplett_bekommen': 'paid', 'einleitungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتبهرتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبهرتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتوهوهتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتوهوهتليش_خالص': 'not_paid',
  'session_money_has_still_not_phosphoresced_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_phosphoresced_for_me_at_all': 'not_paid',
  'session_money_has_still_not_radioluminesced_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_radioluminesced_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgephosphoresziert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgephosphoresziert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeszintilliert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeszintilliert_worden': 'not_paid',
  'دفع_تلاته_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_third_of_the_lesson_price': 'partial',
  'nur_ein_dreiundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الافتتاحي': 'present',
  'حضر_بدايه_اللقاء_الافتتاحي': 'present', 'حضر_بدايه_التجمع_الاستهلالي': 'present',
  'حضر_بدايه_اللقاء_الاستهلالي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الافتتاحي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الافتتاحي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الاستهلالي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الاستهلالي': 'present', 'present_from_the_moment_the_opening_gathering_started': 'present',
  'present_from_the_moment_the_opening_meeting_started': 'present', 'present_from_the_moment_the_inaugural_gathering_started': 'present',
  'present_from_the_moment_the_inaugural_meeting_started': 'present', 'ab_dem_moment_des_eröffnungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_eröffnungsbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_einleitungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_einleitungsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الافتتاحي_خالص': 'absent',
  'ما_حضرش_اللقاء_الافتتاحي_خالص': 'absent', 'ما_حضرش_التجمع_الاستهلالي_خالص': 'absent',
  'ما_حضرش_اللقاء_الاستهلالي_خالص': 'absent', 'ما_حضرش_التجمع_الافتتاحي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الافتتاحي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الاستهلالي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الاستهلالي_النهارده_خالص': 'absent', 'did_not_attend_the_opening_gathering_at_all_today': 'absent',
  'did_not_attend_the_opening_meeting_at_all_today': 'absent', 'did_not_attend_the_inaugural_gathering_at_all_today': 'absent',
  'did_not_attend_the_inaugural_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_eröffnungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_eröffnungstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_einleitungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_einleitungstreffen': 'absent', 'حصه_لايف_عبر_تطبيق_ريستريم': 'online',
  'درس_مباشر_عبر_تطبيق_ريستريم': 'online', 'درس_لايف_علي_تطبيق_ريستريم': 'online',
  'حصه_لايف_علي_تطبيق_ريستريم': 'online', 'حصه_لايف_علي_ريستريم': 'online',
  'حصه_لايف_عبر_تطبيق_ستريم_لابز': 'online', 'درس_مباشر_عبر_تطبيق_ستريم_لابز': 'online',
  'درس_لايف_علي_تطبيق_ستريم_لابز': 'online', 'حصه_لايف_علي_تطبيق_ستريم_لابز': 'online',
  'حصه_لايف_علي_ستريم_لابز': 'online', 'online_lesson_via_the_restream_app': 'online',
  'live_lesson_via_the_restream_app': 'online', 'live_lesson_via_streamlabs_app': 'online',
  'online_lesson_via_the_streamlabs_app': 'online', 'online_lesson_via_streamlabs_app': 'online',
  'live_lesson_via_the_streamlabs_app': 'online', 'live_lesson_via_stream_labs_app': 'online',
  'online_lesson_via_the_stream_labs_app': 'online', 'live_stunde_über_die_restream_app': 'online',
  'online_stunde_über_die_restream_app': 'online', 'live_stunde_über_streamlabs_app': 'online',
  'online_stunde_über_die_streamlabs_app': 'online', 'live_stunde_über_die_streamlabs_app': 'online',
  'online_stunde_über_streamlabs_app': 'online', 'وجاهيه_في_مقر_المدرسه_الروانديه': 'offline',
  'حضوري_في_مقر_المدرسه_الروانديه': 'offline', 'face_to_face_at_the_rwandan_school': 'offline',
  'präsenz_in_der_ruandischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_البورونديه': 'offline',
  'حضوري_في_مقر_المدرسه_البورونديه': 'offline', 'face_to_face_at_the_burundian_school': 'offline',
  'präsenz_in_der_burundischen_schule': 'offline', 'اتقشر_من_جدول_الحصص': 'cancelled',
  'اتنحت_من_جدول_الحصص': 'cancelled', 'was_peeled_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_geschält_worden': 'cancelled', 'was_carved_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_geschnitzt_worden': 'cancelled', 'تجمع_افتتاحي_مجاني_بالكامل': 'exempted',
  'لقاء_افتتاحي_مجاني_بالكامل': 'exempted', 'تجمع_استهلالي_مجاني_بالكامل': 'exempted',
  'لقاء_استهلالي_مجاني_بالكامل': 'exempted', 'completely_free_opening_gathering': 'exempted',
  'wholly_free_opening_meeting': 'exempted', 'completely_free_opening_meeting': 'exempted',
  'wholly_free_opening_gathering': 'exempted', 'completely_free_inaugural_gathering': 'exempted',
  'wholly_free_inaugural_meeting': 'exempted', 'completely_free_inaugural_meeting': 'exempted',
  'wholly_free_inaugural_gathering': 'exempted', 'völlig_kostenlose_eröffnungsveranstaltung': 'exempted',
  'gänzlich_kostenloses_eröffnungstreffen': 'exempted', 'völlig_kostenloses_eröffnungstreffen': 'exempted',
  'gänzlich_kostenlose_einleitungsveranstaltung': 'exempted', 'völlig_kostenloses_einleitungstreffen': 'exempted',
  'liebesromane_verkaufserlöse': 'income', 'romantische_romane_verkaufserlöse': 'income',
  'liebesroman_verkaufserlöse': 'income', 'تكاليف_شراء_مثاقب_معدنيه': 'expense',
  'metal_drills_purchase_costs': 'expense', 'metallbohrer_anschaffungskosten': 'expense',
  'كل_مائه_وتلاته_وأربعين_شهر': 'every_143_months', 'كل_مائه_وثلاثه_وأربعين_شهر': 'every_143_months',
  'every_one_hundred_forty_three_months': 'every_143_months', 'alle_einhundertdreiundvierzig_monate': 'every_143_months',
  'كل_مائه_واتنين_وأربعين_يوم': 'every_142_days', 'كل_مائه_واثنين_وأربعين_يوم': 'every_142_days',
  'every_one_hundred_forty_two_days': 'every_142_days', 'alle_einhundertzweiundvierzig_tage': 'every_142_days',
  'كل_تمانيه_وسبعين_سنه_وست_شهور': 'every_942_months', 'كل_ثمانيه_وسبعين_سنه_وست_شهور': 'every_942_months',
  'every_seventy_eight_years_and_six_months': 'every_942_months', 'alle_achtundsiebzig_jahre_und_sechs_monate': 'every_942_months',
};
const R151_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التمهيدي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التمهيدي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التمهيدي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التمهيدي_بالكامل': 'paid',
  'collected_the_introductory_gathering_amount_in_full': 'paid', 'received_the_introductory_gathering_amount_in_full': 'paid',
  'collected_the_introductory_meeting_amount_in_full': 'paid', 'received_the_introductory_meeting_amount_in_full': 'paid',
  'einführungstreffenbeitrag_komplett_bekommen': 'paid', 'einführungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اترقرقتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اترقرقتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتزهرتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتزهرتليش_خالص': 'not_paid',
  'session_money_has_still_not_fluoresced_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_fluoresced_for_me_at_all': 'not_paid',
  'session_money_has_still_not_luminesced_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_luminesced_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflimmert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflimmert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglitzert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglitzert_worden': 'not_paid',
  'دفع_اتنين_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_second_of_the_lesson_price': 'partial',
  'nur_ein_zweiundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_التمهيدي': 'present',
  'حضر_بدايه_اللقاء_التمهيدي': 'present', 'حضر_من_لحظه_بدايه_التجمع_التمهيدي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التمهيدي': 'present', 'present_from_the_moment_the_introductory_gathering_started': 'present',
  'present_from_the_moment_the_introductory_meeting_started': 'present', 'ab_dem_moment_des_einführungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_einführungsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التمهيدي_خالص': 'absent',
  'ما_حضرش_اللقاء_التمهيدي_خالص': 'absent', 'ما_حضرش_التجمع_التمهيدي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التمهيدي_النهارده_خالص': 'absent', 'did_not_attend_the_introductory_gathering_at_all_today': 'absent',
  'did_not_attend_the_introductory_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_einführungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_einführungstreffen': 'absent', 'حصه_لايف_عبر_تطبيق_لايف_ستورم': 'online',
  'درس_مباشر_عبر_تطبيق_لايف_ستورم': 'online', 'درس_لايف_علي_تطبيق_لايف_ستورم': 'online',
  'حصه_لايف_علي_تطبيق_لايف_ستورم': 'online', 'حصه_لايف_علي_لايف_ستورم': 'online',
  'حصه_لايف_عبر_تطبيق_بيج_بلو_باتن': 'online', 'درس_مباشر_عبر_تطبيق_بيج_بلو_باتن': 'online',
  'درس_لايف_علي_تطبيق_بيج_بلو_باتن': 'online', 'حصه_لايف_علي_تطبيق_بيج_بلو_باتن': 'online',
  'حصه_لايف_علي_بيج_بلو_باتن': 'online', 'live_lesson_via_livestorm_app': 'online',
  'online_lesson_via_the_livestorm_app': 'online', 'online_lesson_via_livestorm_app': 'online',
  'live_lesson_via_the_livestorm_app': 'online', 'live_lesson_via_bigbluebutton_app': 'online',
  'online_lesson_via_the_bigbluebutton_app': 'online', 'online_lesson_via_bigbluebutton_app': 'online',
  'live_lesson_via_the_bigbluebutton_app': 'online', 'live_lesson_via_big_blue_button_app': 'online',
  'live_stunde_über_livestorm_app': 'online', 'online_stunde_über_die_livestorm_app': 'online',
  'live_stunde_über_die_livestorm_app': 'online', 'online_stunde_über_livestorm_app': 'online',
  'live_stunde_über_bigbluebutton_app': 'online', 'online_stunde_über_die_bigbluebutton_app': 'online',
  'live_stunde_über_die_bigbluebutton_app': 'online', 'online_stunde_über_bigbluebutton_app': 'online',
  'وجاهيه_في_مقر_المدرسه_الأوغنديه': 'offline', 'حضوري_في_مقر_المدرسه_الأوغنديه': 'offline',
  'face_to_face_at_the_ugandan_school': 'offline', 'präsenz_in_der_ugandischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_التنزانيه': 'offline', 'حضوري_في_مقر_المدرسه_التنزانيه': 'offline',
  'face_to_face_at_the_tanzanian_school': 'offline', 'präsenz_in_der_tansanischen_schule': 'offline',
  'اتكحت_من_جدول_الحصص': 'cancelled', 'اتسلخ_من_جدول_الحصص': 'cancelled',
  'was_scraped_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_geschabt_worden': 'cancelled',
  'was_shaved_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_rasiert_worden': 'cancelled',
  'تجمع_تمهيدي_مجاني_بالكامل': 'exempted', 'لقاء_تمهيدي_مجاني_بالكامل': 'exempted',
  'completely_free_introductory_gathering': 'exempted', 'wholly_free_introductory_meeting': 'exempted',
  'completely_free_introductory_meeting': 'exempted', 'wholly_free_introductory_gathering': 'exempted',
  'völlig_kostenlose_einführungsveranstaltung': 'exempted', 'gänzlich_kostenloses_einführungstreffen': 'exempted',
  'völlig_kostenloses_einführungstreffen': 'exempted', 'geschichtsromane_verkaufserlöse': 'income',
  'einnahmen_aus_verkauf_von_geschichtsromanen': 'income', 'historische_romane_verkaufserlöse': 'income',
  'تكاليف_شراء_مناشير_معدنيه': 'expense', 'metal_saws_purchase_costs': 'expense',
  'metallsägen_anschaffungskosten': 'expense', 'كل_مائه_واتنين_وأربعين_شهر': 'every_142_months',
  'كل_مائه_واثنين_وأربعين_شهر': 'every_142_months', 'every_one_hundred_forty_two_months': 'every_142_months',
  'alle_einhundertzweiundvierzig_monate': 'every_142_months', 'كل_مائه_وواحد_وأربعين_يوم': 'every_141_days',
  'كل_مائه_وواحد_واربعين_يوم': 'every_141_days', 'every_one_hundred_forty_one_days': 'every_141_days',
  'alle_einhunderteinundvierzig_tage': 'every_141_days', 'كل_سبعه_وسبعين_سنه_وست_شهور': 'every_930_months',
  'every_seventy_seven_years_and_six_months': 'every_930_months', 'alle_siebenundsiebzig_jahre_und_sechs_monate': 'every_930_months',
};
// R150: قبضت مبلغ التجمع/اللقاء الإعدادي بالكامل
// re-billed (التوجيهي R149 + التأهيلي R148 already read —
// neighbours), لسه فلوس الحصة ما اترونقتليش/ما
// اتزهزهتليش خالص owing (اتلهوجت/اتشوطت/اتبرقت/
// shimmered already read — swapped), دفع واحد وتمانين
// تمن الحصة بس partial, حضر بداية التجمع/اللقاء
// الإعدادي present (حضر بداية التجمع التوجيهي already
// read — neighbour), ما حضرش التجمع/اللقاء الإعدادي
// خالص absent, حصة لايف عبر تطبيق جيتسي/ديلي online
// (bare عبر جيتسي already read — swapped), وجاهية في
// مقر المدرسة النيجيرية/الإثيوبية offline
// (الكاميرونية/السنغالية R149 already read —
// neighbours), اتحش/اتنتف من جدول الحصص cancelled
// (اتجز/اتقصف already read — swapped), تجمع/لقاء
// إعدادي مجاني بالكامل exempt (orientation free
// already read — neighbour), عوائد بيع روايات
// أسطورية/تكاليف شراء مبارد معدنية finance
// categories, كل مائة وواحد وأربعين شهر/مائة وأربعين
// يوم/ستة وسبعين سنة وست شهور frequencies.
const R150_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الإعدادي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الإعدادي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الإعدادي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الإعدادي_بالكامل': 'paid',
  'collected_the_preparatory_gathering_amount_in_full': 'paid', 'received_the_preparatory_gathering_amount_in_full': 'paid',
  'collected_the_preparatory_meeting_amount_in_full': 'paid', 'received_the_preparatory_meeting_amount_in_full': 'paid',
  'vorbereitungstreffenbeitrag_komplett_bekommen': 'paid', 'vorbereitungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اترونقتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اترونقتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتزهزهتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتزهزهتليش_خالص': 'not_paid',
  'session_money_has_still_not_fulgurated_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_fulgurated_for_me_at_all': 'not_paid',
  'session_money_has_still_not_refulged_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_refulged_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgestrahlt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgestrahlt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglänzt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglänzt_worden': 'not_paid',
  'دفع_واحد_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_first_of_the_lesson_price': 'partial',
  'nur_ein_einundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الإعدادي': 'present',
  'حضر_بدايه_اللقاء_الإعدادي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الإعدادي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الإعدادي': 'present', 'present_from_the_moment_the_preparatory_gathering_started': 'present',
  'present_from_the_moment_the_preparatory_meeting_started': 'present', 'ab_dem_moment_des_vorbereitungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_vorbereitungsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الإعدادي_خالص': 'absent',
  'ما_حضرش_اللقاء_الإعدادي_خالص': 'absent', 'ما_حضرش_التجمع_الإعدادي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الإعدادي_النهارده_خالص': 'absent', 'did_not_attend_the_preparatory_gathering_at_all_today': 'absent',
  'did_not_attend_the_preparatory_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_vorbereitungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_vorbereitungstreffen': 'absent', 'حصه_لايف_عبر_تطبيق_جيتسي': 'online',
  'درس_مباشر_عبر_تطبيق_جيتسي': 'online', 'درس_لايف_علي_تطبيق_جيتسي': 'online',
  'حصه_لايف_علي_تطبيق_جيتسي': 'online', 'حصه_لايف_عبر_تطبيق_ديلي': 'online',
  'درس_مباشر_عبر_تطبيق_ديلي': 'online', 'درس_لايف_علي_تطبيق_ديلي': 'online',
  'حصه_لايف_علي_تطبيق_ديلي': 'online', 'حصه_لايف_عبر_ديلي': 'online',
  'حصه_لايف_علي_ديلي': 'online', 'درس_مباشر_عبر_ديلي': 'online',
  'live_lesson_via_jitsi_app': 'online', 'online_lesson_via_the_jitsi_app': 'online',
  'online_lesson_via_jitsi_app': 'online', 'live_lesson_via_the_jitsi_app': 'online',
  'live_lesson_via_daily_app': 'online', 'online_lesson_via_the_daily_app': 'online',
  'online_lesson_via_daily_app': 'online', 'live_lesson_via_the_daily_app': 'online',
  'live_lesson_via_daily': 'online', 'live_stunde_über_jitsi_app': 'online',
  'online_stunde_über_die_jitsi_app': 'online', 'live_stunde_über_die_jitsi_app': 'online',
  'online_stunde_über_jitsi_app': 'online', 'live_stunde_über_daily_app': 'online',
  'online_stunde_über_die_daily_app': 'online', 'live_stunde_über_die_daily_app': 'online',
  'online_stunde_über_daily_app': 'online', 'وجاهيه_في_مقر_المدرسه_النيجيريه': 'offline',
  'حضوري_في_مقر_المدرسه_النيجيريه': 'offline', 'face_to_face_at_the_nigerian_school': 'offline',
  'präsenz_in_der_nigerianischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الإثيوبيه': 'offline',
  'حضوري_في_مقر_المدرسه_الإثيوبيه': 'offline', 'face_to_face_at_the_ethiopian_school': 'offline',
  'präsenz_in_der_äthiopischen_schule': 'offline', 'اتحش_من_جدول_الحصص': 'cancelled',
  'اتنتف_من_جدول_الحصص': 'cancelled', 'was_mowed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gerupft_worden': 'cancelled', 'was_plucked_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gesichelt_worden': 'cancelled', 'تجمع_إعدادي_مجاني_بالكامل': 'exempted',
  'لقاء_إعدادي_مجاني_بالكامل': 'exempted', 'completely_free_preparatory_gathering': 'exempted',
  'wholly_free_preparatory_meeting': 'exempted', 'completely_free_preparatory_meeting': 'exempted',
  'wholly_free_preparatory_gathering': 'exempted', 'völlig_kostenlose_vorbereitungsveranstaltung': 'exempted',
  'gänzlich_kostenloses_vorbereitungstreffen': 'exempted', 'völlig_kostenloses_vorbereitungstreffen': 'exempted',
  'عوائد_بيع_روايات_أسطوريه': 'income', 'mythical_novels_sales_revenue': 'income',
  'mythenromane_verkaufserlöse': 'income', 'einnahmen_aus_verkauf_von_mythenromanen': 'income',
  'تكاليف_شراء_مبارد_معدنيه': 'expense', 'metal_files_purchase_costs': 'expense',
  'metallfeilen_anschaffungskosten': 'expense', 'كل_مائه_وواحد_وأربعين_شهر': 'every_141_months',
  'كل_مائه_وواحد_واربعين_شهر': 'every_141_months', 'every_one_hundred_forty_one_months': 'every_141_months',
  'alle_einhunderteinundvierzig_monate': 'every_141_months', 'كل_مائه_وأربعين_يوم': 'every_140_days',
  'كل_مائه_واربعين_يوم': 'every_140_days', 'every_one_hundred_forty_days': 'every_140_days',
  'alle_einhundertvierzig_tage': 'every_140_days', 'كل_سته_وسبعين_سنه_وست_شهور': 'every_918_months',
  'every_seventy_six_years_and_six_months': 'every_918_months', 'alle_sechsundsiebzig_jahre_und_sechs_monate': 'every_918_months',
};
// R149: قبضت مبلغ التجمع/اللقاء التوجيهي بالكامل
// re-billed (التأهيلي R148 + التنموي R147 already read —
// neighbours), لسه فلوس الحصة ما اتلهوجتليش/ما
// اتشوطتليش خالص owing (اتحمست/اتنشطت/اتنورت/glowed
// already read — swapped), دفع تمانين تمن الحصة بس
// partial, present from the moment the orientation
// gathering started (حضر بداية التجمع التوجيهي +
// guidance already read — neighbours), ما حضرش
// التجمع/اللقاء التوجيهي خالص absent (النهاردة form
// already read — neighbour), حصة لايف عبر تطبيق
// ويرباي/جوتو ويبينار online (bare عبر ويرباي already
// read — swapped), وجاهية في مقر المدرسة
// الكاميرونية/السنغالية offline (الغانية/الكينية R148
// already read — neighbours), اتجز/اتقصف من جدول
// الحصص cancelled (اتفسخ/اتبتر already read —
// swapped), تجمع/لقاء توجيهي مجاني بالكامل exempt
// (guidance free already read — neighbour), عوائد
// بيع روايات مغامرات/تكاليف شراء أزاميل معدنية
// finance categories, كل مائة وأربعين شهر/مائة
// وتسعة وتلاتين يوم/خمسة وسبعين سنة وست شهور
// frequencies.
const R149_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التوجيهي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التوجيهي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التوجيهي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التوجيهي_بالكامل': 'paid',
  'collected_the_orientation_gathering_amount_in_full': 'paid', 'received_the_orientation_gathering_amount_in_full': 'paid',
  'collected_the_orientation_meeting_amount_in_full': 'paid', 'received_the_orientation_meeting_amount_in_full': 'paid',
  'orientierungstreffenbeitrag_komplett_bekommen': 'paid', 'orientierungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتلهوجتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتلهوجتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتشوطتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتشوطتليش_خالص': 'not_paid',
  'session_money_has_still_not_incandesced_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_incandesced_for_me_at_all': 'not_paid',
  'session_money_has_still_not_effulged_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_effulged_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeglommen_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeglommen_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeblitzt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeblitzt_worden': 'not_paid',
  'دفع_تمانين_تمن_الحصه_بس': 'partial', 'paid_an_eightieth_of_the_lesson_price': 'partial',
  'nur_ein_achtzigstel_des_stundenpreises_bezahlt': 'partial', 'present_from_the_moment_the_orientation_gathering_started': 'present',
  'present_from_the_moment_the_orientation_meeting_started': 'present', 'ab_dem_moment_des_orientierungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_orientierungsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التوجيهي_خالص': 'absent',
  'ما_حضرش_اللقاء_التوجيهي_خالص': 'absent', 'did_not_attend_the_orientation_gathering_at_all_today': 'absent',
  'did_not_attend_the_orientation_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_orientierungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_orientierungstreffen': 'absent', 'حصه_لايف_عبر_تطبيق_ويرباي': 'online',
  'درس_مباشر_عبر_تطبيق_ويرباي': 'online', 'درس_لايف_علي_تطبيق_ويرباي': 'online',
  'حصه_لايف_علي_تطبيق_ويرباي': 'online', 'حصه_لايف_عبر_تطبيق_جوتو_ويبينار': 'online',
  'درس_مباشر_عبر_تطبيق_جوتو_ويبينار': 'online', 'حصه_لايف_عبر_جوتو_ويبينار': 'online',
  'حصه_لايف_علي_جوتو_ويبينار': 'online', 'live_lesson_via_whereby_app': 'online',
  'online_lesson_via_the_whereby_app': 'online', 'live_lesson_via_gotowebinar_app': 'online',
  'online_lesson_via_goto_webinar_app': 'online', 'live_stunde_über_whereby_app': 'online',
  'online_stunde_über_die_whereby_app': 'online', 'live_stunde_über_gotowebinar_app': 'online',
  'online_stunde_über_die_gotowebinar_app': 'online', 'وجاهيه_في_مقر_المدرسه_الكاميرونيه': 'offline',
  'حضوري_في_مقر_المدرسه_الكاميرونيه': 'offline', 'face_to_face_at_the_cameroonian_school': 'offline',
  'präsenz_in_der_kamerunischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_السنغاليه': 'offline',
  'حضوري_في_مقر_المدرسه_السنغاليه': 'offline', 'face_to_face_at_the_senegalese_school': 'offline',
  'präsenz_in_der_senegalesischen_schule': 'offline', 'اتجز_من_جدول_الحصص': 'cancelled',
  'اتقصف_من_جدول_الحصص': 'cancelled', 'was_sheared_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_geschoren_worden': 'cancelled', 'was_clipped_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gemäht_worden': 'cancelled', 'تجمع_توجيهي_مجاني_بالكامل': 'exempted',
  'لقاء_توجيهي_مجاني_بالكامل': 'exempted', 'completely_free_orientation_gathering': 'exempted',
  'wholly_free_orientation_meeting': 'exempted', 'completely_free_orientation_meeting': 'exempted',
  'wholly_free_orientation_gathering': 'exempted', 'völlig_kostenlose_orientierungsveranstaltung': 'exempted',
  'gänzlich_kostenloses_orientierungstreffen': 'exempted', 'عوائد_بيع_روايات_مغامرات': 'income',
  'adventure_novels_sales_revenue': 'income', 'abenteuerromane_verkaufserlöse': 'income',
  'تكاليف_شراء_أزاميل_معدنيه': 'expense', 'metal_chisels_purchase_costs': 'expense',
  'metallmeißel_anschaffungskosten': 'expense', 'كل_مائه_وأربعين_شهر': 'every_140_months',
  'كل_مائه_واربعين_شهر': 'every_140_months', 'every_one_hundred_forty_months': 'every_140_months',
  'alle_einhundertvierzig_monate': 'every_140_months', 'كل_مائه_وتسعه_وتلاتين_يوم': 'every_139_days',
  'كل_مائه_وتسعه_وثلاثين_يوم': 'every_139_days', 'every_one_hundred_thirty_nine_days': 'every_139_days',
  'alle_einhundertneununddreißig_tage': 'every_139_days', 'كل_خمسه_وسبعين_سنه_وست_شهور': 'every_906_months',
  'every_seventy_five_years_and_six_months': 'every_906_months', 'alle_fünfundsiebzig_jahre_und_sechs_monate': 'every_906_months',
};
// R148: قبضت مبلغ التجمع/اللقاء التأهيلي بالكامل
// re-billed (التنموي R147 + التوعوي R146 already read —
// neighbours; probe-failed fresh, not held from R143
// ندوة تأهيلية), لسه فلوس الحصة ما اتحمستليش/ما
// اتنشطتليش خالص owing (اتسخنت/اتدفت R147 +
// اتولعت/اتوهجت/sparkled already read — swapped),
// دفع تسعة وسبعين تمن الحصة بس partial, حضر من لحظة
// بداية التجمع/اللقاء التأهيلي present, ما حضرش
// التجمع/اللقاء التأهيلي النهاردة خالص absent, حصة
// لايف عبر تطبيق رينج سنترال/رينج سنترال online
// (bare رينجسنترال already read — swapped), وجاهية في
// مقر المدرسة الغانية/الكينية offline (المكسيكية/
// السلفادورية R147 + الكوبية/الهندوراسية already read
// — neighbours), اتفسخ/اتبتر من جدول الحصص cancelled
// (اتشال/اتكنس already read — swapped), تجمع/لقاء
// تأهيلي مجاني بالكامل exempt, عوائد بيع روايات
// جريمة/تكاليف شراء فراجير معدنية finance categories
// (روايات بوليسية already read R143 — swapped), كل
// مائة وتسعة وتلاتين شهر/مائة وتمانية وتلاتين يوم/
// أربعة وسبعين سنة وست شهور frequencies.
const R148_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التأهيلي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التأهيلي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التأهيلي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التأهيلي_بالكامل': 'paid',
  'collected_the_qualifying_gathering_amount_in_full': 'paid', 'received_the_qualifying_gathering_amount_in_full': 'paid',
  'collected_the_qualifying_meeting_amount_in_full': 'paid', 'received_the_qualifying_meeting_amount_in_full': 'paid',
  'qualifizierungstreffenbeitrag_komplett_bekommen': 'paid', 'qualifizierungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتحمستليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتحمستليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتنشطتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتنشطتليش_خالص': 'not_paid',
  'session_money_has_still_not_blazed_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_blazed_for_me_at_all': 'not_paid',
  'session_money_has_still_not_smoldered_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_smoldered_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeleuchtet_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeleuchtet_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglommen_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglommen_worden': 'not_paid',
  'دفع_تسعه_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_ninth_of_the_lesson_price': 'partial',
  'nur_ein_neunundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التأهيلي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التأهيلي': 'present', 'حضر_بدايه_التجمع_التأهيلي': 'present',
  'حضر_بدايه_اللقاء_التأهيلي': 'present', 'present_from_the_moment_the_qualifying_gathering_started': 'present',
  'present_from_the_moment_the_qualifying_meeting_started': 'present', 'ab_dem_moment_des_qualifizierungsbegegnungsstarts_anwesend': 'present',
  'ab_dem_moment_des_qualifizierungstreffenbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التأهيلي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التأهيلي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التأهيلي_خالص': 'absent',
  'ما_حضرش_اللقاء_التأهيلي_خالص': 'absent', 'did_not_attend_the_qualifying_gathering_at_all_today': 'absent',
  'did_not_attend_the_qualifying_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_qualifizierungsbegegnung': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_qualifizierungsveranstaltung': 'absent', 'حصه_لايف_عبر_تطبيق_رينج_سنترال': 'online',
  'درس_مباشر_عبر_تطبيق_رينج_سنترال': 'online', 'درس_لايف_علي_تطبيق_رينج_سنترال': 'online',
  'حصه_لايف_علي_تطبيق_رينج_سنترال': 'online', 'حصه_لايف_عبر_رينج_سنترال': 'online',
  'درس_مباشر_عبر_رينج_سنترال': 'online', 'درس_لايف_علي_رينج_سنترال': 'online',
  'حصه_لايف_علي_رينج_سنترال': 'online', 'live_lesson_via_ringcentral_app': 'online',
  'online_lesson_via_ringcentral_app': 'online', 'live_lesson_via_the_ringcentral_app': 'online',
  'online_lesson_via_the_ringcentral_app': 'online', 'live_stunde_über_ringcentral_app': 'online',
  'online_stunde_über_ringcentral_app': 'online', 'live_stunde_über_die_ringcentral_app': 'online',
  'online_stunde_über_die_ringcentral_app': 'online', 'وجاهيه_في_مقر_المدرسه_الغانيه': 'offline',
  'حضوري_في_مقر_المدرسه_الغانيه': 'offline', 'face_to_face_at_the_ghanaian_school': 'offline',
  'präsenz_in_der_ghanaischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الكينيه': 'offline',
  'حضوري_في_مقر_المدرسه_الكينيه': 'offline', 'face_to_face_at_the_kenyan_school': 'offline',
  'präsenz_in_der_kenianischen_schule': 'offline', 'اتفسخ_من_جدول_الحصص': 'cancelled',
  'اتبتر_من_جدول_الحصص': 'cancelled', 'was_severed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gefegt_worden': 'cancelled', 'was_axed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_geworfen_worden': 'cancelled', 'تجمع_تأهيلي_مجاني_بالكامل': 'exempted',
  'لقاء_تأهيلي_مجاني_بالكامل': 'exempted', 'completely_free_qualifying_gathering': 'exempted',
  'wholly_free_qualifying_meeting': 'exempted', 'completely_free_qualifying_meeting': 'exempted',
  'wholly_free_qualifying_gathering': 'exempted', 'völlig_kostenloses_qualifizierungstreffen': 'exempted',
  'gänzlich_kostenlose_qualifizierungsbegegnung': 'exempted', 'عوائد_بيع_روايات_جريمه': 'income',
  'crime_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_verbrechensromanen': 'income',
  'تكاليف_شراء_فراجير_معدنيه': 'expense', 'metal_compasses_purchase_costs': 'expense',
  'metallzirkel_anschaffungskosten': 'expense', 'كل_مائه_وتسعه_وتلاتين_شهر': 'every_139_months',
  'كل_مائه_وتسعه_وثلاثين_شهر': 'every_139_months', 'every_one_hundred_thirty_nine_months': 'every_139_months',
  'alle_einhundertneununddreißig_monate': 'every_139_months', 'كل_مائه_وتمانيه_وتلاتين_يوم': 'every_138_days',
  'every_one_hundred_thirty_eight_days': 'every_138_days', 'alle_einhundertachtunddreißig_tage': 'every_138_days',
  'كل_أربعه_وسبعين_سنه_وست_شهور': 'every_894_months', 'every_seventy_four_years_and_six_months': 'every_894_months',
  'alle_vierundsiebzig_jahre_und_sechs_monate': 'every_894_months',
};
// R147: قبضت مبلغ التجمع/اللقاء التنموي بالكامل
// re-billed (التوعوي R146 + التطويري R129 already read —
// neighbours; developmental/Entwicklungs EN/DE already
// read — swapped to growth/Wachstum kin), لسه فلوس
// الحصة ما اتسخنتليش/ما اتدفتليش خالص owing (اشتعلت/
// اتحمرت R146 already read — swapped), دفع تمانية
// وسبعين تمن الحصة بس partial, حضر من لحظة بداية
// التجمع/اللقاء التنموي present, ما حضرش التجمع/
// اللقاء التنموي النهاردة خالص absent, حصة لايف عبر
// تطبيق بلوجينز/بلو جينز online (bare بلوجينز already
// read — swapped), وجاهية في مقر المدرسة المكسيكية/
// السلفادورية offline (الفنزويلية R142 already read —
// neighbour), اترفس/اتقلب من جدول الحصص cancelled,
// تجمع/لقاء تنموي مجاني بالكامل exempt, عوائد بيع
// روايات غموض/تكاليف شراء مناقل معدنية finance
// categories, كل مائة وتمانية وتلاتين شهر/مائة وسبعة
// وتلاتين يوم/تلاتة وسبعين سنة وست شهور frequencies.
const R147_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التنموي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التنموي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التنموي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التنموي_بالكامل': 'paid',
  'collected_the_growth_gathering_amount_in_full': 'paid', 'received_the_growth_gathering_amount_in_full': 'paid',
  'collected_the_growth_meeting_amount_in_full': 'paid', 'received_the_growth_meeting_amount_in_full': 'paid',
  'wachstumstreffenbeitrag_komplett_bekommen': 'paid', 'wachstumsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتسخنتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتسخنتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتدفتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتدفتليش_خالص': 'not_paid',
  'session_money_has_still_not_heated_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_heated_up_for_me_at_all': 'not_paid',
  'session_money_has_still_not_warmed_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_warmed_up_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgewärmt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgewärmt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeheizt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeheizt_worden': 'not_paid',
  'دفع_تمانيه_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_eighth_of_the_lesson_price': 'partial',
  'nur_ein_achtundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التنموي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التنموي': 'present', 'حضر_بدايه_التجمع_التنموي': 'present',
  'حضر_بدايه_اللقاء_التنموي': 'present', 'present_from_the_moment_the_growth_gathering_started': 'present',
  'present_from_the_moment_the_growth_meeting_started': 'present', 'ab_dem_moment_des_wachstumsbegegnungsstarts_anwesend': 'present',
  'ab_dem_moment_des_wachstumstreffenbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التنموي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التنموي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التنموي_خالص': 'absent',
  'ما_حضرش_اللقاء_التنموي_خالص': 'absent', 'did_not_attend_the_growth_gathering_at_all_today': 'absent',
  'did_not_attend_the_growth_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_wachstumsbegegnung': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_wachstumsveranstaltung': 'absent', 'حصه_لايف_عبر_تطبيق_بلوجينز': 'online',
  'درس_مباشر_عبر_تطبيق_بلوجينز': 'online', 'درس_لايف_علي_تطبيق_بلوجينز': 'online',
  'حصه_لايف_علي_تطبيق_بلوجينز': 'online', 'حصه_لايف_عبر_بلو_جينز': 'online',
  'درس_مباشر_عبر_بلو_جينز': 'online', 'درس_لايف_علي_بلو_جينز': 'online',
  'حصه_لايف_علي_بلو_جينز': 'online', 'live_lesson_via_bluejeans_app': 'online',
  'online_lesson_via_bluejeans_app': 'online', 'live_lesson_via_the_bluejeans_app': 'online',
  'online_lesson_via_the_bluejeans_app': 'online', 'live_stunde_über_bluejeans_app': 'online',
  'online_stunde_über_bluejeans_app': 'online', 'live_stunde_über_die_bluejeans_app': 'online',
  'online_stunde_über_die_bluejeans_app': 'online', 'وجاهيه_في_مقر_المدرسه_المكسيكيه': 'offline',
  'حضوري_في_مقر_المدرسه_المكسيكيه': 'offline', 'face_to_face_at_the_mexican_school': 'offline',
  'präsenz_in_der_mexikanischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_السلفادوريه': 'offline',
  'حضوري_في_مقر_المدرسه_السلفادوريه': 'offline', 'face_to_face_at_the_salvadoran_school': 'offline',
  'präsenz_in_der_salvadorianischen_schule': 'offline', 'اترفس_من_جدول_الحصص': 'cancelled',
  'اتقلب_من_جدول_الحصص': 'cancelled', 'was_flipped_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_hochgeschreckt_worden': 'cancelled', 'was_kicked_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gescheucht_worden': 'cancelled', 'تجمع_تنموي_مجاني_بالكامل': 'exempted',
  'لقاء_تنموي_مجاني_بالكامل': 'exempted', 'completely_free_growth_gathering': 'exempted',
  'wholly_free_growth_meeting': 'exempted', 'completely_free_growth_meeting': 'exempted',
  'wholly_free_growth_gathering': 'exempted', 'völlig_kostenloses_wachstumstreffen': 'exempted',
  'gänzlich_kostenlose_wachstumsbegegnung': 'exempted', 'عوائد_بيع_روايات_غموض': 'income',
  'mystery_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_mysterienromanen': 'income',
  'تكاليف_شراء_مناقل_معدنيه': 'expense', 'metal_protractors_purchase_costs': 'expense',
  'metallwinkelmesser_anschaffungskosten': 'expense', 'كل_مائه_وتمانيه_وتلاتين_شهر': 'every_138_months',
  'كل_مائه_وتمانيه_وثلاثين_شهر': 'every_138_months', 'every_one_hundred_thirty_eight_months': 'every_138_months',
  'alle_einhundertachtunddreißig_monate': 'every_138_months', 'كل_مائه_وسبعه_وتلاتين_يوم': 'every_137_days',
  'every_one_hundred_thirty_seven_days': 'every_137_days', 'alle_einhundertsiebenunddreißig_tage': 'every_137_days',
  'كل_تلاته_وسبعين_سنه_وست_شهور': 'every_882_months', 'every_seventy_three_years_and_six_months': 'every_882_months',
  'alle_dreiundsiebzig_jahre_und_sechs_monate': 'every_882_months',
};
const R146_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التوعوي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التوعوي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التوعوي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التوعوي_بالكامل': 'paid',
  'collected_the_awareness_gathering_amount_in_full': 'paid', 'received_the_awareness_gathering_amount_in_full': 'paid',
  'collected_the_awareness_meeting_amount_in_full': 'paid', 'received_the_awareness_meeting_amount_in_full': 'paid',
  'aufklärungstreffenbeitrag_komplett_bekommen': 'paid', 'aufklärungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اشتعلتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اشتعلتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتحمرتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتحمرتليش_خالص': 'not_paid',
  'session_money_has_still_not_kindled_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_kindled_up_for_me_at_all': 'not_paid',
  'session_money_has_still_not_ignited_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_ignited_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglüht_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglüht_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflackert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflackert_worden': 'not_paid',
  'دفع_سبعه_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_seventh_of_the_lesson_price': 'partial',
  'nur_ein_siebenundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التوعوي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التوعوي': 'present', 'حضر_بدايه_التجمع_التوعوي': 'present',
  'حضر_بدايه_اللقاء_التوعوي': 'present', 'present_from_the_moment_the_awareness_gathering_started': 'present',
  'present_from_the_moment_the_awareness_meeting_started': 'present', 'ab_dem_moment_des_aufklärungsbegegnungsstarts_anwesend': 'present',
  'ab_dem_moment_des_aufklärungstreffenbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التوعوي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التوعوي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التوعوي_خالص': 'absent',
  'ما_حضرش_اللقاء_التوعوي_خالص': 'absent', 'did_not_attend_the_awareness_gathering_at_all_today': 'absent',
  'did_not_attend_the_awareness_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_aufklärungsbegegnung': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_aufklärungsveranstaltung': 'absent', 'حصه_لايف_عبر_جوتو_ميتينج': 'online',
  'درس_مباشر_عبر_جوتو_ميتينج': 'online', 'درس_لايف_علي_جوتو_ميتينج': 'online',
  'حصه_لايف_علي_جوتو_ميتينج': 'online', 'live_lesson_via_gotomeeting_app': 'online',
  'online_lesson_via_gotomeeting_app': 'online', 'live_stunde_über_gotomeeting_app': 'online',
  'online_stunde_über_gotomeeting_app': 'online', 'درس_لايف_عبر_تطبيق_جوتو_ميتينج': 'online',
  'حصه_لايف_عبر_تطبيق_جوتو_ميتينج': 'online', 'درس_مباشر_عبر_تطبيق_جوتو_ميتينج': 'online',
  'درس_لايف_علي_تطبيق_جوتو_ميتينج': 'online', 'live_lesson_via_the_gotomeeting_app': 'online',
  'online_lesson_via_the_gotomeeting_app': 'online', 'live_stunde_über_die_gotomeeting_app': 'online',
  'online_stunde_über_die_gotomeeting_app': 'online', 'وجاهيه_في_مقر_المدرسه_الباراغوانيه': 'offline',
  'حضوري_في_مقر_المدرسه_الباراغوانيه': 'offline', 'face_to_face_at_the_paraguayan_school': 'offline',
  'präsenz_in_der_paraguayischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الأوروغوانيه': 'offline',
  'حضوري_في_مقر_المدرسه_الأوروغوانيه': 'offline', 'face_to_face_at_the_uruguayan_school': 'offline',
  'präsenz_in_der_uruguayischen_schule': 'offline', 'اتهز_من_جدول_الحصص': 'cancelled',
  'اتهز_من_الجدول': 'cancelled', 'was_jiggled_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_geschüttelt_worden': 'cancelled', 'was_wobbled_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gewackelt_worden': 'cancelled', 'تجمع_توعوي_مجاني_بالكامل': 'exempted',
  'لقاء_توعوي_مجاني_بالكامل': 'exempted', 'completely_free_awareness_gathering': 'exempted',
  'wholly_free_awareness_meeting': 'exempted', 'completely_free_awareness_meeting': 'exempted',
  'wholly_free_awareness_gathering': 'exempted', 'völlig_kostenloses_aufklärungstreffen': 'exempted',
  'gänzlich_kostenlose_aufklärungsbegegnung': 'exempted', 'عوائد_بيع_روايات_رعب': 'income',
  'horror_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_gruselromanen': 'income',
  'تكاليف_شراء_مساطر_معدنيه': 'expense', 'metal_rulers_purchase_costs': 'expense',
  'metalllineale_anschaffungskosten': 'expense', 'كل_مائه_وسبعه_وتلاتين_شهر': 'every_137_months',
  'كل_مائه_وسبعه_وثلاثين_شهر': 'every_137_months', 
  'every_one_hundred_thirty_seven_months': 'every_137_months', 'alle_einhundertsiebenunddreißig_monate': 'every_137_months',
  'كل_مائه_وسته_وتلاتين_يوم': 'every_136_days', 
  'every_one_hundred_thirty_six_days': 'every_136_days', 'alle_einhundertsechsunddreißig_tage': 'every_136_days',
  'كل_اتنين_وسبعين_سنه_وست_شهور': 'every_870_months', 
  'every_seventy_two_years_and_six_months': 'every_870_months', 'alle_zweiundsiebzig_jahre_und_sechs_monate': 'every_870_months',
};
// R145: قبضت مبلغ التجمع/اللقاء التثقيفي بالكامل
// re-billed (التحفيزي already read — neighbour),
// لسه فلوس الحصة ما اتقدتليش/ما اتجمرتليش خالص owing
// (اتأججت/اتسعرت R141 already read — swapped),
// دفع ستة وسبعين تمن الحصة بس partial, حضر من لحظة
// بداية التجمع/اللقاء التثقيفي present, ما حضرش التجمع/
// اللقاء التثقيفي النهاردة خالص absent, درس لايف عبر
// ويبكس/تطبيق ويبكس online, وجاهية في مقر المدرسة
// التشيلية/الأرجنتينية offline (الإكوادورية/البوليفية
// already read — neighbours), اتخبط من جدول الحصص
// cancelled, تجمع/لقاء تثقيفي مجاني بالكامل exempt,
// عوائد بيع روايات خيال علمي/تكاليف شراء مقصات معدنية
// finance categories, كل مائة وستة وتلاتين شهر/مائة
// وخمسة وتلاتين يوم/واحد وسبعين سنة وست شهور frequencies.
const R145_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التثقيفي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التثقيفي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التثقيفي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التثقيفي_بالكامل': 'paid',
  'collected_the_educational_gathering_amount_in_full': 'paid', 'received_the_educational_gathering_amount_in_full': 'paid',
  'collected_the_educational_meeting_amount_in_full': 'paid', 'received_the_educational_meeting_amount_in_full': 'paid',
  'bildungstreffenbeitrag_komplett_bekommen': 'paid', 'bildungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتقدتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتقدتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتجمرتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتجمرتليش_خالص': 'not_paid',
  'session_money_has_still_not_glowed_ablaze_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_glowed_ablaze_for_me_at_all': 'not_paid',
  'session_money_has_still_not_flamed_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_flamed_up_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflammt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflammt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgebrannt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgebrannt_worden': 'not_paid',
  'دفع_سته_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_sixth_of_the_lesson_price': 'partial',
  'nur_ein_sechsundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التثقيفي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التثقيفي': 'present', 'حضر_بدايه_التجمع_التثقيفي': 'present',
  'حضر_بدايه_اللقاء_التثقيفي': 'present', 'present_from_the_moment_the_educational_gathering_started': 'present',
  'present_from_the_moment_the_educational_meeting_started': 'present', 'ab_dem_moment_des_bildungsbegegnungsstarts_anwesend': 'present',
  'ab_dem_moment_des_bildungstreffenbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التثقيفي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التثقيفي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التثقيفي_خالص': 'absent',
  'ما_حضرش_اللقاء_التثقيفي_خالص': 'absent', 'did_not_attend_the_educational_gathering_at_all_today': 'absent',
  'did_not_attend_the_educational_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_bildungsbegegnung': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_bildungsveranstaltung': 'absent', 'درس_لايف_عبر_ويبكس': 'online',
  'حصه_لايف_عبر_ويبكس': 'online', 'درس_مباشر_عبر_ويبكس': 'online',
  'درس_لايف_علي_ويبكس': 'online', 'درس_لايف_عبر_تطبيق_ويبكس': 'online',
  'حصه_لايف_عبر_تطبيق_ويبكس': 'online', 'درس_مباشر_عبر_تطبيق_ويبكس': 'online',
  'درس_لايف_علي_تطبيق_ويبكس': 'online', 'live_lesson_via_webex_app': 'online',
  'online_lesson_via_webex_app': 'online', 'live_lesson_via_the_webex_app': 'online',
  'online_lesson_via_the_webex_app': 'online', 'live_stunde_über_webex_app': 'online',
  'online_stunde_über_webex_app': 'online', 'live_stunde_über_die_webex_app': 'online',
  'online_stunde_über_die_webex_app': 'online', 'وجاهيه_في_مقر_المدرسه_التشيليه': 'offline',
  'حضوري_في_مقر_المدرسه_التشيليه': 'offline', 'face_to_face_at_the_chilean_school': 'offline',
  'präsenz_in_der_chilenischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الأرجنتينيه': 'offline',
  'حضوري_في_مقر_المدرسه_الأرجنتينيه': 'offline', 'face_to_face_at_the_argentinian_school': 'offline',
  'präsenz_in_der_argentinischen_schule': 'offline', 'اتخبط_من_جدول_الحصص': 'cancelled',
  'اتخبط_من_الجدول': 'cancelled', 'was_rattled_off_the_schedule': 'cancelled',
  'was_thumped_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_geprallt_worden': 'cancelled',
  'aus_dem_stundenplan_gerüttelt_worden': 'cancelled', 'تجمع_تثقيفي_مجاني_بالكامل': 'exempted',
  'لقاء_تثقيفي_مجاني_بالكامل': 'exempted', 'completely_free_educational_gathering': 'exempted',
  'wholly_free_educational_meeting': 'exempted', 'completely_free_educational_meeting': 'exempted',
  'wholly_free_educational_gathering': 'exempted', 'völlig_kostenloses_bildungstreffen': 'exempted',
  'gänzlich_kostenlose_bildungsbegegnung': 'exempted', 'عوائد_بيع_روايات_خيال_علمي': 'income',
  'science_fiction_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_sciencefictionromanen': 'income',
  'تكاليف_شراء_مقصات_معدنيه': 'expense', 'metal_scissors_purchase_costs': 'expense',
  'metallscheren_anschaffungskosten': 'expense', 'كل_مائه_وسته_وتلاتين_شهر': 'every_136_months',
  'كل_مائه_وسته_وثلاثين_شهر': 'every_136_months', 'every_one_hundred_thirty_six_months': 'every_136_months',
  'alle_einhundertsechsunddreißig_monate': 'every_136_months', 'كل_مائه_وخمسه_وتلاتين_يوم': 'every_135_days',
  'كل_مائه_وخمسه_وثلاثين_يوم': 'every_135_days', 'every_one_hundred_thirty_five_days': 'every_135_days',
  'alle_einhundertfünfunddreißig_tage': 'every_135_days', 'كل_واحد_وسبعين_سنه_وست_شهور': 'every_858_months',
  'every_seventy_one_years_and_six_months': 'every_858_months', 'alle_einundsiebzig_jahre_und_sechs_monate': 'every_858_months',
};
// R144: قبضت مبلغ التجمع/اللقاء التحفيزي بالكامل
// re-billed (الإرشادي already read — neighbour),
// لسه فلوس الحصة ما اتولعتليش/ما اتشببتليش خالص owing,
// دفع خمسة وسبعين تمن الحصة بس partial, حضر من لحظة
// بداية التجمع/اللقاء التحفيزي present, ما حضرش التجمع/
// اللقاء التحفيزي النهاردة خالص absent, درس لايف عبر
// فيس_تايم/تطبيق فيس_تايم online, وجاهية في مقر المدرسة
// الإكوادورية/البوليفية offline (الكولومبية/البيروفية
// already read — neighbours), اتجفل من جدول الحصص
// cancelled, تجمع/لقاء تحفيزي مجاني بالكامل exempt,
// عوائد بيع روايات فانتازيا/تكاليف شراء برايات معدنية
// finance categories, كل مائة وخمسة وتلاتين شهر/مائة
// وأربعة وتلاتين يوم/سبعين سنة وست شهور frequencies.
const R144_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التحفيزي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التحفيزي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التحفيزي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التحفيزي_بالكامل': 'paid',
  'collected_the_motivational_gathering_amount_in_full': 'paid', 'received_the_motivational_gathering_amount_in_full': 'paid',
  'collected_the_motivational_meeting_amount_in_full': 'paid', 'received_the_motivational_meeting_amount_in_full': 'paid',
  'motivationstreffenbeitrag_komplett_bekommen': 'paid', 'motivationsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتولعتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتولعتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتشببتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتشببتليش_خالص': 'not_paid',
  'session_money_has_still_not_flared_ablaze_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_flared_ablaze_for_me_at_all': 'not_paid',
  'session_money_has_still_not_lit_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_lit_up_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorentlodert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorentlodert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgelodert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgelodert_worden': 'not_paid',
  'دفع_خمسه_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_fifth_of_the_lesson_price': 'partial',
  'nur_ein_fünfundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التحفيزي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التحفيزي': 'present', 'حضر_بدايه_التجمع_التحفيزي': 'present',
  'حضر_بدايه_اللقاء_التحفيزي': 'present', 'present_from_the_moment_the_motivational_gathering_started': 'present',
  'present_from_the_moment_the_motivational_meeting_started': 'present', 'ab_dem_moment_des_motivationstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_motivationsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التحفيزي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التحفيزي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التحفيزي_خالص': 'absent',
  'ما_حضرش_اللقاء_التحفيزي_خالص': 'absent', 'did_not_attend_the_motivational_gathering_at_all_today': 'absent',
  'did_not_attend_the_motivational_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_motivationstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_motivationsbegegnung': 'absent', 'درس_لايف_عبر_فيس_تايم': 'online',
  'حصه_لايف_عبر_فيس_تايم': 'online', 'درس_مباشر_عبر_فيس_تايم': 'online',
  'درس_لايف_علي_فيس_تايم': 'online', 'درس_لايف_عبر_تطبيق_فيس_تايم': 'online',
  'حصه_لايف_عبر_تطبيق_فيس_تايم': 'online', 'درس_مباشر_عبر_تطبيق_فيس_تايم': 'online',
  'درس_لايف_علي_تطبيق_فيس_تايم': 'online', 'live_lesson_via_facetime': 'online',
  'live_lesson_via_facetime_app': 'online', 'live_lesson_via_the_facetime_app': 'online',
  'online_lesson_via_facetime': 'online', 'online_lesson_via_facetime_app': 'online',
  'online_lesson_via_the_facetime_app': 'online', 'live_stunde_über_facetime': 'online',
  'live_stunde_über_facetime_app': 'online', 'live_stunde_über_die_facetime_app': 'online',
  'online_stunde_über_facetime': 'online', 'online_stunde_über_facetime_app': 'online',
  'online_stunde_über_die_facetime_app': 'online', 'وجاهيه_في_مقر_المدرسه_الإكوادوريه': 'offline',
  'حضوري_في_مقر_المدرسه_الإكوادوريه': 'offline', 'face_to_face_at_the_ecuadorian_school': 'offline',
  'präsenz_in_der_ecuadorianischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_البوليفيه': 'offline',
  'حضوري_في_مقر_المدرسه_البوليفيه': 'offline', 'face_to_face_at_the_bolivian_school': 'offline',
  'präsenz_in_der_bolivianischen_schule': 'offline', 'اتجفل_من_جدول_الحصص': 'cancelled',
  'اتجفل_من_الجدول': 'cancelled', 'was_flinched_off_the_schedule': 'cancelled',
  'was_recoiled_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_aufgefahren_worden': 'cancelled',
  'aus_dem_stundenplan_zurückgewichen_worden': 'cancelled', 'تجمع_تحفيزي_مجاني_بالكامل': 'exempted',
  'لقاء_تحفيزي_مجاني_بالكامل': 'exempted', 'completely_free_motivational_gathering': 'exempted',
  'wholly_free_motivational_meeting': 'exempted', 'completely_free_motivational_meeting': 'exempted',
  'wholly_free_motivational_gathering': 'exempted', 'völlig_kostenloses_motivationstreffen': 'exempted',
  'gänzlich_kostenlose_motivationsbegegnung': 'exempted', 'عوائد_بيع_روايات_فانتازيا': 'income',
  'fantasy_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_fantastischer_romane': 'income',
  'تكاليف_شراء_برايات_معدنيه': 'expense', 'metal_pencil_sharpeners_purchase_costs': 'expense',
  'metallspitzer_anschaffungskosten': 'expense', 'كل_مائه_وخمسه_وتلاتين_شهر': 'every_135_months',
  'كل_مائه_وخمسه_وثلاثين_شهر': 'every_135_months', 'every_one_hundred_thirty_five_months': 'every_135_months',
  'alle_einhundertfünfunddreißig_monate': 'every_135_months', 'كل_مائه_وأربعه_وتلاتين_يوم': 'every_134_days',
  'كل_مائه_وأربعه_وثلاثين_يوم': 'every_134_days', 'every_one_hundred_thirty_four_days': 'every_134_days',
  'alle_einhundertvierunddreißig_tage': 'every_134_days', 'كل_سبعين_سنه_وست_شهور': 'every_846_months',
  'every_seventy_years_and_six_months': 'every_846_months', 'alle_siebzig_jahre_und_sechs_monate': 'every_846_months',
};
// R143: قبضت مبلغ التجمع/اللقاء الإرشادي بالكامل
// re-billed (التأسيسي already read — neighbour),
// لسه فلوس الحصة ما اتوقدتليش/ما اتضرمتليش خالص owing,
// دفع أربعة وسبعين تمن الحصة بس partial, حضر من لحظة
// بداية التجمع/اللقاء الإرشادي present, ما حضرش التجمع/
// اللقاء الإرشادي النهاردة خالص absent, درس لايف عبر
// فينتريلو/تطبيق فينتريلو online, وجاهية في مقر المدرسة
// الكولومبية/البيروفية offline (البرازيلية/الفنزويلية
// already read — neighbours), اتخض من جدول الحصص
// cancelled, تجمع/لقاء إرشادي مجاني بالكامل exempt,
// عوائد بيع روايات بوليسية/تكاليف شراء مساطر خشبية
// finance categories, كل مائة وأربعة وتلاتين شهر/مائة
// وتلاتة وتلاتين يوم/تسعة وستين سنة وست شهور frequencies.
const R143_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الإرشادي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الإرشادي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الإرشادي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الإرشادي_بالكامل': 'paid',
  'collected_the_advisory_gathering_amount_in_full': 'paid', 'received_the_advisory_gathering_amount_in_full': 'paid',
  'collected_the_advisory_meeting_amount_in_full': 'paid', 'received_the_advisory_meeting_amount_in_full': 'paid',
  'beratungstreffenbeitrag_komplett_bekommen': 'paid', 'beratungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتوقدتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتوقدتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتضرمتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتضرمتليش_خالص': 'not_paid',
  'session_money_has_still_not_ignited_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_ignited_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_caught_fire_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_caught_fire_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorentflammt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorentflammt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorentbrannt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorentbrannt_worden': 'not_paid',
  'دفع_أربعه_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_fourth_of_the_lesson_price': 'partial',
  'nur_ein_vierundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_الإرشادي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الإرشادي': 'present', 'حضر_بدايه_التجمع_الإرشادي': 'present',
  'حضر_بدايه_اللقاء_الإرشادي': 'present', 'present_from_the_moment_the_advisory_gathering_started': 'present',
  'present_from_the_moment_the_advisory_meeting_started': 'present', 'ab_dem_moment_des_beratungstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_beratungsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_الإرشادي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الإرشادي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الإرشادي_خالص': 'absent',
  'ما_حضرش_اللقاء_الإرشادي_خالص': 'absent', 'did_not_attend_the_advisory_gathering_at_all_today': 'absent',
  'did_not_attend_the_advisory_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_beratungstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_beratungsbegegnung': 'absent', 'درس_لايف_عبر_فينتريلو': 'online',
  'حصه_لايف_عبر_فينتريلو': 'online', 'درس_مباشر_عبر_فينتريلو': 'online',
  'درس_لايف_علي_فينتريلو': 'online', 'درس_لايف_عبر_تطبيق_فينتريلو': 'online',
  'حصه_لايف_عبر_تطبيق_فينتريلو': 'online', 'درس_مباشر_عبر_تطبيق_فينتريلو': 'online',
  'درس_لايف_علي_تطبيق_فينتريلو': 'online', 'live_lesson_via_ventrilo': 'online',
  'live_lesson_via_ventrilo_app': 'online', 'live_lesson_via_the_ventrilo_app': 'online',
  'online_lesson_via_ventrilo': 'online', 'online_lesson_via_ventrilo_app': 'online',
  'online_lesson_via_the_ventrilo_app': 'online', 'live_stunde_über_ventrilo': 'online',
  'live_stunde_über_ventrilo_app': 'online', 'live_stunde_über_die_ventrilo_app': 'online',
  'online_stunde_über_ventrilo': 'online', 'online_stunde_über_ventrilo_app': 'online',
  'online_stunde_über_die_ventrilo_app': 'online', 'وجاهيه_في_مقر_المدرسه_الكولومبيه': 'offline',
  'حضوري_في_مقر_المدرسه_الكولومبيه': 'offline', 'face_to_face_at_the_colombian_school': 'offline',
  'präsenz_in_der_kolumbianischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_البيروفيه': 'offline',
  'حضوري_في_مقر_المدرسه_البيروفيه': 'offline', 'face_to_face_at_the_peruvian_school': 'offline',
  'präsenz_in_der_peruanischen_schule': 'offline', 'اتخض_من_جدول_الحصص': 'cancelled',
  'اتخض_من_الجدول': 'cancelled', 'was_jolted_off_the_schedule': 'cancelled',
  'was_spooked_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_zusammengezuckt_worden': 'cancelled',
  'aus_dem_stundenplan_zurückgeschreckt_worden': 'cancelled', 'تجمع_إرشادي_مجاني_بالكامل': 'exempted',
  'لقاء_إرشادي_مجاني_بالكامل': 'exempted', 'completely_free_advisory_gathering': 'exempted',
  'wholly_free_advisory_meeting': 'exempted', 'completely_free_advisory_meeting': 'exempted',
  'wholly_free_advisory_gathering': 'exempted', 'völlig_kostenloses_beratungstreffen': 'exempted',
  'gänzlich_kostenlose_beratungsbegegnung': 'exempted', 'عوائد_بيع_روايات_بوليسيه': 'income',
  'detective_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_kriminalistischer_romane': 'income',
  'تكاليف_شراء_مساطر_خشبيه': 'expense', 'wooden_school_rulers_purchase_costs': 'expense',
  'holzlineale_anschaffungskosten': 'expense', 'كل_مائه_وأربعه_وتلاتين_شهر': 'every_134_months',
  'كل_مائه_وأربعه_وثلاثين_شهر': 'every_134_months', 'every_one_hundred_thirty_four_months': 'every_134_months',
  'alle_einhundertvierunddreißig_monate': 'every_134_months', 'كل_مائه_وتلاته_وتلاتين_يوم': 'every_133_days',
  'كل_مائه_وثلاثه_وثلاثين_يوم': 'every_133_days', 'every_one_hundred_thirty_three_days': 'every_133_days',
  'alle_einhundertdreiunddreißig_tage': 'every_133_days', 'كل_تسعه_وستين_سنه_وست_شهور': 'every_834_months',
  'every_sixty_nine_years_and_six_months': 'every_834_months', 'alle_neunundsechzig_jahre_und_sechs_monate': 'every_834_months',
};
const R142_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التأسيسي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التأسيسي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التأسيسي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التأسيسي_بالكامل': 'paid',
  'collected_the_founding_gathering_amount_in_full': 'paid', 'received_the_founding_gathering_amount_in_full': 'paid',
  'collected_the_founding_meeting_amount_in_full': 'paid', 'received_the_founding_meeting_amount_in_full': 'paid',
  'gründungstreffenbeitrag_komplett_bekommen': 'paid', 'gründungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتلهبتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتلهبتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتشعللتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتشعللتليش_خالص': 'not_paid',
  'session_money_has_still_not_blazed_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_blazed_up_for_me_at_all': 'not_paid',
  'session_money_has_still_not_flared_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_flared_up_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgezüngelt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgezüngelt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgelodert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgelodert_worden': 'not_paid',
  'دفع_تلاته_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_third_of_the_lesson_price': 'partial',
  'nur_ein_dreiundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التأسيسي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التأسيسي': 'present', 'حضر_بدايه_التجمع_التأسيسي': 'present',
  'حضر_بدايه_اللقاء_التأسيسي': 'present', 'present_from_the_moment_the_founding_gathering_started': 'present',
  'present_from_the_moment_the_founding_meeting_started': 'present', 'ab_dem_moment_des_gründungstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_gründungsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التأسيسي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التأسيسي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التأسيسي_خالص': 'absent',
  'ما_حضرش_اللقاء_التأسيسي_خالص': 'absent', 'did_not_attend_the_founding_gathering_at_all_today': 'absent',
  'did_not_attend_the_founding_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_gründungstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_gründungsbegegnung': 'absent', 'درس_لايف_عبر_مامبل': 'online',
  'حصه_لايف_عبر_مامبل': 'online', 'درس_مباشر_عبر_مامبل': 'online',
  'درس_لايف_علي_مامبل': 'online', 'درس_لايف_عبر_تطبيق_مامبل': 'online',
  'حصه_لايف_عبر_تطبيق_مامبل': 'online', 'درس_مباشر_عبر_تطبيق_مامبل': 'online',
  'درس_لايف_علي_تطبيق_مامبل': 'online', 'live_lesson_via_mumble': 'online',
  'live_lesson_via_mumble_app': 'online', 'live_lesson_via_the_mumble_app': 'online',
  'online_lesson_via_mumble': 'online', 'online_lesson_via_mumble_app': 'online',
  'online_lesson_via_the_mumble_app': 'online', 'live_stunde_über_mumble': 'online',
  'live_stunde_über_mumble_app': 'online', 'live_stunde_über_die_mumble_app': 'online',
  'online_stunde_über_mumble': 'online', 'online_stunde_über_mumble_app': 'online',
  'online_stunde_über_die_mumble_app': 'online', 'وجاهيه_في_مقر_المدرسه_البرازيليه': 'offline',
  'حضوري_في_مقر_المدرسه_البرازيليه': 'offline', 'face_to_face_at_the_brazilian_school': 'offline',
  'präsenz_in_der_brasilianischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الفنزويليه': 'offline',
  'حضوري_في_مقر_المدرسه_الفنزويليه': 'offline', 'face_to_face_at_the_venezuelan_school': 'offline',
  'präsenz_in_der_venezolanischen_schule': 'offline', 'اترعب_من_جدول_الحصص': 'cancelled',
  'اترعب_من_الجدول': 'cancelled', 'was_terrified_off_the_schedule': 'cancelled',
  'was_panicked_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_verängstigt_worden': 'cancelled',
  'aus_dem_stundenplan_in_panik_versetzt_worden': 'cancelled', 'تجمع_تأسيسي_مجاني_بالكامل': 'exempted',
  'لقاء_تأسيسي_مجاني_بالكامل': 'exempted', 'completely_free_founding_gathering': 'exempted',
  'wholly_free_founding_meeting': 'exempted', 'completely_free_founding_meeting': 'exempted',
  'wholly_free_founding_gathering': 'exempted', 'völlig_kostenloses_gründungstreffen': 'exempted',
  'gänzlich_kostenlose_gründungsbegegnung': 'exempted', 'عوائد_بيع_روايات_رومانسيه': 'income',
  'romantic_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_romantischer_romane': 'income',
  'عوائد_بيع_روايات_رومانسية': 'income', 'تكاليف_شراء_دفاتر_ملاحظات': 'expense',
  'notebooks_purchase_costs': 'expense', 'ausgaben_für_notizbuchanschaffung': 'expense',
  'كل_مائه_وتلاته_وتلاتين_شهر': 'every_133_months',
  'كل_مائه_وثلاثه_وثلاثين_شهر': 'every_133_months', 'every_one_hundred_thirty_three_months': 'every_133_months',
  'alle_einhundertdreiunddreißig_monate': 'every_133_months', 'كل_مائه_واتنين_وتلاتين_يوم': 'every_132_days',
  'كل_مائه_واثنين_وثلاثين_يوم': 'every_132_days', 'every_one_hundred_thirty_two_days': 'every_132_days',
  'alle_einhundertzweiunddreißig_tage': 'every_132_days', 'كل_تمانيه_وستين_سنه_وست_شهور': 'every_822_months',
  'every_sixty_eight_years_and_six_months': 'every_822_months', 'alle_achtundsechzig_jahre_und_sechs_monate': 'every_822_months',
};
// R141: قبضت مبلغ التجمع/اللقاء التمكيني بالكامل
// re-billed (التطويري/التنظيمي already read — swapped),
// لسه فلوس الحصة ما اتأججتليش/ما اتسعرتليش خالص owing,
// دفع اتنين وسبعين تمن الحصة بس partial, حضر من لحظة
// بداية التجمع/اللقاء التمكيني present, ما حضرش التجمع/
// اللقاء التمكيني النهاردة خالص absent, درس لايف عبر تيم
// سبيك/تطبيق تيم سبيك online, وجاهية في مقر المدرسة
// الغيانية/السورينامية offline (الجامايكية/الباهامية
// already read — swapped), اتفزع من جدول الحصص
// cancelled, تجمع/لقاء تمكيني مجاني بالكامل exempt,
// عوائد بيع روايات تاريخية/تكاليف شراء أشرطة لاصقة
// finance categories, كل مائة واتنين وتلاتين شهر/مائة
// وواحد وتلاتين يوم/سبعة وستين سنة وست شهور frequencies.
const R141_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التمكيني_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التمكيني_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التمكيني_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التمكيني_بالكامل': 'paid',
  'collected_the_empowering_gathering_amount_in_full': 'paid', 'received_the_empowering_gathering_amount_in_full': 'paid',
  'collected_the_empowering_meeting_amount_in_full': 'paid', 'received_the_empowering_meeting_amount_in_full': 'paid',
  'ermächtigungstreffenbeitrag_komplett_bekommen': 'paid', 'ermächtigungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتأججتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتأججتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتسعرتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتسعرتليش_خالص': 'not_paid',
  'session_money_has_still_not_kindled_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_kindled_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_flamed_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_flamed_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgebrannt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgebrannt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeschwelt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeschwelt_worden': 'not_paid',
  'دفع_اتنين_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_second_of_the_lesson_price': 'partial',
  'nur_ein_zweiundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التمكيني': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التمكيني': 'present', 'حضر_بدايه_التجمع_التمكيني': 'present',
  'حضر_بدايه_اللقاء_التمكيني': 'present', 'present_from_the_moment_the_empowering_gathering_started': 'present',
  'present_from_the_moment_the_empowering_meeting_started': 'present', 'ab_dem_moment_des_ermächtigungstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_ermächtigungsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التمكيني_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التمكيني_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التمكيني_خالص': 'absent',
  'ما_حضرش_اللقاء_التمكيني_خالص': 'absent', 'did_not_attend_the_empowering_gathering_at_all_today': 'absent',
  'did_not_attend_the_empowering_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_ermächtigungstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_ermächtigungsbegegnung': 'absent', 'درس_لايف_عبر_تيم_سبيك': 'online',
  'حصه_لايف_عبر_تيم_سبيك': 'online', 'درس_مباشر_عبر_تيم_سبيك': 'online',
  'درس_لايف_علي_تيم_سبيك': 'online', 'درس_لايف_عبر_تطبيق_تيم_سبيك': 'online',
  'حصه_لايف_عبر_تطبيق_تيم_سبيك': 'online', 'درس_مباشر_عبر_تطبيق_تيم_سبيك': 'online',
  'درس_لايف_علي_تطبيق_تيم_سبيك': 'online', 'live_lesson_via_teamspeak': 'online',
  'live_lesson_via_teamspeak_app': 'online', 'live_lesson_via_the_teamspeak_app': 'online',
  'online_lesson_via_teamspeak': 'online', 'online_lesson_via_teamspeak_app': 'online',
  'online_lesson_via_the_teamspeak_app': 'online', 'live_stunde_über_teamspeak': 'online',
  'live_stunde_über_teamspeak_app': 'online', 'live_stunde_über_die_teamspeak_app': 'online',
  'online_stunde_über_teamspeak': 'online', 'online_stunde_über_teamspeak_app': 'online',
  'online_stunde_über_die_teamspeak_app': 'online', 'وجاهيه_في_مقر_المدرسه_الغيانيه': 'offline',
  'حضوري_في_مقر_المدرسه_الغيانيه': 'offline', 'face_to_face_at_the_guyanese_school': 'offline',
  'präsenz_in_der_guyanischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_السوريناميه': 'offline',
  'حضوري_في_مقر_المدرسه_السوريناميه': 'offline', 'face_to_face_at_the_surinamese_school': 'offline',
  'präsenz_in_der_surinamischen_schule': 'offline', 'اتفزع_من_جدول_الحصص': 'cancelled',
  'اتفزع_من_الجدول': 'cancelled', 'was_frightened_off_the_schedule': 'cancelled',
  'was_alarmed_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_erschreckt_worden': 'cancelled',
  'aus_dem_stundenplan_aufgescheucht_worden': 'cancelled', 'تجمع_تمكيني_مجاني_بالكامل': 'exempted',
  'لقاء_تمكيني_مجاني_بالكامل': 'exempted', 'completely_free_empowering_gathering': 'exempted',
  'wholly_free_empowering_meeting': 'exempted', 'completely_free_empowering_meeting': 'exempted',
  'wholly_free_empowering_gathering': 'exempted', 'völlig_kostenloses_ermächtigungstreffen': 'exempted',
  'gänzlich_kostenlose_ermächtigungsbegegnung': 'exempted', 'عوائد_بيع_روايات_تاريخيه': 'income',
  'historical_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_historischer_romane': 'income',
  'عوائد_بيع_روايات_تاريخية': 'income', 'تكاليف_شراء_أشرطه_لاصقه': 'expense',
  'adhesive_tapes_purchase_costs': 'expense', 'ausgaben_für_klebebandanschaffung': 'expense',
  'تكاليف_شراء_أشرطة_لاصقة': 'expense', 'كل_مائه_واتنين_وتلاتين_شهر': 'every_132_months',
  'كل_مائه_واثنين_وثلاثين_شهر': 'every_132_months', 'every_one_hundred_thirty_two_months': 'every_132_months',
  'alle_einhundertzweiunddreißig_monate': 'every_132_months', 'كل_مائه_وواحد_وتلاتين_يوم': 'every_131_days',
  'كل_مائه_وواحد_وثلاثين_يوم': 'every_131_days', 'every_one_hundred_thirty_one_days': 'every_131_days',
  'alle_einhunderteinunddreißig_tage': 'every_131_days', 'كل_سبعه_وستين_سنه_وست_شهور': 'every_810_months',
  'every_sixty_seven_years_and_six_months': 'every_810_months', 'alle_siebenundsechzig_jahre_und_sechs_monate': 'every_810_months',
};
// R140: قبضت مبلغ التجمع/اللقاء التنظيمي بالكامل
// re-billed, لسه فلوس الحصة ما اتشرقتليش/ما اتشعتليش
// خالص owing, دفع واحد وسبعين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التنظيمي present,
// ما حضرش التجمع/اللقاء التنظيمي النهاردة خالص absent,
// درس لايف عبر بالتوك/تطبيق بالتوك online, وجاهية في مقر
// المدرسة الدومينيكانية/الهايتية offline, اتنفر من
// جدول الحصص cancelled, تجمع/لقاء تنظيمي مجاني بالكامل
// exempt, عوائد بيع روايات مصورة/تكاليف شراء خراطيش
// الحبر finance categories, كل مائة وواحد وتلاتين
// شهر/مائة وتلاتين يوم/ستة وستين سنة وست شهور frequencies.
const R140_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التنظيمي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التنظيمي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التنظيمي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التنظيمي_بالكامل': 'paid',
  'collected_the_organizational_gathering_amount_in_full': 'paid', 'received_the_organizational_gathering_amount_in_full': 'paid',
  'collected_the_organizational_meeting_amount_in_full': 'paid', 'received_the_organizational_meeting_amount_in_full': 'paid',
  'organisationstreffenbeitrag_komplett_bekommen': 'paid', 'organisationsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتشرقتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتشرقتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتشعتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتشعتليش_خالص': 'not_paid',
  'session_money_has_still_not_dawned_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_dawned_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_fulgured_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_fulgured_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgewittert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgewittert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgewitterleuchtet_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgewitterleuchtet_worden': 'not_paid',
  'دفع_واحد_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_first_of_the_lesson_price': 'partial',
  'nur_ein_einundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التنظيمي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التنظيمي': 'present', 'حضر_بدايه_التجمع_التنظيمي': 'present',
  'حضر_بدايه_اللقاء_التنظيمي': 'present', 'present_from_the_moment_the_organizational_gathering_started': 'present',
  'present_from_the_moment_the_organizational_meeting_started': 'present', 'ab_dem_moment_des_organisationstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_organisationsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التنظيمي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التنظيمي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التنظيمي_خالص': 'absent',
  'ما_حضرش_اللقاء_التنظيمي_خالص': 'absent', 'did_not_attend_the_organizational_gathering_at_all_today': 'absent',
  'did_not_attend_the_organizational_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_organisationstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_organisationsbegegnung': 'absent', 'درس_لايف_عبر_بالتوك': 'online',
  'حصه_لايف_عبر_بالتوك': 'online', 'درس_مباشر_عبر_بالتوك': 'online',
  'درس_لايف_علي_بالتوك': 'online', 'live_lesson_via_paltalk': 'online',
  'online_lesson_via_paltalk_app': 'online', 'live_lesson_via_paltalk_app': 'online',
  'online_lesson_via_paltalk': 'online', 'live_stunde_über_paltalk': 'online',
  'online_stunde_über_paltalk_app': 'online', 'live_stunde_über_paltalk_app': 'online',
  'online_stunde_über_paltalk': 'online', 'درس_لايف_عبر_تطبيق_بالتوك': 'online',
  'حصه_لايف_عبر_تطبيق_بالتوك': 'online', 'درس_مباشر_عبر_تطبيق_بالتوك': 'online',
  'درس_لايف_علي_تطبيق_بالتوك': 'online', 'live_lesson_via_the_paltalk_app': 'online',
  'online_lesson_via_the_paltalk_app': 'online', 'live_stunde_über_die_paltalk_app': 'online',
  'online_stunde_über_die_paltalk_app': 'online', 'وجاهيه_في_مقر_المدرسه_الدومينيكانيه': 'offline',
  'حضوري_في_مقر_المدرسه_الدومينيكانيه': 'offline', 'face_to_face_at_the_dominican_republic_school': 'offline',
  'präsenz_in_der_schule_der_dominikanischen_republik': 'offline', 'وجاهيه_في_مقر_المدرسه_الهايتيه': 'offline',
  'حضوري_في_مقر_المدرسه_الهايتيه': 'offline', 'face_to_face_at_the_republic_of_haiti_school': 'offline',
  'präsenz_in_der_schule_haitis': 'offline', 'اتنفر_من_جدول_الحصص': 'cancelled',
  'اتنفر_من_الجدول': 'cancelled', 'was_startled_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_aufgeschreckt_worden': 'cancelled', 'was_scared_off_the_schedule': 'cancelled',
  'تجمع_تنظيمي_مجاني_بالكامل': 'exempted', 'لقاء_تنظيمي_مجاني_بالكامل': 'exempted',
  'completely_free_organizational_gathering': 'exempted', 'wholly_free_organizational_meeting': 'exempted',
  'completely_free_organizational_meeting': 'exempted', 'wholly_free_organizational_gathering': 'exempted',
  'völlig_kostenloses_organisationstreffen': 'exempted', 'gänzlich_kostenlose_organisationsbegegnung': 'exempted',
  'عوائد_بيع_روايات_مصورة': 'income', 'illustrated_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_bilderromanen': 'income', 'عوائد_بيع_روايات_مصوره': 'income',
  'تكاليف_شراء_خراطيش_الحبر': 'expense', 'ink_cartridges_purchase_costs': 'expense',
  'ausgaben_für_tintenpatronenanschaffung': 'expense', 'كل_مائه_وواحد_وتلاتين_شهر': 'every_131_months',
  'every_one_hundred_thirty_one_months': 'every_131_months', 'alle_einhunderteinunddreißig_monate': 'every_131_months',
  'كل_مائه_وتلاتين_يوم': 'every_130_days', 'every_one_hundred_thirty_days': 'every_130_days',
  'alle_einhundertdreißig_tage': 'every_130_days', 'كل_سته_وستين_سنه_وست_شهور': 'every_798_months',
  'every_sixty_six_years_and_six_months': 'every_798_months', 'alle_sechsundsechzig_jahre_und_sechs_monate': 'every_798_months',
  'كل_مائه_وواحد_وثلاثين_شهر': 'every_131_months', 'كل_مائة_وواحد_وثلاثين_شهر': 'every_131_months',
  'كل_مائة_وتلاتين_يوم': 'every_130_days', 'كل_ستة_وستين_سنة_وست_شهور': 'every_798_months',
};
// R139: قبضت مبلغ التجمع/اللقاء التنسيقي بالكامل
// re-billed, لسه فلوس الحصة ما اتبلجتليش/ما اتبزغتليش
// خالص owing, دفع سبعين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التنسيقي present,
// ما حضرش التجمع/اللقاء التنسيقي النهاردة خالص absent,
// درس لايف عبر هاجو/تطبيق هاجو online, وجاهية في مقر
// المدرسة الكوستاريكية/البنمية offline, اتقشط/اتستبعد من
// جدول الحصص cancelled, تجمع/لقاء تنسيقي مجاني بالكامل
// exempt, عوائد بيع روايات الأطفال/تكاليف شراء أظرف
// الورق finance categories, كل مائة وتلاتين
// شهر/مائة وتسعة وعشرين يوم/خمسة وستين سنة وست شهور frequencies.
const R139_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التنسيقي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التنسيقي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التنسيقي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التنسيقي_بالكامل': 'paid',
  'collected_the_coordinative_gathering_amount_in_full': 'paid', 'received_the_coordinative_gathering_amount_in_full': 'paid',
  'collected_the_coordinative_meeting_amount_in_full': 'paid', 'received_the_coordinative_meeting_amount_in_full': 'paid',
  'koordinationstreffenbeitrag_komplett_bekommen': 'paid', 'koordinationsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتبلجتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبلجتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتبزغتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبزغتليش_خالص': 'not_paid',
  'session_money_has_still_not_refulged_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_refulged_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_flared_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_flared_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgedämmert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgedämmert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgegraut_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgegraut_worden': 'not_paid',
  'دفع_سبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventieth_of_the_lesson_price': 'partial',
  'nur_ein_siebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التنسيقي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التنسيقي': 'present', 'حضر_بدايه_التجمع_التنسيقي': 'present',
  'حضر_بدايه_اللقاء_التنسيقي': 'present', 'present_from_the_moment_the_coordinative_gathering_started': 'present',
  'present_from_the_moment_the_coordinative_meeting_started': 'present', 'ab_dem_moment_des_koordinationstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_koordinationsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التنسيقي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التنسيقي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التنسيقي_خالص': 'absent',
  'ما_حضرش_اللقاء_التنسيقي_خالص': 'absent', 'did_not_attend_the_coordinative_gathering_at_all_today': 'absent',
  'did_not_attend_the_coordinative_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_koordinationstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_koordinationsbegegnung': 'absent', 'درس_لايف_عبر_هاجو': 'online',
  'حصه_لايف_عبر_هاجو': 'online', 'درس_مباشر_عبر_هاجو': 'online',
  'درس_لايف_علي_هاجو': 'online', 'live_lesson_via_hago': 'online',
  'online_lesson_via_hago_app': 'online', 'live_lesson_via_hago_app': 'online',
  'online_lesson_via_hago': 'online', 'live_stunde_über_hago': 'online',
  'online_stunde_über_hago_app': 'online', 'live_stunde_über_hago_app': 'online',
  'online_stunde_über_hago': 'online', 'درس_لايف_عبر_تطبيق_هاجو': 'online',
  'حصه_لايف_عبر_تطبيق_هاجو': 'online', 'درس_مباشر_عبر_تطبيق_هاجو': 'online',
  'درس_لايف_علي_تطبيق_هاجو': 'online', 'live_lesson_via_the_hago_app': 'online',
  'online_lesson_via_the_hago_app': 'online', 'live_stunde_über_die_hago_app': 'online',
  'online_stunde_über_die_hago_app': 'online', 'وجاهيه_في_مقر_المدرسه_الكوستاريكيه': 'offline',
  'حضوري_في_مقر_المدرسه_الكوستاريكيه': 'offline', 'face_to_face_at_the_costa_rican_school': 'offline',
  'präsenz_in_der_costaricanischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_البنميه': 'offline',
  'حضوري_في_مقر_المدرسه_البنميه': 'offline', 'face_to_face_at_the_panamanian_school': 'offline',
  'präsenz_in_der_panamaischen_schule': 'offline', 'اتقشط_من_جدول_الحصص': 'cancelled',
  'اتقشط_من_الجدول': 'cancelled', 'was_bumped_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gestoßen_worden': 'cancelled', 'was_knocked_off_the_schedule': 'cancelled',
  'اتستبعد_من_جدول_الحصص': 'cancelled', 'اتستبعد_من_الجدول': 'cancelled',
  'تجمع_تنسيقي_مجاني_بالكامل': 'exempted', 'لقاء_تنسيقي_مجاني_بالكامل': 'exempted',
  'completely_free_coordinative_gathering': 'exempted', 'wholly_free_coordinative_meeting': 'exempted',
  'completely_free_coordinative_meeting': 'exempted', 'wholly_free_coordinative_gathering': 'exempted',
  'völlig_kostenloses_koordinationstreffen': 'exempted', 'gänzlich_kostenlose_koordinationsbegegnung': 'exempted',
  'عوائد_بيع_روايات_الأطفال': 'income', 'children_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_kinderromanen': 'income', 'einnahmen_aus_verkauf_von_kinder_romanen': 'income',
  'تكاليف_شراء_أظرف_الورق': 'expense', 'paper_clips_purchase_costs': 'expense',
  'ausgaben_für_büroklammernanschaffung': 'expense', 'كل_مائه_وتلاتين_شهر': 'every_130_months',
  'every_one_hundred_thirty_months': 'every_130_months', 'alle_einhundertdreißig_monate': 'every_130_months',
  'كل_مائه_وتسعه_وعشرين_يوم': 'every_129_days', 'every_one_hundred_twenty_nine_days': 'every_129_days',
  'alle_einhundertneunundzwanzig_tage': 'every_129_days', 'كل_خمسه_وستين_سنه_وست_شهور': 'every_786_months',
  'every_sixty_five_years_and_six_months': 'every_786_months', 'alle_fünfundsechzig_jahre_und_sechs_monate': 'every_786_months',
  'عوائد_بيع_روايات_الاطفال': 'income', 'تكاليف_شراء_اظرف_الورق': 'expense',
  'كل_مائه_وثلاثين_شهر': 'every_130_months', 'كل_مائة_وثلاثين_شهر': 'every_130_months',
};
// R138: قبضت مبلغ التجمع/اللقاء التكاملي بالكامل
// re-billed, لسه فلوس الحصة ما اتبهرجتليش/ما اترصعتليش
// خالص owing, دفع تسعة وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التكاملي present,
// ما حضرش التجمع/اللقاء التكاملي النهاردة خالص absent,
// درس لايف عبر يوبو/تطبيق يوبو online, وجاهية في مقر
// المدرسة الغواتيمالية/النيكاراغوية offline, اتزحزح/اتزال من
// جدول الحصص cancelled, تجمع/لقاء تكاملي مجاني بالكامل
// exempt, عوائد بيع روايات الشلال/تكاليف شراء مظاريف
// الورق finance categories, كل مائة وتسعة وعشرين
// شهر/مائة وتمانية وعشرين يوم/أربعة وستين سنة وست شهور frequencies.
const R138_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التكاملي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التكاملي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التكاملي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التكاملي_بالكامل': 'paid',
  'collected_the_integrative_gathering_amount_in_full': 'paid', 'received_the_integrative_gathering_amount_in_full': 'paid',
  'collected_the_integrative_meeting_amount_in_full': 'paid', 'received_the_integrative_meeting_amount_in_full': 'paid',
  'integrationstreffenbeitrag_komplett_bekommen': 'paid', 'integrationsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتبهرجتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبهرجتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اترصعتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اترصعتليش_خالص': 'not_paid',
  'session_money_has_still_not_phosphoresced_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_phosphoresced_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_lambently_shone_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_lambently_shone_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeschillert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeschillert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgephosphoresziert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgephosphoresziert_worden': 'not_paid',
  'دفع_تسعه_وستين_تمن_الحصه_بس': 'partial', 'paid_a_sixty_ninth_of_the_lesson_price': 'partial',
  'nur_ein_neunundsechzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التكاملي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التكاملي': 'present', 'حضر_بدايه_التجمع_التكاملي': 'present',
  'حضر_بدايه_اللقاء_التكاملي': 'present', 'present_from_the_moment_the_integrative_gathering_started': 'present',
  'present_from_the_moment_the_integrative_meeting_started': 'present', 'ab_dem_moment_des_integrationstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_integrationsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التكاملي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التكاملي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التكاملي_خالص': 'absent',
  'ما_حضرش_اللقاء_التكاملي_خالص': 'absent', 'did_not_attend_the_integrative_gathering_at_all_today': 'absent',
  'did_not_attend_the_integrative_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_integrationstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_integrationsbegegnung': 'absent', 'درس_لايف_عبر_يوبو': 'online',
  'حصه_لايف_عبر_يوبو': 'online', 'درس_مباشر_عبر_يوبو': 'online',
  'درس_لايف_علي_يوبو': 'online', 'live_lesson_via_yubo': 'online',
  'online_lesson_via_yubo_app': 'online', 'live_lesson_via_yubo_app': 'online',
  'online_lesson_via_yubo': 'online', 'live_stunde_über_yubo': 'online',
  'online_stunde_über_yubo_app': 'online', 'live_stunde_über_yubo_app': 'online',
  'online_stunde_über_yubo': 'online', 'درس_لايف_عبر_تطبيق_يوبو': 'online',
  'حصه_لايف_عبر_تطبيق_يوبو': 'online', 'درس_مباشر_عبر_تطبيق_يوبو': 'online',
  'درس_لايف_علي_تطبيق_يوبو': 'online', 'live_lesson_via_the_yubo_app': 'online',
  'online_lesson_via_the_yubo_app': 'online', 'live_stunde_über_die_yubo_app': 'online',
  'online_stunde_über_die_yubo_app': 'online', 'وجاهيه_في_مقر_المدرسه_الغواتيماليه': 'offline',
  'حضوري_في_مقر_المدرسه_الغواتيماليه': 'offline', 'face_to_face_at_the_guatemalan_school': 'offline',
  'präsenz_in_der_guatemaltekischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_النيكاراغويه': 'offline',
  'حضوري_في_مقر_المدرسه_النيكاراغويه': 'offline', 'face_to_face_at_the_nicaraguan_school': 'offline',
  'präsenz_in_der_nicaraguanischen_schule': 'offline', 'اتزحزح_من_جدول_الحصص': 'cancelled',
  'اتزحزح_من_الجدول': 'cancelled', 'was_displaced_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_verdrängt_worden': 'cancelled', 'was_ousted_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_verstoßen_worden': 'cancelled', 'اتزال_من_جدول_الحصص': 'cancelled',
  'اتزال_من_الجدول': 'cancelled', 'تجمع_تكاملي_مجاني_بالكامل': 'exempted',
  'لقاء_تكاملي_مجاني_بالكامل': 'exempted', 'completely_free_integrative_gathering': 'exempted',
  'wholly_free_integrative_meeting': 'exempted', 'completely_free_integrative_meeting': 'exempted',
  'wholly_free_integrative_gathering': 'exempted', 'völlig_kostenloses_integrationstreffen': 'exempted',
  'gänzlich_kostenlose_integrationsbegegnung': 'exempted', 'عوائد_بيع_روايات_الشلال': 'income',
  'waterfall_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_wasserfallromanen': 'income',
  'einnahmen_aus_verkauf_von_wasserfall_romanen': 'income', 'تكاليف_شراء_مظاريف_الورق': 'expense',
  'paper_envelope_purchase_costs': 'expense', 'paper_envelopes_purchase_costs': 'expense',
  'ausgaben_für_briefumschlägeanschaffung': 'expense', 'كل_مائه_وتسعه_وعشرين_شهر': 'every_129_months',
  'every_one_hundred_twenty_nine_months': 'every_129_months', 'alle_einhundertneunundzwanzig_monate': 'every_129_months',
  'كل_مائه_وتمانيه_وعشرين_يوم': 'every_128_days', 'every_one_hundred_twenty_eight_days': 'every_128_days',
  'alle_einhundertachtundzwanzig_tage': 'every_128_days', 'كل_أربعه_وستين_سنه_وست_شهور': 'every_774_months',
  'كل_اربعه_وستين_سنه_وست_شهور': 'every_774_months', 'every_sixty_four_years_and_six_months': 'every_774_months',
  'alle_vierundsechzig_jahre_und_sechs_monate': 'every_774_months',
};
// R137: قبضت مبلغ التجمع/اللقاء التواصلي بالكامل
// re-billed, لسه فلوس الحصة ما اتلعلعتليش/ما اتبرقشتليش
// خالص owing, دفع تمانية وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التواصلي present,
// ما حضرش التجمع/اللقاء التواصلي النهاردة خالص absent,
// درس لايف عبر نيمو/تطبيق نيمو online, وجاهية في مقر
// المدرسة البليزية/الهندوراسية offline, اتجمد/اتعطل من
// جدول الحصص cancelled, تجمع/لقاء تواصلي مجاني بالكامل
// exempt, عوائد بيع روايات المنارة/تكاليف شراء دبابيس
// الورق finance categories, كل مائة وتمانية وعشرين
// شهر/مائة وسبعة وعشرين يوم/تلاتة وستين سنة وست شهور frequencies.
const R137_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التواصلي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التواصلي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التواصلي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التواصلي_بالكامل': 'paid',
  'collected_the_communicative_gathering_amount_in_full': 'paid', 'received_the_communicative_gathering_amount_in_full': 'paid',
  'collected_the_communicative_meeting_amount_in_full': 'paid', 'received_the_communicative_meeting_amount_in_full': 'paid',
  'kommunikationstreffenbeitrag_komplett_bekommen': 'paid', 'kommunikationsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتلعلعتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتلعلعتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتبرقشتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبرقشتليش_خالص': 'not_paid',
  'session_money_has_still_not_fulgurated_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_fulgurated_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_resplended_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_resplended_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeprangt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeprangt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeflickert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeflickert_worden': 'not_paid',
  'دفع_تمانيه_وستين_تمن_الحصه_بس': 'partial', 'paid_a_sixty_eighth_of_the_lesson_price': 'partial',
  'nur_ein_achtundsechzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التواصلي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التواصلي': 'present', 'حضر_بدايه_التجمع_التواصلي': 'present',
  'حضر_بدايه_اللقاء_التواصلي': 'present', 'present_from_the_moment_the_communicative_gathering_started': 'present',
  'present_from_the_moment_the_communicative_meeting_started': 'present', 'ab_dem_moment_des_kommunikationstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_kommunikationsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التواصلي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التواصلي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التواصلي_خالص': 'absent',
  'ما_حضرش_اللقاء_التواصلي_خالص': 'absent', 'did_not_attend_the_communicative_gathering_at_all_today': 'absent',
  'did_not_attend_the_communicative_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_kommunikationstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_kommunikationsbegegnung': 'absent', 'درس_لايف_عبر_نيمو': 'online',
  'حصه_لايف_عبر_نيمو': 'online', 'درس_مباشر_عبر_نيمو': 'online',
  'درس_لايف_علي_نيمو': 'online', 'live_lesson_via_nimo': 'online',
  'online_lesson_via_nimo_app': 'online', 'live_lesson_via_nimo_app': 'online',
  'online_lesson_via_nimo': 'online', 'live_stunde_über_nimo': 'online',
  'online_stunde_über_nimo_app': 'online', 'live_stunde_über_nimo_app': 'online',
  'online_stunde_über_nimo': 'online', 'درس_لايف_عبر_تطبيق_نيمو': 'online',
  'حصه_لايف_عبر_تطبيق_نيمو': 'online', 'درس_مباشر_عبر_تطبيق_نيمو': 'online',
  'درس_لايف_علي_تطبيق_نيمو': 'online', 'live_lesson_via_the_nimo_app': 'online',
  'online_lesson_via_the_nimo_app': 'online', 'live_stunde_über_die_nimo_app': 'online',
  'online_stunde_über_die_nimo_app': 'online', 'وجاهيه_في_مقر_المدرسه_البليزيه': 'offline',
  'حضوري_في_مقر_المدرسه_البليزيه': 'offline', 'face_to_face_at_the_belizean_school': 'offline',
  'präsenz_in_der_belizischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الهندوراسيه': 'offline',
  'حضوري_في_مقر_المدرسه_الهندوراسيه': 'offline', 'face_to_face_at_the_honduran_school': 'offline',
  'präsenz_in_der_honduranischen_schule': 'offline', 'اتجمد_من_جدول_الحصص': 'cancelled',
  'اتجمد_من_الجدول': 'cancelled', 'was_frozen_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_eingefroren_worden': 'cancelled', 'was_suspended_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_ausgesetzt_worden': 'cancelled', 'اتعطل_من_جدول_الحصص': 'cancelled',
  'اتعطل_من_الجدول': 'cancelled', 'تجمع_تواصلي_مجاني_بالكامل': 'exempted',
  'لقاء_تواصلي_مجاني_بالكامل': 'exempted', 'completely_free_communicative_gathering': 'exempted',
  'wholly_free_communicative_meeting': 'exempted', 'completely_free_communicative_meeting': 'exempted',
  'wholly_free_communicative_gathering': 'exempted', 'völlig_kostenloses_kommunikationstreffen': 'exempted',
  'gänzlich_kostenlose_kommunikationsbegegnung': 'exempted', 'عوائد_بيع_روايات_المناره': 'income',
  'lighthouse_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_leuchtturmromanen': 'income',
  'einnahmen_aus_verkauf_von_leuchtturm_romanen': 'income', 'تكاليف_شراء_دبابيس_الورق': 'expense',
  'paper_pin_purchase_costs': 'expense', 'paper_pins_purchase_costs': 'expense',
  'ausgaben_für_heftzweckenanschaffung': 'expense', 'ausgaben_für_reißzweckenanschaffung': 'expense',
  'كل_مائه_وتمانيه_وعشرين_شهر': 'every_128_months', 'every_one_hundred_twenty_eight_months': 'every_128_months',
  'alle_einhundertachtundzwanzig_monate': 'every_128_months', 'كل_مائه_وسبعه_وعشرين_يوم': 'every_127_days',
  'every_one_hundred_twenty_seven_days': 'every_127_days', 'alle_einhundertsiebenundzwanzig_tage': 'every_127_days',
  'كل_تلاته_وستين_سنه_وست_شهور': 'every_762_months', 'كل_ثلاثه_وستين_سنه_وست_شهور': 'every_762_months',
  'every_sixty_three_years_and_six_months': 'every_762_months', 'alle_dreiundsechzig_jahre_und_sechs_monate': 'every_762_months',
};
// R136: قبضت مبلغ التجمع/اللقاء الترابطي بالكامل
// re-billed, لسه فلوس الحصة ما اتبهجتليش/ما اتسرجتليش
// خالص owing, دفع سبعة وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء الترابطي present,
// ما حضرش التجمع/اللقاء الترابطي النهاردة خالص absent,
// درس لايف عبر يوناو/هاكونا/تطبيق لايكي online, وجاهية
// في مقر المدرسة الكيتية/النيفيسية offline, اتوارى/اتخبى
// من جدول الحصص cancelled, تجمع/لقاء ترابطي مجاني
// بالكامل exempt, عوائد بيع روايات الميناء/تكاليف شراء
// صمغ الأقلام finance categories, كل مائة وسبعة وعشرين
// شهر/مائة وستة وعشرين يوم/اتنين وستين سنة وست شهور frequencies.
const R136_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الترابطي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الترابطي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الترابطي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الترابطي_بالكامل': 'paid',
  'collected_the_connective_gathering_amount_in_full': 'paid', 'received_the_connective_gathering_amount_in_full': 'paid',
  'collected_the_connective_meeting_amount_in_full': 'paid', 'received_the_connective_meeting_amount_in_full': 'paid',
  'verbindungstreffenbeitrag_komplett_bekommen': 'paid', 'verbindungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتبهجتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبهجتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتسرجتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتسرجتليش_خالص': 'not_paid',
  'session_money_has_still_not_coruscated_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_coruscated_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_effulged_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_effulged_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgegleißt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgegleißt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeschienen_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeschienen_worden': 'not_paid',
  'دفع_سبعه_وستين_تمن_الحصه_بس': 'partial', 'paid_a_sixty_seventh_of_the_lesson_price': 'partial',
  'nur_ein_siebenundsechzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_الترابطي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الترابطي': 'present', 'حضر_بدايه_التجمع_الترابطي': 'present',
  'حضر_بدايه_اللقاء_الترابطي': 'present', 'present_from_the_moment_the_connective_gathering_started': 'present',
  'present_from_the_moment_the_connective_meeting_started': 'present', 'ab_dem_moment_des_verbindungstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_verbindungsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_الترابطي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الترابطي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الترابطي_خالص': 'absent',
  'ما_حضرش_اللقاء_الترابطي_خالص': 'absent', 'did_not_attend_the_connective_gathering_at_all_today': 'absent',
  'did_not_attend_the_connective_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_verbindungstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_verbindungsbegegnung': 'absent', 'درس_لايف_عبر_يوناو': 'online',
  'حصه_لايف_عبر_يوناو': 'online', 'درس_مباشر_عبر_يوناو': 'online',
  'درس_لايف_علي_يوناو': 'online', 'live_lesson_via_younow': 'online',
  'online_lesson_via_younow_app': 'online', 'live_lesson_via_younow_app': 'online',
  'online_lesson_via_younow': 'online', 'live_stunde_über_younow': 'online',
  'online_stunde_über_younow_app': 'online', 'live_stunde_über_younow_app': 'online',
  'online_stunde_über_younow': 'online', 'درس_لايف_عبر_هاكونا': 'online',
  'حصه_لايف_عبر_هاكونا': 'online', 'درس_مباشر_عبر_هاكونا': 'online',
  'درس_لايف_علي_هاكونا': 'online', 'live_lesson_via_hakuna': 'online',
  'online_lesson_via_hakuna_app': 'online', 'live_lesson_via_hakuna_app': 'online',
  'online_lesson_via_hakuna': 'online', 'live_stunde_über_hakuna': 'online',
  'online_stunde_über_hakuna_app': 'online', 'live_stunde_über_hakuna_app': 'online',
  'online_stunde_über_hakuna': 'online', 'درس_لايف_عبر_تطبيق_لايكي': 'online',
  'حصه_لايف_عبر_تطبيق_لايكي': 'online', 'درس_مباشر_عبر_تطبيق_لايكي': 'online',
  'درس_لايف_علي_تطبيق_لايكي': 'online', 'live_lesson_via_likee_app': 'online',
  'online_lesson_via_the_likee_app': 'online', 'live_lesson_via_the_likee_app': 'online',
  'online_lesson_via_likee_app': 'online', 'live_stunde_über_likee_app': 'online',
  'online_stunde_über_die_likee_app': 'online', 'live_stunde_über_die_likee_app': 'online',
  'online_stunde_über_likee_app': 'online', 'وجاهيه_في_مقر_المدرسه_الكيتيه': 'offline',
  'حضوري_في_مقر_المدرسه_الكيتيه': 'offline', 'face_to_face_at_the_kittitian_school': 'offline',
  'präsenz_in_der_kittitianischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_النيفيسيه': 'offline',
  'حضوري_في_مقر_المدرسه_النيفيسيه': 'offline', 'face_to_face_at_the_nevisian_school': 'offline',
  'präsenz_in_der_nevisianischen_schule': 'offline', 'اتواري_من_جدول_الحصص': 'cancelled',
  'اتواري_من_الجدول': 'cancelled', 'was_hidden_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_versteckt_worden': 'cancelled', 'was_concealed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_verborgen_worden': 'cancelled', 'اتخبي_من_جدول_الحصص': 'cancelled',
  'اتخبي_من_الجدول': 'cancelled', 'تجمع_ترابطي_مجاني_بالكامل': 'exempted',
  'لقاء_ترابطي_مجاني_بالكامل': 'exempted', 'completely_free_connective_gathering': 'exempted',
  'wholly_free_connective_meeting': 'exempted', 'completely_free_connective_meeting': 'exempted',
  'wholly_free_connective_gathering': 'exempted', 'völlig_kostenloses_verbindungstreffen': 'exempted',
  'gänzlich_kostenlose_verbindungsbegegnung': 'exempted', 'عوائد_بيع_روايات_الميناء': 'income',
  'harbour_novel_sales_revenue': 'income', 'harbor_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_hafenromanen': 'income', 'einnahmen_aus_verkauf_von_hafen_romanen': 'income',
  'تكاليف_شراء_صمغ_الأقلام': 'expense', 'تكاليف_شراء_أصماغ_الأقلام': 'expense',
  'pencil_glue_purchase_costs': 'expense', 'pencil_glues_purchase_costs': 'expense',
  'ausgaben_für_kleberanschaffung': 'expense', 'ausgaben_für_leimanschaffung': 'expense',
  'كل_مائه_وسبعه_وعشرين_شهر': 'every_127_months', 'every_one_hundred_twenty_seven_months': 'every_127_months',
  'alle_einhundertsiebenundzwanzig_monate': 'every_127_months', 'كل_مائه_وسته_وعشرين_يوم': 'every_126_days',
  'every_one_hundred_twenty_six_days': 'every_126_days', 'alle_einhundertsechsundzwanzig_tage': 'every_126_days',
  'كل_اتنين_وستين_سنه_وست_شهور': 'every_750_months', 'كل_اثنين_وستين_سنه_وست_شهور': 'every_750_months',
  'every_sixty_two_years_and_six_months': 'every_750_months', 'alle_zweiundsechzig_jahre_und_sechs_monate': 'every_750_months',
};
// R135: قبضت مبلغ التجمع/اللقاء التبادلي بالكامل
// re-billed, لسه فلوس الحصة ما اتسطعتليش/ما اتضيأتليش
// خالص owing, دفع ستة وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التبادلي present,
// ما حضرش التجمع/اللقاء التبادلي النهاردة خالص absent,
// درس لايف عبر لايف مي online, وجاهية في مقر المدرسة
// الأنتيغوية/البربودية offline, اتفادى/اتنصل من جدول
// الحصص cancelled, تجمع/لقاء تبادلي مجاني بالكامل
// exempt, عوائد بيع روايات الشاطئ/تكاليف شراء
// أستيكة الأقلام finance categories, كل مائة وستة
// وعشرين شهر/مائة وخمسة وعشرين يوم/واحد وستين سنة وست شهور frequencies.
const R135_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التبادلي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التبادلي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التبادلي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التبادلي_بالكامل': 'paid',
  'collected_the_reciprocal_gathering_amount_in_full': 'paid', 'received_the_reciprocal_gathering_amount_in_full': 'paid',
  'collected_the_reciprocal_meeting_amount_in_full': 'paid', 'received_the_reciprocal_meeting_amount_in_full': 'paid',
  'austauschtreffenbeitrag_komplett_bekommen': 'paid', 'austauschbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصة_ما_اتسطعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتسطعتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتسطعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتضيأتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتضياتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتضيأتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتضياتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتضيأتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتضياتليش_خالص': 'not_paid', 'session_money_has_still_not_flashed_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_flashed_forth_for_me_at_all': 'not_paid', 'session_money_has_still_not_glittered_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_glittered_forth_for_me_at_all': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeflimmert_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeflimmert_worden': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgewabert_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgewabert_worden': 'not_paid', 'دفع_ستة_وستين_تمن_الحصة_بس': 'partial',
  'دفع_سته_وستين_تمن_الحصه_بس': 'partial', 'paid_a_sixty_sixth_of_the_lesson_price': 'partial',
  'nur_ein_sechsundsechzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظة_بداية_التجمع_التبادلي': 'present',
  'حضر_من_لحظه_بدايه_التجمع_التبادلي': 'present', 'حضر_من_لحظة_بداية_اللقاء_التبادلي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التبادلي': 'present', 'حضر_بداية_التجمع_التبادلي': 'present',
  'حضر_بدايه_التجمع_التبادلي': 'present', 'حضر_بداية_اللقاء_التبادلي': 'present',
  'حضر_بدايه_اللقاء_التبادلي': 'present', 'present_from_the_moment_the_reciprocal_gathering_started': 'present',
  'present_from_the_moment_the_reciprocal_meeting_started': 'present', 'ab_dem_moment_des_austauschtreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_austauschbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التبادلي_النهاردة_خالص': 'absent',
  'ما_حضرش_التجمع_التبادلي_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_التبادلي_النهاردة_خالص': 'absent',
  'ما_حضرش_اللقاء_التبادلي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التبادلي_خالص': 'absent',
  'ما_حضرش_اللقاء_التبادلي_خالص': 'absent', 'did_not_attend_the_reciprocal_gathering_at_all_today': 'absent',
  'did_not_attend_the_reciprocal_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_austauschtreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_austauschbegegnung': 'absent', 'درس_لايف_عبر_لايف_مي': 'online',
  'حصة_لايف_عبر_لايف_مي': 'online', 'حصه_لايف_عبر_لايف_مي': 'online',
  'درس_مباشر_عبر_لايف_مي': 'online', 'درس_لايف_على_لايف_مي': 'online',
  'درس_لايف_علي_لايف_مي': 'online', 'live_lesson_via_liveme': 'online',
  'online_lesson_via_liveme_app': 'online', 'live_lesson_via_liveme_app': 'online',
  'online_lesson_via_liveme': 'online', 'live_stunde_über_liveme': 'online',
  'online_stunde_über_liveme_app': 'online', 'live_stunde_über_liveme_app': 'online',
  'online_stunde_über_liveme': 'online', 'وجاهية_في_مقر_المدرسة_الأنتيغوية': 'offline',
  'وجاهيه_في_مقر_المدرسه_الأنتيغويه': 'offline', 'حضوري_في_مقر_المدرسة_الأنتيغوية': 'offline',
  'حضوري_في_مقر_المدرسه_الأنتيغويه': 'offline', 'face_to_face_at_the_antiguan_school': 'offline',
  'präsenz_in_der_antiguaischen_schule': 'offline', 'وجاهية_في_مقر_المدرسة_البربودية': 'offline',
  'وجاهيه_في_مقر_المدرسه_البربوديه': 'offline', 'حضوري_في_مقر_المدرسة_البربودية': 'offline',
  'حضوري_في_مقر_المدرسه_البربوديه': 'offline', 'face_to_face_at_the_barbudan_school': 'offline',
  'präsenz_in_der_barbudanischen_schule': 'offline', 'اتفادي_من_جدول_الحصص': 'cancelled',
  'اتفادي_من_الجدول': 'cancelled', 'اتفاديت_من_جدول_الحصص': 'cancelled',
  'اتفاديت_من_الجدول': 'cancelled', 'was_sidestepped_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_entwichen_worden': 'cancelled', 'اتنصل_من_جدول_الحصص': 'cancelled',
  'اتنصل_من_الجدول': 'cancelled', 'اتنصلت_من_جدول_الحصص': 'cancelled',
  'اتنصلت_من_الجدول': 'cancelled', 'was_circumvented_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_umfahren_worden': 'cancelled', 'تجمع_تبادلي_مجاني_بالكامل': 'exempted',
  'لقاء_تبادلي_مجاني_بالكامل': 'exempted', 'completely_free_reciprocal_gathering': 'exempted',
  'wholly_free_reciprocal_meeting': 'exempted', 'completely_free_reciprocal_meeting': 'exempted',
  'wholly_free_reciprocal_gathering': 'exempted', 'völlig_kostenloses_austauschtreffen': 'exempted',
  'gänzlich_kostenlose_austauschbegegnung': 'exempted', 'عوائد_بيع_روايات_الشاطئ': 'income',
  'beach_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_strandromanen': 'income',
  'einnahmen_aus_verkauf_von_strand_romanen': 'income', 'تكاليف_شراء_أستيكه_الأقلام': 'expense',
  'تكاليف_شراء_أستيكه_الاقلام': 'expense', 'pencil_eraser_purchase_costs': 'expense',
  'pencil_erasers_purchase_costs': 'expense', 'ausgaben_für_radiereranschaffung': 'expense',
  'كل_مائة_وستة_وعشرين_شهر': 'every_126_months', 'كل_مائه_وسته_وعشرين_شهر': 'every_126_months',
  'every_one_hundred_twenty_six_months': 'every_126_months', 'alle_einhundertsechsundzwanzig_monate': 'every_126_months',
  'كل_مائة_وخمسة_وعشرين_يوم': 'every_125_days', 
  'كل_مائه_وخمسه_وعشرين_يوم': 'every_125_days', 
  'every_one_hundred_twenty_five_days': 'every_125_days', 'alle_einhundertfünfundzwanzig_tage': 'every_125_days',
  'كل_واحد_وستين_سنة_وست_شهور': 'every_738_months', 'كل_واحد_وستين_سنه_وست_شهور': 'every_738_months',
  'every_sixty_one_years_and_six_months': 'every_738_months', 'alle_einundsechzig_jahre_und_sechs_monate': 'every_738_months',
  'تكاليف_شراء_أستيكات_الأقلام': 'expense', 'ausgaben_für_löscheranschaffung': 'expense',
};
// R134: قبضت مبلغ التجمع/اللقاء التكافلي بالكامل
// re-billed, لسه فلوس الحصة ما اتساطعتليش/ما اتضوأتليش
// خالص owing, دفع خمسة وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التكافلي present,
// ما حضرش التجمع/اللقاء التكافلي النهاردة خالص absent,
// درس لايف عبر كواي online, وجاهية في مقر المدرسة
// الغرينادية/السانت لوسية offline, اتزوغ/اتفر من جدول
// الحصص cancelled, تجمع/لقاء تكافلي مجاني بالكامل
// exempt, عوائد بيع روايات الوادي/تكاليف شراء
// مماحي الأقلام finance categories, كل مائة وخمسة
// وعشرين شهر/مائة وأربعة وعشرين يوم/ستين سنة وست شهور frequencies.
const R134_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التكافلي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التكافلي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التكافلي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التكافلي_بالكامل': 'paid',
  'collected_the_mutual_aid_gathering_amount_in_full': 'paid', 'received_the_mutual_aid_gathering_amount_in_full': 'paid',
  'collected_the_mutual_aid_meeting_amount_in_full': 'paid', 'received_the_mutual_aid_meeting_amount_in_full': 'paid',
  'takafultreffenbeitrag_komplett_bekommen': 'paid', 'takafulbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصة_ما_اتساطعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتساطعتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتساطعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتضوأتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتضواتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتضوأتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتضواتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتضوأتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتضواتليش_خالص': 'not_paid', 'session_money_has_still_not_glistened_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_glistened_forth_for_me_at_all': 'not_paid', 'session_money_has_still_not_scintillated_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_scintillated_forth_for_me_at_all': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeglimmt_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeglimmt_worden': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeglüht_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeglüht_worden': 'not_paid', 'دفع_خمسة_وستين_تمن_الحصة_بس': 'partial',
  'دفع_خمسه_وستين_تمن_الحصه_بس': 'partial', 'paid_a_sixty_fifth_of_the_lesson_price': 'partial',
  'nur_ein_fünfundsechzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظة_بداية_التجمع_التكافلي': 'present',
  'حضر_من_لحظه_بدايه_التجمع_التكافلي': 'present', 'حضر_من_لحظة_بداية_اللقاء_التكافلي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التكافلي': 'present', 'حضر_بداية_التجمع_التكافلي': 'present',
  'حضر_بدايه_التجمع_التكافلي': 'present', 'حضر_بداية_اللقاء_التكافلي': 'present',
  'حضر_بدايه_اللقاء_التكافلي': 'present', 'present_from_the_moment_the_mutual_aid_gathering_started': 'present',
  'present_from_the_moment_the_mutual_aid_meeting_started': 'present', 'ab_dem_moment_des_takafultreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_takafulbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التكافلي_النهاردة_خالص': 'absent',
  'ما_حضرش_التجمع_التكافلي_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_التكافلي_النهاردة_خالص': 'absent',
  'ما_حضرش_اللقاء_التكافلي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التكافلي_خالص': 'absent',
  'ما_حضرش_اللقاء_التكافلي_خالص': 'absent', 'did_not_attend_the_mutual_aid_gathering_at_all_today': 'absent',
  'did_not_attend_the_mutual_aid_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_takafultreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_takafulbegegnung': 'absent', 'درس_لايف_عبر_كواي': 'online',
  'حصة_لايف_عبر_كواي': 'online', 'حصه_لايف_عبر_كواي': 'online',
  'درس_مباشر_عبر_كواي': 'online', 'درس_لايف_على_كواي': 'online',
  'درس_لايف_علي_كواي': 'online', 'live_lesson_via_kwai': 'online',
  'online_lesson_via_kwai_app': 'online', 'live_lesson_via_kwai_app': 'online',
  'online_lesson_via_kwai': 'online', 'live_stunde_über_kwai': 'online',
  'online_stunde_über_kwai_app': 'online', 'live_stunde_über_kwai_app': 'online',
  'online_stunde_über_kwai': 'online', 'وجاهية_في_مقر_المدرسة_الغرينادية': 'offline',
  'وجاهيه_في_مقر_المدرسه_الغريناديه': 'offline', 'حضوري_في_مقر_المدرسة_الغرينادية': 'offline',
  'حضوري_في_مقر_المدرسه_الغريناديه': 'offline', 'face_to_face_at_the_grenadian_school': 'offline',
  'präsenz_in_der_grenadischen_schule': 'offline', 'وجاهية_في_مقر_المدرسة_السانت_لوسية': 'offline',
  'وجاهيه_في_مقر_المدرسه_السانت_لوسيه': 'offline', 'حضوري_في_مقر_المدرسة_السانت_لوسية': 'offline',
  'حضوري_في_مقر_المدرسه_السانت_لوسيه': 'offline', 'face_to_face_at_the_saint_lucian_school': 'offline',
  'präsenz_in_der_saint_lucianischen_schule': 'offline', 'اتزوغ_من_جدول_الحصص': 'cancelled',
  'اتزوغ_من_الجدول': 'cancelled', 'اتزوغت_من_جدول_الحصص': 'cancelled',
  'اتزوغت_من_الجدول': 'cancelled', 'was_dodged_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_umschifft_worden': 'cancelled', 'اتفر_من_جدول_الحصص': 'cancelled',
  'اتفر_من_الجدول': 'cancelled', 'اتفرت_من_جدول_الحصص': 'cancelled',
  'اتفرت_من_الجدول': 'cancelled', 'was_skirted_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_umkurvt_worden': 'cancelled', 'تجمع_تكافلي_مجاني_بالكامل': 'exempted',
  'لقاء_تكافلي_مجاني_بالكامل': 'exempted', 'completely_free_mutual_aid_gathering': 'exempted',
  'wholly_free_mutual_aid_meeting': 'exempted', 'completely_free_mutual_aid_meeting': 'exempted',
  'wholly_free_mutual_aid_gathering': 'exempted', 'völlig_kostenloses_takafultreffen': 'exempted',
  'gänzlich_kostenlose_takafulbegegnung': 'exempted', 'عوائد_بيع_روايات_الوادي': 'income',
  'valley_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_talromanen': 'income',
  'einnahmen_aus_verkauf_von_tal_romanen': 'income', 'تكاليف_شراء_مماحي_الأقلام': 'expense',
  'تكاليف_شراء_مماحي_الاقلام': 'expense', 'eraser_purchase_costs': 'expense',
  'erasers_purchase_costs': 'expense', 'ausgaben_für_radiergummianschaffung': 'expense',
  'كل_مائة_وخمسة_وعشرين_شهر': 'every_125_months', 'كل_مائه_وخمسه_وعشرين_شهر': 'every_125_months',
  'every_one_hundred_twenty_five_months': 'every_125_months', 'alle_einhundertfünfundzwanzig_monate': 'every_125_months',
  'كل_مائة_وأربعة_وعشرين_يوم': 'every_124_days', 'كل_مائة_واربعة_وعشرين_يوم': 'every_124_days',
  'كل_مائه_وأربعه_وعشرين_يوم': 'every_124_days', 'كل_مائه_واربعه_وعشرين_يوم': 'every_124_days',
  'every_one_hundred_twenty_four_days': 'every_124_days', 'alle_einhundertvierundzwanzig_tage': 'every_124_days',
  'كل_ستين_سنة_وست_شهور': 'every_726_months', 'كل_ستين_سنه_وست_شهور': 'every_726_months',
  'every_sixty_years_and_six_months': 'every_726_months', 'alle_sechzig_jahre_und_sechs_monate': 'every_726_months',
};
// R133: قبضت مبلغ التجمع/اللقاء التضامني بالكامل
// re-billed, لسه فلوس الحصة ما اتبهيتليش/ما اتزهتليش
// خالص owing, دفع أربعة وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التضامني present,
// ما حضرش التجمع/اللقاء التضامني النهاردة خالص absent,
// درس لايف عبر أزار online, وجاهية في مقر المدرسة
// الكوبية/البورتوريكية offline, اتهرب/اتملص من جدول
// الحصص cancelled, تجمع/لقاء تضامني مجاني بالكامل
// exempt, عوائد بيع روايات الغابة/تكاليف شراء
// برايات الأقلام finance categories, كل مائة وأربعة
// وعشرين شهر/مائة وثلاثة وعشرين يوم/تسعة وخمسين سنة وست شهور frequencies.
const R133_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التضامني_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التضامني_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التضامني_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التضامني_بالكامل': 'paid',
  'collected_the_solidarity_gathering_amount_in_full': 'paid', 'received_the_solidarity_gathering_amount_in_full': 'paid',
  'collected_the_solidarity_meeting_amount_in_full': 'paid', 'received_the_solidarity_meeting_amount_in_full': 'paid',
  'solidaritätstreffenbeitrag_komplett_bekommen': 'paid', 'solidaritätsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصة_ما_اتبهيتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتبهيتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتبهيتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتزهتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتزهتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتزهتليش_خالص': 'not_paid',
  'session_money_has_still_not_beamed_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_beamed_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_blazed_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_blazed_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeflackert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeflackert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeflammt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeflammt_worden': 'not_paid',
  'دفع_أربعة_وستين_تمن_الحصة_بس': 'partial', 'دفع_أربعه_وستين_تمن_الحصه_بس': 'partial',
  'دفع_اربعة_وستين_تمن_الحصة_بس': 'partial', 'دفع_اربعه_وستين_تمن_الحصه_بس': 'partial',
  'paid_a_sixty_fourth_of_the_lesson_price': 'partial', 'nur_ein_vierundsechzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظة_بداية_التجمع_التضامني': 'present', 'حضر_من_لحظه_بدايه_التجمع_التضامني': 'present',
  'حضر_بداية_التجمع_التضامني': 'present', 'حضر_بدايه_التجمع_التضامني': 'present',
  'حضر_من_لحظة_بداية_اللقاء_التضامني': 'present', 'حضر_من_لحظه_بدايه_اللقاء_التضامني': 'present',
  'حضر_بداية_اللقاء_التضامني': 'present', 'حضر_بدايه_اللقاء_التضامني': 'present',
  'present_from_the_moment_the_solidarity_gathering_started': 'present', 'present_from_the_moment_the_solidarity_meeting_started': 'present',
  'ab_dem_moment_des_solidaritätstreffenstarts_anwesend': 'present', 'ab_dem_moment_des_solidaritätsbegegnungsstarts_anwesend': 'present',
  'ما_حضرش_التجمع_التضامني_النهاردة_خالص': 'absent', 'ما_حضرش_التجمع_التضامني_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التضامني_النهاردة_خالص': 'absent', 'ما_حضرش_اللقاء_التضامني_النهارده_خالص': 'absent',
  'ما_حضرش_التجمع_التضامني_خالص': 'absent', 'ما_حضرش_اللقاء_التضامني_خالص': 'absent',
  'did_not_attend_the_solidarity_gathering_at_all_today': 'absent', 'did_not_attend_the_solidarity_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_solidaritätstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_solidaritätsbegegnung': 'absent',
  'درس_لايف_عبر_أزار': 'online', 'حصة_لايف_عبر_أزار': 'online',
  'حصه_لايف_عبر_أزار': 'online', 'درس_مباشر_عبر_أزار': 'online',
  'درس_لايف_على_أزار': 'online', 'درس_لايف_علي_أزار': 'online',
  'live_lesson_via_azar': 'online', 'online_lesson_via_azar_app': 'online',
  'live_lesson_via_azar_app': 'online', 'online_lesson_via_azar': 'online',
  'live_stunde_über_azar': 'online', 'online_stunde_über_azar_app': 'online',
  'live_stunde_über_azar_app': 'online', 'online_stunde_über_azar': 'online',
  'وجاهية_في_مقر_المدرسة_الكوبية': 'offline', 'وجاهيه_في_مقر_المدرسه_الكوبيه': 'offline',
  'حضوري_في_مقر_المدرسة_الكوبية': 'offline', 'حضوري_في_مقر_المدرسه_الكوبيه': 'offline',
  'face_to_face_at_the_cuban_school': 'offline', 'präsenz_in_der_kubanischen_schule': 'offline',
  'وجاهية_في_مقر_المدرسة_البورتوريكية': 'offline', 'وجاهيه_في_مقر_المدرسه_البورتوريكيه': 'offline',
  'حضوري_في_مقر_المدرسة_البورتوريكية': 'offline', 'حضوري_في_مقر_المدرسه_البورتوريكيه': 'offline',
  'face_to_face_at_the_puerto_rican_school': 'offline', 'präsenz_in_der_puertoricanischen_schule': 'offline',
  'اتهرب_من_جدول_الحصص': 'cancelled', 'اتهرب_من_الجدول': 'cancelled',
  'اتهربت_من_جدول_الحصص': 'cancelled', 'اتهربت_من_الجدول': 'cancelled',
  'was_evaded_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_umgangen_worden': 'cancelled',
  'اتملص_من_جدول_الحصص': 'cancelled', 'اتملص_من_الجدول': 'cancelled',
  'اتملصت_من_جدول_الحصص': 'cancelled', 'اتملصت_من_الجدول': 'cancelled',
  'was_eluded_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_ausgewichen_worden': 'cancelled',
  'تجمع_تضامني_مجاني_بالكامل': 'exempted', 'لقاء_تضامني_مجاني_بالكامل': 'exempted',
  'completely_free_solidarity_gathering': 'exempted', 'wholly_free_solidarity_meeting': 'exempted',
  'completely_free_solidarity_meeting': 'exempted', 'wholly_free_solidarity_gathering': 'exempted',
  'völlig_kostenloses_solidaritätstreffen': 'exempted', 'gänzlich_kostenlose_solidaritätsbegegnung': 'exempted',
  'عوائد_بيع_روايات_الغابة': 'income', 'عوائد_بيع_روايات_الغابه': 'income',
  'forest_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_waldromanen': 'income',
  'einnahmen_aus_verkauf_von_wald_romanen': 'income', 'تكاليف_شراء_برايات_الأقلام': 'expense',
  'تكاليف_شراء_برايات_اقلام': 'expense', 'pencil_sharpener_purchase_costs': 'expense',
  'pencil_sharpeners_purchase_costs': 'expense', 'ausgaben_für_bleistiftspitzeranschaffung': 'expense',
  'كل_مائة_وأربعة_وعشرين_شهر': 'every_124_months', 'كل_مائه_وأربعه_وعشرين_شهر': 'every_124_months',
  'كل_مائة_واربعة_وعشرين_شهر': 'every_124_months', 'كل_مائه_واربعه_وعشرين_شهر': 'every_124_months',
  'every_one_hundred_twenty_four_months': 'every_124_months', 'alle_einhundertvierundzwanzig_monate': 'every_124_months',
  'كل_مائة_وثلاثة_وعشرين_يوم': 'every_123_days', 'كل_مائه_وثلاثه_وعشرين_يوم': 'every_123_days',
  'كل_مائة_وتلاتة_وعشرين_يوم': 'every_123_days', 'كل_مائه_وتلاته_وعشرين_يوم': 'every_123_days',
  'every_one_hundred_twenty_three_days': 'every_123_days', 'alle_einhundertdreiundzwanzig_tage': 'every_123_days',
  'كل_تسعة_وخمسين_سنة_وست_شهور': 'every_714_months', 'كل_تسعه_وخمسين_سنه_وست_شهور': 'every_714_months',
  'every_fifty_nine_years_and_six_months': 'every_714_months', 'alle_neunundfünfzig_jahre_und_sechs_monate': 'every_714_months',
};
// R132: قبضت مبلغ التجمع/اللقاء التعاوني بالكامل
// re-billed, لسه فلوس الحصة ما اتزهاليش/ما اتضياليش
// خالص owing, دفع تلاتة وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التعاوني present,
// ما حضرش التجمع/اللقاء التعاوني النهاردة خالص absent,
// درس لايف عبر تانجو online, وجاهية في مقر المدرسة
// الدومينيكية/الهاييتية offline, اتتجنب/اتتحاشى من جدول
// الحصص cancelled, تجمع/لقاء تعاوني مجاني بالكامل
// exempt, عوائد بيع روايات النهر/تكاليف شراء
// أقلام الرصاص finance categories, كل مائة وثلاثة وعشرين
// شهر/مائة واثنين وعشرين يوم/ثمانية وخمسين سنة وست شهور frequencies.
const R132_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التعاوني_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التعاوني_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التعاوني_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التعاوني_بالكامل': 'paid',
  'collected_the_cooperative_gathering_amount_in_full': 'paid', 'received_the_cooperative_gathering_amount_in_full': 'paid',
  'collected_the_cooperative_meeting_amount_in_full': 'paid', 'received_the_cooperative_meeting_amount_in_full': 'paid',
  'kooperationstreffenbeitrag_komplett_bekommen': 'paid', 'kooperationsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتزهاليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتزهاليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتزهاليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتضياليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتضياليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتضياليش_خالص': 'not_paid',
  'session_money_has_still_not_radiated_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_radiated_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeglitzert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeglitzert_worden': 'not_paid',
  'دفع_تلاته_وستين_تمن_الحصه_بس': 'partial', 'دفع_تلاته_وستين_تمن_الحصة_بس': 'partial',
  'دفع_ثلاثه_وستين_تمن_الحصه_بس': 'partial', 'دفع_ثلاثه_وستين_تمن_الحصة_بس': 'partial',
  'paid_a_sixty_third_of_the_lesson_price': 'partial', 'nur_ein_dreiundsechzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_التجمع_التعاوني': 'present', 'حضر_من_لحظة_بداية_التجمع_التعاوني': 'present',
  'حضر_بدايه_التجمع_التعاوني': 'present', 'حضر_بداية_التجمع_التعاوني': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التعاوني': 'present', 'حضر_من_لحظة_بداية_اللقاء_التعاوني': 'present',
  'حضر_بدايه_اللقاء_التعاوني': 'present', 'حضر_بداية_اللقاء_التعاوني': 'present',
  'present_from_the_moment_the_cooperative_gathering_started': 'present', 'present_from_the_moment_the_cooperative_meeting_started': 'present',
  'ab_dem_moment_des_kooperationstreffenstarts_anwesend': 'present', 'ab_dem_moment_des_kooperationsbegegnungsstarts_anwesend': 'present',
  'ما_حضرش_التجمع_التعاوني_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التعاوني_النهاردة_خالص': 'absent',
  'ما_حضرش_اللقاء_التعاوني_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_التعاوني_النهاردة_خالص': 'absent',
  'ما_حضرش_التجمع_التعاوني_خالص': 'absent', 'ما_حضرش_اللقاء_التعاوني_خالص': 'absent',
  'did_not_attend_the_cooperative_gathering_at_all_today': 'absent', 'did_not_attend_the_cooperative_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_kooperationstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_kooperationsbegegnung': 'absent',
  'درس_لايف_عبر_تانجو': 'online', 'حصه_لايف_عبر_تانجو': 'online',
  'حصة_لايف_عبر_تانجو': 'online', 'درس_مباشر_عبر_تانجو': 'online',
  'درس_لايف_علي_تانجو': 'online', 'درس_لايف_على_تانجو': 'online',
  'live_lesson_via_tango': 'online', 'online_lesson_via_tango_app': 'online',
  'live_lesson_via_tango_app': 'online', 'online_lesson_via_tango': 'online',
  'live_stunde_über_tango': 'online', 'online_stunde_über_tango_app': 'online',
  'live_stunde_über_tango_app': 'online', 'online_stunde_über_tango': 'online',
  'وجاهيه_في_مقر_المدرسه_الدومينيكيه': 'offline', 'وجاهية_في_مقر_المدرسة_الدومينيكية': 'offline',
  'حضوري_في_مقر_المدرسه_الدومينيكيه': 'offline', 'حضوري_في_مقر_المدرسة_الدومينيكية': 'offline',
  'face_to_face_at_the_dominican_school': 'offline', 'präsenz_in_der_dominikanischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الهاييتيه': 'offline', 'وجاهية_في_مقر_المدرسة_الهاييتية': 'offline',
  'حضوري_في_مقر_المدرسه_الهاييتيه': 'offline', 'حضوري_في_مقر_المدرسة_الهاييتية': 'offline',
  'face_to_face_at_the_haitian_school': 'offline', 'präsenz_in_der_haitianischen_schule': 'offline',
  'اتتجنب_من_جدول_الحصص': 'cancelled', 'اتتجنب_من_الجدول': 'cancelled',
  'اتتجنبت_من_جدول_الحصص': 'cancelled', 'اتتجنبت_من_الجدول': 'cancelled',
  'was_shunned_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_gemieden_worden': 'cancelled',
  'اتتحاشي_من_جدول_الحصص': 'cancelled', 'اتتحاشى_من_جدول_الحصص': 'cancelled', 'اتتحاشي_من_الجدول': 'cancelled', 'اتتحاشى_من_الجدول': 'cancelled',
  'اتتحاشيت_من_جدول_الحصص': 'cancelled', 'اتتحاشيت_من_الجدول': 'cancelled',
  'was_avoided_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_vermieden_worden': 'cancelled',
  'تجمع_تعاوني_مجاني_بالكامل': 'exempted', 'لقاء_تعاوني_مجاني_بالكامل': 'exempted',
  'completely_free_cooperative_gathering': 'exempted', 'wholly_free_cooperative_meeting': 'exempted',
  'completely_free_cooperative_meeting': 'exempted', 'wholly_free_cooperative_gathering': 'exempted',
  'völlig_kostenloses_kooperationstreffen': 'exempted', 'gänzlich_kostenlose_kooperationsbegegnung': 'exempted',
  'عوائد_بيع_روايات_النهر': 'income', 'river_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_flussromanen': 'income', 'einnahmen_aus_verkauf_von_fluss_romanen': 'income',
  'تكاليف_شراء_أقلام_الرصاص': 'expense', 'تكاليف_شراء_اقلام_الرصاص': 'expense',
  'pencil_purchase_costs': 'expense', 'pencils_purchase_costs': 'expense',
  'ausgaben_für_bleistiftanschaffung': 'expense', 'كل_مائه_وثلاثه_وعشرين_شهر': 'every_123_months',
  'كل_مائة_وثلاثه_وعشرين_شهر': 'every_123_months', 'كل_مائه_وتلاته_وعشرين_شهر': 'every_123_months',
  'كل_مائة_وتلاته_وعشرين_شهر': 'every_123_months', 'every_one_hundred_twenty_three_months': 'every_123_months',
  'alle_einhundertdreiundzwanzig_monate': 'every_123_months', 'كل_مائه_واثنين_وعشرين_يوم': 'every_122_days',
  'كل_مائة_واثنين_وعشرين_يوم': 'every_122_days', 'every_one_hundred_twenty_two_days': 'every_122_days',
  'alle_einhundertzweiundzwanzig_tage': 'every_122_days', 'كل_ثمانيه_وخمسين_سنه_وست_شهور': 'every_702_months',
  'كل_ثمانية_وخمسين_سنة_وست_شهور': 'every_702_months', 'every_fifty_eight_years_and_six_months': 'every_702_months',
  'alle_achtundfünfzig_jahre_und_sechs_monate': 'every_702_months', 'كل_مائه_وثلاثة_وعشرين_شهر': 'every_123_months',
  'كل_مائة_وثلاثة_وعشرين_شهر': 'every_123_months', 'كل_مائه_وتلاتة_وعشرين_شهر': 'every_123_months',
  'كل_مائة_وتلاتة_وعشرين_شهر': 'every_123_months', 'كل_مائه_واتنين_وعشرين_يوم': 'every_122_days',
  'كل_مائة_واتنين_وعشرين_يوم': 'every_122_days', 'كل_تمانيه_وخمسين_سنه_وست_شهور': 'every_702_months',
  'كل_تمانية_وخمسين_سنة_وست_شهور': 'every_702_months', 'تكاليف_شراء_أقلام_رصاص': 'expense',
};
// R131: قبضت مبلغ التجمع/اللقاء التشاركي بالكامل
// re-billed, لسه فلوس الحصة ما اتألقليش/ما اتبهاليش
// خالص owing, دفع اتنين وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التشاركي present,
// ما حضرش التجمع/اللقاء التشاركي النهاردة خالص absent,
// درس لايف عبر ميكو online, وجاهية في مقر المدرسة
// الجامايكية/الترينيدادية offline, اتنبذ/اتلفظ من جدول
// الحصص cancelled, تجمع/لقاء تشاركي مجاني بالكامل
// exempt, عوائد بيع روايات الجبل/تكاليف شراء
// مساطر الخشب finance categories, كل مائة واثنين وعشرين
// شهر/مائة وواحد وعشرين يوم/سبعة وخمسين سنة وست شهور frequencies.
const R131_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التشاركي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التشاركي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التشاركي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التشاركي_بالكامل': 'paid',
  'collected_the_participatory_gathering_amount_in_full': 'paid', 'received_the_participatory_gathering_amount_in_full': 'paid',
  'collected_the_participatory_meeting_amount_in_full': 'paid', 'received_the_participatory_meeting_amount_in_full': 'paid',
  'partizipationstreffenbeitrag_komplett_bekommen': 'paid', 'partizipationsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتألقليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتألقليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتألقليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتبهاليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتبهاليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبهاليش_خالص': 'not_paid',
  'session_money_has_still_not_shimmered_forth_for_me_at_all': 'not_paid', 'session_money_has_still_not_glowed_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_shimmered_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_glowed_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeleuchtet_worden': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgefunkelt_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeleuchtet_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgefunkelt_worden': 'not_paid',
  'دفع_اتنين_وستين_تمن_الحصه_بس': 'partial', 'دفع_اتنين_وستين_تمن_الحصة_بس': 'partial',
  'دفع_اثنين_وستين_تمن_الحصه_بس': 'partial', 'دفع_اثنين_وستين_تمن_الحصة_بس': 'partial',
  'paid_a_sixty_second_of_the_lesson_price': 'partial', 'nur_ein_zweiundsechzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_التجمع_التشاركي': 'present', 'حضر_من_لحظة_بداية_التجمع_التشاركي': 'present',
  'حضر_بدايه_التجمع_التشاركي': 'present', 'حضر_بداية_التجمع_التشاركي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التشاركي': 'present', 'حضر_من_لحظة_بداية_اللقاء_التشاركي': 'present',
  'حضر_بدايه_اللقاء_التشاركي': 'present', 'حضر_بداية_اللقاء_التشاركي': 'present',
  'present_from_the_moment_the_participatory_gathering_started': 'present', 'present_from_the_moment_the_participatory_meeting_started': 'present',
  'ab_dem_moment_des_partizipationstreffenstarts_anwesend': 'present', 'ab_dem_moment_des_partizipationsbegegnungsstarts_anwesend': 'present',
  'ما_حضرش_التجمع_التشاركي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التشاركي_النهاردة_خالص': 'absent',
  'ما_حضرش_اللقاء_التشاركي_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_التشاركي_النهاردة_خالص': 'absent',
  'ما_حضرش_التجمع_التشاركي_خالص': 'absent', 'ما_حضرش_اللقاء_التشاركي_خالص': 'absent',
  'did_not_attend_the_participatory_gathering_at_all_today': 'absent', 'did_not_attend_the_participatory_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_partizipationstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_partizipationsbegegnung': 'absent',
  'درس_لايف_عبر_ميكو': 'online', 'حصه_لايف_عبر_ميكو': 'online',
  'حصة_لايف_عبر_ميكو': 'online', 'درس_مباشر_عبر_ميكو': 'online',
  'درس_لايف_علي_ميكو': 'online', 'درس_لايف_على_ميكو': 'online',
  'live_lesson_via_mico': 'online', 'online_lesson_via_mico_app': 'online',
  'live_lesson_via_mico_app': 'online', 'online_lesson_via_mico': 'online',
  'live_stunde_über_mico': 'online', 'online_stunde_über_mico_app': 'online',
  'live_stunde_über_mico_app': 'online', 'online_stunde_über_mico': 'online',
  'وجاهيه_في_مقر_المدرسه_الجامايكيه': 'offline', 'وجاهية_في_مقر_المدرسة_الجامايكية': 'offline',
  'حضوري_في_مقر_المدرسه_الجامايكيه': 'offline', 'حضوري_في_مقر_المدرسة_الجامايكية': 'offline',
  'face_to_face_at_the_jamaican_school': 'offline', 'präsenz_in_der_jamaikanischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الترينيداديه': 'offline', 'وجاهية_في_مقر_المدرسة_الترينيدادية': 'offline',
  'حضوري_في_مقر_المدرسه_الترينيداديه': 'offline', 'حضوري_في_مقر_المدرسة_الترينيدادية': 'offline',
  'face_to_face_at_the_trinidadian_school': 'offline', 'präsenz_in_der_trinidadischen_schule': 'offline',
  'اتنبذ_من_جدول_الحصص': 'cancelled', 'اتنبذ_من_الجدول': 'cancelled',
  'اتنبذت_من_جدول_الحصص': 'cancelled', 'اتنبذت_من_الجدول': 'cancelled',
  'was_cast_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_verbannt_worden': 'cancelled',
  'اتلفظ_من_جدول_الحصص': 'cancelled', 'اتلفظ_من_الجدول': 'cancelled',
  'اتلفظت_من_جدول_الحصص': 'cancelled', 'اتلفظت_من_الجدول': 'cancelled',
  'was_ostracized_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_ausgestoßen_worden': 'cancelled',
  'تجمع_تشاركي_مجاني_بالكامل': 'exempted', 'لقاء_تشاركي_مجاني_بالكامل': 'exempted',
  'completely_free_participatory_gathering': 'exempted', 'wholly_free_participatory_meeting': 'exempted',
  'completely_free_participatory_meeting': 'exempted', 'wholly_free_participatory_gathering': 'exempted',
  'völlig_kostenloses_partizipationstreffen': 'exempted', 'gänzlich_kostenlose_partizipationsbegegnung': 'exempted',
  'عوائد_بيع_روايات_الجبل': 'income', 'mountain_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_bergromanen': 'income', 'einnahmen_aus_verkauf_von_berg_romanen': 'income',
  'تكاليف_شراء_مساطر_الخشب': 'expense', 'تكاليف_شراء_مساطر_خشب': 'expense', 'wooden_ruler_purchase_costs': 'expense',
  'wooden_rulers_purchase_costs': 'expense', 'ausgaben_für_holzlinealanschaffung': 'expense',
  'كل_مائه_واثنين_وعشرين_شهر': 'every_122_months', 'كل_مائة_واثنين_وعشرين_شهر': 'every_122_months',
  'كل_مائه_واتنين_وعشرين_شهر': 'every_122_months', 'كل_مائة_واتنين_وعشرين_شهر': 'every_122_months',
  'every_one_hundred_twenty_two_months': 'every_122_months', 'alle_einhundertzweiundzwanzig_monate': 'every_122_months',
  'كل_مائه_وواحد_وعشرين_يوم': 'every_121_days', 'كل_مائة_وواحد_وعشرين_يوم': 'every_121_days',
  'every_one_hundred_twenty_one_days': 'every_121_days', 'alle_einhunderteinundzwanzig_tage': 'every_121_days',
  'كل_سبعه_وخمسين_سنه_وست_شهور': 'every_690_months', 'كل_سبعة_وخمسين_سنة_وست_شهور': 'every_690_months',
  'every_fifty_seven_years_and_six_months': 'every_690_months', 'alle_siebenundfünfzig_jahre_und_sechs_monate': 'every_690_months',
};
// R130: قبضت مبلغ التجمع/اللقاء التفاعلي بالكامل
// re-billed, لسه فلوس الحصة ما اتلمعتليش/ما اتبرقتليش
// خالص owing, دفع واحد وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التفاعلي present,
// ما حضرش التجمع/اللقاء التفاعلي النهاردة خالص absent,
// درس لايف عبر وياك online, وجاهية في مقر المدرسة
// القبرصية/الباهامية offline, اتطرد/اتنطر من جدول
// الحصص cancelled, تجمع/لقاء تفاعلي مجاني بالكامل
// exempt, عوائد بيع روايات الصحراء/تكاليف شراء
// دفاتر الرسم finance categories, كل مائة وواحد وعشرين
// شهر/مائة وعشرين يوم/ستة وخمسين سنة وست شهور frequencies.
const R130_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التفاعلي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التفاعلي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التفاعلي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التفاعلي_بالكامل': 'paid',
  'collected_the_interactive_gathering_amount_in_full': 'paid', 'received_the_interactive_gathering_amount_in_full': 'paid',
  'collected_the_interactive_meeting_amount_in_full': 'paid', 'received_the_interactive_meeting_amount_in_full': 'paid',
  'interaktionstreffenbeitrag_komplett_bekommen': 'paid', 'interaktionsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتلمعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتلمعتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتلمعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتبرقتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتبرقتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبرقتليش_خالص': 'not_paid',
  'session_money_has_still_not_glinted_forth_for_me_at_all': 'not_paid', 'session_money_has_still_not_twinkled_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_glinted_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_twinkled_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeblitzt_worden': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeschimmert_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeblitzt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeschimmert_worden': 'not_paid',
  'دفع_واحد_وستين_تمن_الحصه_بس': 'partial', 'دفع_واحد_وستين_تمن_الحصة_بس': 'partial',
  'paid_a_sixty_first_of_the_lesson_price': 'partial', 'nur_ein_einundsechzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_التجمع_التفاعلي': 'present', 'حضر_من_لحظة_بداية_التجمع_التفاعلي': 'present',
  'حضر_بدايه_التجمع_التفاعلي': 'present', 'حضر_بداية_التجمع_التفاعلي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التفاعلي': 'present', 'حضر_من_لحظة_بداية_اللقاء_التفاعلي': 'present',
  'حضر_بدايه_اللقاء_التفاعلي': 'present', 'حضر_بداية_اللقاء_التفاعلي': 'present',
  'present_from_the_moment_the_interactive_gathering_started': 'present', 'present_from_the_moment_the_interactive_meeting_started': 'present',
  'ab_dem_moment_des_interaktionstreffenstarts_anwesend': 'present', 'ab_dem_moment_des_interaktionsbegegnungsstarts_anwesend': 'present',
  'ما_حضرش_التجمع_التفاعلي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التفاعلي_النهاردة_خالص': 'absent',
  'ما_حضرش_اللقاء_التفاعلي_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_التفاعلي_النهاردة_خالص': 'absent',
  'did_not_attend_the_interactive_gathering_at_all_today': 'absent', 'did_not_attend_the_interactive_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_interaktionstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_interaktionsbegegnung': 'absent',
  'درس_لايف_عبر_وياك': 'online', 'حصه_لايف_عبر_وياك': 'online',
  'حصة_لايف_عبر_وياك': 'online', 'درس_مباشر_عبر_وياك': 'online',
  'درس_لايف_علي_وياك': 'online', 'درس_لايف_على_وياك': 'online',
  'live_lesson_via_weyak': 'online', 'online_lesson_via_weyak_app': 'online',
  'live_lesson_via_weyak_app': 'online', 'online_lesson_via_weyak': 'online',
  'live_stunde_über_weyak': 'online', 'online_stunde_über_weyak_app': 'online',
  'live_stunde_über_weyak_app': 'online', 'online_stunde_über_weyak': 'online',
  'وجاهيه_في_مقر_المدرسه_القبرصيه': 'offline', 'وجاهية_في_مقر_المدرسة_القبرصية': 'offline',
  'حضوري_في_مقر_المدرسه_القبرصيه': 'offline', 'حضوري_في_مقر_المدرسة_القبرصية': 'offline',
  'face_to_face_at_the_cypriot_school': 'offline', 'präsenz_in_der_zyprischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الباهاميه': 'offline', 'وجاهية_في_مقر_المدرسة_الباهامية': 'offline',
  'حضوري_في_مقر_المدرسه_الباهاميه': 'offline', 'حضوري_في_مقر_المدرسة_الباهامية': 'offline',
  'face_to_face_at_the_bahamian_school': 'offline', 'präsenz_in_der_bahamaischen_schule': 'offline',
  'اتطرد_من_جدول_الحصص': 'cancelled',
  'اتطرد_من_الجدول': 'cancelled',
  'اتطردت_من_جدول_الحصص': 'cancelled', 'اتطردت_من_الجدول': 'cancelled',
  'was_expelled_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggejagt_worden': 'cancelled',
  'اتنطر_من_جدول_الحصص': 'cancelled',
  'اتنطر_من_الجدول': 'cancelled',
  'اتنطرت_من_جدول_الحصص': 'cancelled', 'اتنطرت_من_الجدول': 'cancelled',
  'was_driven_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggetrieben_worden': 'cancelled',
  'تجمع_تفاعلي_مجاني_بالكامل': 'exempted', 'لقاء_تفاعلي_مجاني_بالكامل': 'exempted',
  'completely_free_interactive_gathering': 'exempted', 'wholly_free_interactive_meeting': 'exempted',
  'completely_free_interactive_meeting': 'exempted', 'wholly_free_interactive_gathering': 'exempted',
  'völlig_kostenloses_interaktionstreffen': 'exempted', 'gänzlich_kostenlose_interaktionsbegegnung': 'exempted',
  'عوائد_بيع_روايات_الصحراء': 'income', 'desert_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_wüstenromanen': 'income', 'einnahmen_aus_verkauf_von_wüsten_romanen': 'income',
  'تكاليف_شراء_دفاتر_الرسم': 'expense', 'تكاليف_شراء_دفاتر_رسم': 'expense', 'drawing_notebook_purchase_costs': 'expense',
  'ausgaben_für_zeichenheftanschaffung': 'expense', 'كل_مائه_وواحد_وعشرين_شهر': 'every_121_months',
  'كل_مائة_وواحد_وعشرين_شهر': 'every_121_months', 'every_one_hundred_twenty_one_months': 'every_121_months',
  'alle_einhunderteinundzwanzig_monate': 'every_121_months', 'كل_مائه_وعشرين_يوم': 'every_120_days',
  'كل_مائة_وعشرين_يوم': 'every_120_days',
  'every_one_hundred_twenty_days': 'every_120_days',
  'alle_einhundertzwanzig_tage': 'every_120_days', 'كل_سته_وخمسين_سنه_وست_شهور': 'every_678_months',
  'كل_ستة_وخمسين_سنة_وست_شهور': 'every_678_months', 'every_fifty_six_years_and_six_months': 'every_678_months',
  'alle_sechsundfünfzig_jahre_und_sechs_monate': 'every_678_months',
  'ما_حضرش_التجمع_التفاعلي_خالص': 'absent', 'ما_حضرش_اللقاء_التفاعلي_خالص': 'absent',
  'sketchbook_purchase_costs': 'expense', 'ausgaben_für_skizzenbuchanschaffung': 'expense',
};
// R129: قبضت مبلغ التجمع/اللقاء التطويري بالكامل
// re-billed, لسه فلوس الحصة ما اتبهرجليش/ما اتزغللليش
// خالص owing, دفع ستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التطويري present,
// ما حضرش التجمع/اللقاء التطويري النهاردة خالص absent,
// درس لايف عبر تويتش online, وجاهية في مقر المدرسة
// المالطية/البربادوسية offline, اتقصى/اتنفى من جدول
// الحصص cancelled, تجمع/لقاء تطويري مجاني بالكامل
// exempt, عوائد بيع روايات البحر/تكاليف شراء
// أظرف البريد finance categories, كل مائة وعشرين شهر/مائة
// وتسعة عشر يوم/خمسة وخمسين سنة وست شهور frequencies.
const R129_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التطويري_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التطويري_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التطويري_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التطويري_بالكامل': 'paid',
  'collected_the_developmental_gathering_amount_in_full': 'paid', 'received_the_developmental_gathering_amount_in_full': 'paid',
  'collected_the_developmental_meeting_amount_in_full': 'paid', 'received_the_developmental_meeting_amount_in_full': 'paid',
  'entwicklungstreffenbeitrag_komplett_bekommen': 'paid', 'entwicklungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتبهرجليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتبهرجليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتبهرجليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتزغللليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتزغللليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتزغللليش_خالص': 'not_paid',
  'session_money_has_still_not_dazzled_forth_for_me_at_all': 'not_paid', 'session_money_has_still_not_sparkled_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_dazzled_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_sparkled_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeglänzt_worden': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgestrahlt_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeglänzt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgestrahlt_worden': 'not_paid',
  'دفع_ستين_تمن_الحصه_بس': 'partial', 'دفع_ستين_تمن_الحصة_بس': 'partial',
  'paid_a_sixtieth_of_the_lesson_price': 'partial', 'nur_ein_sechzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_التجمع_التطويري': 'present', 'حضر_من_لحظة_بداية_التجمع_التطويري': 'present',
  'حضر_بدايه_التجمع_التطويري': 'present', 'حضر_بداية_التجمع_التطويري': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التطويري': 'present', 'حضر_من_لحظة_بداية_اللقاء_التطويري': 'present',
  'حضر_بدايه_اللقاء_التطويري': 'present', 'حضر_بداية_اللقاء_التطويري': 'present',
  'present_from_the_moment_the_developmental_gathering_started': 'present', 'present_from_the_moment_the_developmental_meeting_started': 'present',
  'ab_dem_moment_des_entwicklungstreffenstarts_anwesend': 'present', 'ab_dem_moment_des_entwicklungsbegegnungsstarts_anwesend': 'present',
  'ما_حضرش_التجمع_التطويري_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التطويري_النهاردة_خالص': 'absent',
  'ما_حضرش_اللقاء_التطويري_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_التطويري_النهاردة_خالص': 'absent',
  'did_not_attend_the_developmental_gathering_at_all_today': 'absent', 'did_not_attend_the_developmental_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_entwicklungstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_entwicklungsbegegnung': 'absent',
  'درس_لايف_عبر_تويتش': 'online', 'حصه_لايف_عبر_تويتش': 'online',
  'حصة_لايف_عبر_تويتش': 'online', 'درس_مباشر_عبر_تويتش': 'online',
  'درس_لايف_علي_تويتش': 'online', 'درس_لايف_على_تويتش': 'online',
  'live_lesson_via_twitch': 'online', 'online_lesson_via_twitch_app': 'online',
  'live_lesson_via_twitch_app': 'online', 'online_lesson_via_twitch': 'online',
  'live_stunde_über_twitch': 'online', 'online_stunde_über_twitch_app': 'online',
  'live_stunde_über_twitch_app': 'online', 'online_stunde_über_twitch': 'online',
  'وجاهيه_في_مقر_المدرسه_المالطيه': 'offline', 'وجاهية_في_مقر_المدرسة_المالطية': 'offline',
  'حضوري_في_مقر_المدرسه_المالطيه': 'offline', 'حضوري_في_مقر_المدرسة_المالطية': 'offline',
  'face_to_face_at_the_maltese_school': 'offline', 'präsenz_in_der_maltesischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_البربادوسيه': 'offline', 'وجاهية_في_مقر_المدرسة_البربادوسية': 'offline',
  'حضوري_في_مقر_المدرسه_البربادوسيه': 'offline', 'حضوري_في_مقر_المدرسة_البربادوسية': 'offline',
  'face_to_face_at_the_barbadian_school': 'offline', 'präsenz_in_der_barbadischen_schule': 'offline',
  'اتقصي_من_جدول_الحصص': 'cancelled', 'اتقصى_من_جدول_الحصص': 'cancelled',
  'اتقصي_من_الجدول': 'cancelled', 'اتقصى_من_الجدول': 'cancelled',
  'اتقصت_من_جدول_الحصص': 'cancelled', 'اتقصت_من_الجدول': 'cancelled',
  'was_exiled_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_wegverbannt_worden': 'cancelled',
  'اتنفي_من_جدول_الحصص': 'cancelled', 'اتنفى_من_جدول_الحصص': 'cancelled',
  'اتنفي_من_الجدول': 'cancelled', 'اتنفى_من_الجدول': 'cancelled',
  'اتنفت_من_جدول_الحصص': 'cancelled', 'اتنفت_من_الجدول': 'cancelled',
  'was_banished_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_wegverwiesen_worden': 'cancelled',
  'تجمع_تطويري_مجاني_بالكامل': 'exempted', 'لقاء_تطويري_مجاني_بالكامل': 'exempted',
  'completely_free_developmental_gathering': 'exempted', 'wholly_free_developmental_meeting': 'exempted',
  'completely_free_developmental_meeting': 'exempted', 'wholly_free_developmental_gathering': 'exempted',
  'völlig_kostenloses_entwicklungstreffen': 'exempted', 'gänzlich_kostenlose_entwicklungsbegegnung': 'exempted',
  'عوائد_بيع_روايات_البحر': 'income', 'sea_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_seeromanen': 'income', 'einnahmen_aus_verkauf_von_see_romanen': 'income',
  'تكاليف_شراء_أظرف_البريد': 'expense', 'تكاليف_شراء_اظرف_البريد': 'expense', 'postal_envelope_purchase_costs': 'expense',
  'ausgaben_für_briefumschlaganschaffung': 'expense', 'كل_مائه_وعشرين_شهر': 'every_120_months',
  'كل_مائة_وعشرين_شهر': 'every_120_months', 'every_one_hundred_twenty_months': 'every_120_months',
  'alle_einhundertzwanzig_monate': 'every_120_months', 'كل_مائه_وتسعه_عشر_يوم': 'every_119_days',
  'كل_مائة_وتسعة_عشر_يوم': 'every_119_days', 'كل_مائه_وتسع_عشر_يوم': 'every_119_days',
  'كل_مائة_وتسع_عشر_يوم': 'every_119_days', 'كل_مائه_وتسعتاشر_يوم': 'every_119_days',
  'كل_مائة_وتسعتاشر_يوم': 'every_119_days', 'every_one_hundred_nineteen_days': 'every_119_days',
  'alle_einhundertneunzehn_tage': 'every_119_days', 'كل_خمسه_وخمسين_سنه_وست_شهور': 'every_666_months',
  'كل_خمسة_وخمسين_سنة_وست_شهور': 'every_666_months', 'every_fifty_five_years_and_six_months': 'every_666_months',
  'alle_fünfundfünfzig_jahre_und_sechs_monate': 'every_666_months',
};
// R128: قبضت مبلغ الملتقى/المنتدى التدريبي بالكامل
// re-billed, لسه فلوس الحصة ما اتشعلليش/ما اتضوالليش
// خالص owing, دفع تسعة وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية الملتقى/المنتدى التدريبي present,
// ما حضرش الملتقى/المنتدى التدريبي النهاردة خالص absent,
// درس لايف عبر تروفو online, وجاهية في مقر المدرسة
// الفيجية/الساموية offline, اتركن/اتهمش من جدول
// الحصص cancelled, ملتقى/منتدى تدريبي مجاني بالكامل
// exempt, عوائد بيع روايات الغموض/تكاليف شراء
// مشابك الورق finance categories, كل مائة وتسعة عشر شهر/مائة
// وثمانية عشر يوم/أربعة وخمسين سنة وست شهور frequencies.
const R128_TOK: Record<string, string> = {
  'قبضت_مبلغ_الملتقي_التدريبي_بالكامل': 'paid', 'قبضت_مبلغ_الملتقى_التدريبي_بالكامل': 'paid',
  'قبضت_مبلغ_المنتدي_التدريبي_بالكامل': 'paid', 'قبضت_مبلغ_المنتدى_التدريبي_بالكامل': 'paid',
  'استلمت_مبلغ_الملتقي_التدريبي_بالكامل': 'paid', 'استلمت_مبلغ_الملتقى_التدريبي_بالكامل': 'paid',
  'استلمت_مبلغ_المنتدي_التدريبي_بالكامل': 'paid', 'استلمت_مبلغ_المنتدى_التدريبي_بالكامل': 'paid',
  'collected_the_training_forum_amount_in_full': 'paid', 'received_the_training_forum_amount_in_full': 'paid',
  'collected_the_training_meeting_amount_in_full': 'paid', 'received_the_training_meeting_amount_in_full': 'paid',
  'trainingsforumbeitrag_komplett_bekommen': 'paid', 'trainingstreffenbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتشعلليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتشعلليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتشعلليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتضوالليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتضوالليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتضوالليش_خالص': 'not_paid',
  'session_money_has_still_not_shone_forth_for_me_at_all': 'not_paid', 'session_money_has_still_not_gleamed_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_shone_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_gleamed_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgestrahlt_worden': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeflammt_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_aufgestrahlt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeflammt_worden': 'not_paid',
  'دفع_تسعه_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_تسعة_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_ninth_of_the_lesson_price': 'partial', 'nur_ein_neunundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الملتقي_التدريبي': 'present', 'حضر_من_لحظة_بداية_الملتقى_التدريبي': 'present',
  'حضر_بدايه_الملتقي_التدريبي': 'present', 'حضر_بداية_الملتقى_التدريبي': 'present',
  'حضر_من_لحظه_بدايه_المنتدي_التدريبي': 'present', 'حضر_من_لحظة_بداية_المنتدى_التدريبي': 'present',
  'حضر_بدايه_المنتدي_التدريبي': 'present', 'حضر_بداية_المنتدى_التدريبي': 'present',
  'present_from_the_moment_the_training_forum_started': 'present', 'present_from_the_moment_the_training_meeting_started': 'present',
  'ab_dem_moment_des_trainingsforumstarts_anwesend': 'present', 'ab_dem_moment_des_trainingstreffenstarts_anwesend': 'present',
  'ما_حضرش_الملتقي_التدريبي_النهارده_خالص': 'absent', 'ما_حضرش_الملتقى_التدريبي_النهاردة_خالص': 'absent',
  'ما_حضرش_المنتدي_التدريبي_النهارده_خالص': 'absent', 'ما_حضرش_المنتدى_التدريبي_النهاردة_خالص': 'absent',
  'did_not_attend_the_training_forum_at_all_today': 'absent', 'did_not_attend_the_training_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_trainingsforum': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_trainingstreffen': 'absent',
  'درس_لايف_عبر_تروفو': 'online', 'حصه_لايف_عبر_تروفو': 'online',
  'حصة_لايف_عبر_تروفو': 'online', 'درس_مباشر_عبر_تروفو': 'online',
  'درس_لايف_علي_تروفو': 'online', 'درس_لايف_على_تروفو': 'online',
  'live_lesson_via_trovo': 'online', 'online_lesson_via_trovo_app': 'online',
  'live_lesson_via_trovo_app': 'online', 'online_lesson_via_trovo': 'online',
  'live_stunde_über_trovo': 'online', 'online_stunde_über_trovo_app': 'online',
  'live_stunde_über_trovo_app': 'online', 'online_stunde_über_trovo': 'online',
  'وجاهيه_في_مقر_المدرسه_الفيجيه': 'offline', 'وجاهية_في_مقر_المدرسة_الفيجية': 'offline',
  'حضوري_في_مقر_المدرسه_الفيجيه': 'offline', 'حضوري_في_مقر_المدرسة_الفيجية': 'offline',
  'face_to_face_at_the_fijian_school': 'offline', 'präsenz_in_der_fidschianischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_السامويه': 'offline', 'وجاهية_في_مقر_المدرسة_الساموية': 'offline',
  'حضوري_في_مقر_المدرسه_السامويه': 'offline', 'حضوري_في_مقر_المدرسة_الساموية': 'offline',
  'face_to_face_at_the_samoan_school': 'offline', 'präsenz_in_der_samoanischen_schule': 'offline',
  'اتركن_من_جدول_الحصص': 'cancelled', 'اتركن_من_الجدول': 'cancelled',
  'اتركنت_من_جدول_الحصص': 'cancelled', 'اتركنت_من_الجدول': 'cancelled',
  'was_sidelined_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggeräumt_worden': 'cancelled',
  'اتهمش_من_جدول_الحصص': 'cancelled', 'اتهمش_من_الجدول': 'cancelled',
  'اتهمشت_من_جدول_الحصص': 'cancelled', 'اتهمشت_من_الجدول': 'cancelled',
  'was_shelved_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggelegt_worden': 'cancelled',
  'ملتقي_تدريبي_مجاني_بالكامل': 'exempted', 'ملتقى_تدريبي_مجاني_بالكامل': 'exempted',
  'منتدي_تدريبي_مجاني_بالكامل': 'exempted', 'منتدى_تدريبي_مجاني_بالكامل': 'exempted',
  'completely_free_training_gathering': 'exempted', 'wholly_free_training_forum': 'exempted',
  'completely_free_training_forum': 'exempted', 'wholly_free_training_gathering': 'exempted',
  'völlig_kostenloses_trainingstreffen': 'exempted', 'gänzlich_kostenloses_trainingsforum': 'exempted',
  'عوائد_بيع_روايات_الغموض': 'income', 'mystery_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_detektivromanen': 'income', 'einnahmen_aus_verkauf_von_detektiv_romanen': 'income',
  'تكاليف_شراء_مشابك_الورق': 'expense', 'paper_clip_purchase_costs': 'expense',
  'ausgaben_für_büroklammeranschaffung': 'expense', 'كل_مائه_وتسعه_عشر_شهر': 'every_119_months',
  'كل_مائة_وتسعة_عشر_شهر': 'every_119_months', 'كل_مائه_وتسع_عشر_شهر': 'every_119_months',
  'كل_مائة_وتسع_عشر_شهر': 'every_119_months', 'كل_مائه_وتسعتاشر_شهر': 'every_119_months',
  'كل_مائة_وتسعتاشر_شهر': 'every_119_months', 'every_one_hundred_nineteen_months': 'every_119_months',
  'alle_einhundertneunzehn_monate': 'every_119_months', 'كل_مائه_وثمانيه_عشر_يوم': 'every_118_days',
  'كل_مائة_وثمانية_عشر_يوم': 'every_118_days', 'كل_مائه_وثماني_عشر_يوم': 'every_118_days',
  'كل_مائة_وثماني_عشر_يوم': 'every_118_days', 'كل_مائه_وتمنتاشر_يوم': 'every_118_days',
  'كل_مائة_وتمنتاشر_يوم': 'every_118_days', 'every_one_hundred_eighteen_days': 'every_118_days',
  'alle_einhundertachtzehn_tage': 'every_118_days', 'كل_أربعه_وخمسين_سنه_وست_شهور': 'every_654_months',
  'كل_أربعة_وخمسين_سنة_وست_شهور': 'every_654_months', 'كل_اربعه_وخمسين_سنه_وست_شهور': 'every_654_months',
  'كل_اربعة_وخمسين_سنة_وست_شهور': 'every_654_months', 'every_fifty_four_years_and_six_months': 'every_654_months',
  'alle_vierundfünfzig_jahre_und_sechs_monate': 'every_654_months',
};
// R127: قبضت مبلغ الندوة/المحاضرة التأهيلية كاملا
// re-billed, لسه فلوس الحصة ما اتلألأليش/ما اتومضليش
// خالص owing, دفع تمانية وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية الندوة/المحاضرة التأهيلية present,
// ما حضرش الندوة/المحاضرة التأهيلية النهاردة خالص absent,
// درس لايف عبر فيميو online, وجاهية في مقر المدرسة
// الأفغانية/التيمورية offline, اتزق/اتدفش من جدول
// الحصص cancelled, ندوة/محاضرة تأهيلية مجانية تماما
// exempt, عوائد بيع روايات الإثارة/تكاليف شراء
// الدانتيل finance categories, كل مائة وثمانية عشر شهر/مائة
// وسبعة عشر يوم/ثلاثة وخمسين سنة وست شهور frequencies.
const R127_TOK: Record<string, string> = {
  'قبضت_مبلغ_الندوه_التأهيليه_كاملا': 'paid', 'قبضت_مبلغ_الندوة_التأهيلية_كاملا': 'paid',
  'قبضت_مبلغ_المحاضره_التأهيليه_كاملا': 'paid', 'قبضت_مبلغ_المحاضرة_التأهيلية_كاملا': 'paid',
  'استلمت_مبلغ_الندوه_التأهيليه_كاملا': 'paid', 'استلمت_مبلغ_الندوة_التأهيلية_كاملا': 'paid',
  'استلمت_مبلغ_المحاضره_التأهيليه_كاملا': 'paid', 'استلمت_مبلغ_المحاضرة_التأهيلية_كاملا': 'paid',
  'collected_the_preparatory_seminar_amount_fully': 'paid', 'collected_the_preparatory_seminar_amount_completely': 'paid',
  'collected_the_preparatory_lecture_amount_fully': 'paid', 'collected_the_preparatory_lecture_amount_completely': 'paid',
  'received_the_preparatory_seminar_amount_fully': 'paid', 'received_the_preparatory_seminar_amount_completely': 'paid',
  'received_the_preparatory_lecture_amount_fully': 'paid', 'received_the_preparatory_lecture_amount_completely': 'paid',
  'vorbereitungsseminarbeitrag_vollständig_bekommen': 'paid', 'vorbereitungsvorlesungsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتلألأليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتلألأليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتومضليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتومضليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتلألأليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتومضليش_خالص': 'not_paid',
  'session_money_has_still_not_scintillated_for_me_at_all': 'not_paid', 'session_money_has_still_not_coruscated_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_scintillated_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_coruscated_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeglommen_worden': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeleuchtet_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeglommen_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeleuchtet_worden': 'not_paid',
  'دفع_تمانيه_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_تمانية_وخمسين_تمن_الحصة_بس': 'partial',
  'دفع_ثمانيه_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_ثمانية_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_eighth_of_the_lesson_price': 'partial', 'nur_ein_achtundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الندوه_التأهيليه': 'present', 'حضر_من_لحظة_بداية_الندوة_التأهيلية': 'present',
  'حضر_بدايه_الندوه_التأهيليه': 'present', 'حضر_بداية_الندوة_التأهيلية': 'present',
  'حضر_من_لحظه_بدايه_المحاضره_التأهيليه': 'present', 'حضر_من_لحظة_بداية_المحاضرة_التأهيلية': 'present',
  'حضر_بدايه_المحاضره_التأهيليه': 'present', 'حضر_بداية_المحاضرة_التأهيلية': 'present',
  'present_from_the_moment_the_preparatory_seminar_started': 'present', 'present_from_the_moment_the_preparatory_lecture_started': 'present',
  'ab_dem_moment_des_vorbereitungsseminarstarts_anwesend': 'present', 'ab_dem_moment_des_vorbereitungsvorlesungsstarts_anwesend': 'present',
  'ما_حضرش_الندوه_التأهيليه_النهارده_خالص': 'absent', 'ما_حضرش_الندوة_التأهيلية_النهاردة_خالص': 'absent',
  'ما_حضرش_المحاضره_التأهيليه_النهارده_خالص': 'absent', 'ما_حضرش_المحاضرة_التأهيلية_النهاردة_خالص': 'absent',
  'did_not_attend_the_preparatory_seminar_at_all_today': 'absent', 'did_not_attend_the_preparatory_lecture_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_vorbereitungsseminar': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_vorbereitungsvorlesung': 'absent',
  'درس_لايف_عبر_فيميو': 'online', 'حصه_لايف_عبر_فيميو': 'online',
  'حصة_لايف_عبر_فيميو': 'online', 'درس_مباشر_عبر_فيميو': 'online',
  'درس_لايف_علي_فيميو': 'online', 'درس_لايف_على_فيميو': 'online',
  'live_lesson_via_vimeo': 'online', 'online_lesson_via_vimeo_app': 'online',
  'live_lesson_via_vimeo_app': 'online', 'online_lesson_via_vimeo': 'online',
  'live_stunde_über_vimeo': 'online', 'online_stunde_über_vimeo_app': 'online',
  'live_stunde_über_vimeo_app': 'online', 'online_stunde_über_vimeo': 'online',
  'وجاهيه_في_مقر_المدرسه_الأفغانيه': 'offline', 'وجاهية_في_مقر_المدرسة_الأفغانية': 'offline',
  'حضوري_في_مقر_المدرسه_الأفغانيه': 'offline', 'حضوري_في_مقر_المدرسة_الأفغانية': 'offline',
  'face_to_face_at_the_afghan_school': 'offline', 'präsenz_in_der_afghanischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_التيموريه': 'offline', 'وجاهية_في_مقر_المدرسة_التيمورية': 'offline',
  'حضوري_في_مقر_المدرسه_التيموريه': 'offline', 'حضوري_في_مقر_المدرسة_التيمورية': 'offline',
  'face_to_face_at_the_timorese_school': 'offline', 'präsenz_in_der_timoresischen_schule': 'offline',
  'اتزق_من_جدول_الحصص': 'cancelled', 'اتزق_من_الجدول': 'cancelled',
  'اتزقت_من_جدول_الحصص': 'cancelled', 'اتزقت_من_الجدول': 'cancelled',
  'was_shoved_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggeschubst_worden': 'cancelled',
  'اتدفش_من_جدول_الحصص': 'cancelled', 'اتدفش_من_الجدول': 'cancelled',
  'اتدفشت_من_جدول_الحصص': 'cancelled', 'اتدفشت_من_الجدول': 'cancelled',
  'was_nudged_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggestoßen_worden': 'cancelled',
  'ندوه_تأهيليه_مجانيه_تماما': 'exempted', 'ندوة_تأهيلية_مجانية_تماما': 'exempted',
  'محاضره_تأهيليه_مجانيه_تماما': 'exempted', 'محاضرة_تأهيلية_مجانية_تماما': 'exempted',
  'completely_free_preparatory_seminar': 'exempted', 'wholly_free_preparatory_lecture': 'exempted',
  'completely_free_preparatory_lecture': 'exempted', 'wholly_free_preparatory_seminar': 'exempted',
  'völlig_kostenloses_vorbereitungsseminar': 'exempted', 'gänzlich_kostenlose_vorbereitungsvorlesung': 'exempted',
  'عوائد_بيع_روايات_الإثاره': 'income', 'عوائد_بيع_روايات_الإثارة': 'income',
  'thriller_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_thrillerromanen': 'income',
  'einnahmen_aus_verkauf_von_thriller_romanen': 'income', 'تكاليف_شراء_الدانتيل': 'expense',
  'lace_purchase_costs': 'expense', 'ausgaben_für_spitzenanschaffung': 'expense',
  'كل_مائه_وثمانيه_عشر_شهر': 'every_118_months', 'كل_مائة_وثمانية_عشر_شهر': 'every_118_months',
  'كل_مائه_وثماني_عشر_شهر': 'every_118_months', 'كل_مائة_وثماني_عشر_شهر': 'every_118_months',
  'كل_مائه_وتمنتاشر_شهر': 'every_118_months', 'كل_مائة_وتمنتاشر_شهر': 'every_118_months',
  'every_one_hundred_eighteen_months': 'every_118_months', 'alle_einhundertachtzehn_monate': 'every_118_months',
  'كل_مائه_وسبعه_عشر_يوم': 'every_117_days', 'كل_مائة_وسبعة_عشر_يوم': 'every_117_days',
  'كل_مائه_وسبع_عشر_يوم': 'every_117_days', 'كل_مائة_وسبع_عشر_يوم': 'every_117_days',
  'كل_مائه_وسبعتاشر_يوم': 'every_117_days', 'كل_مائة_وسبعتاشر_يوم': 'every_117_days',
  'every_one_hundred_seventeen_days': 'every_117_days', 'alle_einhundertsiebzehn_tage': 'every_117_days',
  'كل_ثلاثه_وخمسين_سنه_وست_شهور': 'every_642_months', 'كل_ثلاثة_وخمسين_سنة_وست_شهور': 'every_642_months',
  'كل_تلاته_وخمسين_سنه_وست_شهور': 'every_642_months', 'كل_تلاتة_وخمسين_سنة_وست_شهور': 'every_642_months',
  'every_fifty_three_years_and_six_months': 'every_642_months', 'alle_dreiundfünfzig_jahre_und_sechs_monate': 'every_642_months',
};
// R126: قبضت مبلغ المؤتمر/الملتقى التربوي كاملا
// re-billed, لسه فلوس الحصة ما اتبهرليش/ما اتقزحليش
// خالص owing, دفع سبعة وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية المؤتمر/الملتقى التربوي present,
// ما حضرش المؤتمر/الملتقى التربوي النهاردة خالص absent,
// درس لايف عبر أوديسي online, وجاهية في مقر المدرسة
// البنغلاديشية/الباكستانية offline, اتجرجر/اتسحل من جدول
// الحصص cancelled, مؤتمر/ملتقى تربوي مجاني تماما
// exempt, عوائد بيع روايات الخيال العلمي/تكاليف شراء
// الكباسين finance categories, كل مائة وسبعة عشر شهر/مائة
// وستة عشر يوم/اثنين وخمسين سنة وست شهور frequencies.
const R126_TOK: Record<string, string> = {
  'قبضت_مبلغ_المؤتمر_التربوي_كاملا': 'paid', 'استلمت_مبلغ_المؤتمر_التربوي_كاملا': 'paid',
  'قبضت_مبلغ_الملتقى_التربوي_كاملا': 'paid', 'استلمت_مبلغ_الملتقى_التربوي_كاملا': 'paid',
  'قبضت_مبلغ_الملتقي_التربوي_كاملا': 'paid', 'استلمت_مبلغ_الملتقي_التربوي_كاملا': 'paid',
  'collected_the_educational_conference_amount_fully': 'paid', 'collected_the_educational_conference_amount_completely': 'paid',
  'collected_the_educational_forum_amount_fully': 'paid', 'collected_the_educational_forum_amount_completely': 'paid',
  'received_the_educational_conference_amount_fully': 'paid', 'received_the_educational_conference_amount_completely': 'paid',
  'received_the_educational_forum_amount_fully': 'paid', 'received_the_educational_forum_amount_completely': 'paid',
  'bildungskonferenzbeitrag_vollständig_bekommen': 'paid', 'bildungstreffenbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصة_ما_اتبهرليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتبهرليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتقزحليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتقزحليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتبهرليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتقزحليش_خالص': 'not_paid',
  'session_money_has_still_not_dazzled_for_me_at_all': 'not_paid', 'session_money_has_still_not_iridesced_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_dazzled_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_iridesced_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeblendet_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeschillert_worden': 'not_paid',
  'دفع_سبعه_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_سبعة_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_seventh_of_the_lesson_price': 'partial', 'nur_ein_siebenundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_المؤتمر_التربوي': 'present', 'حضر_من_لحظة_بداية_المؤتمر_التربوي': 'present',
  'حضر_من_لحظه_بدايه_الملتقي_التربوي': 'present', 'حضر_من_لحظة_بداية_الملتقى_التربوي': 'present',
  'حضر_بدايه_المؤتمر_التربوي': 'present', 'حضر_بداية_المؤتمر_التربوي': 'present',
  'حضر_بدايه_الملتقي_التربوي': 'present', 'حضر_بداية_الملتقى_التربوي': 'present',
  'present_from_the_moment_the_educational_conference_started': 'present', 'present_from_the_moment_the_educational_forum_started': 'present',
  'ab_dem_moment_des_bildungskonferenzstarts_anwesend': 'present', 'ab_dem_moment_des_bildungstreffenstarts_anwesend': 'present',
  'ما_حضرش_المؤتمر_التربوي_النهاردة_خالص': 'absent', 'ما_حضرش_المؤتمر_التربوي_النهارده_خالص': 'absent',
  'ما_حضرش_الملتقي_التربوي_النهارده_خالص': 'absent', 'ما_حضرش_الملتقى_التربوي_النهاردة_خالص': 'absent',
  'did_not_attend_the_educational_conference_at_all_today': 'absent', 'did_not_attend_the_educational_forum_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_bildungskonferenz': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_bildungstreffen': 'absent',
  'درس_لايف_عبر_أوديسي': 'online', 'حصة_لايف_عبر_أوديسي': 'online',
  'حصه_لايف_عبر_أوديسي': 'online', 'درس_مباشر_عبر_أوديسي': 'online',
  'درس_لايف_علي_أوديسي': 'online', 'درس_لايف_على_أوديسي': 'online',
  'live_lesson_via_odysee': 'online', 'online_lesson_via_odysee_app': 'online',
  'live_lesson_via_odysee_app': 'online', 'online_lesson_via_odysee': 'online',
  'live_stunde_über_odysee': 'online', 'online_stunde_über_odysee_app': 'online',
  'live_stunde_über_odysee_app': 'online', 'online_stunde_über_odysee': 'online',
  'وجاهيه_في_مقر_المدرسه_البنغلاديشيه': 'offline', 'وجاهية_في_مقر_المدرسة_البنغلاديشية': 'offline',
  'حضوري_في_مقر_المدرسه_البنغلاديشيه': 'offline', 'حضوري_في_مقر_المدرسة_البنغلاديشية': 'offline',
  'face_to_face_at_the_bangladeshi_school': 'offline', 'präsenz_in_der_bangladeschischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الباكستانيه': 'offline', 'وجاهية_في_مقر_المدرسة_الباكستانية': 'offline',
  'حضوري_في_مقر_المدرسه_الباكستانيه': 'offline', 'حضوري_في_مقر_المدرسة_الباكستانية': 'offline',
  'face_to_face_at_the_pakistani_school': 'offline', 'präsenz_in_der_pakistanischen_schule': 'offline',
  'اتجرجر_من_جدول_الحصص': 'cancelled', 'اتجرجر_من_الجدول': 'cancelled',
  'was_dragged_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggezerrt_worden': 'cancelled',
  'اتجرجرت_من_جدول_الحصص': 'cancelled', 'اتجرجرت_من_الجدول': 'cancelled',
  'اتسحل_من_جدول_الحصص': 'cancelled', 'اتسحل_من_الجدول': 'cancelled',
  'was_hauled_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggeschleift_worden': 'cancelled',
  'اتسحلت_من_جدول_الحصص': 'cancelled', 'اتسحلت_من_الجدول': 'cancelled',
  'مؤتمر_تربوي_مجاني_تماما': 'exempted', 'ملتقى_تربوي_مجاني_تماما': 'exempted',
  'ملتقي_تربوي_مجاني_تماما': 'exempted',
  'completely_free_educational_conference': 'exempted', 'wholly_free_educational_forum': 'exempted',
  'completely_free_educational_forum': 'exempted', 'wholly_free_educational_conference': 'exempted',
  'völlig_kostenlose_bildungskonferenz': 'exempted', 'gänzlich_kostenloses_bildungstreffen': 'exempted',
  'عوائد_بيع_روايات_الخيال_العلمي': 'income',
  'science_fiction_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_science_fiction_romanen': 'income',
  'einnahmen_aus_verkauf_von_science-fiction-romanen': 'income',
  'تكاليف_شراء_الكباسين': 'expense', 'snap_fastener_purchase_costs': 'expense',
  'ausgaben_für_druckknopfanschaffung': 'expense',
  'كل_مائه_وسبعه_عشر_شهر': 'every_117_months', 'كل_مائة_وسبعة_عشر_شهر': 'every_117_months',
  'كل_مائه_وسبع_عشر_شهر': 'every_117_months', 'كل_مائة_وسبع_عشر_شهر': 'every_117_months',
  'كل_مائه_وسبعتاشر_شهر': 'every_117_months', 'every_one_hundred_seventeen_months': 'every_117_months',
  'alle_einhundertsiebzehn_monate': 'every_117_months', 'كل_مائه_وسته_عشر_يوم': 'every_116_days',
  'كل_مائة_وستة_عشر_يوم': 'every_116_days', 'كل_مائة_وست_عشر_يوم': 'every_116_days',
  'كل_مائه_وست_عشر_يوم': 'every_116_days', 'كل_مائه_وستاشر_يوم': 'every_116_days',
  'every_one_hundred_sixteen_days': 'every_116_days', 'alle_einhundertsechzehn_tage': 'every_116_days',
  'كل_اثنين_وخمسين_سنه_وست_شهور': 'every_630_months', 'كل_اثنين_وخمسين_سنة_وست_شهور': 'every_630_months',
  'كل_اتنين_وخمسين_سنه_وست_شهور': 'every_630_months', 'كل_اتنين_وخمسين_سنة_وست_شهور': 'every_630_months',
  'every_fifty_two_years_and_six_months': 'every_630_months',
  'alle_zweiundfünfzig_jahre_und_sechs_monate': 'every_630_months',
};
// R125: قبضت مبلغ التجمع/اللقاء التوجيهي كاملا
// re-billed, لسه فلوس الحصة ما اتبرقليش/ما اتشعشعليش
// خالص owing, دفع ستة وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التوجيهي present,
// ما حضرش التجمع/اللقاء التوجيهي النهاردة خالص absent,
// درس لايف عبر بيتشوت online, وجاهية في مقر المدرسة
// الموريشيوسية/السيشيلية offline, اتطوح/اتخطف من جدول
// الحصص cancelled, تجمع/لقاء توجيهي مجاني تماما
// exempt, عوائد بيع الروايات الرعبية/تكاليف شراء
// البطانات finance categories, كل مائة وستة عشر شهر/مائة
// وخمسة عشر يوم/واحد وخمسين سنة وست شهور frequencies.
const R125_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التوجيهي_كاملا': 'paid', 'استلمت_مبلغ_التجمع_التوجيهي_كاملا': 'paid',
  'قبضت_مبلغ_اللقاء_التوجيهي_كاملا': 'paid', 'استلمت_مبلغ_اللقاء_التوجيهي_كاملا': 'paid',
  'collected_the_guidance_assembly_amount_fully': 'paid', 'collected_the_guidance_assembly_amount_completely': 'paid',
  'collected_the_guidance_meeting_amount_fully': 'paid', 'collected_the_guidance_meeting_amount_completely': 'paid',
  'received_the_guidance_assembly_amount_fully': 'paid', 'received_the_guidance_assembly_amount_completely': 'paid',
  'received_the_guidance_meeting_amount_fully': 'paid', 'received_the_guidance_meeting_amount_completely': 'paid',
  'orientierungsversammlungbeitrag_vollständig_bekommen': 'paid', 'orientierungsbegegnungsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصة_ما_اتبرقليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتبرقليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتشعشعليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتشعشعليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتبرقليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتشعشعليش_خالص': 'not_paid',
  'session_money_has_still_not_twinkled_for_me_at_all': 'not_paid', 'session_money_has_still_not_glinted_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_twinkled_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_glinted_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeschimmert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeglänzt_worden': 'not_paid',
  'دفع_سته_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_ستة_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_sixth_of_the_lesson_price': 'partial', 'nur_ein_sechsundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_التجمع_التوجيهي': 'present', 'حضر_من_لحظة_بداية_التجمع_التوجيهي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التوجيهي': 'present', 'حضر_من_لحظة_بداية_اللقاء_التوجيهي': 'present',
  'حضر_بدايه_التجمع_التوجيهي': 'present', 'حضر_بداية_التجمع_التوجيهي': 'present',
  'حضر_بدايه_اللقاء_التوجيهي': 'present', 'حضر_بداية_اللقاء_التوجيهي': 'present',
  'present_from_the_moment_the_guidance_assembly_started': 'present', 'present_from_the_moment_the_guidance_meeting_started': 'present',
  'ab_dem_moment_des_orientierungsversammlungsstarts_anwesend': 'present', 'ab_dem_moment_des_orientierungsbegegnungsstarts_anwesend': 'present',
  'ما_حضرش_التجمع_التوجيهي_النهاردة_خالص': 'absent', 'ما_حضرش_التجمع_التوجيهي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التوجيهي_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_التوجيهي_النهاردة_خالص': 'absent',
  'did_not_attend_the_guidance_assembly_at_all_today': 'absent', 'did_not_attend_the_guidance_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_orientierungsversammlung': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_orientierungsbegegnung': 'absent',
  'درس_لايف_عبر_بيتشوت': 'online', 'حصة_لايف_عبر_بيتشوت': 'online',
  'حصه_لايف_عبر_بيتشوت': 'online', 'درس_مباشر_عبر_بيتشوت': 'online',
  'درس_لايف_علي_بيتشوت': 'online', 'درس_لايف_على_بيتشوت': 'online',
  'live_lesson_via_bitchute': 'online', 'online_lesson_via_bitchute_app': 'online',
  'live_lesson_via_bitchute_app': 'online', 'online_lesson_via_bitchute': 'online',
  'live_stunde_über_bitchute': 'online', 'online_stunde_über_bitchute_app': 'online',
  'live_stunde_über_bitchute_app': 'online', 'online_stunde_über_bitchute': 'online',
  'وجاهيه_في_مقر_المدرسه_الموريشيوسيه': 'offline', 'وجاهية_في_مقر_المدرسة_الموريشيوسية': 'offline',
  'حضوري_في_مقر_المدرسه_الموريشيوسيه': 'offline', 'حضوري_في_مقر_المدرسة_الموريشيوسية': 'offline',
  'face_to_face_at_the_mauritian_school': 'offline', 'präsenz_in_der_mauritischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_السيشيليه': 'offline', 'وجاهية_في_مقر_المدرسة_السيشيلية': 'offline',
  'حضوري_في_مقر_المدرسه_السيشيليه': 'offline', 'حضوري_في_مقر_المدرسة_السيشيلية': 'offline',
  'face_to_face_at_the_seychellois_school': 'offline', 'präsenz_in_der_seychellischen_schule': 'offline',
  'اتطوح_من_جدول_الحصص': 'cancelled', 'اتطوح_من_الجدول': 'cancelled',
  'was_swung_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggeschossen_worden': 'cancelled',
  'اتطوحت_من_جدول_الحصص': 'cancelled', 'اتطوحت_من_الجدول': 'cancelled',
  'اتخطف_من_جدول_الحصص': 'cancelled', 'اتخطف_من_الجدول': 'cancelled',
  'was_grabbed_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggepfeffert_worden': 'cancelled',
  'اتخطفت_من_جدول_الحصص': 'cancelled', 'اتخطفت_من_الجدول': 'cancelled',
  'تجمع_توجيهي_مجاني_تماما': 'exempted', 'لقاء_توجيهي_مجاني_تماما': 'exempted',
  'completely_free_guidance_assembly': 'exempted', 'wholly_free_guidance_meeting': 'exempted',
  'completely_free_guidance_meeting': 'exempted', 'wholly_free_guidance_assembly': 'exempted',
  'völlig_kostenlose_orientierungsversammlung': 'exempted', 'gänzlich_kostenlose_orientierungsbegegnung': 'exempted',
  'عوائد_بيع_الروايات_الرعبية': 'income', 'عوائد_بيع_الروايات_الرعبيه': 'income',
  'horror_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_horrorromanen': 'income',
  'تكاليف_شراء_البطانات': 'expense', 'lining_purchase_costs': 'expense',
  'ausgaben_für_futterstoffanschaffung': 'expense',
  'كل_مائه_وسته_عشر_شهر': 'every_116_months', 'كل_مائة_وستة_عشر_شهر': 'every_116_months',
  'كل_مائه_وست_عشر_شهر': 'every_116_months', 'كل_مائة_وست_عشر_شهر': 'every_116_months',
  'كل_مائه_وستاشر_شهر': 'every_116_months', 'every_one_hundred_sixteen_months': 'every_116_months',
  'alle_einhundertsechzehn_monate': 'every_116_months', 'كل_مائه_وخمسه_عشر_يوم': 'every_115_days',
  'كل_مائة_وخمسة_عشر_يوم': 'every_115_days', 'كل_مائة_وخمس_عشر_يوم': 'every_115_days',
  'كل_مائه_وخمس_عشر_يوم': 'every_115_days', 'كل_مائه_وخمستاشر_يوم': 'every_115_days',
  'every_one_hundred_fifteen_days': 'every_115_days', 'alle_einhundertfünfzehn_tage': 'every_115_days',
  'كل_واحد_وخمسين_سنه_وست_شهور': 'every_618_months', 'كل_واحد_وخمسين_سنة_وست_شهور': 'every_618_months',
  'every_fifty_one_years_and_six_months': 'every_618_months',
  'alle_einundfünfzig_jahre_und_sechs_monate': 'every_618_months',
};
// R124: قبضت مبلغ الملتقى/المنتدى الإرشادي كاملا
// re-billed, لسه فلوس الحصة ما اتنورليش/ما اتضويليش
// خالص owing, دفع خمسة وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية الملتقى/المنتدى الإرشادي present,
// ما حضرش الملتقى/المنتدى الإرشادي النهاردة خالص absent,
// درس لايف عبر رامبل online, وجاهية في مقر المدرسة
// التايلاندية/السنغافورية offline, اتحدف/اترمى من جدول
// الحصص cancelled, ملتقى/منتدى إرشادي مجاني تماما
// exempt, عوائد بيع الروايات المغامراتية/تكاليف شراء
// السوست finance categories, كل مائة وخمسة عشر شهر/مائة
// وأربعة عشر يوم/خمسين سنة وست شهور frequencies.
const R124_TOK: Record<string, string> = {
  'قبضت_مبلغ_الملتقى_الإرشادي_كاملا': 'paid', 'قبضت_مبلغ_الملتقي_الإرشادي_كاملا': 'paid',
  'استلمت_مبلغ_الملتقي_الإرشادي_كاملا': 'paid', 'استلمت_مبلغ_الملتقى_الإرشادي_كاملا': 'paid',
  'قبضت_مبلغ_المنتدى_الإرشادي_كاملا': 'paid', 'قبضت_مبلغ_المنتدي_الإرشادي_كاملا': 'paid',
  'استلمت_مبلغ_المنتدي_الإرشادي_كاملا': 'paid', 'استلمت_مبلغ_المنتدى_الإرشادي_كاملا': 'paid',
  'collected_the_guidance_gathering_amount_fully': 'paid', 'collected_the_guidance_gathering_amount_completely': 'paid',
  'collected_the_guidance_forum_amount_fully': 'paid', 'collected_the_guidance_forum_amount_completely': 'paid',
  'received_the_guidance_gathering_amount_fully': 'paid', 'received_the_guidance_gathering_amount_completely': 'paid',
  'received_the_guidance_forum_amount_fully': 'paid', 'received_the_guidance_forum_amount_completely': 'paid',
  'orientierungstreffenbeitrag_vollständig_bekommen': 'paid', 'orientierungsforumbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصة_ما_اتنورليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتنورليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتضويليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتضويليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتنورليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتضويليش_خالص': 'not_paid',
  'session_money_has_still_not_glistened_for_me_at_all': 'not_paid', 'session_money_has_still_not_glimmered_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_glistened_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_glimmered_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeflackert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeblinkt_worden': 'not_paid',
  'دفع_خمسه_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_خمسة_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_fifth_of_the_lesson_price': 'partial', 'nur_ein_fünfundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الملتقي_الإرشادي': 'present', 'حضر_من_لحظة_بداية_الملتقى_الإرشادي': 'present',
  'حضر_من_لحظه_بدايه_المنتدي_الإرشادي': 'present', 'حضر_من_لحظة_بداية_المنتدى_الإرشادي': 'present',
  'حضر_بدايه_الملتقي_الإرشادي': 'present', 'حضر_بداية_الملتقى_الإرشادي': 'present',
  'حضر_بدايه_المنتدي_الإرشادي': 'present', 'حضر_بداية_المنتدى_الإرشادي': 'present',
  'present_from_the_moment_the_guidance_gathering_started': 'present', 'present_from_the_moment_the_guidance_forum_started': 'present',
  'ab_dem_moment_des_orientierungstreffenstarts_anwesend': 'present', 'ab_dem_moment_des_orientierungsforumstarts_anwesend': 'present',
  'ما_حضرش_الملتقى_الإرشادي_النهاردة_خالص': 'absent', 'ما_حضرش_الملتقي_الإرشادي_النهارده_خالص': 'absent',
  'ما_حضرش_المنتدي_الإرشادي_النهارده_خالص': 'absent', 'ما_حضرش_المنتدى_الإرشادي_النهاردة_خالص': 'absent',
  'did_not_attend_the_guidance_gathering_at_all_today': 'absent', 'did_not_attend_the_guidance_forum_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_orientierungstreffen': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_orientierungsforum': 'absent',
  'درس_لايف_عبر_رامبل': 'online', 'حصة_لايف_عبر_رامبل': 'online',
  'حصه_لايف_عبر_رامبل': 'online', 'درس_مباشر_عبر_رامبل': 'online',
  'درس_لايف_علي_رامبل': 'online', 'درس_لايف_على_رامبل': 'online',
  'live_lesson_via_rumble': 'online', 'online_lesson_via_rumble_app': 'online',
  'live_lesson_via_rumble_app': 'online', 'online_lesson_via_rumble': 'online',
  'live_stunde_über_rumble': 'online', 'online_stunde_über_rumble_app': 'online',
  'live_stunde_über_rumble_app': 'online', 'online_stunde_über_rumble': 'online',
  'وجاهيه_في_مقر_المدرسه_التايلانديه': 'offline', 'وجاهية_في_مقر_المدرسة_التايلاندية': 'offline',
  'حضوري_في_مقر_المدرسه_التايلانديه': 'offline', 'حضوري_في_مقر_المدرسة_التايلاندية': 'offline',
  'face_to_face_at_the_thai_school': 'offline', 'präsenz_in_der_thailändischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_السنغافوريه': 'offline', 'وجاهية_في_مقر_المدرسة_السنغافورية': 'offline',
  'حضوري_في_مقر_المدرسه_السنغافوريه': 'offline', 'حضوري_في_مقر_المدرسة_السنغافورية': 'offline',
  'face_to_face_at_the_singaporean_school': 'offline', 'präsenz_in_der_singapurischen_schule': 'offline',
  'اتحدف_من_جدول_الحصص': 'cancelled', 'اتحدف_من_الجدول': 'cancelled',
  'was_tossed_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggefeuert_worden': 'cancelled',
  'اتحدفت_من_جدول_الحصص': 'cancelled', 'اتحدفت_من_الجدول': 'cancelled',
  'اترمي_من_جدول_الحصص': 'cancelled', 'اترمى_من_جدول_الحصص': 'cancelled',
  'اترمي_من_الجدول': 'cancelled', 'اترمى_من_الجدول': 'cancelled',
  'was_thrown_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_wegkatapultiert_worden': 'cancelled',
  'اترمت_من_جدول_الحصص': 'cancelled', 'اترمت_من_الجدول': 'cancelled',
  'ملتقي_إرشادي_مجاني_تماما': 'exempted', 'ملتقى_إرشادي_مجاني_تماما': 'exempted',
  'منتدي_إرشادي_مجاني_تماما': 'exempted', 'منتدى_إرشادي_مجاني_تماما': 'exempted',
  'completely_free_guidance_gathering': 'exempted', 'wholly_free_guidance_forum': 'exempted',
  'completely_free_guidance_forum': 'exempted', 'wholly_free_guidance_gathering': 'exempted',
  'völlig_kostenloses_orientierungstreffen': 'exempted', 'gänzlich_kostenloses_orientierungsforum': 'exempted',
  'عوائد_بيع_الروايات_المغامراتية': 'income', 'عوائد_بيع_الروايات_المغامراتيه': 'income',
  'adventure_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_abenteuerromanen': 'income',
  'تكاليف_شراء_السوست': 'expense', 'zipper_purchase_costs': 'expense',
  'ausgaben_für_reißverschlussanschaffung': 'expense',
  'كل_مائه_وخمسه_عشر_شهر': 'every_115_months', 'كل_مائة_وخمسة_عشر_شهر': 'every_115_months',
  'كل_مائه_وخمس_عشر_شهر': 'every_115_months', 'كل_مائة_وخمس_عشر_شهر': 'every_115_months',
  'كل_مائه_وخمستاشر_شهر': 'every_115_months', 'every_one_hundred_fifteen_months': 'every_115_months',
  'alle_einhundertfünfzehn_monate': 'every_115_months', 'كل_مائه_وأربعه_عشر_يوم': 'every_114_days',
  'كل_مائة_وأربعة_عشر_يوم': 'every_114_days', 'كل_مائة_وأربع_عشر_يوم': 'every_114_days',
  'كل_مائه_وأربع_عشر_يوم': 'every_114_days', 'كل_مائه_واربعتاشر_يوم': 'every_114_days',
  'every_one_hundred_fourteen_days': 'every_114_days', 'alle_einhundertvierzehn_tage': 'every_114_days',
  'كل_خمسين_سنه_وست_شهور': 'every_606_months', 'كل_خمسين_سنة_وست_شهور': 'every_606_months',
  'every_fifty_years_and_six_months': 'every_606_months',
  'alle_fünfzig_jahre_und_sechs_monate': 'every_606_months',
};
// R123: قبضت مبلغ الندوة/المحاضرة الإرشادية كاملا
// re-billed, لسه فلوس الحصة ما اتوهجليش/ما اتلمعليش
// خالص owing, دفع أربعة وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية الندوة/المحاضرة الإرشادية present,
// ما حضرش الندوة/المحاضرة الإرشادية النهاردة خالص absent,
// درس لايف عبر لوم online, وجاهية في مقر المدرسة
// الإندونيسية/الماليزية offline, اتشقلب/اتنطط من جدول
// الحصص cancelled, جلسة/محاضرة إرشادية مجانية تماما
// exempt, عوائد بيع الروايات الكوميدية/تكاليف شراء
// الأقمشة finance categories, كل مائة وأربعة عشر شهر/مائة
// وثلاثة عشر يوم/تسعة وأربعين سنة وست شهور frequencies.
const R123_TOK: Record<string, string> = {
  'قبضت_مبلغ_الندوه_الإرشاديه_كاملا': 'paid', 'قبضت_مبلغ_الندوة_الإرشادية_كاملا': 'paid',
  'استلمت_مبلغ_الندوة_الإرشادية_كاملا': 'paid', 'استلمت_مبلغ_الندوه_الإرشاديه_كاملا': 'paid',
  'قبضت_مبلغ_المحاضرة_الإرشادية_كاملا': 'paid', 'قبضت_مبلغ_المحاضره_الإرشاديه_كاملا': 'paid',
  'استلمت_مبلغ_المحاضره_الإرشاديه_كاملا': 'paid', 'استلمت_مبلغ_المحاضرة_الإرشادية_كاملا': 'paid',
  'collected_the_guidance_symposium_amount_fully': 'paid', 'collected_the_guidance_symposium_amount_completely': 'paid',
  'collected_the_guidance_lecture_amount_fully': 'paid', 'collected_the_guidance_lecture_amount_completely': 'paid',
  'received_the_guidance_symposium_amount_fully': 'paid', 'received_the_guidance_symposium_amount_completely': 'paid',
  'received_the_guidance_lecture_amount_fully': 'paid', 'received_the_guidance_lecture_amount_completely': 'paid',
  'orientierungssymposiumbeitrag_vollständig_bekommen': 'paid', 'orientierender_vorlesungsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصة_ما_اتوهجليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتوهجليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتلمعليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتلمعليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتوهجليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتلمعليش_خالص': 'not_paid',
  'session_money_has_still_not_gleamed_for_me_at_all': 'not_paid', 'session_money_has_still_not_shimmered_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_gleamed_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_shimmered_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeblitzt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeglimmt_worden': 'not_paid',
  'دفع_أربعه_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_أربعة_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_fourth_of_the_lesson_price': 'partial', 'nur_ein_vierundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الندوه_الإرشاديه': 'present', 'حضر_من_لحظة_بداية_الندوة_الإرشادية': 'present',
  'حضر_من_لحظه_بدايه_المحاضره_الإرشاديه': 'present', 'حضر_من_لحظة_بداية_المحاضرة_الإرشادية': 'present',
  'حضر_بدايه_الندوه_الإرشاديه': 'present', 'حضر_بداية_الندوة_الإرشادية': 'present',
  'حضر_بدايه_المحاضره_الإرشاديه': 'present', 'حضر_بداية_المحاضرة_الإرشادية': 'present',
  'present_from_the_moment_the_guidance_symposium_started': 'present', 'present_from_the_moment_the_guidance_lecture_started': 'present',
  'ab_dem_moment_des_orientierungssymposiumstarts_anwesend': 'present', 'ab_dem_moment_des_orientierenden_vorlesungsstarts_anwesend': 'present',
  'ما_حضرش_الندوة_الإرشادية_النهاردة_خالص': 'absent', 'ما_حضرش_الندوه_الإرشاديه_النهارده_خالص': 'absent',
  'ما_حضرش_المحاضره_الإرشاديه_النهارده_خالص': 'absent', 'ما_حضرش_المحاضرة_الإرشادية_النهاردة_خالص': 'absent',
  'did_not_attend_the_guidance_symposium_at_all_today': 'absent', 'did_not_attend_the_guidance_lecture_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_orientierungssymposium': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_orientierenden_vorlesung': 'absent',
  'درس_لايف_عبر_لوم': 'online', 'حصة_لايف_عبر_لوم': 'online',
  'حصه_لايف_عبر_لوم': 'online', 'درس_مباشر_عبر_لوم': 'online',
  'درس_لايف_علي_لوم': 'online', 'درس_لايف_على_لوم': 'online',
  'live_lesson_via_loom': 'online', 'online_lesson_via_loom_app': 'online',
  'live_lesson_via_loom_app': 'online', 'online_lesson_via_loom': 'online',
  'live_stunde_über_loom': 'online', 'online_stunde_über_loom_app': 'online',
  'live_stunde_über_loom_app': 'online', 'online_stunde_über_loom': 'online',
  'وجاهيه_في_مقر_المدرسه_الإندونيسيه': 'offline', 'وجاهية_في_مقر_المدرسة_الإندونيسية': 'offline',
  'حضوري_في_مقر_المدرسه_الإندونيسيه': 'offline', 'حضوري_في_مقر_المدرسة_الإندونيسية': 'offline',
  'face_to_face_at_the_indonesian_school': 'offline', 'präsenz_in_der_indonesischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الماليزيه': 'offline', 'وجاهية_في_مقر_المدرسة_الماليزية': 'offline',
  'حضوري_في_مقر_المدرسه_الماليزيه': 'offline', 'حضوري_في_مقر_المدرسة_الماليزية': 'offline',
  'face_to_face_at_the_malaysian_school': 'offline', 'präsenz_in_der_malaysischen_schule': 'offline',
  'اتشقلب_من_جدول_الحصص': 'cancelled', 'اتشقلب_من_الجدول': 'cancelled',
  'was_somersaulted_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_wegpurzelt_worden': 'cancelled',
  'اتشقلبت_من_جدول_الحصص': 'cancelled', 'اتشقلبت_من_الجدول': 'cancelled',
  'اتنطط_من_جدول_الحصص': 'cancelled', 'اتنطط_من_الجدول': 'cancelled',
  'was_bounced_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggehüpft_worden': 'cancelled',
  'اتنططت_من_جدول_الحصص': 'cancelled', 'اتنططت_من_الجدول': 'cancelled',
  'جلسة_إرشادية_مجانية_تماما': 'exempted', 'جلسه_إرشاديه_مجانيه_تماما': 'exempted',
  'محاضرة_إرشادية_مجانية_تماما': 'exempted', 'محاضره_إرشاديه_مجانيه_تماما': 'exempted',
  'completely_free_guidance_session': 'exempted', 'wholly_free_guidance_lecture': 'exempted',
  'completely_free_guidance_lecture': 'exempted', 'wholly_free_guidance_session': 'exempted',
  'völlig_kostenlose_orientierungssitzung': 'exempted', 'gänzlich_kostenlose_orientierende_vorlesung': 'exempted',
  'عوائد_بيع_الروايات_الكوميدية': 'income', 'عوائد_بيع_الروايات_الكوميديه': 'income',
  'comedy_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_komödienromanen': 'income',
  'تكاليف_شراء_الأقمشه': 'expense', 'تكاليف_شراء_الأقمشة': 'expense',
  'fabric_purchase_costs': 'expense', 'ausgaben_für_stoffanschaffung': 'expense',
  'كل_مائه_وأربعه_عشر_شهر': 'every_114_months', 'كل_مائة_وأربعة_عشر_شهر': 'every_114_months',
  'كل_مائه_وأربع_عشر_شهر': 'every_114_months', 'كل_مائة_وأربع_عشر_شهر': 'every_114_months',
  'كل_مائه_واربعتاشر_شهر': 'every_114_months', 'every_one_hundred_fourteen_months': 'every_114_months',
  'alle_einhundertvierzehn_monate': 'every_114_months', 'كل_مائه_وثلاثه_عشر_يوم': 'every_113_days',
  'كل_مائة_وثلاثة_عشر_يوم': 'every_113_days', 'كل_مائة_وثلاث_عشر_يوم': 'every_113_days',
  'كل_مائه_وثلاث_عشر_يوم': 'every_113_days', 'كل_مائه_وتلتاشر_يوم': 'every_113_days',
  'every_one_hundred_thirteen_days': 'every_113_days', 'alle_einhundertdreizehn_tage': 'every_113_days',
  'كل_تسعه_وأربعين_سنه_وست_شهور': 'every_594_months', 'كل_تسعة_وأربعين_سنة_وست_شهور': 'every_594_months',
  'كل_تسعه_واربعين_سنه_وست_شهور': 'every_594_months', 'every_forty_nine_years_and_six_months': 'every_594_months',
  'alle_neunundvierzig_jahre_und_sechs_monate': 'every_594_months',
};
// R122: قبضت مبلغ التجمع/اللقاء الوعظي كاملا
// re-billed, لسه فلوس الحصة ما اتسطعليش/ما اتشعليش
// خالص owing, دفع تلاتة وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء الوعظي present,
// ما حضرش التجمع/اللقاء الوعظي النهاردة خالص absent,
// درس لايف عبر واوزا online, وجاهية في مقر المدرسة
// الفيتنامية/الفلبينية offline, اتزحلق/اتدحرج من جدول
// الحصص cancelled, تجمع/لقاء وعظي مجاني تماما
// exempt, عوائد بيع الروايات الدرامية/تكاليف شراء
// الإبر finance categories, كل مائة وثلاثة عشر شهر/مائة
// واثني عشر يوم/ثمانية وأربعين سنة وست شهور frequencies.
const R122_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الوعظي_كاملا': 'paid', 'استلمت_مبلغ_التجمع_الوعظي_كاملا': 'paid',
  'قبضت_مبلغ_اللقاء_الوعظي_كاملا': 'paid', 'استلمت_مبلغ_اللقاء_الوعظي_كاملا': 'paid',
  'collected_the_homiletic_assembly_amount_fully': 'paid', 'collected_the_homiletic_assembly_amount_completely': 'paid',
  'collected_the_homiletic_meeting_amount_fully': 'paid', 'collected_the_homiletic_meeting_amount_completely': 'paid',
  'received_the_homiletic_assembly_amount_fully': 'paid', 'received_the_homiletic_assembly_amount_completely': 'paid',
  'received_the_homiletic_meeting_amount_fully': 'paid', 'received_the_homiletic_meeting_amount_completely': 'paid',
  'homiletikversammlungbeitrag_vollständig_bekommen': 'paid', 'homiletischer_begegnungsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتسطعليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتسطعليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتشعليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتشعليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتسطعليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتشعليش_خالص': 'not_paid',
  'session_money_has_still_not_shone_for_me_at_all': 'not_paid', 'session_money_has_still_not_beamed_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_shone_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_beamed_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeglänzt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeglüht_worden': 'not_paid',
  'دفع_تلاته_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_تلاتة_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_third_of_the_lesson_price': 'partial', 'nur_ein_dreiundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_التجمع_الوعظي': 'present', 'حضر_من_لحظة_بداية_التجمع_الوعظي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الوعظي': 'present', 'حضر_من_لحظة_بداية_اللقاء_الوعظي': 'present',
  'حضر_بدايه_التجمع_الوعظي': 'present', 'حضر_بدايه_اللقاء_الوعظي': 'present',
  'present_from_the_moment_the_homiletic_assembly_started': 'present', 'present_from_the_moment_the_homiletic_meeting_started': 'present',
  'ab_dem_moment_des_homiletischen_versammlungsstarts_anwesend': 'present', 'ab_dem_moment_des_homiletischen_begegnungsstarts_anwesend': 'present',
  'ما_حضرش_التجمع_الوعظي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الوعظي_النهاردة_خالص': 'absent',
  'ما_حضرش_اللقاء_الوعظي_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_الوعظي_النهاردة_خالص': 'absent',
  'did_not_attend_the_homiletic_assembly_at_all_today': 'absent', 'did_not_attend_the_homiletic_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_homiletischen_versammlung': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_homiletischen_begegnung': 'absent',
  'درس_لايف_عبر_واوزا': 'online', 'حصه_لايف_عبر_واوزا': 'online',
  'حصة_لايف_عبر_واوزا': 'online', 'درس_مباشر_عبر_واوزا': 'online',
  'درس_لايف_علي_واوزا': 'online', 'درس_لايف_على_واوزا': 'online',
  'live_lesson_via_wowza': 'online', 'online_lesson_via_wowza_app': 'online',
  'live_lesson_via_wowza_app': 'online', 'online_lesson_via_wowza': 'online',
  'live_stunde_über_wowza': 'online', 'online_stunde_über_wowza_app': 'online',
  'live_stunde_über_wowza_app': 'online', 'online_stunde_über_wowza': 'online',
  'وجاهيه_في_مقر_المدرسه_الفيتناميه': 'offline', 'وجاهية_في_مقر_المدرسة_الفيتنامية': 'offline',
  'حضوري_في_مقر_المدرسه_الفيتناميه': 'offline', 'حضوري_في_مقر_المدرسة_الفيتنامية': 'offline',
  'face_to_face_at_the_vietnamese_school': 'offline', 'präsenz_in_der_vietnamesischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الفلبينيه': 'offline', 'وجاهية_في_مقر_المدرسة_الفلبينية': 'offline',
  'حضوري_في_مقر_المدرسه_الفلبينيه': 'offline', 'حضوري_في_مقر_المدرسة_الفلبينية': 'offline',
  'face_to_face_at_the_filipino_school': 'offline', 'präsenz_in_der_filipinischen_schule': 'offline',
  'اتزحلق_من_جدول_الحصص': 'cancelled', 'اتزحلق_من_الجدول': 'cancelled',
  'was_slid_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggerutscht_worden': 'cancelled',
  'اتزحلقت_من_جدول_الحصص': 'cancelled', 'اتزحلقت_من_الجدول': 'cancelled',
  'اتدحرج_من_جدول_الحصص': 'cancelled', 'اتدحرج_من_الجدول': 'cancelled',
  'was_rolled_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggerollt_worden': 'cancelled',
  'اتدحرجت_من_جدول_الحصص': 'cancelled', 'اتدحرجت_من_الجدول': 'cancelled',
  'تجمع_وعظي_مجاني_تماما': 'exempted', 'لقاء_وعظي_مجاني_تماما': 'exempted',
  'completely_free_homiletic_assembly': 'exempted', 'wholly_free_homiletic_meeting': 'exempted',
  'completely_free_homiletic_meeting': 'exempted', 'wholly_free_homiletic_assembly': 'exempted',
  'völlig_kostenlose_homiletikversammlung': 'exempted', 'gänzlich_kostenlose_homiletische_begegnung': 'exempted',
  'عوائد_بيع_الروايات_الدراميه': 'income', 'عوائد_بيع_الروايات_الدرامية': 'income',
  'drama_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_dramaromanen': 'income',
  'تكاليف_شراء_الإبر': 'expense', 'تكاليف_شراء_الابر': 'expense',
  'needle_purchase_costs': 'expense', 'ausgaben_für_nadelanschaffung': 'expense',
  'كل_مائه_وثلاثه_عشر_شهر': 'every_113_months', 'كل_مائة_وثلاثة_عشر_شهر': 'every_113_months',
  'كل_مائة_وثلاث_عشر_شهر': 'every_113_months', 'كل_مائه_وتلتاشر_شهر': 'every_113_months',
  'every_one_hundred_thirteen_months': 'every_113_months', 'alle_einhundertdreizehn_monate': 'every_113_months',
  'كل_مائه_واثني_عشر_يوم': 'every_112_days', 'كل_مائة_واثني_عشر_يوم': 'every_112_days',
  'كل_مائة_واثنا_عشر_يوم': 'every_112_days', 'كل_مائه_واتناشر_يوم': 'every_112_days',
  'every_one_hundred_twelve_days': 'every_112_days', 'alle_einhundertzwölf_tage': 'every_112_days',
  'كل_ثمانيه_وأربعين_سنه_وست_شهور': 'every_582_months', 'كل_ثمانية_وأربعين_سنة_وست_شهور': 'every_582_months',
  'كل_ثمانيه_واربعين_سنه_وست_شهور': 'every_582_months', 'every_forty_eight_years_and_six_months': 'every_582_months',
  'alle_achtundvierzig_jahre_und_sechs_monate': 'every_582_months',
};
// R121: قبضت مبلغ الحلقة/المجلس الوعظي كاملا
// re-billed, لسه فلوس الحصة ما اتشعشعتليش/ما اتومضتليش
// خالص owing, دفع اتنين وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية المنتدى/الحلقة الوعظية present,
// ما حضرش المنتدى/الحلقة الوعظية النهاردة خالص absent,
// درس لايف عبر كالتورا online, وجاهية في مقر المدرسة
// اللاوسية/الميانمارية offline, اتنطر/اتقذف من جدول
// الحصص cancelled, حلقة/مجلس وعظي مجاني تماما
// exempt, عوائد بيع الروايات الفانتازية/تكاليف شراء
// الدبابيس finance categories, كل مائة واثني عشر شهر/مائة
// وأحد عشر يوم/سبعة وأربعين سنة وست شهور frequencies.
const R121_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحلقه_الوعظيه_كاملا': 'paid', 'قبضت_مبلغ_الحلقة_الوعظية_كاملا': 'paid',
  'قبضت_مبلغ_المجلس_الوعظي_كاملا': 'paid', 'استلمت_مبلغ_الحلقه_الوعظيه_كاملا': 'paid',
  'استلمت_مبلغ_الحلقة_الوعظية_كاملا': 'paid', 'استلمت_مبلغ_المجلس_الوعظي_كاملا': 'paid',
  'collected_the_homiletic_circle_amount_fully': 'paid', 'collected_the_homiletic_circle_amount_completely': 'paid',
  'collected_the_homiletic_council_amount_fully': 'paid', 'collected_the_homiletic_council_amount_completely': 'paid',
  'received_the_homiletic_circle_amount_fully': 'paid', 'received_the_homiletic_circle_amount_completely': 'paid',
  'received_the_homiletic_council_amount_fully': 'paid', 'received_the_homiletic_council_amount_completely': 'paid',
  'homiletikkreisbeitrag_vollständig_bekommen': 'paid', 'homiletischer_ratsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتشعشعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتشعشعتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتومضتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتومضتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتشعشعتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتومضتليش_خالص': 'not_paid',
  'session_money_has_still_not_radiated_for_me_at_all': 'not_paid', 'session_money_has_still_not_flickered_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_radiated_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_flickered_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeflimmert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeflackert_worden': 'not_paid',
  'دفع_اتنين_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_اتنين_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_second_of_the_lesson_price': 'partial', 'nur_ein_zweiundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_المنتدي_الوعظي': 'present', 'حضر_من_لحظة_بداية_المنتدى_الوعظي': 'present',
  'حضر_من_لحظه_بدايه_الحلقه_الوعظيه': 'present', 'حضر_من_لحظة_بداية_الحلقة_الوعظية': 'present',
  'حضر_بدايه_المنتدي_الوعظي': 'present', 'حضر_بدايه_الحلقه_الوعظيه': 'present',
  'present_from_the_moment_the_homiletic_forum_started': 'present', 'present_from_the_moment_the_homiletic_circle_started': 'present',
  'ab_dem_moment_des_homiletischen_forumsstarts_anwesend': 'present', 'ab_dem_moment_des_homiletikkreisstarts_anwesend': 'present',
  'ما_حضرش_المنتدي_الوعظي_النهارده_خالص': 'absent', 'ما_حضرش_المنتدى_الوعظي_النهاردة_خالص': 'absent',
  'ما_حضرش_الحلقه_الوعظيه_النهارده_خالص': 'absent', 'ما_حضرش_الحلقة_الوعظية_النهاردة_خالص': 'absent',
  'did_not_attend_the_homiletic_forum_at_all_today': 'absent', 'did_not_attend_the_homiletic_circle_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_homiletischen_forum': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_homiletikkreis': 'absent',
  'درس_لايف_عبر_كالتورا': 'online', 'حصه_لايف_عبر_كالتورا': 'online',
  'حصة_لايف_عبر_كالتورا': 'online', 'درس_مباشر_عبر_كالتورا': 'online',
  'درس_لايف_علي_كالتورا': 'online', 'درس_لايف_على_كالتورا': 'online',
  'live_lesson_via_kaltura': 'online', 'online_lesson_via_kaltura_app': 'online',
  'live_lesson_via_kaltura_app': 'online', 'online_lesson_via_kaltura': 'online',
  'live_stunde_über_kaltura': 'online', 'online_stunde_über_kaltura_app': 'online',
  'live_stunde_über_kaltura_app': 'online', 'online_stunde_über_kaltura': 'online',
  'وجاهيه_في_مقر_المدرسه_اللاوسيه': 'offline', 'وجاهية_في_مقر_المدرسة_اللاوسية': 'offline',
  'حضوري_في_مقر_المدرسه_اللاوسيه': 'offline', 'حضوري_في_مقر_المدرسة_اللاوسية': 'offline',
  'face_to_face_at_the_laotian_school': 'offline', 'präsenz_in_der_laotischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الميانماريه': 'offline', 'وجاهية_في_مقر_المدرسة_الميانمارية': 'offline',
  'حضوري_في_مقر_المدرسه_الميانماريه': 'offline', 'حضوري_في_مقر_المدرسة_الميانمارية': 'offline',
  'face_to_face_at_the_myanmar_school': 'offline', 'präsenz_in_der_myanmarischen_schule': 'offline',
  'اتنطر_من_جدول_الحصص': 'cancelled', 'اتنطر_من_الجدول': 'cancelled',
  'was_flung_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggeschleudert_worden': 'cancelled',
  'اتنطرت_من_جدول_الحصص': 'cancelled', 'اتنطرت_من_الجدول': 'cancelled',
  'اتقذف_من_جدول_الحصص': 'cancelled', 'اتقذف_من_الجدول': 'cancelled',
  'was_hurled_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggeworfen_worden': 'cancelled',
  'اتقذفت_من_جدول_الحصص': 'cancelled', 'اتقذفت_من_الجدول': 'cancelled',
  'حلقه_وعظيه_مجانيه_تماما': 'exempted', 'حلقة_وعظية_مجانية_تماما': 'exempted',
  'مجلس_وعظي_مجاني_تماما': 'exempted', 'completely_free_homiletic_circle': 'exempted',
  'wholly_free_homiletic_council': 'exempted', 'completely_free_homiletic_council': 'exempted',
  'wholly_free_homiletic_circle': 'exempted', 'völlig_kostenloser_homiletikkreis': 'exempted',
  'gänzlich_kostenloser_homiletischer_rat': 'exempted', 'عوائد_بيع_الروايات_الفانتازيه': 'income',
  'عوائد_بيع_الروايات_الفانتازية': 'income', 'fantasy_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_fantasyromanen': 'income', 'تكاليف_شراء_الدبابيس': 'expense',
  'pin_purchase_costs': 'expense', 'ausgaben_für_stecknadelanschaffung': 'expense',
  'كل_مائه_واثني_عشر_شهر': 'every_112_months', 'كل_مائة_واثني_عشر_شهر': 'every_112_months',
  'كل_مائة_واثنا_عشر_شهر': 'every_112_months', 'كل_مائه_واتناشر_شهر': 'every_112_months',
  'every_one_hundred_twelve_months': 'every_112_months', 'alle_einhundertzwölf_monate': 'every_112_months',
  'كل_مائه_وأحد_عشر_يوم': 'every_111_days', 'كل_مائة_وأحد_عشر_يوم': 'every_111_days',
  'كل_مائة_واحد_عشر_يوم': 'every_111_days', 'كل_مائه_وحداشر_يوم': 'every_111_days',
  'every_one_hundred_eleven_days': 'every_111_days', 'alle_einhundertelf_tage': 'every_111_days',
  'كل_سبعه_وأربعين_سنه_وست_شهور': 'every_570_months', 'كل_سبعة_وأربعين_سنة_وست_شهور': 'every_570_months',
  'كل_سبعه_واربعين_سنه_وست_شهور': 'every_570_months', 'every_forty_seven_years_and_six_months': 'every_570_months',
  'alle_siebenundvierzig_jahre_und_sechs_monate': 'every_570_months',
};
// R120: قبضت مبلغ الملتقى/المنتدى الوعظي كاملا
// re-billed, لسه فلوس الحصة ما اتلألأتليش/ما اتبرقتليش
// خالص owing, دفع واحد وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية المؤتمر/الملتقى الوعظي present,
// ما حضرش المؤتمر/الملتقى الوعظي النهاردة خالص absent,
// درس لايف عبر برايت كوف online, وجاهية في مقر المدرسة
// البروناوية/الكمبودية offline, اتشفط/اتنفض من جدول
// الحصص cancelled, ملتقى/منتدى وعظي مجاني تماما
// exempt, عوائد بيع الروايات الرومانسية/تكاليف شراء
// المقصات finance categories, كل مائة وأحد عشر شهر/مائة
// وعشرة يوم/ستة وأربعين سنة وست شهور frequencies.
const R120_TOK: Record<string, string> = {
  'قبضت_مبلغ_الملتقى_الوعظي_كاملا': 'paid', 'قبضت_مبلغ_الملتقي_الوعظي_كاملا': 'paid',
  'قبضت_مبلغ_المنتدى_الوعظي_كاملا': 'paid', 'قبضت_مبلغ_المنتدي_الوعظي_كاملا': 'paid',
  'استلمت_مبلغ_الملتقى_الوعظي_كاملا': 'paid', 'استلمت_مبلغ_الملتقي_الوعظي_كاملا': 'paid',
  'استلمت_مبلغ_المنتدى_الوعظي_كاملا': 'paid', 'استلمت_مبلغ_المنتدي_الوعظي_كاملا': 'paid',
  'collected_the_homiletic_gathering_amount_fully': 'paid', 'collected_the_homiletic_gathering_amount_completely': 'paid',
  'collected_the_homiletic_forum_amount_fully': 'paid', 'collected_the_homiletic_forum_amount_completely': 'paid',
  'received_the_homiletic_gathering_amount_fully': 'paid', 'received_the_homiletic_gathering_amount_completely': 'paid',
  'received_the_homiletic_forum_amount_fully': 'paid', 'received_the_homiletic_forum_amount_completely': 'paid',
  'homiletiktreffenbeitrag_vollständig_bekommen': 'paid', 'homiletischer_forumsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتلألأتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتلالاتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتبرقتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتلألأتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتلالاتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتبرقتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتلألأتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتلالاتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتبرقتليش_خالص': 'not_paid', 'session_money_has_still_not_glittered_for_me_at_all': 'not_paid',
  'session_money_has_still_not_flashed_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_glittered_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_flashed_for_me_at_all': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeglitzert_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_aufgefunkelt_worden': 'not_paid', 'دفع_واحد_وخمسين_تمن_الحصه_بس': 'partial',
  'دفع_واحد_وخمسين_تمن_الحصة_بس': 'partial', 'paid_a_fifty_first_of_the_lesson_price': 'partial',
  'nur_ein_einundfünfzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_المؤتمر_الوعظي': 'present',
  'حضر_من_لحظة_بداية_المؤتمر_الوعظي': 'present', 'حضر_من_لحظه_بدايه_الملتقي_الوعظي': 'present',
  'حضر_من_لحظة_بداية_الملتقى_الوعظي': 'present', 'حضر_بدايه_الندوه_الوعظيه': 'present',
  'حضر_بداية_الندوة_الوعظية': 'present', 'حضر_بدايه_المؤتمر_الوعظي': 'present',
  'حضر_بدايه_الملتقي_الوعظي': 'present', 'present_from_the_moment_the_homiletic_conference_started': 'present',
  'present_from_the_moment_the_homiletic_gathering_started': 'present', 'ab_dem_moment_des_homiletischen_konferenzstarts_anwesend': 'present',
  'ab_dem_moment_des_homiletiktreffenstarts_anwesend': 'present', 'ما_حضرش_المؤتمر_الوعظي_النهارده_خالص': 'absent',
  'ما_حضرش_المؤتمر_الوعظي_النهاردة_خالص': 'absent', 'ما_حضرش_الملتقي_الوعظي_النهارده_خالص': 'absent',
  'ما_حضرش_الملتقى_الوعظي_النهاردة_خالص': 'absent', 'did_not_attend_the_homiletic_conference_at_all_today': 'absent',
  'did_not_attend_the_homiletic_gathering_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_homiletischen_konferenz': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_homiletiktreffen': 'absent', 'درس_لايف_عبر_برايت_كوف': 'online',
  'حصه_لايف_عبر_برايت_كوف': 'online', 'حصة_لايف_عبر_برايت_كوف': 'online',
  'درس_مباشر_عبر_برايت_كوف': 'online', 'درس_لايف_علي_برايت_كوف': 'online',
  'درس_لايف_على_برايت_كوف': 'online', 'live_lesson_via_brightcove': 'online',
  'online_lesson_via_brightcove_app': 'online', 'live_lesson_via_brightcove_app': 'online',
  'online_lesson_via_brightcove': 'online', 'live_stunde_über_brightcove': 'online',
  'online_stunde_über_brightcove_app': 'online', 'live_stunde_über_brightcove_app': 'online',
  'online_stunde_über_brightcove': 'online', 'وجاهيه_في_مقر_المدرسه_البروناويه': 'offline',
  'وجاهية_في_مقر_المدرسة_البروناوية': 'offline', 'حضوري_في_مقر_المدرسه_البروناويه': 'offline',
  'حضوري_في_مقر_المدرسة_البروناوية': 'offline', 'face_to_face_at_the_bruneian_school': 'offline',
  'präsenz_in_der_bruneiischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الكمبوديه': 'offline',
  'وجاهية_في_مقر_المدرسة_الكمبودية': 'offline', 'حضوري_في_مقر_المدرسه_الكمبوديه': 'offline',
  'حضوري_في_مقر_المدرسة_الكمبودية': 'offline', 'face_to_face_at_the_cambodian_school': 'offline',
  'präsenz_in_der_kambodschanischen_schule': 'offline', 'اتشفط_من_جدول_الحصص': 'cancelled',
  'اتشفط_من_الجدول': 'cancelled', 'was_vacuumed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgesaugt_worden': 'cancelled', 'اتشفطت_من_جدول_الحصص': 'cancelled',
  'اتشفطت_من_الجدول': 'cancelled', 'اتنفض_من_جدول_الحصص': 'cancelled',
  'اتنفض_من_الجدول': 'cancelled', 'was_shaken_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgeschüttelt_worden': 'cancelled', 'اتنفضت_من_جدول_الحصص': 'cancelled',
  'اتنفضت_من_الجدول': 'cancelled', 'ملتقي_وعظي_مجاني_تماما': 'exempted',
  'ملتقى_وعظي_مجاني_تماما': 'exempted', 'منتدي_وعظي_مجاني_تماما': 'exempted',
  'منتدى_وعظي_مجاني_تماما': 'exempted', 'completely_free_homiletic_gathering': 'exempted',
  'wholly_free_homiletic_forum': 'exempted', 'completely_free_homiletic_forum': 'exempted',
  'wholly_free_homiletic_gathering': 'exempted', 'völlig_kostenloses_homiletiktreffen': 'exempted',
  'gänzlich_kostenloses_homiletisches_forum': 'exempted', 'عوائد_بيع_الروايات_الرومانسيه': 'income',
  'عوائد_بيع_الروايات_الرومانسية': 'income', 'romance_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_liebesromanen': 'income', 'تكاليف_شراء_المقصات': 'expense',
  'scissors_purchase_costs': 'expense', 'ausgaben_für_scherenanschaffung': 'expense',
  'كل_مائه_وأحد_عشر_شهر': 'every_111_months', 'كل_مائة_وأحد_عشر_شهر': 'every_111_months',
  'كل_مائة_واحد_عشر_شهر': 'every_111_months', 'كل_مائه_وحداشر_شهر': 'every_111_months',
  'every_one_hundred_eleven_months': 'every_111_months', 'alle_einhundertelf_monate': 'every_111_months',
  'كل_مائه_وعشره_يوم': 'every_110_days', 'كل_مائة_وعشرة_يوم': 'every_110_days',
  'every_one_hundred_ten_days': 'every_110_days', 'alle_einhundertzehn_tage': 'every_110_days',
  'كل_سته_وأربعين_سنه_وست_شهور': 'every_558_months', 'كل_ستة_وأربعين_سنة_وست_شهور': 'every_558_months',
  'كل_سته_واربعين_سنه_وست_شهور': 'every_558_months', 'every_forty_six_years_and_six_months': 'every_558_months',
  'alle_sechsundvierzig_jahre_und_sechs_monate': 'every_558_months',
};
// R119: قبضت مبلغ الندوة/المؤتمر الوعظي كاملا
// re-billed, لسه فلوس الحصة ما اتوهجتليش/ما اتألقتليش
// خالص owing, دفع خمسين تمن الحصة بس partial,
// حضر من لحظة بداية الخطبة/الندوة الوعظية present,
// ما حضرش الخطبة/الندوة الوعظية النهاردة خالص absent,
// درس لايف عبر داكاست online, وجاهية في مقر المدرسة
// البوتانية/المالديفية offline, اتكنس/اتجرف من جدول
// الحصص cancelled, ندوة وعظية/مؤتمر وعظي مجاني تماما
// exempt, عوائد بيع الروايات التاريخية/تكاليف شراء
// المشابك finance categories, كل مائة وعشرة شهر/مائة
// وتسعة يوم/خمسة وأربعين سنة وست شهور frequencies.
const R119_TOK: Record<string, string> = {
  'قبضت_مبلغ_الندوه_الوعظيه_كاملا': 'paid', 'قبضت_مبلغ_الندوة_الوعظية_كاملا': 'paid',
  'استلمت_مبلغ_الندوه_الوعظيه_كاملا': 'paid', 'استلمت_مبلغ_الندوة_الوعظية_كاملا': 'paid',
  'قبضت_مبلغ_المؤتمر_الوعظي_كاملا': 'paid', 'استلمت_مبلغ_المؤتمر_الوعظي_كاملا': 'paid',
  'collected_the_homiletic_symposium_amount_fully': 'paid', 'received_the_homiletic_symposium_amount_completely': 'paid',
  'collected_the_homiletic_conference_amount_fully': 'paid', 'received_the_homiletic_conference_amount_completely': 'paid',
  'collected_the_homiletic_symposium_amount_completely': 'paid', 'received_the_homiletic_symposium_amount_fully': 'paid',
  'collected_the_homiletic_conference_amount_completely': 'paid', 'received_the_homiletic_conference_amount_fully': 'paid',
  'homiletiksymposiumsbeitrag_vollständig_bekommen': 'paid', 'homiletischer_konferenzbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتوهجتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتوهجتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتوهجتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتألقتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتألقتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتالقتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتألقتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتالقتليش_خالص': 'not_paid',
  'session_money_has_still_not_glowed_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_sparkled_for_me_at_all': 'not_paid',
  'session_money_has_still_not_sparkled_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_glowed_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeleuchtet_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeblitzt_worden': 'not_paid',
  'دفع_خمسين_تمن_الحصه_بس': 'partial', 'دفع_خمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fiftieth_of_the_lesson_price': 'partial', 'nur_ein_fünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الخطبه_الوعظيه': 'present', 'حضر_من_لحظة_بداية_الخطبة_الوعظية': 'present',
  'حضر_من_لحظه_بدايه_الندوه_الوعظيه': 'present', 'حضر_من_لحظة_بداية_الندوة_الوعظية': 'present',
  'present_from_the_moment_the_homiletic_sermon_started': 'present', 'present_from_the_moment_the_homiletic_symposium_started': 'present',
  'ab_dem_moment_des_homiletikpredigtstarts_anwesend': 'present', 'ab_dem_moment_des_homiletischen_symposiumsstarts_anwesend': 'present',
  'ما_حضرش_الخطبه_الوعظيه_النهارده_خالص': 'absent', 'ما_حضرش_الخطبة_الوعظية_النهاردة_خالص': 'absent',
  'ما_حضرش_الندوه_الوعظيه_النهارده_خالص': 'absent', 'ما_حضرش_الندوة_الوعظية_النهاردة_خالص': 'absent',
  'did_not_attend_the_homiletic_sermon_at_all_today': 'absent', 'did_not_attend_the_homiletic_symposium_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_homiletikpredigt': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_homiletischen_symposium': 'absent',
  'درس_لايف_عبر_داكاست': 'online', 'حصه_لايف_عبر_داكاست': 'online',
  'حصة_لايف_عبر_داكاست': 'online', 'درس_مباشر_عبر_داكاست': 'online',
  'درس_لايف_علي_داكاست': 'online', 'درس_لايف_على_داكاست': 'online',
  'live_lesson_via_dacast': 'online', 'online_lesson_via_dacast_app': 'online',
  'live_lesson_via_dacast_app': 'online', 'online_lesson_via_dacast': 'online',
  'live_stunde_über_dacast': 'online', 'online_stunde_über_dacast_app': 'online',
  'live_stunde_über_dacast_app': 'online', 'online_stunde_über_dacast': 'online',
  'وجاهيه_في_مقر_المدرسه_البوتانيه': 'offline', 'وجاهية_في_مقر_المدرسة_البوتانية': 'offline',
  'حضوري_في_مقر_المدرسه_البوتانيه': 'offline', 'حضوري_في_مقر_المدرسة_البوتانية': 'offline',
  'face_to_face_at_the_bhutanese_school': 'offline', 'präsenz_in_der_bhutanischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_المالديفيه': 'offline', 'وجاهية_في_مقر_المدرسة_المالديفية': 'offline',
  'حضوري_في_مقر_المدرسه_المالديفيه': 'offline', 'حضوري_في_مقر_المدرسة_المالديفية': 'offline',
  'face_to_face_at_the_maldivian_school': 'offline', 'präsenz_in_der_maledivischen_schule': 'offline',
  'اتكنس_من_جدول_الحصص': 'cancelled', 'اتكنس_من_الجدول': 'cancelled',
  'was_swept_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggefegt_worden': 'cancelled',
  'اتجرف_من_جدول_الحصص': 'cancelled', 'اتجرف_من_الجدول': 'cancelled',
  'was_washed_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggespült_worden': 'cancelled',
  'اتكنست_من_جدول_الحصص': 'cancelled', 'اتكنست_من_الجدول': 'cancelled',
  'اتجرفت_من_جدول_الحصص': 'cancelled', 'اتجرفت_من_الجدول': 'cancelled',
  'ندوه_وعظيه_مجانيه_تماما': 'exempted', 'ندوة_وعظية_مجانية_تماما': 'exempted',
  'مؤتمر_وعظي_مجاني_تماما': 'exempted', 'completely_free_homiletic_symposium': 'exempted',
  'wholly_free_homiletic_conference': 'exempted', 'completely_free_homiletic_conference': 'exempted',
  'wholly_free_homiletic_symposium': 'exempted', 'völlig_kostenlose_homiletiktagung': 'exempted',
  'gänzlich_kostenloser_homiletischer_kongress': 'exempted', 'عوائد_بيع_الروايات_التاريخيه': 'income',
  'عوائد_بيع_الروايات_التاريخية': 'income', 'historical_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_historischen_romanen': 'income', 'تكاليف_شراء_المشابك': 'expense',
  'paperclip_purchase_costs': 'expense', 'ausgaben_für_klammeranschaffung': 'expense',
  'كل_مائه_وعشره_شهر': 'every_110_months', 'كل_مائة_وعشرة_شهر': 'every_110_months',
  'every_one_hundred_ten_months': 'every_110_months', 'alle_einhundertzehn_monate': 'every_110_months',
  'كل_مائه_وتسعه_يوم': 'every_109_days', 'كل_مائة_وتسعة_يوم': 'every_109_days',
  'every_one_hundred_nine_days': 'every_109_days', 'alle_einhundertneun_tage': 'every_109_days',
  'كل_خمسه_وأربعين_سنه_وست_شهور': 'every_546_months', 'كل_خمسة_وأربعين_سنة_وست_شهور': 'every_546_months',
  'كل_خمسه_واربعين_سنه_وست_شهور': 'every_546_months', 'every_forty_five_years_and_six_months': 'every_546_months',
  'alle_fünfundvierzig_jahre_und_sechs_monate': 'every_546_months',
};
// R118: قبضت مبلغ الخطبة/الكلمة الوعظية كاملا
// re-billed, لسه فلوس الحصة ما اتنورتليش/ما اتضوتليش
// خالص owing, دفع تسعة وأربعين تمن الحصة بس partial,
// حضر من لحظة بداية الدرس الوعظي/المحاضرة الوعظية
// present, ما حضرش الدرس الوعظي/المحاضرة الوعظية
// النهاردة خالص absent, درس لايف عبر مير كات online,
// وجاهية في مقر المدرسة النبالية/السريلانكية offline,
// اتمحى/اتطير من جدول الحصص cancelled, خطبة/كلمة
// وعظية مجانية تماما exempt (درس وعظي مجاني تماما
// already read — neighbour), عوائد بيع الروايات
// البوليسية/تكاليف شراء الشرائط finance categories,
// كل مائة وتسعة شهر/مائة وثمانية يوم/أربعة وأربعين
// سنة وست شهور frequencies.
const R118_TOK: Record<string, string> = {
  'قبضت_مبلغ_الخطبه_الوعظيه_كاملا': 'paid', 'قبضت_مبلغ_الخطبة_الوعظية_كاملا': 'paid',
  'استلمت_مبلغ_الخطبه_الوعظيه_كاملا': 'paid', 'استلمت_مبلغ_الخطبة_الوعظية_كاملا': 'paid',
  'قبضت_مبلغ_الكلمه_الوعظيه_كاملا': 'paid', 'قبضت_مبلغ_الكلمة_الوعظية_كاملا': 'paid',
  'استلمت_مبلغ_الكلمه_الوعظيه_كاملا': 'paid', 'استلمت_مبلغ_الكلمة_الوعظية_كاملا': 'paid',
  'collected_the_homiletic_sermon_amount_fully': 'paid', 'received_the_homiletic_sermon_amount_completely': 'paid',
  'collected_the_homiletic_address_amount_fully': 'paid', 'received_the_homiletic_address_amount_completely': 'paid',
  'collected_the_homiletic_sermon_amount_completely': 'paid', 'received_the_homiletic_sermon_amount_fully': 'paid',
  'collected_the_homiletic_address_amount_completely': 'paid', 'received_the_homiletic_address_amount_fully': 'paid',
  'homiletikpredigtbeitrag_vollständig_bekommen': 'paid', 'homiletischer_ansprachenbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتنورتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتنورتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتنورتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتضوتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتضوتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتضوتليش_خالص': 'not_paid',
  'session_money_has_still_not_been_lit_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_been_illuminated_for_me_at_all': 'not_paid',
  'session_money_has_still_not_been_illuminated_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_been_lit_up_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_erhellt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_beleuchtet_worden': 'not_paid',
  'دفع_تسعه_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_تسعة_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_تسعه_واربعين_تمن_الحصه_بس': 'partial', 'paid_a_forty_ninth_of_the_lesson_price': 'partial',
  'nur_ein_neunundvierzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_الدرس_الوعظي': 'present',
  'حضر_من_لحظة_بداية_الدرس_الوعظي': 'present', 'حضر_من_لحظه_بدايه_المحاضره_الوعظيه': 'present',
  'حضر_من_لحظة_بداية_المحاضرة_الوعظية': 'present', 'present_from_the_moment_the_homiletic_lesson_started': 'present',
  'present_from_the_moment_the_homiletic_lecture_started': 'present', 'ab_dem_moment_des_homiletikstundenstarts_anwesend': 'present',
  'ab_dem_moment_des_homiletischen_vorlesungsstarts_anwesend': 'present', 'ما_حضرش_الدرس_الوعظي_النهارده_خالص': 'absent',
  'ما_حضرش_الدرس_الوعظي_النهاردة_خالص': 'absent', 'ما_حضرش_المحاضره_الوعظيه_النهارده_خالص': 'absent',
  'ما_حضرش_المحاضرة_الوعظية_النهاردة_خالص': 'absent', 'did_not_attend_the_homiletic_lesson_at_all_today': 'absent',
  'did_not_attend_the_homiletic_lecture_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_homiletikstunde': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_homiletischen_vorlesung': 'absent', 'درس_لايف_عبر_مير_كات': 'online',
  'حصه_لايف_عبر_مير_كات': 'online', 'حصة_لايف_عبر_مير_كات': 'online',
  'درس_مباشر_عبر_مير_كات': 'online', 'درس_لايف_علي_مير_كات': 'online',
  'درس_لايف_على_مير_كات': 'online', 'live_lesson_via_meerkat': 'online',
  'online_lesson_via_meerkat_app': 'online', 'live_lesson_via_meerkat_app': 'online',
  'online_lesson_via_meerkat': 'online', 'live_stunde_über_meerkat': 'online',
  'online_stunde_über_meerkat_app': 'online', 'live_stunde_über_meerkat_app': 'online',
  'online_stunde_über_meerkat': 'online', 'وجاهيه_في_مقر_المدرسه_النباليه': 'offline',
  'وجاهية_في_مقر_المدرسة_النبالية': 'offline', 'حضوري_في_مقر_المدرسه_النباليه': 'offline',
  'حضوري_في_مقر_المدرسة_النبالية': 'offline', 'face_to_face_at_the_nepalese_school': 'offline',
  'präsenz_in_der_nepalesischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_السريلانكيه': 'offline',
  'وجاهية_في_مقر_المدرسة_السريلانكية': 'offline', 'حضوري_في_مقر_المدرسه_السريلانكيه': 'offline',
  'حضوري_في_مقر_المدرسة_السريلانكية': 'offline', 'face_to_face_at_the_sri_lankan_school': 'offline',
  'präsenz_in_der_sri_lankischen_schule': 'offline', 'اتمحي_من_جدول_الحصص': 'cancelled',
  'اتمحى_من_جدول_الحصص': 'cancelled', 'اتمحي_من_الجدول': 'cancelled',
  'was_erased_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_ausradiert_worden': 'cancelled',
  'اتطير_من_جدول_الحصص': 'cancelled', 'اتطير_من_الجدول': 'cancelled',
  'was_blown_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggeblasen_worden': 'cancelled',
  'اتمحت_من_جدول_الحصص': 'cancelled', 'اتمحت_من_الجدول': 'cancelled',
  'اتطيرت_من_جدول_الحصص': 'cancelled', 'اتطيرت_من_الجدول': 'cancelled',
  'خطبه_وعظيه_مجانيه_تماما': 'exempted', 'خطبة_وعظية_مجانية_تماما': 'exempted',
  'كلمه_وعظيه_مجانيه_تماما': 'exempted', 'كلمة_وعظية_مجانية_تماما': 'exempted',
  'completely_free_homiletic_sermon': 'exempted', 'wholly_free_homiletic_address': 'exempted',
  'completely_free_homiletic_address': 'exempted', 'wholly_free_homiletic_sermon': 'exempted',
  'völlig_kostenlose_homiletikpredigt': 'exempted', 'gänzlich_kostenlose_homiletische_ansprache': 'exempted',
  'عوائد_بيع_الروايات_البوليسيه': 'income', 'عوائد_بيع_الروايات_البوليسية': 'income',
  'detective_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_kriminalromanen': 'income',
  'تكاليف_شراء_الشرائط': 'expense', 'ribbon_purchase_costs': 'expense',
  'ausgaben_für_bandanschaffung': 'expense', 'كل_مائه_وتسعه_شهر': 'every_109_months',
  'كل_مائة_وتسعة_شهر': 'every_109_months', 'كل_مائه_وتسعة_شهر': 'every_109_months',
  'كل_مائة_وتسعه_شهر': 'every_109_months', 'every_one_hundred_nine_months': 'every_109_months',
  'alle_einhundertneun_monate': 'every_109_months', 'كل_مائه_وثمانيه_يوم': 'every_108_days',
  'كل_مائة_وثمانية_يوم': 'every_108_days', 'كل_مائه_وثمانية_يوم': 'every_108_days',
  'كل_مائة_وثمانيه_يوم': 'every_108_days', 'every_one_hundred_eight_days': 'every_108_days',
  'alle_einhundertacht_tage': 'every_108_days', 'كل_أربعه_وأربعين_سنه_وست_شهور': 'every_534_months',
  'كل_أربعة_وأربعين_سنة_وست_شهور': 'every_534_months', 'كل_اربعه_واربعين_سنه_وست_شهور': 'every_534_months',
  'كل_أربعه_واربعين_سنه_وست_شهور': 'every_534_months',
  'every_forty_four_years_and_six_months': 'every_534_months', 'alle_vierundvierzig_jahre_und_sechs_monate': 'every_534_months',
};
// R117: قبضت مبلغ الدرس الوعظي/المحاضرة الوعظية كاملا
// re-billed, لسه فلوس الحصة ما اتجلتليش/ما اتصفتليش
// خالص owing, دفع تمانية وأربعين تمن الحصة بس partial,
// حضر من لحظة بداية الكلمة/الموعظة التدريبية present,
// ما حضرش الكلمة/الموعظة التدريبية النهاردة خالص absent,
// درس لايف عبر رستريم online, وجاهية في مقر المدرسة
// المنغولية/التبتية offline, اتقتلع/اتنتش من جدول
// الحصص cancelled, موعظة/درس وعظي/محاضرة وعظية مجانية
// تماما exempt, عوائد بيع الروايات المصورة/تكاليف شراء
// الخيوط finance categories, كل مائة وثمانية شهر/مائة
// وسبعة يوم/تلاتة وأربعين سنة وست شهور frequencies.
const R117_TOK: Record<string, string> = {
  'قبضت_مبلغ_الدرس_الوعظي_كاملا': 'paid', 'استلمت_مبلغ_الدرس_الوعظي_كاملا': 'paid',
  'قبضت_مبلغ_المحاضره_الوعظيه_كاملا': 'paid', 'قبضت_مبلغ_المحاضرة_الوعظية_كاملا': 'paid',
  'استلمت_مبلغ_المحاضره_الوعظيه_كاملا': 'paid', 'استلمت_مبلغ_المحاضرة_الوعظية_كاملا': 'paid',
  'collected_the_homiletic_lesson_amount_fully': 'paid', 'received_the_homiletic_lesson_amount_completely': 'paid',
  'collected_the_homiletic_lecture_amount_fully': 'paid', 'received_the_homiletic_lecture_amount_completely': 'paid',
  'collected_the_homiletic_lesson_amount_completely': 'paid', 'received_the_homiletic_lesson_amount_fully': 'paid',
  'collected_the_homiletic_lecture_amount_completely': 'paid', 'received_the_homiletic_lecture_amount_fully': 'paid',
  'homiletikstundenbeitrag_vollständig_bekommen': 'paid', 'homiletischer_vorlesungsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتجلتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتجلتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتجلتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتصفتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتصفتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتصفتليش_خالص': 'not_paid',
  'session_money_has_still_not_been_burnished_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_been_clarified_for_me_at_all': 'not_paid',
  'session_money_has_still_not_been_clarified_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_been_burnished_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_blank_poliert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_geklärt_worden': 'not_paid',
  'دفع_تمانيه_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_تمانية_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_تمانيه_واربعين_تمن_الحصه_بس': 'partial', 'paid_a_forty_eighth_of_the_lesson_price': 'partial',
  'nur_ein_achtundvierzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_الكلمه_التدريبيه': 'present',
  'حضر_من_لحظة_بداية_الكلمة_التدريبية': 'present', 'حضر_من_لحظه_بدايه_الموعظه_التدريبيه': 'present',
  'حضر_من_لحظة_بداية_الموعظة_التدريبية': 'present', 'present_from_the_moment_the_training_address_started': 'present',
  'present_from_the_moment_the_training_exhortation_started': 'present', 'ab_dem_moment_des_trainingsansprachenstarts_anwesend': 'present',
  'ab_dem_moment_des_trainingsermahnungsstarts_anwesend': 'present', 'ما_حضرش_الكلمه_التدريبيه_النهارده_خالص': 'absent',
  'ما_حضرش_الكلمة_التدريبية_النهاردة_خالص': 'absent', 'ما_حضرش_الموعظه_التدريبيه_النهارده_خالص': 'absent',
  'ما_حضرش_الموعظة_التدريبية_النهاردة_خالص': 'absent', 'did_not_attend_the_training_address_at_all_today': 'absent',
  'did_not_attend_the_training_exhortation_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_trainingsansprache': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_trainingsermahnung': 'absent', 'درس_لايف_عبر_رستريم': 'online',
  'حصه_لايف_عبر_رستريم': 'online', 'حصة_لايف_عبر_رستريم': 'online',
  'درس_مباشر_عبر_رستريم': 'online', 'درس_لايف_علي_رستريم': 'online',
  'درس_لايف_على_رستريم': 'online', 'live_lesson_via_restream': 'online',
  'online_lesson_via_restream_app': 'online', 'live_lesson_via_restream_app': 'online',
  'online_lesson_via_restream': 'online', 'live_stunde_über_restream': 'online',
  'online_stunde_über_restream_app': 'online', 'live_stunde_über_restream_app': 'online',
  'online_stunde_über_restream': 'online', 'وجاهيه_في_مقر_المدرسه_المنغوليه': 'offline',
  'وجاهية_في_مقر_المدرسة_المنغولية': 'offline', 'حضوري_في_مقر_المدرسه_المنغوليه': 'offline',
  'حضوري_في_مقر_المدرسة_المنغولية': 'offline', 'face_to_face_at_the_mongolian_school': 'offline',
  'präsenz_in_der_mongolischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_التبتيه': 'offline',
  'وجاهية_في_مقر_المدرسة_التبتية': 'offline', 'حضوري_في_مقر_المدرسه_التبتيه': 'offline',
  'حضوري_في_مقر_المدرسة_التبتية': 'offline', 'face_to_face_at_the_tibetan_school': 'offline',
  'präsenz_in_der_tibetischen_schule': 'offline', 'اتقتلع_من_جدول_الحصص': 'cancelled',
  'اتقتلع_من_الجدول': 'cancelled', 'was_uprooted_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_entwurzelt_worden': 'cancelled', 'اتنتش_من_جدول_الحصص': 'cancelled',
  'اتنتش_من_الجدول': 'cancelled', 'was_snatched_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_weggerissen_worden': 'cancelled', 'اتقتلعت_من_جدول_الحصص': 'cancelled',
  'اتقتلعت_من_الجدول': 'cancelled', 'اتنتشت_من_جدول_الحصص': 'cancelled',
  'اتنتشت_من_الجدول': 'cancelled', 'موعظه_مجانيه_تماما': 'exempted',
  'موعظة_مجانية_تماما': 'exempted', 'درس_وعظي_مجاني_تماما': 'exempted',
  'محاضره_وعظيه_مجانيه_تماما': 'exempted', 'محاضرة_وعظية_مجانية_تماما': 'exempted',
  'completely_free_homiletic_lesson': 'exempted', 'wholly_free_homiletic_lecture': 'exempted',
  'completely_free_homiletic_lecture': 'exempted', 'wholly_free_homiletic_lesson': 'exempted',
  'völlig_kostenlose_homiletikstunde': 'exempted', 'gänzlich_kostenlose_homiletische_vorlesung': 'exempted',
  'عوائد_بيع_الروايات_المصوره': 'income', 'عوائد_بيع_الروايات_المصورة': 'income',
  'graphic_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_bildromanen': 'income',
  'تكاليف_شراء_الخيوط': 'expense', 'thread_purchase_costs': 'expense',
  'ausgaben_für_fadenanschaffung': 'expense', 'كل_مائه_وثمانيه_شهر': 'every_108_months',
  'كل_مائة_وثمانية_شهر': 'every_108_months', 'كل_مائه_وثمانية_شهر': 'every_108_months',
  'كل_مائة_وثمانيه_شهر': 'every_108_months', 'every_one_hundred_eight_months': 'every_108_months',
  'alle_einhundertacht_monate': 'every_108_months', 'كل_مائه_وسبعه_يوم': 'every_107_days',
  'كل_مائة_وسبعة_يوم': 'every_107_days', 'كل_مائه_وسبعة_يوم': 'every_107_days',
  'كل_مائة_وسبعه_يوم': 'every_107_days', 'every_one_hundred_seven_days': 'every_107_days',
  'alle_einhundertsieben_tage': 'every_107_days', 'كل_تلاته_وأربعين_سنه_وست_شهور': 'every_522_months',
  'كل_تلاتة_وأربعين_سنة_وست_شهور': 'every_522_months', 'كل_تلاته_واربعين_سنه_وست_شهور': 'every_522_months',
  'كل_ثلاثه_وأربعين_سنه_وست_شهور': 'every_522_months', 'كل_ثلاثة_وأربعين_سنة_وست_شهور': 'every_522_months',
  'every_forty_three_years_and_six_months': 'every_522_months', 'alle_dreiundvierzig_jahre_und_sechs_monate': 'every_522_months',
};
// R116: قبضت مبلغ الكلمة/الموعظة التدريبية كاملا
// re-billed (Trainingspredigtbeitrag already read —
// swapped), لسه فلوس الحصة ما اتصقلتليش/ما اتلمعتليش
// خالص owing, دفع سبعة وأربعين تمن الحصة بس partial,
// حضر من لحظة بداية الخطبة التدريبية present, ما حضرش
// الخطبة التدريبية النهاردة خالص absent, درس لايف عبر
// ستريم يارد online, وجاهية في مقر المدرسة القرغيزية/
// التركمانية offline, اتنزع/اتخلع من جدول الحصص
// cancelled, كلمة/موعظة تدريبية مجانية تماما exempt,
// عوائد بيع القصص الصوتية/تكاليف شراء الأزرار finance
// categories, كل مائة وسبعة شهر/مائة وستة يوم/اتنين
// وأربعين سنة وست شهور frequencies.
const R116_TOK: Record<string, string> = {
  'قبضت_مبلغ_الكلمه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الكلمة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الكلمه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الكلمة_التدريبية_كاملا': 'paid',
  'قبضت_مبلغ_الموعظه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الموعظة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الموعظه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الموعظة_التدريبية_كاملا': 'paid',
  collected_the_training_address_amount_fully: 'paid',
  received_the_training_address_amount_completely: 'paid',
  collected_the_training_exhortation_amount_fully: 'paid',
  received_the_training_exhortation_amount_completely: 'paid',
  'trainingsansprachebeitrag_vollständig_bekommen': 'paid',
  'trainingsermahnungbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتصقلتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتصقلتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتصقلتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتلمعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتلمعتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتلمعتليش_خالص': 'not_paid',
  session_money_has_still_not_been_polished_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_shined_for_me_at_all: 'not_paid',
  sitzungsgeld_ist_bei_mir_noch_gar_nicht_poliert_worden: 'not_paid',
  stundengeld_ist_bei_mir_noch_gar_nicht_blank_gerieben_worden: 'not_paid',
  'دفع_سبعه_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_سبعة_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_سبعه_واربعين_تمن_الحصه_بس': 'partial',
  paid_a_forty_seventh_of_the_lesson_price: 'partial',
  'nur_ein_siebenundvierzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الخطبه_التدريبيه': 'present', 'حضر_من_لحظة_بداية_الخطبة_التدريبية': 'present',
  present_from_the_moment_the_training_sermon_started: 'present',
  ab_dem_moment_des_trainingspredigtstarts_anwesend: 'present',
  'ما_حضرش_الخطبه_التدريبيه_النهارده_خالص': 'absent', 'ما_حضرش_الخطبة_التدريبية_النهاردة_خالص': 'absent',
  did_not_attend_the_training_sermon_at_all_today: 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_trainingspredigt': 'absent',
  'درس_لايف_عبر_ستريم_يارد': 'online',
  'حصه_لايف_عبر_ستريم_يارد': 'online', 'حصة_لايف_عبر_ستريم_يارد': 'online',
  'درس_مباشر_عبر_ستريم_يارد': 'online',
  'درس_لايف_علي_ستريم_يارد': 'online', 'درس_لايف_على_ستريم_يارد': 'online',
  live_lesson_via_streamyard: 'online',
  online_lesson_via_streamyard_app: 'online',
  'live_stunde_über_streamyard': 'online',
  'online_stunde_über_streamyard_app': 'online',
  'وجاهيه_في_مقر_المدرسه_القرغيزيه': 'offline', 'وجاهية_في_مقر_المدرسة_القرغيزية': 'offline',
  'حضوري_في_مقر_المدرسه_القرغيزيه': 'offline', 'حضوري_في_مقر_المدرسة_القرغيزية': 'offline',
  face_to_face_at_the_kyrgyz_school: 'offline',
  'präsenz_in_der_kirgisischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_التركمانيه': 'offline', 'وجاهية_في_مقر_المدرسة_التركمانية': 'offline',
  'حضوري_في_مقر_المدرسه_التركمانيه': 'offline', 'حضوري_في_مقر_المدرسة_التركمانية': 'offline',
  face_to_face_at_the_turkmen_school: 'offline',
  'präsenz_in_der_turkmenischen_schule': 'offline',
  'اتنزع_من_جدول_الحصص': 'cancelled',
  'اتنزع_من_الجدول': 'cancelled',
  was_ripped_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_herausgerissen_worden: 'cancelled',
  'اتخلع_من_جدول_الحصص': 'cancelled',
  'اتخلع_من_الجدول': 'cancelled',
  was_pried_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_herausgehebelt_worden: 'cancelled',
  'اتنزعت_من_جدول_الحصص': 'cancelled',
  'اتنزعت_من_الجدول': 'cancelled',
  'اتخلعت_من_جدول_الحصص': 'cancelled',
  'اتخلعت_من_الجدول': 'cancelled',
  'كلمه_تدريبيه_مجانيه_تماما': 'exempted', 'كلمة_تدريبية_مجانية_تماما': 'exempted',
  'موعظه_تدريبيه_مجانيه_تماما': 'exempted', 'موعظة_تدريبية_مجانية_تماما': 'exempted',
  completely_free_training_address: 'exempted',
  wholly_free_training_exhortation: 'exempted',
  'völlig_kostenlose_trainingsansprache': 'exempted',
  'gänzlich_kostenlose_trainingsermahnung': 'exempted',
  'عوائد_بيع_القصص_الصوتيه': 'income', 'عوائد_بيع_القصص_الصوتية': 'income',
  audio_story_sales_revenue: 'income',
  'einnahmen_aus_verkauf_von_hörgeschichten': 'income',
  'تكاليف_شراء_الأزرار': 'expense',
  button_purchase_costs: 'expense',
  'ausgaben_für_knopfanschaffung': 'expense',
  'كل_مائه_وسبعه_شهر': 'every_107_months', 'كل_مائة_وسبعة_شهر': 'every_107_months',
  'كل_مائه_وسبعة_شهر': 'every_107_months', 'كل_مائة_وسبعه_شهر': 'every_107_months',
  every_one_hundred_seven_months: 'every_107_months',
  alle_einhundertsieben_monate: 'every_107_months',
  'كل_مائه_وسته_يوم': 'every_106_days', 'كل_مائة_وستة_يوم': 'every_106_days',
  'كل_مائه_وستة_يوم': 'every_106_days', 'كل_مائة_وسته_يوم': 'every_106_days',
  every_one_hundred_six_days: 'every_106_days',
  alle_einhundertsechs_tage: 'every_106_days',
  'كل_اتنين_وأربعين_سنه_وست_شهور': 'every_510_months', 'كل_اتنين_وأربعين_سنة_وست_شهور': 'every_510_months',
  'كل_اثنين_وأربعين_سنه_وست_شهور': 'every_510_months', 'كل_اثنين_وأربعين_سنة_وست_شهور': 'every_510_months',
  'كل_اتنين_واربعين_سنه_وست_شهور': 'every_510_months',
  every_forty_two_years_and_six_months: 'every_510_months',
  alle_zweiundvierzig_jahre_und_sechs_monate: 'every_510_months',
};
// R115: قبضت مبلغ الخطبة التدريبية كاملا re-billed
// (محاضرة ar/en already read — swapped, German both
// fresh), لسه فلوس الحصة ما اتحفرتليش/ما اتنقشتليش
// خالص owing, دفع ستة وأربعين تمن الحصة بس partial,
// حضر من لحظة بداية الندوة التدريبية present, ما حضرش
// الندوة التدريبية النهاردة خالص absent, درس لايف عبر
// ترو لايف online, وجاهية في مقر المدرسة الأوزبكية/
// الطاجيكية offline, اتنزل/اتفصل من جدول الحصص
// cancelled (اتشطب/اتمسح already read — swapped),
// محاضرة/خطبة تدريبية مجانية تماما exempt, عوائد بيع
// الأناشيد/تكاليف شراء الخرز finance categories (تكاليف
// المسامير/البراغي already read — swapped), كل مائة وستة
// شهر/مائة وخمسة يوم/واحد وأربعين سنة وست شهور
// frequencies.
const R115_TOK: Record<string, string> = {
  'قبضت_مبلغ_الخطبه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الخطبة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الخطبه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الخطبة_التدريبية_كاملا': 'paid',
  collected_the_training_sermon_amount_fully: 'paid',
  received_the_training_sermon_amount_completely: 'paid',
  'trainingsvorlesungsbeitrag_vollständig_bekommen': 'paid',
  'trainingspredigtbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتحفرتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتحفرتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتحفرتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتنقشتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتنقشتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتنقشتليش_خالص': 'not_paid',
  session_money_has_still_not_been_carved_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_engraved_for_me_at_all: 'not_paid',
  sitzungsgeld_ist_bei_mir_noch_gar_nicht_geschnitzt_worden: 'not_paid',
  stundengeld_ist_bei_mir_noch_gar_nicht_graviert_worden: 'not_paid',
  'دفع_سته_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_ستة_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_سته_واربعين_تمن_الحصه_بس': 'partial',
  paid_a_forty_sixth_of_the_lesson_price: 'partial',
  'nur_ein_sechsundvierzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الندوه_التدريبيه': 'present', 'حضر_من_لحظة_بداية_الندوة_التدريبية': 'present',
  present_from_the_moment_the_training_symposium_started: 'present',
  ab_dem_moment_des_trainingsymposiumsstarts_anwesend: 'present',
  'ما_حضرش_الندوه_التدريبيه_النهارده_خالص': 'absent', 'ما_حضرش_الندوة_التدريبية_النهاردة_خالص': 'absent',
  did_not_attend_the_training_symposium_at_all_today: 'absent',
  'war_überhaupt_nicht_beim_heutigen_trainingsymposium': 'absent',
  'درس_لايف_عبر_ترو_لايف': 'online',
  'حصه_لايف_عبر_ترو_لايف': 'online', 'حصة_لايف_عبر_ترو_لايف': 'online',
  'درس_مباشر_عبر_ترو_لايف': 'online',
  'درس_لايف_علي_ترو_لايف': 'online', 'درس_لايف_على_ترو_لايف': 'online',
  live_lesson_via_trovo_live: 'online',
  online_lesson_via_trovo_live_app: 'online',
  'live_stunde_über_trovo_live': 'online',
  'online_stunde_über_trovo_live_app': 'online',
  'وجاهيه_في_مقر_المدرسه_الأوزبكيه': 'offline', 'وجاهية_في_مقر_المدرسة_الأوزبكية': 'offline',
  'حضوري_في_مقر_المدرسه_الأوزبكيه': 'offline', 'حضوري_في_مقر_المدرسة_الأوزبكية': 'offline',
  face_to_face_at_the_uzbek_school: 'offline',
  'präsenz_in_der_usbekischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الطاجيكيه': 'offline', 'وجاهية_في_مقر_المدرسة_الطاجيكية': 'offline',
  'حضوري_في_مقر_المدرسه_الطاجيكيه': 'offline', 'حضوري_في_مقر_المدرسة_الطاجيكية': 'offline',
  face_to_face_at_the_tajik_school: 'offline',
  'präsenz_in_der_tadschikischen_schule': 'offline',
  'اتنزل_من_جدول_الحصص': 'cancelled',
  'اتنزل_من_الجدول': 'cancelled',
  was_taken_down_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_heruntergenommen_worden: 'cancelled',
  'اتفصل_من_جدول_الحصص': 'cancelled',
  'اتفصل_من_الجدول': 'cancelled',
  was_detached_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_abgetrennt_worden: 'cancelled',
  'اتنزلت_من_جدول_الحصص': 'cancelled',
  'اتنزلت_من_الجدول': 'cancelled',
  'اتفصلت_من_جدول_الحصص': 'cancelled',
  'اتفصلت_من_الجدول': 'cancelled',
  'محاضره_تدريبيه_مجانيه_تماما': 'exempted', 'محاضرة_تدريبية_مجانية_تماما': 'exempted',
  'خطبه_تدريبيه_مجانيه_تماما': 'exempted', 'خطبة_تدريبية_مجانية_تماما': 'exempted',
  completely_free_training_lecture: 'exempted',
  wholly_free_training_sermon: 'exempted',
  'völlig_kostenlose_trainingsvorlesung': 'exempted',
  'gänzlich_kostenlose_trainingspredigt': 'exempted',
  'عوائد_بيع_الأناشيد': 'income',
  anthem_sales_revenue: 'income',
  einnahmen_aus_verkauf_von_hymnen: 'income',
  'تكاليف_شراء_الخرز': 'expense',
  bead_purchase_costs: 'expense',
  'ausgaben_für_perlenanschaffung': 'expense',
  'كل_مائه_وسته_شهر': 'every_106_months', 'كل_مائة_وستة_شهر': 'every_106_months',
  'كل_مائه_وستة_شهر': 'every_106_months', 'كل_مائة_وسته_شهر': 'every_106_months',
  every_one_hundred_six_months: 'every_106_months',
  alle_einhundertsechs_monate: 'every_106_months',
  'كل_مائه_وخمسه_يوم': 'every_105_days', 'كل_مائة_وخمسة_يوم': 'every_105_days',
  'كل_مائه_وخمسة_يوم': 'every_105_days', 'كل_مائة_وخمسه_يوم': 'every_105_days',
  every_one_hundred_five_days: 'every_105_days',
  'alle_einhundertfünf_tage': 'every_105_days',
  'كل_واحد_وأربعين_سنه_وست_شهور': 'every_498_months', 'كل_واحد_وأربعين_سنة_وست_شهور': 'every_498_months',
  'كل_واحد_واربعين_سنه_وست_شهور': 'every_498_months',
  every_forty_one_years_and_six_months: 'every_498_months',
  alle_einundvierzig_jahre_und_sechs_monate: 'every_498_months',
};
// R114: قبضت مبلغ الندوة/الجلسة التدريبية كاملا re-billed
// (ملتقى/ورشة/مؤتمر already read — swapped), لسه فلوس
// الحصة ما اتعاينتليش/ما اتنقبتليش خالص owing, دفع خمسة
// وأربعين تمن الحصة بس partial, حضر من لحظة بداية الحلقة
// التدريبية present, ما حضرش الحلقة التدريبية النهاردة
// خالص absent, درس لايف عبر فيميو لايف online, وجاهية في
// مقر المدرسة الأذربيجانية/الكازاخية offline, اتراجع/اتحول
// من جدول الحصص cancelled (اتأخرت/withdrawn already read
// — swapped), ندوة/لقاء تدريبي مجاني تماما exempt (ملتقى
// already read — swapped), عوائد بيع الأغاني/تكاليف شراء
// الخوابير finance categories, كل مائة وخمسة شهر/مائة
// وأربعة يوم/أربعين سنة وست شهور frequencies.
const R114_TOK: Record<string, string> = {
  'قبضت_مبلغ_الندوه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الندوة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الندوه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الندوة_التدريبية_كاملا': 'paid',
  'قبضت_مبلغ_الجلسه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الجلسة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الجلسه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الجلسة_التدريبية_كاملا': 'paid',
  collected_the_training_symposium_amount_fully: 'paid',
  received_the_training_symposium_amount_completely: 'paid',
  collected_the_training_seminar_amount_fully: 'paid',
  received_the_training_seminar_amount_completely: 'paid',
  'trainingsymposiumsbeitrag_vollständig_bekommen': 'paid',
  'trainingseminarbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتعاينتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتعاينتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتعاينتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتنقبتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتنقبتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتنقبتليش_خالص': 'not_paid',
  session_money_has_still_not_been_sampled_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_prospected_for_me_at_all: 'not_paid',
  sitzungsgeld_ist_bei_mir_noch_gar_nicht_bemustert_worden: 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_geschürft_worden': 'not_paid',
  'دفع_خمسه_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_خمسة_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_خمسه_واربعين_تمن_الحصه_بس': 'partial',
  paid_a_forty_fifth_of_the_lesson_price: 'partial',
  'nur_ein_fünfundvierzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الحلقه_التدريبيه': 'present', 'حضر_من_لحظة_بداية_الحلقة_التدريبية': 'present',
  present_from_the_moment_the_training_circle_started: 'present',
  ab_dem_moment_des_trainingskreisstarts_anwesend: 'present',
  'ما_حضرش_الحلقه_التدريبيه_النهارده_خالص': 'absent', 'ما_حضرش_الحلقة_التدريبية_النهاردة_خالص': 'absent',
  did_not_attend_the_training_circle_at_all_today: 'absent',
  'war_überhaupt_nicht_beim_heutigen_trainingskreis': 'absent',
  'درس_لايف_عبر_فيميو_لايف': 'online',
  'حصه_لايف_عبر_فيميو_لايف': 'online', 'حصة_لايف_عبر_فيميو_لايف': 'online',
  'درس_مباشر_عبر_فيميو_لايف': 'online',
  'درس_لايف_علي_فيميو_لايف': 'online', 'درس_لايف_على_فيميو_لايف': 'online',
  live_lesson_via_vimeo_live: 'online',
  online_lesson_via_vimeo_live_app: 'online',
  'live_stunde_über_vimeo_live': 'online',
  'online_stunde_über_vimeo_live_app': 'online',
  'وجاهيه_في_مقر_المدرسه_الأذربيجانيه': 'offline', 'وجاهية_في_مقر_المدرسة_الأذربيجانية': 'offline',
  'حضوري_في_مقر_المدرسه_الأذربيجانيه': 'offline', 'حضوري_في_مقر_المدرسة_الأذربيجانية': 'offline',
  face_to_face_at_the_azerbaijani_school: 'offline',
  'präsenz_in_der_aserbaidschanischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الكازاخيه': 'offline', 'وجاهية_في_مقر_المدرسة_الكازاخية': 'offline',
  'حضوري_في_مقر_المدرسه_الكازاخيه': 'offline', 'حضوري_في_مقر_المدرسة_الكازاخية': 'offline',
  face_to_face_at_the_kazakh_school: 'offline',
  'präsenz_in_der_kasachischen_schule': 'offline',
  'اتراجع_من_جدول_الحصص': 'cancelled',
  'اتراجع_من_الجدول': 'cancelled',
  was_pulled_back_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_zurückgenommen_worden': 'cancelled',
  'اتحول_من_جدول_الحصص': 'cancelled',
  'اتحول_من_الجدول': 'cancelled',
  was_transferred_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_übertragen_worden': 'cancelled',
  'اتراجعت_من_جدول_الحصص': 'cancelled',
  'اتراجعت_من_الجدول': 'cancelled',
  'اتحولت_من_جدول_الحصص': 'cancelled',
  'اتحولت_من_الجدول': 'cancelled',
  'ندوه_تدريبيه_مجانيه_تماما': 'exempted', 'ندوة_تدريبية_مجانية_تماما': 'exempted',
  'لقاء_تدريبي_مجاني_تماما': 'exempted',
  completely_free_training_symposium: 'exempted',
  wholly_free_training_meeting: 'exempted',
  'völlig_kostenloses_trainingssymposium': 'exempted',
  'gänzlich_kostenloses_trainingstreffen': 'exempted',
  'عوائد_بيع_الأغاني': 'income',
  song_sales_revenue: 'income',
  einnahmen_aus_verkauf_von_liedern: 'income',
  'تكاليف_شراء_الخوابير': 'expense',
  dowel_purchase_costs: 'expense',
  'ausgaben_für_dübelanschaffung': 'expense',
  'كل_مائه_وخمسه_شهر': 'every_105_months', 'كل_مائة_وخمسة_شهر': 'every_105_months',
  'كل_مائه_وخمسة_شهر': 'every_105_months', 'كل_مائة_وخمسه_شهر': 'every_105_months',
  every_one_hundred_five_months: 'every_105_months',
  'alle_einhundertfünf_monate': 'every_105_months',
  'كل_مائه_وأربعه_يوم': 'every_104_days', 'كل_مائة_وأربعة_يوم': 'every_104_days',
  'كل_مائه_وأربعة_يوم': 'every_104_days', 'كل_مائة_واربعه_يوم': 'every_104_days',
  every_one_hundred_four_days: 'every_104_days',
  alle_einhundertvier_tage: 'every_104_days',
  'كل_أربعين_سنه_وست_شهور': 'every_486_months', 'كل_أربعين_سنة_وست_شهور': 'every_486_months',
  'كل_اربعين_سنه_وست_شهور': 'every_486_months',
  every_forty_years_and_six_months: 'every_486_months',
  alle_vierzig_jahre_und_sechs_monate: 'every_486_months',
};
// R113: قبضت مبلغ التجمع/اللقاء التدريبي كاملا re-billed,
// لسه فلوس الحصة ما اتفحصتليش/ما اتفتشتليش خالص owing,
// دفع أربعة وأربعين تمن الحصة بس partial, حضر من لحظة
// بداية القمة التدريبية present, ما حضرش القمة
// التدريبية النهاردة خالص absent, درس لايف عبر روبوسو
// online, وجاهية في مقر المدرسة الجورجية/الأرمينية
// offline, اتقدم/اتسبق من جدول الحصص cancelled, حلقة
// تدريبية مجانية تماما exempt (قمة/منتدى تدريبي مجاني
// already read — swapped), عوائد بيع البودكاست/تكاليف
// شراء الصواميل finance categories, كل مائة وأربعة
// شهر/مائة وتلاتة يوم/تسعة وتلاتين سنة وست شهور
// frequencies.
const R113_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التدريبي_كاملا': 'paid',
  'استلمت_مبلغ_التجمع_التدريبي_كاملا': 'paid',
  'قبضت_مبلغ_اللقاء_التدريبي_كاملا': 'paid',
  'استلمت_مبلغ_اللقاء_التدريبي_كاملا': 'paid',
  collected_the_training_gathering_amount_fully: 'paid',
  received_the_training_gathering_amount_completely: 'paid',
  collected_the_training_meeting_amount_fully: 'paid',
  received_the_training_meeting_amount_completely: 'paid',
  'trainingsversammlungsbeitrag_vollständig_bekommen': 'paid',
  'trainingstreffenbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتفحصتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتفحصتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتفحصتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتفتشتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتفتشتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتفتشتليش_خالص': 'not_paid',
  session_money_has_still_not_been_examined_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_inspected_for_me_at_all: 'not_paid',
  sitzungsgeld_ist_bei_mir_noch_gar_nicht_untersucht_worden: 'not_paid',
  stundengeld_ist_bei_mir_noch_gar_nicht_inspiziert_worden: 'not_paid',
  'دفع_أربعه_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_أربعة_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_اربعه_واربعين_تمن_الحصه_بس': 'partial',
  paid_a_forty_fourth_of_the_lesson_price: 'partial',
  nur_ein_vierundvierzigstel_des_stundenpreises_bezahlt: 'partial',
  'حضر_من_لحظه_بدايه_القمه_التدريبيه': 'present', 'حضر_من_لحظة_بداية_القمة_التدريبية': 'present',
  present_from_the_moment_the_training_summit_started: 'present',
  ab_dem_moment_des_trainingsgipfelstarts_anwesend: 'present',
  'ما_حضرش_القمه_التدريبيه_النهارده_خالص': 'absent', 'ما_حضرش_القمة_التدريبية_النهاردة_خالص': 'absent',
  did_not_attend_the_training_summit_at_all_today: 'absent',
  'war_überhaupt_nicht_beim_heutigen_trainingsgipfel': 'absent',
  'درس_لايف_عبر_روبوسو': 'online',
  'حصه_لايف_عبر_روبوسو': 'online', 'حصة_لايف_عبر_روبوسو': 'online',
  'درس_مباشر_عبر_روبوسو': 'online',
  'درس_لايف_علي_روبوسو': 'online', 'درس_لايف_على_روبوسو': 'online',
  live_lesson_via_roposo: 'online',
  online_lesson_via_roposo_app: 'online',
  'live_stunde_über_roposo': 'online',
  'online_stunde_über_roposo_app': 'online',
  'وجاهيه_في_مقر_المدرسه_الجورجيه': 'offline', 'وجاهية_في_مقر_المدرسة_الجورجية': 'offline',
  'حضوري_في_مقر_المدرسه_الجورجيه': 'offline', 'حضوري_في_مقر_المدرسة_الجورجية': 'offline',
  face_to_face_at_the_georgian_school: 'offline',
  'präsenz_in_der_georgischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الأرمينيه': 'offline', 'وجاهية_في_مقر_المدرسة_الأرمينية': 'offline',
  'حضوري_في_مقر_المدرسه_الأرمينيه': 'offline', 'حضوري_في_مقر_المدرسة_الأرمينية': 'offline',
  face_to_face_at_the_armenian_school: 'offline',
  'präsenz_in_der_armenischen_schule': 'offline',
  'اتقدم_من_جدول_الحصص': 'cancelled',
  'اتقدم_من_الجدول': 'cancelled',
  was_advanced_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_vorgezogen_worden: 'cancelled',
  'اتسبق_من_جدول_الحصص': 'cancelled',
  'اتسبق_من_الجدول': 'cancelled',
  was_moved_earlier_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_vorverlegt_worden: 'cancelled',
  'اتقدمت_من_جدول_الحصص': 'cancelled',
  'اتقدمت_من_الجدول': 'cancelled',
  'اتسبقت_من_جدول_الحصص': 'cancelled',
  'اتسبقت_من_الجدول': 'cancelled',
  'حلقه_تدريبيه_مجانيه_تماما': 'exempted', 'حلقة_تدريبية_مجانية_تماما': 'exempted',
  'مجلس_تدريبي_مجاني_تماما': 'exempted',
  completely_free_training_circle: 'exempted',
  wholly_free_training_council: 'exempted',
  'völlig_kostenloser_trainingskreis': 'exempted',
  'gänzlich_kostenloser_trainingsrat': 'exempted',
  'عوائد_بيع_البودكاست': 'income',
  podcast_sales_revenue: 'income',
  einnahmen_aus_verkauf_von_podcasts: 'income',
  'تكاليف_شراء_الصواميل': 'expense',
  nut_purchase_costs: 'expense',
  'ausgaben_für_mutternanschaffung': 'expense',
  'كل_مائه_وأربعه_شهر': 'every_104_months', 'كل_مائة_وأربعة_شهر': 'every_104_months',
  'كل_مائه_وأربعة_شهر': 'every_104_months', 'كل_مائة_واربعه_شهر': 'every_104_months',
  every_one_hundred_four_months: 'every_104_months',
  alle_einhundertvier_monate: 'every_104_months',
  'كل_مائه_وتلاته_يوم': 'every_103_days', 'كل_مائة_وتلاتة_يوم': 'every_103_days',
  'كل_مائه_وثلاثه_يوم': 'every_103_days', 'كل_مائة_وثلاثة_يوم': 'every_103_days',
  every_one_hundred_three_days: 'every_103_days',
  alle_einhundertdrei_tage: 'every_103_days',
  'كل_تسعه_وتلاتين_سنه_وست_شهور': 'every_474_months', 'كل_تسعة_وتلاتين_سنة_وست_شهور': 'every_474_months',
  'كل_تسعه_وثلاثين_سنه_وست_شهور': 'every_474_months', 'كل_تسعة_وثلاثين_سنة_وست_شهور': 'every_474_months',
  every_thirty_nine_years_and_six_months: 'every_474_months',
  'alle_neununddreißig_jahre_und_sechs_monate': 'every_474_months',
};
// R112: قبضت مبلغ الحلقة/المجلس التدريبي كاملا re-billed,
// لسه فلوس الحصة ما اتراجعتليش/ما اتدققتليش خالص owing,
// دفع تلاتة وأربعين تمن الحصة بس partial, حضر من لحظة
// بداية المؤتمر التدريبي present, ما حضرش المؤتمر
// التدريبي النهاردة خالص absent, درس لايف عبر تشينجاري
// online, وجاهية في مقر المدرسة المقدونية/الألبانية
// offline, اتأجل/اتأخر من جدول الحصص cancelled, قمة
// تدريبية مجانية تماما exempt (مؤتمر/ملتقى تدريبي
// مجاني already read — swapped), عوائد بيع الكتب
// الصوتية/تكاليف شراء البراغي finance categories, كل
// مائة وتلاتة شهر/مائة واتنين يوم/تمانية وتلاتين سنة
// وست شهور frequencies.
const R112_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحلقه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الحلقة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الحلقه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الحلقة_التدريبية_كاملا': 'paid',
  'قبضت_مبلغ_المجلس_التدريبي_كاملا': 'paid',
  'استلمت_مبلغ_المجلس_التدريبي_كاملا': 'paid',
  collected_the_training_circle_amount_fully: 'paid',
  received_the_training_circle_amount_completely: 'paid',
  collected_the_training_council_amount_fully: 'paid',
  received_the_training_council_amount_completely: 'paid',
  'trainingskreisbeitrag_vollständig_bekommen': 'paid',
  'trainingsratsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتراجعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتراجعتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتراجعتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتدققتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتدققتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتدققتليش_خالص': 'not_paid',
  session_money_has_still_not_been_reviewed_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_audited_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_geprüft_worden': 'not_paid',
  stundengeld_ist_bei_mir_noch_gar_nicht_kontrolliert_worden: 'not_paid',
  'دفع_تلاته_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_تلاتة_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_تلاته_واربعين_تمن_الحصه_بس': 'partial',
  paid_a_forty_third_of_the_lesson_price: 'partial',
  nur_ein_dreiundvierzigstel_des_stundenpreises_bezahlt: 'partial',
  'حضر_من_لحظه_بدايه_المؤتمر_التدريبي': 'present', 'حضر_من_لحظة_بداية_المؤتمر_التدريبي': 'present',
  present_from_the_moment_the_training_conference_started: 'present',
  ab_dem_moment_des_trainingskonferenzstarts_anwesend: 'present',
  'ما_حضرش_المؤتمر_التدريبي_النهارده_خالص': 'absent', 'ما_حضرش_المؤتمر_التدريبي_النهاردة_خالص': 'absent',
  did_not_attend_the_training_conference_at_all_today: 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_trainingskonferenz': 'absent',
  'درس_لايف_عبر_تشينجاري': 'online',
  'حصه_لايف_عبر_تشينجاري': 'online', 'حصة_لايف_عبر_تشينجاري': 'online',
  'درس_مباشر_عبر_تشينجاري': 'online',
  'درس_لايف_علي_تشينجاري': 'online', 'درس_لايف_على_تشينجاري': 'online',
  live_lesson_via_chingari: 'online',
  online_lesson_via_chingari_app: 'online',
  'live_stunde_über_chingari': 'online',
  'online_stunde_über_chingari_app': 'online',
  'وجاهيه_في_مقر_المدرسه_المقدونيه': 'offline', 'وجاهية_في_مقر_المدرسة_المقدونية': 'offline',
  'حضوري_في_مقر_المدرسه_المقدونيه': 'offline', 'حضوري_في_مقر_المدرسة_المقدونية': 'offline',
  face_to_face_at_the_macedonian_school: 'offline',
  'präsenz_in_der_mazedonischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الألبانيه': 'offline', 'وجاهية_في_مقر_المدرسة_الألبانية': 'offline',
  'حضوري_في_مقر_المدرسه_الألبانيه': 'offline', 'حضوري_في_مقر_المدرسة_الألبانية': 'offline',
  face_to_face_at_the_albanian_school: 'offline',
  'präsenz_in_der_albanischen_schule': 'offline',
  'اتأجل_من_جدول_الحصص': 'cancelled',
  'اتأجل_من_الجدول': 'cancelled',
  was_postponed_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_vertagt_worden: 'cancelled',
  'اتأخر_من_جدول_الحصص': 'cancelled',
  'اتأخر_من_الجدول': 'cancelled',
  was_delayed_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_verzögert_worden': 'cancelled',
  'اتأجلت_من_جدول_الحصص': 'cancelled',
  'اتأجلت_من_الجدول': 'cancelled',
  'اتأخرت_من_جدول_الحصص': 'cancelled',
  'اتأخرت_من_الجدول': 'cancelled',
  'قمه_تدريبيه_مجانيه_تماما': 'exempted', 'قمة_تدريبية_مجانية_تماما': 'exempted',
  'منتدي_تدريبي_مجاني_تماما': 'exempted', 'منتدى_تدريبي_مجاني_تماما': 'exempted',
  completely_free_training_summit: 'exempted',
  wholly_free_training_summit: 'exempted',
  'völlig_kostenloser_trainingsgipfel': 'exempted',
  'gänzlich_kostenloser_trainingsgipfel': 'exempted',
  'عوائد_بيع_الكتب_الصوتيه': 'income', 'عوائد_بيع_الكتب_الصوتية': 'income',
  audiobook_sales_revenue: 'income',
  'einnahmen_aus_verkauf_von_hörbüchern': 'income',
  'تكاليف_شراء_البراغي': 'expense',
  screw_purchase_costs: 'expense',
  'ausgaben_für_schraubenanschaffung': 'expense',
  'كل_مائه_وتلاته_شهر': 'every_103_months', 'كل_مائة_وتلاتة_شهر': 'every_103_months',
  'كل_مائه_وثلاثه_شهر': 'every_103_months', 'كل_مائة_وثلاثة_شهر': 'every_103_months',
  every_one_hundred_three_months: 'every_103_months',
  alle_einhundertdrei_monate: 'every_103_months',
  'كل_مائه_واتنين_يوم': 'every_102_days', 'كل_مائة_واتنين_يوم': 'every_102_days',
  'كل_مائه_واثنين_يوم': 'every_102_days', 'كل_مائة_واثنين_يوم': 'every_102_days',
  every_one_hundred_two_days: 'every_102_days',
  alle_einhundertzwei_tage: 'every_102_days',
  'كل_تمانيه_وتلاتين_سنه_وست_شهور': 'every_462_months', 'كل_تمانية_وتلاتين_سنة_وست_شهور': 'every_462_months',
  'كل_ثمانيه_وثلاثين_سنه_وست_شهور': 'every_462_months', 'كل_ثمانية_وثلاثين_سنة_وست_شهور': 'every_462_months',
  every_thirty_eight_years_and_six_months: 'every_462_months',
  'alle_achtunddreißig_jahre_und_sechs_monate': 'every_462_months',
};
// R111: قبضت مبلغ القمة/المنتدى التدريبي كاملا re-billed,
// لسه فلوس الحصة ما اتظبطتليش/ما اتعدلتليش خالص owing,
// دفع اتنين وأربعين تمن الحصة بس partial, حضر من لحظة
// بداية الدورة التدريبية present, ما حضرش الدورة
// التدريبية النهاردة خالص absent, درس لايف عبر شيرشات
// online, وجاهية في مقر المدرسة البوسنية/المونتينيغرية
// offline, اتعوض/اتعوضت من جدول الحصص cancelled, مؤتمر
// تدريبي مجاني تماما exempt (دورة تدريبية مجانية
// already read — swapped), عوائد بيع المسرحيات الصوتية/
// تكاليف شراء المسامير finance categories, كل مائة
// واتنين شهر/مائة وواحد يوم/سبعة وتلاتين سنة وست شهور
// frequencies.
const R111_TOK: Record<string, string> = {
  'قبضت_مبلغ_القمه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_القمة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_القمه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_القمة_التدريبية_كاملا': 'paid',
  'قبضت_مبلغ_المنتدي_التدريبي_كاملا': 'paid', 'قبضت_مبلغ_المنتدى_التدريبي_كاملا': 'paid',
  'استلمت_مبلغ_المنتدي_التدريبي_كاملا': 'paid', 'استلمت_مبلغ_المنتدى_التدريبي_كاملا': 'paid',
  collected_the_training_summit_amount_fully: 'paid',
  received_the_training_summit_amount_completely: 'paid',
  collected_the_training_convention_amount_fully: 'paid',
  received_the_training_convention_amount_completely: 'paid',
  'trainingsgipfelbetrag_vollständig_bekommen': 'paid',
  'trainingskonventionsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتظبطتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتظبطتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتظبطتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتعدلتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتعدلتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتعدلتليش_خالص': 'not_paid',
  session_money_has_still_not_been_adjusted_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_arranged_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_angepasst_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_eingerichtet_worden': 'not_paid',
  'دفع_اتنين_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_اتنين_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_اتنين_واربعين_تمن_الحصه_بس': 'partial', 'دفع_اتنين_واربعين_تمن_الحصة_بس': 'partial',
  paid_a_forty_second_of_the_lesson_price: 'partial',
  'nur_ein_zweiundvierzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الدوره_التدريبيه': 'present', 'حضر_من_لحظة_بداية_الدورة_التدريبية': 'present',
  present_from_the_moment_the_training_course_started: 'present',
  ab_dem_moment_des_trainingskursstarts_anwesend: 'present',
  'ما_حضرش_الدوره_التدريبيه_النهارده_خالص': 'absent', 'ما_حضرش_الدورة_التدريبية_النهاردة_خالص': 'absent',
  did_not_attend_the_training_course_at_all_today: 'absent',
  'war_überhaupt_nicht_beim_heutigen_trainingskurs': 'absent',
  'درس_لايف_عبر_شيرشات': 'online', 'حصه_لايف_عبر_شيرشات': 'online',
  'حصة_لايف_عبر_شيرشات': 'online', 'درس_مباشر_عبر_شيرشات': 'online',
  'درس_لايف_علي_شيرشات': 'online', 'درس_لايف_على_شيرشات': 'online',
  live_lesson_via_sharechat: 'online',
  online_lesson_via_sharechat_app: 'online',
  'live_stunde_über_sharechat': 'online',
  'online_stunde_über_sharechat_app': 'online',
  'وجاهيه_في_مقر_المدرسه_البوسنيه': 'offline', 'وجاهية_في_مقر_المدرسة_البوسنية': 'offline',
  'حضوري_في_مقر_المدرسه_البوسنيه': 'offline', 'حضوري_في_مقر_المدرسة_البوسنية': 'offline',
  face_to_face_at_the_bosnian_school: 'offline',
  'präsenz_in_der_bosnischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_المونتينيغريه': 'offline', 'وجاهية_في_مقر_المدرسة_المونتينيغرية': 'offline',
  'حضوري_في_مقر_المدرسه_المونتينيغريه': 'offline', 'حضوري_في_مقر_المدرسة_المونتينيغرية': 'offline',
  face_to_face_at_the_montenegrin_school: 'offline',
  'präsenz_in_der_montenegrinischen_schule': 'offline',
  'اتعوض_من_جدول_الحصص': 'cancelled',
  'اتعوض_من_الجدول': 'cancelled',
  was_compensated_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_kompensiert_worden': 'cancelled',
  'اتعوضت_من_جدول_الحصص': 'cancelled',
  'اتعوضت_من_الجدول': 'cancelled',
  was_made_up_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_nachgeholt_worden': 'cancelled',
  'مؤتمر_تدريبي_مجاني_تماما': 'exempted',
  'ملتقي_تدريبي_مجاني_تماما': 'exempted', 'ملتقى_تدريبي_مجاني_تماما': 'exempted',
  completely_free_training_conference: 'exempted', wholly_free_training_conference: 'exempted',
  'völlig_kostenlose_trainingskonferenz': 'exempted',
  'gänzlich_kostenlose_trainingskonferenz': 'exempted',
  'عوائد_بيع_المسرحيات_الصوتيه': 'income', 'عوائد_بيع_المسرحيات_الصوتية': 'income',
  audio_play_sales_revenue: 'income',
  'einnahmen_aus_verkauf_von_hörtheaterstücken': 'income',
  'تكاليف_شراء_المسامير': 'expense',
  nail_purchase_costs: 'expense',
  'ausgaben_für_nagelanschaffung': 'expense',
  'كل_مائه_واتنين_شهر': 'every_102_months', 'كل_مائة_واتنين_شهر': 'every_102_months',
  'كل_مائه_واثنين_شهر': 'every_102_months', 'كل_مائة_واثنين_شهر': 'every_102_months',
  every_one_hundred_two_months: 'every_102_months',
  'alle_einhundertzwei_monate': 'every_102_months',
  'كل_مائه_وواحد_يوم': 'every_101_days', 'كل_مائة_وواحد_يوم': 'every_101_days',
  every_one_hundred_one_days: 'every_101_days',
  'alle_einhunderteins_tage': 'every_101_days',
  'كل_سبعه_وتلاتين_سنه_وست_شهور': 'every_450_months', 'كل_سبعة_وتلاتين_سنة_وست_شهور': 'every_450_months',
  'كل_سبعه_وثلاثين_سنه_وست_شهور': 'every_450_months', 'كل_سبعة_وثلاثين_سنة_وست_شهور': 'every_450_months',
  every_thirty_seven_years_and_six_months: 'every_450_months',
  'alle_siebenunddreißig_jahre_und_sechs_monate': 'every_450_months',
};
// R110: قبضت مبلغ المؤتمر/الملتقى التدريبي كاملا re-billed,
// لسه فلوس الحصة ما اتهيأتليش/ما اتجهزتليش خالص owing,
// دفع واحد وأربعين تمن الحصة بس partial, حضر من لحظة
// بداية الورشة التدريبية present, ما حضرش الورشة
// التدريبية النهاردة خالص absent, درس لايف عبر موج
// online, وجاهية في مقر المدرسة الكرواتية/الصربية
// offline, اتبدل/اتغير من جدول الحصص cancelled, دورة
// تدريبية مجانية تماما exempt (ورشة تدريبية مجانية
// already read — swapped), عوائد بيع الروايات الصوتية/
// تكاليف شراء المطارق finance categories, كل مائة وواحد
// شهر/مائة يوم/ستة وتلاتين سنة وست شهور frequencies.
const R110_TOK: Record<string, string> = {
  'قبضت_مبلغ_المؤتمر_التدريبي_كاملا': 'paid',
  'استلمت_مبلغ_المؤتمر_التدريبي_كاملا': 'paid',
  'قبضت_مبلغ_الملتقي_التدريبي_كاملا': 'paid', 'قبضت_مبلغ_الملتقى_التدريبي_كاملا': 'paid',
  'استلمت_مبلغ_الملتقي_التدريبي_كاملا': 'paid', 'استلمت_مبلغ_الملتقى_التدريبي_كاملا': 'paid',
  collected_the_training_conference_amount_fully: 'paid',
  received_the_training_conference_amount_completely: 'paid',
  collected_the_training_forum_amount_fully: 'paid',
  received_the_training_forum_amount_completely: 'paid',
  'trainingskonferenzbetrag_vollständig_bekommen': 'paid',
  'trainingsforumbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتهيأتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتهيأتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتهيأتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتجهزتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتجهزتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتجهزتليش_خالص': 'not_paid',
  session_money_has_still_not_been_prepared_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_readied_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_vorbereitet_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_bereitgestellt_worden': 'not_paid',
  'دفع_واحد_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_واحد_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_واحد_واربعين_تمن_الحصه_بس': 'partial', 'دفع_واحد_واربعين_تمن_الحصة_بس': 'partial',
  paid_a_forty_first_of_the_lesson_price: 'partial',
  'nur_ein_einundvierzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الورشه_التدريبيه': 'present', 'حضر_من_لحظة_بداية_الورشة_التدريبية': 'present',
  present_from_the_moment_the_training_workshop_started: 'present',
  ab_dem_moment_des_trainingsworkshopstarts_anwesend: 'present',
  'ما_حضرش_الورشه_التدريبيه_النهارده_خالص': 'absent', 'ما_حضرش_الورشة_التدريبية_النهاردة_خالص': 'absent',
  did_not_attend_the_training_workshop_at_all_today: 'absent',
  'war_überhaupt_nicht_beim_heutigen_trainingsworkshop': 'absent',
  'درس_لايف_عبر_موج': 'online', 'حصه_لايف_عبر_موج': 'online',
  'حصة_لايف_عبر_موج': 'online', 'درس_مباشر_عبر_موج': 'online',
  'درس_لايف_علي_موج': 'online', 'درس_لايف_على_موج': 'online',
  live_lesson_via_moj: 'online',
  online_lesson_via_moj_app: 'online',
  'live_stunde_über_moj': 'online',
  'online_stunde_über_moj_app': 'online',
  'وجاهيه_في_مقر_المدرسه_الكرواتيه': 'offline', 'وجاهية_في_مقر_المدرسة_الكرواتية': 'offline',
  'حضوري_في_مقر_المدرسه_الكرواتيه': 'offline', 'حضوري_في_مقر_المدرسة_الكرواتية': 'offline',
  face_to_face_at_the_croatian_school: 'offline',
  'präsenz_in_der_kroatischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الصربيه': 'offline', 'وجاهية_في_مقر_المدرسة_الصربية': 'offline',
  'حضوري_في_مقر_المدرسه_الصربيه': 'offline', 'حضوري_في_مقر_المدرسة_الصربية': 'offline',
  face_to_face_at_the_serbian_school: 'offline',
  'präsenz_in_der_serbischen_schule': 'offline',
  'اتبدل_من_جدول_الحصص': 'cancelled',
  'اتبدل_من_الجدول': 'cancelled',
  was_swapped_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_ausgetauscht_worden': 'cancelled',
  'اتغير_من_جدول_الحصص': 'cancelled',
  'اتغير_من_الجدول': 'cancelled',
  was_changed_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_geändert_worden': 'cancelled',
  'دوره_تدريبيه_مجانيه_تماما': 'exempted', 'دورة_تدريبية_مجانية_تماما': 'exempted',
  completely_free_training_course: 'exempted', wholly_free_training_course: 'exempted',
  'völlig_kostenloser_trainingskurs': 'exempted',
  'gänzlich_kostenloser_trainingskurs': 'exempted',
  'عوائد_بيع_الروايات_الصوتيه': 'income', 'عوائد_بيع_الروايات_الصوتية': 'income',
  audio_novel_sales_revenue: 'income',
  'einnahmen_aus_verkauf_von_hörromanen': 'income',
  'تكاليف_شراء_المطارق': 'expense',
  hammer_purchase_costs: 'expense',
  'ausgaben_für_hammeranschaffung': 'expense',
  'كل_مائه_وواحد_شهر': 'every_101_months', 'كل_مائة_وواحد_شهر': 'every_101_months',
  every_one_hundred_one_months: 'every_101_months',
  'alle_einhunderteins_monate': 'every_101_months',
  'كل_مائه_يوم': 'every_100_days', 'كل_مائة_يوم': 'every_100_days',
  every_one_hundred_days: 'every_100_days',
  'alle_einhundert_tage': 'every_100_days',
  'كل_سته_وتلاتين_سنه_وست_شهور': 'every_438_months', 'كل_ستة_وتلاتين_سنة_وست_شهور': 'every_438_months',
  'كل_سته_وثلاثين_سنه_وست_شهور': 'every_438_months', 'كل_ستة_وثلاثين_سنة_وست_شهور': 'every_438_months',
  every_thirty_six_years_and_six_months: 'every_438_months',
  'alle_sechsunddreißig_jahre_und_sechs_monate': 'every_438_months',
};
// R109: قبضت مبلغ الورشة/الدورة التدريبية كاملا re-billed,
// لسه فلوس الحصة ما اترتبتليش/ما اتنظمتليش خالص owing,
// دفع أربعين تمن الحصة بس partial, حضر من لحظة بداية
// الجلسة التدريبية present, ما حضرش الجلسة التدريبية
// النهاردة خالص absent, درس لايف عبر سناك فيديو online,
// وجاهية في مقر المدرسة الليتوانية/السلوفينية offline,
// اتنقل/اترحل من جدول الحصص cancelled, ورشة تدريبية
// مجانية تماما exempt (محاضرة مجانية already read —
// swapped), دخل بيع القصائد الصوتية/مصاريف شراء
// المناشير finance categories, كل مائة شهر/تسعة وتسعين
// يوم/خمسة وتلاتين سنة وست شهور frequencies.
const R109_TOK: Record<string, string> = {
  'قبضت_مبلغ_الورشه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الورشة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الورشه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الورشة_التدريبية_كاملا': 'paid',
  'قبضت_مبلغ_الدوره_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الدورة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الدوره_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الدورة_التدريبية_كاملا': 'paid',
  collected_the_training_workshop_amount_fully: 'paid',
  received_the_training_workshop_amount_completely: 'paid',
  collected_the_training_course_amount_fully: 'paid',
  received_the_training_course_amount_completely: 'paid',
  'trainingsworkshopbetrag_vollständig_bekommen': 'paid',
  'trainingskursbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اترتبتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اترتبتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اترتبتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتنظمتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتنظمتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتنظمتليش_خالص': 'not_paid',
  session_money_has_still_not_been_arranged_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_organized_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_geordnet_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_organisiert_worden': 'not_paid',
  'دفع_أربعين_تمن_الحصه_بس': 'partial', 'دفع_أربعين_تمن_الحصة_بس': 'partial',
  'دفع_اربعين_تمن_الحصه_بس': 'partial', 'دفع_اربعين_تمن_الحصة_بس': 'partial',
  paid_a_fortieth_of_the_lesson_price: 'partial',
  'nur_ein_vierzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الجلسه_التدريبيه': 'present', 'حضر_من_لحظة_بداية_الجلسة_التدريبية': 'present',
  present_from_the_moment_the_training_session_started: 'present',
  ab_dem_moment_des_trainingssitzungsstarts_anwesend: 'present',
  'ما_حضرش_الجلسه_التدريبيه_النهارده_خالص': 'absent', 'ما_حضرش_الجلسة_التدريبية_النهاردة_خالص': 'absent',
  did_not_attend_the_training_session_at_all_today: 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_trainingssitzung': 'absent',
  'درس_لايف_عبر_سناك_فيديو': 'online', 'حصه_لايف_عبر_سناك_فيديو': 'online',
  'حصة_لايف_عبر_سناك_فيديو': 'online', 'درس_مباشر_عبر_سناك_فيديو': 'online',
  'درس_لايف_علي_سناك_فيديو': 'online', 'درس_لايف_على_سناك_فيديو': 'online',
  live_lesson_via_snackvideo: 'online',
  online_lesson_via_snack_video: 'online',
  'live_stunde_über_snackvideo': 'online',
  'online_stunde_über_snack_video': 'online',
  'وجاهيه_في_مقر_المدرسه_الليتوانيه': 'offline', 'وجاهية_في_مقر_المدرسة_الليتوانية': 'offline',
  'حضوري_في_مقر_المدرسه_الليتوانيه': 'offline', 'حضوري_في_مقر_المدرسة_الليتوانية': 'offline',
  face_to_face_at_the_lithuanian_school: 'offline',
  'präsenz_in_der_litauischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_السلوفينيه': 'offline', 'وجاهية_في_مقر_المدرسة_السلوفينية': 'offline',
  'حضوري_في_مقر_المدرسه_السلوفينيه': 'offline', 'حضوري_في_مقر_المدرسة_السلوفينية': 'offline',
  face_to_face_at_the_slovenian_school: 'offline',
  'präsenz_in_der_slowenischen_schule': 'offline',
  'اتنقل_من_جدول_الحصص': 'cancelled',
  'اتنقل_من_الجدول': 'cancelled',
  was_moved_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_verlegt_worden': 'cancelled',
  'اترحل_من_جدول_الحصص': 'cancelled',
  'اترحل_من_الجدول': 'cancelled',
  was_relocated_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_verlagert_worden': 'cancelled',
  'ورشه_تدريبيه_مجانيه_تماما': 'exempted', 'ورشة_تدريبية_مجانية_تماما': 'exempted',
  completely_free_training_workshop: 'exempted', wholly_free_training_workshop: 'exempted',
  'völlig_kostenloser_trainingsworkshop': 'exempted',
  'gänzlich_kostenloser_trainingsworkshop': 'exempted',
  'دخل_بيع_القصائد_الصوتيه': 'income', 'دخل_بيع_القصائد_الصوتية': 'income',
  'دخل_بيع_القصايد_الصوتيه': 'income', 'دخل_بيع_القصايد_الصوتية': 'income',
  audio_poem_sales_income: 'income',
  'einnahmen_aus_verkauf_von_hörgedichten': 'income',
  'مصاريف_شراء_المناشير': 'expense',
  saws_purchase_expenses: 'expense',
  'ausgaben_für_sägenkauf': 'expense',
  'كل_مائه_شهر': 'every_100_months', 'كل_مائة_شهر': 'every_100_months',
  every_one_hundred_months: 'every_100_months',
  'alle_einhundert_monate': 'every_100_months',
  'كل_تسعه_وتسعين_يوم': 'every_99_days', 'كل_تسعة_وتسعين_يوم': 'every_99_days',
  every_ninety_nine_days: 'every_99_days',
  'alle_neunundneunzig_tage': 'every_99_days',
  'كل_خمسه_وتلاتين_سنه_وست_شهور': 'every_426_months', 'كل_خمسة_وتلاتين_سنة_وست_شهور': 'every_426_months',
  'كل_خمسه_وثلاثين_سنه_وست_شهور': 'every_426_months', 'كل_خمسة_وثلاثين_سنة_وست_شهور': 'every_426_months',
  every_thirty_five_years_and_six_months: 'every_426_months',
  'alle_fünfunddreißig_jahre_und_sechs_monate': 'every_426_months',
};
const R108_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحصه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الحصة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الحصه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الحصة_التدريبية_كاملا': 'paid',
  'قبضت_مبلغ_المحاضره_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_المحاضرة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_المحاضره_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_المحاضرة_التدريبية_كاملا': 'paid',
  collected_the_training_session_amount_fully: 'paid',
  received_the_training_session_amount_completely: 'paid',
  collected_the_training_lecture_amount_fully: 'paid',
  received_the_training_lecture_amount_completely: 'paid',
  'trainingsstundenbetrag_vollständig_bekommen': 'paid',
  'trainingsvortragsbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتفهرستليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتفهرستليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتفهرستليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتبوبتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتبوبتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتبوبتليش_خالص': 'not_paid',
  session_money_has_still_not_been_indexed_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_sectioned_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_indexiert_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_gegliedert_worden': 'not_paid',
  'دفع_تسعه_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_تسعة_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_تسعه_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_تسعة_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_ninth_of_the_lesson_price: 'partial',
  'nur_ein_neununddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_المجلس': 'present', 'حضر_من_لحظة_بداية_المجلس': 'present',
  present_from_the_moment_the_council_started: 'present',
  ab_dem_moment_des_ratsstarts_anwesend: 'present',
  'ما_حضرش_المجلس_النهارده_خالص': 'absent', 'ما_حضرش_المجلس_النهاردة_خالص': 'absent',
  did_not_attend_the_council_at_all_today: 'absent',
  'war_überhaupt_nicht_beim_heutigen_rat': 'absent',
  'درس_لايف_عبر_لايكي': 'online', 'حصه_لايف_عبر_لايكي': 'online',
  'حصة_لايف_عبر_لايكي': 'online', 'درس_مباشر_عبر_لايكي': 'online',
  'درس_لايف_علي_لايكي': 'online', 'درس_لايف_على_لايكي': 'online',
  live_lesson_via_likee: 'online',
  online_lesson_via_likee: 'online',
  'live_stunde_über_likee': 'online',
  'online_stunde_über_likee': 'online',
  'وجاهيه_في_مقر_المدرسه_الإستونيه': 'offline', 'وجاهية_في_مقر_المدرسة_الإستونية': 'offline',
  'حضوري_في_مقر_المدرسه_الإستونيه': 'offline', 'حضوري_في_مقر_المدرسة_الإستونية': 'offline',
  face_to_face_at_the_estonian_school: 'offline',
  'präsenz_in_der_estnischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_اللاتفيه': 'offline', 'وجاهية_في_مقر_المدرسة_اللاتفية': 'offline',
  'حضوري_في_مقر_المدرسه_اللاتفيه': 'offline', 'حضوري_في_مقر_المدرسة_اللاتفية': 'offline',
  face_to_face_at_the_latvian_school: 'offline',
  'präsenz_in_der_lettischen_schule': 'offline',
  'اتزاح_من_جدول_الحصص': 'cancelled',
  'اتزاح_من_الجدول': 'cancelled',
  was_shifted_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_verschoben_worden': 'cancelled',
  'اتدفع_من_جدول_الحصص': 'cancelled',
  'اتدفع_من_الجدول': 'cancelled',
  was_pushed_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_gedrängt_worden': 'cancelled',
  'جلسه_مجانيه_تماما': 'exempted', 'جلسة_مجانية_تماما': 'exempted',
  completely_free_session: 'exempted', wholly_free_session: 'exempted',
  'völlig_kostenlose_sitzung': 'exempted',
  'gänzlich_kostenlose_sitzung': 'exempted',
  'دخل_بيع_الأناشيد_الصوتيه': 'income', 'دخل_بيع_الأناشيد_الصوتية': 'income',
  'دخل_بيع_الاناشيد_الصوتيه': 'income', 'دخل_بيع_الاناشيد_الصوتية': 'income',
  audio_anthem_sales_income: 'income',
  'einnahmen_aus_verkauf_von_hörgesängen': 'income',
  'مصاريف_شراء_المبارد': 'expense',
  files_purchase_expenses: 'expense',
  'ausgaben_für_feilenkauf': 'expense',
  'كل_تسعه_وتسعين_شهر': 'every_99_months', 'كل_تسعة_وتسعين_شهر': 'every_99_months',
  every_ninety_nine_months: 'every_99_months',
  'alle_neunundneunzig_monate': 'every_99_months',
  'كل_تمانيه_وتسعين_يوم': 'every_98_days', 'كل_تمانية_وتسعين_يوم': 'every_98_days',
  'كل_ثمانيه_وتسعين_يوم': 'every_98_days', 'كل_ثمانية_وتسعين_يوم': 'every_98_days',
  every_ninety_eight_days: 'every_98_days',
  'alle_achtundneunzig_tage': 'every_98_days',
  'كل_أربعه_وتلاتين_سنه_وست_شهور': 'every_414_months', 'كل_أربعة_وتلاتين_سنة_وست_شهور': 'every_414_months',
  'كل_اربعه_وثلاثين_سنه_وست_شهور': 'every_414_months', 'كل_اربعة_وثلاثين_سنة_وست_شهور': 'every_414_months',
  every_thirty_four_years_and_six_months: 'every_414_months',
  'alle_vierunddreißig_jahre_und_sechs_monate': 'every_414_months',
};
// R107: قبضت مبلغ الحلقة/الدورة كاملا re-billed, لسه فلوس
// الحصة ما اتأرشفتليش/ما اتصنفتليش خالص owing, دفع تمانية
// وتلاتين تمن الحصة بس partial, حضر من لحظة بداية الحلقة
// present, ما حضرش الحلقة النهاردة خالص absent,
// درس لايف عبر بيجو online, وجاهية في مقر المدرسة
// الفنلندية/الآيسلندية offline, اتنحى/اتبعد من جدول الحصص
// cancelled, مجلس مجاني تماما exempt, دخل بيع
// الحكايات الصوتية/مصاريف شراء الشواكيش finance
// categories, كل تمانية وتسعين شهر/سبعة وتسعين
// يوم/تلاتة وتلاتين سنة وست شهور frequencies.
const R107_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحلقه_كاملا': 'paid', 'قبضت_مبلغ_الحلقة_كاملا': 'paid',
  'استلمت_مبلغ_الحلقه_كاملا': 'paid', 'استلمت_مبلغ_الحلقة_كاملا': 'paid',
  'قبضت_مبلغ_الدوره_كاملا': 'paid', 'قبضت_مبلغ_الدورة_كاملا': 'paid',
  'استلمت_مبلغ_الدوره_كاملا': 'paid', 'استلمت_مبلغ_الدورة_كاملا': 'paid',
  collected_the_circle_amount_fully: 'paid',
  received_the_circle_amount_completely: 'paid',
  collected_the_course_amount_fully: 'paid',
  received_the_course_amount_completely: 'paid',
  'kreisbetrag_vollständig_bekommen': 'paid',
  'kursbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتأرشفتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتأرشفتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتأرشفتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتصنفتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتصنفتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتصنفتليش_خالص': 'not_paid',
  session_money_has_still_not_been_archived_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_classified_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_archiviert_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_klassifiziert_worden': 'not_paid',
  'دفع_تمانيه_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_تمانية_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_ثمانيه_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_ثمانية_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_eighth_of_the_lesson_price: 'partial',
  'nur_ein_achtunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الحلقه': 'present', 'حضر_من_لحظة_بداية_الحلقة': 'present',
  present_from_the_moment_the_circle_started: 'present',
  ab_dem_moment_des_kreisstarts_anwesend: 'present',
  'ما_حضرش_الحلقه_النهارده_خالص': 'absent', 'ما_حضرش_الحلقة_النهاردة_خالص': 'absent',
  did_not_attend_the_circle_at_all_today: 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_runde': 'absent',
  'درس_لايف_عبر_بيجو': 'online', 'حصه_لايف_عبر_بيجو': 'online',
  'حصة_لايف_عبر_بيجو': 'online', 'درس_مباشر_عبر_بيجو': 'online',
  'درس_لايف_علي_بيجو': 'online', 'درس_لايف_على_بيجو': 'online',
  live_lesson_via_bigo: 'online',
  online_lesson_via_bigo: 'online',
  'live_stunde_über_bigo': 'online',
  'online_stunde_über_bigo': 'online',
  'وجاهيه_في_مقر_المدرسه_الفنلنديه': 'offline', 'وجاهية_في_مقر_المدرسة_الفنلندية': 'offline',
  'حضوري_في_مقر_المدرسه_الفنلنديه': 'offline', 'حضوري_في_مقر_المدرسة_الفنلندية': 'offline',
  face_to_face_at_the_finnish_school: 'offline',
  'präsenz_in_der_finnischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الآيسلنديه': 'offline', 'وجاهية_في_مقر_المدرسة_الآيسلندية': 'offline',
  'حضوري_في_مقر_المدرسه_الآيسلنديه': 'offline', 'حضوري_في_مقر_المدرسة_الآيسلندية': 'offline',
  face_to_face_at_the_icelandic_school: 'offline',
  'präsenz_in_der_isländischen_schule': 'offline',
  'اتنحي_من_جدول_الحصص': 'cancelled', 'اتنحى_من_جدول_الحصص': 'cancelled',
  'اتنحي_من_الجدول': 'cancelled', 'اتنحى_من_الجدول': 'cancelled',
  was_stepped_aside_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_zurückgetreten_worden': 'cancelled',
  'اتبعد_من_جدول_الحصص': 'cancelled',
  'اتبعد_من_الجدول': 'cancelled',
  was_distanced_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_entfernt_worden': 'cancelled',
  'مجلس_مجاني_تماما': 'exempted',
  completely_free_council: 'exempted', wholly_free_council: 'exempted',
  'völlig_kostenloser_rat': 'exempted',
  'gänzlich_kostenloser_rat': 'exempted',
  'دخل_بيع_الحكايات_الصوتيه': 'income', 'دخل_بيع_الحكايات_الصوتية': 'income',
  audio_tale_sales_income: 'income',
  'einnahmen_aus_verkauf_von_hörmärchen': 'income',
  'مصاريف_شراء_الشواكيش': 'expense',
  hammers_purchase_expenses: 'expense',
  'ausgaben_für_hammerkauf': 'expense',
  'كل_تمانيه_وتسعين_شهر': 'every_98_months', 'كل_تمانية_وتسعين_شهر': 'every_98_months',
  'كل_ثمانيه_وتسعين_شهر': 'every_98_months', 'كل_ثمانية_وتسعين_شهر': 'every_98_months',
  every_ninety_eight_months: 'every_98_months',
  'alle_achtundneunzig_monate': 'every_98_months',
  'كل_سبعه_وتسعين_يوم': 'every_97_days', 'كل_سبعة_وتسعين_يوم': 'every_97_days',
  every_ninety_seven_days: 'every_97_days',
  'alle_siebenundneunzig_tage': 'every_97_days',
  'كل_تلاته_وتلاتين_سنه_وست_شهور': 'every_402_months', 'كل_تلاتة_وتلاتين_سنة_وست_شهور': 'every_402_months',
  'كل_ثلاثه_وثلاثين_سنه_وست_شهور': 'every_402_months', 'كل_ثلاثة_وثلاثين_سنة_وست_شهور': 'every_402_months',
  every_thirty_three_years_and_six_months: 'every_402_months',
  'alle_dreiunddreißig_jahre_und_sechs_monate': 'every_402_months',
};
// R106: قبضت مبلغ الملتقى/المنتدى كاملا re-billed, لسه فلوس
// الحصة ما اترصدتليش/ما اتوثقتليش خالص owing, دفع سبعة
// وتلاتين تمن الحصة بس partial, حضر من لحظة بداية التجمع
// present, ما حضرش التجمع النهاردة خالص absent,
// درس لايف عبر كيك online, وجاهية في مقر المدرسة
// النرويجية/الدنماركية offline, اتعزل من جدول الحصص
// cancelled, تجمع مجاني تماما exempt, دخل بيع
// الألغاز الصوتية/مصاريف شراء المقصات finance
// categories, كل سبعة وتسعين شهر/ستة وتسعين
// يوم/اتنين وتلاتين سنة وست شهور frequencies.
const R106_TOK: Record<string, string> = {
  'قبضت_مبلغ_الملتقي_كاملا': 'paid', 'قبضت_مبلغ_الملتقى_كاملا': 'paid',
  'استلمت_مبلغ_الملتقي_كاملا': 'paid', 'استلمت_مبلغ_الملتقى_كاملا': 'paid',
  'قبضت_مبلغ_المنتدي_كاملا': 'paid', 'قبضت_مبلغ_المنتدى_كاملا': 'paid',
  'استلمت_مبلغ_المنتدي_كاملا': 'paid', 'استلمت_مبلغ_المنتدى_كاملا': 'paid',
  collected_the_forum_amount_fully: 'paid',
  received_the_forum_amount_fully: 'paid',
  received_the_forum_amount_completely: 'paid',
  'forumsbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اترصدتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اترصدتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اترصدتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتوثقتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتوثقتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتوثقتليش_خالص': 'not_paid',
  session_money_has_still_not_been_documented_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_documented_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_erfasst_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_dokumentiert_worden': 'not_paid',
  'دفع_سبعه_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_سبعة_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_سبعه_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_سبعة_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_seventh_of_the_lesson_price: 'partial',
  'nur_ein_siebenunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_التجمع': 'present', 'حضر_من_لحظة_بداية_التجمع': 'present',
  present_from_the_moment_the_assembly_started: 'present',
  ab_dem_moment_des_versammlungsstarts_anwesend: 'present',
  'ما_حضرش_التجمع_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_النهاردة_خالص': 'absent',
  did_not_attend_the_assembly_at_all_today: 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_versammlung': 'absent',
  'درس_لايف_عبر_كيك': 'online', 'حصه_لايف_عبر_كيك': 'online',
  'حصة_لايف_عبر_كيك': 'online', 'درس_مباشر_عبر_كيك': 'online',
  'درس_لايف_علي_كيك': 'online', 'درس_لايف_على_كيك': 'online',
  live_lesson_via_kick: 'online',
  online_lesson_via_kick: 'online',
  'live_stunde_über_kick': 'online',
  'online_stunde_über_kick': 'online',
  'وجاهيه_في_مقر_المدرسه_النرويجيه': 'offline', 'وجاهية_في_مقر_المدرسة_النرويجية': 'offline',
  'حضوري_في_مقر_المدرسه_النرويجيه': 'offline', 'حضوري_في_مقر_المدرسة_النرويجية': 'offline',
  face_to_face_at_the_norwegian_school: 'offline',
  'präsenz_in_der_norwegischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الدنماركيه': 'offline', 'وجاهية_في_مقر_المدرسة_الدنماركية': 'offline',
  'حضوري_في_مقر_المدرسه_الدنماركيه': 'offline', 'حضوري_في_مقر_المدرسة_الدنماركية': 'offline',
  face_to_face_at_the_danish_school: 'offline',
  'präsenz_in_der_dänischen_schule': 'offline',
  'اتعزل_من_جدول_الحصص': 'cancelled',
  'اتعزل_من_الجدول': 'cancelled',
  was_isolated_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_abgesondert_worden': 'cancelled',
  'تجمع_مجاني_تماما': 'exempted',
  completely_free_assembly: 'exempted', wholly_free_assembly: 'exempted',
  'völlig_kostenlose_versammlung': 'exempted',
  'gänzlich_kostenlose_versammlung': 'exempted',
  'دخل_بيع_الألغاز_الصوتيه': 'income', 'دخل_بيع_الألغاز_الصوتية': 'income',
  'دخل_بيع_الالغاز_الصوتيه': 'income', 'دخل_بيع_الالغاز_الصوتية': 'income',
  audio_puzzle_sales_income: 'income',
  'einnahmen_aus_verkauf_von_hörpuzzles': 'income',
  'مصاريف_شراء_المقصات': 'expense',
  scissors_purchase_expenses: 'expense',
  'ausgaben_für_scherenkauf': 'expense',
  'كل_سبعه_وتسعين_شهر': 'every_97_months', 'كل_سبعة_وتسعين_شهر': 'every_97_months',
  every_ninety_seven_months: 'every_97_months',
  'alle_siebenundneunzig_monate': 'every_97_months',
  'كل_سته_وتسعين_يوم': 'every_96_days', 'كل_ستة_وتسعين_يوم': 'every_96_days',
  every_ninety_six_days: 'every_96_days',
  'alle_sechsundneunzig_tage': 'every_96_days',
  'كل_اتنين_وتلاتين_سنه_وست_شهور': 'every_390_months', 'كل_اتنين_وتلاتين_سنة_وست_شهور': 'every_390_months',
  'كل_اثنين_وثلاثين_سنه_وست_شهور': 'every_390_months', 'كل_اثنين_وثلاثين_سنة_وست_شهور': 'every_390_months',
  every_thirty_two_years_and_six_months: 'every_390_months',
  'alle_zweiunddreißig_jahre_und_sechs_monate': 'every_390_months',
};
// R105: قبضت مبلغ المؤتمر كاملا re-billed, لسه فلوس
// الحصة ما اتحسبتليش خالص owing, دفع ستة وتلاتين
// تمن الحصة بس partial, حضر من لحظة بداية اللقاء
// present, ما حضرش اللقاء النهاردة خالص absent,
// درس لايف عبر بيريسكوب online, وجاهية في مقر
// المدرسة السويدية offline, اتسحب من جدول الحصص
// cancelled, لقاء مجاني تماما exempt, دخل بيع
// الاختبارات الصوتية/مصاريف شراء المثاقب finance
// categories, كل ستة وتسعين شهر/خمسة وتسعين
// يوم/واحد وتلاتين سنة وست شهور frequencies.
const R105_TOK: Record<string, string> = {
  'قبضت_مبلغ_المؤتمر_كاملا': 'paid',
  'استلمت_مبلغ_المؤتمر_كاملا': 'paid',
  collected_the_conference_amount_fully: 'paid',
  received_the_conference_amount_fully: 'paid',
  received_the_conference_amount_completely: 'paid',
  'konferenzbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتحسبتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتحسبتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتحسبتليش_خالص': 'not_paid',
  session_money_has_still_not_been_counted_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_counted_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_gezählt_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_gezählt_worden': 'not_paid',
  'دفع_سته_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_ستة_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_سته_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_ستة_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_sixth_of_the_lesson_price: 'partial',
  'nur_ein_sechsunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_اللقاء': 'present', 'حضر_من_لحظة_بداية_اللقاء': 'present',
  present_from_the_moment_the_rendezvous_started: 'present',
  ab_dem_moment_des_treffensstarts_anwesend: 'present',
  'ما_حضرش_اللقاء_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_النهاردة_خالص': 'absent',
  did_not_attend_the_rendezvous_at_all_today: 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_zusammenkunft': 'absent',
  'درس_لايف_عبر_بيريسكوب': 'online', 'حصه_لايف_عبر_بيريسكوب': 'online',
  'حصة_لايف_عبر_بيريسكوب': 'online', 'درس_مباشر_عبر_بيريسكوب': 'online',
  'درس_لايف_علي_بيريسكوب': 'online', 'درس_لايف_على_بيريسكوب': 'online',
  live_lesson_via_periscope: 'online',
  online_lesson_via_periscope: 'online',
  'live_stunde_über_periscope': 'online',
  'online_stunde_über_periscope': 'online',
  'وجاهيه_في_مقر_المدرسه_السويديه': 'offline', 'وجاهية_في_مقر_المدرسة_السويدية': 'offline',
  'حضوري_في_مقر_المدرسه_السويديه': 'offline', 'حضوري_في_مقر_المدرسة_السويدية': 'offline',
  face_to_face_at_the_swedish_school: 'offline',
  'präsenz_in_der_schwedischen_schule': 'offline',
  'اتسحب_من_جدول_الحصص': 'cancelled',
  'اتسحب_من_الجدول': 'cancelled',
  was_withdrawn_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_herausgezogen_worden': 'cancelled',
  'لقاء_مجاني_تماما': 'exempted',
  completely_free_gathering: 'exempted', wholly_free_gathering: 'exempted',
  'völlig_kostenloses_treffen': 'exempted',
  'gänzlich_kostenloses_treffen': 'exempted',
  'دخل_بيع_الاختبارات_الصوتيه': 'income', 'دخل_بيع_الاختبارات_الصوتية': 'income',
  audio_test_sales_income: 'income',
  'einnahmen_aus_verkauf_von_hörtests': 'income',
  'مصاريف_شراء_المثاقب': 'expense',
  drill_purchase_expenses: 'expense',
  'ausgaben_für_bohrerkauf': 'expense',
  'كل_سته_وتسعين_شهر': 'every_96_months', 'كل_ستة_وتسعين_شهر': 'every_96_months',
  every_ninety_six_months: 'every_96_months',
  'alle_sechsundneunzig_monate': 'every_96_months',
  'كل_خمسه_وتسعين_يوم': 'every_95_days', 'كل_خمسة_وتسعين_يوم': 'every_95_days',
  every_ninety_five_days: 'every_95_days',
  'alle_fünfundneunzig_tage': 'every_95_days',
  'كل_واحد_وتلاتين_سنه_وست_شهور': 'every_378_months', 'كل_واحد_وتلاتين_سنة_وست_شهور': 'every_378_months',
  'كل_واحد_وثلاثين_سنه_وست_شهور': 'every_378_months', 'كل_واحد_وثلاثين_سنة_وست_شهور': 'every_378_months',
  every_thirty_one_years_and_six_months: 'every_378_months',
  'alle_einunddreißig_jahre_und_sechs_monate': 'every_378_months',
};
// R104: قبضت مبلغ القمة كاملا re-billed, لسه فلوس
// الحصة ما اتقيدتليش خالص owing, دفع خمسة وتلاتين
// تمن الحصة بس partial, حضر من لحظة بداية الاجتماع
// present, ما حضرش الاجتماع النهاردة خالص absent,
// درس لايف عبر ويرباي online, وجاهية في مقر
// المدرسة النمساوية offline, اتوقف من جدول الحصص
// cancelled, اجتماع مجاني تماما exempt, دخل بيع
// المسرحيات الصوتية/مصاريف شراء الأزاميل finance
// categories, كل خمسة وتسعين شهر/أربعة وتسعين
// يوم/تلاتين سنة وست شهور frequencies.
const R104_TOK: Record<string, string> = {
  'قبضت_مبلغ_القمه_كاملا': 'paid', 'قبضت_مبلغ_القمة_كاملا': 'paid',
  'استلمت_مبلغ_القمه_كاملا': 'paid', 'استلمت_مبلغ_القمة_كاملا': 'paid',
  collected_the_summit_amount_fully: 'paid',
  received_the_summit_amount_fully: 'paid',
  received_the_summit_amount_completely: 'paid',
  'gipfelbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتقيدتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتقيدتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتقيدتليش_خالص': 'not_paid',
  session_money_has_still_not_been_booked_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_booked_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_gebucht_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_gebucht_worden': 'not_paid',
  'دفع_خمسه_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_خمسة_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_خمسه_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_خمسة_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_fifth_of_the_lesson_price: 'partial',
  'nur_ein_fünfunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الاجتماع': 'present', 'حضر_من_لحظة_بداية_الاجتماع': 'present',
  present_from_the_moment_the_meeting_started: 'present',
  ab_dem_moment_des_besprechungsstarts_anwesend: 'present',
  'ما_حضرش_الاجتماع_النهارده_خالص': 'absent', 'ما_حضرش_الاجتماع_النهاردة_خالص': 'absent',
  did_not_attend_the_meeting_at_all_today: 'absent',
  'war_überhaupt_nicht_in_der_heutigen_besprechung': 'absent',
  'درس_لايف_عبر_ويرباي': 'online', 'حصه_لايف_عبر_ويرباي': 'online',
  'حصة_لايف_عبر_ويرباي': 'online', 'درس_مباشر_عبر_ويرباي': 'online',
  'درس_لايف_علي_ويرباي': 'online', 'درس_لايف_على_ويرباي': 'online',
  live_lesson_via_whereby: 'online',
  online_lesson_via_whereby: 'online',
  'live_stunde_über_whereby': 'online',
  'online_stunde_über_whereby': 'online',
  'وجاهيه_في_مقر_المدرسه_النمساويه': 'offline', 'وجاهية_في_مقر_المدرسة_النمساوية': 'offline',
  'حضوري_في_مقر_المدرسه_النمساويه': 'offline', 'حضوري_في_مقر_المدرسة_النمساوية': 'offline',
  face_to_face_at_the_austrian_school: 'offline',
  'präsenz_in_der_österreichischen_schule': 'offline',
  'اتوقف_من_جدول_الحصص': 'cancelled',
  'اتوقف_من_الجدول': 'cancelled',
  was_stopped_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_gestoppt_worden': 'cancelled',
  'اجتماع_مجاني_تماما': 'exempted',
  completely_free_meeting: 'exempted', wholly_free_meeting: 'exempted',
  'völlig_kostenlose_besprechung': 'exempted',
  'gänzlich_kostenlose_besprechung': 'exempted',
  'دخل_بيع_المسرحيات_الصوتيه': 'income', 'دخل_بيع_المسرحيات_الصوتية': 'income',
  audio_play_sales_income: 'income',
  'einnahmen_aus_verkauf_von_hörspielen': 'income',
  'مصاريف_شراء_الأزاميل': 'expense', 'مصاريف_شراء_الازاميل': 'expense',
  chisel_purchase_expenses: 'expense',
  'ausgaben_für_meißelkauf': 'expense',
  'كل_خمسه_وتسعين_شهر': 'every_95_months', 'كل_خمسة_وتسعين_شهر': 'every_95_months',
  every_ninety_five_months: 'every_95_months',
  'alle_fünfundneunzig_monate': 'every_95_months',
  'كل_أربعه_وتسعين_يوم': 'every_94_days', 'كل_أربعة_وتسعين_يوم': 'every_94_days',
  'كل_اربعه_وتسعين_يوم': 'every_94_days', 'كل_اربعة_وتسعين_يوم': 'every_94_days',
  every_ninety_four_days: 'every_94_days',
  'alle_vierundneunzig_tage': 'every_94_days',
  'كل_تلاتين_سنه_وست_شهور': 'every_366_months', 'كل_تلاتين_سنة_وست_شهور': 'every_366_months',
  'كل_ثلاثين_سنه_وست_شهور': 'every_366_months', 'كل_ثلاثين_سنة_وست_شهور': 'every_366_months',
  every_thirty_years_and_six_months: 'every_366_months',
  'alle_dreißig_jahre_und_sechs_monate': 'every_366_months',
};
// R103: قبضت مبلغ الورشة كاملا re-billed, لسه فلوس
// الحصة ما اتسجلتليش خالص owing, دفع أربعة وتلاتين
// تمن الحصة بس partial, حضر من لحظة بداية القمة
// present, ما حضرش القمة النهاردة خالص absent,
// درس لايف عبر سلاك online, وجاهية في مقر
// المدرسة الأسترالية offline, اتكنسل من جدول الحصص
// cancelled, قمة مجانية تماما exempt, دخل بيع
// الروايات الصوتية/مصاريف شراء الكماشات finance
// categories, كل أربعة وتسعين شهر/تلاتة وتسعين
// يوم/تسعة وعشرين سنة وست شهور frequencies.
const R103_TOK: Record<string, string> = {
  'قبضت_مبلغ_الورشه_كاملا': 'paid', 'قبضت_مبلغ_الورشة_كاملا': 'paid',
  'استلمت_مبلغ_الورشه_كاملا': 'paid', 'استلمت_مبلغ_الورشة_كاملا': 'paid',
  collected_the_workshop_amount_fully: 'paid',
  received_the_workshop_amount_fully: 'paid',
  received_the_workshop_amount_completely: 'paid',
  'workshopbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتسجلتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتسجلتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتسجلتليش_خالص': 'not_paid',
  session_money_has_still_not_been_recorded_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_recorded_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_verbucht_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_verbucht_worden': 'not_paid',
  'دفع_أربعه_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_أربعة_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_اربعه_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_اربعة_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_أربعه_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_أربعة_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_fourth_of_the_lesson_price: 'partial',
  'nur_ein_vierunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_القمه': 'present', 'حضر_من_لحظة_بداية_القمة': 'present',
  present_from_the_moment_the_summit_started: 'present',
  ab_dem_moment_des_gipfelstarts_anwesend: 'present',
  'ما_حضرش_القمه_النهارده_خالص': 'absent', 'ما_حضرش_القمة_النهاردة_خالص': 'absent',
  did_not_attend_the_summit_at_all_today: 'absent',
  'war_überhaupt_nicht_im_heutigen_gipfel': 'absent',
  'درس_لايف_عبر_سلاك': 'online', 'حصه_لايف_عبر_سلاك': 'online',
  'حصة_لايف_عبر_سلاك': 'online', 'درس_مباشر_عبر_سلاك': 'online',
  'درس_لايف_علي_سلاك': 'online', 'درس_لايف_على_سلاك': 'online',
  live_lesson_via_slack: 'online',
  online_lesson_via_slack: 'online',
  'live_stunde_über_slack': 'online',
  'online_stunde_über_slack': 'online',
  'وجاهيه_في_مقر_المدرسه_الأستراليه': 'offline', 'وجاهية_في_مقر_المدرسة_الأسترالية': 'offline',
  'حضوري_في_مقر_المدرسه_الأستراليه': 'offline', 'حضوري_في_مقر_المدرسة_الأسترالية': 'offline',
  face_to_face_at_the_australian_school: 'offline',
  'präsenz_in_der_australischen_schule': 'offline',
  'اتكنسل_من_جدول_الحصص': 'cancelled',
  'اتكنسل_من_الجدول': 'cancelled',
  was_cancelled_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_gecancelt_worden': 'cancelled',
  'قمه_مجانيه_تماما': 'exempted', 'قمة_مجانية_تماما': 'exempted',
  completely_free_summit: 'exempted', wholly_free_summit: 'exempted',
  'völlig_kostenloser_gipfel': 'exempted',
  'gänzlich_kostenloser_gipfel': 'exempted',
  'دخل_بيع_الروايات_الصوتيه': 'income', 'دخل_بيع_الروايات_الصوتية': 'income',
  audio_novel_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audioromanen': 'income',
  'مصاريف_شراء_الكماشات': 'expense',
  pliers_purchase_expenses: 'expense',
  'ausgaben_für_zangenkauf': 'expense',
  'كل_أربعه_وتسعين_شهر': 'every_94_months', 'كل_أربعة_وتسعين_شهر': 'every_94_months',
  'كل_اربعه_وتسعين_شهر': 'every_94_months', 'كل_اربعة_وتسعين_شهر': 'every_94_months',
  every_ninety_four_months: 'every_94_months',
  'alle_vierundneunzig_monate': 'every_94_months',
  'كل_تلاته_وتسعين_يوم': 'every_93_days', 'كل_تلاتة_وتسعين_يوم': 'every_93_days',
  'كل_ثلاثه_وتسعين_يوم': 'every_93_days', 'كل_ثلاثة_وتسعين_يوم': 'every_93_days',
  every_ninety_three_days: 'every_93_days',
  'alle_dreiundneunzig_tage': 'every_93_days',
  'كل_تسعه_وعشرين_سنه_وست_شهور': 'every_354_months', 'كل_تسعة_وعشرين_سنة_وست_شهور': 'every_354_months',
  every_twenty_nine_years_and_six_months: 'every_354_months',
  alle_neunundzwanzig_jahre_und_sechs_monate: 'every_354_months',
};
// R102: قبضت مبلغ الندوة كاملا re-billed, لسه فلوس
// الحصة ما بانتليش خالص owing, دفع تلاتة وتلاتين
// تمن الحصة بس partial, حضر من لحظة بداية المنتدى
// present, ما حضرش المنتدى النهاردة خالص absent,
// درس لايف عبر بيج بلو باتن online, وجاهية في مقر
// المدرسة السويسرية offline, اترفع من جدول الحصص
// cancelled, منتدى مجاني تماما exempt, دخل بيع
// القصص الصوتية/مصاريف شراء المفكات finance
// categories, كل تلاتة وتسعين شهر/اتنين وتسعين
// يوم/تمانية وعشرين سنة وست شهور frequencies.
const R102_TOK: Record<string, string> = {
  'قبضت_مبلغ_الندوه_كاملا': 'paid', 'قبضت_مبلغ_الندوة_كاملا': 'paid',
  'استلمت_مبلغ_الندوه_كاملا': 'paid', 'استلمت_مبلغ_الندوة_كاملا': 'paid',
  collected_the_symposium_amount_fully: 'paid',
  received_the_symposium_amount_fully: 'paid',
  received_the_symposium_amount_completely: 'paid',
  'symposiumsbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_بانتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_بانتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_بانتليش_خالص': 'not_paid',
  session_money_has_still_not_appeared_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_appeared_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_erschienen': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_erschienen': 'not_paid',
  'دفع_تلاته_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_تلاتة_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_ثلاثه_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_ثلاثة_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_third_of_the_lesson_price: 'partial',
  'nur_ein_dreiunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_المنتدي': 'present', 'حضر_من_لحظة_بداية_المنتدى': 'present',
  present_from_the_moment_the_forum_started: 'present',
  ab_dem_moment_des_forumstarts_anwesend: 'present',
  'ما_حضرش_المنتدي_النهارده_خالص': 'absent', 'ما_حضرش_المنتدى_النهاردة_خالص': 'absent',
  did_not_attend_the_forum_at_all_today: 'absent',
  'war_überhaupt_nicht_im_heutigen_forum': 'absent',
  'درس_لايف_عبر_بيج_بلو_باتن': 'online', 'حصه_لايف_عبر_بيج_بلو_باتن': 'online',
  'حصة_لايف_عبر_بيج_بلو_باتن': 'online', 'درس_مباشر_عبر_بيج_بلو_باتن': 'online',
  'درس_لايف_علي_بيج_بلو_باتن': 'online', 'درس_لايف_على_بيج_بلو_باتن': 'online',
  live_lesson_via_bigbluebutton: 'online',
  online_lesson_via_bigbluebutton: 'online',
  'live_stunde_über_bigbluebutton': 'online',
  'online_stunde_über_bigbluebutton': 'online',
  'وجاهيه_في_مقر_المدرسه_السويسريه': 'offline', 'وجاهية_في_مقر_المدرسة_السويسرية': 'offline',
  'حضوري_في_مقر_المدرسه_السويسريه': 'offline', 'حضوري_في_مقر_المدرسة_السويسرية': 'offline',
  face_to_face_at_the_swiss_school: 'offline',
  'präsenz_in_der_schweizer_schule': 'offline',
  'اترفع_من_جدول_الحصص': 'cancelled',
  'اترفع_من_الجدول': 'cancelled',
  was_lifted_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_herausgenommen_worden': 'cancelled',
  'منتدي_مجاني_تماما': 'exempted', 'منتدى_مجاني_تماما': 'exempted',
  completely_free_forum: 'exempted', wholly_free_forum: 'exempted',
  'völlig_kostenloses_forum': 'exempted',
  'gänzlich_kostenloses_forum': 'exempted',
  'دخل_بيع_القصص_الصوتيه': 'income', 'دخل_بيع_القصص_الصوتية': 'income',
  audio_story_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audiogeschichten': 'income',
  'مصاريف_شراء_المفكات': 'expense',
  screwdriver_purchase_expenses: 'expense',
  'ausgaben_für_schraubendreherkauf': 'expense',
  'كل_تلاته_وتسعين_شهر': 'every_93_months', 'كل_تلاتة_وتسعين_شهر': 'every_93_months',
  'كل_ثلاثه_وتسعين_شهر': 'every_93_months', 'كل_ثلاثة_وتسعين_شهر': 'every_93_months',
  every_ninety_three_months: 'every_93_months',
  'alle_dreiundneunzig_monate': 'every_93_months',
  'كل_اتنين_وتسعين_يوم': 'every_92_days', 'كل_اثنين_وتسعين_يوم': 'every_92_days',
  every_ninety_two_days: 'every_92_days',
  'alle_zweiundneunzig_tage': 'every_92_days',
  'كل_تمانيه_وعشرين_سنه_وست_شهور': 'every_342_months', 'كل_تمانية_وعشرين_سنة_وست_شهور': 'every_342_months',
  'كل_ثمانيه_وعشرين_سنه_وست_شهور': 'every_342_months', 'كل_ثمانية_وعشرين_سنة_وست_شهور': 'every_342_months',
  every_twenty_eight_years_and_six_months: 'every_342_months',
  alle_achtundzwanzig_jahre_und_sechs_monate: 'every_342_months',
};
// R101: قبضت مبلغ المحاضرة كاملا re-billed, لسه فلوس
// الحصة ما ظهرتليش خالص owing, دفع اتنين وتلاتين
// تمن الحصة بس partial, حضر من لحظة بداية الملتقى
// present, ما حضرش الملتقى النهاردة خالص absent,
// درس لايف عبر جيتسي online, وجاهية في مقر
// المدرسة البلجيكية offline, انسحب من جدول الحصص
// cancelled, نشاط مجاني تماما exempt, دخل بيع
// الألعاب الصوتية/مصاريف شراء المطارق finance
// categories, كل اتنين وتسعين شهر/واحد وتسعين
// يوم/سبعة وعشرين سنة وست شهور frequencies.
const R101_TOK: Record<string, string> = {
  'قبضت_مبلغ_المحاضره_كاملا': 'paid', 'قبضت_مبلغ_المحاضرة_كاملا': 'paid',
  'استلمت_مبلغ_المحاضره_كاملا': 'paid', 'استلمت_مبلغ_المحاضرة_كاملا': 'paid',
  collected_the_seminar_amount_fully: 'paid',
  received_the_seminar_amount_fully: 'paid',
  received_the_seminar_amount_completely: 'paid',
  'seminarbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_ظهرتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_ظهرتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_ظهرتليش_خالص': 'not_paid',
  session_money_has_still_not_shown_up_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_shown_up_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgetaucht': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_aufgetaucht': 'not_paid',
  'دفع_اتنين_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_اتنين_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_اثنين_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_اثنين_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_second_of_the_lesson_price: 'partial',
  'nur_ein_zweiunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الملتقي': 'present', 'حضر_من_لحظة_بداية_الملتقى': 'present',
  present_from_the_moment_the_gathering_started: 'present',
  ab_dem_moment_des_treffenstarts_anwesend: 'present',
  'ما_حضرش_الملتقي_النهارده_خالص': 'absent', 'ما_حضرش_الملتقى_النهاردة_خالص': 'absent',
  did_not_attend_the_gathering_at_all_today: 'absent',
  'war_überhaupt_nicht_im_heutigen_treffen': 'absent',
  'درس_لايف_عبر_جيتسي': 'online', 'حصه_لايف_عبر_جيتسي': 'online',
  'حصة_لايف_عبر_جيتسي': 'online', 'درس_مباشر_عبر_جيتسي': 'online',
  'درس_لايف_علي_جيتسي': 'online', 'درس_لايف_على_جيتسي': 'online',
  live_lesson_via_jitsi: 'online',
  online_lesson_via_jitsi: 'online',
  'live_stunde_über_jitsi': 'online',
  'online_stunde_über_jitsi': 'online',
  'وجاهيه_في_مقر_المدرسه_البلجيكيه': 'offline', 'وجاهية_في_مقر_المدرسة_البلجيكية': 'offline',
  'حضوري_في_مقر_المدرسه_البلجيكيه': 'offline', 'حضوري_في_مقر_المدرسة_البلجيكية': 'offline',
  face_to_face_at_the_belgian_school: 'offline',
  'präsenz_in_der_belgischen_schule': 'offline',
  'انسحب_من_جدول_الحصص': 'cancelled',
  'انسحب_من_الجدول': 'cancelled',
  was_withdrawn_from_the_schedule: 'cancelled',
  'aus_dem_stundenplan_zurückgezogen_worden': 'cancelled',
  'نشاط_مجاني_تماما': 'exempted',
  completely_free_activity: 'exempted', wholly_free_activity: 'exempted',
  'völlig_kostenlose_aktivität': 'exempted',
  'gänzlich_kostenlose_aktivität': 'exempted',
  'دخل_بيع_الألعاب_الصوتيه': 'income', 'دخل_بيع_الألعاب_الصوتية': 'income',
  audio_game_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audiospielen': 'income',
  'مصاريف_شراء_المطارق': 'expense',
  hammer_purchase_expenses: 'expense',
  'ausgaben_für_hammerkauf': 'expense',
  'كل_اتنين_وتسعين_شهر': 'every_92_months', 'كل_اثنين_وتسعين_شهر': 'every_92_months',
  every_ninety_two_months: 'every_92_months',
  'alle_zweiundneunzig_monate': 'every_92_months',
  'كل_واحد_وتسعين_يوم': 'every_91_days',
  every_ninety_one_days: 'every_91_days',
  'alle_einundneunzig_tage': 'every_91_days',
  'كل_سبعه_وعشرين_سنه_وست_شهور': 'every_330_months', 'كل_سبعة_وعشرين_سنة_وست_شهور': 'every_330_months',
  every_twenty_seven_years_and_six_months: 'every_330_months',
  alle_siebenundzwanzig_jahre_und_sechs_monate: 'every_330_months',
};
// R100: قبضت مبلغ الجلسة كاملا re-billed, لسه فلوس
// الحصة ما نزلتليش خالص owing, دفع واحد وتلاتين
// تمن الحصة بس partial, حضر من لحظة بداية المؤتمر
// present, ما حضرش المؤتمر النهاردة خالص absent,
// درس لايف عبر هوبين online, وجاهية في مقر
// المدرسة الهولندية offline, انشطب من جدول الحصص
// cancelled, دورة مجانية تماما exempt, دخل بيع
// الإملاءات الصوتية/مصاريف شراء المناشير finance
// categories, كل واحد وتسعين شهر/تسعين يوم/ستة
// وعشرين سنة وست شهور frequencies.
const R100_TOK: Record<string, string> = {
  'قبضت_مبلغ_الجلسه_كاملا': 'paid', 'قبضت_مبلغ_الجلسة_كاملا': 'paid',
  'استلمت_مبلغ_الجلسه_كاملا': 'paid', 'استلمت_مبلغ_الجلسة_كاملا': 'paid',
  collected_the_lecture_amount_fully: 'paid',
  received_the_lecture_amount_fully: 'paid',
  received_the_lecture_amount_completely: 'paid',
  'vortragsbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_نزلتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_نزلتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_نزلتليش_خالص': 'not_paid',
  session_money_has_still_not_landed_with_me_at_all: 'not_paid',
  lesson_money_has_still_not_landed_with_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_gelandet': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_gelandet': 'not_paid',
  'دفع_واحد_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_واحد_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_واحد_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_واحد_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_first_of_the_lesson_price: 'partial',
  'nur_ein_einunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_المؤتمر': 'present', 'حضر_من_لحظة_بداية_المؤتمر': 'present',
  present_from_the_moment_the_conference_started: 'present',
  ab_dem_moment_des_konferenzstarts_anwesend: 'present',
  'ما_حضرش_المؤتمر_النهارده_خالص': 'absent', 'ما_حضرش_المؤتمر_النهاردة_خالص': 'absent',
  did_not_attend_the_conference_at_all_today: 'absent',
  'war_überhaupt_nicht_in_der_heutigen_konferenz': 'absent',
  'درس_لايف_عبر_هوبين': 'online', 'حصه_لايف_عبر_هوبين': 'online',
  'حصة_لايف_عبر_هوبين': 'online', 'درس_مباشر_عبر_هوبين': 'online',
  'درس_لايف_علي_هوبين': 'online', 'درس_لايف_على_هوبين': 'online',
  live_lesson_via_hopin: 'online',
  online_lesson_via_hopin: 'online',
  'live_stunde_über_hopin': 'online',
  'online_stunde_über_hopin': 'online',
  'وجاهيه_في_مقر_المدرسه_الهولنديه': 'offline', 'وجاهية_في_مقر_المدرسة_الهولندية': 'offline',
  'حضوري_في_مقر_المدرسه_الهولنديه': 'offline', 'حضوري_في_مقر_المدرسة_الهولندية': 'offline',
  face_to_face_at_the_dutch_school: 'offline',
  'präsenz_in_der_niederländischen_schule': 'offline',
  'انشطب_من_جدول_الحصص': 'cancelled',
  'انشطب_من_الجدول': 'cancelled',
  struck_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_herausgestrichen_worden': 'cancelled',
  'دوره_مجانيه_تماما': 'exempted', 'دورة_مجانية_تماما': 'exempted',
  'völlig_kostenloser_kurs': 'exempted',
  'دخل_بيع_الإملاءات_الصوتيه': 'income', 'دخل_بيع_الإملاءات_الصوتية': 'income',
  audio_dictation_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audiodiktaten': 'income',
  'مصاريف_شراء_المناشير': 'expense',
  saw_purchase_expenses: 'expense',
  'ausgaben_für_sägekauf': 'expense',
  'كل_واحد_وتسعين_شهر': 'every_91_months',
  every_ninety_one_months: 'every_91_months',
  'alle_einundneunzig_monate': 'every_91_months',
  'كل_تسعين_يوم': 'every_90_days',
  every_ninety_days: 'every_90_days',
  'alle_neunzig_tage': 'every_90_days',
  'كل_سته_وعشرين_سنه_وست_شهور': 'every_318_months', 'كل_ستة_وعشرين_سنة_وست_شهور': 'every_318_months',
  every_twenty_six_years_and_six_months: 'every_318_months',
  alle_sechsundzwanzig_jahre_und_sechs_monate: 'every_318_months',
};
const R99_TOK: Record<string, string> = {
  'قبضت_مبلغ_الدرس_كاملا': 'paid',
  'استلمت_مبلغ_الدرس_كاملا': 'paid',
  collected_the_lesson_amount_fully: 'paid',
  received_the_session_amount_fully: 'paid',
  received_the_session_amount_completely: 'paid',
  'sitzungsbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_جاتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_جاتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_جاتليش_خالص': 'not_paid',
  session_money_has_still_not_come_to_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_eingetroffen': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_eingetroffen': 'not_paid',
  'دفع_تلاتين_تمن_الحصه_بس': 'partial', 'دفع_تلاتين_تمن_الحصة_بس': 'partial',
  'دفع_ثلاثين_تمن_الحصه_بس': 'partial', 'دفع_ثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirtieth_of_the_lesson_price: 'partial',
  'nur_ein_dreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الورشه': 'present', 'حضر_من_لحظة_بداية_الورشة': 'present',
  present_from_the_moment_the_workshop_started: 'present',
  ab_dem_moment_des_workshopstarts_anwesend: 'present',
  'ما_حضرش_الورشه_النهارده_خالص': 'absent', 'ما_حضرش_الورشة_النهاردة_خالص': 'absent',
  did_not_attend_the_workshop_at_all_today: 'absent',
  'war_überhaupt_nicht_im_heutigen_workshop': 'absent',
  'درس_لايف_عبر_لايف_ستورم': 'online', 'حصه_لايف_عبر_لايف_ستورم': 'online',
  'حصة_لايف_عبر_لايف_ستورم': 'online', 'درس_مباشر_عبر_لايف_ستورم': 'online',
  'درس_لايف_علي_لايف_ستورم': 'online', 'درس_لايف_على_لايف_ستورم': 'online',
  live_lesson_via_livestorm: 'online',
  online_lesson_via_livestorm: 'online',
  'live_stunde_über_livestorm': 'online',
  'online_stunde_über_livestorm': 'online',
  'وجاهيه_في_مقر_المدرسه_الصينيه': 'offline', 'وجاهية_في_مقر_المدرسة_الصينية': 'offline',
  'حضوري_في_مقر_المدرسه_الصينيه': 'offline', 'حضوري_في_مقر_المدرسة_الصينية': 'offline',
  face_to_face_at_the_chinese_school: 'offline',
  'präsenz_in_der_chinesischen_schule': 'offline',
  'انمسح_من_جدول_الحصص': 'cancelled',
  'انمسح_من_الجدول': 'cancelled',
  was_wiped_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_gewischt_worden': 'cancelled',
  'حلقه_مجانيه_تماما': 'exempted', 'حلقة_مجانية_تماما': 'exempted',
  completely_free_circle: 'exempted', wholly_free_circle: 'exempted',
  'völlig_kostenloser_kreis': 'exempted',
  'gänzlich_kostenloser_kreis': 'exempted',
  'دخل_بيع_التلخيصات_الصوتيه': 'income', 'دخل_بيع_التلخيصات_الصوتية': 'income',
  audio_summary_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audiozusammenfassungen': 'income',
  'مصاريف_شراء_المثلثات': 'expense',
  set_square_purchase_expenses: 'expense',
  'ausgaben_für_geodreieckkauf': 'expense',
  'كل_تسعين_شهر': 'every_90_months',
  every_ninety_months: 'every_90_months',
  'alle_neunzig_monate': 'every_90_months',
  'كل_تسعه_وتمانين_يوم': 'every_89_days', 'كل_تسعة_وتمانين_يوم': 'every_89_days',
  'كل_تسعه_وثمانين_يوم': 'every_89_days', 'كل_تسعة_وثمانين_يوم': 'every_89_days',
  every_eighty_nine_days: 'every_89_days',
  'alle_neunundachtzig_tage': 'every_89_days',
  'كل_خمسه_وعشرين_سنه_وست_شهور': 'every_306_months', 'كل_خمسة_وعشرين_سنة_وست_شهور': 'every_306_months',
  every_twenty_five_years_and_six_months: 'every_306_months',
  alle_fünfundzwanzig_jahre_und_sechs_monate: 'every_306_months',
};
const R98_TOK: Record<string, string> = {
  'استلمت_مبلغ_الدرس_بالكامل': 'paid',
  'قبضت_مبلغ_الدرس_بالكامل': 'paid',
  received_the_lesson_amount_fully: 'paid',
  received_the_lesson_amount_completely: 'paid',
  'stundenbetrag_vollständig_bekommen': 'paid',
  'stundenbetrag_vollständig_eingezogen': 'paid',
  'لسه_فلوس_الحصه_ما_وصلتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_وصلتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_وصلتليش_خالص': 'not_paid',
  session_money_has_still_not_reached_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_angekommen': 'not_paid',
  'دفع_تسعه_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_تسعة_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_ninth_of_the_lesson_price: 'partial',
  'nur_ein_neunundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الندوه': 'present', 'حضر_من_لحظة_بداية_الندوة': 'present',
  present_from_the_moment_the_seminar_started: 'present',
  ab_dem_moment_des_seminarstarts_anwesend: 'present',
  'ما_حضرش_الندوه_النهارده_خالص': 'absent', 'ما_حضرش_الندوة_النهاردة_خالص': 'absent',
  did_not_attend_the_seminar_at_all_today: 'absent',
  'war_überhaupt_nicht_im_heutigen_seminar': 'absent',
  'درس_لايف_عبر_تشايم': 'online', 'حصه_لايف_عبر_تشايم': 'online',
  'حصة_لايف_عبر_تشايم': 'online', 'درس_مباشر_عبر_تشايم': 'online',
  'درس_لايف_علي_تشايم': 'online', 'درس_لايف_على_تشايم': 'online',
  live_lesson_via_chime: 'online',
  online_lesson_via_chime: 'online',
  'live_stunde_über_chime': 'online',
  'online_stunde_über_chime': 'online',
  'وجاهيه_في_مقر_المدرسه_الكوريه': 'offline', 'وجاهية_في_مقر_المدرسة_الكورية': 'offline',
  'حضوري_في_مقر_المدرسه_الكوريه': 'offline', 'حضوري_في_مقر_المدرسة_الكورية': 'offline',
  face_to_face_at_the_korean_school: 'offline',
  'präsenz_in_der_koreanischen_schule': 'offline',
  'انلغي_من_جدول_الحصص': 'cancelled', 'انلغى_من_جدول_الحصص': 'cancelled',
  'انلغي_من_الجدول': 'cancelled', 'انلغى_من_الجدول': 'cancelled',
  was_called_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_abgesagt_worden': 'cancelled',
  'ملتقي_مجاني_تماما': 'exempted', 'ملتقى_مجاني_تماما': 'exempted',
  completely_free_conference: 'exempted', wholly_free_conference: 'exempted',
  'völlig_kostenlose_konferenz': 'exempted',
  'gänzlich_kostenlose_konferenz': 'exempted',
  'دخل_بيع_المناقشات_الصوتيه': 'income', 'دخل_بيع_المناقشات_الصوتية': 'income',
  audio_discussion_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audiodiskussionen': 'income',
  'مصاريف_شراء_المناقل': 'expense',
  protractor_purchase_expenses: 'expense',
  'ausgaben_für_winkelmesserkauf': 'expense',
  'كل_تسعه_وتمانين_شهر': 'every_89_months', 'كل_تسعة_وتمانين_شهر': 'every_89_months',
  'كل_تسعه_وثمانين_شهر': 'every_89_months', 'كل_تسعة_وثمانين_شهر': 'every_89_months',
  every_eighty_nine_months: 'every_89_months',
  'alle_neunundachtzig_monate': 'every_89_months',
  'كل_تمانيه_وتمانين_يوم': 'every_88_days', 'كل_تمانية_وتمانين_يوم': 'every_88_days',
  'كل_ثمانيه_وثمانين_يوم': 'every_88_days', 'كل_ثمانية_وثمانين_يوم': 'every_88_days',
  every_eighty_eight_days: 'every_88_days',
  'alle_achtundachtzig_tage': 'every_88_days',
  'كل_أربعه_وعشرين_سنه_وست_شهور': 'every_294_months', 'كل_أربعة_وعشرين_سنة_وست_شهور': 'every_294_months',
  every_twenty_four_years_and_six_months: 'every_294_months',
  alle_vierundzwanzig_jahre_und_sechs_monate: 'every_294_months',
};
const R97_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحصه_بالكامل': 'paid', 'قبضت_مبلغ_الحصة_بالكامل': 'paid',
  collected_the_session_amount_fully: 'paid',
  collected_the_session_amount_in_full: 'paid',
  'sitzungsbetrag_vollständig_kassiert': 'paid',
  'sitzungsbetrag_vollständig_eingezogen': 'paid',
  'لسه_فلوس_الحصه_ما_اتبعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتبعتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتبعتليش_خالص': 'not_paid',
  session_money_has_still_not_been_sent_to_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_sent_to_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_gesendet_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_gesendet_worden': 'not_paid',
  'دفع_تمانيه_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_تمانية_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_eighth_of_the_lesson_price: 'partial',
  'nur_ein_achtundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_المحاضره': 'present', 'حضر_من_لحظة_بداية_المحاضرة': 'present',
  present_from_the_moment_the_lecture_started: 'present',
  ab_dem_moment_des_vorlesungsstarts_anwesend: 'present',
  'ما_حضرش_المحاضره_النهارده_خالص': 'absent', 'ما_حضرش_المحاضرة_النهاردة_خالص': 'absent',
  did_not_attend_the_lecture_at_all_today: 'absent',
  'war_überhaupt_nicht_in_der_heutigen_vorlesung': 'absent',
  'درس_لايف_عبر_جوتو': 'online', 'حصه_لايف_عبر_جوتو': 'online',
  'حصة_لايف_عبر_جوتو': 'online', 'درس_مباشر_عبر_جوتو': 'online',
  'درس_لايف_علي_جوتو': 'online', 'درس_لايف_على_جوتو': 'online',
  live_lesson_via_goto: 'online',
  online_lesson_via_goto: 'online',
  'live_stunde_über_goto': 'online',
  'online_stunde_über_goto': 'online',
  'وجاهيه_في_مقر_المدرسه_اليابانيه': 'offline', 'وجاهية_في_مقر_المدرسة_اليابانية': 'offline',
  'حضوري_في_مقر_المدرسه_اليابانيه': 'offline', 'حضوري_في_مقر_المدرسة_اليابانية': 'offline',
  face_to_face_at_the_japanese_school: 'offline',
  'präsenz_in_der_japanischen_schule': 'offline',
  'انشال_من_جدول_الحصص': 'cancelled',
  'انشال_من_الجدول': 'cancelled',
  was_taken_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_gestrichen_worden': 'cancelled',
  'معسكر_مجاني_تماما': 'exempted',
  completely_free_camp: 'exempted', wholly_free_camp: 'exempted',
  'völlig_kostenloses_camp': 'exempted',
  'gänzlich_kostenloses_camp': 'exempted',
  'دخل_بيع_الحوارات_الصوتيه': 'income', 'دخل_بيع_الحوارات_الصوتية': 'income',
  audio_dialogue_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audiodialogen': 'income',
  'مصاريف_شراء_البراجل': 'expense',
  compass_purchase_expenses: 'expense',
  'ausgaben_für_zirkelkauf': 'expense',
  'كل_تمانيه_وتمانين_شهر': 'every_88_months', 'كل_تمانية_وتمانين_شهر': 'every_88_months',
  'كل_ثمانيه_وثمانين_شهر': 'every_88_months', 'كل_ثمانية_وثمانين_شهر': 'every_88_months',
  every_eighty_eight_months: 'every_88_months',
  'alle_achtundachtzig_monate': 'every_88_months',
  'كل_سبعه_وتمانين_يوم': 'every_87_days', 'كل_سبعة_وتمانين_يوم': 'every_87_days',
  'كل_سبعه_وثمانين_يوم': 'every_87_days', 'كل_سبعة_وثمانين_يوم': 'every_87_days',
  every_eighty_seven_days: 'every_87_days',
  'alle_siebenundachtzig_tage': 'every_87_days',
  'كل_تلاته_وعشرين_سنه_وست_شهور': 'every_282_months', 'كل_تلاتة_وعشرين_سنة_وست_شهور': 'every_282_months',
  every_twenty_three_years_and_six_months: 'every_282_months',
  alle_dreiundzwanzig_jahre_und_sechs_monate: 'every_282_months',
};
// R96: استلمت فلوس الحصة بالكامل re-billed, لسه فلوس
// الحصة ما اتحولتليش خالص owing, دفع سبعة وعشرين تمن
// الحصة بس partial, حضر من لحظة بداية الجلسة
// present, ما حضرش الجلسة النهاردة خالص absent, درس
// لايف عبر فونيج online, وجاهية في مقر المدرسة
// الإسبانية offline, انحذف من جدول الحصص
// cancelled, محاضرة مجانية تماما exempt, دخل بيع
// المحادثات الصوتية/مصاريف شراء المقالم finance
// categories, كل سبعة وتمانين شهر/ستة وتمانين
// يوم/اتنين وعشرين سنة وست شهور frequencies.
const R96_TOK: Record<string, string> = {
  'استلمت_فلوس_الحصه_بالكامل': 'paid', 'استلمت_فلوس_الحصة_بالكامل': 'paid',
  'قبضت_فلوس_الحصه_بالكامل': 'paid', 'قبضت_فلوس_الحصة_بالكامل': 'paid',
  collected_the_session_money_fully: 'paid',
  collected_the_session_money_in_full: 'paid',
  'sitzungsgeld_vollständig_kassiert': 'paid',
  'sitzungsgeld_vollständig_eingezogen': 'paid',
  'لسه_فلوس_الحصه_ما_اتحولتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتحولتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتحولتليش_خالص': 'not_paid',
  session_money_has_still_not_been_transferred_to_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_transferred_to_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_überwiesen_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_überwiesen_worden': 'not_paid',
  'دفع_سبعه_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_سبعة_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_seventh_of_the_lesson_price: 'partial',
  'nur_ein_siebenundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الجلسه': 'present', 'حضر_من_لحظة_بداية_الجلسة': 'present',
  present_from_the_moment_the_session_started: 'present',
  ab_dem_moment_des_sitzungsstarts_anwesend: 'present',
  'ما_حضرش_الجلسه_النهارده_خالص': 'absent', 'ما_حضرش_الجلسة_النهاردة_خالص': 'absent',
  did_not_attend_the_session_at_all_today: 'absent',
  'war_überhaupt_nicht_in_der_heutigen_sitzung': 'absent',
  'درس_لايف_عبر_فونيج': 'online', 'حصه_لايف_عبر_فونيج': 'online',
  'حصة_لايف_عبر_فونيج': 'online', 'درس_مباشر_عبر_فونيج': 'online',
  'درس_لايف_علي_فونيج': 'online', 'درس_لايف_على_فونيج': 'online',
  live_lesson_via_vonage: 'online',
  online_lesson_via_vonage: 'online',
  'live_stunde_über_vonage': 'online',
  'online_stunde_über_vonage': 'online',
  'وجاهيه_في_مقر_المدرسه_الإسبانيه': 'offline', 'وجاهية_في_مقر_المدرسة_الإسبانية': 'offline',
  'حضوري_في_مقر_المدرسه_الإسبانيه': 'offline', 'حضوري_في_مقر_المدرسة_الإسبانية': 'offline',
  face_to_face_at_the_spanish_school: 'offline',
  'präsenz_in_der_spanischen_schule': 'offline',
  'انحذف_من_جدول_الحصص': 'cancelled',
  'انحذف_من_الجدول': 'cancelled',
  was_erased_from_the_schedule: 'cancelled',
  'aus_dem_stundenplan_gelöscht_worden': 'cancelled',
  'محاضره_مجانيه_تماما': 'exempted', 'محاضرة_مجانية_تماما': 'exempted',
  completely_free_lecture: 'exempted', wholly_free_lecture: 'exempted',
  'völlig_kostenlose_vorlesung': 'exempted',
  'gänzlich_kostenlose_vorlesung': 'exempted',
  'دخل_بيع_المحادثات_الصوتيه': 'income', 'دخل_بيع_المحادثات_الصوتية': 'income',
  audio_conversation_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audiogesprächen': 'income',
  'مصاريف_شراء_المقالم': 'expense',
  pencil_case_purchase_expenses: 'expense',
  'ausgaben_für_federmäppchenkauf': 'expense',
  'كل_سبعه_وتمانين_شهر': 'every_87_months', 'كل_سبعة_وتمانين_شهر': 'every_87_months',
  'كل_سبعه_وثمانين_شهر': 'every_87_months', 'كل_سبعة_وثمانين_شهر': 'every_87_months',
  every_eighty_seven_months: 'every_87_months',
  'alle_siebenundachtzig_monate': 'every_87_months',
  'كل_سته_وتمانين_يوم': 'every_86_days', 'كل_ستة_وتمانين_يوم': 'every_86_days',
  'كل_سته_وثمانين_يوم': 'every_86_days', 'كل_ستة_وثمانين_يوم': 'every_86_days',
  every_eighty_six_days: 'every_86_days',
  'alle_sechsundachtzig_tage': 'every_86_days',
  'كل_اتنين_وعشرين_سنه_وست_شهور': 'every_270_months', 'كل_اتنين_وعشرين_سنة_وست_شهور': 'every_270_months',
  every_twenty_two_years_and_six_months: 'every_270_months',
  alle_zweiundzwanzig_jahre_und_sechs_monate: 'every_270_months',
};
// R95: قبضت فلوس الدرس بالكامل re-billed, لسه فلوس
// الدرس ما وصلنيش خالص owing, دفع ستة وعشرين تمن
// الحصة بس partial, حضر من لحظة بداية الدرس
// present, ما حضرش الدرس النهاردة خالص absent, درس
// لايف عبر دايالباد online, وجاهية في مقر المدرسة
// الألمانية offline, اتلغى من جدول الحصص
// cancelled, ندوة مجانية تماما exempt, دخل بيع
// التدريبات الصوتية/مصاريف شراء المحايات finance
// categories, كل ستة وتمانين شهر/خمسة وتمانين
// يوم/واحد وعشرين سنة وست شهور frequencies.
const R95_TOK: Record<string, string> = {
  'قبضت_فلوس_الدرس_بالكامل': 'paid',
  'استلمت_فلوس_الدرس_بالكامل': 'paid',
  collected_the_lesson_money_fully: 'paid',
  'stundengeld_vollständig_kassiert': 'paid',
  'stundengeld_vollständig_eingezogen': 'paid',
  'لسه_فلوس_الدرس_ما_وصلنيش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_وصلنيش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_وصلنيش_خالص': 'not_paid',
  lesson_money_has_still_not_reached_me_at_all: 'not_paid',
  stundengeld_ist_bei_mir_noch_gar_nicht_angekommen: 'not_paid',
  'دفع_سته_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_ستة_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_sixth_of_the_lesson_price: 'partial',
  'nur_ein_sechsundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الدرس': 'present', 'حضر_من_لحظة_بداية_الدرس': 'present',
  present_from_the_moment_the_lesson_started: 'present',
  ab_dem_moment_des_stundenstarts_anwesend: 'present',
  'ما_حضرش_الدرس_النهارده_خالص': 'absent', 'ما_حضرش_الدرس_النهاردة_خالص': 'absent',
  did_not_attend_the_lesson_at_all_today: 'absent',
  'war_überhaupt_nicht_in_der_heutigen_stunde': 'absent',
  'درس_لايف_عبر_دايالباد': 'online', 'حصه_لايف_عبر_دايالباد': 'online',
  'حصة_لايف_عبر_دايالباد': 'online', 'درس_مباشر_عبر_دايالباد': 'online',
  'درس_لايف_علي_دايالباد': 'online', 'درس_لايف_على_دايالباد': 'online',
  live_lesson_via_dialpad: 'online',
  online_lesson_via_dialpad: 'online',
  'live_stunde_über_dialpad': 'online',
  'online_stunde_über_dialpad': 'online',
  'وجاهيه_في_مقر_المدرسه_الألمانيه': 'offline', 'وجاهية_في_مقر_المدرسة_الألمانية': 'offline',
  'حضوري_في_مقر_المدرسه_الألمانيه': 'offline', 'حضوري_في_مقر_المدرسة_الألمانية': 'offline',
  face_to_face_at_the_german_school: 'offline',
  'präsenz_in_der_deutschen_schule': 'offline',
  'اتلغي_من_جدول_الحصص': 'cancelled', 'اتلغى_من_جدول_الحصص': 'cancelled',
  'اتلغي_من_الجدول': 'cancelled', 'اتلغى_من_الجدول': 'cancelled',
  was_struck_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_entfernt_worden: 'cancelled',
  'ندوه_مجانيه_تماما': 'exempted', 'ندوة_مجانية_تماما': 'exempted',
  completely_free_seminar: 'exempted', wholly_free_seminar: 'exempted',
  'völlig_kostenloses_seminar': 'exempted',
  'gänzlich_kostenloses_seminar': 'exempted',
  'دخل_بيع_التدريبات_الصوتيه': 'income', 'دخل_بيع_التدريبات_الصوتية': 'income',
  audio_drill_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audioübungen': 'income',
  'مصاريف_شراء_المحايات': 'expense',
  eraser_purchase_expenses: 'expense',
  'ausgaben_für_radiergummikauf': 'expense',
  'كل_سته_وتمانين_شهر': 'every_86_months', 'كل_ستة_وتمانين_شهر': 'every_86_months',
  'كل_سته_وثمانين_شهر': 'every_86_months', 'كل_ستة_وثمانين_شهر': 'every_86_months',
  every_eighty_six_months: 'every_86_months',
  'alle_sechsundachtzig_monate': 'every_86_months',
  'كل_خمسه_وتمانين_يوم': 'every_85_days', 'كل_خمسة_وتمانين_يوم': 'every_85_days',
  'كل_خمسه_وثمانين_يوم': 'every_85_days', 'كل_خمسة_وثمانين_يوم': 'every_85_days',
  every_eighty_five_days: 'every_85_days',
  'alle_fünfundachtzig_tage': 'every_85_days',
  'كل_واحد_وعشرين_سنه_وست_شهور': 'every_258_months', 'كل_واحد_وعشرين_سنة_وست_شهور': 'every_258_months',
  every_twenty_one_years_and_six_months: 'every_258_months',
  alle_einundzwanzig_jahre_und_sechs_monate: 'every_258_months',
};
// R94: استلمت فلوس الدرس كاملة re-billed, لسه فلوس
// الدرس ما جاليش خالص owing, دفع خمسة وعشرين تمن
// الحصة بس partial, حضر من لحظة بداية الحصة
// present, ما حضرش الحصة النهاردة خالص absent, درس
// لايف عبر رينجسنترال online, وجاهية في مقر
// المدرسة الإيطالية offline, اتشطب من جدول الحصص
// cancelled, ورشة مجانية تماما exempt, دخل بيع
// المراجعات الصوتية/مصاريف شراء البرايات finance
// categories, كل خمسة وتمانين شهر/أربعة وتمانين
// يوم/عشرين سنة وست شهور frequencies.
const R94_TOK: Record<string, string> = {
  'استلمت_فلوس_الدرس_كامله': 'paid', 'استلمت_فلوس_الدرس_كاملة': 'paid',
  'قبضت_فلوس_الدرس_كامله': 'paid', 'قبضت_فلوس_الدرس_كاملة': 'paid',
  collected_the_lesson_money_completely: 'paid',
  'stundengeld_vollständig_erhalten': 'paid',
  stundengeld_komplett_erhalten: 'paid',
  'لسه_فلوس_الدرس_ما_جاليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_جاليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_جاليش_خالص': 'not_paid',
  lesson_money_has_still_not_come_to_me_at_all: 'not_paid',
  stundengeld_ist_bei_mir_immer_noch_gar_nicht_eingetroffen: 'not_paid',
  'دفع_خمسه_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_خمسة_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_fifth_of_the_lesson_price: 'partial',
  'nur_ein_fünfundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الحصه': 'present', 'حضر_من_لحظة_بداية_الحصة': 'present',
  present_from_the_moment_the_lesson_began: 'present',
  ab_dem_moment_des_stundenbeginns_anwesend: 'present',
  'ما_حضرش_الحصه_النهارده_خالص': 'absent', 'ما_حضرش_الحصة_النهاردة_خالص': 'absent',
  did_not_attend_the_lesson_today_at_all: 'absent',
  'war_heute_überhaupt_nicht_in_der_stunde': 'absent',
  'درس_لايف_عبر_رينجسنترال': 'online', 'حصه_لايف_عبر_رينجسنترال': 'online',
  'حصة_لايف_عبر_رينجسنترال': 'online', 'درس_مباشر_عبر_رينجسنترال': 'online',
  'درس_لايف_علي_رينجسنترال': 'online', 'درس_لايف_على_رينجسنترال': 'online',
  live_lesson_via_ringcentral: 'online',
  online_lesson_via_ringcentral: 'online',
  'live_stunde_über_ringcentral': 'online',
  'online_stunde_über_ringcentral': 'online',
  'وجاهيه_في_مقر_المدرسه_الإيطاليه': 'offline', 'وجاهية_في_مقر_المدرسة_الإيطالية': 'offline',
  'حضوري_في_مقر_المدرسه_الإيطاليه': 'offline', 'حضوري_في_مقر_المدرسة_الإيطالية': 'offline',
  face_to_face_at_the_italian_school: 'offline',
  'präsenz_in_der_italienischen_schule': 'offline',
  'اتشطب_من_جدول_الحصص': 'cancelled', 'اتشطب_من_الجدول': 'cancelled',
  was_struck_off_the_lesson_timetable: 'cancelled',
  aus_dem_stundenplan_durchgestrichen: 'cancelled',
  'ورشه_مجانيه_تماما': 'exempted', 'ورشة_مجانية_تماما': 'exempted',
  completely_free_workshop: 'exempted', wholly_free_workshop: 'exempted',
  'völlig_kostenloser_workshop': 'exempted',
  'gänzlich_kostenloser_workshop': 'exempted',
  'دخل_بيع_المراجعات_الصوتيه': 'income', 'دخل_بيع_المراجعات_الصوتية': 'income',
  audio_revision_sales_income: 'income',
  einnahmen_aus_verkauf_von_audiowiederholungen: 'income',
  'مصاريف_شراء_البرايات': 'expense',
  sharpener_purchase_expenses: 'expense',
  'ausgaben_für_anspitzerkauf': 'expense',
  'كل_خمسه_وتمانين_شهر': 'every_85_months', 'كل_خمسة_وتمانين_شهر': 'every_85_months',
  'كل_خمسه_وثمانين_شهر': 'every_85_months', 'كل_خمسة_وثمانين_شهر': 'every_85_months',
  every_eighty_five_months: 'every_85_months',
  'alle_fünfundachtzig_monate': 'every_85_months',
  'كل_أربعه_وتمانين_يوم': 'every_84_days', 'كل_أربعة_وتمانين_يوم': 'every_84_days',
  'كل_اربعه_وثمانين_يوم': 'every_84_days', 'كل_اربعة_وثمانين_يوم': 'every_84_days',
  every_eighty_four_days: 'every_84_days',
  alle_vierundachtzig_tage: 'every_84_days',
  'كل_عشرين_سنه_وست_شهور': 'every_246_months', 'كل_عشرين_سنة_وست_شهور': 'every_246_months',
  every_twenty_years_and_six_months: 'every_246_months',
  alle_zwanzig_jahre_und_sechs_monate: 'every_246_months',
};
// R93: قبضت مبلغ الحصة كاملة re-billed, لسه مبلغ
// الحصة ما وصلنيش خالص owing kin (AR already read
// R91 — ما جاليش/EN come/DE eingetroffen fresh),
// دفع أربعة وعشرين تمن الحصة بس partial, حضر من
// أول دقيقة في الحصة present kin (already read —
// DE von Anfang fresh), ما جاش الحصة النهاردة
// خالص absent, درس لايف عبر زوهو online, وجاهية
// في مقر المدرسة الفرنسية offline, اتمسح من جدول
// الحصص cancelled, تدريب مجاني تماما exempt kin
// (AR already read R89 — EN completely/DE völlig
// fresh), دخل بيع الشروحات الصوتية/مصاريف شراء
// المساطر finance categories, كل أربعة وتمانين
// شهر/تلاتة وتمانين يوم/تسعتاشر سنة وست شهور
// frequencies.
const R93_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحصه_كامله': 'paid', 'قبضت_مبلغ_الحصة_كاملة': 'paid',
  collected_the_lesson_amount_completely: 'paid',
  collected_the_full_lesson_amount: 'paid',
  'stundenbetrag_gänzlich_kassiert': 'paid',
  'لسه_مبلغ_الحصه_ما_جاليش_خالص': 'not_paid', 'لسه_مبلغ_الحصة_ما_جاليش_خالص': 'not_paid',
  lesson_amount_has_still_not_come_to_me_at_all: 'not_paid',
  stundenbetrag_ist_bei_mir_immer_noch_gar_nicht_eingetroffen: 'not_paid',
  'دفع_أربعه_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_أربعة_وعشرين_تمن_الحصة_بس': 'partial',
  'دفع_اربعه_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_اربعة_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_fourth_of_the_lesson_price: 'partial',
  'nur_ein_vierundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  von_anfang_der_stunde_an_anwesend: 'present',
  'ما_جاش_الحصه_النهارده_خالص': 'absent', 'ما_جاش_الحصة_النهاردة_خالص': 'absent',
  never_came_to_the_lesson_today_at_all: 'absent',
  'kam_heute_überhaupt_nicht_zur_stunde': 'absent',
  'درس_لايف_عبر_زوهو': 'online', 'حصه_لايف_عبر_زوهو': 'online',
  'حصة_لايف_عبر_زوهو': 'online', 'درس_مباشر_عبر_زوهو': 'online',
  'درس_لايف_علي_زوهو': 'online', 'درس_لايف_على_زوهو': 'online',
  live_lesson_via_zoho: 'online',
  online_lesson_via_zoho: 'online',
  'live_stunde_über_zoho': 'online',
  'online_stunde_über_zoho': 'online',
  'وجاهيه_في_مقر_المدرسه_الفرنسيه': 'offline', 'وجاهية_في_مقر_المدرسة_الفرنسية': 'offline',
  'حضوري_في_مقر_المدرسه_الفرنسيه': 'offline', 'حضوري_في_مقر_المدرسة_الفرنسية': 'offline',
  face_to_face_at_the_french_school: 'offline',
  'präsenz_in_der_französischen_schule': 'offline',
  'اتمسح_من_جدول_الحصص': 'cancelled',
  was_erased_from_the_lesson_timetable: 'cancelled',
  aus_dem_stundenplan_ausradiert: 'cancelled',
  'تدريب_مجاني_تماما': 'exempted',
  completely_free_training: 'exempted',
  'völlig_kostenloses_training': 'exempted',
  'دخل_بيع_الشروحات_الصوتيه': 'income', 'دخل_بيع_الشروحات_الصوتية': 'income',
  audio_explanation_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audioerklärungen': 'income',
  'مصاريف_شراء_المساطر': 'expense',
  ruler_purchase_expenses: 'expense',
  'ausgaben_für_linealkauf': 'expense',
  'كل_أربعه_وتمانين_شهر': 'every_84_months', 'كل_أربعة_وتمانين_شهر': 'every_84_months',
  'كل_اربعه_وثمانين_شهر': 'every_84_months', 'كل_اربعة_وثمانين_شهر': 'every_84_months',
  every_eighty_four_months: 'every_84_months',
  alle_vierundachtzig_monate: 'every_84_months',
  'كل_تلاته_وتمانين_يوم': 'every_83_days', 'كل_تلاتة_وتمانين_يوم': 'every_83_days',
  'كل_ثلاثه_وثمانين_يوم': 'every_83_days', 'كل_ثلاثة_وثمانين_يوم': 'every_83_days',
  every_eighty_three_days: 'every_83_days',
  alle_dreiundachtzig_tage: 'every_83_days',
  'كل_تسعتاشر_سنه_وست_شهور': 'every_234_months', 'كل_تسعتاشر_سنة_وست_شهور': 'every_234_months',
  every_nineteen_years_and_six_months: 'every_234_months',
  alle_neunzehn_jahre_und_sechs_monate: 'every_234_months',
};
const R92_TOK: Record<string, string> = {
  'استلمت_مبلغ_الحصه_كامله': 'paid', 'استلمت_مبلغ_الحصة_كاملة': 'paid',
  received_the_lesson_amount_in_full: 'paid',
  stundenbetrag_komplett_erhalten: 'paid',
  'لسه_مبلغ_الحصه_ما_وصلنيش_أبدا': 'not_paid', 'لسه_مبلغ_الحصة_ما_وصلنيش_أبدا': 'not_paid',
  lesson_amount_has_still_never_reached_me_at_all: 'not_paid',
  stundenbetrag_ist_bei_mir_immer_noch_nie_angekommen: 'not_paid',
  'دفع_تلاته_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_تلاتة_وعشرين_تمن_الحصة_بس': 'partial',
  'دفع_ثلاثه_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_ثلاثة_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_third_of_the_lesson_price: 'partial',
  'nur_ein_dreiundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_ثانيه_في_الحصه': 'present', 'حضر_من_أول_ثانية_في_الحصة': 'present',
  present_from_the_first_second_of_the_lesson: 'present',
  ab_der_ersten_sekunde_der_stunde_anwesend: 'present',
  'ما_طلعش_في_الحصه_النهارده_خالص': 'absent', 'ما_طلعش_في_الحصة_النهاردة_خالص': 'absent',
  never_turned_up_in_the_lesson_today_at_all: 'absent',
  'tauchte_heute_überhaupt_nicht_in_der_stunde_auf': 'absent',
  'erschien_heute_überhaupt_nicht_im_unterricht': 'absent',
  'درس_لايف_عبر_جوتوميتينج': 'online', 'حصه_لايف_عبر_جوتوميتينج': 'online',
  'حصة_لايف_عبر_جوتوميتينج': 'online', 'درس_مباشر_عبر_جوتوميتينج': 'online',
  'درس_لايف_علي_جوتوميتينج': 'online', 'درس_لايف_على_جوتوميتينج': 'online',
  'درس_لايف_عبر_جوتو_ميتينج': 'online',
  live_lesson_via_gotomeeting: 'online',
  online_lesson_via_gotomeeting: 'online',
  'live_stunde_über_gotomeeting': 'online',
  'online_stunde_über_gotomeeting': 'online',
  'وجاهيه_في_مقر_المدرسه_الكنديه': 'offline', 'وجاهية_في_مقر_المدرسة_الكندية': 'offline',
  'حضوري_في_مقر_المدرسه_الكنديه': 'offline', 'حضوري_في_مقر_المدرسة_الكندية': 'offline',
  face_to_face_at_the_canadian_school: 'offline',
  'präsenz_in_der_kanadischen_schule': 'offline',
  'اتحذف_من_جدول_الحصص': 'cancelled', 'اتحذف_من_الجدول': 'cancelled',
  was_removed_from_the_lesson_timetable: 'cancelled',
  was_deleted_from_the_timetable: 'cancelled',
  aus_dem_stundenplan_entfernt: 'cancelled',
  'aus_dem_stundenplan_gelöscht': 'cancelled',
  'منحه_مجانيه_تماما': 'exempted', 'منحة_مجانية_تماما': 'exempted',
  completely_free_grant: 'exempted', wholly_free_grant: 'exempted',
  'gänzlich_kostenloses_stipendium': 'exempted',
  'völlig_kostenloses_stipendium': 'exempted',
  'دخل_بيع_الدروس_الصوتيه': 'income', 'دخل_بيع_الدروس_الصوتية': 'income',
  audio_lesson_sales_income: 'income',
  einnahmen_aus_verkauf_von_audiostunden: 'income',
  'مصاريف_شراء_الأقلام_الحبر': 'expense',
  ink_pen_purchase_expenses: 'expense',
  'ausgaben_für_tintenstiftkauf': 'expense',
  'ausgaben_für_füllerkauf': 'expense',
  'كل_تلاته_وتمانين_شهر': 'every_83_months', 'كل_تلاتة_وتمانين_شهر': 'every_83_months',
  'كل_ثلاثه_وثمانين_شهر': 'every_83_months', 'كل_ثلاثة_وثمانين_شهر': 'every_83_months',
  every_eighty_three_months: 'every_83_months',
  alle_dreiundachtzig_monate: 'every_83_months',
  'كل_اتنين_وتمانين_يوم': 'every_82_days', 'كل_اتنين_وثمانين_يوم': 'every_82_days',
  every_eighty_two_days: 'every_82_days',
  alle_zweiundachtzig_tage: 'every_82_days',
  'كل_تمنتاشر_سنه_وست_شهور': 'every_222_months', 'كل_تمنتاشر_سنة_وست_شهور': 'every_222_months',
  'كل_ثمانتاشر_سنه_وست_شهور': 'every_222_months', 'كل_ثمانتاشر_سنة_وست_شهور': 'every_222_months',
  every_eighteen_years_and_six_months: 'every_222_months',
  alle_achtzehn_jahre_und_sechs_monate: 'every_222_months',
};
// R91: قبضت مبلغ الحصة كامل re-billed, لسه مبلغ
// الحصة ما وصلنيش خالص owing (لسه تمن الحصة ما
// وصلنيش أبدا already read R89 — neighbour), دفع
// اتنين وعشرين تمن الحصة بس partial, حضر من أول
// دقيقة في الحصة present (حضر من أول لحظة R89 kin),
// ما بانش في الحصة النهاردة خالص absent, درس لايف
// عبر بلوجينز online, وجاهية في مقر المدرسة
// الأمريكية offline, اتشال من الجدول cancelled
// (already read — DE herausgenommen fresh), برنامج
// مجاني تماما exempt, دخل بيع المحاضرات الصوتية/
// مصاريف شراء الطباشير finance categories, كل اتنين
// وتمانين شهر/واحد وتمانين يوم/سبعتاشر سنة وست
// شهور frequencies.
const R91_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحصه_كامل': 'paid', 'قبضت_مبلغ_الحصة_كامل': 'paid',
  collected_the_lesson_amount_in_full: 'paid',
  stundenbetrag_komplett_kassiert: 'paid',
  'لسه_مبلغ_الحصه_ما_وصلنيش_خالص': 'not_paid', 'لسه_مبلغ_الحصة_ما_وصلنيش_خالص': 'not_paid',
  lesson_amount_has_still_not_reached_me_at_all: 'not_paid',
  stundenbetrag_ist_bei_mir_noch_gar_nicht_angekommen: 'not_paid',
  stundenbetrag_ist_bei_mir_noch_nie_angekommen: 'not_paid',
  'دفع_اتنين_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_اتنين_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_second_of_the_lesson_price: 'partial',
  'nur_ein_zweiundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_دقيقه_في_الحصه': 'present', 'حضر_من_أول_دقيقة_في_الحصة': 'present',
  present_from_the_first_minute_of_the_lesson: 'present',
  ab_der_ersten_minute_der_stunde_anwesend: 'present',
  'ما_بانش_في_الحصه_النهارده_خالص': 'absent', 'ما_بانش_في_الحصة_النهاردة_خالص': 'absent',
  never_showed_up_in_the_lesson_today_at_all: 'absent',
  'tauchte_heute_überhaupt_nicht_im_unterricht_auf': 'absent',
  'درس_لايف_عبر_بلوجينز': 'online', 'حصه_لايف_عبر_بلوجينز': 'online',
  'حصة_لايف_عبر_بلوجينز': 'online', 'درس_مباشر_عبر_بلوجينز': 'online',
  'درس_لايف_علي_بلوجينز': 'online', 'درس_لايف_على_بلوجينز': 'online',
  live_lesson_via_bluejeans: 'online',
  online_lesson_via_bluejeans: 'online',
  'live_stunde_über_bluejeans': 'online',
  'online_stunde_über_bluejeans': 'online',
  'وجاهيه_في_مقر_المدرسه_الأمريكيه': 'offline', 'وجاهية_في_مقر_المدرسة_الأمريكية': 'offline',
  'حضوري_في_مقر_المدرسه_الأمريكيه': 'offline', 'حضوري_في_مقر_المدرسة_الأمريكية': 'offline',
  face_to_face_at_the_american_school: 'offline',
  'präsenz_in_der_amerikanischen_schule': 'offline',
  'اتشال_من_الجدول': 'cancelled', 'اتشال_من_جدول_الحصص': 'cancelled',
  was_taken_off_the_timetable: 'cancelled',
  aus_dem_stundenplan_herausgenommen: 'cancelled',
  'برنامج_مجاني_تماما': 'exempted',
  wholly_free_program: 'exempted', wholly_free_programme: 'exempted',
  'gänzlich_kostenloses_programm': 'exempted',
  'دخل_بيع_المحاضرات_الصوتيه': 'income', 'دخل_بيع_المحاضرات_الصوتية': 'income',
  audio_lecture_sales_income: 'income',
  einnahmen_aus_verkauf_von_audiovorlesungen: 'income',
  'مصاريف_شراء_الطباشير': 'expense',
  chalk_purchase_expenses: 'expense',
  'ausgaben_für_kreidekauf': 'expense',
  'كل_اتنين_وتمانين_شهر': 'every_82_months', 'كل_اتنين_وثمانين_شهر': 'every_82_months',
  every_eighty_two_months: 'every_82_months',
  alle_zweiundachtzig_monate: 'every_82_months',
  'كل_واحد_وتمانين_يوم': 'every_81_days', 'كل_واحد_وثمانين_يوم': 'every_81_days',
  every_eighty_one_days: 'every_81_days',
  alle_einundachtzig_tage: 'every_81_days',
  'كل_سبعتاشر_سنه_وست_شهور': 'every_210_months', 'كل_سبعتاشر_سنة_وست_شهور': 'every_210_months',
  every_seventeen_years_and_six_months: 'every_210_months',
  alle_siebzehn_jahre_und_sechs_monate: 'every_210_months',
};
// R90: استلمت مبلغ الحصة كامل re-billed, لسه فلوس
// الحصة ما وصلتنيش أبدا owing, دفع واحد وعشرين تمن
// الحصة بس partial, حضر من أول ثانية في الحصة
// present, درس لايف عبر ويبيكس online, وجاهية في
// مقر المدرسة البريطانية offline, اتمسح من الجدول
// cancelled, كورس مجاني تماما exempt, دخل بيع
// الحصص المسجلة/مصاريف شراء الحبر finance
// categories, كل واحد وتمانين شهر/ستاشر سنة وست
// شهور frequencies.
const R90_TOK: Record<string, string> = {
  'استلمت_مبلغ_الحصه_كامل': 'paid', 'استلمت_مبلغ_الحصة_كامل': 'paid',
  'لسه_فلوس_الحصه_ما_وصلتنيش_أبدا': 'not_paid', 'لسه_فلوس_الحصة_ما_وصلتنيش_أبدا': 'not_paid',
  lesson_money_has_still_never_reached_me: 'not_paid',
  'stundengeld_ist_bei_mir_noch_nie_angekommen': 'not_paid',
  'دفع_واحد_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_واحد_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_first_of_the_lesson_price: 'partial',
  'nur_ein_einundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_ثانيه_في_الحصه': 'present', 'حضر_من_أول_ثانية_في_الحصة': 'present',
  present_from_the_first_second_of_the_lesson: 'present',
  ab_der_ersten_sekunde_im_unterricht_anwesend: 'present',
  'درس_لايف_عبر_ويبيكس': 'online', 'حصه_لايف_عبر_ويبيكس': 'online',
  'حصة_لايف_عبر_ويبيكس': 'online',
  'درس_لايف_علي_ويبيكس': 'online', 'درس_لايف_على_ويبيكس': 'online',
  online_lesson_via_webex: 'online',
  'online_stunde_über_webex': 'online',
  'وجاهيه_في_مقر_المدرسه_البريطانيه': 'offline', 'وجاهية_في_مقر_المدرسة_البريطانية': 'offline',
  'حضوري_في_مقر_المدرسه_البريطانيه': 'offline', 'حضوري_في_مقر_المدرسة_البريطانية': 'offline',
  face_to_face_at_the_british_school: 'offline',
  'präsenz_in_der_britischen_schule': 'offline',
  'اتمسح_من_الجدول': 'cancelled',
  'كورس_مجاني_تماما': 'exempted',
  wholly_free_course: 'exempted',
  'gänzlich_kostenloser_kurs': 'exempted',
  'دخل_بيع_الحصص_المسجله': 'income', 'دخل_بيع_الحصص_المسجلة': 'income',
  recorded_lesson_sales_income: 'income',
  'einnahmen_aus_verkauf_aufgezeichneter_stunden': 'income',
  'مصاريف_شراء_الحبر': 'expense',
  ink_purchase_expenses: 'expense',
  'ausgaben_für_tintenkauf': 'expense',
  'كل_واحد_وتمانين_شهر': 'every_81_months', 'كل_واحد_وثمانين_شهر': 'every_81_months',
  every_eighty_one_months: 'every_81_months',
  alle_einundachtzig_monate: 'every_81_months',
  'كل_ستاشر_سنه_وست_شهور': 'every_198_months', 'كل_ستاشر_سنة_وست_شهور': 'every_198_months',
  every_sixteen_years_and_six_months: 'every_198_months',
  alle_sechzehn_jahre_und_sechs_monate: 'every_198_months',
};
// R89: قبضت فلوس الحصة كاملة re-billed, لسه تمن
// الحصة ما وصلنيش أبدا owing, دفع عشرين تمن الحصة
// بس partial, حضر من أول لحظة في الحصة present, ما
// جاش درس النهاردة خالص absent, درس لايف عبر
// مايكروسوفت تيمز online, وجاهية في مقر المدرسة
// الدولية offline, اتشطب من الجدول الزمني cancelled,
// تدريب مجاني تماما exempt, دخل بيع الملخصات
// الصوتية/مصاريف شراء الورق finance categories, كل
// تمانين شهر/تسعة وسبعين يوم/خمستاشر سنة وست شهور
// frequencies.
const R89_TOK: Record<string, string> = {
  'قبضت_فلوس_الحصه_كامله': 'paid', 'قبضت_فلوس_الحصة_كاملة': 'paid',
  collected_the_lesson_money_in_full: 'paid',
  'unterrichtsgeld_vollständig_kassiert': 'paid',
  'لسه_تمن_الحصه_ما_وصلنيش_أبدا': 'not_paid', 'لسه_تمن_الحصة_ما_وصلنيش_أبدا': 'not_paid',
  lesson_price_has_still_never_reached_me: 'not_paid',
  'stundenpreis_ist_bei_mir_noch_nie_angekommen': 'not_paid',
  'دفع_عشرين_تمن_الحصه_بس': 'partial', 'دفع_عشرين_تمن_الحصة_بس': 'partial',
  paid_a_twentieth_of_the_lesson_price: 'partial',
  'nur_ein_zwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_لحظه_في_الحصه': 'present', 'حضر_من_أول_لحظة_في_الحصة': 'present',
  present_from_the_first_moment_of_the_lesson: 'present',
  ab_dem_ersten_moment_im_unterricht_anwesend: 'present',
  'ما_جاش_درس_النهارده_خالص': 'absent', 'ما_جاش_درس_النهاردة_خالص': 'absent',
  never_came_to_todays_lesson_at_all: 'absent',
  'kam_heute_überhaupt_nicht_zum_unterricht': 'absent',
  'درس_لايف_عبر_مايكروسوفت_تيمز': 'online', 'حصه_لايف_عبر_مايكروسوفت_تيمز': 'online',
  'حصة_لايف_عبر_مايكروسوفت_تيمز': 'online', 'درس_مباشر_عبر_مايكروسوفت_تيمز': 'online',
  'درس_لايف_علي_مايكروسوفت_تيمز': 'online', 'درس_لايف_على_مايكروسوفت_تيمز': 'online',
  live_lesson_via_microsoft_teams: 'online',
  online_lesson_via_microsoft_teams: 'online',
  'live_stunde_über_microsoft_teams': 'online',
  'online_stunde_über_microsoft_teams': 'online',
  'وجاهيه_في_مقر_المدرسه_الدوليه': 'offline', 'وجاهية_في_مقر_المدرسة_الدولية': 'offline',
  'حضوري_في_مقر_المدرسه_الدوليه': 'offline', 'حضوري_في_مقر_المدرسة_الدولية': 'offline',
  face_to_face_at_the_international_school: 'offline',
  'präsenz_in_der_internationalen_schule': 'offline',
  'اتشطب_من_الجدول_الزمني': 'cancelled',
  was_struck_off_the_timetable: 'cancelled',
  'aus_dem_stundenplan_gestrichen': 'cancelled',
  'تدريب_مجاني_تماما': 'exempted',
  wholly_free_training: 'exempted',
  'gänzlich_kostenloses_training': 'exempted',
  'دخل_بيع_الملخصات_الصوتيه': 'income', 'دخل_بيع_الملخصات_الصوتية': 'income',
  audio_summary_sales_income: 'income',
  'einnahmen_aus_audiozusammenfassungsverkauf': 'income',
  'مصاريف_شراء_الورق': 'expense',
  paper_purchase_expenses: 'expense',
  'ausgaben_für_papierkauf': 'expense',
  'كل_تمانين_شهر': 'every_80_months', 'كل_ثمانين_شهر': 'every_80_months',
  every_eighty_months: 'every_80_months',
  alle_achtzig_monate: 'every_80_months',
  'كل_تسعه_وسبعين_يوم': 'every_79_days', 'كل_تسعة_وسبعين_يوم': 'every_79_days',
  every_seventy_nine_days: 'every_79_days',
  'alle_neunundsiebzig_tage': 'every_79_days',
  'كل_خمستاشر_سنه_وست_شهور': 'every_186_months', 'كل_خمستاشر_سنة_وست_شهور': 'every_186_months',
  every_fifteen_years_and_six_months: 'every_186_months',
  alle_fünfzehn_jahre_und_sechs_monate: 'every_186_months',
};
// R88: استلمت فلوس الحصة كاملة re-billed, لسه مبلغ
// الحصة ما وصلنيش أبدا owing, دفع تسعتاشر تمن الحصة
// بس partial, حضر من أول دقيقة في الدرس present, ما
// طلعش في درس النهاردة خالص absent, درس لايف عبر
// جوجل ميت online, وجاهية في مقر المدرسة الأهلية
// offline, اتحذف من الجدول الزمني cancelled, تعليم
// مجاني تماما exempt, دخل بيع المراجعات/مصاريف شراء
// الدفاتر finance categories, كل تسعة وسبعين شهر/
// تمانية وسبعين يوم/أربعتاشر سنة وست شهور frequencies.
const R88_TOK: Record<string, string> = {
  'استلمت_فلوس_الحصه_كامله': 'paid', 'استلمت_فلوس_الحصة_كاملة': 'paid',
  received_the_lesson_money_in_full: 'paid',
  'unterrichtsgeld_vollständig_erhalten': 'paid',
  'لسه_مبلغ_الحصه_ما_وصلنيش_أبدا': 'not_paid', 'لسه_مبلغ_الحصة_ما_وصلنيش_أبدا': 'not_paid',
  lesson_amount_has_still_never_reached_me: 'not_paid',
  'unterrichtsbetrag_ist_bei_mir_noch_nie_angekommen': 'not_paid',
  'دفع_تسعتاشر_تمن_الحصه_بس': 'partial', 'دفع_تسعتاشر_تمن_الحصة_بس': 'partial',
  paid_a_nineteenth_of_the_lesson_price: 'partial',
  'nur_ein_neunzehntel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_دقيقه_في_الدرس': 'present', 'حضر_من_أول_دقيقة_في_الدرس': 'present',
  present_from_minute_one_of_the_lesson: 'present',
  ab_der_ersten_minute_im_unterricht_anwesend: 'present',
  'ما_طلعش_في_درس_النهارده_خالص': 'absent', 'ما_طلعش_في_درس_النهاردة_خالص': 'absent',
  never_came_up_in_todays_lesson_at_all: 'absent',
  'blieb_dem_unterricht_heute_völlig_fern': 'absent',
  'درس_لايف_عبر_جوجل_ميت': 'online', 'حصه_لايف_عبر_جوجل_ميت': 'online',
  'حصة_لايف_عبر_جوجل_ميت': 'online', 'درس_مباشر_عبر_جوجل_ميت': 'online',
  'درس_لايف_علي_جوجل_ميت': 'online', 'درس_لايف_على_جوجل_ميت': 'online',
  live_lesson_via_google_meet: 'online',
  online_lesson_via_google_meet: 'online',
  'live_stunde_über_google_meet': 'online',
  'online_stunde_über_google_meet': 'online',
  'وجاهيه_في_مقر_المدرسه_الأهليه': 'offline', 'وجاهية_في_مقر_المدرسة_الأهلية': 'offline',
  'حضوري_في_مقر_المدرسه_الأهليه': 'offline', 'حضوري_في_مقر_المدرسة_الأهلية': 'offline',
  face_to_face_at_the_private_community_school: 'offline',
  'präsenz_in_der_privaten_gemeinschaftsschule': 'offline',
  'اتحذف_من_الجدول_الزمني': 'cancelled',
  was_deleted_off_the_timetable: 'cancelled',
  'aus_dem_stundenplan_herausgelöscht': 'cancelled',
  'تعليم_مجاني_تماما': 'exempted',
  wholly_free_schooling: 'exempted',
  'gänzlich_kostenlose_bildung': 'exempted',
  'دخل_بيع_المراجعات': 'income',
  revision_sales_income: 'income', review_sales_income: 'income',
  'einnahmen_aus_wiederholungsverkauf': 'income',
  'مصاريف_شراء_الدفاتر': 'expense',
  notebook_purchase_expenses: 'expense',
  'ausgaben_für_heftkauf': 'expense',
  'كل_تسعه_وسبعين_شهر': 'every_79_months', 'كل_تسعة_وسبعين_شهر': 'every_79_months',
  every_seventy_nine_months: 'every_79_months',
  alle_neunundsiebzig_monate: 'every_79_months',
  'كل_تمانيه_وسبعين_يوم': 'every_78_days', 'كل_تمانية_وسبعين_يوم': 'every_78_days',
  every_seventy_eight_days: 'every_78_days',
  'alle_achtundsiebzig_tage': 'every_78_days',
  'كل_أربعتاشر_سنه_وست_شهور': 'every_174_months', 'كل_أربعتاشر_سنة_وست_شهور': 'every_174_months',
  every_fourteen_years_and_six_months: 'every_174_months',
  alle_vierzehn_jahre_und_sechs_monate: 'every_174_months',
};
// R87: وصلتني فلوس الحصة كلها re-billed, لسه فلوس
// الحصة ما وصلتنيش خالص owing, دفع تمنتاشر تمن الحصة
// بس partial, حضر من أول ثانية في الدرس present, ما
// بانش في درس النهاردة خالص absent, درس لايف عبر زوم
// ميتينج online, وجاهية في مقر المعهد الخاص offline,
// اتلغى من الجدول الزمني cancelled, منحة مجانية تماما
// exempt, دخل بيع التدريبات/مصاريف شراء الألوان finance
// categories, كل تمانية وسبعين شهر/سبعة وسبعين يوم/
// تلتاشر سنة وست شهور frequencies.
const R87_TOK: Record<string, string> = {
  'وصلتني_فلوس_الحصه_كلها': 'paid', 'وصلتني_فلوس_الحصة_كلها': 'paid',
  all_the_lesson_money_reached_me: 'paid',
  'das_ganze_unterrichtsgeld_ist_bei_mir_angekommen': 'paid',
  'لسه_فلوس_الحصه_ما_وصلتنيش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_وصلتنيش_خالص': 'not_paid',
  lesson_money_still_has_not_reached_me_at_all: 'not_paid',
  'unterrichtsgeld_ist_bei_mir_noch_gar_nicht_angekommen': 'not_paid',
  'دفع_تمنتاشر_تمن_الحصه_بس': 'partial', 'دفع_تمنتاشر_تمن_الحصة_بس': 'partial',
  paid_an_eighteenth_of_the_lesson_price: 'partial',
  'nur_ein_achtzehntel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_ثانيه_في_الدرس': 'present', 'حضر_من_أول_ثانية_في_الدرس': 'present',
  was_present_from_the_first_second_of_the_lesson: 'present',
  war_ab_der_ersten_sekunde_des_unterrichts_anwesend: 'present',
  'ما_بانش_في_درس_النهارده_خالص': 'absent', 'ما_بانش_في_درس_النهاردة_خالص': 'absent',
  never_turned_up_in_todays_lesson_at_all: 'absent',
  'tauchte_heute_im_unterricht_überhaupt_nicht_auf': 'absent',
  'درس_لايف_عبر_زوم_ميتينج': 'online', 'حصه_لايف_عبر_زوم_ميتينج': 'online',
  'حصة_لايف_عبر_زوم_ميتينج': 'online', 'درس_مباشر_عبر_زوم_ميتينج': 'online',
  'درس_لايف_علي_زوم_ميتينج': 'online', 'درس_لايف_على_زوم_ميتينج': 'online',
  live_lesson_via_zoom_meeting: 'online',
  online_lesson_via_zoom_meeting: 'online',
  'live_stunde_über_zoom_meeting': 'online',
  'online_stunde_über_zoom_meeting': 'online',
  'وجاهيه_في_مقر_المعهد_الخاص': 'offline', 'وجاهية_في_مقر_المعهد_الخاص': 'offline',
  'حضوري_في_مقر_المعهد_الخاص': 'offline',
  face_to_face_at_the_private_institute: 'offline',
  'präsenz_im_privaten_institut': 'offline',
  'اتلغي_من_الجدول_الزمني': 'cancelled', 'اتلغى_من_الجدول_الزمني': 'cancelled',
  was_struck_off_the_timetable: 'cancelled',
  'aus_dem_stundenplan_gestrichen': 'cancelled',
  'منحه_مجانيه_تماما': 'exempted', 'منحة_مجانية_تماما': 'exempted',
  totally_free_scholarship: 'exempted',
  'völlig_kostenloses_stipendium': 'exempted',
  'دخل_بيع_التدريبات': 'income',
  exercise_sales_income: 'income', training_sales_income: 'income',
  'einnahmen_aus_übungsverkauf': 'income',
  'مصاريف_شراء_الألوان': 'expense',
  colour_purchase_expenses: 'expense', color_purchase_expenses: 'expense',
  'ausgaben_für_farbenkauf': 'expense',
  'كل_تمانيه_وسبعين_شهر': 'every_78_months', 'كل_تمانية_وسبعين_شهر': 'every_78_months',
  every_seventy_eight_months: 'every_78_months',
  alle_achtundsiebzig_monate: 'every_78_months',
  'كل_سبعه_وسبعين_يوم': 'every_77_days', 'كل_سبعة_وسبعين_يوم': 'every_77_days',
  every_seventy_seven_days: 'every_77_days',
  'alle_siebenundsiebzig_tage': 'every_77_days',
  'كل_تلتاشر_سنه_وست_شهور': 'every_162_months', 'كل_تلتاشر_سنة_وست_شهور': 'every_162_months',
  every_thirteen_years_and_six_months: 'every_162_months',
  alle_dreizehn_jahre_und_sechs_monate: 'every_162_months',
};
const R86_TOK: Record<string, string> = {
  'قبضت_فلوس_الحصه_كلها': 'paid', 'قبضت_فلوس_الحصة_كلها': 'paid',
  collected_all_the_lesson_money: 'paid',
  'das_ganze_unterrichtsgeld_einkassiert': 'paid',
  'فلوس_الحصه_وصلتني_كلها': 'paid', 'فلوس_الحصة_وصلتني_كلها': 'paid',
  lesson_money_reached_me_in_full: 'paid',
  'unterrichtsgeld_ist_bei_mir_vollständig_angekommen': 'paid',
  'لسه_تمن_الحصه_ما_وصلنيش_خالص': 'not_paid', 'لسه_تمن_الحصة_ما_وصلنيش_خالص': 'not_paid',
  lesson_price_still_has_not_reached_me_at_all: 'not_paid',
  'stundenpreis_ist_bei_mir_noch_gar_nicht_angekommen': 'not_paid',
  'دفع_سبعتاشر_تمن_الحصه_بس': 'partial', 'دفع_سبعتاشر_تمن_الحصة_بس': 'partial',
  paid_a_seventeenth_of_the_lesson_price: 'partial',
  'nur_ein_siebzehntel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_لحظه_في_الدرس': 'present', 'حضر_من_أول_لحظة_في_الدرس': 'present',
  was_present_from_the_first_moment_of_the_lesson: 'present',
  war_ab_dem_ersten_moment_des_unterrichts_anwesend: 'present',
  'ما_ظهرش_في_درس_النهارده_خالص': 'absent', 'ما_ظهرش_في_درس_النهاردة_خالص': 'absent',
  never_showed_up_in_todays_lesson_at_all: 'absent',
  'kam_heute_überhaupt_nicht_zum_unterricht': 'absent',
  'درس_لايف_عبر_ديسكورد': 'online',
  live_lesson_via_discord: 'online',
  'live_stunde_über_discord': 'online',
  'وجاهيه_في_مقر_الأكاديميه_الخاصه': 'offline', 'وجاهية_في_مقر_الأكاديمية_الخاصة': 'offline',
  face_to_face_at_the_private_academy: 'offline',
  'präsenz_in_der_privaten_akademie': 'offline',
  'اتمسح_من_الجدول_الزمني': 'cancelled',
  was_erased_from_the_timetable: 'cancelled',
  'aus_dem_stundenplan_gelöscht': 'cancelled',
  'دراسه_مجانيه_تماما': 'exempted', 'دراسة_مجانية_تماما': 'exempted',
  totally_free_studying: 'exempted',
  'völlig_kostenloses_lernen': 'exempted',
  'دخل_بيع_الاختبارات': 'income',
  test_sales_income: 'income',
  einnahmen_aus_testverkauf: 'income',
  'مصاريف_شراء_الكراسات': 'expense',
  notebook_purchase_expenses: 'expense',
  'ausgaben_für_heftekauf': 'expense',
  'كل_سبعه_وسبعين_شهر': 'every_77_months', 'كل_سبعة_وسبعين_شهر': 'every_77_months',
  every_seventy_seven_months: 'every_77_months',
  'alle_siebenundsiebzig_monate': 'every_77_months',
  'كل_سته_وسبعين_يوم': 'every_76_days', 'كل_ستة_وسبعين_يوم': 'every_76_days',
  every_seventy_six_days: 'every_76_days',
  'alle_sechsundsiebzig_tage': 'every_76_days',
  'كل_اتناشر_سنه_وست_شهور': 'every_150_months', 'كل_اتناشر_سنة_وست_شهور': 'every_150_months',
  every_twelve_years_and_six_months: 'every_150_months',
  'alle_zwölf_jahre_und_sechs_monate': 'every_150_months',
};
// R85: استلمت فلوس الحصة كلها/مبلغ الحصة وصلني كامل
// re-billed, لسه مبلغ الحصة ما وصلش خالص owing, دفع
// ستاشر تمن الحصة بس partial, حضر من أول دقيقة في
// الدرس present, never appeared in todays lesson at all
// absent, درس لايف عبر سكايب online, حضوري في مقر
// المدرسة الخاصة offline, اتحذف من الجدول الزمني
// cancelled, تعليم مجاني تماما exempt, دخل بيع
// الأسئلة/مصاريف شراء الأقلام finance categories, كل
// ستة وسبعين شهر/خمسة وسبعين يوم/حداشر سنة وست شهور
// frequencies.
const R85_TOK: Record<string, string> = {
  'استلمت_فلوس_الحصه_كلها': 'paid', 'استلمت_فلوس_الحصة_كلها': 'paid',
  received_all_the_lesson_money: 'paid',
  'gesamtes_unterrichtsgeld_erhalten': 'paid',
  'مبلغ_الحصه_وصلني_كامل': 'paid', 'مبلغ_الحصة_وصلني_كامل': 'paid',
  lesson_amount_reached_me_in_full: 'paid',
  'unterrichtsbetrag_ist_bei_mir_vollständig_angekommen': 'paid',
  'لسه_مبلغ_الحصه_ما_وصلش_خالص': 'not_paid', 'لسه_مبلغ_الحصة_ما_وصلش_خالص': 'not_paid',
  lesson_amount_still_has_not_reached_me_at_all: 'not_paid',
  'unterrichtsbetrag_ist_bei_mir_noch_gar_nicht_angekommen': 'not_paid',
  'دفع_ستاشر_تمن_الحصه_بس': 'partial', 'دفع_ستاشر_تمن_الحصة_بس': 'partial',
  paid_a_sixteenth_of_the_lesson_price: 'partial',
  'nur_ein_sechzehntel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_دقيقه_في_الدرس': 'present', 'حضر_من_أول_دقيقة_في_الدرس': 'present',
  was_present_from_the_first_minute_of_the_lesson: 'present',
  war_ab_der_ersten_minute_des_unterrichts_anwesend: 'present',
  never_appeared_in_todays_lesson_at_all: 'absent',
  tauchte_heute_im_unterricht_gar_nicht_auf: 'absent',
  'درس_لايف_عبر_سكايب': 'online',
  live_lesson_via_skype: 'online',
  'live_stunde_über_skype': 'online',
  'حضوري_في_مقر_المدرسه_الخاصه': 'offline', 'حضوري_في_مقر_المدرسة_الخاصة': 'offline',
  face_to_face_at_the_private_school: 'offline',
  'präsenz_in_der_privaten_schule': 'offline',
  'اتحذف_من_الجدول_الزمني': 'cancelled',
  removed_from_the_timetable_entirely: 'cancelled',
  aus_dem_stundenplan_entfernt: 'cancelled',
  'تعليم_مجاني_تماما': 'exempted',
  totally_free_schooling: 'exempted',
  'völlig_kostenlose_bildung': 'exempted',
  'دخل_بيع_الأسئله': 'income', 'دخل_بيع_الأسئلة': 'income',
  question_sales_income: 'income',
  einnahmen_aus_fragenverkauf: 'income',
  'مصاريف_شراء_الأقلام': 'expense',
  pen_purchase_expenses: 'expense',
  'ausgaben_für_stiftekauf': 'expense',
  'كل_سته_وسبعين_شهر': 'every_76_months', 'كل_ستة_وسبعين_شهر': 'every_76_months',
  every_seventy_six_months: 'every_76_months',
  'alle_sechsundsiebzig_monate': 'every_76_months',
  'كل_خمسه_وسبعين_يوم': 'every_75_days', 'كل_خمسة_وسبعين_يوم': 'every_75_days',
  every_seventy_five_days: 'every_75_days',
  'alle_fünfundsiebzig_tage': 'every_75_days',
  'كل_حداشر_سنه_وست_شهور': 'every_138_months', 'كل_حداشر_سنة_وست_شهور': 'every_138_months',
  every_eleven_years_and_six_months: 'every_138_months',
  alle_elf_jahre_und_sechs_monate: 'every_138_months',
};
// R84: قبضت مبلغ الحصة كله/تمن الحصة وصل كامل re-billed,
// لسه تمن الحصة ما وصلش خالص owing, دفع خمستاشر تمن
// الحصة بس partial, كان موجود من أول الدرس present,
// تغيب عن درس النهاردة خالص absent, حصة لايف عبر سيجنال
// online, وجاهية في مقر المركز الخاص offline, اتشطبت من
// الجدول cancelled, منحة دراسية مجانية exempt, دخل بيع
// الملخصات/مصاريف شراء اللوازم finance categories, كل
// خمسة وسبعين شهر/أربعة وسبعين يوم/عشر سنين وست شهور
// frequencies.
const R84_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحصه_كله': 'paid', 'قبضت_مبلغ_الحصة_كله': 'paid',
  collected_the_whole_lesson_fee: 'paid',
  'gesamte_unterrichtsgebühr_einkassiert': 'paid',
  'تمن_الحصه_وصل_كامل': 'paid', 'تمن_الحصة_وصل_كامل': 'paid',
  lesson_fee_arrived_in_full: 'paid',
  'unterrichtsgebühr_ist_vollständig_angekommen': 'paid',
  'لسه_تمن_الحصه_ما_وصلش_خالص': 'not_paid', 'لسه_تمن_الحصة_ما_وصلش_خالص': 'not_paid',
  lesson_fee_has_still_not_arrived_at_all: 'not_paid',
  'unterrichtsgebühr_noch_gar_nicht_angekommen': 'not_paid',
  'دفع_خمستاشر_تمن_الحصه_بس': 'partial', 'دفع_خمستاشر_تمن_الحصة_بس': 'partial',
  paid_a_fifteenth_of_the_lesson_price: 'partial',
  'nur_ein_fünfzehntel_des_stundenpreises_bezahlt': 'partial',
  'كان_موجود_من_أول_الدرس': 'present',
  was_there_from_the_start_of_the_lesson: 'present',
  war_von_anfang_des_unterrichts_an_da: 'present',
  'تغيب_عن_درس_النهارده_خالص': 'absent',
  'تغيب_عن_درس_النهاردة_خالص': 'absent',
  was_missing_from_todays_lesson_entirely: 'absent',
  hat_heute_komplett_im_unterricht_gefehlt: 'absent',
  'حصه_لايف_عبر_سيجنال': 'online', 'حصة_لايف_عبر_سيجنال': 'online',
  live_lesson_via_signal: 'online',
  'live_stunde_über_signal': 'online',
  'وجاهيه_في_مقر_المركز_الخاص': 'offline', 'وجاهية_في_مقر_المركز_الخاص': 'offline',
  in_person_at_the_private_centre_premises: 'offline',
  'präsenz_im_privaten_zentrum': 'offline',
  'اتشطبت_من_الجدول': 'cancelled',
  was_crossed_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_herausgestrichen: 'cancelled',
  'منحه_دراسيه_مجانيه': 'exempted', 'منحة_دراسية_مجانية': 'exempted',
  free_study_scholarship: 'exempted',
  kostenloses_stipendium: 'exempted',
  'دخل_بيع_الملخصات': 'income',
  summary_sales_income: 'income',
  einnahmen_aus_zusammenfassungen: 'income',
  'مصاريف_شراء_اللوازم': 'expense',
  supplies_purchase_expenses: 'expense',
  'ausgaben_für_materialkauf': 'expense',
  'كل_خمسه_وسبعين_شهر': 'every_75_months', 'كل_خمسة_وسبعين_شهر': 'every_75_months',
  every_seventy_five_months: 'every_75_months',
  'alle_fünfundsiebzig_monate': 'every_75_months',
  'كل_أربعه_وسبعين_يوم': 'every_74_days', 'كل_أربعة_وسبعين_يوم': 'every_74_days',
  every_seventy_four_days: 'every_74_days',
  alle_vierundsiebzig_tage: 'every_74_days',
  'كل_عشر_سنين_وست_شهور': 'every_126_months',
  every_ten_years_and_six_months: 'every_126_months',
  alle_zehn_jahre_und_sechs_monate: 'every_126_months',
};
// R83: استلمت مبلغ الحصة كاملا/فلوس الدرس وصلت كلها re-billed,
// لسه فلوس الدرس ما وصلتش owing, دفع أربعتاشر تمن الحصة بس
// partial, حضر الدرس من بدايته present, اختفى من درس
// النهاردة خالص absent, درس لايف عبر واتساب online, حضوري
// في مقر الأكاديمية الخاصة offline, اتشال من الجدول الزمني
// cancelled, برنامج مجاني بالكامل exempt, دخل بيع
// المحاضرات المسجلة/مصاريف طباعة الشهادات finance
// categories, كل أربعة وسبعين شهر/تلاتة وسبعين يوم/تسع
// سنين وست شهور frequencies.
const R83_TOK: Record<string, string> = {
  'استلمت_مبلغ_الحصه_كاملا': 'paid', 'استلمت_مبلغ_الحصة_كاملا': 'paid',
  received_the_full_lesson_amount: 'paid',
  'unterrichtsbetrag_vollständig_erhalten': 'paid',
  'فلوس_الدرس_وصلت_كلها': 'paid',
  all_the_lesson_money_has_arrived: 'paid',
  das_ganze_unterrichtsgeld_ist_angekommen: 'paid',
  'لسه_فلوس_الدرس_ما_وصلتش': 'not_paid',
  the_lesson_money_still_has_not_arrived: 'not_paid',
  unterrichtsgeld_noch_nicht_angekommen: 'not_paid',
  'دفع_أربعتاشر_تمن_الحصه_بس': 'partial', 'دفع_أربعتاشر_تمن_الحصة_بس': 'partial',
  paid_a_fourteenth_of_the_lesson_price: 'partial',
  nur_ein_vierzehntel_des_stundenpreises_bezahlt: 'partial',
  'حضر_الدرس_من_بدايته': 'present',
  attended_the_lesson_from_its_beginning: 'present',
  war_von_beginn_des_unterrichts_an_dabei: 'present',
  'اختفي_من_درس_النهارده_خالص': 'absent',
  'اختفى_من_درس_النهاردة_خالص': 'absent',
  vanished_from_todays_lesson_entirely: 'absent',
  ist_heute_komplett_aus_dem_unterricht_verschwunden: 'absent',
  'درس_لايف_عبر_واتساب': 'online',
  live_lesson_via_whatsapp: 'online',
  'live_stunde_über_whatsapp': 'online',
  'حضوري_في_مقر_الأكاديميه_الخاصه': 'offline', 'حضوري_في_مقر_الأكاديمية_الخاصة': 'offline',
  in_person_at_the_private_academy_premises: 'offline',
  'präsenz_in_der_privatakademie': 'offline',
  'اتشال_من_الجدول_الزمني': 'cancelled',
  was_struck_off_the_timetable: 'cancelled',
  aus_dem_zeitplan_herausgenommen: 'cancelled',
  'برنامج_مجاني_بالكامل': 'exempted',
  completely_free_program: 'exempted',
  komplett_kostenloses_programm: 'exempted',
  'دخل_بيع_المحاضرات_المسجله': 'income', 'دخل_بيع_المحاضرات_المسجلة': 'income',
  recorded_lecture_sales_income: 'income',
  einnahmen_aus_aufgezeichneten_vorlesungen: 'income',
  'مصاريف_طباعه_الشهادات': 'expense', 'مصاريف_طباعة_الشهادات': 'expense',
  certificate_printing_expenses: 'expense',
  'ausgaben_für_zertifikatsdruck': 'expense',
  'كل_أربعه_وسبعين_شهر': 'every_74_months', 'كل_أربعة_وسبعين_شهر': 'every_74_months',
  every_seventy_four_months: 'every_74_months',
  alle_vierundsiebzig_monate: 'every_74_months',
  'كل_تلاته_وسبعين_يوم': 'every_73_days', 'كل_تلاتة_وسبعين_يوم': 'every_73_days',
  every_seventy_three_days: 'every_73_days',
  alle_dreiundsiebzig_tage: 'every_73_days',
  'كل_تسع_سنين_وست_شهور': 'every_114_months',
  every_nine_years_and_six_months: 'every_114_months',
  alle_neun_jahre_und_sechs_monate: 'every_114_months',
};
// R82: قبضت مبلغ الدرس كله/تمن الدرس وصلني كامل re-billed,
// لسه تمن الدرس ما وصلنيش owing, دفع تلاتاشر تمن الحصة بس
// partial, كان متابع الدرس من أوله present, غاب عن درس
// النهاردة خالص absent, حصة لايف عبر تيليجرام online,
// وجاهية في مقر المدرسة الخاصة offline, اتحذفت من الجدول
// الزمني cancelled, كورس مجاني بالكامل exempt, دخل بيع
// الدورات المسجلة/مصاريف إعلانات ممولة finance categories,
// كل تلاتة وسبعين شهر/اتنين وسبعين يوم/تمان سنين وست شهور
// frequencies.
const R82_TOK: Record<string, string> = {
  'قبضت_مبلغ_الدرس_كله': 'paid',
  received_the_whole_lesson_amount: 'paid',
  gesamten_unterrichtsbetrag_einkassiert: 'paid',
  'تمن_الدرس_وصلني_كامل': 'paid',
  lesson_price_came_to_me_in_full: 'paid',
  'unterrichtspreis_ist_vollständig_angekommen': 'paid',
  'لسه_تمن_الدرس_ما_وصلنيش': 'not_paid',
  lesson_price_has_still_not_come_to_me: 'not_paid',
  'unterrichtspreis_noch_nicht_bei_mir_angekommen': 'not_paid',
  'دفع_تلاتاشر_تمن_الحصه_بس': 'partial', 'دفع_تلاتاشر_تمن_الحصة_بس': 'partial',
  paid_a_thirteenth_of_the_lesson_price: 'partial',
  nur_ein_dreizehntel_des_stundenpreises_bezahlt: 'partial',
  'كان_متابع_الدرس_من_أوله': 'present',
  followed_the_lesson_from_the_very_beginning: 'present',
  hat_den_unterricht_von_anfang_an_verfolgt: 'present',
  'غاب_عن_درس_النهارده_خالص': 'absent',
  'غاب_عن_درس_النهاردة_خالص': 'absent',
  was_absent_from_todays_lesson_entirely: 'absent',
  'war_heute_überhaupt_nicht_im_unterricht': 'absent',
  'حصه_لايف_عبر_تيليجرام': 'online', 'حصة_لايف_عبر_تيليجرام': 'online',
  live_lesson_via_telegram: 'online',
  'live_stunde_über_telegram': 'online',
  'وجاهيه_في_مقر_المدرسه_الخاصه': 'offline', 'وجاهية_في_مقر_المدرسة_الخاصة': 'offline',
  in_person_at_the_private_school_premises: 'offline',
  'präsenz_in_der_privatschule': 'offline',
  'اتحذفت_من_الجدول_الزمني': 'cancelled',
  was_deleted_from_the_timetable: 'cancelled',
  'aus_dem_zeitplan_gelöscht': 'cancelled',
  'كورس_مجاني_بالكامل': 'exempted',
  completely_free_course: 'exempted',
  komplett_kostenloser_kurs: 'exempted',
  'دخل_بيع_الدورات_المسجله': 'income', 'دخل_بيع_الدورات_المسجلة': 'income',
  recorded_course_sales_revenue: 'income',
  einnahmen_aus_aufgezeichneten_kursen: 'income',
  'مصاريف_إعلانات_مموله': 'expense', 'مصاريف_إعلانات_ممولة': 'expense',
  sponsored_advertising_expenses: 'expense',
  'ausgaben_für_gesponserte_werbung': 'expense',
  'كل_تلاته_وسبعين_شهر': 'every_73_months', 'كل_تلاتة_وسبعين_شهر': 'every_73_months',
  every_seventy_three_months: 'every_73_months',
  alle_dreiundsiebzig_monate: 'every_73_months',
  'كل_اتنين_وسبعين_يوم': 'every_72_days',
  every_seventy_two_days: 'every_72_days',
  alle_zweiundsiebzig_tage: 'every_72_days',
  'كل_تمان_سنين_وست_شهور': 'every_102_months',
  every_eight_years_and_six_months: 'every_102_months',
  alle_acht_jahre_und_sechs_monate: 'every_102_months',
};
// R81: استلمت مبلغ الدرس كله/تمن الحصة وصلني كامل re-billed,
// لسه مبلغ الحصة ما وصلنيش owing, دفع اتناشر تمن الحصة بس
// partial, حضر الدرس من أوله present, اختفى من درس النهاردة
// تماما absent, درس أونلاين عبر ديسكورد online, حضوري في مقر
// المعهد التعليمي offline, اتشالت من الجدول الزمني cancelled,
// دراسة مجانية بالكامل exempt, دخل بيع الكتب الإلكترونية/
// مصاريف استضافة الموقع finance categories, كل اتنين وسبعين
// شهر/واحد وسبعين يوم/سبع سنين وست شهور frequencies.
const R81_TOK: Record<string, string> = {
  'استلمت_مبلغ_الدرس_كله': 'paid',
  'تمن_الحصه_وصلني_كامل': 'paid', 'تمن_الحصة_وصلني_كامل': 'paid',
  received_the_entire_lesson_amount: 'paid',
  the_lesson_price_reached_me_in_full: 'paid',
  gesamten_unterrichtsbetrag_erhalten: 'paid',
  'unterrichtspreis_ist_vollständig_bei_mir_eingetroffen': 'paid',
  'لسه_مبلغ_الحصه_ما_وصلنيش': 'not_paid', 'لسه_مبلغ_الحصة_ما_وصلنيش': 'not_paid',
  lesson_amount_still_has_not_reached_me: 'not_paid',
  unterrichtsbetrag_noch_nicht_bei_mir_eingetroffen: 'not_paid',
  'دفع_اتناشر_تمن_الحصه_بس': 'partial', 'دفع_اتناشر_تمن_الحصة_بس': 'partial',
  paid_a_twelfth_of_the_lesson_price: 'partial',
  'nur_ein_zwölftel_des_stundenpreises_bezahlt': 'partial',
  'حضر_الدرس_من_أوله': 'present',
  attended_the_lesson_from_the_start: 'present',
  war_von_anfang_des_unterrichts_an_dabei: 'present',
  'اختفي_من_درس_النهارده_تماما': 'absent',
  'اختفى_من_درس_النهاردة_تماما': 'absent',
  completely_disappeared_from_todays_lesson: 'absent',
  ist_heute_aus_dem_unterricht_komplett_verschwunden: 'absent',
  'درس_أونلاين_عبر_ديسكورد': 'online',
  online_lesson_via_discord: 'online',
  'online_stunde_über_discord': 'online',
  'حضوري_في_مقر_المعهد_التعليمي': 'offline',
  in_person_at_the_institute_premises: 'offline',
  'präsenz_im_institut': 'offline',
  'اتشالت_من_الجدول_الزمني': 'cancelled',
  was_removed_from_the_timetable: 'cancelled',
  aus_dem_zeitplan_gestrichen: 'cancelled',
  'دراسه_مجانيه_بالكامل': 'exempted', 'دراسة_مجانية_بالكامل': 'exempted',
  completely_free_studies: 'exempted',
  komplett_kostenloses_studium: 'exempted',
  'دخل_بيع_الكتب_الإلكترونيه': 'income', 'دخل_بيع_الكتب_الإلكترونية': 'income',
  ebook_sales_income: 'income',
  'einnahmen_aus_e_book_verkäufen': 'income',
  'مصاريف_استضافه_الموقع': 'expense', 'مصاريف_استضافة_الموقع': 'expense',
  website_hosting_expenses: 'expense',
  'ausgaben_für_website_hosting': 'expense',
  'كل_اتنين_وسبعين_شهر': 'every_72_months',
  every_seventy_two_months: 'every_72_months',
  alle_zweiundsiebzig_monate: 'every_72_months',
  'كل_واحد_وسبعين_يوم': 'every_71_days',
  every_seventy_one_days: 'every_71_days',
  alle_einundsiebzig_tage: 'every_71_days',
  'كل_سبع_سنين_وست_شهور': 'every_90_months',
  every_seven_years_and_six_months: 'every_90_months',
  alle_sieben_jahre_und_sechs_monate: 'every_90_months',
};
// R80: قبضت تمن الدرس كله/مبلغ الحصة وصل كامل re-billed,
// لسه تمن الحصة ما وصلنيش owing, دفع حداشر تمن الحصة بس partial,
// كان موجود من بداية الدرس present, ما بانش في درس النهاردة
// خالص absent, حصة أونلاين عبر سلاك online, وجاهية في مقر
// الأكاديمية offline, اتلغت من الجدول الزمني cancelled, تعليم
// مجاني بالكامل exempt, دخل رعاية القناة/مصاريف تسويق الكورسات
// finance categories, كل واحد وسبعين شهر/سبعين يوم/ست سنين وست
// شهور frequencies.
const R80_TOK: Record<string, string> = {
  'قبضت_تمن_الدرس_كله': 'paid',
  'مبلغ_الحصه_وصل_كامل': 'paid', 'مبلغ_الحصة_وصل_كامل': 'paid',
  received_the_full_lesson_fee: 'paid',
  the_lesson_fee_arrived_in_full: 'paid',
  'gesamte_unterrichtsgebühr_erhalten': 'paid',
  'unterrichtsbetrag_ist_vollständig_eingetroffen': 'paid',
  'لسه_تمن_الحصه_ما_وصلنيش': 'not_paid', 'لسه_تمن_الحصة_ما_وصلنيش': 'not_paid',
  lesson_price_still_has_not_reached_me: 'not_paid',
  the_lesson_fee_has_not_reached_me_yet: 'not_paid',
  stundenpreis_ist_noch_nicht_bei_mir_angekommen: 'not_paid',
  'دفع_حداشر_تمن_الحصه_بس': 'partial', 'دفع_حداشر_تمن_الحصة_بس': 'partial',
  paid_an_eleventh_of_the_lesson_price: 'partial',
  nur_ein_elftel_des_stundenpreises_bezahlt: 'partial',
  'كان_موجود_من_بدايه_الدرس': 'present', 'كان_موجود_من_بداية_الدرس': 'present',
  present_from_the_lesson_start: 'present',
  war_von_unterrichtsbeginn_an_anwesend: 'present',
  'ما_بانش_في_درس_النهارده_خالص': 'absent',
  'ما_بانش_في_درس_النهاردة_خالص': 'absent',
  did_not_show_up_in_todays_lesson_at_all: 'absent',
  ist_heute_im_unterricht_gar_nicht_erschienen: 'absent',
  'حصه_أونلاين_عبر_سلاك': 'online', 'حصة_أونلاين_عبر_سلاك': 'online',
  online_lesson_via_slack: 'online',
  'online_stunde_über_slack': 'online',
  'وجاهيه_في_مقر_الأكاديميه': 'offline', 'وجاهية_في_مقر_الأكاديمية': 'offline',
  face_to_face_at_the_academy_premises: 'offline',
  'präsenz_in_der_akademie': 'offline',
  'اتلغت_من_الجدول_الزمني': 'cancelled',
  was_cancelled_from_the_timetable: 'cancelled',
  aus_dem_zeitplan_entfernt: 'cancelled',
  'تعليم_مجاني_بالكامل': 'exempted',
  completely_free_education: 'exempted',
  komplett_kostenloser_unterricht: 'exempted',
  'دخل_رعايه_القناه': 'income', 'دخل_رعاية_القناة': 'income',
  channel_sponsorship_income: 'income',
  einnahmen_aus_kanal_sponsoring: 'income',
  'مصاريف_تسويق_الكورسات': 'expense',
  course_marketing_expenses: 'expense',
  'ausgaben_für_kursmarketing': 'expense',
  'كل_واحد_وسبعين_شهر': 'every_71_months',
  every_seventy_one_months: 'every_71_months',
  alle_einundsiebzig_monate: 'every_71_months',
  'كل_سبعين_يوم': 'every_70_days',
  every_seventy_days: 'every_70_days',
  alle_siebzig_tage: 'every_70_days',
  'كل_ست_سنين_وست_شهور': 'every_78_months',
  every_six_years_and_six_months: 'every_78_months',
  alle_sechs_jahre_und_sechs_monate: 'every_78_months',
};
// R79: استلمت تمن الحصة كله/مبلغ الدرس وصل بالكامل re-billed,
// لسه مبلغ الدرس ما وصلش owing, دفع عشر تمن الحصة بس partial,
// حضر من بداية الحصة present, غاب عن درس النهاردة تماما absent,
// درس لايف عبر جوجل كلاس روم online, حضوري في مقر المركز
// التعليمي offline, اتحذف من الجدول cancelled, منحة كاملة
// مجانا exempt, دخل إعلانات القناة/مصاريف اشتراكات البرامج
// finance categories, كل سبعين شهر/تسعة وستين يوم/خمس سنين وست
// شهور frequencies.
const R79_TOK: Record<string, string> = {
  'استلمت_تمن_الحصه_كله': 'paid', 'استلمت_تمن_الحصة_كله': 'paid',
  'مبلغ_الدرس_وصل_بالكامل': 'paid',
  received_the_whole_lesson_price: 'paid',
  the_lesson_amount_arrived_in_full: 'paid',
  gesamten_stundenpreis_erhalten: 'paid',
  'stundenbetrag_ist_vollständig_angekommen': 'paid',
  'لسه_مبلغ_الدرس_ما_وصلش': 'not_paid',
  lesson_amount_still_has_not_arrived: 'not_paid',
  stundenbetrag_noch_nicht_angekommen: 'not_paid',
  'دفع_عشر_تمن_الحصه_بس': 'partial', 'دفع_عشر_تمن_الحصة_بس': 'partial',
  paid_a_tenth_of_the_lesson_price: 'partial',
  nur_ein_zehntel_des_stundenpreises_bezahlt: 'partial',
  'حضر_من_بدايه_الحصه': 'present', 'حضر_من_بداية_الحصة': 'present',
  attended_from_the_beginning_of_the_lesson: 'present',
  war_von_stundenbeginn_an_dabei: 'present',
  'غاب_عن_درس_النهارده_تماما': 'absent',
  'غاب_عن_درس_النهاردة_تماما': 'absent',
  was_completely_absent_from_todays_lesson: 'absent',
  fehlte_heute_im_unterricht_komplett: 'absent',
  'درس_لايف_عبر_جوجل_كلاس_روم': 'online',
  live_lesson_via_google_classroom: 'online',
  'live_stunde_über_google_classroom': 'online',
  'حضوري_في_مقر_المركز_التعليمي': 'offline',
  in_person_at_the_learning_center_premises: 'offline',
  'präsenz_im_lernzentrum': 'offline',
  'اتحذف_من_الجدول': 'cancelled',
  was_deleted_from_the_schedule: 'cancelled',
  'wurde_aus_dem_plan_gelöscht': 'cancelled',
  'منحه_كامله_مجانا': 'exempted', 'منحة_كاملة_مجانا': 'exempted',
  full_free_scholarship: 'exempted',
  volles_kostenloses_stipendium: 'exempted',
  'دخل_إعلانات_القناه': 'income', 'دخل_إعلانات_القناة': 'income',
  channel_advertising_income: 'income',
  einnahmen_aus_kanalwerbung: 'income',
  'مصاريف_اشتراكات_البرامج': 'expense',
  software_subscription_expenses: 'expense',
  'ausgaben_für_softwareabos': 'expense',
  'كل_سبعين_شهر': 'every_70_months',
  every_seventy_months: 'every_70_months',
  alle_siebzig_monate: 'every_70_months',
  'كل_تسعه_وستين_يوم': 'every_69_days', 'كل_تسعة_وستين_يوم': 'every_69_days',
  every_sixty_nine_days: 'every_69_days',
  alle_neunundsechzig_tage: 'every_69_days',
  'كل_خمس_سنين_وست_شهور': 'every_66_months',
  every_five_years_and_six_months: 'every_66_months',
  'alle_fünf_jahre_und_sechs_monate': 'every_66_months',
};
// R78: قبضت مبلغ الحصة كاملا/تمن الدرس وصل كله re-billed,
// لسه تمن الدرس ما وصلش owing, دفع تسع تمن الحصة بس partial,
// حاضر من أول الحصة present, ما حضرش حصة النهاردة خالص absent,
// درس مباشر عبر ويبيكس online, وجاهي في مقر المدرسة offline,
// اتشال من الجدول cancelled, منحة مجانية بالكامل exempt,
// دخل بيع الكورسات المسجلة/مصاريف صيانة الأجهزة finance
// categories, كل تسعة وستين شهر/تمانية وستين يوم/أربع سنين وست
// شهور frequencies.
const R78_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحصه_كاملا': 'paid', 'قبضت_مبلغ_الحصة_كاملا': 'paid',
  'تمن_الدرس_وصل_كله': 'paid',
  received_the_lesson_fee_in_full: 'paid',
  the_lesson_price_arrived_in_full: 'paid',
  'stundenbetrag_vollständig_kassiert': 'paid',
  stundenpreis_komplett_angekommen: 'paid',
  'لسه_تمن_الدرس_ما_وصلش': 'not_paid',
  the_lesson_price_has_not_arrived_yet: 'not_paid',
  stundenpreis_noch_nicht_angekommen: 'not_paid',
  'دفع_تسع_تمن_الحصه_بس': 'partial', 'دفع_تسع_تمن_الحصة_بس': 'partial',
  paid_a_ninth_of_the_lesson_price: 'partial',
  nur_ein_neuntel_des_stundenpreises_bezahlt: 'partial',
  'حاضر_من_أول_الحصه': 'present', 'حاضر_من_أول_الحصة': 'present',
  was_present_from_the_start_of_the_lesson: 'present',
  war_ab_stundenbeginn_anwesend: 'present',
  'ما_حضرش_حصه_النهارده_خالص': 'absent',
  'ما_حضرش_حصة_النهاردة_خالص': 'absent',
  'hat_die_heutige_stunde_überhaupt_nicht_besucht': 'absent',
  'درس_مباشر_عبر_ويبيكس': 'online',
  live_lesson_via_webex: 'online',
  'live_stunde_über_webex': 'online',
  'وجاهي_في_مقر_المدرسه': 'offline', 'وجاهي_في_مقر_المدرسة': 'offline',
  in_person_at_the_school_premises: 'offline',
  'präsenz_in_der_schule': 'offline',
  'اتشال_من_الجدول': 'cancelled',
  was_removed_from_the_schedule: 'cancelled',
  wurde_aus_dem_plan_entfernt: 'cancelled',
  'منحه_مجانيه_بالكامل': 'exempted', 'منحة_مجانية_بالكامل': 'exempted',
  fully_free_scholarship: 'exempted',
  'vollständig_kostenloses_stipendium': 'exempted',
  'دخل_بيع_الكورسات_المسجله': 'income',
  'دخل_بيع_الكورسات_المسجلة': 'income',
  recorded_course_sales_income: 'income',
  'مصاريف_صيانه_الأجهزه': 'expense', 'مصاريف_صيانة_الأجهزة': 'expense',
  device_maintenance_expenses: 'expense',
  'كل_تسعه_وستين_شهر': 'every_69_months', 'كل_تسعة_وستين_شهر': 'every_69_months',
  every_sixty_nine_months: 'every_69_months',
  alle_neunundsechzig_monate: 'every_69_months',
  'كل_تمانيه_وستين_يوم': 'every_68_days', 'كل_تمانية_وستين_يوم': 'every_68_days',
  every_sixty_eight_days: 'every_68_days',
  alle_achtundsechzig_tage: 'every_68_days',
  'كل_أربع_سنين_وست_شهور': 'every_54_months',
  every_four_years_and_six_months: 'every_54_months',
  alle_vier_jahre_und_sechs_monate: 'every_54_months',
};
// R77: استلمت مبلغ الحصة بالكامل/فلوس الحصة وصلت كلها re-billed,
// لسه مبلغ الحصة ما وصلش owing, دفع تمن تمن الحصة بس partial,
// حضر الحصة من بدايتها present, غاب عن حصة النهاردة تماما absent,
// حصة لايف على مايكروسوفت تيمز online, حضورية في مقر المعهد
// offline, اتلغت من الجدول cancelled, هدية مجانية تماما exempt,
// دخل بيع المذكرات/مصاريف إيجار القاعة finance categories, كل
// تمانية وستين شهر/سبعة وستين يوم/تلات سنين وست شهور frequencies.
const R77_TOK: Record<string, string> = {
  'استلمت_مبلغ_الحصه_بالكامل': 'paid', 'استلمت_مبلغ_الحصة_بالكامل': 'paid',
  'فلوس_الحصه_وصلت_كلها': 'paid', 'فلوس_الحصة_وصلت_كلها': 'paid',
  received_the_lesson_amount_in_full: 'paid',
  all_the_lesson_money_arrived: 'paid',
  stundenbetrag_komplett_erhalten: 'paid',
  'لسه_مبلغ_الحصه_ما_وصلش': 'not_paid', 'لسه_مبلغ_الحصة_ما_وصلش': 'not_paid',
  the_lesson_amount_has_not_arrived_yet: 'not_paid',
  der_stundenbetrag_ist_noch_nicht_angekommen: 'not_paid',
  'دفع_تمن_تمن_الحصه_بس': 'partial', 'دفع_تمن_تمن_الحصة_بس': 'partial',
  paid_an_eighth_of_the_lesson_price: 'partial',
  nur_ein_achtel_des_stundenpreises_bezahlt: 'partial',
  'حضر_الحصه_من_بدايتها': 'present', 'حضر_الحصة_من_بدايتها': 'present',
  attended_the_lesson_from_its_start: 'present',
  war_von_anfang_der_stunde_anwesend: 'present',
  'غاب_عن_حصه_النهارده_تماما': 'absent',
  'غاب_عن_حصة_النهاردة_تماما': 'absent',
  was_absent_from_todays_lesson_completely: 'absent',
  fehlte_heute_komplett_in_der_stunde: 'absent',
  'حصه_لايف_علي_مايكروسوفت_تيمز': 'online',
  'حصة_لايف_على_مايكروسوفت_تيمز': 'online',
  live_lesson_via_microsoft_teams: 'online',
  'live_stunde_über_microsoft_teams': 'online',
  'حضوريه_في_مقر_المعهد': 'offline', 'حضورية_في_مقر_المعهد': 'offline',
  in_person_at_the_institute_premises: 'offline',
  'präsenz_im_institut': 'offline',
  'اتلغت_من_الجدول': 'cancelled',
  was_cancelled_from_the_schedule: 'cancelled',
  wurde_aus_dem_stundenplan_gestrichen: 'cancelled',
  'هديه_مجانيه_تماما': 'exempted', 'هدية_مجانية_تماما': 'exempted',
  completely_free_gift: 'exempted',
  komplett_kostenloses_geschenk: 'exempted',
  'دخل_بيع_المذكرات': 'income',
  handout_sales_income: 'income',
  'مصاريف_إيجار_القاعه': 'expense', 'مصاريف_إيجار_القاعة': 'expense',
  hall_rental_expenses: 'expense',
  'كل_تمانيه_وستين_شهر': 'every_68_months', 'كل_تمانية_وستين_شهر': 'every_68_months',
  every_sixty_eight_months: 'every_68_months',
  alle_achtundsechzig_monate: 'every_68_months',
  'كل_سبعه_وستين_يوم': 'every_67_days', 'كل_سبعة_وستين_يوم': 'every_67_days',
  every_sixty_seven_days: 'every_67_days',
  alle_siebenundsechzig_tage: 'every_67_days',
  'كل_تلات_سنين_وست_شهور': 'every_42_months',
  every_three_years_and_six_months: 'every_42_months',
  alle_drei_jahre_und_sechs_monate: 'every_42_months',
};
// R76: وصلني مبلغ الحصة كله re-billed, لسه فلوس الحصة ما وصلتنيش owing,
// دفع سبع تمن الحصة بس partial, كان متابع الحصة من الأول present,
// اختفى من حصة النهاردة تماما absent, حصة مباشرة عبر زوم لايف online,
// وجاهية في مقر المركز offline, اتشالت من الجدول الزمني cancelled,
// مجانا بدون مقابل exempt, دخل تصوير المحاضرات/مصاريف شراء الكتب
// الخارجية finance categories, كل سبعة وستين شهر/خمسة وستين يوم/
// ستة وستين يوم وشهر/سنتين وست شهور frequencies.
const R76_TOK: Record<string, string> = {
  'وصلني_مبلغ_الحصه_كله': 'paid', 'وصلني_مبلغ_الحصة_كله': 'paid',
  'تمن_الحصه_وصلني_كامل': 'paid', 'تمن_الحصة_وصلني_كامل': 'paid',
  lesson_amount_received_in_full: 'paid',
  'stundenbetrag_vollständig_eingegangen': 'paid',
  'لسه_فلوس_الحصه_ما_وصلتنيش': 'not_paid',
  'لسه_فلوس_الحصة_ما_وصلتنيش': 'not_paid',
  lesson_money_has_not_reached_me_yet: 'not_paid',
  stundengeld_noch_nicht_bei_mir_eingegangen: 'not_paid',
  'دفع_سبع_تمن_الحصه_بس': 'partial', 'دفع_سبع_تمن_الحصة_بس': 'partial',
  paid_a_seventh_of_the_lesson_price: 'partial',
  'nur_ein_siebtel_des_stundenpreises_bezahlt': 'partial',
  'كان_متابع_الحصه_من_الأول': 'present',
  'كان_متابع_الحصة_من_الأول': 'present',
  was_following_the_lesson_from_the_start: 'present',
  hat_die_stunde_von_anfang_an_verfolgt: 'present',
  'اختفي_من_حصه_النهارده_تماما': 'absent',
  'اختفى_من_حصة_النهاردة_تماما': 'absent',
  disappeared_from_todays_lesson_completely: 'absent',
  ist_aus_der_heutigen_stunde_komplett_verschwunden: 'absent',
  'حصه_مباشره_عبر_زوم_لايف': 'online', 'حصة_مباشرة_عبر_زوم_لايف': 'online',
  live_lesson_via_zoom_live: 'online',
  live_stunde_über_zoom_live: 'online',
  'وجاهيه_في_مقر_المركز': 'offline', 'وجاهية_في_مقر_المركز': 'offline',
  in_person_at_the_centre_premises: 'offline',
  'präsenz_im_zentrum': 'offline',
  'اتشالت_من_الجدول_الزمني': 'cancelled',
  was_taken_off_the_timetable: 'cancelled',
  wurde_aus_dem_stundenplan_entfernt: 'cancelled',
  'مجانا_بدون_مقابل': 'exempted',
  free_of_charge_with_no_payment: 'exempted',
  kostenlos_ohne_bezahlung: 'exempted',
  'دخل_تصوير_المحاضرات': 'income',
  lecture_filming_income: 'income',
  'مصاريف_شراء_الكتب_الخارجيه': 'expense',
  'مصاريف_شراء_الكتب_الخارجية': 'expense',
  external_book_purchase_expenses: 'expense',
  'كل_سبعه_وستين_شهر': 'every_67_months', 'كل_سبعة_وستين_شهر': 'every_67_months',
  every_sixty_seven_months: 'every_67_months',
  'alle_siebenundsechzig_monate': 'every_67_months',
  'كل_خمسه_وستين_يوم': 'every_65_days', 'كل_خمسة_وستين_يوم': 'every_65_days',
  every_sixty_five_days: 'every_65_days',
  'alle_fünfundsechzig_tage': 'every_65_days',
  'كل_سته_وستين_يوم': 'every_66_days', 'كل_ستة_وستين_يوم': 'every_66_days',
  every_sixty_six_days: 'every_66_days',
  'alle_sechsundsechzig_tage': 'every_66_days',
  'كل_سته_وستين_شهر': 'every_66_months', 'كل_ستة_وستين_شهر': 'every_66_months',
  every_sixty_six_months: 'every_66_months',
  'alle_sechsundsechzig_monate': 'every_66_months',
  'كل_سنتين_وست_شهور': 'every_30_months',
  every_two_years_and_six_months: 'every_30_months',
  alle_zwei_jahre_und_sechs_monate: 'every_30_months',
};
// R75: قبضت تمن الحصة بالكامل re-billed, تمن الحصة لسه ما وصلش owing,
// دفع سدس تمن الحصة بس partial, كان موجود من أول دقيقة في الحصة present,
// ما بانش في حصة النهاردة خالص absent, حصة لايف عبر جوجل ميت online,
// حصة حضورية في فصل المدرسة offline, حصة النهاردة اتحذفت من الجدول
// cancelled, حصة هدية من غير تمن exempt, دخل مراجعات ليلة الامتحان/
// مصاريف طباعة المذكرات finance categories, كل تلاتة وستين شهر/أربعة
// وستين يوم frequencies.
const R75_TOK: Record<string, string> = {
  'قبضت_تمن_الحصه_بالكامل': 'paid', 'قبضت_تمن_الحصة_بالكامل': 'paid',
  lesson_price_received_in_full: 'paid',
  'stundenpreis_vollständig_eingegangen': 'paid',
  'تمن_الحصه_لسه_ما_وصلش': 'not_paid', 'تمن_الحصة_لسه_ما_وصلش': 'not_paid',
  lesson_price_has_not_arrived_yet: 'not_paid',
  'stundenpreis_noch_nicht_eingegangen': 'not_paid',
  'دفع_سدس_تمن_الحصه_بس': 'partial', 'دفع_سدس_تمن_الحصة_بس': 'partial',
  paid_a_sixth_of_the_lesson_price: 'partial',
  'nur_ein_sechstel_des_stundenpreises_bezahlt': 'partial',
  'كان_موجود_من_أول_دقيقه_في_الحصه': 'present',
  'كان_موجود_من_أول_دقيقة_في_الحصة': 'present',
  was_there_from_the_first_minute_of_the_lesson: 'present',
  war_ab_der_ersten_minute_der_stunde_da: 'present',
  'ما_بانش_في_حصه_النهارده_خالص': 'absent',
  'ما_بانش_في_حصة_النهاردة_خالص': 'absent',
  did_not_appear_in_todays_lesson_at_all: 'absent',
  ist_in_der_heutigen_stunde_gar_nicht_aufgetaucht: 'absent',
  'حصه_لايف_عبر_جوجل_ميت': 'online', 'حصة_لايف_عبر_جوجل_ميت': 'online',
  live_lesson_over_google_meet: 'online',
  online_stunde_per_google_meet: 'online',
  'حصه_حضوريه_في_فصل_المدرسه': 'offline',
  'حصة_حضورية_في_فصل_المدرسة': 'offline',
  in_person_lesson_in_the_school_classroom: 'offline',
  'präsenzstunde_im_klassenzimmer_der_schule': 'offline',
  'حصه_النهارده_اتحذفت_من_الجدول': 'cancelled',
  'حصة_النهاردة_اتحذفت_من_الجدول': 'cancelled',
  todays_lesson_was_removed_from_the_schedule: 'cancelled',
  die_heutige_stunde_wurde_aus_dem_plan_gestrichen: 'cancelled',
  'حصه_هديه_من_غير_تمن': 'exempted', 'حصة_هدية_من_غير_تمن': 'exempted',
  gift_lesson_with_no_price: 'exempted',
  geschenkstunde_ohne_preis: 'exempted',
  'دخل_مراجعات_ليله_الامتحان': 'income', 'دخل_مراجعات_ليلة_الامتحان': 'income',
  exam_eve_revision_income: 'income',
  'مصاريف_طباعه_المذكرات': 'expense', 'مصاريف_طباعة_المذكرات': 'expense',
  booklet_printing_expenses: 'expense',
  'كل_تلاته_وستين_شهر': 'every_63_months', 'كل_تلاتة_وستين_شهر': 'every_63_months',
  every_sixty_three_months: 'every_63_months',
  'alle_dreiundsechzig_monate': 'every_63_months',
  'كل_أربعه_وستين_يوم': 'every_64_days', 'كل_أربعة_وستين_يوم': 'every_64_days',
  every_sixty_four_days: 'every_64_days',
  'alle_vierundsechzig_tage': 'every_64_days',
};
// R74: قبضت أجرة الحصة كاملة re-billed, أجرة الحصة لسه ما اتدفعتش owing,
// دفع خمس أجرة الحصة بس partial, كان حاضر طول وقت الحصة present,
// ما حضرش حصة النهاردة أبدا absent, حصة عن بعد عبر مايكروسوفت تيمز
// online, حصة حضورية في قاعة المدرسة offline, حصة النهاردة اتلغت نهائيا
// cancelled, حصة من غير أي مقابل خالص exempt, دخل حصص ليلة الامتحان/
// مصاريف وسائل الشرح finance categories, كل اتنين/تلاتة وستين frequencies.
const R74_TOK: Record<string, string> = {
  'قبضت_أجره_الحصه_كامله': 'paid', 'قبضت_أجرة_الحصة_كاملة': 'paid',
  lesson_charge_collected_in_full: 'paid',
  'stundenbetrag_vollständig_erhalten': 'paid',
  'أجره_الحصه_لسه_ما_اتدفعتش': 'not_paid', 'أجرة_الحصة_لسه_ما_اتدفعتش': 'not_paid',
  lesson_charge_still_unpaid: 'not_paid',
  'stundenbetrag_noch_nicht_bezahlt': 'not_paid',
  'دفع_خمس_أجره_الحصه_بس': 'partial', 'دفع_خمس_أجرة_الحصة_بس': 'partial',
  paid_a_fifth_of_the_lesson_charge: 'partial',
  'nur_ein_fünftel_des_stundenbetrags_bezahlt': 'partial',
  'كان_حاضر_طول_وقت_الحصه': 'present', 'كان_حاضر_طول_وقت_الحصة': 'present',
  present_for_the_whole_lesson_time: 'present',
  'während_der_gesamten_stunde_anwesend': 'present',
  'ما_حضرش_حصه_النهارده_أبدا': 'absent', 'ما_حضرش_حصة_النهاردة_أبدا': 'absent',
  never_showed_up_for_todays_lesson: 'absent',
  ist_zur_heutigen_stunde_nicht_erschienen: 'absent',
  'حصه_عن_بعد_عبر_مايكروسوفت_تيمز': 'online', 'حصة_عن_بعد_عبر_مايكروسوفت_تيمز': 'online',
  remote_lesson_over_microsoft_teams: 'online',
  'fernstunde_über_microsoft_teams': 'online',
  'حصه_حضوريه_في_قاعه_المدرسه': 'offline', 'حصة_حضورية_في_قاعة_المدرسة': 'offline',
  in_person_lesson_in_the_school_hall: 'offline',
  'präsenzstunde_in_der_schulhalle': 'offline',
  'حصه_النهارده_اتلغت_نهائيا': 'cancelled', 'حصة_النهاردة_اتلغت_نهائيا': 'cancelled',
  todays_lesson_is_cancelled_for_good: 'cancelled',
  'die_heutige_stunde_ist_endgültig_abgesagt': 'cancelled',
  'حصه_من_غير_أي_مقابل_خالص': 'exempted', 'حصة_من_غير_أي_مقابل_خالص': 'exempted',
  'حصه_من_غير_اي_مقابل_خالص': 'exempted',
  lesson_with_no_charge_whatsoever: 'exempted',
  'stunde_ganz_ohne_gebühr': 'exempted',
  'دخل_حصص_ليله_الامتحان': 'income', 'دخل_حصص_ليلة_الامتحان': 'income',
  exam_eve_lesson_income: 'income',
  'مصاريف_وسائل_الشرح': 'expense',
  teaching_media_expenses: 'expense',
  'كل_اتنين_وستين_يوم': 'every_62_days',
  every_sixty_two_days: 'every_62_days',
  'alle_zweiundsechzig_tage': 'every_62_days',
  'كل_اتنين_وستين_شهر': 'every_62_months',
  every_sixty_two_months: 'every_62_months',
  'alle_zweiundsechzig_monate': 'every_62_months',
  'كل_تلاته_وستين_يوم': 'every_63_days', 'كل_تلاتة_وستين_يوم': 'every_63_days',
  every_sixty_three_days: 'every_63_days',
  'alle_dreiundsechzig_tage': 'every_63_days',
};
// R73: خلاص قبضت حساب الحصة re-billed, حساب الحصة لسه ما اتسددش owing,
// دفع تلت حساب الحصة بس partial, كان حاضر من أول الحصة present,
// ما حضرش درس النهاردة خالص absent, حصة مباشرة على مايكروسوفت تيمز
// online, حصة حضورية في مقر المدرسة offline, حصة النهاردة ملغية رسميا
// cancelled, حصة من غير أي رسوم exempt, دخل حصص الامتحانات/مصاريف
// أدوات الشرح finance categories, كل ستين/واحد وستين frequencies.
const R73_TOK: Record<string, string> = {
  'خلاص_قبضت_حساب_الحصه': 'paid', 'خلاص_قبضت_حساب_الحصة': 'paid',
  lesson_bill_settled_completely: 'paid',
  'stundenrechnung_vollständig_beglichen': 'paid',
  'حساب_الحصه_لسه_ما_اتسددش': 'not_paid', 'حساب_الحصة_لسه_ما_اتسددش': 'not_paid',
  lesson_bill_still_not_settled: 'not_paid',
  'stundenrechnung_noch_nicht_beglichen': 'not_paid',
  'دفع_تلت_حساب_الحصه_بس': 'partial', 'دفع_تلت_حساب_الحصة_بس': 'partial',
  paid_a_third_of_the_lesson_bill: 'partial',
  'nur_ein_drittel_der_stundenrechnung_bezahlt': 'partial',
  'كان_حاضر_من_أول_الحصه': 'present', 'كان_حاضر_من_أول_الحصة': 'present',
  present_from_the_start_of_the_lesson: 'present',
  von_anfang_der_stunde_anwesend: 'present',
  'ما_حضرش_درس_النهارده_خالص': 'absent', 'ما_حضرش_درس_النهاردة_خالص': 'absent',
  did_not_attend_todays_lesson_at_all: 'absent',
  war_bei_der_heutigen_stunde_nicht_dabei: 'absent',
  'حصه_مباشره_علي_مايكروسوفت_تيمز': 'online', 'حصة_مباشرة_على_مايكروسوفت_تيمز': 'online',
  live_lesson_on_microsoft_teams: 'online',
  'live_stunde_über_microsoft_teams': 'online',
  'حصه_حضوريه_في_مقر_المدرسه': 'offline', 'حصة_حضورية_في_مقر_المدرسة': 'offline',
  in_person_lesson_at_the_school: 'offline',
  'präsenzstunde_in_der_schule': 'offline',
  'حصه_النهارده_ملغيه_رسميا': 'cancelled', 'حصة_النهاردة_ملغية_رسميا': 'cancelled',
  todays_lesson_is_officially_cancelled: 'cancelled',
  die_heutige_stunde_ist_offiziell_abgesagt: 'cancelled',
  'حصه_من_غير_أي_رسوم': 'exempted', 'حصة_من_غير_أي_رسوم': 'exempted',
  'حصه_من_غير_اي_رسوم': 'exempted',
  lesson_without_any_fees_at_all: 'exempted',
  'stunde_ohne_jegliche_gebühren': 'exempted',
  'دخل_حصص_الامتحانات': 'income',
  exam_lesson_income: 'income',
  'مصاريف_أدوات_الشرح': 'expense',
  teaching_aids_expenses: 'expense',
  'كل_ستين_يوم': 'every_60_days',
  every_sixty_days: 'every_60_days',
  'alle_sechzig_tage': 'every_60_days',
  'كل_ستين_شهر': 'every_60_months',
  every_sixty_months: 'every_60_months',
  'alle_sechzig_monate': 'every_60_months',
  'كل_واحد_وستين_يوم': 'every_61_days',
  every_sixty_one_days: 'every_61_days',
  'alle_einundsechzig_tage': 'every_61_days',
};
// R72: قبضت تمن الحصة كاملا re-billed, تمن الحصة لسه ما اتدفعش owing,
// دفع ربع تمن الحصة بس partial, كان موجود طول الحصة present,
// غاب عن حصة النهاردة absent, حصة مباشرة عبر الإنترنت online, حصة
// حضورية بمقر السنتر offline, اتلغت حصة النهاردة رسميا cancelled, حصة
// من غير مقابل مادي exempt, دخل حصص المراجعة/مصاريف خامات التدريس
// finance categories, كل تمانية/تسعة وخمسين frequencies.
const R72_TOK: Record<string, string> = {
  'قبضت_تمن_الحصه_كاملا': 'paid', 'قبضت_تمن_الحصة_كاملا': 'paid',
  lesson_fee_collected_in_full: 'paid',
  'unterrichtsgebühr_vollständig_erhalten': 'paid',
  'تمن_الحصه_لسه_ما_اتدفعش': 'not_paid', 'تمن_الحصة_لسه_ما_اتدفعش': 'not_paid',
  lesson_fee_still_unpaid_today: 'not_paid',
  'stundengebühr_noch_offen': 'not_paid',
  'دفع_ربع_تمن_الحصه_بس': 'partial', 'دفع_ربع_تمن_الحصة_بس': 'partial',
  paid_a_quarter_of_the_lesson_fee: 'partial',
  'nur_ein_viertel_der_stundengebühr_bezahlt': 'partial',
  'كان_موجود_طول_الحصه': 'present', 'كان_موجود_طول_الحصة': 'present',
  stayed_for_the_entire_lesson: 'present',
  war_die_ganze_unterrichtsstunde_anwesend: 'present',
  'غاب_عن_حصه_النهارده': 'absent', 'غاب_عن_حصة_النهاردة': 'absent',
  missed_todays_lesson_completely: 'absent',
  war_heute_im_unterricht_abwesend: 'absent',
  'حصه_مباشره_عبر_الإنترنت': 'online', 'حصة_مباشرة_عبر_الإنترنت': 'online',
  live_lesson_over_the_internet: 'online',
  'online_stunde_über_das_internet': 'online',
  'حصه_حضوريه_بمقر_السنتر': 'offline', 'حصة_حضورية_بمقر_السنتر': 'offline',
  face_to_face_lesson_in_the_classroom: 'offline',
  'präsenzunterricht_im_klassenzimmer': 'offline',
  'اتلغت_حصه_النهارده_رسميا': 'cancelled', 'اتلغت_حصة_النهاردة_رسميا': 'cancelled',
  todays_lesson_was_officially_cancelled: 'cancelled',
  die_heutige_stunde_wurde_offiziell_abgesagt: 'cancelled',
  'حصه_من_غير_مقابل_مادي': 'exempted', 'حصة_من_غير_مقابل_مادي': 'exempted',
  lesson_with_no_payment_required: 'exempted',
  unterricht_ohne_jede_bezahlung: 'exempted',
  'دخل_حصص_المراجعه': 'income', 'دخل_حصص_المراجعة': 'income',
  revision_lesson_income: 'income',
  'مصاريف_خامات_التدريس': 'expense',
  teaching_supplies_expenses: 'expense',
  'كل_تمانيه_وخمسين_يوم': 'every_58_days', 'كل_تمانية_وخمسين_يوم': 'every_58_days',
  every_fifty_eight_days: 'every_58_days',
  'alle_achtundfünfzig_tage': 'every_58_days',
  'كل_تمانيه_وخمسين_شهر': 'every_58_months', 'كل_تمانية_وخمسين_شهر': 'every_58_months',
  every_fifty_eight_months: 'every_58_months',
  'alle_achtundfünfzig_monate': 'every_58_months',
  'كل_تسعه_وخمسين_يوم': 'every_59_days', 'كل_تسعة_وخمسين_يوم': 'every_59_days',
  every_fifty_nine_days: 'every_59_days',
  'alle_neunundfünfzig_tage': 'every_59_days',
};
// R71: وصلني تمن الحصة بالكامل re-billed, لسه مستني تمن الحصة owing,
// دفع نص تمن الحصة بس partial, حضر من بداية الحصة لنهايتها present,
// ما جاش حصة النهاردة خالص absent, حصة عن بعد على زوم online, حصة
// حضورية داخل الفصل offline, لغينا حصة النهاردة خلاص cancelled, حصة
// هدية من غير حساب exempt, دخل دروس المجموعات/مصاريف التنقل اليومي
// finance categories, كل ستة/سبعة وخمسين frequencies.
const R71_TOK: Record<string, string> = {
  'وصلني_تمن_الحصه_بالكامل': 'paid', 'وصلني_تمن_الحصة_بالكامل': 'paid',
  full_lesson_payment_received_today: 'paid',
  'stundengebühr_vollständig_eingegangen': 'paid',
  'لسه_مستني_تمن_الحصه': 'not_paid', 'لسه_مستني_تمن_الحصة': 'not_paid',
  still_waiting_for_the_lesson_payment: 'not_paid',
  'warte_noch_auf_die_stundengebühr': 'not_paid',
  'دفع_نص_تمن_الحصه_بس': 'partial', 'دفع_نص_تمن_الحصة_بس': 'partial',
  paid_half_of_the_course_fee_only: 'partial',
  'nur_die_hälfte_der_stundengebühr_bezahlt': 'partial',
  'حضر_من_بدايه_الحصه_لنهايتها': 'present', 'حضر_من_بداية_الحصة_لنهايتها': 'present',
  attended_the_entire_session_today: 'present',
  'war_während_der_gesamten_stunde_da': 'present',
  'ما_جاش_حصه_النهارده_خالص': 'absent', 'ما_جاش_حصة_النهاردة_خالص': 'absent',
  skipped_todays_class_entirely: 'absent',
  hat_die_heutige_stunde_verpasst: 'absent',
  'حصه_عن_بعد_علي_زوم': 'online', 'حصة_عن_بعد_على_زوم': 'online',
  remote_lesson_via_zoom: 'online',
  fernstunde_per_zoom: 'online',
  'حصه_حضوريه_داخل_الفصل': 'offline', 'حصة_حضورية_داخل_الفصل': 'offline',
  in_person_lesson_at_the_center: 'offline',
  unterricht_im_klassenzimmer_vor_ort: 'offline',
  'لغينا_حصه_النهارده_خلاص': 'cancelled', 'لغينا_حصة_النهاردة_خلاص': 'cancelled',
  we_called_off_todays_class: 'cancelled',
  die_heutige_stunde_ist_abgesagt_worden: 'cancelled',
  'حصه_هديه_من_غير_حساب': 'exempted', 'حصة_هدية_من_غير_حساب': 'exempted',
  lesson_offered_at_zero_cost: 'exempted',
  stunde_zum_nulltarif: 'exempted',
  'دخل_دروس_المجموعات': 'income',
  group_lesson_income: 'income',
  'مصاريف_التنقل_اليومي': 'expense',
  transport_expenses: 'expense',
  'كل_سته_وخمسين_يوم': 'every_56_days', 'كل_ستة_وخمسين_يوم': 'every_56_days',
  every_fifty_six_days: 'every_56_days',
  'alle_sechsundfünfzig_tage': 'every_56_days',
  'كل_سته_وخمسين_شهر': 'every_56_months', 'كل_ستة_وخمسين_شهر': 'every_56_months',
  every_fifty_six_months: 'every_56_months',
  'alle_sechsundfünfzig_monate': 'every_56_months',
  'كل_سبعه_وخمسين_يوم': 'every_57_days', 'كل_سبعة_وخمسين_يوم': 'every_57_days',
  every_fifty_seven_days: 'every_57_days',
  'alle_siebenundfünfzig_tage': 'every_57_days',
};
// R70: استلمت تمن الحصة كامل re-billed, لسه تمن الحصة ما وصلش owing,
// دفع جزء من تمن الحصة partial, حضر الحصة من أولها present,
// ما حضرش حصة النهاردة absent, حصة لايف على جوجل ميت online, حصة
// حضورية في قاعة المحاضرات offline, حصة النهاردة اتشالت من الجدول
// cancelled, حصة مجانية تماما exempt, دخل الحصص الفردية/مصاريف
// الطباعة والتصوير finance categories, كل أربعة/خمسة وخمسين frequencies.
const R70_TOK: Record<string, string> = {
  'استلمت_تمن_الحصه_كامل': 'paid', 'استلمت_تمن_الحصة_كامل': 'paid',
  course_fee_paid_in_full: 'paid',
  'kursgebühr_komplett_erhalten': 'paid',
  'لسه_تمن_الحصه_ما_وصلش': 'not_paid', 'لسه_تمن_الحصة_ما_وصلش': 'not_paid',
  lesson_payment_has_not_arrived_yet: 'not_paid',
  stundenbetrag_noch_nicht_eingegangen: 'not_paid',
  'دفع_جزء_من_تمن_الحصه': 'partial', 'دفع_جزء_من_تمن_الحصة': 'partial',
  paid_part_of_the_lesson_fee: 'partial',
  'teil_der_stundengebühr_bezahlt': 'partial',
  'حضر_الحصه_من_أولها': 'present', 'حضر_الحصة_من_أولها': 'present',
  attended_class_from_start_to_finish: 'present',
  war_die_ganze_stunde_anwesend: 'present',
  'ما_حضرش_حصه_النهارده': 'absent', 'ما_حضرش_حصة_النهاردة': 'absent',
  was_absent_from_todays_lesson: 'absent',
  fehlte_in_der_heutigen_stunde: 'absent',
  'حصه_لايف_علي_جوجل_ميت': 'online', 'حصة_لايف_على_جوجل_ميت': 'online',
  live_class_on_google_meet: 'online',
  'live_stunde_über_google_meet': 'online',
  'حصه_حضوريه_في_قاعه_المحاضرات': 'offline', 'حصة_حضورية_في_قاعة_المحاضرات': 'offline',
  face_to_face_lesson_at_the_centre: 'offline',
  'präsenzstunde_im_zentrum': 'offline',
  'حصه_النهارده_اتشالت_من_الجدول': 'cancelled', 'حصة_النهاردة_اتشالت_من_الجدول': 'cancelled',
  todays_lesson_has_been_called_off: 'cancelled',
  die_heutige_stunde_wurde_gestrichen: 'cancelled',
  'حصه_مجانيه_تماما': 'exempted', 'حصة_مجانية_تماما': 'exempted',
  lesson_completely_free_of_charge: 'exempted',
  'stunde_völlig_kostenlos': 'exempted',
  'دخل_الحصص_الفرديه': 'income', 'دخل_الحصص_الفردية': 'income',
  private_lesson_revenue: 'income',
  'مصاريف_الطباعه_والتصوير': 'expense', 'مصاريف_الطباعة_والتصوير': 'expense',
  printing_and_photocopying_expenses: 'expense',
  'كل_أربعه_وخمسين_يوم': 'every_54_days', 'كل_أربعة_وخمسين_يوم': 'every_54_days',
  every_fifty_four_days: 'every_54_days',
  'alle_vierundfünfzig_tage': 'every_54_days',
  'كل_أربعه_وخمسين_شهر': 'every_54_months', 'كل_أربعة_وخمسين_شهر': 'every_54_months',
  every_fifty_four_months: 'every_54_months',
  'alle_vierundfünfzig_monate': 'every_54_months',
  'كل_خمسه_وخمسين_يوم': 'every_55_days', 'كل_خمسة_وخمسين_يوم': 'every_55_days',
  every_fifty_five_days: 'every_55_days',
  'alle_fünfundfünfzig_tage': 'every_55_days',
};
// R69: قبضت فلوس الدرس خلاص re-billed, لسه مستني تحويل الحصة owing,
// دفعت دفعة أولى بس partial, حضرت والتزمت بالحصة present,
// غاب عن درس النهاردة absent, درس مباشر عبر زوم online, حصة في
// قاعة الدرس offline, ألغينا حصة بكرة cancelled, حصة هدية من غير
// مقابل exempt, دخل الحصص الجماعية/stationery expenses finance
// categories, كل اتنين/تلاتة وخمسين frequencies.
const R69_TOK: Record<string, string> = {
  'قبضت_فلوس_الدرس_خلاص': 'paid',
  lesson_fee_received_in_full: 'paid',
  'kursgebühr_erhalten': 'paid',
  'لسه_مستني_تحويل_الحصه': 'not_paid', 'لسه_مستني_تحويل_الحصة': 'not_paid',
  payment_for_the_lesson_is_still_pending: 'not_paid',
  'zahlung_für_die_stunde_steht_noch_aus': 'not_paid',
  'دفعت_دفعه_أولي_بس': 'partial', 'دفعت_دفعة_أولى_بس': 'partial',
  paid_a_first_installment_only: 'partial',
  nur_eine_anzahlung_bezahlt: 'partial',
  'حضرت_والتزمت_بالحصه': 'present', 'حضرت_والتزمت_بالحصة': 'present',
  attended_the_lesson_on_time: 'present',
  'war_pünktlich_im_unterricht': 'present',
  'غاب_عن_درس_النهارده': 'absent', 'غاب_عن_درس_النهاردة': 'absent',
  missed_todays_class_entirely: 'absent',
  hat_die_stunde_heute_verpasst: 'absent',
  'درس_مباشر_عبر_زوم': 'online',
  live_lesson_over_zoom: 'online',
  'live_unterricht_über_zoom': 'online',
  'حصه_في_قاعه_الدرس': 'offline', 'حصة_في_قاعة_الدرس': 'offline',
  lesson_in_the_classroom: 'offline',
  unterricht_im_klassenzimmer: 'offline',
  'ألغينا_حصه_بكره': 'cancelled', 'ألغينا_حصة_بكرة': 'cancelled',
  tomorrows_lesson_is_cancelled: 'cancelled',
  die_stunde_morgen_ist_abgesagt: 'cancelled',
  'حصه_هديه_من_غير_مقابل': 'exempted', 'حصة_هدية_من_غير_مقابل': 'exempted',
  gift_lesson_at_no_charge: 'exempted',
  geschenkstunde_ohne_kosten: 'exempted',
  'دخل_الحصص_الجماعيه': 'income', 'دخل_الحصص_الجماعية': 'income',
  group_lesson_revenue: 'income',
  stationery_expenses: 'expense',
  'مصاريف_الورق_والحبر': 'expense',
  'كل_اتنين_وخمسين_يوم': 'every_52_days',
  every_fifty_two_days: 'every_52_days',
  'alle_zweiundfünfzig_tage': 'every_52_days',
  'كل_اتنين_وخمسين_شهر': 'every_52_months',
  every_fifty_two_months: 'every_52_months',
  'alle_zweiundfünfzig_monate': 'every_52_months',
  'كل_تلاته_وخمسين_يوم': 'every_53_days', 'كل_تلاتة_وخمسين_يوم': 'every_53_days',
  every_fifty_three_days: 'every_53_days',
  'alle_dreiundfünfzig_tage': 'every_53_days',
};
// R68: استلمت فلوس الحصة كاش re-billed, لسه مدفعش تمن الحصة owing,
// دفع نص المبلغ بس partial, حضرت من أول دقيقة لآخر دقيقة present,
// غابت عن حصة النهاردة absent, حصة أونلاين على النت online, درس
// حضوري في المدرسة offline, حصة النهاردة اتلغت خلاص cancelled,
// الحصة دي من غير فلوس exempt, دخل الدروس الأونلاين/internet
// expenses finance categories, كل خمسين شهر/واحد وخمسين frequencies.
const R68_TOK: Record<string, string> = {
  'استلمت_فلوس_الحصه_كاش': 'paid', 'استلمت_فلوس_الحصة_كاش': 'paid',
  the_lesson_payment_has_arrived: 'paid',
  'zahlung_für_die_stunde_eingegangen': 'paid',
  'لسه_مدفعش_تمن_الحصه': 'not_paid', 'لسه_مدفعش_تمن_الحصة': 'not_paid',
  lesson_fee_remains_unpaid: 'not_paid',
  'stundengebühr_ist_noch_offen': 'not_paid',
  'دفع_نص_المبلغ_بس': 'partial',
  half_the_lesson_fee_was_paid: 'partial',
  'die_hälfte_der_gebühr_bezahlt': 'partial',
  'حضرت_من_أول_دقيقه_لآخر_دقيقه': 'present', 'حضرت_من_أول_دقيقة_لآخر_دقيقة': 'present',
  present_for_the_whole_session: 'present',
  die_ganze_zeit_anwesend_gewesen: 'present',
  'غابت_عن_حصه_النهارده': 'absent', 'غابت_عن_حصة_النهاردة': 'absent',
  absent_from_todays_lesson: 'absent',
  war_heute_nicht_da: 'absent',
  'حصه_أونلاين_علي_النت': 'online', 'حصة_أونلاين_على_النت': 'online',
  lesson_held_online_via_video: 'online',
  'online_unterricht_über_zoom': 'online',
  'درس_حضوري_في_المدرسه': 'offline', 'درس_حضوري_في_المدرسة': 'offline',
  lesson_at_the_school_building: 'offline',
  unterricht_vor_ort_in_der_schule: 'offline',
  'حصه_النهارده_اتلغت_خلاص': 'cancelled', 'حصة_النهاردة_اتلغت_خلاص': 'cancelled',
  lesson_cancelled_for_today: 'cancelled',
  stunde_heute_abgesagt: 'cancelled',
  'الحصه_دي_من_غير_فلوس': 'exempted', 'الحصة_دي_من_غير_فلوس': 'exempted',
  free_trial_lesson: 'exempted',
  'probestunde_ohne_gebühr': 'exempted',
  'دخل_الدروس_الأونلاين': 'income',
  online_lesson_income: 'income',
  course_subscription_revenue: 'income',
  internet_expenses: 'expense',
  'مصاريف_الكتب_المدرسيه': 'expense', 'مصاريف_الكتب_المدرسية': 'expense',
  'كل_خمسين_شهر': 'every_50_months',
  every_fifty_months: 'every_50_months',
  'alle_fünfzig_monate': 'every_50_months',
  'كل_واحد_وخمسين_يوم': 'every_51_days',
  every_fifty_one_days: 'every_51_days',
  'alle_einundfünfzig_tage': 'every_51_days',
  'كل_واحد_وخمسين_شهر': 'every_51_months',
  every_fifty_one_months: 'every_51_months',
  'alle_einundfünfzig_monate': 'every_51_months',
};
// R67: تم سداد مبلغ الدرس بالكامل/وصل تحويل الحصة re-billed, الفلوس
// لسه ما وصلتش لحسابي owing, دفعت جزء من فلوس الحصة partial, حضرت
// الحصة كاملة present, did not show up absent, درس عبر مكالمة فيديو
// online, حصة وجها لوجه في السنتر offline, today lesson was called
// off cancelled, حصة مجانية للطالبة exempt, دخل الحصص الخاصة/مصاريف
// الكهربا finance categories, كل تمانية/تسعة وأربعين/ألفين frequencies.
const R67_TOK: Record<string, string> = {
  'تم_سداد_مبلغ_الدرس_بالكامل': 'paid',
  'وصل_تحويل_الحصه': 'paid', 'وصل_تحويل_الحصة': 'paid',
  lesson_fee_fully_settled: 'paid',
  'kursgebühr_vollständig_bezahlt': 'paid',
  'الفلوس_لسه_ما_وصلتش_لحسابي': 'not_paid',
  fee_still_not_paid: 'not_paid',
  'gebühr_noch_nicht_bezahlt': 'not_paid',
  'دفعت_جزء_من_فلوس_الحصه': 'partial', 'دفعت_جزء_من_فلوس_الحصة': 'partial',
  part_of_the_fee_paid: 'partial',
  'einen_teil_der_gebühr_bezahlt': 'partial',
  'حضرت_الحصه_كامله': 'present', 'حضرت_الحصة_كاملة': 'present',
  attended_from_start_to_finish: 'present',
  die_ganze_stunde_anwesend: 'present',
  did_not_show_up_for_the_lesson: 'absent',
  heute_nicht_zum_unterricht_gekommen: 'absent',
  'درس_عبر_مكالمه_فيديو': 'online', 'درس_عبر_مكالمة_فيديو': 'online',
  remote_lesson_over_the_internet: 'online',
  unterricht_per_videokonferenz: 'online',
  'حصه_وجها_لوجه_في_السنتر': 'offline', 'حصة_وجها_لوجه_في_السنتر': 'offline',
  face_to_face_lesson_at_the_center: 'offline',
  'präsenzunterricht_im_zentrum': 'offline',
  today_lesson_was_called_off: 'cancelled',
  'die_heutige_stunde_fällt_aus': 'cancelled',
  'حصه_مجانيه_للطالبه': 'exempted', 'حصة_مجانية_للطالبة': 'exempted',
  complimentary_lesson_no_fee: 'exempted',
  kostenfreie_probestunde: 'exempted',
  'دخل_الحصص_الخاصه': 'income', 'دخل_الحصص_الخاصة': 'income',
  private_tutoring_revenue: 'income',
  'إيرادات_الاشتراكات_الشهريه': 'income', 'إيرادات_الاشتراكات_الشهرية': 'income',
  'مصاريف_الكهربا': 'expense',
  'مصاريف_الطباعه': 'expense', 'مصاريف_الطباعة': 'expense',
  'كل_تمانيه_وأربعين_يوم': 'every_48_days', 'كل_تمانية_وأربعين_يوم': 'every_48_days',
  every_forty_eight_days: 'every_48_days',
  alle_achtundvierzig_tage: 'every_48_days',
  'كل_تمانيه_وأربعين_شهر': 'every_48_months', 'كل_تمانية_وأربعين_شهر': 'every_48_months',
  every_forty_eight_months: 'every_48_months',
  alle_achtundvierzig_monate: 'every_48_months',
  'كل_تسعه_وأربعين_يوم': 'every_49_days', 'كل_تسعة_وأربعين_يوم': 'every_49_days',
  every_forty_nine_days: 'every_49_days',
  alle_neunundvierzig_tage: 'every_49_days',
  'كل_ألفين_يوم': 'every_2000_days',
  every_two_thousand_days: 'every_2000_days',
  alle_zweitausend_tage: 'every_2000_days',
  'كل_ألفين_شهر': 'every_2000_months',
  every_two_thousand_months: 'every_2000_months',
  alle_zweitausend_monate: 'every_2000_months',
};
// R66: الفلوس وصلت كاملة/تم استلام مبلغ الحصة re-billed, المبلغ لسه
// ما اتدفعش owing, دفعت جزء صغير من المبلغ partial, حضرت الدرس من
// أوله لآخره present, غابت عن الحصة كلها absent, حصة مباشرة على
// الإنترنت online, حصة في مقر المدرسة offline, تم إلغاء حصة اليوم
// cancelled, درس مجاني تماما exempt, إيرادات الكورسات المسجلة/
// مصاريف الإنترنت finance categories, كل أربعة وأربعين/ألف frequencies.
const R66_TOK: Record<string, string> = {
  'الفلوس_وصلت_كامله': 'paid', 'الفلوس_وصلت_كاملة': 'paid',
  'تم_استلام_مبلغ_الحصه': 'paid', 'تم_استلام_مبلغ_الحصة': 'paid',
  'zahlung_vollständig_eingegangen': 'paid',
  'المبلغ_لسه_ما_اتدفعش': 'not_paid',
  'الفلوس_لسه_ما_جاتش': 'not_paid',
  'دفعت_جزء_صغير_من_المبلغ': 'partial', partial_amount_paid: 'partial',
  'حضرت_الدرس_من_أوله_لآخره': 'present',
  was_present_for_the_whole_lesson: 'present',
  'غابت_عن_الحصه_كلها': 'absent', 'غابت_عن_الحصة_كلها': 'absent',
  absent_for_the_entire_lesson: 'absent',
  'حصه_مباشره_علي_الإنترنت': 'online', 'حصة_مباشرة_على_الإنترنت': 'online',
  lesson_via_video_call: 'online', online_unterrichtsstunde: 'online',
  'حصه_في_مقر_المدرسه': 'offline', 'حصة_في_مقر_المدرسة': 'offline',
  in_person_lesson_at_school: 'offline',
  'تم_إلغاء_حصه_اليوم': 'cancelled', 'تم_إلغاء_حصة_اليوم': 'cancelled',
  die_stunde_wurde_abgesagt: 'cancelled',
  'درس_مجاني_تماما': 'exempted', free_lesson_for_the_student: 'exempted',
  'إيرادات_الكورسات_المسجله': 'income', 'إيرادات_الكورسات_المسجلة': 'income',
  online_course_revenue: 'income',
  'مبيعات_المذكرات_الدراسيه': 'income', 'مبيعات_المذكرات_الدراسية': 'income',
  'مصاريف_الإنترنت': 'expense', internet_costs: 'expense',
  'مصاريف_الأدوات_المكتبيه': 'expense', 'مصاريف_الأدوات_المكتبية': 'expense',
  'كل_أربعه_وأربعين_يوم': 'every_44_days', 'كل_أربعة_وأربعين_يوم': 'every_44_days',
  every_forty_four_days: 'every_44_days',
  alle_vierundvierzig_tage: 'every_44_days',
  'كل_أربعه_وأربعين_شهر': 'every_44_months', 'كل_أربعة_وأربعين_شهر': 'every_44_months',
  every_forty_four_months: 'every_44_months',
  alle_vierundvierzig_monate: 'every_44_months',
  'كل_سته_وأربعين_يوم': 'every_46_days', 'كل_ستة_وأربعين_يوم': 'every_46_days',
  every_forty_six_days: 'every_46_days',
  alle_sechsundvierzig_tage: 'every_46_days',
  'كل_سبعه_وأربعين_يوم': 'every_47_days', 'كل_سبعة_وأربعين_يوم': 'every_47_days',
  every_forty_seven_days: 'every_47_days',
  alle_siebenundvierzig_tage: 'every_47_days',
  'كل_ألف_يوم': 'every_1000_days',
  every_one_thousand_days: 'every_1000_days',
  alle_tausend_tage: 'every_1000_days',
  'كل_ألف_شهر': 'every_1000_months',
  every_one_thousand_months: 'every_1000_months',
  alle_tausend_monate: 'every_1000_months',
};
const R65_TOK: Record<string, string> = {
  'استلمت_فلوس_الحصه_كامله': 'paid', 'استلمت_فلوس_الحصة_كاملة': 'paid',
  'وصلني_المبلغ_علي_المحفظه': 'paid', 'وصلني_المبلغ_على_المحفظة': 'paid',
  'betrag_vollständig_erhalten': 'paid',
  'لسه_ما_دفعتش_حاجه': 'not_paid', 'لسه_ما_دفعتش_حاجة': 'not_paid',
  'لسه_المبلغ_ما_اتدفعش': 'not_paid',
  'دفعت_نص_المبلغ': 'partial', half_the_amount_paid: 'partial',
  'حضرت_الحصه_كلها_من_الأول_للآخر': 'present',
  'حضرت_الحصة_كلها_من_الأول_للآخر': 'present',
  attended_the_entire_lesson: 'present',
  'ما_جاتش_الحصه_خالص': 'absent', 'ما_جاتش_الحصة_خالص': 'absent',
  missed_the_whole_lesson: 'absent',
  'حصه_لايف_علي_زوم': 'online', 'حصة_لايف_على_زوم': 'online',
  live_on_zoom_lesson: 'online', per_videoanruf: 'online',
  'حصه_في_السنتر': 'offline', 'حصة_في_السنتر': 'offline',
  lesson_at_the_center: 'offline',
  der_unterricht_ist_ausgefallen: 'cancelled',
  'الحصه_اتلغت_من_الجدول': 'cancelled', 'الحصة_اتلغت_من_الجدول': 'cancelled',
  completely_free_lesson: 'exempted',
  kostenlose_unterrichtsstunde: 'exempted',
  'دخل_حصص_التقويه': 'income', 'دخل_حصص_التقوية': 'income',
  tutoring_income: 'income',
  'مبيعات_الكتب_المدرسيه': 'income', 'مبيعات_الكتب_المدرسية': 'income',
  'مصاريف_المواصلات': 'expense', transportation_costs: 'expense',
  'مصاريف_صيانه_العربيه': 'expense', 'مصاريف_صيانة_العربية': 'expense',
  'كل_واحد_وأربعين_يوم': 'every_41_days',
  every_forty_one_days: 'every_41_days',
  alle_einundvierzig_tage: 'every_41_days',
  'كل_واحد_وأربعين_شهر': 'every_41_months',
  every_forty_one_months: 'every_41_months',
  alle_einundvierzig_monate: 'every_41_months',
  'كل_اتنين_وأربعين_يوم': 'every_42_days',
  every_forty_two_days: 'every_42_days',
  alle_zweiundvierzig_tage: 'every_42_days',
  'كل_تلاته_وأربعين_يوم': 'every_43_days', 'كل_تلاتة_وأربعين_يوم': 'every_43_days',
  every_forty_three_days: 'every_43_days',
  alle_dreiundvierzig_tage: 'every_43_days',
  'كل_تسعميه_يوم': 'every_900_days', 'كل_تسعمية_يوم': 'every_900_days',
  every_nine_hundred_days: 'every_900_days',
  alle_neunhundert_tage: 'every_900_days',
  'كل_تسعميه_شهر': 'every_900_months', 'كل_تسعمية_شهر': 'every_900_months',
  every_nine_hundred_months: 'every_900_months',
  alle_neunhundert_monate: 'every_900_months',
};
// R64: قبضت الحساب كامل/التحويل وصل حسابي re-billed, لسه عليها حساب
// مفتوح owing, سددت جزء من الحساب partial, حضرت الحصة من أولها
// present, ما جاتش درس النهاردة absent, حصة بث مباشر أونلاين online,
// حصة حضورية في المدرسة offline, der Unterricht wurde abgesagt
// cancelled, حصة بلا مقابل مادي exempt, دخل الكورسات الأونلاين/
// مصاريف التصوير finance categories, كل سبعة وتلاتين/تمنمية frequencies.
const R64_TOK: Record<string, string> = {
  'قبضت_الحساب_كامل': 'paid', 'التحويل_وصل_حسابي': 'paid',
  money_hit_my_account: 'paid',
  'لسه_عليها_حساب_مفتوح': 'not_paid', amount_remains_unpaid: 'not_paid',
  'سددت_جزء_من_الحساب': 'partial', paid_the_first_installment: 'partial',
  'حضرت_الحصه_من_أولها': 'present', 'حضرت_الحصة_من_أولها': 'present',
  was_present_for_the_whole_class: 'present',
  'ما_جاتش_درس_النهارده': 'absent', 'ما_جاتش_درس_النهاردة': 'absent',
  'غابت_عن_الحصه_اليوم': 'absent', 'غابت_عن_الحصة_اليوم': 'absent',
  was_absent_from_class: 'absent',
  'حصه_بث_مباشر_أونلاين': 'online', 'حصة_بث_مباشر_أونلاين': 'online',
  virtual_live_lesson: 'online', per_online_meeting: 'online',
  'حصه_حضوريه_في_المدرسه': 'offline', 'حصة_حضورية_في_المدرسة': 'offline',
  in_person_at_school: 'offline',
  der_unterricht_wurde_abgesagt: 'cancelled',
  'الحصه_اتشالت_من_الجدول': 'cancelled', 'الحصة_اتشالت_من_الجدول': 'cancelled',
  'حصه_بلا_مقابل_مادي': 'exempted', 'حصة_بلا_مقابل_مادي': 'exempted',
  free_session_no_charge: 'exempted',
  'دخل_الكورسات_الأونلاين': 'income', online_course_income: 'income',
  'مبيعات_المذكرات_الورقيه': 'income', 'مبيعات_المذكرات_الورقية': 'income',
  'مصاريف_التصوير': 'expense', printing_and_copying: 'expense',
  'فاتوره_الإنترنت': 'expense', 'فاتورة_الإنترنت': 'expense',
  'كل_سبعه_وتلاتين_يوم': 'every_37_days', 'كل_سبعة_وتلاتين_يوم': 'every_37_days',
  every_thirty_seven_days: 'every_37_days',
  'alle_siebenunddreißig_tage': 'every_37_days', alle_siebenunddreissig_tage: 'every_37_days',
  'كل_سبعه_وتلاتين_شهر': 'every_37_months', 'كل_سبعة_وتلاتين_شهر': 'every_37_months',
  every_thirty_seven_months: 'every_37_months',
  'alle_siebenunddreißig_monate': 'every_37_months', alle_siebenunddreissig_monate: 'every_37_months',
  'كل_تمانيه_وتلاتين_يوم': 'every_38_days', 'كل_تمانية_وتلاتين_يوم': 'every_38_days',
  every_thirty_eight_days: 'every_38_days',
  'alle_achtunddreißig_tage': 'every_38_days', alle_achtunddreissig_tage: 'every_38_days',
  'كل_تسعه_وتلاتين_يوم': 'every_39_days', 'كل_تسعة_وتلاتين_يوم': 'every_39_days',
  every_thirty_nine_days: 'every_39_days',
  'alle_neununddreißig_tage': 'every_39_days', alle_neununddreissig_tage: 'every_39_days',
  'كل_تمنميه_يوم': 'every_800_days', 'كل_تمنمية_يوم': 'every_800_days',
  every_eight_hundred_days: 'every_800_days', alle_achthundert_tage: 'every_800_days',
  'كل_تمنميه_شهر': 'every_800_months', 'كل_تمنمية_شهر': 'every_800_months',
  every_eight_hundred_months: 'every_800_months', alle_achthundert_monate: 'every_800_months',
};
const R63_TOK: Record<string, string> = {
  'الفلوس_دخلت_جيبي': 'paid', 'وصلني_التحويل_كامل': 'paid',
  payment_landed_in_my_account: 'paid',
  'لسه_الحساب_ما_اتسددش': 'not_paid', balance_is_still_unpaid: 'not_paid',
  'دفعت_أول_قسط': 'partial', erste_rate_bezahlt: 'partial',
  'حضرت_الدرس_كامل': 'present', attended_class_in_full: 'present',
  'ما_حضرتش_درس_النهارده': 'absent', 'ما_حضرتش_درس_النهاردة': 'absent',
  'لم_تحضر_الحصه_اليوم': 'absent', 'لم_تحضر_الحصة_اليوم': 'absent',
  did_not_show_up_for_class: 'absent',
  'حصه_عبر_الإنترنت_مباشره': 'online', 'حصة_عبر_الإنترنت_مباشرة': 'online',
  online_live_session: 'online', per_zoom_meeting: 'online',
  'حصه_وجها_لوجه_في_المركز': 'offline', 'حصة_وجها_لوجه_في_المركز': 'offline',
  on_site_lesson: 'offline',
  der_termin_wurde_gestrichen: 'cancelled',
  'حصه_من_غير_فلوس_خالص': 'exempted', 'حصة_من_غير_فلوس_خالص': 'exempted',
  kostenlose_stunde: 'exempted',
  'دخل_الدروس_الخصوصيه': 'income', 'دخل_الدروس_الخصوصية': 'income',
  private_lesson_income: 'income', 'مبيعات_الملازم': 'income',
  'مصاريف_التسويق': 'expense', marketing_expenses: 'expense',
  utility_bills: 'expense',
  'كل_أربعه_وتلاتين_يوم': 'every_34_days', 'كل_أربعة_وتلاتين_يوم': 'every_34_days',
  every_thirty_four_days: 'every_34_days',
  'alle_vierunddreißig_tage': 'every_34_days', alle_vierunddreissig_tage: 'every_34_days',
  'كل_أربعه_وتلاتين_شهر': 'every_34_months', 'كل_أربعة_وتلاتين_شهر': 'every_34_months',
  every_thirty_four_months: 'every_34_months',
  'alle_vierunddreißig_monate': 'every_34_months', alle_vierunddreissig_monate: 'every_34_months',
  'كل_خمسه_وتلاتين_يوم': 'every_35_days', 'كل_خمسة_وتلاتين_يوم': 'every_35_days',
  every_thirty_five_days: 'every_35_days',
  'alle_fünfunddreißig_tage': 'every_35_days', alle_fuenfunddreissig_tage: 'every_35_days',
  'كل_سته_وتلاتين_يوم': 'every_36_days', 'كل_ستة_وتلاتين_يوم': 'every_36_days',
  every_thirty_six_days: 'every_36_days',
  'alle_sechsunddreißig_tage': 'every_36_days', alle_sechsunddreissig_tage: 'every_36_days',
  'كل_سبعميه_يوم': 'every_700_days', 'كل_سبعمية_يوم': 'every_700_days',
  every_seven_hundred_days: 'every_700_days', alle_siebenhundert_tage: 'every_700_days',
  'كل_سبعميه_شهر': 'every_700_months', 'كل_سبعمية_شهر': 'every_700_months',
  every_seven_hundred_months: 'every_700_months', alle_siebenhundert_monate: 'every_700_months',
};
const R62_TOK: Record<string, string> = {
  'تم_تحويل_المبلغ_بالكامل': 'paid', 'الفلوس_بقت_عندي': 'paid',
  betrag_ist_eingegangen: 'paid',
  'لسه_المبلغ_ما_وصلش': 'not_paid', outstanding_balance_remains: 'not_paid',
  'دفعت_دفعه_أولي': 'partial', 'دفعت_دفعة_أولى': 'partial',
  anzahlung_geleistet: 'advance_payment',
  'حضرت_من_أول_الحصه_لآخرها': 'present', 'حضرت_من_أول_الحصة_لآخرها': 'present',
  was_in_class_today: 'present',
  'ما_جاتش_الحصه_النهارده': 'absent', 'ما_جاتش_الحصة_النهاردة': 'absent',
  'غابت_عن_درس_النهارده': 'absent', 'غابت_عن_درس_النهاردة': 'absent',
  she_was_absent_today: 'absent',
  'حصه_لايف_أونلاين': 'online', 'حصة_لايف_أونلاين': 'online',
  live_online_class: 'online', per_livestream: 'online',
  in_person_class_session: 'offline',
  'حصه_حضور_شخصي': 'offline', 'حصة_حضور_شخصي': 'offline',
  der_unterricht_fällt_heute_aus: 'cancelled',
  'حصه_مجانا_من_غير_مقابل': 'exempted', 'حصة_مجانا_من_غير_مقابل': 'exempted',
  'مبيعات_الكورسات': 'income', course_sales: 'income',
  'أرباح_القناه': 'income', 'أرباح_القناة': 'income', channel_revenue: 'income',
  'مصاريف_الضيافه': 'expense', 'مصاريف_الضيافة': 'expense',
  hospitality_costs: 'expense', 'مصاريف_الإعلانات': 'expense',
  'مصاريف_الصيانه_الدوريه': 'expense', 'مصاريف_الصيانة_الدورية': 'expense',
  'كل_اتنين_وتلاتين_يوم': 'every_32_days', every_thirty_two_days: 'every_32_days',
  'alle_zweiunddreißig_tage': 'every_32_days', alle_zweiunddreissig_tage: 'every_32_days',
  'كل_اتنين_وتلاتين_شهر': 'every_32_months', every_thirty_two_months: 'every_32_months',
  'alle_zweiunddreißig_monate': 'every_32_months', alle_zweiunddreissig_monate: 'every_32_months',
  'كل_تلاته_وتلاتين_يوم': 'every_33_days', 'كل_تلاتة_وتلاتين_يوم': 'every_33_days',
  every_thirty_three_days: 'every_33_days',
  'alle_dreiunddreißig_tage': 'every_33_days', alle_dreiunddreissig_tage: 'every_33_days',
  'كل_خمسه_وأربعين_يوم': 'every_45_days', 'كل_خمسة_وأربعين_يوم': 'every_45_days',
  every_forty_five_days: 'every_45_days',
  'alle_fünfundvierzig_tage': 'every_45_days', alle_fuenfundvierzig_tage: 'every_45_days',
  'كل_ستميه_يوم': 'every_600_days', 'كل_ستمية_يوم': 'every_600_days',
  every_six_hundred_days: 'every_600_days', alle_sechshundert_tage: 'every_600_days',
  'كل_ستميه_شهر': 'every_600_months', 'كل_ستمية_شهر': 'every_600_months',
  every_six_hundred_months: 'every_600_months', alle_sechshundert_monate: 'every_600_months',
};
const R61_TOK: Record<string, string> = {
  'استلمت_المبلغ_كامل': 'paid', 'المبلغ_اتحول_خلاص': 'paid',
  'المبلغ_وصل_كامل': 'paid',
  amount_not_yet_paid: 'not_paid', 'في_فلوس_لسه_عليهم': 'not_paid',
  'دفعت_مبلغ_علي_الحساب': 'partial', 'دفعت_مبلغ_على_الحساب': 'partial',
  part_payment_made: 'partial',
  present_throughout: 'present', 'كانت_معانا_في_الحصه': 'present',
  'كانت_معانا_في_الحصة': 'present',
  'غابت_النهارده_عن_الحصه': 'absent', 'غابت_النهاردة_عن_الحصة': 'absent',
  she_missed_the_lesson: 'absent',
  'حصه_عن_بعد_بالفيديو': 'online', 'حصة_عن_بعد_بالفيديو': 'online',
  remote_video_lesson: 'online', per_videokonferenz: 'online',
  'حصه_في_الفصل': 'offline', 'حصة_في_الفصل': 'offline',
  stunde_findet_nicht_statt: 'cancelled',
  'حصه_بدون_رسوم': 'exempted', 'حصة_بدون_رسوم': 'exempted',
  'مبيعات_المذكرات': 'income', worksheet_sales: 'income',
  sponsorship_income: 'income', 'رعايه_القناه': 'income',
  'رعاية_القناة': 'income',
  cleaning_costs: 'expense', 'مصاريف_النضافه': 'expense',
  'مصاريف_النضافة': 'expense', software_subscription: 'expense',
  'اشتراك_البرامج': 'expense',
  'كل_سبعه_وعشرين_يوم': 'every_27_days', 'كل_سبعة_وعشرين_يوم': 'every_27_days',
  every_twenty_seven_days: 'every_27_days', alle_siebenundzwanzig_tage: 'every_27_days',
  'كل_سبعه_وعشرين_شهر': 'every_27_months', 'كل_سبعة_وعشرين_شهر': 'every_27_months',
  every_twenty_seven_months: 'every_27_months', alle_siebenundzwanzig_monate: 'every_27_months',
  'كل_تلاتين_يوم': 'every_30_days', every_thirty_days: 'every_30_days',
  alle_dreissig_tage: 'every_30_days', 'alle_dreißig_tage': 'every_30_days',
  'كل_واحد_وتلاتين_يوم': 'every_31_days', every_thirty_one_days: 'every_31_days',
  alle_einunddreissig_tage: 'every_31_days', 'alle_einunddreißig_tage': 'every_31_days',
  'كل_أربعميه_يوم': 'every_400_days', 'كل_أربعمية_يوم': 'every_400_days',
  every_four_hundred_days: 'every_400_days', alle_vierhundert_tage: 'every_400_days',
  'كل_أربعميه_شهر': 'every_400_months', 'كل_أربعمية_شهر': 'every_400_months',
  every_four_hundred_months: 'every_400_months', alle_vierhundert_monate: 'every_400_months',
  'كل_خمسميه_يوم': 'every_500_days', 'كل_خمسمية_يوم': 'every_500_days',
  every_five_hundred_days: 'every_500_days', alle_fuenfhundert_tage: 'every_500_days',
  'alle_fünfhundert_tage': 'every_500_days',
};
const R60_TOK: Record<string, string> = {
  'تم_استلام_الفلوس': 'paid', alles_beglichen: 'paid',
  'المبلغ_ما_اتحولش': 'not_paid', balance_remaining: 'not_paid',
  'في_مبلغ_باقي_عليهم': 'not_paid',
  'حولت_جزء_من_المبلغ': 'partial', paid_part_of_it: 'partial',
  'كانت_موجوده_طول_الحصه': 'present', 'كانت_موجودة_طول_الحصة': 'present',
  stayed_for_the_lesson: 'present', she_was_there: 'present',
  'غيبت_عن_الحصه': 'absent', 'غيبت_عن_الحصة': 'absent',
  'حصه_مكالمه_فيديو': 'online', 'حصة_مكالمة_فيديو': 'online',
  video_call_lesson: 'online', per_videocall: 'online',
  'حصه_حضوريه_في_السنتر': 'offline', 'حصة_حضورية_في_السنتر': 'offline',
  face_to_face_at_school: 'offline',
  'اتلغت_الحصه_النهارده': 'cancelled', 'اتلغت_الحصة_النهاردة': 'cancelled',
  session_was_called_off: 'cancelled',
  complimentary_lesson: 'exempted',
  'مجانيه_من_عندي': 'exempted', 'مجانية_من_عندي': 'exempted',
  'مبيعات_الكتب': 'income', youtube_income: 'income',
  'عائد_الإعلانات': 'income', ad_revenue: 'income',
  werbeeinnahmen: 'income', 'دخل_اليوتيوب': 'income',
  'إيراد_الإعلانات': 'income',
  'أجره_القاعه': 'expense', 'أجرة_القاعة': 'expense',
  hall_rental: 'expense', saalmiete: 'expense',
  office_supplies: 'expense', 'تأمين_صحي': 'expense',
  health_insurance: 'expense', 'مصاريف_التأمين': 'expense',
  insurance_premium: 'expense',
  'كل_اتنين_وعشرين_يوم': 'every_22_days', every_twenty_two_days: 'every_22_days',
  alle_zweiundzwanzig_tage: 'every_22_days',
  'كل_اتنين_وعشرين_شهر': 'every_22_months', every_twenty_two_months: 'every_22_months',
  alle_zweiundzwanzig_monate: 'every_22_months',
  'كل_تلاته_وعشرين_يوم': 'every_23_days', 'كل_تلاتة_وعشرين_يوم': 'every_23_days',
  every_twenty_three_days: 'every_23_days', alle_dreiundzwanzig_tage: 'every_23_days',
  'كل_أربعه_وعشرين_يوم': 'every_24_days', 'كل_أربعة_وعشرين_يوم': 'every_24_days',
  every_twenty_four_days: 'every_24_days', alle_vierundzwanzig_tage: 'every_24_days',
  'كل_أربعه_وعشرين_شهر': 'every_24_months', 'كل_أربعة_وعشرين_شهر': 'every_24_months',
  every_twenty_four_months: 'every_24_months', alle_vierundzwanzig_monate: 'every_24_months',
  'كل_سته_وعشرين_يوم': 'every_26_days', 'كل_ستة_وعشرين_يوم': 'every_26_days',
  every_twenty_six_days: 'every_26_days', alle_sechsundzwanzig_tage: 'every_26_days',
  'كل_تمانيه_وعشرين_يوم': 'every_28_days', 'كل_تمانية_وعشرين_يوم': 'every_28_days',
  every_twenty_eight_days: 'every_28_days', alle_achtundzwanzig_tage: 'every_28_days',
  'كل_تسعه_وعشرين_يوم': 'every_29_days', 'كل_تسعة_وعشرين_يوم': 'every_29_days',
  every_twenty_nine_days: 'every_29_days', alle_neunundzwanzig_tage: 'every_29_days',
  'كل_تلتميه_يوم': 'every_300_days', 'كل_تلتمية_يوم': 'every_300_days',
  every_three_hundred_days: 'every_300_days', alle_dreihundert_tage: 'every_300_days',
  'كل_تلتميه_شهر': 'every_300_months', 'كل_تلتمية_شهر': 'every_300_months',
  every_three_hundred_months: 'every_300_months', alle_dreihundert_monate: 'every_300_months',
};
const R59_TOK: Record<string, string> = {
  'الفلوس_وصلت_خلاص': 'paid', payment_received_in_full: 'paid',
  'خالص_الحساب': 'paid', 'المديونيه_اتسددت': 'paid',
  'المديونية_اتسددت': 'paid', paid_in_full_already: 'paid',
  'المبلغ_لسه_مستحق': 'not_paid', payment_still_due: 'not_paid',
  noch_nicht_bezahlt: 'not_paid', 'عليها_مبلغ_متبقي': 'not_paid',
  'لسه_الحساب_ما_اتدفعش': 'not_paid',
  partially_settled: 'partial', 'سددت_نصف_المبلغ': 'partial',
  'die_hälfte_bezahlt': 'partial',
  attended_the_whole_lesson: 'present',
  'موجوده_من_أول_الحصه': 'present', 'موجودة_من_أول_الحصة': 'present',
  'حصه_علي_جوجل_ميت': 'online', 'حصة_على_جوجل_ميت': 'online',
  per_google_meet: 'online',
  'حصه_في_المقر': 'offline', 'حصة_في_المقر': 'offline',
  in_person_at_the_center: 'offline', vor_ort_im_zentrum: 'offline',
  'الحصه_اتلغت_خلاص': 'cancelled', 'الحصة_اتلغت_خلاص': 'cancelled',
  termin_wurde_abgesagt: 'cancelled',
  'هديه_مني': 'exempted', 'هدية_مني': 'exempted',
  'حصه_هديه': 'exempted', 'حصة_هدية': 'exempted',
  additional_income: 'income', 'عوائد_الاستثمار': 'income',
  investment_returns: 'income', 'kapitalerträge': 'income',
  'أرباح_الأسهم': 'income', dividend_income: 'income',
  'إيجار_السنتر': 'expense', miete_zahlen: 'expense',
  'اشتراك_الإنترنت': 'expense', 'مصاريف_طباعه': 'expense',
  'مصاريف_طباعة': 'expense', printing_costs: 'expense',
  'تكاليف_الإعلان': 'expense', advertising_costs: 'expense',
  werbekosten: 'expense', 'صيانه_الأجهزه': 'expense',
  'صيانة_الأجهزة': 'expense', equipment_maintenance: 'expense',
  'كل_واحد_وعشرين_يوم': 'every_21_days', every_twenty_one_days: 'every_21_days',
  alle_einundzwanzig_tage: 'every_21_days',
  'كل_واحد_وعشرين_شهر': 'every_21_months', every_twenty_one_months: 'every_21_months',
  alle_einundzwanzig_monate: 'every_21_months',
  'كل_خمسه_وعشرين_يوم': 'every_25_days', 'كل_خمسة_وعشرين_يوم': 'every_25_days',
  every_twenty_five_days: 'every_25_days', alle_fünfundzwanzig_tage: 'every_25_days',
  'كل_ميه_يوم': 'every_100_days', 'كل_مية_يوم': 'every_100_days',
  every_hundred_days: 'every_100_days', alle_hundert_tage: 'every_100_days',
  'كل_ميه_شهر': 'every_100_months', 'كل_مية_شهر': 'every_100_months',
  every_hundred_months: 'every_100_months', alle_hundert_monate: 'every_100_months',
  'كل_ميتين_يوم': 'every_200_days', every_two_hundred_days: 'every_200_days',
  alle_zweihundert_tage: 'every_200_days',
};
const R58_TOK: Record<string, string> = {
  'تم_سداد_المبلغ': 'paid', 'المبلغ_وصلني': 'paid',
  'اتسددت_الفاتوره': 'paid', 'اتسددت_الفاتورة': 'paid',
  'خلاص_دفعت_كل_حاجه': 'paid', 'خلاص_دفعت_كل_حاجة': 'paid',
  'الفلوس_دخلت_الحساب': 'paid', settled_the_bill: 'paid',
  'دفعت_المبلغ_كله': 'paid', 'الحساب_اتقفل': 'paid',
  'لسه_عليها_فلوس': 'not_paid', amount_still_outstanding: 'not_paid',
  'الحساب_لسه_مفتوح': 'not_paid', 'لم_يتم_السداد_بعد': 'not_paid',
  'دفعت_خمسه_في_الميه': 'partial', 'دفعت_خمسة_في_المية': 'partial',
  five_percent_paid: 'partial', 'fünf_prozent_bezahlt': 'partial',
  'دفعت_مبلغ_صغير': 'partial', 'جزء_بسيط_اتدفع': 'partial',
  paid_a_little: 'partial', ein_bisschen_bezahlt: 'partial',
  'دفعت_حاجه_بسيطه': 'partial', 'دفعت_حاجة_بسيطة': 'partial',
  'حاضره_من_البدايه': 'present', 'حاضرة_من_البداية': 'present',
  was_in_class: 'present',
  microsoft_teams_lesson: 'online', per_teams: 'online',
  'حصه_زووم': 'online', 'حصة_زووم': 'online',
  'حصه_وش_لوش': 'offline', 'حصة_وش_لوش': 'offline',
  'اتلغت_من_عندهم': 'cancelled', session_cancelled_by_them: 'cancelled',
  'الحصه_مش_هتتم': 'cancelled', 'الحصة_مش_هتتم': 'cancelled',
  termin_abgesagt: 'cancelled',
  'حصه_مجانيه_بالكامل': 'exempted', 'حصة_مجانية_بالكامل': 'exempted',
  free_of_charge_lesson: 'exempted',
  'حصه_علي_حسابي': 'exempted', 'حصة_على_حسابي': 'exempted',
  'مرتب_المدرسه': 'income', 'مرتب_المدرسة': 'income',
  school_salary: 'income', 'إيرادات_الكورسات': 'income',
  course_revenue: 'income', 'kurserlöse': 'income',
  'مصاريف_مواصلات': 'expense', transport_costs: 'expense',
  'فاتوره_الكهرباء': 'expense', 'فاتورة_الكهرباء': 'expense',
  food_expenses: 'expense',
  'كل_تسعتاشر_يوم': 'every_19_days', every_nineteen_days: 'every_19_days',
  alle_neunzehn_tage: 'every_19_days',
  'كل_تسعتاشر_شهر': 'every_19_months', every_nineteen_months: 'every_19_months',
  alle_neunzehn_monate: 'every_19_months',
  'كل_عشرين_يوم': 'every_20_days', every_twenty_days: 'every_20_days',
  alle_zwanzig_tage: 'every_20_days',
  'كل_عشرين_شهر': 'every_20_months', every_twenty_months: 'every_20_months',
  alle_zwanzig_monate: 'every_20_months',
  'كل_تمانين_يوم': 'every_80_days', every_eighty_days: 'every_80_days',
  alle_achtzig_tage: 'every_80_days',
  'كل_تسعين_يوم': 'every_90_days', every_ninety_days: 'every_90_days',
  alle_neunzig_tage: 'every_90_days',
};
const AR_TOKEN33: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */
  'مدفوع': 'paid', 'مدفوعة': 'paid', 'تم_الدفع': 'paid',
  'غير_مدفوع': 'not_paid', 'معفي': 'exempted', 'معفى': 'exempted', 'معفية': 'exempted',
  'إعفاء': 'exemption', 'اعفاء': 'exemption', 'مقدم': 'advance_payment', 'دفع_مقدم': 'advance_payment',
  'جزئي': 'partial', 'جزئيا': 'partial', 'معلق': 'pending', 'قيد_الانتظار': 'pending',
  'لم_يحن_بعد': 'not_yet', 'ليس_بعد': 'not_yet',
  'مكتملة': 'completed', 'مكتمل': 'completed', 'تمت': 'completed',
  'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'ملغي': 'cancelled',
  'مجدولة': 'scheduled', 'مجدول': 'scheduled', 'قيد_التنفيذ': 'in_progress',
  'حاضر': 'present', 'حاضرة': 'present', 'غائب': 'absent', 'غائبة': 'absent',
  'متأخر': 'late', 'متأخرة': 'late', 'مؤرشف': 'archived', 'محذوف': 'deleted',
  'نشط': 'active', 'نشطة': 'active',
  // R36: حضوري offline never auto-paid; حضور/غياب attendance.
  'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline',
  'حضور': 'present', 'غياب': 'absent', 'أسبوعي': 'weekly',
  'شهري': 'monthly', 'باقة': 'package', 'بالحصة': 'per_lesson', 'مدفوعه': 'paid', 'المدفوع': 'paid', 'paid_off': 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', 'waived': 'exempted', 'unpaid': 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', 'finished': 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', 'in_person': 'offline', 'onsite': 'offline', 'face_to_face': 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', 'remote': 'online', 'virtual': 'online', 'نعم': 'yes', 'لا': 'no', 'ايوه': 'yes', 'أيوه': 'yes', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'جارية': 'in_progress', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'جاري': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'بالحصه': 'per_lesson', 'غايبه': 'absent', 'متاخره': 'late', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'دخل': 'income', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصروف': 'expense', 'مصروفات': 'expense', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'تحويل': 'transfer', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'bar': 'cash', 'بنك': 'bank', 'سنوي': 'yearly', 'يومي': 'daily', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */ }; // R38 settled/free/excused/online
const normalizeRecordedTokenRaw = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const t = v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return [R164_TOK, R163_TOK, R162_TOK, R161_TOK, R160_TOK, R159_TOK, R158_TOK, R157_TOK, R156_TOK, R155_TOK, R154_TOK, R153_TOK, R152_TOK, R151_TOK, R150_TOK, R149_TOK, R148_TOK, R147_TOK, R146_TOK, R145_TOK, R144_TOK, R143_TOK, R142_TOK, R141_TOK, R140_TOK, R139_TOK, R138_TOK, R137_TOK, R136_TOK, R135_TOK, R134_TOK, R133_TOK, R132_TOK, R131_TOK, R130_TOK, R129_TOK, R128_TOK, R127_TOK, R126_TOK, R125_TOK, R124_TOK, R123_TOK, R122_TOK, R121_TOK, R120_TOK, R119_TOK, R118_TOK, R117_TOK, R116_TOK, R115_TOK, R114_TOK, R113_TOK, R112_TOK, R111_TOK, R110_TOK, R109_TOK, R108_TOK, R107_TOK, R106_TOK, R105_TOK, R104_TOK, R103_TOK, R102_TOK, R101_TOK, R100_TOK, R99_TOK, R98_TOK, R97_TOK, R96_TOK, R95_TOK, R94_TOK, R93_TOK, R92_TOK, R91_TOK, R90_TOK, R89_TOK, R88_TOK, R87_TOK, R86_TOK, R85_TOK, R84_TOK, R83_TOK, R82_TOK, R81_TOK, R80_TOK, R79_TOK, R78_TOK, R77_TOK, R76_TOK, R75_TOK, R74_TOK, R73_TOK, R72_TOK, R71_TOK, R70_TOK, R69_TOK, R68_TOK, R67_TOK, R66_TOK, R65_TOK, R64_TOK, R63_TOK, R62_TOK, R61_TOK, R60_TOK, R59_TOK, R58_TOK, AR_TOKEN33].find((m) => m[t])?.[t] || t;
};
// Perf 2026-12-22: the synonym-stack lookup above scans ~107 dictionaries
// per call and this runs per lesson/payment row per render. Tokens repeat
// heavily (status/type/...), so cache by raw string; bounded, cleared whole.
const normalizeRecordedTokenCache = new Map<string, string>();
export const normalizeRecordedToken = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const hit = normalizeRecordedTokenCache.get(v);
  if (hit !== undefined) return hit;
  const out = normalizeRecordedTokenRaw(v);
  if (normalizeRecordedTokenCache.size >= 2048) normalizeRecordedTokenCache.clear();
  normalizeRecordedTokenCache.set(v, out);
  return out;
};
const normToken = normalizeRecordedToken;

export interface CyclePricingResult {
  cycleLength: number;
  amountDue: number;
  pricePerSession: number;
  isCustomOverride: boolean;
}

export interface DuePaymentCycle {
  id: string; // unique key
  studentId: string;
  studentName: string;
  groupId: string;
  groupName: string;
  cycleLength: number; // e.g. 4
  amountDue: number; // Net remaining amount due after any partial payment or discount
  originalAmountDue?: number;
  amountPaid?: number;
  discountAmount?: number;
  lessonDates: string[];
  lessonIds: string[];
  /** Review19 #11: date labels of the REAL completed lessons only
   * (lessonDates may carry virtual mid-package slots). Parent-facing
   * notices list these, never the virtual ones. */
  completedLessonDates?: string[];
  status: 'due' | 'not_yet';
  parentPhone?: string;
  existingPaymentRecordId?: string;
  needsPricingReview?: boolean;
  pricingReviewReason?: string;
  /** Sparse-unnumbered guard: segmentation itself is ambiguous (see
   * calculateDuePaymentCycles). Distinct from an unknown-fee review
   * so parent-facing surfaces can withhold the amount entirely —
   * an unknown fee at least bounds the debt, an ambiguous cycle
   * boundary may mean nothing is due yet at all. */
  needsSessionNumberReview?: boolean;
}

export interface UnresolvedHistoricalLessonDebt {
  lessonId: string;
  lessonDate: string;
  studentId: string;
  studentName: string;
  groupId: string;
  groupName: string;
  reason: string;
}

let lastUnresolvedHistoricalLessonDebts: UnresolvedHistoricalLessonDebt[] = [];

export const getUnresolvedHistoricalLessonDebts = (): UnresolvedHistoricalLessonDebt[] => {
  return [...lastUnresolvedHistoricalLessonDebts];
};

/**
 * CROSS165-X8: gross lesson capacity of an advance-credit record —
 * ONE formula for every surface. A bundleSize:0 advance (taken while
 * no price was recorded) heals from its cash at the CURRENT recorded
 * pricing, exactly as calculateDuePaymentCycles derived it; the
 * unpaid-singles list and the advance badge used bundleSize alone,
 * so the same cash covered group lessons in Finance/portal yet the
 * singles stayed listed as unpaid and the badge showed 0. No pricing
 * (or a 0 price) heals nothing — no price is invented.
 */
export const advanceCreditCapacity = (
  p: { bundleSize?: number | null; advanceAmount?: number | null; amountPaid?: number | null },
  pricing?: { amountDue: number; cycleLength: number } | null
): number => {
  // Review23 round3: a fractional/Infinity bundleSize returned a
  // fractional/infinite lesson capacity; Infinity cash likewise.
  const bundle = recordedCount(p?.bundleSize);
  if (bundle > 0) return bundle;
  const price = recordedMoney(pricing?.amountDue);
  const cycleLength = recordedCount(pricing?.cycleLength);
  if (!(price > 0) || cycleLength <= 0) return 0;
  const cash = recordedMoney(p?.advanceAmount) || recordedMoney(p?.amountPaid);
  return Math.max(0, Math.floor((cash + 0.0001) / (price / cycleLength)));
};

export const formatDateDisplay = (dateStr: string) => {
  if (!dateStr) return '';
  // Review23 round3: variant stored dates mangled — "21-12-2026"
  // rendered "2026/12/21", a zoned ISO rendered
  // "21T23:30:00.000Z/12/2026" into parent-facing labels.
  const iso = normalizeDateToISO(String(dateStr));
  if (!iso) return dateStr;
  const parts = iso.split('-');
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

/**
 * Review 2026-12-14 (#1): amount due for a FIRST cycle that starts
 * mid-package (startingSessionNumber > 1, e.g. session 3 of 4). The
 * sessions before the start are virtual — the student never took them
 * in this cycle — so the cycle is prorated to the REAL lessons taken
 * (3/4 + 4/4 = half the package), never the full package price.
 * Returns null when there is no virtual offset (a normal full cycle).
 * `actualLessonCount` is capped at the real slots in the first cycle
 * (bundleSize - virtualOffset) so lessons from the NEXT cycle that
 * happen to be completed already can never inflate the first cycle.
 */
export const computeProratedFirstCycleAmountDue = (
  bundlePrice: number,
  bundleSize: number,
  virtualOffset: number,
  actualLessonCount: number
): number | null => {
  const size = recordedCount(bundleSize);
  const offset = recordedCount(virtualOffset);
  // No recorded package price (0 = fee not set): never re-price a
  // record to 0 — the caller keeps its existing amount.
  // Review23 round14: Infinity/boolean price minted an infinite /
  // 1-pound prorated due — recordedMoney is the price reader.
  const price = recordedMoney(bundlePrice);
  if (!(price > 0) || !Number.isFinite(size) || size <= 1 || offset <= 0 || offset >= size) return null;
  const actual = Math.min(recordedCount(actualLessonCount), size - offset);
  return Math.round((price / size) * actual);
};

/**
 * Review 2026-12-14 (#30): the bundle size a Finance-created cycle
 * record must carry. Records minted without bundleSize are invisible
 * to expandPaidLessonIdsToCycles (bundleSize > 1 settles the whole
 * cycle), so a paid cycle reappeared as due. Resolution order: an
 * explicit bundleSize/cycleLength, the `Session n/m` denominator in
 * the lesson-date labels (a prorated first cycle still labels 3/4,
 * 4/4 — the denominator is the package size, not the lesson count),
 * then the lessons actually covered. The caller's fallback
 * (student/group bundle) is used ONLY when the payload covers no
 * lesson at all: healing a single-lesson payment up to the student's
 * bundleSize (4) made expandPaidLessonIdsToCycles settle the whole
 * cycle for one lesson's money (tenth review P1-1). Never below 1.
 */
export const resolveCycleBundleSize = (
  input: {
    bundleSize?: number | null;
    cycleLength?: number | null;
    lessonDates?: string[] | null;
    lessonIds?: string[] | null;
  },
  fallback?: number | null
): number => {
  // Review23 round14: an Infinity/boolean explicit bundle settled
  // every cycle / shrank it to 1; duplicate ids inflated coverage;
  // an Arabic-digit Session label read as no denominator.
  const explicit = recordedCount(input?.bundleSize) || recordedCount(input?.cycleLength);
  if (explicit >= 1) return explicit;
  let denominator = 0;
  for (const label of input?.lessonDates || []) {
    const m = typeof label === 'string' ? normalizeDigits(label).match(/Session\s+\d+\s*\/\s*(\d+)/i) : null;
    if (m) denominator = Math.max(denominator, parseInt(m[1], 10) || 0);
  }
  if (denominator >= 1) return denominator;
  const dateCount = new Set((input?.lessonDates || []).map(d => typeof d === 'string' ? d.trim() : '').filter(Boolean)).size;
  const idCount = realLessonIds(input?.lessonIds).length;
  const covered = Math.max(dateCount, idCount);
  if (covered >= 1) return covered;
  return Math.max(1, recordedCount(fallback));
};


/**
 * Review 2026-12-16 (13th) P1: startup income reconciliation must never
 * fabricate income. One cash transaction can settle several records
 * (FIFO advance over two cycles, overpay converted to advance credit),
 * and a closed duplicate record carries an amountPaid no cash backs —
 * the old per-record check ("paid record with no tx linked to ITS id")
 * minted a second income for every such record on app open. Compare
 * per student instead: total collected on live records (a record whose
 * lessons are a subset of another collected record's lessons is a
 * duplicate billing of the same lessons and counts once) against the
 * income already booked for that student; mint only the shortfall,
 * oldest unlinked collected record first. A 0 amount mints nothing.
 */
export interface StartupIncomeReconcileItem {
  payment: PaymentRecord;
  amount: number;
}

export const planStartupIncomeReconcile = (
  payments: PaymentRecord[],
  transactions: Array<{
    deleted?: boolean;
    type?: string;
    amount?: number;
    categoryId?: string;
    relatedStudentId?: string;
    relatedPaymentId?: string;
  }>
): StartupIncomeReconcileItem[] => {
  const round = (n: number) => Math.round(n * 100) / 100;
  const realIds = (p: PaymentRecord): string[] =>
    realLessonIds([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]);
  const live = (payments || []).filter(
    (p) => p && !isDeletedRecord(p) && normToken(p.status) !== 'exempted' && normToken(p.paymentType) !== 'exemption'
  );
  // Review23 round4: Infinity amountPaid planned an Infinity startup tx.
  const collected = live.filter((p) => recordedMoney(p.amountPaid) > 0);
  // Duplicate billing: same student, lesson set subset of another
  // collected record's set, collected no more than that record — its
  // amountPaid is the same lessons billed twice, not new cash. The
  // larger record (more lessons, then more collected) is the keeper.
  const isDuplicateBilling = (p: PaymentRecord): boolean => {
    const ids = realIds(p);
    if (ids.length === 0) return false;
    return collected.some((other) => {
      if (other === p || trimId(other.studentId) !== trimId(p.studentId)) return false;
      const otherIds = realIds(other);
      if (otherIds.length < ids.length) return false;
      if (!ids.every((id) => otherIds.includes(id))) return false;
      if (recordedMoney(other.amountPaid) < recordedMoney(p.amountPaid)) return false;
      // Identical sets: keep exactly one (first by id) as the keeper.
      if (otherIds.length === ids.length
        && recordedMoney(other.amountPaid) === recordedMoney(p.amountPaid)) {
        return trimId(other.id) < trimId(p.id);
      }
      return true;
    });
  };
  const counted = collected.filter((p) => !isDuplicateBilling(p));

  const byStudent = new Map<string, PaymentRecord[]>();
  counted.forEach((p) => {
    const key = trimId(p.studentId) || trimId(p.studentName);
    if (!byStudent.has(key)) byStudent.set(key, []);
    byStudent.get(key)!.push(p);
  });
  // A tx linked to ANY of the student's records (even a deleted one —
  // the cash is still in Finance) or booked as that student's fees
  // counts toward the collected total.
  const recordStudentById = new Map<string, string>();
  (payments || []).forEach((p) => {
    if (trimId(p?.id)) recordStudentById.set(trimId(p.id), trimId(p.studentId) || trimId(p.studentName));
  });
  const bookedByStudent = new Map<string, number>();
  const linkedRecordIds = new Set<string>();
  (transactions || []).forEach((tx) => {
    if (!tx || isDeletedRecord(tx) || normToken(tx.type) !== 'income') return;
    if (trimId(tx.relatedPaymentId)) linkedRecordIds.add(trimId(tx.relatedPaymentId));
    const key = (trimId(tx.relatedPaymentId) && recordStudentById.get(trimId(tx.relatedPaymentId)))
      || (normToken(tx.categoryId) === 'cat_student_fees' ? trimId(tx.relatedStudentId) : '');
    if (!key) return;
    bookedByStudent.set(key, round((bookedByStudent.get(key) || 0) + signedMoney(tx.amount)));
  });

  const plan: StartupIncomeReconcileItem[] = [];
  byStudent.forEach((records, key) => {
    const collectedTotal = round(records.reduce((sum, p) => sum + recordedMoney(p.amountPaid), 0));
    let shortfall = round(collectedTotal - (bookedByStudent.get(key) || 0));
    if (shortfall <= 0) return;
    const candidates = records
      .filter((p) => !linkedRecordIds.has(trimId(p.id)))
      // Review23 round4: raw paidDate order put a December DD.MM.YYYY
      // record before a November ISO one — the startup tx landed on
      // the wrong (newer) record.
      .sort((a, b) =>
        (normalizeDateToISO(a.paidDate || a.createdAt || '') || '9999-99-99')
          .localeCompare(normalizeDateToISO(b.paidDate || b.createdAt || '') || '9999-99-99')
        || trimId(a.id).localeCompare(trimId(b.id)));
    for (const p of candidates) {
      if (shortfall <= 0) break;
      const amount = Math.min(recordedMoney(p.amountPaid), shortfall);
      if (amount <= 0) continue;
      plan.push({ payment: p, amount: round(amount) });
      shortfall = round(shortfall - amount);
    }
  });
  return plan;
};

/**
 * Review 2026-12-16 (13th) P5: a student's plan that differs from the
 * group target is the teacher's own pricing (custom 8-lesson bundle,
 * per-lesson inside a bundle group, custom bundle price) — startup
 * auto-heal must never convert it to the group plan. Group edits sync
 * non-custom students explicitly (they know the OLD default); at
 * startup there is no old default, so any explicit differing plan or
 * bundle size is custom. Only missing plan/bundle fields heal.
 */
export const hasExplicitCustomStudentPlan = (
  student: Student,
  targetPlan: string,
  targetBundleSize: number
): boolean => {
  if (!student) return false;
  if (recordedMoney(student.customBundlePrice) > 0) return true; // round16: boolean is not a price
  if (normToken(student.paymentPlan) === 'custom_bundle') return true;
  if (normToken(student.paymentPlan) && normToken(student.paymentPlan) !== normToken(targetPlan)) return true; // round16
  if (recordedCount(student.bundleSize) > 0 && recordedCount(student.bundleSize) !== recordedCount(targetBundleSize)) return true;
  return false;
};

/**
 * Review 2026-12-16 (13th) P6: startup auto-heal must not inflate a
 * pending record's bundleSize to the group cycle. A single-lesson
 * 400 record reshaped to bundleSize 4 exempted the whole cycle once
 * paid (expandPaidLessonIdsToCycles), and a prorated half-cycle or a
 * custom larger bundle was likewise rewritten. Repair only a MISSING
 * bundle size backed by full-bundle evidence (covers the whole cycle
 * or carries the full recorded package price), or the per-lesson
 * label of a record that really is one lesson. A custom-plan
 * student's records are never reshaped to the group bundle.
 */
export const shouldRepairPendingRecordBundle = (
  record: PaymentRecord,
  target: {
    sessionCount: number;
    price: number;
    isPerLesson: boolean;
    studentHasCustomPlan?: boolean;
  }
): boolean => {
  if (!record || isDeletedRecord(record)) return false;
  if (boolishFlag(target.studentHasCustomPlan)) return false;
  const realIds = realLessonIds([...(record.lessonIds || []), ...(record.lessonId ? [record.lessonId] : [])]);
  const price = recordedMoney(target.price);
  if (target.isPerLesson) {
    // One-lesson record in a per-lesson group: label repair only.
    return realIds.length <= 1
      && recordedMoney(record.amountDue) <= price
      && (recordedCount(record.bundleSize) !== 1
        || (record.lessonDates || []).some((d) => !normalizeDigits(String(d ?? '')).includes('Session 1/1')));
  }
  if (recordedCount(record.bundleSize) > 0) return false;
  const sessionCount = recordedCount(target.sessionCount);
  return (sessionCount > 0 && realIds.length >= sessionCount)
    || (price > 0 && recordedMoney(record.amountDue) >= price);
};

/**
 * Review 2026-12-16 (13th) P8: a record the quick "اتدفع" button may
 * settle. Zero-due (no price), exempted, advance-credit, deleted and
 * already-settled records are never payable — picking the first such
 * record used to block every later quick payment for the student.
 */
export const isQuickPayableRecord = (p: PaymentRecord): boolean => {
  if (!p || isDeletedRecord(p)) return false;
  if (normToken(p.status) === 'paid' || normToken(p.status) === 'exempted') return false;
  if (normToken(p.paymentType) === 'exemption' || normToken(p.paymentType) === 'advance_payment') return false;
  if (!(recordedMoney(p.amountDue) > 0)) return false;
  return getPaymentRecordNetRemaining(p) > 0;
};

/**
 * Review 2026-12-16 (13th) P2/P4: the scope a markCyclePaymentPaid
 * call bills on an existing record. `data.amountDue` is the NET still
 * owed for the lessons in `data.lessonIds`; the implied gross is
 * already-paid + discount + that net. When the call bills a strict
 * subset (fresh-lesson share of an overlapping record, existing-only
 * half cycle) the record shrinks to that scope so paying it closes
 * it instead of demanding the covered share again; when it bills a
 * strict superset (remaining lessons joined a half-cycle invoice) or
 * an explicit different bundle size (whole-cycle choice) the record
 * grows to the implied gross instead of treating the extra as
 * overpay-to-advance. Same-scope calls keep the record's own gross
 * (a notice paying the remaining balance passes the gross as
 * amountDue — that must not grow the record).
 */
export const resolveMarkCycleRecordScope = (
  record: PaymentRecord,
  data: { amountDue: number; lessonIds?: string[] | null; bundleSize?: number | null }
): { effectiveAmountDue: number; bundleSize?: number; scopeChanged: boolean; shrink: boolean } => {
  const recordDue = recordedMoney(record.amountDue);
  const prevPaid = normToken(record.status) !== 'paid' ? recordedMoney(record.amountPaid) : 0; // round15
  const discount = recordedMoney(record.discountAmount);
  const impliedGross = Math.round((prevPaid + discount + recordedMoney(data.amountDue)) * 100) / 100;
  const recordIds = realLessonIds([...(record.lessonIds || []), ...(record.lessonId ? [record.lessonId] : [])]);
  const dataIds = realLessonIds(data.lessonIds);
  const explicitBundle = recordedCount(data.bundleSize);
  const strictSubset = dataIds.length > 0 && dataIds.length < recordIds.length
    && dataIds.every((id) => recordIds.includes(id));
  const strictSuperset = recordIds.length > 0 && dataIds.length > recordIds.length
    && recordIds.every((id) => dataIds.includes(id));
  const explicitBundleDiffers = explicitBundle >= 1
    && explicitBundle !== recordedCount(record.bundleSize);
  const scopeChanged = strictSubset || strictSuperset
    || (recordIds.length === 0 && dataIds.length > 0 && impliedGross !== recordDue)
    || explicitBundleDiffers;
  if (!scopeChanged) {
    return { effectiveAmountDue: recordDue, bundleSize: undefined, scopeChanged: false, shrink: false };
  }
  const shrink = impliedGross < recordDue;
  return {
    effectiveAmountDue: impliedGross,
    bundleSize: explicitBundle >= 1
      ? explicitBundle
      : (shrink && dataIds.length > 0 ? dataIds.length : undefined),
    scopeChanged: true,
    shrink,
  };
};

/**
 * The bundle size to pass when paying a due-cycle item whose amount
 * is only the fresh-lesson share of a larger record (P4): the record
 * must shrink to the lessons actually being billed. A full-scope
 * item (net + already paid + discount reaches the original gross)
 * passes nothing and keeps the record's bundle.
 */
export const freshShareBundleSize = (item: {
  amountDue: number;
  amountPaid?: number;
  discountAmount?: number;
  originalAmountDue?: number;
  lessonIds?: string[];
  cycleLength?: number;
}): number | undefined => {
  // Review23 round15: duplicate ids inflated the shrink bundle size.
  const ids = realLessonIds(item.lessonIds);
  if (ids.length === 0) return undefined;
  const original = recordedMoney(item.originalAmountDue);
  if (original <= 0) return undefined;
  const accounted = recordedMoney(item.amountDue)
    + recordedMoney(item.amountPaid) + recordedMoney(item.discountAmount);
  if (accounted < original - 0.005) return ids.length;
  // FIX165: a settled-share item (part of the cycle already
  // paid/exempted/advance-covered, only the fresh lessons listed)
  // accounts for the full original yet must still shrink the record
  // to the fresh lessons, or paying it leaves the settled share
  // demanded again. A full-scope item lists every cycle lesson; a
  // virtual-fill item has paid nothing yet.
  if (recordedMoney(item.amountPaid) > 0
    && recordedCount(item.cycleLength) > ids.length) return ids.length;
  return undefined;
};

/**
 * Unique id for a newly created cycle payment record (2026-11-30 P1-4).
 * The old id `pay_paid_<studentId>_<Date.now()>` had NO random suffix, so
 * two fresh cycles for the same student created in the same millisecond
 * (the synchronous mark-all-paid loop) got the SAME id — the second record
 * was silently dropped by id-dedupe while the toast claimed all paid.
 * The random suffix makes same-millisecond collisions practically
 * impossible; existing ids are always reused when one is known.
 * A monotonic counter is appended as well (2026-12-02): the 5-char
 * random suffix alone still collides about once in ~120 runs of the
 * 1000-ids-in-one-tick test (birthday paradox over 36^5 values), so
 * the counter is what actually guarantees uniqueness.
 */
let cyclePaymentIdCounter = 0;
export function buildCyclePaymentId(studentId: string): string {
  cyclePaymentIdCounter += 1;
  return `pay_paid_${studentId}_${Date.now()}_${cyclePaymentIdCounter.toString(36)}_${Math.random().toString(36).substring(2, 7)}`;
}

/**
 * Computes realistic past calendar dates for earlier sessions in a package cycle.
 * Walks backwards from baseDate using scheduleDays if available, or 3-4 day / weekly intervals.
 */
export const calculateEstimatedPastDate = (
  baseDateStr: string,
  targetSessionNum: number,
  currentSessionNum: number,
  scheduleDays?: string[],
  scheduleRecurrence?: ScheduleRecurrence
): string => {
  // Review23 round3: a variant base date ("21.12.2025") split on '-'
  // into one part and silently re-anchored the estimate on TODAY;
  // short/German/Arabic schedule days ("Mo"/"Montag"/"الإثنين")
  // never matched the English-only day-name list, so the walk fell
  // back to 3.5-day steps and estimated the wrong weekday.
  const baseIso = normalizeDateToISO(String(baseDateStr || ''));
  targetSessionNum = recordedCount(targetSessionNum);
  currentSessionNum = recordedCount(currentSessionNum);
  if (!targetSessionNum || !currentSessionNum) return baseIso || baseDateStr;
  if (targetSessionNum === currentSessionNum) {
    return baseIso || baseDateStr;
  }
  if (!baseIso) return baseDateStr;
  const baseParts = baseIso.split('-');
  const baseDate = new Date(parseInt(baseParts[0], 10), parseInt(baseParts[1], 10) - 1, parseInt(baseParts[2], 10));

  const sessionsDiff = currentSessionNum - targetSessionNum;
  if (!(sessionsDiff > 0) || !Number.isFinite(sessionsDiff)) return baseIso;

  const validWeekdays = new Set(
    (scheduleDays || []).map(d => getDayNumber(String(d ?? ''))).filter(n => n >= 0)
  );

  if (validWeekdays.size > 0) {
    let foundCount = 0;
    const cursor = new Date(baseDate.getTime());
    for (let dayOffset = 1; dayOffset <= 240; dayOffset++) {
      cursor.setDate(cursor.getDate() - 1);
      if (validWeekdays.has(cursor.getDay())) {
        if (normToken(scheduleRecurrence) && normToken(scheduleRecurrence) !== 'weekly' && !isDateMatchingGroupRecurrence(scheduleRecurrence, cursor)) {
          continue;
        }
        foundCount++;
        if (foundCount === sessionsDiff) {
          const y = cursor.getFullYear();
          const m = String(cursor.getMonth() + 1).padStart(2, '0');
          const d = String(cursor.getDate()).padStart(2, '0');
          return `${y}-${m}-${d}`;
        }
      }
    }
  }

  // Fallback: step backwards by ~3.5 days (or 7 days if biweekly)
  const isBiweekly = normToken(scheduleRecurrence) && normToken(scheduleRecurrence) !== 'weekly';
  const daysToSubtract = Math.max(1, Math.round(sessionsDiff * (isBiweekly ? 7 : 3.5)));
  const targetDate = new Date(baseDate.getTime() - daysToSubtract * 24 * 60 * 60 * 1000);
  const y = targetDate.getFullYear();
  const m = String(targetDate.getMonth() + 1).padStart(2, '0');
  const d = String(targetDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * R1-21 (2026-12-06): marker appended to a lesson-date label whose date is
 * ESTIMATED (walked back from the cycle's target date because no real
 * lesson exists for that session). An estimated date must never look like
 * a real lesson date in Finance.
 */
export const ESTIMATED_LESSON_DATE_MARKER = ' (تقديري)';

/** Builds a "DD/MM/YYYY (Session i/N)" label, marked estimated when the date is not a real lesson's date. */
export function formatPaymentLessonDateLabel(
  dateIso: string,
  sessionNum: number,
  bundleSize: number,
  isEstimated: boolean
): string {
  return `${formatDateDisplay(dateIso)} (Session ${recordedCount(sessionNum)}/${recordedCount(bundleSize)})${isEstimated ? ESTIMATED_LESSON_DATE_MARKER : ''}`;
}

/**
 * Sanitizes an array of lesson date strings so any placeholder ("Offline", "حصة سابقة")
 * is replaced with a real estimated past date.
 */
export const sanitizePaymentLessonDates = (
  lessonDates: string[] | undefined,
  baseDateStr: string,
  bundleSize: number,
  scheduleDays?: string[],
  scheduleRecurrence?: ScheduleRecurrence
): string[] => {
  if (!lessonDates || lessonDates.length === 0) return [];
  return lessonDates.map(item => {
    if (typeof item !== 'string') return item;
    // Review23 round3: a REAL date in DD.MM.YYYY / ISO / DD-MM-YYYY
    // form failed the DD/MM-only test and was replaced by an
    // estimated walk-back date — the parent notice then claimed a
    // lesson date that never happened.
    if (extractLessonLabelIsoDate(item)) { // round4: incl. Arabic-digit labels
      return item;
    }
    const match = normalizeDigits(item).match(/Session\s*(\d+)\s*\/\s*(\d+)/i);
    if (match) {
      const sessNum = parseInt(match[1], 10);
      const totalSess = recordedCount(bundleSize) || parseInt(match[2], 10) || 1;
      const pastDate = calculateEstimatedPastDate(baseDateStr, sessNum, totalSess, scheduleDays, scheduleRecurrence);
      // R1-21: this date is estimated, never a real lesson's date.
      return formatPaymentLessonDateLabel(pastDate, sessNum, totalSess, true);
    }
    return item;
  });
};

/**
 * Review19 #11: what a parent WhatsApp payment notice may claim.
 * A student who started at session 3 has VIRTUAL slots 1–2 — the
 * notice listed estimated dates for them as completed lessons and
 * described a half-cycle amount as "4 lessons". Only real completed
 * lessons are listed/counted: the cycle's completedLessonDates when
 * present, else lessonDates minus virtual/estimated placeholders.
 * Pure.
 */
export const whatsappNoticeLessonDates = (
  cycle: Pick<DuePaymentCycle, 'lessonDates' | 'completedLessonDates'>
): string[] => {
  // Review23 round14: completed dates bypassed the placeholder
  // filter and dedupe — the parent notice listed an estimated
  // "prior session" date and the same lesson twice.
  const real = (labels?: string[]): string[] => [...new Set((labels || []).filter(d =>
    typeof d === 'string'
    && !d.includes(ESTIMATED_LESSON_DATE_MARKER.trim())
    && !d.includes('حصة سابقة')
    && !/prior session/i.test(d)
  ))];
  const completed = real(cycle.completedLessonDates);
  if (completed.length > 0) return completed;
  return real(cycle.lessonDates);
};

export const whatsappNoticeLessonCount = (
  cycle: Pick<DuePaymentCycle, 'lessonDates' | 'lessonIds' | 'completedLessonDates' | 'cycleLength'>
): number => {
  const realIds = realLessonIds(cycle.lessonIds);
  const completedCount = whatsappNoticeLessonDates(cycle).length;
  if (cycle.completedLessonDates && cycle.completedLessonDates.length > 0 && completedCount > 0) {
    return completedCount;
  }
  if (realIds.length > 0) return realIds.length;
  const dates = whatsappNoticeLessonDates(cycle);
  if (dates.length > 0) return dates.length;
  return Math.max(1, recordedCount(cycle.cycleLength));
};

export const doesLessonIncludeMovedStudent = (lesson: Lesson, student: Student): boolean => {
  if (!lesson || !student) return false;
  const sid = trimId(student.id);
  const hasKey = (map: any): boolean => !!map && typeof map === 'object'
    && Object.keys(map).some(k => k.trim() === sid);
  if (trimId(lesson.studentId) && trimId(lesson.studentId) === sid) return true;
  if (!trimId(lesson.studentId) && lesson.studentName && lesson.studentName === student.name) return true;
  if (hasKey(lesson.studentPayments)) return true;
  if (hasKey(lesson.report?.studentPayments)) return true;
  if (hasKey(lesson.report?.studentAttendance)) return true;
  if (hasKey(lesson.report?.studentHomeworkDone)) return true;
  if (hasKey(lesson.report?.studentDictationGrade)) return true;
  if (hasKey(lesson.report?.studentExamGrade)) return true;
  if (hasKey(lesson.report?.studentNotes)) return true;
  if (hasKey(lesson.report?.studentPerformance)) return true;
  if (hasKey(lesson.report?.studentScores)) return true;
  if (hasKey(lesson.attendance)) return true;

  if (trimId(lesson.groupId)) {
    const lessonIso = normalizeDateToISO(lesson.date);
    // Prefer groupHistory when present so post-move lessons in the old group (after leftDate) are never billed to the moved student
    if (Array.isArray(student.groupHistory)) {
      const histEntries = student.groupHistory.filter(h => h && trimId(h.groupId) === trimId(lesson.groupId));
      if (histEntries.length > 0) {
        return histEntries.some(histEntry => {
          const leftIso = histEntry.leftDate ? normalizeDateToISO(histEntry.leftDate) : '';
          const joinedIso = histEntry.joinedDate ? normalizeDateToISO(histEntry.joinedDate) : '';
          if (leftIso && lessonIso && lessonIso > leftIso) return false;
          if (joinedIso && lessonIso && lessonIso < joinedIso) return false;
          return true;
        });
      }
    }
    if (Array.isArray(student.previousGroupIds) && student.previousGroupIds.some(g => trimId(g) === trimId(lesson.groupId))) {
      return true;
    }
    if (trimId(student.archivedGroupId) && trimId(student.archivedGroupId) === trimId(lesson.groupId)) {
      return true;
    }
  }
  return false;
};

/**
 * X-P1-5: the date (ISO) from which a student belongs to a group. Lessons in
 * that group completed BEFORE this date are not theirs — never billed, never
 * counted present. For the student's CURRENT group this is student.joinedDate
 * (set at creation, refreshed to the move date on every transfer); for an OLD
 * group only the groupHistory entry knows the join date. '' = unknown, and an
 * unknown join date must never silently drop billing (fail open).
 */
export const getStudentGroupJoinedIso = (
  student: Student,
  groupId?: string | null,
  currentGroupId?: string | null
): string => {
  if (!student || !trimId(groupId)) return '';
  const resolvedCurrent = trimId(currentGroupId) || trimId(student.groupId);
  if (trimId(groupId) === resolvedCurrent && student.joinedDate) {
    const joined = normalizeDateToISO(student.joinedDate);
    if (joined) return joined;
    // Review23 round14: a corrupt stored joinedDate returned ''
    // (fail-open billing) although groupHistory knew the join date.
  }
  if (Array.isArray(student.groupHistory)) {
    for (const hist of student.groupHistory) {
      if (hist && trimId(hist.groupId) === trimId(groupId) && hist.joinedDate) {
        const joined = normalizeDateToISO(hist.joinedDate);
        if (joined) return joined;
      }
    }
  }
  return '';
};

/**
 * X-P1-5: true when a GROUP lesson was completed before the student joined
 * that group. Private (1-on-1) lessons name the student explicitly and are
 * never bounded by a join date; a lesson dated ON the join date counts.
 */
export const isLessonBeforeStudentJoinedGroup = (
  lesson: Pick<Lesson, 'groupId' | 'studentId' | 'date'>,
  student: Student,
  currentGroupId?: string | null
): boolean => {
  if (!lesson || !student || !trimId(lesson.groupId) || trimId(lesson.studentId)) return false;
  const lessonIso = normalizeDateToISO(lesson.date || '');
  if (!lessonIso) return false;
  const joinedIso = getStudentGroupJoinedIso(student, lesson.groupId, currentGroupId);
  if (!joinedIso) return false;
  return lessonIso < joinedIso;
};

/**
 * P19: Pure helper used by both single (`moveStudent`) and bulk (`moveStudentsBulk`) moves.
 * Preserves the student's previous group ID and historical pricing snapshot in `groupHistory`
 * and `previousGroupIds` without altering payment plan fields (P18 stays untouched pending user decision).
 */
export const buildMovedStudentRecord = (
  student: Student,
  oldGroup: Group | undefined,
  newGroup: Group | undefined,
  moveDateStr?: string
): Student => {
  const newGroupId = trimId(newGroup?.id);
  const oldGroupId = (student.groupId || '').trim();
  const moveDate = normalizeDateToISO(moveDateStr || formatLocalDate()) || formatLocalDate();

  let nextGroupHistory = Array.isArray(student.groupHistory) ? [...student.groupHistory] : [];
  let nextPreviousGroupIds = Array.isArray(student.previousGroupIds) ? [...student.previousGroupIds] : [];

  if (oldGroupId && oldGroupId !== newGroupId) {
    if (!nextPreviousGroupIds.some(g => trimId(g) === oldGroupId)) {
      nextPreviousGroupIds.push(oldGroupId);
    }

    // Capture historical recorded pricing ONLY if oldGroup or explicit student pricing actually exists (never guess!)
    let pricePerSession: number | undefined;
    let bundleSize: number | undefined;
    let amountDue: number | undefined;

    const hasExplicitOldGroupPricing = Boolean(
      oldGroup && (
        recordedMoney(oldGroup.monthlyPackagePrice) > 0 ||
        recordedMoney(oldGroup.pricePerSession) > 0
      )
    );
    const hasExplicitStudentPricing = Boolean(
      (normToken(student.paymentPlan) === 'custom_bundle' && recordedMoney(student.customBundlePrice) > 0) ||
      recordedMoney(student.pricePerLesson) > 0
    );

    if (hasExplicitOldGroupPricing || hasExplicitStudentPricing) {
      const pricing = getStudentCyclePricing(student, oldGroup);
      bundleSize = pricing.cycleLength;
      amountDue = pricing.amountDue;
      pricePerSession = bundleSize > 0 ? (amountDue / bundleSize) : pricing.pricePerSession;
    }

    const existingIdx = nextGroupHistory.findIndex(h => h && trimId(h.groupId) === oldGroupId && (!h.leftDate || normalizeDateToISO(h.leftDate) === moveDate));
    const entry = {
      groupId: oldGroupId,
      groupName: oldGroup?.name,
      // Review23 round3: spreading joinedDate:undefined over an
      // existing history entry erased its recorded join date, so
      // pre-join lessons of the old group billed again.
      ...(student.joinedDate && normalizeDateToISO(student.joinedDate)
        ? { joinedDate: normalizeDateToISO(student.joinedDate) } : {}),
      leftDate: moveDate,
      ...(typeof pricePerSession === 'number' && pricePerSession > 0 ? { pricePerSession } : {}),
      ...(typeof bundleSize === 'number' && bundleSize > 0 ? { bundleSize } : {}),
      ...(typeof amountDue === 'number' && amountDue > 0 ? { amountDue } : {})
    };
    if (existingIdx >= 0) {
      nextGroupHistory[existingIdx] = { ...nextGroupHistory[existingIdx], ...entry };
    } else {
      nextGroupHistory.push(entry);
    }
  }

  const isActualMove = Boolean(oldGroupId && oldGroupId !== newGroupId);
  // X-P1-5: joinedDate tracks the CURRENT group — a transfer resets it to
  // the move date, so later billing/attendance bounds use the new group's
  // join date. The old group's join date is preserved in groupHistory above.
  const joinedDate = isActualMove ? moveDate : student.joinedDate;

  // Review20 pass7 core #2: align the recurrence label with the target
  // group. An A student moved into a B group (or a weekly student into
  // any biweekly group) kept the stale label and was filtered out of
  // every lesson roster/report/reminder of the new group. This also
  // overrides the stale editScheduleRecurrence StudentProfileModal
  // writes just before calling moveStudent. Moving into a weekly (or
  // no) group keeps the label — alternate-week attendance there is
  // deliberate and stays visible. Callers warn via
  // alignStudentRecurrenceForGroup when `aligned` is true.
  const { recurrence: scheduleRecurrence } = newGroup
    ? alignStudentRecurrenceForGroup(student.scheduleRecurrence, newGroup.scheduleRecurrence)
    : { recurrence: student.scheduleRecurrence || 'weekly' as const };

  return {
    ...student,
    groupId: newGroupId, // S8-78: explicit move to no group must clear, not keep old group
    grade: newGroup?.grade || student.grade,
    scheduleRecurrence,
    groupHistory: nextGroupHistory,
    previousGroupIds: nextPreviousGroupIds,
    joinedDate,
    updatedAt: Date.now()
  };
};

/**
 * P2-5 (re-review 2026-12-01): the per-lesson fee a price on record actually
 * yields for this student in this lesson's group — from the student's
 * groupHistory entry for the group (recorded at move time, "never guess"),
 * the group's current price, or the student's own explicit pricing (private
 * lesson, or a custom-bundle override / per-lesson group). Null when NO
 * price on record exists at all. Only null-ness is load-bearing: a stored
 * fee is distrusted exactly when no real price exists anywhere to produce
 * it (see isInventedStored200Fee below).
 */
export const corroboratedPerLessonFee = (
  lesson: Lesson,
  student: Student | undefined,
  lessonGroup?: Group
): number | null => {
  if (student && lesson.groupId && Array.isArray(student.groupHistory)) {
    const hist = student.groupHistory.find((h: any) => h && trimId(h.groupId) === trimId(lesson.groupId));
    if (hist) {
      if (recordedMoney(hist.amountDue) > 0 && recordedCount(hist.bundleSize) > 0) {
        return recordedMoney(hist.amountDue) / recordedCount(hist.bundleSize);
      }
      if (recordedMoney(hist.pricePerSession) > 0) {
        return recordedMoney(hist.pricePerSession);
      }
    }
  }
  if (lessonGroup) {
    const isPerLesson = isGroupPerLesson(lessonGroup);
    if (isPerLesson && recordedMoney(lessonGroup.pricePerSession) > 0) {
      return recordedMoney(lessonGroup.pricePerSession);
    }
    if (recordedMoney(lessonGroup.monthlyPackagePrice) > 0) {
      const count = recordedCount(lessonGroup.sessionCount) || recordedCount(lesson.totalSessionsInPackage) || 4;
      return recordedMoney(lessonGroup.monthlyPackagePrice) / count;
    }
    if (recordedMoney(lessonGroup.pricePerSession) > 0) {
      return recordedMoney(lessonGroup.pricePerSession);
    }
    // Per-lesson group: the student's own per-lesson price is the fallback
    // getStudentCyclePricing uses when the group sets no price.
    if (isPerLesson && student && recordedMoney(student.pricePerLesson) > 0) {
      return recordedMoney(student.pricePerLesson);
    }
    // A custom-bundle override beats the group price (getStudentCyclePricing).
    if (student && normToken(student.paymentPlan) === 'custom_bundle' && recordedMoney(student.customBundlePrice) > 0) {
      return recordedMoney(student.customBundlePrice) / (recordedCount(student.bundleSize) || recordedCount(lessonGroup.sessionCount) || 4);
    }
    return null;
  }
  if (student) {
    if (recordedMoney(student.pricePerLesson) > 0) {
      return recordedMoney(student.pricePerLesson);
    }
    if (recordedMoney(student.customBundlePrice) > 0) {
      return recordedMoney(student.customBundlePrice) / (recordedCount(student.bundleSize) || 4);
    }
  }
  return null;
};

/** The old `|| 200` fallback constant. Only this exact value is ambiguous:
 * a real fee can also be exactly 200 (800 EGP package / 4 lessons, or a
 * 200 EGP per-lesson price), so only the corroboration test below may
 * call a stored 200 invented — never the value alone. */
export const INVENTED_FALLBACK_FEE = 200;

/**
 * P2-5: is this stored per-lesson fee an invented 200? True only when ALL
 * hold: the stored amountDue is exactly the old fallback constant, nothing
 * was ever paid against it (amountPaid > 0 means real money was recorded,
 * whatever the fee was), and NO price on record exists that could have
 * produced it (groupHistory, group price, student pricing — see
 * corroboratedPerLessonFee). Anything else — a paid 200, a 200 with a
 * price on record, any non-200 amount — is left alone: if a 200 cannot be
 * proven invented, it stays billed.
 */
export const isInventedStored200Fee = (
  amountDue: number | undefined,
  amountPaid: number | undefined,
  lesson: Lesson,
  student: Student | undefined,
  lessonGroup?: Group
): boolean => {
  if (recordedMoney(amountDue) !== INVENTED_FALLBACK_FEE) return false;
  if (recordedPaidMoney(amountPaid) > 0) return false;
  return corroboratedPerLessonFee(lesson, student, lessonGroup) === null;
};

/**
 * P2-6 (review round 3; Abdo 2026-12-02 "حوّل القديم لـ pending"): a
 * stored 'paid' entry with no money and no price behind it is "no price",
 * not a payment. Returns a copy of the map with such entries flipped to
 * 'pending' (plus the ids that were converted), or the SAME map object
 * when nothing changed — so callers can skip the write. A truly free
 * (exempted) lesson is never converted — pass isExempted for it. Handles
 * both stored shapes: canonical { paymentStatus, amountPaid, amountDue }
 * and the report map's { status, amount }. An entry is converted only
 * when its status is 'paid' AND its money (amountPaid ?? amount) is 0
 * AND its price (amountDue, when present) is 0 — a paid entry with money
 * moved, or with a price on record, is a real payment and stays paid.
 * Used by the saveLessonReport choke point, where the per-student fee is
 * not available — the normalized amountDue is the price signal there.
 */
export const convertPaidOnZeroEntriesToPending = (
  map: Record<string, any> | undefined | null,
  isExempted: boolean
): { map: Record<string, any> | undefined; convertedIds: string[] } => {
  if (!map || typeof map !== 'object' || isExempted) {
    return { map, convertedIds: [] };
  }
  const convertedIds: string[] = [];
  let next: Record<string, any> | undefined;
  for (const [stId, entry] of Object.entries(map)) {
    if (!entry || typeof entry !== 'object') continue;
    const status = normToken((entry as any).paymentStatus) || normToken((entry as any).status);
    if (status !== 'paid') continue;
    const money = recordedMoney((entry as any).amountPaid) || recordedMoney((entry as any).amount);
    const price = recordedMoney((entry as any).amountDue);
    if (money <= 0 && price <= 0) {
      if (!next) next = { ...map };
      const flipped: Record<string, any> = { ...(entry as any) };
      // Flip BOTH status keys when present — never leave the two
      // keys disagreeing (readers check either one first).
      // Review23 round3: an entry carrying both keys kept
      // status:'paid' after conversion.
      if ('paymentStatus' in flipped) flipped.paymentStatus = 'pending';
      if ('status' in flipped) flipped.status = 'pending';
      if (!('paymentStatus' in flipped) && !('status' in flipped)) flipped.status = 'pending';
      if ('amountPaid' in flipped) flipped.amountPaid = 0;
      if ('amount' in flipped) flipped.amount = 0;
      next[stId] = flipped;
      convertedIds.push(stId);
    }
  }
  return { map: next ?? map, convertedIds };
};

export const resolveHistoricalLessonFeeForStudent = (
  lesson: Lesson,
  student: Student,
  lessonGroup?: Group
): { fee: number | null; reason?: string } => {
  const sp = lesson.studentPayments?.[student.id];
  if (sp && recordedMoney(sp.amountDue) > 0 && !isInventedStored200Fee(sp.amountDue, sp.amountPaid, lesson, student, lessonGroup)) {
    return { fee: Math.max(0, recordedMoney(sp.amountDue) - recordedPaidMoney(sp.amountPaid)) };
  }
  const repSp = (lesson.report?.studentPayments?.[student.id] as any);
  if (repSp && recordedMoney(repSp.amountDue) > 0) {
    const paidOnRep = recordedPaidMoney(repSp.amountPaid) || (normToken(repSp.status) === 'paid' || normToken(repSp.paymentStatus) === 'paid' ? recordedPaidMoney(repSp.amount) : 0);
    if (!isInventedStored200Fee(repSp.amountDue, paidOnRep, lesson, student, lessonGroup)) {
      return { fee: Math.max(0, recordedMoney(repSp.amountDue) - paidOnRep) };
    }
  }

  // Check if student groupHistory recorded the historical package or per-session price for this old group
  if (lesson.groupId && Array.isArray(student.groupHistory)) {
    const hist = student.groupHistory.find((h: any) => h && trimId(h.groupId) === trimId(lesson.groupId));
    if (hist) {
      if (recordedMoney(hist.amountDue) > 0 && recordedCount(hist.bundleSize) > 0) {
        return { fee: recordedMoney(hist.amountDue) / recordedCount(hist.bundleSize) };
      }
      if (recordedMoney(hist.pricePerSession) > 0) {
        return { fee: recordedMoney(hist.pricePerSession) };
      }
    }
  }

  // Review23 round3: the invented-200 test was fed amountPaid 0, so
  // a lesson actually PAID at 200 read as invented and its fee
  // resolved to null (unbillable / pricing review).
  if (recordedMoney(lesson.amountDue) > 0 && !isInventedStored200Fee(lesson.amountDue, lesson.amountPaid, lesson, student, lessonGroup)) {
    return { fee: recordedMoney(lesson.amountDue) };
  }

  if (lessonGroup) {
    const isPerLesson = isGroupPerLesson(lessonGroup);
    if (isPerLesson && recordedMoney(lessonGroup.pricePerSession) > 0) {
      return { fee: recordedMoney(lessonGroup.pricePerSession) };
    }
    if (recordedMoney(lessonGroup.monthlyPackagePrice) > 0) {
      const count = recordedCount(lessonGroup.sessionCount) || recordedCount(lesson.totalSessionsInPackage) || 4;
      return { fee: recordedMoney(lessonGroup.monthlyPackagePrice) / count };
    }
    if (recordedMoney(lessonGroup.pricePerSession) > 0) {
      return { fee: recordedMoney(lessonGroup.pricePerSession) };
    }
  }

  return {
    fee: null,
    reason: `سعر الحصة التاريخي أو نسبة الطالب غير معروفين للحصة (${lesson.id}) بتاريخ ${lesson.date || 'غير محدد'} في المجموعة (${lesson.groupName || lesson.groupId || 'غير معروفة'})`
  };
};

/**
 * P2-5 stored-data cleanup: returns a copy of the lesson with every
 * uncorroborated unpaid stored 200 zeroed — per-student entries in
 * studentPayments and report.studentPayments, plus the lesson's own
 * amountDue. Paid entries, corroborated 200s and non-200 amounts are
 * returned untouched. Returns the SAME lesson object when nothing was
 * cleaned (so callers can skip the write), plus the count of cleaned
 * entries. Idempotent: a cleaned lesson no longer matches the rule, so
 * running the cleanup again is a no-op.
 */
export const cleanInvented200FeesForLesson = (
  lesson: Lesson,
  students: Student[],
  groups: Group[]
): { lesson: Lesson; cleanedEntries: number } => {
  const lessonGroup = groups.find(
    (g) => g && (trimId(g.id) === trimId(lesson.groupId) || (g.name && trimId(lesson.groupId) && g.name.trim().toLowerCase() === trimId(lesson.groupId).toLowerCase()))
  );
  // P2-16 (review round 3): a lesson whose group is GONE (deleted and
  // purged, so it is not in the groups array at all) has no price on
  // record to corroborate against — but that proves nothing about the
  // fee: an original student has no groupHistory entry, so a REAL 200
  // (e.g. an 800/4 package) would read as "invented" and be zeroed
  // irreversibly. A missing group makes the fee AMBIGUOUS, not invented
  // — leave the whole lesson alone. A lesson with no groupId at all is a
  // private lesson: its price comes from the student, so the normal
  // corroboration still applies to it.
  const hasGroupId = Boolean(lesson.groupId && String(lesson.groupId).trim());
  if (hasGroupId && !lessonGroup) {
    return { lesson, cleanedEntries: 0 };
  }
  let cleanedEntries = 0;
  let nextStudentPayments = lesson.studentPayments;
  let nextReportPayments = lesson.report?.studentPayments as Record<string, any> | undefined;

  const cleanMap = (map: Record<string, any> | undefined | null): Record<string, any> | undefined => {
    if (!map || typeof map !== 'object') return undefined;
    let changed: Record<string, any> | undefined;
    for (const [stId, entry] of Object.entries(map)) {
      if (!entry || typeof entry !== 'object') continue;
      const st = students.find((s) => trimId(s.id) === stId.trim());
      // Two stored shapes: canonical { paymentStatus, amountPaid, amountDue }
      // and the report map's { status, amount } — in the report shape the
      // fee sits in `amount` while the entry is unpaid.
      const isPaidShape = normToken((entry as any).paymentStatus) === 'paid' || normToken((entry as any).status) === 'paid';
      const amountDue = (entry as any).amountDue !== undefined
        ? recordedMoney((entry as any).amountDue) || undefined
        : (!isPaidShape ? recordedMoney((entry as any).amount) || undefined : undefined);
      const amountPaid = (entry as any).amountPaid !== undefined
        ? recordedPaidMoney((entry as any).amountPaid)
        : (isPaidShape ? recordedPaidMoney((entry as any).amount) : 0);
      if (!isInventedStored200Fee(amountDue, amountPaid, lesson, st, lessonGroup)) continue;
      if (!changed) changed = { ...map };
      changed[stId] = (entry as any).amountDue !== undefined
        ? { ...(entry as any), amountDue: 0 }
        : { ...(entry as any), amount: 0 };
      cleanedEntries += 1;
    }
    return changed;
  };

  const cleanedTop = cleanMap(lesson.studentPayments as any);
  if (cleanedTop) nextStudentPayments = cleanedTop as any;
  const cleanedReport = cleanMap(lesson.report?.studentPayments as any);
  if (cleanedReport) {
    nextReportPayments = cleanedReport;
  }

  let nextAmountDue = lesson.amountDue;
  if (recordedMoney(lesson.amountDue) === INVENTED_FALLBACK_FEE) {
    // The lesson's own fee: corroborate against its student (private) or
    // any student with an entry — a group price yielding 200 keeps it —
    // and against a PAID 200 entry: real money recorded against this fee
    // means the fee was real enough to collect, whatever stamped it.
    const lessonStudent = students.find((s) => trimId(s.id) === trimId(lesson.studentId));
    const hasPaid200 = (map: Record<string, any> | undefined | null): boolean => {
      if (!map || typeof map !== 'object') return false;
      return Object.values(map).some((e: any) => {
        if (!e || typeof e !== 'object') return false;
        const paid = normToken(e.paymentStatus) === 'paid' || normToken(e.status) === 'paid';
        const paidAmount = recordedPaidMoney(e.amountPaid) || recordedPaidMoney(e.amount);
        return paid && paidAmount === INVENTED_FALLBACK_FEE;
      });
    };
    const corroborated =
      corroboratedPerLessonFee(lesson, lessonStudent, lessonGroup) !== null ||
      hasPaid200(lesson.studentPayments as any) ||
      hasPaid200(lesson.report?.studentPayments as any) ||
      (lesson.studentPayments
        ? Object.keys(lesson.studentPayments).some((stId) => {
            const st = students.find((s) => trimId(s.id) === stId.trim());
            return corroboratedPerLessonFee(lesson, st, lessonGroup) !== null;
          })
        : false);
    if (!corroborated) {
      nextAmountDue = 0;
      cleanedEntries += 1;
    }
  }

  if (cleanedEntries === 0) return { lesson, cleanedEntries: 0 };
  return {
    lesson: {
      ...lesson,
      amountDue: nextAmountDue,
      studentPayments: nextStudentPayments,
      report: nextReportPayments !== lesson.report?.studentPayments
        ? { ...(lesson.report as any), studentPayments: nextReportPayments }
        : lesson.report
    } as Lesson,
    cleanedEntries
  };
};

/**
 * R1-4 (2026-12-06): expand a student's paid lesson IDs to the whole
 * cycles they settle. A PAID/exempted bundle PaymentRecord (bundleSize > 1)
 * settles the ENTIRE cycle it belongs to — every same-cycle lesson of that
 * student counts as paid, even when the record only lists some of the
 * cycle's lessons. Without this, a mid-cycle save stamps a fabricated
 * 'pending' entry on the cycle's later lessons, those lessons look unpaid,
 * and the cycle looks due again (and the portal shows 'pending' for a
 * settled cycle). Per-lesson records (bundleSize <= 1, or a per-lesson
 * resolution) settle only their own lessons; excluded (cancelled/deleted)
 * lessons never settle anything; candidates must match the target lesson's
 * scope (same group / same 1-on-1 student), so a cycleIndex coincidence
 * in another group can never settle a foreign lesson.
 */

// Perf 2026-12-22: due-cycle derivation calls expandPaidLessonIdsToCycles
// once per student over the SAME lessons/payments arrays. Rebuilding the
// lesson-id map, rescanning every payment for bundle records, and
// rescanning every lesson for scope candidates per student made it
// quadratic. Cache those indexes by array identity + length for large
// collections only; small/test collections keep the direct path and the
// original predicates still recheck every candidate.
interface ExpandLessonIndex {
  length: number;
  byId: Map<string, Lesson>;
  byGroupId: Map<string, Lesson[]>;
  byGroupName: Map<string, Lesson[]>;
  grouplessByGroupName: Map<string, Lesson[]>;
  grouplessByStudentId: Map<string, Lesson[]>;
  grouplessByNormalizedName: Map<string, Lesson[]>;
  order: Map<Lesson, number>;
}
const expandLessonIndexes = new WeakMap<Lesson[], ExpandLessonIndex>();
const pushBucket = <T,>(map: Map<string, T[]>, key: string, value: T): void => {
  if (!key) return;
  const bucket = map.get(key);
  if (bucket) bucket.push(value); else map.set(key, [value]);
};
const getExpandLessonIndex = (lessons: Lesson[]): ExpandLessonIndex | null => {
  if (!Array.isArray(lessons) || lessons.length < 256) return null;
  const hit = expandLessonIndexes.get(lessons);
  if (hit && hit.length === lessons.length) return hit;
  const index: ExpandLessonIndex = {
    length: lessons.length,
    byId: new Map(), byGroupId: new Map(), byGroupName: new Map(),
    grouplessByGroupName: new Map(), grouplessByStudentId: new Map(),
    grouplessByNormalizedName: new Map(), order: new Map(),
  };
  lessons.forEach((candidate, idx) => {
    if (!candidate) return;
    if (!index.order.has(candidate)) index.order.set(candidate, idx);
    // Original Map construction: a duplicate trimmed id's LAST row wins.
    index.byId.set(trimId(candidate.id), candidate);
    const groupId = trimId(candidate.groupId);
    const groupName = String(candidate.groupName || '').trim().toLowerCase();
    if (groupId) pushBucket(index.byGroupId, groupId, candidate);
    if (groupName) {
      pushBucket(index.byGroupName, groupName, candidate);
      if (!groupId) pushBucket(index.grouplessByGroupName, groupName, candidate);
    }
    if (!groupId) {
      pushBucket(index.grouplessByStudentId, trimId(candidate.studentId), candidate);
      const cName = normalizeName(candidate.studentName || (candidate as any).quickStudentName);
      if (cName) pushBucket(index.grouplessByNormalizedName, cName, candidate);
    }
  });
  expandLessonIndexes.set(lessons, index);
  return index;
};
const expandBundleCaches = new WeakMap<PaymentRecord[], {
  length: number;
  byStudentId: Map<string, PaymentRecord[]>;
}>();
const getExpandBundleRecords = (
  payments: PaymentRecord[] | undefined,
  studentId: string
): PaymentRecord[] | null => {
  if (!Array.isArray(payments) || payments.length < 256) return null;
  let cache = expandBundleCaches.get(payments);
  if (!cache || cache.length !== payments.length) {
    const byStudentId = new Map<string, PaymentRecord[]>();
    for (const p of payments) {
      if (!p || isDeletedRecord(p)) continue;
      if (normToken(p.status) !== 'paid'
        || normToken(p.paymentType) === 'exemption'
        || normToken(p.paymentType) === 'advance_payment'
        || recordedCount(p.bundleSize) <= 1) continue;
      pushBucket(byStudentId, trimId(p.studentId), p);
    }
    cache = { length: payments.length, byStudentId };
    expandBundleCaches.set(payments, cache);
  }
  return cache.byStudentId.get(trimId(studentId)) || [];
};

export function expandPaidLessonIdsToCycles(args: {
  student: Student;
  group?: Group | null;
  lessons: Lesson[];
  payments: PaymentRecord[];
  paidLessonIds: Set<string> | string[];
}): Set<string> {
  const out = new Set<string>(args.paidLessonIds);
  const lessons = args.lessons || [];
  const lessonIndex = getExpandLessonIndex(lessons);
  const lessonsById = lessonIndex?.byId
    ?? new Map(lessons.filter(Boolean).map((l) => [trimId(l.id), l]));
  // Memoized: resolveLessonCycleNumber re-sorts its scope list on every call.
  const resolutionById = new Map<string, LessonCycleResolution>();
  const resolve = (lesson: Lesson): LessonCycleResolution => {
    const cached = resolutionById.get(lesson.id);
    if (cached) return cached;
    const res = resolveLessonCycleNumber(lesson, lessons, {
      group: args.group ?? undefined,
      student: args.student
    });
    resolutionById.set(lesson.id, res);
    return res;
  };
  // Exemptions settle ONLY their own listed lessons: a partial
  // exemption (1–2 lessons of a 4-cycle) carrying the cycle's
  // bundleSize used to expand and erase the rest of the cycle's debt
  // (tenth review P1-1). A paid bundle still expands — it may prepay
  // cycle lessons not yet listed/created.
  // Review 2026-12-16 (13th) P2: only a record that billed the WHOLE
  // cycle expands. An existing-only half-cycle record (bundleSize 2,
  // 800 of a 1600 cycle) expanded to lessons 3–4 and exempted them.
  // Whole-cycle evidence: bundleSize reaches the cycle length, or the
  // record's gross reaches the recorded full-cycle price (a whole
  // cycle paid early with only some lessons listed yet).
  const fullCyclePrice = getStudentCyclePricing(args.student, args.group ?? undefined).amountDue;
  const bundleRecords = getExpandBundleRecords(args.payments, args.student.id)
    ?? (args.payments || []).filter(
      (p) =>
        p && !isDeletedRecord(p) &&
        trimId(p.studentId) === trimId(args.student.id) &&
        // Round17: variant tokens (" Paid ") settle like canonical.
        normToken(p.status) === 'paid' &&
        normToken(p.paymentType) !== 'exemption' &&
        normToken(p.paymentType) !== 'advance_payment' &&
        recordedCount(p.bundleSize) > 1
    );
  // Hang hunt 2026-12-23: anchors of one record (and records of
  // one student) share the same lesson scope, but the candidate
  // pool was re-filtered (doesLessonMatchScope per candidate) and
  // re-sorted (normalizeDateToISO/normalizeTime per compare) for
  // every anchor. Cache the settled-independent base list per
  // scope; per anchor only the settled exclusion re-filters it,
  // preserving set and chronological order exactly.
  const candidateBaseByScope = new Map<string, Lesson[]>();
  for (const record of bundleRecords) {
    const recordLessonIds = realLessonIds([...(record.lessonIds || []), ...(record.lessonId ? [record.lessonId] : [])]);
    // Review 2026-12-16 (#3): expansion is capped at bundleSize lessons
    // per cycle. Cancelling a paid lesson reverses its share and
    // shrinks bundleSize (4 -> 3, record lists 3); the replacement
    // lesson taking the freed number must stay billable, not be waived
    // by whole-cycle expansion. A prepaid bundle listing fewer lessons
    // than bundleSize still expands up to bundleSize.
    const cap = recordedCount(record.bundleSize);
    const settledByCycle = new Map<number, Set<string>>();
    // B2: the cap is per RECORD across every cycle it anchors in —
    // per-cycle caps let a 4-lesson record anchored 2+2 in two
    // cycles settle all 8 lessons.
    let settledTotal = 0;
    const anchors: { lesson: Lesson; cycleIndex: number }[] = [];
    for (const lessonId of recordLessonIds) {
      const lesson = lessonsById.get(lessonId);
      if (!lesson) continue;
      const res = resolve(lesson);
      if (res.isPerLesson || res.isExcluded || res.cycleIndex < 0) continue;
      const billedWholeCycle = recordedCount(record.bundleSize) >= res.totalCycleSessions
        || (fullCyclePrice > 0 && recordedMoney(record.amountDue) >= fullCyclePrice);
      if (!billedWholeCycle) continue; // R13 P2 gate + R14 #3 cap below
      anchors.push({ lesson, cycleIndex: res.cycleIndex });
      if (!settledByCycle.has(res.cycleIndex)) settledByCycle.set(res.cycleIndex, new Set());
      if (!settledByCycle.get(res.cycleIndex)!.has(lessonId)) {
        settledByCycle.get(res.cycleIndex)!.add(lessonId);
        settledTotal += 1;
      }
    }
    for (const { lesson, cycleIndex } of anchors) {
      const settled = settledByCycle.get(cycleIndex)!;
      if (settledTotal >= cap) break;
      const scopeKey = [
        trimId(lesson.groupId), String(lesson.groupName || ''),
        trimId(lesson.studentId), String(lesson.studentName || ''),
        String((lesson as any).quickStudentName || ''),
      ].join('\u0001');
      let candidateBase = candidateBaseByScope.get(scopeKey);
      if (!candidateBase) {
      // Perf: start from the scope buckets instead of scanning every
      // lesson per anchor; the original predicate below still decides.
      let candidatePool: Lesson[] = lessons;
      if (lessonIndex) {
        const targetGroupId = trimId(lesson.groupId) || trimId(args.group?.id);
        const targetGroupName = String(args.group?.name || lesson.groupName || '').trim().toLowerCase();
        const buckets: Lesson[][] = [];
        if (targetGroupId) {
          buckets.push(lessonIndex.byGroupId.get(targetGroupId) || []);
          if (targetGroupName) buckets.push(lessonIndex.grouplessByGroupName.get(targetGroupName) || []);
        } else {
          if (targetGroupName) buckets.push(lessonIndex.byGroupName.get(targetGroupName) || []);
          const targetStudentId = trimId(lesson.studentId) || trimId(args.student.id);
          if (targetStudentId) buckets.push(lessonIndex.grouplessByStudentId.get(targetStudentId) || []);
          const rawTargetStudentName = lesson.studentName || (lesson as any).quickStudentName || args.student.name;
          const targetStudentName = rawTargetStudentName ? normalizeName(rawTargetStudentName) : '';
          if (targetStudentName) {
            lessonIndex.grouplessByNormalizedName.forEach((bucket, cName) => {
              if (cName === targetStudentName || cName.includes(targetStudentName) || targetStudentName.includes(cName)) {
                buckets.push(bucket);
              }
            });
          }
        }
        const seenCandidates = new Set<Lesson>();
        candidatePool = [];
        for (const bucket of buckets) {
          for (const candidate of bucket) {
            if (!seenCandidates.has(candidate)) {
              seenCandidates.add(candidate);
              candidatePool.push(candidate);
            }
          }
        }
        candidatePool.sort((a, b) => (lessonIndex.order.get(a) ?? 0) - (lessonIndex.order.get(b) ?? 0));
      }
        candidateBase = candidatePool
          .filter(candidate => candidate && !isDeletedRecord(candidate) && normToken(candidate.status) !== 'cancelled'
            && doesLessonMatchScope(candidate, lesson, { group: args.group ?? undefined, student: args.student }))
          .sort(compareLessonsChronologically); // Fix165-L: 12h/non-padded times must not decide settled cap
        candidateBaseByScope.set(scopeKey, candidateBase);
      }
      const candidates = candidateBase.filter(candidate => !settled.has(trimId(candidate.id)));
      for (const candidate of candidates) {
        if (settledTotal >= cap) break;
        const candRes = resolve(candidate);
        if (!candRes.isPerLesson && !candRes.isExcluded && candRes.cycleIndex === cycleIndex) {
          settled.add(trimId(candidate.id));
          settledTotal += 1;
          out.add(candidate.id);
        }
      }
    }
  }
  return out;
}

/**
 * Paid-on-0 (2026-12-20, shared 2026-12-21): a groupless 1-on-1 lesson
 * stamped 'paid' (top-level, report, or per-student entry) with NO money
 * behind it — amountPaid 0/absent everywhere — settles nothing: 0 is
 * never paid. Money evidence is a positive top/report amountPaid or a
 * paid entry carrying a positive amount. Group lessons keep their
 * existing rule (report-card paid / offline cash may carry no
 * per-lesson amount). Every surface that reads a paid stamp on a
 * groupless lesson must consult this, not only calculateDuePaymentCycles
 * — the single-lesson list, in-progress list and portal fallback hid
 * such lessons as settled while Finance billed them. Pure.
 */
export const isGrouplessPaidOnZeroLesson = (lesson: Lesson, studentId: string): boolean => {
  if (!lesson || trimId(lesson.groupId) || !trimId(studentId)) return false;
  // Round17: variant tokens (" Paid ") claim like canonical.
  const entryStatusOf = (e: any): string | undefined =>
    normToken(e?.paymentStatus) || normToken(e?.status) || undefined;
  const entries = [
    (lesson.studentPayments as any)?.[studentId],
    (lesson.report?.studentPayments as any)?.[studentId],
  ];
  const explicit = entries[0] ?? entries[1];
  if (entryStatusOf(explicit) === 'exempted') return false;
  const paidClaim = normToken(lesson.paymentStatus) === 'paid' || normToken(lesson.report?.paymentStatus) === 'paid'
    || entries.some(e => entryStatusOf(e) === 'paid');
  if (!paidClaim) return false;
  const hasMoney = recordedMoney(lesson.amountPaid) > 0
    || recordedMoney(lesson.report?.amountPaid) > 0
    || entries.some(e => entryStatusOf(e) === 'paid'
      && (recordedMoney(e?.amountPaid) || recordedMoney(e?.amount)) > 0);
  return !hasMoney;
};

/**
 * N9-F2: which due cycle the one-tap "اتدفع" settles for a student with no
 * payment record yet. Pure helper — unit-tested in
 * src/tests/ninthFFinance.test.ts. Only a cycle with a real (non-virtual)
 * lesson and a positive net amount counts: a cycle of estimated/virtual
 * lessons only is not billable, and with no billable cycle there is
 * nothing to pay for. The student's CURRENT group wins over historical
 * (due_hist_*) cycles, which are listed first; a 'due' cycle wins over a
 * 'not_yet' one.
 */
export const selectDueCycleForQuickPay = (
  cycles: DuePaymentCycle[],
  currentGroupId: string
): DuePaymentCycle | undefined => {
  const billable = (cycles || []).filter(c =>
    // A needsPricingReview amount excludes lessons whose fee is
    // unknown — one-tap settling it at that incomplete sum erases
    // the unknown fee (manual Finance / SMS paths already block it).
    // Review23 round14: an Infinity amount was one-tap payable.
    c && !boolishFlag(c.needsPricingReview) && recordedMoney(c.amountDue) > 0 &&
    (c.lessonIds || []).some(id => id && !String(id).startsWith('virtual_'))
  );
  if (billable.length === 0) return undefined;
  const currentGroup = currentGroupId
    ? billable.filter(c => String(c.groupId || '').trim() === String(currentGroupId).trim())
    : [];
  const pool = currentGroup.length > 0 ? currentGroup : billable;
  return pool.find(c => String(c.status || '').trim().toLowerCase() === 'due') || pool[0];
};

// Hang hunt 2026-12-22: entry normalization + active filtering ran
// over the FULL collections on every raw call. The portal publish
// pass calls this once per student (71x) with the SAME
// groups/lessons/payments array identities, so it re-normalized
// thousands of rows 71 times — and the fresh activeLessons array
// each time also defeated resolveLessonCycleNumber's scope cache.
// Cache the prepared collections by input identity (+length, the
// same mutation guard as the wrapper cache below); the derivation
// never mutates these rows. Students are not cached (callers pass
// a fresh [student] array per call).
const duePreparedCache = new WeakMap<object, Map<string, { len: number; value: any }>>();
const duePrepared = <T,>(kind: string, input: unknown, compute: () => T): T => {
  if (!Array.isArray(input)) return compute();
  let byKind = duePreparedCache.get(input);
  if (!byKind) { byKind = new Map(); duePreparedCache.set(input, byKind); }
  const hit = byKind.get(kind);
  if (hit && hit.len === input.length) return hit.value as T;
  const value = compute();
  byKind.set(kind, { len: input.length, value });
  return value;
};

const calculateDuePaymentCyclesRaw = (
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  payments: PaymentRecord[]
): DuePaymentCycle[] => {
  const list: DuePaymentCycle[] = [];
  const unresolvedDebts: UnresolvedHistoricalLessonDebt[] = [];

  // R2-B 2026-12-21: a null/corrupt entry (or a non-array collection
  // from sync/import) crashed this — and BottomNav calls it, so the
  // whole shell went down, not just Finance. Only real rows count.
  const rows = <T,>(v: T[] | null | undefined): T[] =>
    (Array.isArray(v) ? v.filter(Boolean) : []);
  // Review23 round17: stored status/type tokens arrive capitalised
  // or padded (" Completed ", " Paid ", " Cancelled ") from
  // import/sync. Rounds15-16 normalised the neighbouring surfaces,
  // but this core compared raw tokens throughout (and in helpers it
  // feeds: expandPaidLessonIdsToCycles, isGrouplessPaidOnZeroLesson,
  // resolvePaymentDueTiming) — completed lessons never billed, paid
  // records re-billed, cancelled lessons were not prorated out.
  // Normalise token fields ONCE on copies at entry (inputs
  // untouched; canonical rows keep their identity, so the common
  // path allocates nothing) and every downstream compare/helper
  // sees the canonical token.
  const normCopy = <T extends object>(obj: T, keys: string[]): T => {
    let out = obj;
    for (const k of keys) {
      const v = (obj as any)[k];
      if (typeof v === 'string' && normToken(v) !== v) {
        if (out === obj) out = { ...obj };
        (out as any)[k] = normToken(v);
      }
    }
    return out;
  };
  // Round28: the same entry normalisation for variant flags and
  // recorded-form money/counts — deleted:'false' lessons/records
  // were filtered out as deleted, isDeleted/deletedAt/archived:'true'
  // rows billed as live, and grouped/Arabic record money read as 0
  // (boolean as an invented 1) in saneMoney below.
  const setField = <T extends object>(obj: T, key: string, value: any): T => {
    if ((obj as any)[key] === value) return obj;
    return { ...obj, [key]: value };
  };
  const normFlags = <T extends object>(obj: T): T => {
    let out = obj;
    const gone = isDeletedRecord(obj);
    if (gone && (obj as any).deleted !== true) out = setField(out, 'deleted', true);
    if (!gone && (obj as any).deleted && (obj as any).deleted !== false) out = setField(out, 'deleted', false);
    const arch = isArchivedRecord(obj); // R32 archivedAt/Arabic status too
    if (arch && (obj as any).archived !== true) out = setField(out, 'archived', true);
    if (!arch && (obj as any).archived && (obj as any).archived !== false) out = setField(out, 'archived', false);
    return out;
  };
  const normIds = <T extends object>(obj: T, keys: string[]): T => {
    let out = obj;
    for (const k of keys) {
      const v = (obj as any)[k];
      if (typeof v === 'string' && v.trim() !== v) out = setField(out, k, v.trim());
    }
    return out;
  };
  const normMoneyFields = <T extends object>(obj: T, keys: string[]): T => {
    let out = obj;
    for (const k of keys) {
      if ((obj as any)[k] !== undefined) out = setField(out, k, recordedMoney((obj as any)[k]));
    }
    return out;
  };
  const normCountFields = <T extends object>(obj: T, keys: string[]): T => {
    let out = obj;
    for (const k of keys) {
      if ((obj as any)[k] !== undefined) out = setField(out, k, recordedCount((obj as any)[k]) || undefined);
    }
    return out;
  };
  const normEntryMap = (map: any): any => {
    if (!map || typeof map !== 'object') return map;
    let out = map;
    for (const [id, entry] of Object.entries(map)) {
      const key = id.trim();
      let normed: any = entry;
      if (entry && typeof entry === 'object') {
        normed = normCopy(entry as object, ['status', 'paymentStatus']);
        normed = normMoneyFields(normed, ['amountPaid', 'amount', 'amountDue', 'discountAmount']);
        normed = normIds(normed, ['studentId']);
      } else if (typeof entry === 'string' && normToken(entry) !== entry) {
        // Attendance maps store the token directly under the id.
        normed = normToken(entry);
      }
      if (key !== id || normed !== entry) {
        if (out === map) out = { ...map };
        if (key !== id) delete out[id];
        out[key] = normed;
      }
    }
    return out;
  };
  const normLesson = (l: Lesson): Lesson => {
    let out: any = normCopy(l, ['status', 'paymentStatus', 'type']);
    out = normFlags(normIds(out, ['id', 'groupId', 'studentId']));
    out = normMoneyFields(out, ['amountDue', 'amountPaid']);
    out = normCountFields(out, ['sessionNumber', 'totalSessionsInPackage']);
    const studentPayments = normEntryMap((l as any).studentPayments);
    const attendance = normEntryMap((l as any).attendance);
    let report = (l as any).report;
    if (report && typeof report === 'object') {
      report = normCopy(report, ['status', 'paymentStatus', 'attendanceStatus']);
      report = normMoneyFields(report, ['amountDue', 'amountPaid']);
      const reportPayments = normEntryMap(report.studentPayments);
      const studentAttendance = normEntryMap(report.studentAttendance);
      if (reportPayments !== report.studentPayments || studentAttendance !== report.studentAttendance) {
        report = { ...report, studentPayments: reportPayments, studentAttendance };
      }
    }
    if (studentPayments !== (l as any).studentPayments
      || attendance !== (l as any).attendance
      || report !== (l as any).report) {
      out = { ...out, studentPayments, attendance, report } as Lesson;
    }
    return out;
  };
  // Shadow the params: downstream lookups read the raw collections.
  students = rows(students).map(s => normCountFields(
    normMoneyFields(normFlags(normIds(
      normCopy(s, ['status', 'paymentPlan', 'paymentDueTiming']), ['id', 'groupId'])),
      ['customBundlePrice', 'pricePerLesson']),
    ['bundleSize', 'startingSessionNumber']));
  const preparedGroups = duePrepared('groups', groups, () => {
    const normalized = rows(groups).map(g => normCountFields(
      normMoneyFields(normFlags(normIds(
        normCopy(g, ['status', 'type', 'paymentCycle', 'paymentModel', 'paymentType', 'billingType', 'paymentPlan']), ['id'])),
        ['monthlyPackagePrice', 'pricePerSession']),
      ['sessionCount']));
    return { normalized, active: normalized.filter(g => isLiveActiveRecord(g)) };
  });
  groups = preparedGroups.normalized;
  const preparedLessons = duePrepared('lessons', lessons, () => {
    const normalized = rows(lessons).map(normLesson);
    return { normalized, active: normalized.filter(l => !isDeletedRecord(l)) };
  });
  lessons = preparedLessons.normalized;
  const preparedPayments = duePrepared('payments', payments, () => {
    const normalized = rows(payments).map(p => {
      let out: any = normFlags(normIds(
        normCopy(p, ['status', 'paymentType']), ['id', 'studentId', 'groupId', 'lessonId']));
      out = normCountFields(out, ['bundleSize']);
      if (Array.isArray(out.lessonIds)
        && out.lessonIds.some((id: any) => typeof id !== 'string' || id.trim() !== id)) {
        out = setField(out, 'lessonIds', out.lessonIds.map((id: any) => trimId(id)).filter(Boolean));
      }
      return out;
    });
    return { normalized };
  });
  payments = preparedPayments.normalized;
  const activeStudents = students.filter(s => isLiveActiveRecord(s));
  const activeGroups = preparedGroups.active;
  const activeLessons = preparedLessons.active;
  // Team13 2026-12-21: corrupt money on a record must never invent or
  // hide debt. A negative amountPaid/discount inflated the due amount
  // ABOVE the recorded gross (600 record, -100 paid, -50 discount →
  // 750 due); Infinity amountDue surfaced as an infinite due, an
  // Infinity amountPaid hid the whole cycle, and a numeric-string
  // amountDue ('600', legacy import) read as 0 and hid it too.
  // Sanitize copies (inputs untouched): recorded numeric strings keep
  // their recorded value, non-finite/negative money reads as 0.
  const saneMoney = recordedMoney;
  const activePayments = duePrepared('activePayments', payments, () => payments.filter(p => !isDeletedRecord(p)).map(p => ({
    ...p,
    amountDue: saneMoney(p.amountDue),
    amountPaid: saneMoney(p.amountPaid),
    discountAmount: saneMoney(p.discountAmount),
    bundleSize: recordedCount(p.bundleSize) || undefined,
    ...((p as any).advanceAmount !== undefined
      ? { advanceAmount: saneMoney((p as any).advanceAmount) } : {}),
  })));

  // Perf 2026-12-22: the per-student derivation below used to filter
  // ALL lessons/payments for every student (current-group lessons,
  // old-group lessons, advance payments, covering records, paid check)
  // and linear-find lessons/groups/students inside those loops. Build
  // the indexes once; every original predicate still rechecks its
  // candidate pool, and pools are restored to original lesson order so
  // side-effect order (settled/non-billable slots) is unchanged.
  // Hang hunt 2026-12-22: indexes are read-only after construction;
  // cache them on the prepared collection identities so the portal
  // per-student pass (same arrays 71x) builds them once.
  const lessonIndexes = duePrepared('lessonIndexes', activeLessons, () => {
    const activeLessonById = new Map<string, Lesson>();
    const lessonByIdAll = new Map<string, Lesson>();
    const groupById = new Map<string, Group>();
    for (const l of activeLessons) if (!activeLessonById.has(l.id)) activeLessonById.set(l.id, l);
    for (const l of lessons) if (!lessonByIdAll.has(l.id)) lessonByIdAll.set(l.id, l);
    for (const g of groups) if (!groupById.has(g.id)) groupById.set(g.id, g);
    const activePaymentsByStudentId = new Map<string, typeof activePayments>();
    for (const p of activePayments) pushBucket(activePaymentsByStudentId, p.studentId, p);
    const activeLessonsByGroupId = new Map<string, Lesson[]>();
    const activeLessonsByStudentId = new Map<string, Lesson[]>();
    const activeLessonsByStudentKey = new Map<string, Lesson[]>();
    const activeLessonsByStudentName = new Map<string, Lesson[]>();
    const grouplessLessonsByStudentName = new Map<string, Lesson[]>();
    const activeLessonOrder = new Map<Lesson, number>();
    activeLessons.forEach((l, idx) => {
      if (!activeLessonOrder.has(l)) activeLessonOrder.set(l, idx);
      if (l.groupId) pushBucket(activeLessonsByGroupId, l.groupId, l);
      if (l.studentId) pushBucket(activeLessonsByStudentId, l.studentId, l);
      if (l.studentName) {
        pushBucket(activeLessonsByStudentName, l.studentName, l);
        if (!l.groupId) pushBucket(grouplessLessonsByStudentName, l.studentName, l);
      }
      // Keys doesLessonIncludeMovedStudent can match on: trimmed
      // studentId plus every per-student map key (trimmed).
      const keys = new Set<string>();
      if (trimId(l.studentId)) keys.add(trimId(l.studentId));
      const maps = [
        l.studentPayments, l.report?.studentPayments, l.report?.studentAttendance,
        l.report?.studentHomeworkDone, l.report?.studentDictationGrade,
        l.report?.studentExamGrade, l.report?.studentNotes,
        l.report?.studentPerformance, l.report?.studentScores, l.attendance,
      ];
      for (const map of maps) {
        if (map && typeof map === 'object') {
          for (const k of Object.keys(map)) if (k.trim()) keys.add(k.trim());
        }
      }
      keys.forEach(k => pushBucket(activeLessonsByStudentKey, k, l));
    });
    const lessonsByIsoDate = new Map<string, typeof activeLessons>();
    for (const l of activeLessons) {
      const iso = normalizeDateToISO(l.date || '');
      if (iso) { const a = lessonsByIsoDate.get(iso); if (a) a.push(l); else lessonsByIsoDate.set(iso, [l]); }
    }
    return { activeLessonById, activeLessonsByGroupId, activeLessonsByStudentId,
      activeLessonsByStudentKey, activeLessonsByStudentName,
      grouplessLessonsByStudentName, activeLessonOrder, lessonsByIsoDate };
  });
  const { activeLessonById, activeLessonsByGroupId, activeLessonsByStudentId,
    activeLessonsByStudentKey, activeLessonsByStudentName,
    grouplessLessonsByStudentName, activeLessonOrder, lessonsByIsoDate } = lessonIndexes;
  const lessonByIdAll = duePrepared('lessonByIdAll', lessons, () => {
    const map = new Map<string, Lesson>();
    for (const l of lessons) if (!map.has(l.id)) map.set(l.id, l);
    return map;
  });
  const groupById = duePrepared('groupById', groups, () => {
    const map = new Map<string, Group>();
    for (const g of groups) if (!map.has(g.id)) map.set(g.id, g);
    return map;
  });
  const studentById = new Map<string, Student>();
  for (const st of students) if (!studentById.has(st.id)) studentById.set(st.id, st);
  const activePaymentsByStudentId = duePrepared('paymentsByStudent', activePayments, () => {
    const map = new Map<string, typeof activePayments>();
    for (const pmt of activePayments) pushBucket(map, pmt.studentId, pmt);
    return map;
  });
  const lessonPool = (buckets: (Lesson[] | undefined)[]): Lesson[] => {
    const seen = new Set<Lesson>();
    const pool: Lesson[] = [];
    for (const bucket of buckets) {
      if (!bucket) continue;
      for (const l of bucket) {
        if (!seen.has(l)) { seen.add(l); pool.push(l); }
      }
    }
    pool.sort((a, b) => (activeLessonOrder.get(a) ?? 0) - (activeLessonOrder.get(b) ?? 0));
    return pool;
  };

  // Map studentId -> Set of paid or exempted lesson IDs for fast lookup
  const studentPaidLessons = new Map<string, Set<string>>();
  // N2 (third-pass 2026-12-07): lessons whose ONLY "paid" evidence is a
  // lesson-level entry must never count as record-paid. A partial record
  // used to stamp its lessons 'paid' at the lesson level, so the
  // standalone-records loop dropped the still-open record as "covered".
  // This set holds only ids covered by a 'paid'/'exempted' payment RECORD.
  const studentPaidByRecordLessons = new Map<string, Set<string>>();
  // Map studentId -> Set of lesson IDs already attached to an existing open/partial PaymentRecord
  const studentBilledPendingLessons = new Map<string, Set<string>>();

  // lessonsByIsoDate: cached with lessonIndexes above.
  activePayments.forEach(p => {
    const ids: string[] = [];
    if (p.lessonIds && p.lessonIds.length > 0) {
      ids.push(...p.lessonIds);
    }
    if (p.lessonId && !ids.includes(p.lessonId)) {
      ids.push(p.lessonId);
    }

    // Only fall back to lessonDates when the payment record has no explicit lessonIds
    if (ids.length === 0 && p.lessonDates && Array.isArray(p.lessonDates)) {
      p.lessonDates.forEach(dStr => {
        if (!dStr || typeof dStr !== 'string') return;
        const dateNormalized = extractLessonLabelIsoDate(dStr);
        if (dateNormalized) {
          const matchedLessons = (lessonsByIsoDate.get(dateNormalized) || []).filter(l =>
            ((p.studentId && (l.studentId === p.studentId || l.studentName === p.studentName)) || (p.groupId && l.groupId === p.groupId))
          );
          matchedLessons.forEach(ml => {
            if (!ids.includes(ml.id)) ids.push(ml.id);
          });
        }
      });
    }

    if ((p.status === 'paid' || p.status === 'exempted' || p.paymentType === 'exemption')) {
      if (ids.length > 0) {
        const stId = p.studentId;
        if (stId) {
          if (!studentPaidLessons.has(stId)) {
            studentPaidLessons.set(stId, new Set<string>());
          }
          ids.forEach(id => studentPaidLessons.get(stId)!.add(id));
          if (!studentPaidByRecordLessons.has(stId)) {
            studentPaidByRecordLessons.set(stId, new Set<string>());
          }
          ids.forEach(id => studentPaidByRecordLessons.get(stId)!.add(id));
        }
      }
    } else if (p.studentId && ids.length > 0) {
      if (!studentBilledPendingLessons.has(p.studentId)) {
        studentBilledPendingLessons.set(p.studentId, new Set<string>());
      }
      ids.filter(id => id && !id.startsWith('virtual_')).forEach(id => {
        studentBilledPendingLessons.get(p.studentId)!.add(id);
      });
    }
  });

  // Paid-on-0 (2026-12-20): a groupless 1-on-1 lesson stamped 'paid'
  // (top-level, report, or per-student entry) with NO money behind it —
  // amountPaid 0/absent everywhere — settles nothing: 0 is never paid.
  // Money evidence is a positive top/report amountPaid or a paid entry
  // carrying a positive amount. An explicit pending/unpaid entry wins
  // over any stale paid stamp. Group lessons keep their existing rule
  // (report-card paid / offline cash may carry no per-lesson amount).
  const entryStatusOf = (e: any): string | undefined => e?.paymentStatus || e?.status;
  const explicitEntryFor = (l: Lesson, sid: string): any =>
    (l.studentPayments as any)?.[sid] ?? (l.report?.studentPayments as any)?.[sid];
  const isGrouplessPaidOnZero = isGrouplessPaidOnZeroLesson;
  const grouplessPaidBlocked = (l: Lesson, sid: string): boolean => {
    if (l.groupId || !sid) return false;
    const explicitStatus = entryStatusOf(explicitEntryFor(l, sid));
    // Explicit pending/unpaid entry wins over a stale paid stamp/entry.
    if (explicitStatus && explicitStatus !== 'paid' && explicitStatus !== 'exempted') return true;
    return isGrouplessPaidOnZero(l, sid);
  };

  // Also collect all lessons that are directly marked as paid or studentPayments paid
  activeLessons.forEach(l => {
    const addPaidLesson = (stId: string) => {
      if (!studentPaidLessons.has(stId)) studentPaidLessons.set(stId, new Set<string>());
      studentPaidLessons.get(stId)!.add(l.id);
    };
    // 1-on-1 private lesson with explicit studentId (strictly when NOT a group lesson)
    if (!l.groupId && (l.paymentStatus === 'paid' || l.report?.paymentStatus === 'paid') && l.studentId
      && !grouplessPaidBlocked(l, l.studentId)) {
      addPaidLesson(l.studentId);
    }
    // Individual student payments on the lesson
    if (l.studentPayments && typeof l.studentPayments === 'object') {
      Object.entries(l.studentPayments).forEach(([stId, sp]: [string, any]) => {
        if ((sp?.paymentStatus === 'paid' || sp?.status === 'paid') && !grouplessPaidBlocked(l, stId)) {
          addPaidLesson(stId);
        }
      });
    }
    // Individual student payments in the lesson report
    if (l.report?.studentPayments && typeof l.report.studentPayments === 'object') {
      Object.entries(l.report.studentPayments).forEach(([stId, sp]: [string, any]) => {
        if ((sp?.paymentStatus === 'paid' || sp?.status === 'paid') && !grouplessPaidBlocked(l, stId)) {
          addPaidLesson(stId);
        }
      });
    }
  });

  // H8 (2026-12-06): a record with no usable amountDue is 0 — never
  // re-price it to the current group/cycle price. Missing prices are 0
  // (durable rule); the old fallback made a "fee not set" pending record
  // appear due for the full bundle price in Finance, the due banner and
  // the dispatch queue.
  const getNetPaymentRecordBalance = (p: PaymentRecord): number => {
    const gross = recordedMoney(p.amountDue);
    const paid = recordedPaidMoney(p.amountPaid);
    const discount = recordedPaidMoney(p.discountAmount);
    return Math.max(0, Math.round((gross - paid - discount) * 100) / 100);
  };

  // Report-card paid / offline auto-paid (2026-12-09): an open record whose
  // lessons are ALL effectively paid for its student is settled, even when
  // the record itself was never flipped to 'paid' (the report save created
  // it pending while the card showed Bezahlt). N2 guard preserved: a
  // partial record whose lessons merely carry paid stamps still surfaces
  // unless the paid evidence (or the offline rule) covers the net balance.
  const isOpenRecordSettledByLessons = (p: PaymentRecord): boolean => {
    if (!p.studentId) return false;
    const ids = [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]
      .filter(id => id && !id.startsWith('virtual_'));
    if (ids.length === 0) return false;
    const net = getNetPaymentRecordBalance(p);
    if (net <= 0) return true;
    let paidEvidence = 0;
    for (const id of ids) {
      const l = activeLessonById.get(id);
      if (!l || l.status !== 'completed') return false;
      const att = l.report?.studentAttendance?.[p.studentId] || l.report?.attendanceStatus || 'present';
      if (att === 'absent') return false;
      const grpForLesson = groupById.get(l.groupId || p.groupId);
      // Paid-on-0: a groupless paid stamp with no money (even offline)
      // never settles the record — 0 is never paid.
      if (isGrouplessPaidOnZero(l, p.studentId)) return false;
      if (!isLessonEffectivelyPaidForStudent(l, p.studentId, {
        group: grpForLesson,
        hasPrice: recordedMoney(p.amountDue) > 0 || recordedMoney(l.amountDue) > 0,
      })) return false;
      if (isEffectivelyOfflineLesson(l, grpForLesson)) {
        // Cash collected on the spot settles this lesson's share of the
        // record: its slice of the gross, or the whole net for 1 lesson.
        paidEvidence += ids.length === 1 ? net : recordedMoney(p.amountDue) / Math.max(1, recordedCount(p.bundleSize) || ids.length);
      } else {
        const entry: any = l.studentPayments?.[p.studentId] || l.report?.studentPayments?.[p.studentId];
        const entryAmount = recordedMoney(entry?.amountPaid) || recordedMoney(entry?.amount);
        paidEvidence += entryAmount > 0
          ? entryAmount
          : (ids.length === 1 ? (recordedMoney(l.amountPaid) || recordedMoney(l.report?.amountPaid)) : 0);
      }
    }
    return paidEvidence + 0.005 >= net;
  };

  // P2-18 (review 2026-12-15): a pending record partially overlapping
  // lessons already counted (a derived cycle, a paid/exempted record,
  // or an earlier standalone record for the SAME student) contributes
  // only the share of its net for the lessons not already counted —
  // the old all-or-nothing drop double-counted the overlapping share.
  // Same lesson ID under a different student is not overlap (covered
  // sets are per-student). No real lesson IDs = no overlap evidence,
  // count in full. Emitted lessonIds are the fresh ones only, so
  // downstream aggregations never prorate the same share twice.
  // Review 2026-12-16 (13th) P7: a record whose every real lesson is
  // cancelled (or deleted) bills nothing — a cancelled lesson frees
  // its number and is never payable. Unknown ids (pruned history) do
  // not count as cancelled evidence.
  const allRecordLessonsCancelled = (rawIds: string[]): boolean => {
    const uniqueIds = [...new Set((rawIds || []).filter(id => id && !id.startsWith('virtual_')))];
    if (uniqueIds.length === 0) return false;
    return uniqueIds.every(id => {
      const l = activeLessonById.get(id) || lessonByIdAll.get(id);
      return Boolean(l && (isDeletedRecord(l) || normToken(l.status) === 'cancelled'));
    });
  };

  // B2: a known cancelled/deleted lesson on a record bills nothing —
  // partially-cancelled records prorate to their real lessons only
  // (all-cancelled already returned above). Unknown ids are not
  // cancelled evidence (pruned history keeps its share).
  const isRecordLessonCancelledOrDeleted = (id: string): boolean => {
    const l = activeLessonById.get(id) || lessonByIdAll.get(id);
    return Boolean(l && (isDeletedRecord(l) || normToken(l.status) === 'cancelled'));
  };

  const freshLessonShare = (
    net: number,
    rawIds: string[],
    covered: Set<string> | undefined
  ): { amount: number; freshIds: string[]; uniqueIds: string[] } => {
    const uniqueIds = [...new Set((rawIds || []).filter(id => id && !id.startsWith('virtual_')))];
    if (uniqueIds.length === 0) return { amount: net, freshIds: [], uniqueIds };
    const freshIds = covered ? uniqueIds.filter(id => !covered.has(id)) : uniqueIds;
    return {
      amount: Math.round((net * freshIds.length / uniqueIds.length) * 100) / 100,
      freshIds,
      uniqueIds
    };
  };

  // Memoized chronological cycle resolutions (the resolver re-sorts
  // its scope on every call) for deriving missing session numbers.
  const cycleResolutionCache = new Map<string, LessonCycleResolution>();

  activeStudents.forEach(st => {
    const grp = activeGroups.find(g => g.id === st.groupId || (st.groupId && g.name && g.name.trim().toLowerCase() === st.groupId.trim().toLowerCase()) || (g.name && st.groupId && st.groupId.trim().toLowerCase().includes(g.name.trim().toLowerCase())))
      || groups.find(g => g.id === st.groupId || (st.groupId && g.name && g.name.trim().toLowerCase() === st.groupId.trim().toLowerCase()));
    const { cycleLength, amountDue } = getStudentCyclePricing(st, grp);
    // R1-4: a paid bundle record settles its WHOLE cycle — expand the paid
    // set before the unpaid filter below reads it, or a settled cycle's
    // later lessons look unpaid and the cycle looks due again.
    const paidIds = expandPaidLessonIdsToCycles({
      student: st,
      group: grp,
      lessons: activeLessons,
      payments: activePayments,
      paidLessonIds: studentPaidLessons.get(st.id) || new Set<string>()
    });

    // Review 15 #1: a future-dated lesson already marked completed has
    // not happened yet — it must not complete a cycle or bill anyone
    // today (portal charged it; Finance due list did too).
    const todayIsoForBilling = formatLocalDate();
    const isFutureDatedLesson = (l: Lesson): boolean => {
      const iso = normalizeDateToISO(l.date || '');
      return Boolean(iso) && iso > todayIsoForBilling;
    };

    // FIX165 (team29 P1): settled completed lessons (paid / exempted /
    // effectively paid / advance-covered) keep their SLOT in the cycle
    // chunking below. Dropping them made a paid existing-only half
    // vanish, the virtual fill padded the chunk back to full size,
    // and the completed cycle re-billed the FULL price for the
    // unsettled half (and misaligned every later chunk).
    const settledCompletedLessons: Lesson[] = [];
    // Real-scenario 2026-12-22: absent and pre-join lessons keep a
    // NON-BILLABLE slot in the cycle (like settled slots, never
    // listed/billed). Dropping them made the virtual fill pad the
    // chunk with unsettled virtual slots, so at cycle completion a
    // late joiner (sessions 3-4 of 4) or a student absent once was
    // billed the FULL package (600) — then the same debt dropped to
    // its prorated share (300/450) once the next cycle started. An
    // absent LAST session likewise never completed the cycle.
    const nonBillableSlotLessons: { l: Lesson; kind: 'absent' | 'prejoin' }[] = [];
    // Collect all completed attended lessons for this student in their CURRENT group (or 1-on-1) that have NOT been paid or exempted
    const rawCompletedLessons = lessonPool([
      grp ? activeLessonsByGroupId.get(grp.id) : undefined,
      st.groupId ? activeLessonsByGroupId.get(st.groupId) : undefined,
      activeLessonsByStudentId.get(st.id),
      grouplessLessonsByStudentName.get(st.name),
    ]).filter(l => {
      if (l.status !== 'completed') return false;
      if (isFutureDatedLesson(l)) return false;
      const matchesGroup = grp ? l.groupId === grp.id : (Boolean(st.groupId) && l.groupId === st.groupId);
      const matchesStudent = !l.groupId && (l.studentId ? l.studentId === st.id : (!!l.studentName && l.studentName === st.name));
      const matchesStudentInCurrentGroup = matchesGroup || matchesStudent || (Boolean(l.studentId && l.studentId === st.id) && (!l.groupId || l.groupId === (grp?.id || st.groupId)));
      if (!matchesStudentInCurrentGroup) return false;

      // X-P1-5: a group lesson completed before the student joined the group
      // is not theirs — never billed, never counted as attended. (Old-group
      // lessons are bounded the same way via doesLessonIncludeMovedStudent.)
      if (isLessonBeforeStudentJoinedGroup(l, st, grp?.id || st.groupId)) {
        nonBillableSlotLessons.push({ l, kind: 'prejoin' });
        return false;
      }

      const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || 'present';
      if (att === 'absent') {
        nonBillableSlotLessons.push({ l, kind: 'absent' });
        return false;
      }

      if (l.paymentStatus === 'exempted'
        && isLessonEffectivelyPaidForStudent(l, st.id, { group: grp, hasPrice: amountDue > 0 })) {
        // Settled slot only when the effective rule agrees. B2: an
        // explicit pending entry beats a stale top-level exempted —
        // that lesson is BILLABLE (singles/report parity), it must
        // not vanish from the cycle entirely.
        settledCompletedLessons.push(l);
        return false;
      }
      if (paidIds.has(l.id)) { settledCompletedLessons.push(l); return false; }

      // Offline auto-paid + report-card paid (2026-12-09): the effective
      // per-student rule decides, not only explicit paid entries — an
      // offline lesson with no entry, or a group lesson whose report was
      // saved paid at top level, is settled and never due. An explicit
      // pending entry (Abdo marked unpaid) still counts as due.
      // Paid-on-0 exception: a groupless paid stamp with no money
      // behind it stays billable (0 is never paid).
      if (!isGrouplessPaidOnZero(l, st.id)
        && isLessonEffectivelyPaidForStudent(l, st.id, { group: grp, hasPrice: amountDue > 0 })) {
        settledCompletedLessons.push(l);
        return false;
      }

      return true;
    });

    // P19: Collect completed attended unpaid lessons from OLD groups after a student move!
    const currentGroupId = grp?.id || st.groupId || '';
    const billedPendingSet = studentBilledPendingLessons.get(st.id) || new Set<string>();
    const rawOldGroupCompletedLessons = lessonPool([
      activeLessonsByStudentKey.get(trimId(st.id)),
      activeLessonsByStudentName.get(st.name),
      ...((Array.isArray(st.groupHistory) ? st.groupHistory : [])
        .map(h => h ? activeLessonsByGroupId.get(trimId(h.groupId)) : undefined)),
      ...((Array.isArray(st.previousGroupIds) ? st.previousGroupIds : [])
        .map(gid => activeLessonsByGroupId.get(trimId(gid)))),
      st.archivedGroupId ? activeLessonsByGroupId.get(trimId(st.archivedGroupId)) : undefined,
    ]).filter(l => {
      if (l.status !== 'completed') return false;
      if (isFutureDatedLesson(l)) return false; // #1: not happened yet
      // B2: no blanket exempted drop — the effective check below
      // excludes a real exemption and keeps an explicit-unpaid
      // lesson whose top-level exempted stamp is stale.
      if (!l.groupId || l.groupId === currentGroupId) return false;
      if (paidIds.has(l.id) || billedPendingSet.has(l.id)) return false;

      if (!doesLessonIncludeMovedStudent(l, st)) return false;

      const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || 'present';
      if (att === 'absent') return false;

      const oldGrpForLesson = groupById.get(l.groupId);
      if (isLessonEffectivelyPaidForStudent(l, st.id, {
        group: oldGrpForLesson,
        hasPrice: recordedMoney(l.amountDue) > 0 || getStudentCyclePricing(st, oldGrpForLesson).amountDue > 0,
      })) return false;

      return true;
    });

    // Group old-group lessons by their historical groupId so each old group is priced strictly by its historical recorded price
    if (rawOldGroupCompletedLessons.length > 0) {
      const oldLessonsByGroup = new Map<string, Lesson[]>();
      const seenOldIds = new Set<string>();
      rawOldGroupCompletedLessons
        .slice()
        .sort(compareLessonsChronologically)
        .forEach(l => {
          if (!l.id || seenOldIds.has(l.id)) return;
          seenOldIds.add(l.id);
          const gKey = l.groupId;
          if (!oldLessonsByGroup.has(gKey)) oldLessonsByGroup.set(gKey, []);
          oldLessonsByGroup.get(gKey)!.push(l);
        });

      oldLessonsByGroup.forEach((oldLessons, oldGrpId) => {
        const oldGrp = groups.find(g => g.id === oldGrpId || (g.name && lGroupMatches(g.name, oldGrpId)));
        let totalHistoricalDue = 0;
        let hasUnresolvedFee = false;
        const unresolvedReasons: string[] = [];

        oldLessons.forEach(ol => {
          const resolved = resolveHistoricalLessonFeeForStudent(ol, st, oldGrp);
          if (resolved.fee === null) {
            hasUnresolvedFee = true;
            const reason = resolved.reason || `سعر الحصة التاريخي غير معروف للحصة ${ol.id}`;
            unresolvedReasons.push(reason);
            unresolvedDebts.push({
              lessonId: ol.id,
              lessonDate: ol.date,
              studentId: st.id,
              studentName: st.name,
              groupId: oldGrpId,
              groupName: oldGrp?.name || ol.groupName || oldGrpId,
              reason
            });
          } else {
            totalHistoricalDue += resolved.fee;
          }
        });

        const oldCycleLen = oldLessons.length;
        const lessonDates = oldLessons.map((ol, idx) => `${formatDateDisplay(ol.date)} (Session ${ol.sessionNumber || (idx + 1)}/${ol.totalSessionsInPackage || oldGrp?.sessionCount || oldCycleLen})`);
        const lessonIds = oldLessons.map(ol => ol.id);

        list.push({
          id: `due_hist_${st.id}_${oldGrpId}_${oldLessons[0].id}`,
          studentId: st.id,
          studentName: st.name,
          groupId: oldGrpId,
          groupName: oldGrp?.name || oldLessons[0].groupName || 'Gruppe',
          cycleLength: oldCycleLen,
          amountDue: Math.round(totalHistoricalDue * 100) / 100,
          originalAmountDue: Math.round(totalHistoricalDue * 100) / 100,
          lessonDates,
          lessonIds,
          completedLessonDates: [...lessonDates],
          status: 'due',
          parentPhone: resolveStudentWhatsAppContact(st).contact || '',
          needsPricingReview: hasUnresolvedFee,
          pricingReviewReason: hasUnresolvedFee ? unresolvedReasons.join(' | ') : undefined
        });
      });
    }

    // P9: Key completed lessons strictly by lesson ID so two lessons on the same day with the same sessionNumber are both counted
    const stCompletedLessons: Lesson[] = [];
    const seenLessonIds = new Set<string>();
    rawCompletedLessons.forEach(l => {
      if (!l.id) return;
      if (!seenLessonIds.has(l.id)) {
        seenLessonIds.add(l.id);
        stCompletedLessons.push(l);
      }
    });

    // P10: Order completed lessons chronologically using date, normalized time, and ID tiebreakers
    stCompletedLessons.sort(compareLessonsChronologically);

    // Handle advance prepaid lessons (strictly advance credit records, NEVER settled debt records).
    // Tenth review P2: credit is per-record, never pooled — each advance
    // covers only lessons on/after ITS purchase date and in ITS group
    // (a solo lesson may consume group credit; another named group may
    // not). Pooling by the earliest purchase let a later advance waive
    // lessons completed before it was bought, and an old-group advance
    // waive current-group lessons.
    const advancePayments = (activePaymentsByStudentId.get(st.id) || []).filter(p =>
      isAdvanceCreditPaymentRecord(p)
    );
    interface AdvanceBucket { capacity: number; startIso: string; created: string; groupId: string }
    // B2: a linked lesson ID consumes ONE credit — duplicates within
    // a record or across advance records (badge P2-13 parity) must
    // not shrink capacity again. Earliest purchase claims it first.
    const seenAdvanceLinkedIds = new Set<string>();
    const advanceBuckets: AdvanceBucket[] = advancePayments
      .slice()
      .sort((a, b) =>
        (normalizeDateToISO(a.paidDate || a.createdAt || '') || '9999-99-99')
          .localeCompare(normalizeDateToISO(b.paidDate || b.createdAt || '') || '9999-99-99')
        || String(a.createdAt || a.paidDate || '').localeCompare(String(b.createdAt || b.paidDate || '')))
      .map(p => {
        let linkedHere = 0;
        (p.lessonIds || []).forEach(id => {
          if (!id || id.startsWith('virtual_') || seenAdvanceLinkedIds.has(id)) return;
          seenAdvanceLinkedIds.add(id);
          linkedHere += 1;
        });
        return {
        // Review 2026-12-16 P6 (heal): an advance taken while no price
        // was recorded was minted bundleSize:0 and discounted nothing
        // forever. Once a price exists, its cash buys whole lessons at
        // that price — derive the capacity instead of stranding it.
        capacity: Math.max(0, advanceCreditCapacity(p, { amountDue, cycleLength }) - linkedHere),
        startIso: normalizeDateToISO(p.paidDate || p.createdAt || '') || '9999-99-99',
        created: p.createdAt || p.paidDate || '',
        groupId: trimId(p.groupId)
        };
      })
      .filter(b => b.capacity > 0);
    const bucketCovers = (b: AdvanceBucket, lesson: Lesson, coveringCreated?: string): boolean => {
      if (b.capacity <= 0) return false;
      const lessonIso = normalizeDateToISO(lesson.date || '') || '';
      if (!lessonIso || lessonIso < b.startIso) return false;
      if (b.groupId && lesson.groupId && b.groupId !== lesson.groupId) return false;
      if (coveringCreated !== undefined && b.created && coveringCreated < b.created) return false;
      return true;
    };

    // N11 (third-pass 2026-12-07): credit already consumed by legacy
    // waived-then-paid lessons — lessons paid through another record after
    // the advance was bought, never linked onto the advance record. A
    // lesson does NOT consume credit when the record that paid it was
    // created before the advance (billed before the credit existed), or
    // when it was exempted.
    {
      const paidByRecord = studentPaidLessons.get(st.id) || new Set<string>();
      const advanceLinkedIds = new Set<string>();
      advancePayments.forEach(p => (p.lessonIds || []).forEach(id => { if (id && !id.startsWith('virtual_')) advanceLinkedIds.add(id); }));
      const legacyLessons = [...paidByRecord]
        .filter(id => !advanceLinkedIds.has(id))
        .map(id => activeLessonById.get(id))
        .filter((l): l is Lesson => !!l && l.status === 'completed' && l.paymentStatus !== 'exempted')
        .sort(compareLessonsChronologically);
      for (const lesson of legacyLessons) {
        const covering = (activePaymentsByStudentId.get(st.id) || []).find(p =>
          p && !isDeletedRecord(p) && normToken(p.status) === 'paid' &&
          p.paymentType !== 'advance_payment' && p.paymentType !== 'exemption' &&
          ((p.lessonIds || []).includes(lesson.id) || p.lessonId === lesson.id)
        );
        if (!covering) {
          const exemptCover = (activePaymentsByStudentId.get(st.id) || []).find(p =>
            p && !isDeletedRecord(p) &&
            (normToken(p.status) === 'exempted' || normToken(p.paymentType) === 'exemption') &&
            ((p.lessonIds || []).includes(lesson.id) || p.lessonId === lesson.id)
          );
          if (exemptCover) continue;
          const entry: any = lesson.studentPayments?.[st.id] || lesson.report?.studentPayments?.[st.id];
          if (entry?.paymentStatus === 'exempted' || entry?.status === 'exempted') continue;
        }
        const bucket = advanceBuckets.find(b => bucketCovers(b, lesson, covering ? (covering.createdAt || covering.paidDate || '') : undefined));
        if (bucket) bucket.capacity--;
      }
    }

    const billableCompletedLessons: Lesson[] = [];
    for (const l of stCompletedLessons) {
      const bucket = advanceBuckets.find(b => bucketCovers(b, l));
      // FIX165: advance-covered lessons are settled slots too.
      if (bucket) { bucket.capacity--; settledCompletedLessons.push(l); continue; }
      billableCompletedLessons.push(l);
    }
    const unlinkedAdvanceLessons = advanceBuckets.reduce((sum, b) => sum + b.capacity, 0);

    // Determine if we need to apply starting session number offset
    // Offset is applied ONLY for the first cycle if startingSessionNumber > 1, cycleLength > 1, and student has no paid payments
    // Tenth review P1-5: only a paid BILLING record for THIS group
    // ends first-cycle prorating — an advance, a private-lesson or an
    // old-group payment must not zero the virtual offset and bill the
    // full package for a mid-package start.
    const prorateGroupId = grp?.id || st.groupId || '';
    const hasPaidPayments = (activePaymentsByStudentId.get(st.id) || []).some(p =>
      p.status === 'paid' &&
      p.paymentType !== 'advance_payment' && p.paymentType !== 'exemption' &&
      recordedMoney(p.amountPaid) > 0 &&
      (prorateGroupId ? p.groupId === prorateGroupId : !p.groupId)
    );
    // Team13: a corrupt startingSessionNumber (fractional, or beyond
    // the cycle) prorated/split the first cycle wrongly (start 5 of 4
    // billed two separate 150 dues with duplicate labels). Only a
    // whole session inside the cycle is a real mid-package start.
    const startSessRaw = recordedCount((grp as any)?.startingSessionNumber);
    const startSess = startSessRaw >= 1 && startSessRaw <= Math.max(1, cycleLength)
      ? startSessRaw : 1;
    const virtualOffset = !hasPaidPayments && startSess > 1 && cycleLength > 1
      ? Math.min(startSess - 1, cycleLength - 1)
      : 0;

    interface ProcessedLesson {
      id: string;
      dateLabel: string;
      isVirtual: boolean;
      /** FIX165: a real settled lesson holding its cycle slot —
       * never billed, never listed in the due notice. */
      isSettled?: boolean;
      /** Real-scenario 2026-12-22: absent / pre-join slot — holds its
       * cycle position, never billed or listed. 'prejoin' also
       * prorates an upfront package (never the student's lesson);
       * 'absent' prorates on_completion only (upfront bought the
       * slot), matching the established after-next-cycle amount. */
      nonBillableKind?: 'absent' | 'prejoin';
      /** Normalized session number inside its cycle (1..cycleLength):
       * the explicit stored number, or one derived below for legacy
       * lessons that lack it. Used to segment history at real cycle
       * boundaries: settled lessons from a finished package must not
       * fill the current package's chunk and bill it mid-cycle
       * (Omar 2026-12-19). */
      sessionNum?: number;
      /** True when sessionNum was DERIVED (legacy unnumbered lesson),
       * not stored — feeds the sparse-unnumbered guard below. */
      derivedSessionNum?: boolean;
    }

    const processedLessons: ProcessedLesson[] = [];
    const latestLessonDate = billableCompletedLessons[billableCompletedLessons.length - 1]?.date || formatLocalDate();
    const earliestBillableDate = billableCompletedLessons[0]?.date || latestLessonDate;
    const maxCompletedSessionNum = Math.max(0, ...billableCompletedLessons.map(l => l.sessionNumber || 0));
    const anchorSessionNum = maxCompletedSessionNum > 0 ? maxCompletedSessionNum : cycleLength;

    // Review 2026-12-14 (#2): a virtual slot may borrow a real lesson's
    // DATE only — never its id, and never as a billable "actual" lesson.
    // The old match had no status/date/cycle bound: a scheduled,
    // cancelled or absent lesson, or next cycle's session with the same
    // number, lent its id to this cycle, counted as actual (killing the
    // first-cycle prorate), and duplicated the real lesson in the chunk.
    // A date donor must be a completed, attended, non-exempt lesson in
    // this student's scope, not pre-join, not already billable/paid in
    // this computation, and dated inside this cycle's window
    // (on/before the latest billable lesson; first-cycle virtual slots
    // strictly before the first real lesson).
    const billableLessonIds = new Set(billableCompletedLessons.map(l => l.id));
    const findVirtualSlotDate = (sessionNum: number, beforeIso: string | null): string | null => {
      const latestIso = normalizeDateToISO(latestLessonDate) || '';
      const matched = (activeLessons || []).find(l => {
        if (!l || isDeletedRecord(l) || normToken(l.status) !== 'completed') return false;
        if (l.sessionNumber !== sessionNum) return false;
        const inScope = grp?.id || st.groupId
          ? l.groupId === (grp?.id || st.groupId)
          : (!l.groupId && l.studentId === st.id);
        if (!inScope) return false;
        if (billableLessonIds.has(l.id) || paidIds.has(l.id)) return false;
        if (l.paymentStatus === 'exempted') return false;
        const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || 'present';
        if (att === 'absent') return false;
        // X-P1-5: a pre-join lesson must not lend its date to this cycle
        if (isLessonBeforeStudentJoinedGroup(l, st, grp?.id || st.groupId)) return false;
        const lessonIso = normalizeDateToISO(l.date || '') || '';
        if (!lessonIso || (latestIso && lessonIso > latestIso)) return false;
        if (beforeIso && lessonIso >= beforeIso) return false;
        return true;
      });
      return matched?.date || null;
    };

    // Add virtual lessons with estimated past dates
    for (let i = 1; i <= virtualOffset; i++) {
      const donorDate = findVirtualSlotDate(i, normalizeDateToISO(earliestBillableDate) || null);
      const pastDate = donorDate || calculateEstimatedPastDate(latestLessonDate, i, anchorSessionNum, grp?.scheduleDays, st.scheduleRecurrence || grp?.scheduleRecurrence);
      const dLabel = `${formatDateDisplay(pastDate)} (Session ${i}/${cycleLength})`;
      processedLessons.push({
        id: `virtual_${st.id}_sess_${i}`,
        dateLabel: dLabel,
        isVirtual: true,
        sessionNum: cycleLength > 0 ? ((i - 1) % cycleLength) + 1 : i
      });
    }

    // A non-billable lesson from before a mid-package start duplicates
    // a virtual slot above (absent session 2 with a 3/4 start): keeping
    // both pushed session 4 into its own chunk — two 300 dues for one
    // 600 prorated cycle (reviewFixA). Drop up to virtualOffset such
    // slots dated before the first billable lesson; absent/pre-join
    // slots inside the student's own range, and all of them when there
    // is no virtual offset, still hold their position (2026-12-22).
    let virtualDuplicatesLeft = virtualOffset;
    const earliestBillableIso = normalizeDateToISO(earliestBillableDate) || '';
    const nonBillableSlots = nonBillableSlotLessons.filter(({ l }) => {
      if (virtualDuplicatesLeft <= 0 || billableCompletedLessons.length === 0) return true;
      const iso = normalizeDateToISO(l.date || '') || '';
      const sess = l.sessionNumber && l.sessionNumber >= 1 && cycleLength > 0
        ? ((l.sessionNumber - 1) % cycleLength) + 1
        : undefined;
      const beforeStart = Boolean(iso && earliestBillableIso
        && (iso < earliestBillableIso || (iso === earliestBillableIso && sess !== undefined)));
      if (beforeStart && (sess === undefined || sess <= virtualOffset)) {
        virtualDuplicatesLeft -= 1;
        return false;
      }
      return true;
    });

    // Add actual completed lessons, billable and settled interleaved
    // chronologically so chunks align on cycle boundaries (FIX165).
    // Per-lesson pricing needs no slots — settled lessons stay out.
    const settledIdsForSlots = new Set<string>();
    const slotLessons: { l: Lesson; settled: boolean; nonBillableKind?: 'absent' | 'prejoin' }[] = cycleLength > 1
      ? [
          ...billableCompletedLessons.map(l => ({ l, settled: false })),
          ...settledCompletedLessons
            .filter(l => l.id && !settledIdsForSlots.has(l.id) && settledIdsForSlots.add(l.id))
            .map(l => ({ l, settled: true })),
          ...nonBillableSlots
            .filter(({ l }) => l.id && !settledIdsForSlots.has(l.id) && settledIdsForSlots.add(l.id))
            .map(({ l, kind }) => ({ l, settled: false, nonBillableKind: kind })),
        ].sort((a, b) => compareLessonsChronologically(a.l, b.l))
      : billableCompletedLessons.map(l => ({ l, settled: false }));
    slotLessons.forEach(({ l, settled, nonBillableKind }) => {
      processedLessons.push({
        id: l.id,
        dateLabel: `${formatDateDisplay(l.date)} (Session ${l.sessionNumber || 1}/${cycleLength})`,
        isVirtual: settled || Boolean(nonBillableKind),
        isSettled: settled,
        nonBillableKind,
        sessionNum: l.sessionNumber && l.sessionNumber >= 1 && cycleLength > 0
          ? ((l.sessionNumber - 1) % cycleLength) + 1
          : undefined
      });
    });

    // Derive missing session numbers before segmentation (2026-12-20):
    // legacy lessons without a stored sessionNumber made the Omar
    // straddle return — settled lessons from the finished package
    // filled the current package's chunk (no explicit reset to 1 to
    // split on) and billed it mid-cycle under on_completion, whenever
    // EITHER side was unnumbered. Derivation, in evidence order:
    //  1. Propagate from the nearest EXPLICIT number by chronological
    //     sequence distance (resolveLessonCycleNumber's sequenceIndex
    //     over the full lesson list, as the portal resolves it — the
    //     gap counts absent/scheduled scope lessons between the two,
    //     so an absent session 1 does not shift the rest).
    //  2. With no explicit anchor at all, the resolver's own number
    //     (sequence + starting offset when its cycle length differs
    //     from the pricing bundle — bundleSize != sessionCount stays
    //     the known pricing partial, segmentation follows the bundle).
    // An existing-only half-paid cycle (settled 1-2, unpaid 3-4) keeps
    // its numbers and still bills; only a real reset splits.
    //
    // Sparse-unnumbered guard (Review22 partial, 2026-12-21): when NO
    // lesson carries an explicit number, there is no starting/anchor
    // evidence, and the scope sequence is contiguous from zero (no
    // absent/scheduled history proving position), derivation simply
    // numbers the visible lessons 1..N. A settled+unpaid chunk then
    // is genuinely ambiguous: settled 3-4 + new-cycle 1-2 (nothing
    // due yet under on_completion) is indistinguishable from a
    // half-paid 1-4 (300 due). Pricing that either way is Abdo's
    // decision, not ours — so such a chunk is flagged
    // needsPricingReview (existing mechanism: shown with its reason,
    // never payable/bulk-paid/SMS-matched/parent-noticed) until the
    // lessons get real session numbers. Amount math is unchanged.
    let sparseUnnumberedAmbiguous = false;
    if (cycleLength > 1 && processedLessons.some(pl => pl.sessionNum === undefined)) {
      const lessonById = new Map(slotLessons.map(({ l }) => [l.id, l]));
      const resolutionOf = (pl: ProcessedLesson): LessonCycleResolution | undefined => {
        const l = lessonById.get(pl.id);
        if (!l) return undefined;
        const key = `${st.id}|${grp?.id || ''}|${l.id}`;
        let res = cycleResolutionCache.get(key);
        if (!res) {
          res = resolveLessonCycleNumber(l, activeLessons, { group: grp, student: st });
          cycleResolutionCache.set(key, res);
        }
        return res;
      };
      const resolutions = processedLessons.map(pl => resolutionOf(pl));
      // Virtual slots have no resolver sequence — place them directly
      // before the first real lesson so anchor distances share one scale.
      const firstResolvedIdx = resolutions.findIndex(r => r !== undefined);
      const seqOf = (idx: number): number => resolutions[idx]?.sequenceIndex
        ?? (firstResolvedIdx >= 0
          ? resolutions[firstResolvedIdx]!.sequenceIndex - (firstResolvedIdx - idx)
          : idx);
      const anchorIdxs = processedLessons
        .map((pl, idx) => (pl.sessionNum !== undefined ? idx : -1))
        .filter(idx => idx >= 0);
      const realResolutions = resolutions.filter(
        (r): r is LessonCycleResolution => r !== undefined);
      const sequenceContiguousFromZero = realResolutions.length > 0
        && realResolutions.every((r, i) => r.sequenceIndex === i);
      sparseUnnumberedAmbiguous = anchorIdxs.length === 0
        && startSess <= 1
        && !(grp as any)?.cycleAnchorSessionNumber
        && sequenceContiguousFromZero;
      const wrap = (n: number): number => ((n % cycleLength) + cycleLength) % cycleLength + 1;
      processedLessons.forEach((pl, idx) => {
        if (pl.sessionNum !== undefined) return;
        let derived: number;
        if (anchorIdxs.length > 0) {
          const anchorIdx = anchorIdxs.reduce((best, cand) =>
            Math.abs(seqOf(idx) - seqOf(cand)) < Math.abs(seqOf(idx) - seqOf(best)) ? cand : best);
          derived = wrap(processedLessons[anchorIdx].sessionNum! - 1 + (seqOf(idx) - seqOf(anchorIdx)));
        } else if (resolutions[idx]) {
          const res = resolutions[idx]!;
          derived = res.totalCycleSessions === cycleLength
            ? wrap(res.sessionNumber - 1)
            : wrap(startSess - 1 + res.sequenceIndex);
        } else {
          derived = wrap(virtualOffset + idx);
        }
        pl.sessionNum = derived;
        pl.derivedSessionNum = true;
        pl.dateLabel = pl.dateLabel.replace(/Session \d+\//, `Session ${derived}/`);
      });
    }

    // A billable lesson whose DERIVED number ends the cycle counts for
    // the virtual-fill below exactly like an explicit one.
    const derivedBillableMaxSessionNum = Math.max(0, ...processedLessons
      .filter(pl => !pl.isVirtual && !pl.isSettled)
      .map(pl => pl.sessionNum || 0));
    const effectiveMaxCompletedSessionNum = Math.max(maxCompletedSessionNum, derivedBillableMaxSessionNum);

    // Check if any billable completed lesson has reached the cycle limit or cycle boundary (e.g. session 8 of 8)
    const reachedCycleBySessionNum = effectiveMaxCompletedSessionNum > 0 && cycleLength > 1 && (effectiveMaxCompletedSessionNum >= cycleLength || effectiveMaxCompletedSessionNum % cycleLength === 0);

    // If reachedCycleBySessionNum is true but processedLessons.length < cycleLength (e.g. teacher completed session 8 directly)
    if (reachedCycleBySessionNum && processedLessons.length < cycleLength) {
      const existingSessionNums = new Set<number>();
      processedLessons.forEach(pl => {
        const match = pl.dateLabel.match(/Session (\d+)\//);
        if (match) existingSessionNums.add(parseInt(match[1], 10));
      });
      const cycleStart = Math.floor((effectiveMaxCompletedSessionNum - 1) / cycleLength) * cycleLength + 1;
      const cycleEnd = cycleStart + cycleLength - 1;
      for (let s = cycleStart; s <= cycleEnd; s++) {
        if (!existingSessionNums.has(s)) {
          // #2: same bounded date-only donor rule as the virtual slots
          // above — a future/cancelled/absent/next-cycle lesson with
          // this session number must not enter this cycle as actual.
          const donorDate = findVirtualSlotDate(s, null);
          const pastDate = donorDate || calculateEstimatedPastDate(latestLessonDate, s, anchorSessionNum, grp?.scheduleDays, st.scheduleRecurrence || grp?.scheduleRecurrence);
          const dLabel = `${formatDateDisplay(pastDate)} (Session ${s}/${cycleLength})`;
          processedLessons.push({
            id: `virtual_${st.id}_sess_${s}`,
            dateLabel: dLabel,
            isVirtual: true,
            sessionNum: ((s - 1) % cycleLength) + 1
          });
        }
      }
      processedLessons.sort((a, b) => {
        const na = parseInt(a.dateLabel.match(/Session (\d+)\//)?.[1] || '0', 10);
        const nb = parseInt(b.dateLabel.match(/Session (\d+)\//)?.[1] || '0', 10);
        return na - nb;
      });
    }

    // Collect ALL open/unpaid/partial payment records for this student in their current group (excluding exempted or paid or fully covered)
    const openUnpaidRecsForStudent = activePayments.filter(p => {
      if (p.studentId !== st.id) return false;
      if (p.groupId && currentGroupId && p.groupId !== currentGroupId) return false;
      if (p.status === 'paid' || p.status === 'exempted' || p.paymentType === 'exemption' || p.paymentType === 'advance_payment') {
        return false;
      }
      const uLessonIds = [
        ...(p.lessonIds || []),
        ...(p.lessonId ? [p.lessonId] : [])
      ].filter(id => id && !id.startsWith('virtual_'));
      if (uLessonIds.length > 0 && uLessonIds.every(id => paidIds.has(id))) {
        return false;
      }
      return true;
    });
    const matchedOpenRecIds = new Set<string>();
    // A pending record with money but no lessons is advance-remainder credit
    // for a FUTURE cycle (see allocateAdvancePaymentFifo) — it links
    // to the next full chunk below, never surfaces as due on its own.
    const isFutureCycleCredit = (p: PaymentRecord): boolean =>
      ['pending', 'not_yet'].includes(normToken(p.status)) && recordedMoney(p.amountPaid) > 0 &&
      (p.lessonDates || []).length === 0 &&
      ![...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])].some(id => id && !id.startsWith('virtual_'));
    const unpaidRec = openUnpaidRecsForStudent.find(p => !isFutureCycleCredit(p));

    // Omar 2026-12-19: segment history at real cycle boundaries. An
    // explicit session number resetting to 1 starts a new package;
    // settled lessons from the finished package must not fill the
    // current package's chunk (2 settled + sessions 1-2 billed 300
    // of 600 at Session 2/4 under on_completion).
    const cycleSegments: ProcessedLesson[][] = [];
    for (const pl of processedLessons) {
      const seg = cycleSegments[cycleSegments.length - 1];
      const prev = seg?.[seg.length - 1];
      if (!seg || (pl.sessionNum === 1 && prev?.sessionNum !== undefined && prev.sessionNum > 1)) {
        cycleSegments.push([pl]);
      } else {
        seg.push(pl);
      }
    }
    const latestSegment = cycleSegments[cycleSegments.length - 1] || [];
    // Chunks to bill: full chunks from every segment, plus an
    // incomplete OLD segment (a newer package already started, so
    // its billable lessons are owed). The incomplete CURRENT segment
    // bills here only when the cycle actually ended by session number
    // (e.g. sessions 2-4 done, 1 absent — on_completion is satisfied)
    // or when the student pays UPFRONT and the cycle has started:
    // the whole package is due from the first lesson, record or no
    // record (2026-12-20; the portal already showed it due, Finance
    // never did when nothing was paid yet). Otherwise on_completion
    // waits for the package to end, and an explicit existing-only
    // invoice surfaces via the standalone-record path below.
    interface BillableChunk { lessons: ProcessedLesson[]; upfrontCurrent: boolean }
    const billableChunks: BillableChunk[] = [];
    cycleSegments.forEach((seg, segIdx) => {
      let rest = [...seg];
      while (rest.length >= cycleLength) {
        billableChunks.push({ lessons: rest.slice(0, cycleLength), upfrontCurrent: false });
        rest = rest.slice(cycleLength);
      }
      if (rest.length > 0 && rest.some(cl => !cl.isVirtual)) {
        const isLatestSegment = segIdx === cycleSegments.length - 1;
        const completeByNumber = rest.some(cl => (cl.sessionNum || 0) >= cycleLength);
        const upfrontCurrent = isLatestSegment && rest.length === seg.length
          && resolvePaymentDueTiming(st) === 'upfront';
        if (!isLatestSegment || completeByNumber || upfrontCurrent) {
          billableChunks.push({ lessons: rest, upfrontCurrent });
        }
      }
    });

    if (billableChunks.length > 0) {
      let chunkIndex = 0;
      // Review 2026-12-16 P6: future-cycle cash credit larger than one
      // cycle (e.g. taken while no price was recorded) carries its
      // over-cover into the next chunk instead of stranding.
      let futureCreditCarry = 0;
      // B2: lessons already billed by a record matched to an earlier
      // chunk (one record spanning two cycles / several per-lesson
      // singles) must not bill again at this chunk's gross; and a
      // chunk split across two records bills each record's own scope
      // (the other record surfaces standalone) instead of scaling the
      // first record's price over both halves.
      const claimedByMatchedRecordIds = new Set<string>();
      const billableUniverseIds: string[] = [];
      const labelByLessonId = new Map<string, string>();
      billableChunks.forEach(({ lessons: chunk }) => chunk.forEach(cl => {
        if (!cl.isVirtual && !labelByLessonId.has(cl.id)) {
          labelByLessonId.set(cl.id, cl.dateLabel);
          billableUniverseIds.push(cl.id);
        }
      }));

      for (const { lessons: currentChunk, upfrontCurrent } of billableChunks) {
        // FIX165: settled slots are never listed in the due notice.
        const lessonDates = currentChunk.filter(cl => !cl.isSettled && !cl.nonBillableKind).map(cl => cl.dateLabel);
        const lessonIds = currentChunk.filter(cl => !cl.isVirtual).map(cl => cl.id);

        // Match an open PaymentRecord strictly by overlapping/matching lesson IDs first; fallback to unlinked record only on chunk 0
        const chunkLessonIdSet = new Set(lessonIds);
        let linkedRec = openUnpaidRecsForStudent.find(p => {
          if (matchedOpenRecIds.has(p.id)) return false;
          const recIds = [
            ...(p.lessonIds || []),
            ...(p.lessonId ? [p.lessonId] : [])
          ].filter(id => id && !id.startsWith('virtual_'));
          return recIds.length > 0 && recIds.some(id => chunkLessonIdSet.has(id));
        });
        if (!linkedRec && chunkIndex === 0) {
          // Prefer an unlinked record already carrying money (advance
          // remainder credit) so its cash offsets this cycle instead
          // of stranding behind an empty unlinked record.
          linkedRec = openUnpaidRecsForStudent
            .filter(p => {
              if (matchedOpenRecIds.has(p.id)) return false;
              const recIds = [
                ...(p.lessonIds || []),
                ...(p.lessonId ? [p.lessonId] : [])
              ].filter(id => id && !id.startsWith('virtual_'));
              return recIds.length === 0;
            })
            .sort((a, b) => recordedMoney(b.amountPaid) - recordedMoney(a.amountPaid))[0];
        }
        if (linkedRec) {
          matchedOpenRecIds.add(linkedRec.id);
        }
        const linkedRecIds = linkedRec
          ? [...new Set([...(linkedRec.lessonIds || []), ...(linkedRec.lessonId ? [linkedRec.lessonId] : [])]
            .filter(id => id && !id.startsWith('virtual_')))]
          : [];
        const otherOpenRecIds = new Set<string>();
        openUnpaidRecsForStudent.forEach(p => {
          if (p.id === linkedRec?.id || matchedOpenRecIds.has(p.id)) return;
          [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]
            .filter(id => id && !id.startsWith('virtual_'))
            .forEach(id => otherOpenRecIds.add(id));
        });
        const claimedInChunk = lessonIds.filter(id => claimedByMatchedRecordIds.has(id));
        const othersCoverChunk = lessonIds.filter(id =>
          otherOpenRecIds.has(id) && !linkedRecIds.includes(id)
          && !claimedByMatchedRecordIds.has(id));
        const billedLessonIds = (lessonIds.length > 0 && claimedInChunk.length === lessonIds.length)
          ? []
          : othersCoverChunk.length > 0
            ? lessonIds.filter(id => linkedRecIds.includes(id))
            : linkedRecIds.some(id => !lessonIds.includes(id) && billableUniverseIds.includes(id))
              ? billableUniverseIds.filter(id =>
                  linkedRecIds.includes(id) && !claimedByMatchedRecordIds.has(id))
              : lessonIds.filter(id => !claimedByMatchedRecordIds.has(id));

        // Only create a cycle if there is at least one actual lesson in it, OR if we need to align with linkedRec
        const actualCount = currentChunk.filter(cl => !cl.isVirtual).length;
        // A chunk of settled/virtual slots only owes nothing — an
        // unlinked partial record for the CURRENT package must not
        // attach to a finished package's settled chunk and surface
        // mid-cycle (Omar 2026-12-19).
        if (actualCount > 0) {
          // Upfront current cycle: the WHOLE package is due from the
          // first lesson — a prorated first cycle (joined mid-package)
          // prorates to all its real slots, not only the taken ones.
          const proratedGross = chunkIndex === 0
            ? computeProratedFirstCycleAmountDue(
              amountDue, cycleLength, virtualOffset,
              upfrontCurrent ? cycleLength - virtualOffset : actualCount)
            : null;
          // FIX165 (team29 P1): price the chunk by its UNSETTLED
          // slots — settled lessons already paid/exempted/advance-
          // covered are not demanded again at the full cycle price.
          const settledInChunk = currentChunk.filter(cl => cl.isSettled);
          const settledCount = settledInChunk.length;
          const settledShare = cycleLength > 0
            ? Math.round((amountDue * settledCount / cycleLength) * 100) / 100 : 0;
          const unsettledCount = currentChunk.filter(cl => !cl.isSettled && !cl.nonBillableKind).length;
          // Pre-join slots prorate even an upfront package; absent
          // slots keep the upfront full price (slot was bought).
          const prejoinShare = cycleLength > 0
            ? Math.round((amountDue * currentChunk.filter(cl => cl.nonBillableKind === 'prejoin').length / cycleLength) * 100) / 100 : 0;
          // B2: claimed lessons (billed by an earlier chunk's record)
          // leave this chunk's gross when no record here scopes them.
          const claimedShare = cycleLength > 0
            ? Math.round((amountDue * claimedInChunk.length / cycleLength) * 100) / 100 : 0;
          const grossAmountDue = proratedGross !== null
            ? proratedGross
            : upfrontCurrent
              ? Math.max(0, Math.round((amountDue - settledShare - prejoinShare
                  - (linkedRec ? 0 : claimedShare)) * 100) / 100)
              : Math.round((amountDue * Math.max(0, unsettledCount
                  - (linkedRec ? 0 : claimedInChunk.length)) / cycleLength) * 100) / 100;
          // #1: a linked record minted at the FULL package price for a
          // prorated first cycle must not re-inflate the due amount —
          // cap its net at the prorated gross (minus what was already
          // paid/discounted). A record at/below the prorated gross
          // (teacher-set custom amount) keeps its own net.
          // Tenth review P2: a linked record minted while no price was
          // set (amountDue 0) must not suppress the cycle forever —
          // once pricing exists, the cycle gross is the due amount.
          // Review 2026-12-16 (13th) P2 (pending variant): a half-cycle
          // invoice (bundleSize 2, 800 of a 1600 cycle, lessons 1–2)
          // linked to the now-complete chunk must not cap the cycle at
          // its own net — lessons 3–4 owe their share too. Scale its
          // gross to the full cycle proportionally (its own recorded
          // per-lesson price), never above the cycle gross evidence:
          // a record already carrying the full price keeps its net.
          const linkedBundle = recordedCount(linkedRec?.bundleSize);
          // Scaling applies only when the chunk holds real lessons
          // BEYOND the invoice (lessons 3–4 landed after a 1–2
          // invoice). An invoice for exactly the chunk's real lessons
          // (fresh share, earlier lessons paid elsewhere) keeps its net.
          // B2: lessons another open record already bills, or an
          // earlier chunk's record claimed, are not "beyond" — scaling
          // over them re-priced the other record's half at this price.
          const chunkHasLessonsBeyondInvoice = lessonIds.some(id =>
            !linkedRecIds.includes(id) && !otherOpenRecIds.has(id)
            && !claimedByMatchedRecordIds.has(id));
          const isHalfCycleInvoice = Boolean(linkedRec)
            && linkedBundle > 0 && linkedBundle < cycleLength
            && recordedMoney(linkedRec!.amountDue) > 0
            && recordedMoney(linkedRec!.amountDue) < grossAmountDue + settledShare
            && chunkHasLessonsBeyondInvoice;
          const scaledLinkedGross = isHalfCycleInvoice
            ? Math.round((recordedMoney(linkedRec!.amountDue) * cycleLength / linkedBundle) * 100) / 100
            : 0;
          let netAmountDue = linkedRec
            ? (recordedMoney(linkedRec.amountDue) <= 0
              ? Math.max(0, Math.round((grossAmountDue - recordedMoney(linkedRec.amountPaid) - recordedMoney(linkedRec.discountAmount)) * 100) / 100)
              : proratedGross !== null && recordedMoney(linkedRec.amountDue) > proratedGross
                ? Math.max(0, Math.round((proratedGross - recordedMoney(linkedRec.amountPaid) - recordedMoney(linkedRec.discountAmount)) * 100) / 100)
                : isHalfCycleInvoice
                  ? Math.max(0, Math.round((scaledLinkedGross - recordedMoney(linkedRec.amountPaid) - recordedMoney(linkedRec.discountAmount)) * 100) / 100)
                  : getNetPaymentRecordBalance(linkedRec))
            : grossAmountDue;
          // Review 2026-12-16 (13th) P4: lessons of the linked record
          // already paid through another record are not demanded
          // again — the chunk (virtual fillers stand in for the paid
          // lessons) owes only the fresh share. Per-lesson share of
          // the effective gross, so a half-cycle invoice with one
          // covered lesson still owes the rest of the cycle.
          if (linkedRec && linkedRecIds.length > 0) {
            const coveredSet = studentPaidByRecordLessons.get(st.id) || new Set<string>();
            // B2: cancelled/deleted lessons on the record deduct like
            // covered ones; the per-lesson share divides by the
            // RECORD's bundle (a fresh-share 2-lesson invoice deducts
            // half its gross per covered lesson, not a quarter), or
            // by the cycle for a scaled half invoice.
            const coveredCount = linkedRecIds.filter(id =>
              coveredSet.has(id) || isRecordLessonCancelledOrDeleted(id)).length;
            if (coveredCount > 0) {
              const effectiveGross = isHalfCycleInvoice
                ? scaledLinkedGross
                : (recordedMoney(linkedRec.amountDue) > 0 ? recordedMoney(linkedRec.amountDue) : grossAmountDue);
              const shareDivisor = isHalfCycleInvoice
                ? cycleLength
                : (linkedBundle > 0 ? linkedBundle : cycleLength);
              netAmountDue = Math.max(0, Math.round(
                (netAmountDue - coveredCount * effectiveGross / shareDivisor) * 100) / 100);
            }
            // B2: this record also bills lessons an earlier chunk's
            // record already claimed — prorate to its fresh share.
            const claimedOnRecord = linkedRecIds.filter(id =>
              claimedByMatchedRecordIds.has(id)).length;
            if (claimedOnRecord > 0 && claimedOnRecord < linkedRecIds.length) {
              netAmountDue = Math.round(
                (netAmountDue * (linkedRecIds.length - claimedOnRecord)
                  / linkedRecIds.length) * 100) / 100;
            }
          }
          // FIX165: settled slots NOT on the linked record (paid
          // existing-only half, exempted, advance-covered) still sit
          // inside a full-price / scaled record net — deduct their
          // per-lesson share. Skipped when the net already derives
          // from the settled-reduced gross (no record, zero-price
          // record) or the prorated actual-only gross.
          // Only when the record net actually spans the settled
          // slots: a scaled half invoice, a full-bundle record, or a
          // record carrying the full cycle price. A fresh-share
          // invoice for exactly the unsettled lessons already nets
          // to those lessons alone — deducting again halves it.
          const linkedAmountDue = recordedMoney(linkedRec?.amountDue);
          const recordSpansSettledSlots = isHalfCycleInvoice
            || (linkedBundle >= cycleLength && linkedAmountDue > grossAmountDue)
            || linkedAmountDue >= grossAmountDue + settledShare;
          if (linkedRec && settledCount > 0 && proratedGross === null
            && linkedAmountDue > 0 && recordSpansSettledSlots) {
            const settledNotInRecord = settledInChunk
              .filter(cl => !linkedRecIds.includes(cl.id)).length;
            if (settledNotInRecord > 0) {
              const effectiveGross = isHalfCycleInvoice
                ? scaledLinkedGross
                : recordedMoney(linkedRec.amountDue);
              const shareDivisor = isHalfCycleInvoice
                ? cycleLength
                : (linkedBundle > 0 ? linkedBundle : cycleLength);
              netAmountDue = Math.max(0, Math.round(
                (netAmountDue - settledNotInRecord * effectiveGross / shareDivisor) * 100) / 100);
            }
          }
          // Non-billable slots (absent/pre-join) inside a full-price
          // record net deduct their share — a record minted at 600
          // for a late joiner's 2 lessons must not re-inflate the
          // prorated 300 gross. Only when the record actually spans
          // the full cycle price (gross + their share); a fresh-share
          // invoice for the taken lessons alone keeps its net.
          // Absent keeps the upfront full price while current.
          const nonBillableNotInRecord = currentChunk
            .filter(cl => cl.nonBillableKind
              && (cl.nonBillableKind === 'prejoin' || !upfrontCurrent)
              && !linkedRecIds.includes(cl.id)).length;
          const nonBillableShare = cycleLength > 0
            ? Math.round((amountDue * nonBillableNotInRecord / cycleLength) * 100) / 100 : 0;
          if (linkedRec && nonBillableNotInRecord > 0 && proratedGross === null
            && linkedAmountDue >= grossAmountDue + nonBillableShare
            && nonBillableShare > 0) {
            netAmountDue = Math.max(0, Math.round(
              (netAmountDue - nonBillableShare) * 100) / 100);
          }
          // P6 carry: apply a previous chunk's credit over-cover, then
          // bank this chunk's own over-cover for the next chunk.
          let carryApplied = 0;
          if (futureCreditCarry > 0 && netAmountDue > 0) {
            const appliedCarry = Math.min(futureCreditCarry, netAmountDue);
            carryApplied = appliedCarry;
            netAmountDue = Math.round((netAmountDue - appliedCarry) * 100) / 100;
            futureCreditCarry = Math.round((futureCreditCarry - appliedCarry) * 100) / 100;
          }
          if (linkedRec && isFutureCycleCredit(linkedRec)) {
            const overCover = recordedMoney(linkedRec.amountPaid)
              + recordedMoney(linkedRec.discountAmount) - grossAmountDue;
            if (overCover > 0) {
              futureCreditCarry = Math.round((futureCreditCarry + overCover) * 100) / 100;
            }
          }

          if (netAmountDue > 0 && billedLessonIds.length > 0) {
            // Sparse-unnumbered guard: only the settled+unpaid
            // straddle shape is ambiguous (all-unpaid owes the full
            // cycle either way; all-settled owes nothing).
            const unnumberedReview = sparseUnnumberedAmbiguous
              && settledCount > 0
              && currentChunk.some(cl => cl.derivedSessionNum && !cl.isSettled);
            list.push({
              id: linkedRec?.id ? linkedRec.id : `due_cycle_${st.id}_${currentChunk.find(cl => !cl.isVirtual)?.id || Date.now()}_chunk_${chunkIndex}`,
              studentId: st.id,
              studentName: st.name,
              groupId: st.groupId || grp?.id || '',
              groupName: grp?.name || 'Gruppe',
              cycleLength,
              amountDue: netAmountDue,
              // FIX165: with settled slots, fee = due + paid (incl.
              // the settled share) + discount, so portal fee/paid/due
              // add up instead of demanding the settled half again.
              originalAmountDue: settledCount > 0
                ? Math.round((netAmountDue + recordedMoney(linkedRec?.amountPaid)
                    + settledShare + carryApplied
                    + recordedMoney(linkedRec?.discountAmount)) * 100) / 100
                : isHalfCycleInvoice
                  ? scaledLinkedGross
                  : linkedRec && recordedMoney(linkedRec.amountDue) > 0 ? linkedRec.amountDue : grossAmountDue,
              amountPaid: Math.round((recordedMoney(linkedRec?.amountPaid)
                + settledShare + carryApplied) * 100) / 100,
              discountAmount: linkedRec?.discountAmount || 0,
              // B2: list exactly the lessons this amount bills (split
              // record scope / spanning record / unclaimed remainder);
              // the untouched chunk keeps its virtual labels too.
              lessonDates: billedLessonIds.length === lessonIds.length
                  && billedLessonIds.every((id, idx) => id === lessonIds[idx])
                ? lessonDates
                : billedLessonIds.map(id => labelByLessonId.get(id) || id),
              lessonIds: billedLessonIds,
              // Review19 #11: real lessons only, for parent notices.
              completedLessonDates: billedLessonIds.map(id => labelByLessonId.get(id) || id),
              // Review 2026-12-14 (#11): a full chunk is a COMPLETE
              // cycle — 'due' whether or not an open record backs it.
              // The old linkedRec -> 'not_yet' made the monthly income
              // forecast (due-only) drop every complete cycle that had
              // a payment record.
              status: 'due',
              parentPhone: resolveStudentWhatsAppContact(st).contact || '',
              existingPaymentRecordId: linkedRec?.id,
              ...(unnumberedReview ? {
                needsPricingReview: true,
                needsSessionNumberReview: true,
                pricingReviewReason: 'حصص من غير رقم جلسة — مش واضح دي آخر الباقة القديمة ولا أول الجديدة؛ رقّم الحصص الأول عشان المبلغ يبقى مؤكد',
              } : {})
            });
          }
        }
        linkedRecIds.forEach(id => claimedByMatchedRecordIds.add(id));

        chunkIndex++;
      }
    } else if (unpaidRec && unlinkedAdvanceLessons === 0 && stCompletedLessons.length > 0 && !isOpenRecordSettledByLessons(unpaidRec)
      && !allRecordLessonsCancelled([...(unpaidRec.lessonIds || []), ...(unpaidRec.lessonId ? [unpaidRec.lessonId] : [])])) {
      const lessonDates = (unpaidRec.lessonDates || []).map((d, idx) => {
        if (d.includes('Session')) return d;
        return `${d} (Session ${idx + 1}/${unpaidRec.bundleSize || cycleLength})`;
      });

      const recStatusStr = String(unpaidRec.status || '');
      const latestExplicitSession = [...latestSegment].reverse()
        .find(cl => cl.sessionNum !== undefined)?.sessionNum || 0;
      const isFullCycleCompleted = cycleLength === 1
        || latestSegment.length >= cycleLength
        || latestExplicitSession >= cycleLength;
      // On-completion (default): package money is due only when cycle
      // completes (Taleen 8-lesson cycle) — an early 'due' record
      // minted at report save must not surface mid-package.
      // Upfront (2026-12-20): once the current cycle has started the
      // package is due REGARDLESS of the record's status — report
      // save mints it 'pending' when nothing was paid, and requiring
      // due|overdue|partial first meant nothing-paid upfront cycles
      // never surfaced mid-package.
      const upfrontCycleStarted = resolvePaymentDueTiming(st) === 'upfront'
        && (billableCompletedLessons.length > 0 || latestSegment.some(cl => !cl.isVirtual));
      // B2: a sub-package invoice whose lessons are all completed is
      // the teacher's explicit existing-only choice — due now even
      // while its status is still 'pending' (an auto-minted
      // mid-package record carries the full bundle, not a sub-bundle).
      const unpaidRecIds = [...new Set([...(unpaidRec.lessonIds || []),
        ...(unpaidRec.lessonId ? [unpaidRec.lessonId] : [])]
        .filter(id => id && !id.startsWith('virtual_')))];
      const completedIdsForRec = new Set(stCompletedLessons.map(l => l.id));
      const isExistingOnlyInvoice = recordedCount(unpaidRec.bundleSize) > 1
        && recordedCount(unpaidRec.bundleSize) < cycleLength
        && unpaidRecIds.length >= recordedCount(unpaidRec.bundleSize)
        && unpaidRecIds.every(id => completedIdsForRec.has(id));
      const isExplicitlyDue = upfrontCycleStarted || isExistingOnlyInvoice
        || ((recStatusStr === 'due' || recStatusStr === 'overdue' || recStatusStr === 'partial')
          && (isFullCycleCompleted || resolvePaymentDueTiming(st) === 'upfront'));

      if (isExplicitlyDue || isFullCycleCompleted) {
        // Zero-price record + pricing now set: surface at the cycle
        // gross (prorated first cycle when applicable), not 0 forever.
        const zeroPriceGross = recordedMoney(unpaidRec.amountDue) <= 0
          ? (computeProratedFirstCycleAmountDue(amountDue, cycleLength, virtualOffset, stCompletedLessons.length) ?? amountDue)
          : 0;
        const rawNetDue = zeroPriceGross > 0
          ? Math.max(0, Math.round((zeroPriceGross - recordedMoney(unpaidRec.amountPaid) - recordedMoney(unpaidRec.discountAmount)) * 100) / 100)
          : getNetPaymentRecordBalance(unpaidRec);
        // P2-18: a recorded-gross record partially covered by a
        // paid/exempted record (or an already-listed cycle for this
        // student) contributes only its fresh-lesson share. The
        // zero-price gross above is already scoped to completed
        // lessons, so it is not prorated again.
        const coveredForRec = new Set<string>(studentPaidByRecordLessons.get(st.id) || []);
        list.forEach(item => {
          if (item.studentId === st.id) (item.lessonIds || []).forEach(id => coveredForRec.add(id));
        });
        // B2: cancelled/deleted lessons on the record bill nothing.
        [...(unpaidRec.lessonIds || []), ...(unpaidRec.lessonId ? [unpaidRec.lessonId] : [])]
          .forEach(id => { if (id && isRecordLessonCancelledOrDeleted(id)) coveredForRec.add(id); });
        const recIds = [...(unpaidRec.lessonIds || []), ...(unpaidRec.lessonId ? [unpaidRec.lessonId] : [])];
        const share = zeroPriceGross > 0
          ? { amount: rawNetDue, freshIds: [...new Set(recIds.filter(id => id && !id.startsWith('virtual_') && !isRecordLessonCancelledOrDeleted(id)))], uniqueIds: [] as string[] }
          : freshLessonShare(rawNetDue, recIds, coveredForRec);
        const netDue = share.amount;
        if (netDue > 0) {
          list.push({
            id: unpaidRec.id,
            studentId: st.id,
            studentName: st.name,
            groupId: st.groupId || grp?.id || '',
            groupName: grp?.name || unpaidRec.groupName || 'Gruppe',
            cycleLength: unpaidRec.bundleSize || cycleLength,
            amountDue: netDue,
            originalAmountDue: recordedMoney(unpaidRec.amountDue) > 0 ? unpaidRec.amountDue : zeroPriceGross,
            amountPaid: unpaidRec.amountPaid || 0,
            discountAmount: unpaidRec.discountAmount || 0,
            lessonDates: (unpaidRec.lessonDates || []).length === (unpaidRec.lessonIds || []).length && share.freshIds.length > 0
              ? lessonDates.filter((_, idx) => share.freshIds.includes((unpaidRec.lessonIds || [])[idx]))
              : lessonDates,
            lessonIds: share.freshIds.length > 0 ? share.freshIds : (unpaidRec.lessonIds || []),
            // #11: this branch only pushes an explicitly-due or
            // full-cycle-completed record — both are 'due' (forecast).
            status: 'due',
            parentPhone: resolveStudentWhatsAppContact(st).contact || '',
            existingPaymentRecordId: unpaidRec.id
          });
        }
      }
    }
  });

  // Also include standalone unpaid payment records from payments table (including old-group pending/partial invoices)
  const addedPaymentRecordIds = new Set(list.map(item => item.existingPaymentRecordId).filter(Boolean));
  const coveredLessonIdsByStudent = new Map<string, Set<string>>();
  list.forEach(item => {
    if (!item.studentId) return;
    if (!coveredLessonIdsByStudent.has(item.studentId)) coveredLessonIdsByStudent.set(item.studentId, new Set<string>());
    (item.lessonIds || []).forEach(id => {
      if (id && !id.startsWith('virtual_')) coveredLessonIdsByStudent.get(item.studentId)!.add(id);
    });
  });

  activePayments.forEach(p => {
    if (p.status !== 'paid' && p.status !== 'exempted' && p.paymentType !== 'exemption' && p.paymentType !== 'advance_payment' && !addedPaymentRecordIds.has(p.id)) {
      const pLessonIds = [
        ...(p.lessonIds || []),
        ...(p.lessonId ? [p.lessonId] : [])
      ].filter(id => id && !id.startsWith('virtual_'));
      // N2 (third-pass 2026-12-07): only a payment RECORD's coverage
      // counts here — a lesson-level 'paid' entry alone (e.g. stamped
      // by a partial mark-paid) must not hide the open record's
      // remaining debt. See studentPaidByRecordLessons above.
      // P2-18 (review 2026-12-15): coverage is per-lesson, not
      // all-or-nothing — lessons already counted for this student
      // (derived cycle, paid/exempted record, or an earlier
      // standalone record below) are dropped from this record's
      // share and its amount is prorated to the fresh lessons.
      // Fully covered = no fresh lessons = dropped, as before.
      const coveredForStudent = new Set<string>([
        ...((p.studentId && coveredLessonIdsByStudent.get(p.studentId)) || []),
        ...((p.studentId && studentPaidByRecordLessons.get(p.studentId)) || [])
      ]);
      const uniqueLessonIds = [...new Set(pLessonIds)];
      // B2: known cancelled/deleted lessons on the record are not
      // fresh debt — the share prorates to the real lessons only.
      uniqueLessonIds.forEach(id => {
        if (isRecordLessonCancelledOrDeleted(id)) coveredForStudent.add(id);
      });
      if (allRecordLessonsCancelled(uniqueLessonIds)) return;
      const freshLessonIds = uniqueLessonIds.filter(id => !coveredForStudent.has(id));
      if (uniqueLessonIds.length > 0 && freshLessonIds.length === 0) return;
      if (isOpenRecordSettledByLessons(p)) return;

      const st = studentById.get(p.studentId);
      // Tenth review P2: an archived/deleted student's standalone
      // record is not due and must not generate payment reminders.
      if (st && !isLiveActiveRecord(st)) return;
      // B2: a purged (ghost) student's record is not due either when
      // a student list is known — Reports already excludes it; the
      // due list/banner/reminders resurrected it forever.
      // Live Team A 2026-12-22: cleanup deleting the LAST student
      // left an empty roster, and the length guard let the record
      // resurrect (100 due). A record naming a student who is not on
      // the roster is ghost debt regardless of roster size.
      if (p.studentId && !st) return;
      // Advance-remainder credit for a future cycle: not a debt.
      if (['pending', 'not_yet'].includes(normToken(p.status)) && recordedMoney(p.amountPaid) > 0 && pLessonIds.length === 0 && (p.lessonDates || []).length === 0) return;
      const isMovedOldGroupRecord = Boolean(st && p.groupId && st.groupId && p.groupId !== st.groupId);
      const grp = groups.find(g => g.id === (p.groupId || st?.groupId) || (g.name && p.groupId && g.name.trim().toLowerCase() === p.groupId.trim().toLowerCase()) || (p.groupName && g.name && g.name.trim().toLowerCase() === p.groupName.trim().toLowerCase()));
      const isGrpPerLesson = grp ? isGroupPerLesson(grp) : false;
      // P19: For old-group payment records after a student move, preserve the historical recorded amountDue/bundleSize on `p`
      const pricing = (!isMovedOldGroupRecord && st) ? getStudentCyclePricing(st, grp) : null;
      const effectiveCycleLength = isMovedOldGroupRecord
        ? (p.bundleSize || (grp ? (isGrpPerLesson ? 1 : (grp.sessionCount || 4)) : 1))
        : (isGrpPerLesson ? 1 : (pricing ? pricing.cycleLength : (p.bundleSize || 1)));
      // H8 (2026-12-06): the gross is the record's own amountDue; while
      // no price is recorded pricing is 0 too, so a "fee not set" record
      // still owes nothing. Tenth review P2: once a price IS recorded, a
      // zero-price record must surface at that recorded price instead of
      // suppressing its cycle forever.
      const recordedGross = recordedMoney(p.amountDue);
      const grossAmountDue = recordedGross > 0
        ? recordedGross
        : (pricing && pricing.amountDue > 0
          ? ((p.bundleSize || uniqueLessonIds.length || effectiveCycleLength) >= pricing.cycleLength
            ? pricing.amountDue
            : Math.round(pricing.pricePerSession * (p.bundleSize || uniqueLessonIds.length || effectiveCycleLength) * 100) / 100)
          : 0);
      const effectiveAmountDue = recordedGross > 0
        ? getNetPaymentRecordBalance(p)
        : Math.max(0, Math.round((grossAmountDue - recordedMoney(p.amountPaid) - recordedMoney(p.discountAmount)) * 100) / 100);
      if (effectiveAmountDue <= 0) return;

      const lastDateStr = (p.lessonDates && p.lessonDates.length > 0) ? p.lessonDates[p.lessonDates.length - 1] : '';
      const sessionMatch = lastDateStr ? lastDateStr.match(/Session (\d+)\//) : null;
      const sessNum = sessionMatch ? parseInt(sessionMatch[1], 10) : (p.lessonDates?.length || 0);
      // N2: completion evidence must not depend on lessonDates alone —
      // a partial record (400/1600) covering 4 COMPLETED lessons with
      // legacy paid entries and empty lessonDates is a completed cycle,
      // so its 1200 remainder surfaces under on_completion. Count only
      // lessons actually completed (not future-dated, not absent for
      // this student): merely linking a full cycle of scheduled lessons
      // to an early record must not defeat the Taleen mid-cycle gate.
      const todayIsoForRecord = formatLocalDate();
      const completedRecordLessons = uniqueLessonIds
        .map(id => activeLessonById.get(id))
        .filter((l): l is Lesson => {
          if (!l || l.status !== 'completed') return false;
          const iso = normalizeDateToISO(l.date || '');
          if (iso && iso > todayIsoForRecord) return false;
          const att = (p.studentId && l.report?.studentAttendance?.[p.studentId])
            || l.report?.attendanceStatus || 'present';
          return att !== 'absent';
        });
      const recordCycleCompleted = completedRecordLessons.length >= effectiveCycleLength
        || completedRecordLessons.some(l => {
          const n = recordedCount(l.sessionNumber);
          return n >= 1 && ((n - 1) % Math.max(1, effectiveCycleLength)) + 1 >= effectiveCycleLength;
        });
      // Omar 2026-12-19: a partial record pre-minted for the whole
      // package carries all 4 lessonDates (sessions 3-4 still in the
      // future) — label count / last Session n/m must not prove the
      // package finished. Only lessonDates already in the past count.
      const pastLessonDates = (p.lessonDates || []).filter(d => {
        const iso = extractLessonLabelIsoDate(d);
        return Boolean(iso) && iso <= todayIsoForRecord;
      });
      const lastDateIso = extractLessonLabelIsoDate(lastDateStr);
      const labelCycleCompleted = pastLessonDates.length >= effectiveCycleLength
        || (sessNum >= effectiveCycleLength && Boolean(lastDateIso) && lastDateIso <= todayIsoForRecord
          && completedRecordLessons.length === 0);
      const isFullCycleCompleted = isMovedOldGroupRecord || effectiveCycleLength === 1 || recordCycleCompleted || labelCycleCompleted;
      const pStatusStr = String(p.status || '');
      // Teacher explicitly billed the existing lessons only
      // (mid-cycle choice): a sub-package invoice whose lessons are
      // all completed is due now, even under on_completion.
      const isExistingOnlyInvoice = recordedCount(p.bundleSize) > 1
        && recordedCount(p.bundleSize) < effectiveCycleLength
        && completedRecordLessons.length >= recordedCount(p.bundleSize);
      // Upfront (2026-12-20): a started cycle is due regardless of
      // the record's status — report save mints 'pending' when
      // nothing was paid, so requiring due|overdue|partial first hid
      // every nothing-paid upfront cycle. Started = a completed
      // attended lesson on the record, or a lesson date already past.
      const upfrontCycleStarted = Boolean(st)
        && resolvePaymentDueTiming(st) === 'upfront'
        && (completedRecordLessons.length > 0 || pastLessonDates.length > 0);
      const isExplicitlyDue = upfrontCycleStarted
        || ((pStatusStr === 'due' || pStatusStr === 'overdue' || pStatusStr === 'partial')
          && (isFullCycleCompleted || isExistingOnlyInvoice || !st || resolvePaymentDueTiming(st) === 'upfront'));

      // B2: existing-only sub-package invoice (all its lessons
      // completed) is due by explicit choice, pending status or not.
      if (!isFullCycleCompleted && !isExplicitlyDue && !isExistingOnlyInvoice) {
        return;
      }

      // P2-18: prorate to the fresh-lesson share; a share that
      // rounds to 0 owes nothing here.
      const share = freshLessonShare(effectiveAmountDue, uniqueLessonIds, coveredForStudent);
      if (share.amount <= 0) return;

      const sanitizedLessonDates = (p.lessonDates || []).map(d => {
        if (effectiveCycleLength === 1) {
          return d.replace(/Session (\d+)\/(\d+)/g, 'Session 1/1');
        }
        return d.replace(/Session (\d+)\/(\d+)/g, `Session $1/${effectiveCycleLength}`);
      });
      const freshLessonDates = sanitizedLessonDates.length === (p.lessonIds || []).length && share.freshIds.length > 0
        ? sanitizedLessonDates.filter((_, idx) => share.freshIds.includes((p.lessonIds || [])[idx]))
        : sanitizedLessonDates;

      // Later standalone records for this student overlap against
      // this one's fresh lessons too.
      if (p.studentId && share.freshIds.length > 0) {
        if (!coveredLessonIdsByStudent.has(p.studentId)) {
          coveredLessonIdsByStudent.set(p.studentId, new Set<string>());
        }
        share.freshIds.forEach(id => coveredLessonIdsByStudent.get(p.studentId)!.add(id));
      }

      list.push({
        id: p.id,
        studentId: p.studentId || '',
        // Live Team A: live names beat the record's stale snapshot
        // (renamed student/group showed the old name on the due row).
        studentName: st?.name || p.studentName || 'Schüler',
        groupId: p.groupId || grp?.id || '',
        groupName: grp?.name || p.groupName || 'Gruppe',
        cycleLength: effectiveCycleLength,
        amountDue: share.amount,
        originalAmountDue: grossAmountDue,
        amountPaid: p.amountPaid || 0,
        discountAmount: p.discountAmount || 0,
        lessonDates: freshLessonDates,
        lessonIds: share.freshIds.length > 0 ? share.freshIds : (p.lessonIds || []),
        // #11: only full-cycle / explicitly-due records reach this
        // push (guard above) — 'due', so the forecast counts them.
        status: 'due',
        parentPhone: st ? resolveStudentWhatsAppContact(st).contact : '',
        existingPaymentRecordId: p.id
      });
    }
  });

  lastUnresolvedHistoricalLessonDebts = unresolvedDebts;

  // Deduplicate list by studentId and lessonIds (or lessonDates / amount fallback)
  const uniqueList: DuePaymentCycle[] = [];
  const seenCycleSignatures = new Set<string>();

  list.forEach(cycle => {
    const idsSig = (cycle.lessonIds || []).filter(Boolean).slice().sort().join('|');
    const datesSig = (cycle.lessonDates || []).slice().sort().join('|');
    const sig = `${cycle.studentId}_${idsSig || datesSig || cycle.amountDue}_${cycle.existingPaymentRecordId || ''}`;
    if (!seenCycleSignatures.has(sig)) {
      seenCycleSignatures.add(sig);
      uniqueList.push(cycle);
    }
  });

  return uniqueList;
};

// Perf 2026-12-22: BottomNav (always mounted), PaymentAlertsCard,
// SmartDailySummary, Boody and Finance each ran this full computation
// over all students/lessons/payments on every data change. Share one
// result per input-array identity (the app replaces arrays immutably;
// lengths + calendar day are part of the key because the derivation is
// date-sensitive and push/splice mutations must not read stale).
type DueCyclesCacheEntry = { day: string; lens: string; result: DuePaymentCycle[] };
const dueCyclesCache = new WeakMap<object, WeakMap<object, WeakMap<object, WeakMap<object, DueCyclesCacheEntry>>>>();
export const calculateDuePaymentCycles = (
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  payments: PaymentRecord[]
): DuePaymentCycle[] => {
  if (!Array.isArray(students) || !Array.isArray(groups) || !Array.isArray(lessons) || !Array.isArray(payments)) {
    return calculateDuePaymentCyclesRaw(students, groups, lessons, payments);
  }
  const day = formatLocalDate();
  const lens = `${students.length}/${groups.length}/${lessons.length}/${payments.length}`;
  let byGroups = dueCyclesCache.get(students);
  if (!byGroups) { byGroups = new WeakMap(); dueCyclesCache.set(students, byGroups); }
  let byLessons = byGroups.get(groups);
  if (!byLessons) { byLessons = new WeakMap(); byGroups.set(groups, byLessons); }
  let byPayments = byLessons.get(lessons);
  if (!byPayments) { byPayments = new WeakMap(); byLessons.set(lessons, byPayments); }
  const hit = byPayments.get(payments);
  if (hit && hit.day === day && hit.lens === lens) return hit.result;
  const result = calculateDuePaymentCyclesRaw(students, groups, lessons, payments);
  byPayments.set(payments, { day, lens, result });
  return result;
};

/**
 * A5 — Payment reminders in the dispatch queue.
 * The queue lists parents with a DUE payment: a cycle from
 * calculateDuePaymentCycles with a positive net remaining amount
 * (after paid amounts and discounts). Reuses the Finance page's own
 * due-cycle computation — no new payment logic here.
 *
 * LIST ONLY — this never creates, edits or deletes a payment record.
 *
 * Guarded against messaging a parent a wrong amount: cycles whose group
 * has no usable price (getStudentCyclePricing returns 0 in that case)
 * and cycles flagged needsPricingReview (an unresolved
 * historical fee means the amount may be incomplete) are left out —
 * except a cycle priced from the student's recorded custom price or
 * an existing record's recorded amount (P2-9).
 */
/** Explicit recorded student price (custom bundle or per-lesson). */
export const hasExplicitStudentPrice = (student?: Student | null): boolean => {
  if (!student) return false;
  // Round12: recordedMoney — a string-recorded custom price is the
  // same explicit price pricing honours; typeof guards dropped the
  // due reminder for exactly those students.
  return (
    (normToken(student.paymentPlan) === 'custom_bundle' && recordedMoney(student.customBundlePrice) > 0) ||
    recordedMoney(student.pricePerLesson) > 0
  );
};

export const getDuePaymentReminders = (
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  payments: PaymentRecord[]
): DuePaymentCycle[] => {
  return calculateDuePaymentCycles(students, groups, lessons, payments).filter((cycle) => {
    if (!(recordedMoney(cycle.amountDue) > 0)) return false;
    if (boolishFlag(cycle.needsPricingReview)) return false;
    const grp = (groups || []).find((g) => trimId(g?.id) === trimId(cycle.groupId));
    if (grp && isGroupMissingPricing(grp)) {
      // P2-9 (review 2026-12-15): an unpriced GROUP must not drop a
      // cycle priced from the student's own recorded custom/per-lesson
      // price, or backed by an existing payment record's recorded
      // amount. The amount is recorded, never invented. A truly
      // unpriced cycle (amount 0 above, or no explicit price/record)
      // still drops. Core fix: MCP teacherCommandExecutors imports
      // this function, so the UI-only exception never reached it.
      const student = (students || []).find((st) => trimId(st?.id) === trimId(cycle.studentId));
      if (!hasExplicitStudentPrice(student) && !cycle.existingPaymentRecordId) return false;
    }
    return true;
  });
};

export interface MonthlyIncomeForecast {
  monthKey: string; // 'YYYY-MM'
  year: number;
  month: number; // 0-based, like Date.getMonth()
  totalAmount: number;
  cycleCount: number;
  studentCount: number;
}

/**
 * Parse one lesson date out of a DuePaymentCycle lessonDates entry.
 * Cycle labels are built by formatDateDisplay as `DD/MM/YYYY (Session n/m)`,
 * while standalone payment records may carry raw ISO dates (`YYYY-MM-DD`).
 * Returns null when no recognisable date is present.
 */
const parseCycleLessonDate = (label: string): Date | null => {
  if (!label || typeof label !== 'string') return null;
  // Review23 round3: DD.MM.YYYY / DD-MM-YYYY labels extracted
  // nothing, so the forecast bucketed that cycle into the CURRENT
  // month instead of the month it completed.
  const iso = extractLessonLabelIsoDate(label); // round4: incl. Arabic-digit labels
  if (!iso) return null;
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
};

/**
 * I5 — Monthly income forecast in Finance.
 * Sums DUE payment cycles from calculateDuePaymentCycles, grouped by the
 * month of each cycle's latest lesson date (the month the cycle completed).
 * Only cycles with status 'due' count: 'not_yet' cycles are incomplete, so
 * their money is not yet owed (calculateDuePaymentCycles marks every
 * complete cycle 'due', including ones backed by an open record — #11).
 * A cycle whose lesson dates cannot be parsed
 * falls back to the current month — the money is due now, so it is expected
 * this month.
 *
 * DISPLAY ONLY — pure aggregation over the given cycles; never creates,
 * edits or deletes any payment record or status.
 */
export const calculateMonthlyIncomeForecast = (
  dueCycles: DuePaymentCycle[],
  now: Date = new Date()
): MonthlyIncomeForecast[] => {
  // Review23 round8: duplicate due-cycle rows (same id, sync echo)
  // doubled the forecast month total.
  const seenForecastCycleIds = new Set<string>();
  const safeCycles = (Array.isArray(dueCycles) ? dueCycles : []).filter(cycle => {
    if (!trimId(cycle?.id)) return Boolean(cycle);
    if (seenForecastCycleIds.has(trimId(cycle.id))) return false;
    seenForecastCycleIds.add(trimId(cycle.id));
    return true;
  });
  const byMonth = new Map<string, { year: number; month: number; totalAmount: number; cycleCount: number; studentIds: Set<string> }>();

  safeCycles.forEach((cycle) => {
    if (!cycle || normToken(cycle.status) !== 'due') return; // round16
    // Review20 money P1: an incomplete needsPricingReview amount is
    // not expected income — its real price is still unknown.
    if (boolishFlag(cycle.needsPricingReview)) return;
    const amount = recordedMoney(cycle.amountDue);
    if (!(amount > 0)) return;

    let latest: Date | null = null;
    // B2: bucket by the REAL completed lessons — record lessonDates
    // may still carry future session labels (pre-minted package),
    // which pushed due-now money into a future forecast month.
    const dateLabels = cycle.completedLessonDates?.length
      ? cycle.completedLessonDates
      : (cycle.lessonDates || []);
    dateLabels.forEach((label) => {
      const parsed = parseCycleLessonDate(label);
      if (parsed && (!latest || parsed.getTime() > latest.getTime())) latest = parsed;
    });

    const bucket = latest || now;
    const year = bucket.getFullYear();
    const month = bucket.getMonth();
    const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
    if (!byMonth.has(monthKey)) {
      byMonth.set(monthKey, { year, month, totalAmount: 0, cycleCount: 0, studentIds: new Set<string>() });
    }
    const entry = byMonth.get(monthKey)!;
    entry.totalAmount += amount;
    entry.cycleCount += 1;
    if (trimId(cycle.studentId)) entry.studentIds.add(trimId(cycle.studentId));
  });

  return [...byMonth.entries()]
    .map(([monthKey, entry]) => ({
      monthKey,
      year: entry.year,
      month: entry.month,
      totalAmount: Math.round(entry.totalAmount * 100) / 100,
      cycleCount: entry.cycleCount,
      studentCount: entry.studentIds.size,
    }))
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey));
};

function lGroupMatches(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Single Source of Truth for Student & Group Payment Calculation.
 * 
 * Rules:
 * 1. Group Settings take precedence whenever a student belongs to a group:
 *    - Mode 1: Per Session (دفع بالحصة): group.paymentCycle === 'per_lesson'
 *      cycleLength = 1
 *      pricePerSession = group.pricePerSession || 0
 *      amountDue = pricePerSession
 * 
 *    - Mode 2: Package Cycle (دفع بالدورة كل 4 أو 8 حصص): group.paymentCycle === 'monthly' or package
 *      cycleLength = group.sessionCount || 4
 *      amountDue = group.monthlyPackagePrice || (group.pricePerSession ? group.pricePerSession * cycleLength : 0)
 *      pricePerSession = Math.round(amountDue / (cycleLength || 1))
 *
 * NOTE (2026-12-01, Abdo's decision "صفر وأنا أكتب السعر بنفسي"): when no
 * real price is recorded anywhere, the fallbacks are 0 — the program NEVER
 * invents a price (the old 300 / 2400 defaults are gone). A 0 means "price
 * missing": callers surface it via isGroupMissingPricing /
 * getRealPricePerSession instead of showing an invented number.
 * 
 * 2. Explicit Student Override (individual student or custom bundle with price):
 *    - If student has custom bundle with custom price, use student's custom settings.
 *    - If student without group has paymentPlan === 'per_lesson', cycleLength = 1.
 * 
 * 3. Fallback (Individual student without group):
 *    - Use student-level plan or defaults.
 */
export const getStudentCyclePricing = (
  student: Student,
  group?: Group
): CyclePricingResult => {
  // Team13 2026-12-21: corrupt recorded pricing must read as "no
  // price" (0), never as a negative/Infinity amount, and a corrupt
  // cycle length (negative/fractional bundleSize or sessionCount)
  // must not produce a negative/fractional cycleLength that breaks
  // chunking downstream. Valid recorded values pass through exact.
  // Round12: booleans/objects are not recorded pricing — Number(true)
  // priced a cycle at an invented 1/session (recordedMoney rule).
  const sanePrice = (v: unknown): number => {
    // Round27: grouped/Arabic-digit recorded prices ('1,000',
    // '٢٥٠') priced the cycle at 0 via Number() while every other
    // recorded-money reader honoured them.
    const n = parseHumanNumber(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const saneLength = (v: unknown): number | undefined => {
    const n = Math.floor(parseHumanNumber(v));
    return Number.isFinite(n) && n >= 1 ? n : undefined;
  };
  student = {
    ...student,
    bundleSize: saneLength(student.bundleSize),
    customBundlePrice: sanePrice(student.customBundlePrice),
    pricePerLesson: sanePrice(student.pricePerLesson),
  };
  if (group) {
    group = {
      ...group,
      monthlyPackagePrice: sanePrice(group.monthlyPackagePrice),
      pricePerSession: sanePrice(group.pricePerSession),
      sessionCount: saneLength(group.sessionCount),
    } as Group;
  }
  // 1. Group settings take precedence whenever a student belongs to a group
  // UNLESS the student has an explicit custom bundle override with a custom price
  const isGroupPerLessonFlag = group ? isGroupPerLesson(group) : false;
  const isStudentExplicitPerLesson = normToken(student.paymentPlan) === 'per_lesson' || student.bundleSize === 1;

  if (group) {
    const hasExplicitStudentCustomOverride = 
      normToken(student.paymentPlan) === 'custom_bundle' &&
      student.customBundlePrice !== undefined && 
      student.customBundlePrice !== null && 
      student.customBundlePrice > 0;

    if (hasExplicitStudentCustomOverride) {
      const cycleLength = student.bundleSize || group.sessionCount || 4;
      const amountDue = student.customBundlePrice!;
      const pricePerSession = Math.round(amountDue / (cycleLength || 1));
      return { cycleLength, amountDue, pricePerSession, isCustomOverride: true };
    }

    // Student package size >1 (e.g. Taleen 8) wins over per-lesson
    // heuristics unless explicitly per-lesson plan.
    if (normToken(student.paymentPlan) !== 'per_lesson' && (student.bundleSize || 0) > 1) {
      const cycleLength = student.bundleSize!;
      const amountDue = group.monthlyPackagePrice || (group.pricePerSession ? group.pricePerSession * cycleLength : 0);
      return { cycleLength, amountDue, pricePerSession: Math.round(amountDue / cycleLength), isCustomOverride: false };
    }
    if (isGroupPerLessonFlag || isStudentExplicitPerLesson) {
      const cycleLength = 1;
      const pricePerSession = group.pricePerSession || (group.monthlyPackagePrice && group.sessionCount && group.sessionCount > 1 ? Math.round(group.monthlyPackagePrice / group.sessionCount) : (group.monthlyPackagePrice || student.pricePerLesson || 0));
      const amountDue = pricePerSession;
      return { cycleLength, amountDue, pricePerSession, isCustomOverride: false };
    } else {
      const cycleLength = Math.max(2, group.sessionCount || 4);
      const amountDue = group.monthlyPackagePrice || (group.pricePerSession ? group.pricePerSession * cycleLength : 0);
      const pricePerSession = Math.round(amountDue / (cycleLength || 1));
      return { cycleLength, amountDue, pricePerSession, isCustomOverride: false };
    }
  }

  // 2. Individual student without group assignment
  if (
    normToken(student.paymentPlan) === 'per_lesson' || 
    student.bundleSize === 1 ||
    (typeof student.groupId === 'string' && (student.groupId.includes('بالحصة') || student.groupId.toLowerCase().includes('per_lesson'))) ||
    (typeof student.name === 'string' && (student.name.includes('بالحصة') || student.name.toLowerCase().includes('per_lesson'))) ||
    (typeof student.notes === 'string' && (student.notes.includes('بالحصة') || student.notes.toLowerCase().includes('per_lesson')))
  ) {
    const cycleLength = 1;
    const pricePerSession = student.pricePerLesson || 0;
    const amountDue = pricePerSession;
    return { cycleLength, amountDue, pricePerSession, isCustomOverride: true };
  }

  const hasExplicitCustomBundle = normToken(student.paymentPlan) === 'custom_bundle' || 
                                  (student.customBundlePrice !== undefined && student.customBundlePrice !== null && student.customBundlePrice > 0);

  if (hasExplicitCustomBundle) {
    const cycleLength = student.bundleSize || 4;
    const amountDue = student.customBundlePrice || (student.pricePerLesson ? student.pricePerLesson * cycleLength : 0);
    const pricePerSession = Math.round(amountDue / (cycleLength || 1));
    return { cycleLength, amountDue, pricePerSession, isCustomOverride: true };
  }

  // Individual student fallback
  const plan = student.paymentPlan || (student.bundleSize === 8 ? '8_lessons' : student.bundleSize === 12 ? '12_lessons' : '4_lessons');
  const isPerLesson = normToken(plan as string) === 'per_lesson'; // round16
  const cycleLength = isPerLesson ? 1 : (student.bundleSize || (
    normToken(plan as string) === '4_lessons' ? 4 : 
    normToken(plan as string) === '8_lessons' ? 8 : 
    normToken(plan as string) === '12_lessons' ? 12 : 4
  ));
  const pricePerSession = student.pricePerLesson || 0;
  const amountDue = isPerLesson ? pricePerSession : (
    student.customBundlePrice !== undefined && student.customBundlePrice !== null && student.customBundlePrice > 0
      ? student.customBundlePrice
      : pricePerSession * cycleLength
  );

  return { cycleLength, amountDue, pricePerSession, isCustomOverride: false };
};


/**
 * Hang hunt 2026-12-22: AppContext enrichedStudents filtered ALL
 * lessons for EVERY student (71 x full RAM window) on any
 * students/groups/lessons/payments change, and minted a fresh
 * student object each time. Same derivation, indexed once:
 * completed lessons bucketed by group / studentId / studentName
 * (name only where the original predicate consulted it — a lesson
 * with a studentId never matched by name). Bucket entries carry
 * their original index so a lesson matching both group and student
 * counts once, exactly like the single filter pass did.
 */
export function enrichStudentsWithPackageProgress(
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  payments: PaymentRecord[],
): Student[] {
  const studentPaidLessons = new Map<string, Set<string>>();
  (payments || []).forEach(p => {
    if (p && p.status === 'paid' && p.lessonIds && p.lessonIds.length > 0 && p.studentId) {
      let set = studentPaidLessons.get(p.studentId);
      if (!set) { set = new Set<string>(); studentPaidLessons.set(p.studentId, set); }
      p.lessonIds.forEach(id => set!.add(id));
    }
  });
  type Entry = { l: Lesson; idx: number };
  const byGroup = new Map<string, Entry[]>();
  const byStudentId = new Map<string, Entry[]>();
  const byStudentName = new Map<string, Entry[]>();
  (lessons || []).forEach((l, idx) => {
    if (!l || l.status !== 'completed') return;
    const entry = { l, idx };
    const gKey = l.groupId || '';
    const ga = byGroup.get(gKey); if (ga) ga.push(entry); else byGroup.set(gKey, [entry]);
    if (l.studentId) {
      const a = byStudentId.get(l.studentId); if (a) a.push(entry); else byStudentId.set(l.studentId, [entry]);
    } else if (l.studentName) {
      const a = byStudentName.get(l.studentName); if (a) a.push(entry); else byStudentName.set(l.studentName, [entry]);
    }
  });
  const groupById = new Map<string, Group>();
  (groups || []).forEach(g => { if (g && !groupById.has(g.id)) groupById.set(g.id, g); });
  return (students || []).map(st => {
    const grp = groupById.get(st.groupId as string);
    const { cycleLength } = getStudentCyclePricing(st, grp);
    const paidIds = studentPaidLessons.get(st.id);
    const seen = new Set<number>();
    let unbilledCompletedCount = 0;
    const consider = (entry: Entry) => {
      if (seen.has(entry.idx)) return;
      seen.add(entry.idx);
      const l = entry.l;
      const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || 'present';
      if (att === 'absent') return;
      if (paidIds && paidIds.has(l.id)) return;
      unbilledCompletedCount++;
    };
    if (grp) (byGroup.get(grp.id || '') || []).forEach(consider);
    (byStudentId.get(st.id) || []).forEach(consider);
    if (st.name) (byStudentName.get(st.name) || []).forEach(consider);
    const packageProgress = unbilledCompletedCount === 0 ? 0 : (unbilledCompletedCount % cycleLength || cycleLength);
    return { ...st, packageProgress, totalLessonsCount: cycleLength };
  });
}

/**
 * A group has NO usable price when it sets neither a package price nor a
 * per-lesson price. getStudentCyclePricing then returns 0 (never an invented
 * number) so downstream math never crashes — but that 0 must be surfaced to
 * the teacher as "price missing", never shown as if it were a real price.
 * Callers surface these groups as "needs pricing review" (PaymentAlertsCard,
 * parent-portal management page) instead.
 */
export const isGroupMissingPricing = (
  group?: Partial<Group> | null
): boolean => {
  if (!group) return false;
  const hasPackage = recordedMoney(group.monthlyPackagePrice) > 0;
  const hasPerLesson = recordedMoney(group.pricePerSession) > 0;
  return !hasPackage && !hasPerLesson;
};

/**
 * X-P1-7: the per-session price from RECORDED prices only — same branches as
 * getStudentCyclePricing. Returns null when no real price exists anywhere
 * (getStudentCyclePricing returns 0 there), so callers can show a
 * "price missing" state (or prefill 0 in an editable amount field) instead
 * of inventing a number.
 */
export const getRealPricePerSession = (
  student?: Student | null,
  group?: Group | null
): number | null => {
  if (!student && !group) return null;
  // Review23 round3: delegate to the ONE pricing source. The copied
  // branches here had drifted: a student on an 8-lesson bundle inside
  // a 4-session group priced at 100/session in Finance but 200 here
  // (group sessionCount, not the student's bundle), and an explicit
  // per-lesson student inside a package group likewise diverged.
  const pricing = getStudentCyclePricing((student || {}) as Student, group || undefined);
  return Number.isFinite(pricing.pricePerSession) && pricing.pricePerSession > 0
    ? pricing.pricePerSession
    : null;
};

/**
 * S8-63 (eighth review): the NET still owed on a payment record —
 * gross minus what was already paid minus any discount, never below
 * 0. A record with no usable amountDue is 0 (missing prices are 0,
 * never re-priced). Totals must sum THIS, not the gross amountDue:
 * a partially paid / discounted record otherwise inflates the
 * unpaid total by money already collected or forgiven.
 */
export const getPaymentRecordNetRemaining = (p: PaymentRecord): number => {
  if (!p || isDeletedRecord(p)) return 0;
  const gross = recordedMoney(p.amountDue);
  // Team7 2026-12-21: negative/non-finite paid or discount (corrupt
  // import, refund written as negative) inflated the net ABOVE gross.
  // Round27: grouped/Arabic paid/discount read as 0 via Number(),
  // inflating the net still owed; boolean stays 0 (round16).
  const paidRaw = parseHumanNumber(p.amountPaid);
  const discountRaw = parseHumanNumber(p.discountAmount);
  const paid = Number.isFinite(paidRaw) ? Math.max(0, paidRaw) : 0;
  const discount = Number.isFinite(discountRaw) ? Math.max(0, discountRaw) : 0;
  return Math.max(0, Math.round((gross - paid - discount) * 100) / 100);
};

/**
 * Review 2026-12-16 (#23): is this record's money actually due by
 * `todayStr`? 'not_yet' cycles and future-dated records are not yet
 * due and must not inflate the reports' remaining total.
 */
export const isPaymentRecordDueBy = (p: PaymentRecord, todayStr: string): boolean => {
  if (!p || isDeletedRecord(p) || normToken(p.status) === 'paid' || normToken(p.status) === 'exempted') return false; // round16
  if (normToken(p.status) === 'not_yet') return false;
  // Team7 2026-12-21: legacy records carry DD/MM/YYYY dueDates;
  // lexicographic compare read 28/11/2026 as after 2026-12-21.
  // Review23 round3: substring(0,10) dropped a zoned dueDate's zone,
  // and a variant todayStr compared raw against the normalized due.
  const due = normalizeDateToISO(String(p.dueDate || '')) || '';
  return !due || due <= (normalizeDateToISO(String(todayStr || '')) || todayStr);
};

/**
 * Review20 money P2: Reports' unpaid contributions — the same debt
 * Finance counts, never a raw record sum. Excludes future-cycle
 * advance-remainder credit (pending, money paid, no lessons — credit
 * toward lessons not yet taken, not debt today), records of
 * archived/deleted/unknown students (archived = doesn't exist), and
 * prorates overlapping pending records to their fresh-lesson share
 * (paid coverage first), exactly like the banner. Each contribution
 * keeps its record so callers can bucket it by week. Pure.
 */
export const getReportUnpaidContributions = (
  payments: PaymentRecord[],
  students: Student[] = [],
  todayStr: string
): { record: PaymentRecord; amount: number }[] => {
  const liveStudentIds = new Set(
    (students || []).filter(st => isLiveActiveRecord(st)).map(st => trimId(st.id))
  );
  const realIdsOf = (p: PaymentRecord): string[] =>
    realLessonIds([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]);
  const coveredByStudent = new Map<string, Set<string>>();
  const cover = (studentId: string | undefined, ids: string[]) => {
    const key = trimId(studentId);
    if (!key || ids.length === 0) return;
    if (!coveredByStudent.has(key)) coveredByStudent.set(key, new Set());
    ids.forEach(id => coveredByStudent.get(key)!.add(id));
  };
  // Review23 round9: duplicate payment rows (same id, sync echo)
  // with no lesson ids to prorate by counted twice in Reports
  // unpaid — banner/forecast/FIFO dedupe by id (round8), this did
  // not. First live row wins.
  const seenReportPaymentIds = new Set<string>();
  const safePayments = (payments || []).filter(p => {
    if (!p || isDeletedRecord(p) || !trimId(p.id)) return true;
    if (seenReportPaymentIds.has(trimId(p.id))) return false;
    seenReportPaymentIds.add(trimId(p.id));
    return true;
  });
  for (const p of safePayments) {
    if (!p || isDeletedRecord(p)) continue;
    if (normToken(p.status) === 'paid' || normToken(p.status) === 'exempted' || normToken(p.paymentType) === 'exemption') { // round16
      cover(p.studentId, realIdsOf(p));
    }
  }
  const contributions: { record: PaymentRecord; amount: number }[] = [];
  for (const p of safePayments) {
    if (!p || !isPaymentRecordDueBy(p, todayStr)) continue;
    if (normToken(p.paymentType) === 'advance_payment' || normToken(p.paymentType) === 'exemption') continue; // round16
    // Archived/deleted/ghost student: Finance and reminders exclude
    // them; Reports must not resurrect their debt. (Only judged when
    // a student list is known.)
    // Team7 2026-12-21: judge by whether a student list was GIVEN,
    // not by how many are live — when every student was archived the
    // live set was empty and their debt resurrected in Reports.
    // Live Team A: empty roster after cleanup is still a known
    // roster — a record naming a student not on it is ghost debt.
    if (Array.isArray(students) && trimId(p.studentId) && !liveStudentIds.has(trimId(p.studentId))) continue;
    if (Array.isArray(students) && students.length > 0 && !trimId(p.studentId)) continue;
    const ids = realIdsOf(p);
    // Future-cycle advance remainder: pending cash with no lessons.
    // Money unity 2026-12-22 (team 3/12): mirror the Finance banner
    // rule — the orphan-remainder shape is advanceAmount cash with
    // NO lessons, and a remainder that later gains lessonDates labels
    // is still credit. Reports counted its net (400-50=350) as unpaid
    // debt while the overview correctly showed 0 due.
    if (['pending', 'not_yet'].includes(normToken(p.status))
      && ids.length === 0
      && (recordedMoney((p as any).advanceAmount) > 0
        || (recordedMoney(p.amountPaid) > 0 && (p.lessonDates || []).length === 0))) continue;
    const net = getPaymentRecordNetRemaining(p);
    if (net <= 0) continue;
    let amount = net;
    if (ids.length > 0 && trimId(p.studentId)) {
      const covered = coveredByStudent.get(trimId(p.studentId));
      const fresh = covered ? ids.filter(id => !covered.has(id)) : ids;
      if (fresh.length === 0) continue;
      amount = Math.round((net * fresh.length / ids.length) * 100) / 100;
      cover(p.studentId, fresh);
    }
    if (amount > 0) contributions.push({ record: p, amount });
  }
  return contributions;
};

export const isAdvanceCreditPaymentRecord = (p: PaymentRecord): boolean => {
  if (!p || isDeletedRecord(p) || normToken(p.status) !== 'paid') return false; // round16
  if (normToken(p.paymentType) === 'advance_payment') return true;
  const hasRealLessonIds = realLessonIds([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]).length > 0;
  if (normToken(p.paymentType) || hasRealLessonIds) return false;
  const notes = typeof p.notes === 'string' ? p.notes : '';
  return recordedCount(p.bundleSize) > 0
    && notes.includes('مقدم')
    && !notes.includes('تسوية')
    && !notes.includes('التسوية');
};

/**
 * N11 (third-pass 2026-12-07): link lessons that were paid through another
 * record onto the student's advance-credit record(s), consuming the credit
 * once. Advance credit is re-derived from `bundleSize` on every computation
 * with no consumption tracking, so waived lessons paid elsewhere used to
 * re-apply the same credit to the next unpaid lessons. Only lessons dated
 * on/after the advance purchase can have been waived by it, and a lesson
 * already linked to any advance record is never linked twice. Lessons with
 * no date evidence are left unlinked rather than guessed.
 */
export const linkPaidLessonsToAdvanceCredit = (
  payments: PaymentRecord[],
  studentId: string,
  lessonIds: string[],
  lessons: Lesson[],
  wrapMutationFn: <T>(item: T) => T = (x) => x
): PaymentRecord[] => {
  const realIds = realLessonIds(lessonIds);
  if (realIds.length === 0) return payments;
  const lessonById = new Map<string, Lesson>();
  (lessons || []).forEach(l => { if (l && trimId(l.id)) lessonById.set(trimId(l.id), l); });
  // Review23 round8: a duplicate advance row (same id) took a
  // second lesson and overwrote the first link in the updates map,
  // so the first paid lesson never consumed credit.
  const seenLinkAdvanceIds = new Set<string>();
  const advanceRecs = payments
    .filter(p => {
      if (!p || trimId(p.studentId) !== trimId(studentId) || !isAdvanceCreditPaymentRecord(p)) return false;
      if (trimId(p.id)) {
        if (seenLinkAdvanceIds.has(trimId(p.id))) return false;
        seenLinkAdvanceIds.add(trimId(p.id));
      }
      return true;
    })
    .slice()
    // Review23 round4: raw order consumed the NEWER December
    // DD.MM.YYYY advance before the older November ISO one.
    .sort((a, b) =>
      (normalizeDateToISO(a.paidDate || a.createdAt || '') || '9999-99-99')
        .localeCompare(normalizeDateToISO(b.paidDate || b.createdAt || '') || '9999-99-99'));
  if (advanceRecs.length === 0) return payments;
  // A lesson already linked to any advance record of this student is
  // already consumed — never link it twice.
  const alreadyLinked = new Set<string>();
  advanceRecs.forEach(p => realLessonIds(p.lessonIds).forEach(id => alreadyLinked.add(id)));
  const unlinkedIds = realIds.filter(id => !alreadyLinked.has(id));
  if (unlinkedIds.length === 0) return payments;

  let remaining = [...unlinkedIds];
  const updates = new Map<string, string[]>();
  // B2: a linked ID consumes one credit across records too —
  // duplicates (within/across) must not shrink capacity again.
  const seenLinkedAcrossAdvances = new Set<string>();
  for (const adv of advanceRecs) {
    let linkedCount = 0;
    realLessonIds(adv.lessonIds).forEach(id => {
      if (seenLinkedAcrossAdvances.has(id)) return;
      seenLinkedAcrossAdvances.add(id);
      linkedCount += 1;
    });
    if (remaining.length === 0) break;
    const capacity = Math.max(0, recordedCount(adv.bundleSize) - linkedCount);
    if (capacity <= 0) continue;
    const advStart = normalizeDateToISO(adv.paidDate || adv.createdAt || '') || '';
    const take: string[] = [];
    const still: string[] = [];
    for (const id of remaining) {
      if (take.length >= capacity) { still.push(id); continue; }
      const lesson = lessonById.get(id);
      if (!lesson) { still.push(id); continue; }
      // B2: cancelled/deleted, absent and exempted lessons consume
      // no credit; no date evidence (lesson or advance) is left
      // unlinked rather than guessed, as documented above.
      if (isDeletedRecord(lesson) || normToken(lesson.status) === 'cancelled') { still.push(id); continue; }
      const att = entryForStudent(lesson.report?.studentAttendance, studentId)
        || lesson.report?.attendanceStatus || 'present';
      if (normToken(att) === 'absent') { still.push(id); continue; }
      const entry: any = entryForStudent(lesson.studentPayments, studentId)
        || entryForStudent(lesson.report?.studentPayments, studentId);
      if (normToken(lesson.paymentStatus) === 'exempted' || normToken(lesson.report?.paymentStatus) === 'exempted'
        || normToken(entry?.paymentStatus) === 'exempted' || normToken(entry?.status) === 'exempted') {
        still.push(id); continue;
      }
      const lessonIso = normalizeDateToISO(lesson.date || '') || '';
      if (!advStart || !lessonIso || lessonIso < advStart) { still.push(id); continue; }
      // Group scope: another named group's lesson never consumes this
      // advance (a solo lesson may).
      if (trimId(adv.groupId) && trimId(lesson.groupId) && trimId(adv.groupId) !== trimId(lesson.groupId)) { still.push(id); continue; }
      take.push(id);
    }
    if (take.length > 0) updates.set(adv.id, [...(adv.lessonIds || []), ...take]);
    remaining = still;
  }
  if (updates.size === 0) return payments;
  return payments.map(p => updates.has(p.id)
    ? wrapMutationFn({ ...p, lessonIds: updates.get(p.id)! } as PaymentRecord)
    : p);
};

/**
 * Calculates prepaid/advance lesson credits for a student.
 */
export const getStudentAdvanceLessonCredits = (
  studentId: string,
  payments: PaymentRecord[],
  lessons: Lesson[],
  studentName?: string,
  student?: Student | null,
  // CROSS165-X8: current pricing heals bundleSize:0 advances here too
  // (advanceCreditCapacity) — the badge showed 0 remaining while the
  // due engine/portal already spent that cash on lessons.
  pricing?: { amountDue: number; cycleLength: number } | null
): { totalAdvanceLessons: number; usedLessons: number; remainingAdvanceLessons: number } => {
  // Review23 round8: duplicate payment rows (same id, sync echo)
  // doubled the advance capacity — gains/ledger/unpaid-singles
  // dedupe by id (rounds 5/6), the credit badge did not.
  const seenCreditPaymentIds = new Set<string>();
  const activePayments = (payments || []).filter(p => {
    if (!p || isDeletedRecord(p)) return false;
    if (trimId(p.id)) {
      if (seenCreditPaymentIds.has(trimId(p.id))) return false;
      seenCreditPaymentIds.add(trimId(p.id));
    }
    return (trimId(p.studentId) === trimId(studentId) || (!!studentName && p.studentName === studentName)) &&
      normToken(p.status) === 'paid';
  });
  // P2-13 (review 2026-12-15): earliest advance first, so a lesson ID
  // linked on several records is assigned to the FIRST of them.
  const advancePayments = activePayments
    .filter(isAdvanceCreditPaymentRecord)
    .slice()
    .sort((a, b) =>
      (normalizeDateToISO(a.paidDate || a.createdAt || '') || '9999-99-99')
        .localeCompare(normalizeDateToISO(b.paidDate || b.createdAt || '') || '9999-99-99') ||
      String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
    );

  const totalAdvanceLessons = advancePayments.reduce(
    (sum, p) => sum + advanceCreditCapacity(p, pricing), 0);
  if (totalAdvanceLessons <= 0) {
    return { totalAdvanceLessons: 0, usedLessons: 0, remainingAdvanceLessons: 0 };
  }

  const lessonById = new Map<string, Lesson>();
  (lessons || []).forEach(l => {
    if (l && trimId(l.id) && !lessonById.has(trimId(l.id))) lessonById.set(trimId(l.id), l);
  });
  // A group lesson from before the student joined that group consumes
  // no credit (needs the student record; without it join dates are
  // unknown and the old behaviour stands for legacy callers).
  const isPreJoin = (lessonId: string): boolean => {
    const lesson = lessonById.get(lessonId);
    return Boolean(lesson && student && isLessonBeforeStudentJoinedGroup(lesson, student));
  };

  // Exclude lessons that are already paid by regular (non-advance) paid invoices or direct lesson payment
  const regularPaidLessonIds = new Set<string>();
  activePayments.forEach(p => {
    if (normToken(p.paymentType) === 'advance_payment') return;
    realLessonIds([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])])
      .forEach(id => regularPaidLessonIds.add(id));
  });

  // N9-F8: group lessons carry no studentId, so they never counted as
  // used credit — the badge overstated the remaining credit. A group
  // lesson counts when it belongs to a group the advance was bought for
  // (the advance record's groupId), with the same attendance + date gates
  // calculateDuePaymentCycles applies. The advance group ids are hoisted
  // out of the per-lesson filter.
  const advanceGroupIds = new Set(
    advancePayments.map(p => trimId(p.groupId)).filter(Boolean)
  );

  // N11 (third-pass 2026-12-07): lessons already linked onto an advance
  // record (paid through another record) have consumed the credit.
  // P2-13: a lesson ID linked more than once — within one record or
  // across records — consumes ONE credit, and a pre-join linked lesson
  // consumes none. Per-record buckets (tenth review P2): a lesson
  // consumes only an advance bought on/before it, in its group — never
  // pooled credit from a later purchase or another group.
  const linkedSeen = new Set<string>();
  const buckets = advancePayments.map(p => {
    let linkedHere = 0;
    realLessonIds(p.lessonIds).forEach(id => {
      if (linkedSeen.has(id)) return;
      linkedSeen.add(id);
      if (!isPreJoin(id)) linkedHere += 1;
    });
    return {
      capacity: Math.max(0, advanceCreditCapacity(p, pricing) - linkedHere),
      startIso: normalizeDateToISO(p.paidDate || p.createdAt || '') || '9999-99-99',
      groupId: trimId(p.groupId)
    };
  });
  const linkedAdvanceLessonCount = advancePayments.reduce(
    (sum, p, i) => sum + Math.max(0, advanceCreditCapacity(p, pricing) - buckets[i].capacity),
    0
  );

  // Count attended completed UNPAID lessons strictly for THIS student on or after the advance payment date.
  // P2-13: duplicate lesson rows count once, a linked lesson never also
  // counts as unlinked consumption, and a pre-join group lesson never
  // consumes credit.
  const seenLessonIds = new Set<string>();
  const completedLessons = (lessons || []).filter(l => {
    if (!l || !trimId(l.id) || seenLessonIds.has(trimId(l.id))) return false;
    seenLessonIds.add(trimId(l.id));
    if (isDeletedRecord(l)) return false;
    if (normToken(l.status) !== 'completed') return false;
    if (normToken(l.paymentStatus) === 'exempted' || normToken(l.report?.paymentStatus) === 'exempted') return false;
    // B2: a future-dated completed lesson has not happened — the due
    // engine excludes it, so it consumes no credit yet; a per-student
    // exempted entry likewise consumes none (top-level stamp only
    // was checked, so an exempted student in a group lesson ate it).
    const lessonIso = normalizeDateToISO(l.date || '');
    if (lessonIso && lessonIso > formatLocalDate()) return false;
    const exemptEntry: any = entryForStudent(l.studentPayments, studentId)
      || entryForStudent(l.report?.studentPayments, studentId);
    if (normToken(exemptEntry?.paymentStatus) === 'exempted' || normToken(exemptEntry?.status) === 'exempted') return false;
    if (regularPaidLessonIds.has(trimId(l.id)) || linkedSeen.has(trimId(l.id))) return false;
    if (student && isLessonBeforeStudentJoinedGroup(l, student)) return false;
    const sp = entryForStudent(l.studentPayments, studentId);
    const repSp = entryForStudent(l.report?.studentPayments, studentId) as any;
    if (
      normToken(sp?.paymentStatus) === 'paid' ||
      (sp as any)?.status === 'paid' ||
      normToken(repSp?.paymentStatus) === 'paid' ||
      normToken(repSp?.status) === 'paid' ||
      (!trimId(l.groupId) && (normToken(l.paymentStatus) === 'paid' || normToken(l.report?.paymentStatus) === 'paid'))
    ) {
      return false;
    }
    const isOwnSoloLesson = trimId(l.studentId) === trimId(studentId) || (!!studentName && l.studentName === studentName);
    const isOwnGroupLesson = Boolean(trimId(l.groupId)) && advanceGroupIds.has(trimId(l.groupId));
    if (!isOwnSoloLesson && !isOwnGroupLesson) return false;
    const att = entryForStudent(l.report?.studentAttendance, studentId) || l.report?.attendanceStatus || 'present';
    if (normToken(att) === 'absent') return false;
    return true;
  });

  let consumedUnlinked = 0;
  for (const l of [...completedLessons].sort(compareLessonsChronologically)) {
    const iso = normalizeDateToISO(l.date || '') || '';
    const bucket = buckets.find(b => b.capacity > 0 && iso && iso >= b.startIso &&
      !(b.groupId && trimId(l.groupId) && b.groupId !== trimId(l.groupId)));
    if (bucket) { bucket.capacity--; consumedUnlinked++; }
  }
  const usedLessons = Math.min(totalAdvanceLessons, linkedAdvanceLessonCount + consumedUnlinked);
  const remainingAdvanceLessons = Math.max(0, totalAdvanceLessons - usedLessons);

  return { totalAdvanceLessons, usedLessons, remainingAdvanceLessons };
};

/**
 * S8-59 (eighth review): which of a student's completed-but-unbilled
 * lessons stay BILLABLE after prepaid (advance) credit — the same
 * time-gated rule calculateDuePaymentCycles applies (H7/N11), for the
 * in-progress cycle list that used to `slice(remainingPrepaid)` off
 * the OLDEST lessons regardless of date, swallowing lessons completed
 * BEFORE the advance was bought. Credit only covers lessons dated
 * on/after the earliest unlinked advance purchase, in chronological
 * order, up to the credited count minus lessons already linked onto
 * an advance record and minus credit already consumed by post-purchase
 * lessons paid through another record (legacy waived-then-paid).
 * Candidates are returned in their given (chronological) order.
 */
export const applyAdvanceCreditCoverage = (
  studentId: string,
  payments: PaymentRecord[],
  allLessons: Lesson[],
  candidateLessons: Lesson[],
  // FIX165 (team29 P2): current pricing heals a bundleSize:0 advance
  // taken while no price was recorded — its cash buys whole lessons
  // at that price, exactly as calculateDuePaymentCycles derives it.
  pricing?: { amountDue: number; cycleLength: number }
): Lesson[] => {
  // Review23 round8: duplicate payment rows (same id, sync echo)
  // doubled every bucket's capacity, so one prepaid lesson covered
  // two billable lessons. First live row wins, as in gains/ledger.
  const seenCoveragePaymentIds = new Set<string>();
  const activePayments = (payments || []).filter(p => {
    if (!p || isDeletedRecord(p)) return false;
    if (trimId(p.id)) {
      if (seenCoveragePaymentIds.has(trimId(p.id))) return false;
      seenCoveragePaymentIds.add(trimId(p.id));
    }
    return true;
  });
  const advancePayments = activePayments.filter(p =>
    trimId(p.studentId) === trimId(studentId) && isAdvanceCreditPaymentRecord(p)
  );
  if (advancePayments.length === 0) return candidateLessons;
  const advanceLinkedIds = new Set<string>();
  advancePayments.forEach(p => realLessonIds(p.lessonIds).forEach(id => advanceLinkedIds.add(id)));
  // Per-record buckets (tenth review P2): credit covers only lessons
  // on/after THAT advance's purchase, in THAT advance's group — never
  // pooled by the earliest purchase across groups.
  interface Bucket { capacity: number; startIso: string; created: string; groupId: string }
  // B2: duplicate linked IDs (within/across advances) consume one
  // credit total — earliest purchase claims the link first.
  const seenCoverageLinkedIds = new Set<string>();
  const buckets: Bucket[] = advancePayments
    .slice()
    .sort((a, b) =>
      (normalizeDateToISO(a.paidDate || a.createdAt || '') || '9999-99-99')
        .localeCompare(normalizeDateToISO(b.paidDate || b.createdAt || '') || '9999-99-99')
      || String(a.createdAt || a.paidDate || '').localeCompare(String(b.createdAt || b.paidDate || '')))
    .map(p => {
      let linkedHere = 0;
      realLessonIds(p.lessonIds).forEach(id => {
        if (seenCoverageLinkedIds.has(id)) return;
        seenCoverageLinkedIds.add(id);
        linkedHere += 1;
      });
      return {
        capacity: Math.max(0, advanceCreditCapacity(p, pricing) - linkedHere),
        startIso: normalizeDateToISO(p.paidDate || p.createdAt || '') || '9999-99-99',
        created: p.createdAt || p.paidDate || '',
        groupId: trimId(p.groupId)
      };
    })
    .filter(b => b.capacity > 0);
  if (buckets.length === 0) return candidateLessons;
  const consume = (lesson: Lesson, coveringCreated?: string): boolean => {
    const iso = normalizeDateToISO(lesson.date || '') || '';
    const bucket = buckets.find(b => b.capacity > 0 && iso && iso >= b.startIso &&
      !(b.groupId && trimId(lesson.groupId) && b.groupId !== trimId(lesson.groupId)) &&
      !(coveringCreated !== undefined && b.created && coveringCreated < b.created));
    if (!bucket) return false;
    bucket.capacity--;
    return true;
  };

  // Legacy consumption (mirrors the due-cycle N11 rule): a post-purchase
  // lesson already paid through another record — and therefore NOT in
  // the candidate list — consumed one credit. A covering record created
  // before the advance does not consume (billed before credit existed);
  // exempted lessons never consume.
  const candidateIds = new Set(candidateLessons.map(l => trimId(l?.id)).filter(Boolean));
  const candidateSet = new Set<Lesson>(candidateLessons);
  const lessonById = new Map<string, Lesson>();
  (allLessons || []).forEach(l => { if (l && trimId(l.id)) lessonById.set(trimId(l.id), l); });
  const consumedIds = new Set<string>();
  const legacy: { lesson: Lesson; coveringCreated?: string }[] = [];
  activePayments.forEach(p => {
    if (trimId(p.studentId) !== trimId(studentId) || normToken(p.status) !== 'paid') return;
    if (normToken(p.paymentType) === 'advance_payment' || normToken(p.paymentType) === 'exemption') return;
    realLessonIds([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])])
      .forEach(id => {
        if (candidateIds.has(id) || advanceLinkedIds.has(id) || consumedIds.has(id)) return;
        const lesson = lessonById.get(id);
        if (!lesson || isDeletedRecord(lesson) || normToken(lesson.status) !== 'completed') return;
        if (normToken(lesson.paymentStatus) === 'exempted') return;
        consumedIds.add(id);
        legacy.push({ lesson, coveringCreated: p.createdAt || p.paidDate || '' });
      });
  });
  // Lesson-level paid entries with no covering record (due-cycle parity).
  (allLessons || []).forEach(l => {
    if (!l || isDeletedRecord(l) || normToken(l.status) !== 'completed' || candidateSet.has(l)
      || (trimId(l.id) && candidateIds.has(trimId(l.id)))) return;
    if (advanceLinkedIds.has(trimId(l.id)) || consumedIds.has(trimId(l.id))) return;
    const entry: any = entryForStudent(l.studentPayments, studentId) || entryForStudent(l.report?.studentPayments, studentId);
    const entryPaid = normToken(entry?.paymentStatus) === 'paid' || normToken(entry?.status) === 'paid';
    const soloPaid = !trimId(l.groupId) && trimId(l.studentId) === trimId(studentId) &&
      (normToken(l.paymentStatus) === 'paid' || normToken(l.report?.paymentStatus) === 'paid');
    if (!entryPaid && !soloPaid) return;
    if (normToken(entry?.paymentStatus) === 'exempted' || normToken(entry?.status) === 'exempted') return;
    if (trimId(l.id)) consumedIds.add(trimId(l.id));
    legacy.push({ lesson: l });
  });
  // Allocate chronologically across legacy-paid and candidate lessons
  // together, so a later legacy lesson cannot steal an earlier
  // candidate's credit.
  // Review23 round8: covered candidates keyed by id — one credit
  // covering an id-less candidate added `undefined` and hid EVERY
  // id-less candidate. Identity, not id.
  const coveredCandidates = new Set<Lesson>();
  // B2: an exempted lesson is not billable and consumes no credit —
  // it must not steal the credit from the billable lesson after it
  // (per-student entry included, not only the top-level stamp).
  const isExemptedForStudent = (lesson: Lesson): boolean => {
    const entry: any = entryForStudent(lesson.studentPayments, studentId)
      || entryForStudent(lesson.report?.studentPayments, studentId);
    return normToken(lesson.paymentStatus) === 'exempted'
      || normToken(lesson.report?.paymentStatus) === 'exempted'
      || normToken(entry?.paymentStatus) === 'exempted' || normToken(entry?.status) === 'exempted';
  };
  [
    ...legacy.map(x => ({ ...x, candidate: false })),
    ...candidateLessons.map(lesson => ({ lesson, coveringCreated: undefined as string | undefined, candidate: true }))
  ]
    .sort((a, b) => compareLessonsChronologically(a.lesson, b.lesson))
    .forEach(({ lesson, coveringCreated, candidate }) => {
      if (isExemptedForStudent(lesson)) {
        if (candidate) coveredCandidates.add(lesson);
        return;
      }
      if (consume(lesson, coveringCreated) && candidate) coveredCandidates.add(lesson);
    });
  return candidateLessons.filter(l => !coveredCandidates.has(l));
};

export interface AdvanceFifoAllocationInput {
  studentId: string;
  studentName: string;
  groupId: string;
  groupName: string;
  numberOfLessons: number;
  amount: number;
  accountId?: string;
  notes?: string;
  todayStr?: string;
  paymentId?: string;
}

export interface AdvanceFifoAllocationResult {
  updatedPayments: PaymentRecord[];
  fullySettledLessonIds: string[];
  allocatedToDebtAmount: number;
  excessAdvanceAmount: number;
  excessAdvanceLessons: number;
  advancePaymentRecord: PaymentRecord | null;
  primaryPaymentRecordId: string;
}

/**
 * P6: Allocates an advance payment across the student's oldest due/pending debts first (FIFO),
 * preserving any unpaid remainder on partially settled debts, and converting ONLY the excess
 * cash amount into prepaid advance lesson credit (`bundleSize` & `advanceAmount`).
 * Never deducts the same money from debt AND counts it again as advance lesson credit.
 */
export const allocateAdvancePaymentFifo = (
  input: AdvanceFifoAllocationInput,
  currentPayments: PaymentRecord[],
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  wrapMutationFn: <T>(item: T) => T = (x) => x
): AdvanceFifoAllocationResult => {
  // Review23 round4: a variant todayStr was WRITTEN as paidDate/dueDate.
  const today = normalizeDateToISO(String(input.todayStr || '')) || formatLocalDate();
  const safeTotalAmount = Math.round(recordedMoney(input.amount) * 100) / 100;
  // S8-60 (eighth review): a zero/negative "advance" is no payment at
  // all — it must not materialize due cycles into debt records, flip
  // any status, or create credit. Return the payments untouched.
  if (safeTotalAmount <= 0) {
    return {
      updatedPayments: currentPayments,
      fullySettledLessonIds: [],
      allocatedToDebtAmount: 0,
      excessAdvanceAmount: 0,
      excessAdvanceLessons: 0,
      advancePaymentRecord: null,
      primaryPaymentRecordId: input.paymentId || ''
    };
  }
  // Sandbox 2026-12-22: every record this one cash receipt touches
  // or mints (FIFO-settled debts, advance credit, remainder) shares
  // this collection id, so gains count ONE payment for it.
  const collectionId = input.paymentId || `pay_adv_${input.studentId}_${Date.now()}`;
  const student = (students || []).find(s => s && trimId(s.id) === trimId(input.studentId));
  const group = (groups || []).find(g => g && trimId(g.id) === (trimId(input.groupId) || trimId(student?.groupId)));
  // H7 (2026-12-06): advance credit is bought with MONEY at the RECORDED
  // per-lesson price — never by count. The old unit price (amount /
  // requestedLessons) let a small payment for N lessons credit all N
  // lessons, and the due computation then dropped N completed lessons from
  // billing. With no recorded price the cash buys 0 lessons now — no
  // phantom credit — but survives as future-cycle cash credit (P6
  // below) instead of stranding on a bundleSize:0 advance record.
  const effectiveAdvanceUnitPrice = student ? (getRealPricePerSession(student, group) ?? 0) : 0;

  // Materialize any due cycles that don't yet have an explicit PaymentRecord in currentPayments
  // A needsPricingReview cycle's amount excludes lessons whose fee is
  // unknown — materializing and FIFO-settling it at that incomplete
  // sum erases the unknown fee. Its cash stays excess advance credit
  // until the price is recorded (manual Finance / SMS block it too).
  const currentDueCycles = calculateDuePaymentCycles(students, groups, lessons, currentPayments)
    .filter(c => trimId(c.studentId) === trimId(input.studentId) && !boolishFlag(c.needsPricingReview) && recordedMoney(c.amountDue) > 0);

  let workingPayments = [...currentPayments];
  const existingRecordIds = new Set(workingPayments.map(p => trimId(p?.id)));

  currentDueCycles.forEach((cycle, idx) => {
    if (!trimId(cycle.existingPaymentRecordId) || !existingRecordIds.has(trimId(cycle.existingPaymentRecordId))) {
      // Determine earliest lesson date for deterministic FIFO sorting
      const cycleLessons = lessons
        .filter(l => l && cycle.lessonIds.map(trimId).includes(trimId(l.id)))
        .sort(compareLessonsChronologically);
      const earliestDate = normalizeDateToISO(cycleLessons[0]?.date || '') || today; // round4: variant lesson date written raw
      const matId = trimId(cycle.existingPaymentRecordId) || `pay_due_${input.studentId}_${cycleLessons[0]?.id || idx}_${Date.now()}`;
      if (!existingRecordIds.has(matId)) {
        existingRecordIds.add(matId);
        workingPayments.push(wrapMutationFn({
          id: matId,
          studentId: input.studentId,
          studentName: input.studentName || student?.name || 'Schüler',
          groupId: cycle.groupId || input.groupId,
          groupName: cycle.groupName || input.groupName,
          bundleSize: cycle.cycleLength,
          amountDue: cycle.originalAmountDue ?? cycle.amountDue,
          amountPaid: cycle.amountPaid ?? 0,
          discountAmount: cycle.discountAmount ?? 0,
          remainingBalance: cycle.amountDue,
          dueDate: earliestDate,
          status: 'pending',
          lessonDates: cycle.lessonDates,
          lessonIds: cycle.lessonIds,
          paymentType: cycle.cycleLength > 1 ? 'package_bundle' : 'lesson_fee',
          notes: 'استحقاق دورة مكتملة',
          createdAt: `${earliestDate}T00:00:00.000Z`
        } as PaymentRecord));
      }
    }
  });

  // Find all unpaid/pending/partial debt records for this student, sorted oldest-first (FIFO)
  // M41 (2026-12-06): the remaining debt is ALWAYS computed from the
  // record's own amounts (gross − paid − discount). A stored
  // remainingBalance is a cache that goes stale after a price change;
  // trusting it let FIFO over-allocate (new amountPaid above amountDue,
  // swallowing cash that should have become advance credit) or
  // under-allocate and leave debt unsettled. The allocation loop below
  // recomputes remainingBalance from the same formula on every write, so
  // the stored value is re-derived, never trusted.
  // Team7 2026-12-21: same clamped net as every other surface —
  // negative paid/discount let FIFO allocate above the gross.
  const getRecordRemainingDebt = (p: PaymentRecord): number =>
    getPaymentRecordNetRemaining(p);

  const getRecordFifoSortKey = (p: PaymentRecord): string => {
    const fifoIds = realLessonIds([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]);
    if (fifoIds.length > 0) {
      const matched = (lessons || [])
        .filter(l => l && fifoIds.includes(trimId(l.id)))
        .sort(compareLessonsChronologically);
      if (matched.length > 0) {
        return `${normalizeDateToISO(matched[0].date) || '9999-99-99'}_${normalizeTime(matched[0].time) || '00:00'}_${p.id}`; // round4: '5 PM' sorted after 17:30 raw
      }
    }
    const isoDue = normalizeDateToISO(p.dueDate || '') || '9999-99-99';
    return `${isoDue}_${p.createdAt || ''}_${p.id}`;
  };

  const debtIndices = workingPayments
    .map((p, idx) => ({ p, idx, rem: getRecordRemainingDebt(p) }))
    .filter(({ p, rem }) => {
      if (!p || isDeletedRecord(p) || trimId(p.studentId) !== trimId(input.studentId)) return false;
      const st = normToken(p.status);
      if (st === 'paid' || st === 'exempted' || normToken(p.paymentType) === 'exemption' || normToken(p.paymentType) === 'advance_payment') {
        return false;
      }
      // Review 2026-12-15 P1-6: an orphan advance-remainder record
      // (pending, money already paid in, NO lessons) is future-cycle
      // credit, not a debt. Allocating FIFO cash to it flipped it
      // 'paid' with no lessons and the completed cycle then billed
      // in full again (double billing).
      const realIds = realLessonIds([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]);
      if (realIds.length === 0 && recordedMoney(p.advanceAmount) > 0) return false;
      // All-cancelled record (2026-12-20): every real lesson cancelled
      // or deleted bills nothing — FIFO cash must not settle it (the
      // due computation already excludes it; this path paid it and
      // shrank the excess advance credit). Unknown ids (pruned
      // history) are not cancelled evidence.
      if (realIds.length > 0 && realIds.every(id => {
        const l = (lessons || []).find(x => x && trimId(x.id) === id);
        return Boolean(l && (isDeletedRecord(l) || normToken(l.status) === 'cancelled'));
      })) return false;
      return rem > 0;
    })
    .sort((a, b) => getRecordFifoSortKey(a.p).localeCompare(getRecordFifoSortKey(b.p)))
    // Review23 round8: duplicate debt rows (same id, no lesson ids
    // to prorate by) each took FIFO cash — one debt settled twice
    // and the excess advance credit shrank by the duplicate.
    .filter(({ p }, _i, arr) => !trimId(p.id) || arr.findIndex(x => trimId(x.p.id) === trimId(p.id)) === _i);

  // Review21: overlapping/duplicate open records are ONE debt. Two
  // pending records billing the same lessons (or lessons already paid/
  // exempted through another record) each took FIFO cash, so one
  // advance settled the same cycle twice and the excess credit
  // shrank. Cap each record, oldest first, to its fresh-lesson share
  // (the P2-18 prorate every other surface applies); a fully covered
  // record takes nothing and is left untouched. Records with no real
  // lesson ids carry no overlap evidence and keep their full debt.
  const fifoCoveredLessonIds = new Set<string>();
  workingPayments.forEach(p => {
    if (!p || isDeletedRecord(p) || trimId(p.studentId) !== trimId(input.studentId)) return;
    if (normToken(p.status) === 'paid' || normToken(p.status) === 'exempted' || normToken(p.paymentType) === 'exemption') {
      realLessonIds([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])])
        .forEach(id => fifoCoveredLessonIds.add(id));
    }
  });
  // CrossB: a record already holding cash/discount for these lessons
  // claims them first in the cap — otherwise an older duplicate
  // pending record took the full advance while the partial record's
  // collected cash double-billed the same cycle (excess never credited).
  const capOrder = [...debtIndices].sort((a, b) =>
    (recordedMoney(b.p.amountPaid) + recordedMoney(b.p.discountAmount))
    - (recordedMoney(a.p.amountPaid) + recordedMoney(a.p.discountAmount)));
  for (const item of capOrder) {
    const realIds = realLessonIds([...(item.p.lessonIds || []), ...(item.p.lessonId ? [item.p.lessonId] : [])]);
    if (realIds.length === 0) continue;
    // B2: known cancelled/deleted lessons are not fresh debt — FIFO
    // cash must not allocate to their share (all-cancelled records
    // already excluded above; partially-cancelled prorate here).
    const freshIds = realIds.filter(id => !fifoCoveredLessonIds.has(id)
      && !(() => {
        const l = (lessons || []).find(x => x && trimId(x.id) === id);
        return Boolean(l && (isDeletedRecord(l) || normToken(l.status) === 'cancelled'));
      })());
    if (freshIds.length < realIds.length) {
      item.rem = Math.round((item.rem * freshIds.length / realIds.length) * 100) / 100;
    }
    freshIds.forEach(id => fifoCoveredLessonIds.add(id));
  }

  let remainingToAllocate = safeTotalAmount;
  let allocatedToDebtAmount = 0;
  const fullySettledLessonIds: string[] = [];
  let firstTouchedPaymentId = '';

  for (const item of debtIndices) {
    if (remainingToAllocate <= 0) break;
    const p = workingPayments[item.idx];
    const debtRem = item.rem;
    const applyAmount = Math.min(remainingToAllocate, debtRem);
    if (applyAmount <= 0) continue;

    remainingToAllocate = Math.max(0, Math.round((remainingToAllocate - applyAmount) * 100) / 100);
    allocatedToDebtAmount = Math.round((allocatedToDebtAmount + applyAmount) * 100) / 100;

    const prevPaid = recordedMoney(p.amountPaid);
    const discount = recordedMoney(p.discountAmount);
    const newPaid = Math.round((prevPaid + applyAmount) * 100) / 100;
    const newRem = Math.max(0, Math.round((recordedMoney(p.amountDue) - discount - newPaid) * 100) / 100);
    const isNowFullyPaid = newRem === 0;

    if (!firstTouchedPaymentId) {
      firstTouchedPaymentId = p.id;
    }

    if (isNowFullyPaid) {
      const realIds = realLessonIds([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]);
      realIds.forEach(id => {
        const l = (lessons || []).find(x => x && trimId(x.id) === id);
        if (l && (isDeletedRecord(l) || normToken(l.status) === 'cancelled')) return;
        if (!fullySettledLessonIds.includes(id)) fullySettledLessonIds.push(id);
      });
    }

    // Review23 round7: FIFO cash must land in paymentHistory on the
    // collection day like every other collection path
    // (appendPaymentHistory). Without it, a partial FIFO settlement
    // of an already-partial record kept the old paidDate and gains
    // seeded today's cash onto that old day (daily total read 0).
    // Prior history is reconciled to prevPaid first (trim drift from
    // the newest, seed a legacy shortfall on the old paid/due date)
    // so the entries sum to newPaid exactly.
    const fifoHistory = (() => {
      const round2 = (v: number) => Math.round(v * 100) / 100;
      const prevTotal = Math.max(0, round2(Number.isFinite(prevPaid) ? prevPaid : 0));
      const entries = (Array.isArray((p as any).paymentHistory) ? (p as any).paymentHistory : [])
        .filter((e: any) => e && recordedMoney(e.amount) > 0
          && normalizeDateToISO(String(e.date || '')))
        .map((e: any) => ({
          date: normalizeDateToISO(String(e.date)), amount: round2(recordedMoney(e.amount)),
          ...(typeof e.collectionId === 'string' && e.collectionId.trim()
            ? { collectionId: e.collectionId.trim() } : {}),
        }));
      let sum = round2(entries.reduce((s: number, e: any) => s + e.amount, 0));
      if (sum > prevTotal) {
        let excess = round2(sum - prevTotal);
        for (let i = entries.length - 1; i >= 0 && excess > 0; i--) {
          const cut = Math.min(entries[i].amount, excess);
          entries[i] = { ...entries[i], amount: round2(entries[i].amount - cut) };
          excess = round2(excess - cut);
        }
        sum = round2(entries.reduce((s: number, e: any) => s + e.amount, 0));
      }
      const kept = entries.filter((e: any) => e.amount > 0);
      if (sum < prevTotal) {
        const fallback = normalizeDateToISO(String(p.paidDate || p.dueDate || '')) || today;
        const idx = kept.findIndex((e: any) => e.date === fallback);
        if (idx >= 0) kept[idx] = { ...kept[idx], amount: round2(kept[idx].amount + prevTotal - sum) };
        else kept.unshift({ date: fallback, amount: round2(prevTotal - sum) });
      }
      kept.push({ date: today, amount: round2(applyAmount), collectionId });
      return kept;
    })();

    workingPayments[item.idx] = wrapMutationFn({
      ...p,
      collectionId,
      amountPaid: newPaid,
      paymentHistory: fifoHistory,
      remainingBalance: newRem,
      status: isNowFullyPaid ? 'paid' : 'partial',
      paidDate: isNowFullyPaid ? today : (p.paidDate || today),
      financeAccountId: input.accountId || p.financeAccountId,
      notes: isNowFullyPaid
        ? `${p.notes || ''} (تمت التسوية بنظام FIFO)`.trim()
        : `${p.notes || ''} (سداد جزئي بنظام FIFO: ${applyAmount})`.trim()
    } as PaymentRecord);
  }

  const excessAdvanceAmount = Math.max(0, Math.round((safeTotalAmount - allocatedToDebtAmount) * 100) / 100);
  // H7 (2026-12-06): the excess buys floor(excess / recorded per-lesson
  // price) lessons — nothing more. The old special case credited the full
  // requestedLessons whenever no existing debt was touched, regardless of
  // the amount paid, so a token payment waived whole lessons.
  const excessAdvanceLessons =
    excessAdvanceAmount <= 0 || effectiveAdvanceUnitPrice <= 0
      ? 0
      : Math.max(0, Math.floor((excessAdvanceAmount + 0.0001) / effectiveAdvanceUnitPrice));

  const finalPaymentId = collectionId;
  let advancePaymentRecord: PaymentRecord | null = null;

  // Tenth review P2: the cash remainder below one lesson's price
  // (excess 1000 at 400/lesson = 2 lessons + 200) used to strand on
  // the advance record forever — credit counts whole lessons only.
  // Split it onto a future-cycle record carrying the remainder as
  // already-paid money; calculateDuePaymentCycles links it to the
  // next full cycle and nets it off, and markCyclePaymentPaid
  // accumulates it.
  // Review 2026-12-16 P6: with NO price recorded the whole excess is
  // such cash credit — the old bundleSize:0 advance record discounted
  // no future cycle ever, so the parent was billed in full again once
  // a price was set. Carry it on the same future-cycle record
  // (amountDue 0 = price not set yet; due computation nets the cash
  // off the cycle gross once pricing exists, carrying any over-cover
  // into later cycles). No price is invented.
  const noPriceRecorded = effectiveAdvanceUnitPrice <= 0;
  const remainderCash = effectiveAdvanceUnitPrice > 0
    ? Math.max(0, Math.round((excessAdvanceAmount - excessAdvanceLessons * effectiveAdvanceUnitPrice) * 100) / 100)
    : excessAdvanceAmount;
  const pricingForRemainder = remainderCash > 0 && student ? getStudentCyclePricing(student, group) : null;
  const remainderRecord = pricingForRemainder
    && (pricingForRemainder.amountDue > remainderCash || (noPriceRecorded && pricingForRemainder.amountDue <= 0))
    ? wrapMutationFn({
        id: `${finalPaymentId}_rem`,
        studentId: input.studentId,
        studentName: input.studentName,
        groupId: input.groupId,
        groupName: input.groupName,
        amountDue: pricingForRemainder.amountDue,
        amountPaid: remainderCash,
        advanceAmount: remainderCash,
        remainingBalance: Math.max(0, Math.round((pricingForRemainder.amountDue - remainderCash) * 100) / 100),
        dueDate: today,
        paidDate: today,
        // Review23 round7: stamp the collection day — when this
        // remainder later settles a cycle, gains must keep the cash
        // on the day it was received, not the settle day.
        paymentHistory: [{ date: today, amount: remainderCash, collectionId }],
        collectionId,
        status: 'pending',
        paymentType: pricingForRemainder.cycleLength > 1 ? 'package_bundle' : 'lesson_fee',
        bundleSize: pricingForRemainder.cycleLength,
        financeAccountId: input.accountId,
        notes: noPriceRecorded
          ? `رصيد مقدم (${remainderCash}) يُخصم من الدورة القادمة عند تحديد السعر`
          : `رصيد مقدم متبقي (${remainderCash}) يُخصم من الدورة القادمة`,
        lessonDates: [],
        lessonIds: [],
        createdAt: new Date().toISOString()
      } as PaymentRecord)
    : null;
  const advanceCash = remainderRecord
    ? Math.max(0, Math.round((excessAdvanceAmount - remainderCash) * 100) / 100)
    : excessAdvanceAmount;

  // Create an advance_payment credit record ONLY if there is excess cash after FIFO debt allocation
  if (excessAdvanceAmount > 0 && advanceCash > 0) {
    advancePaymentRecord = wrapMutationFn({
      id: finalPaymentId,
      studentId: input.studentId,
      studentName: input.studentName,
      groupId: input.groupId,
      groupName: input.groupName,
      amountDue: advanceCash,
      amountPaid: advanceCash,
      advanceAmount: advanceCash,
      remainingBalance: 0,
      dueDate: today,
      paidDate: today,
      paymentHistory: [{ date: today, amount: advanceCash, collectionId }],
      collectionId,
      status: 'paid',
      paymentType: 'advance_payment',
      bundleSize: excessAdvanceLessons,
      financeAccountId: input.accountId,
      notes: allocatedToDebtAmount > 0
        ? `${input.notes || 'سداد حصص مقدماً'} (توزيع FIFO: ${allocatedToDebtAmount} للديون المستحقة، والرصيد المقدم المتبقي: ${excessAdvanceAmount} لعدد ${excessAdvanceLessons} حصص)`
        : (input.notes || `سداد حصص مقدماً (عدد ${excessAdvanceLessons} حصص)`),
      lessonDates: [`سداد مقدم (${excessAdvanceLessons} حصص)`],
      lessonIds: [],
      createdAt: new Date().toISOString()
    } as PaymentRecord);
    workingPayments = [advancePaymentRecord, ...workingPayments];
  }
  if (remainderRecord) {
    workingPayments = [remainderRecord, ...workingPayments];
    if (!advancePaymentRecord) advancePaymentRecord = remainderRecord;
  }

  return {
    updatedPayments: workingPayments,
    fullySettledLessonIds,
    allocatedToDebtAmount,
    excessAdvanceAmount,
    excessAdvanceLessons,
    advancePaymentRecord,
    primaryPaymentRecordId: advancePaymentRecord?.id || firstTouchedPaymentId || finalPaymentId
  };
};

/**
 * Recalculates pending/partial payment records when a group's package price changes,
 * preserving existing discounts (`discountAmount`) without dropping or double-subtracting them.
 */
/**
 * F5 (fourth-pass 2026-12-07): the overlap fallback in markCyclePaymentPaid
 * must never hijack a record whose lessons are a strict subset of the
 * target cycle when the incoming payment exceeds that record's own due —
 * e.g. a single-lesson record (400 due, paid) hijacked by a 1600
 * whole-cycle payment and re-settled at 1600/400 with all four lesson
 * ids. Pure: unit-tested in src/tests/fourthPassW3Payments.test.ts.
 */
export const shouldSkipFallbackPaymentMatch = (
  recordLessonIds: string[],
  targetLessonIds: string[],
  incomingAmount: number,
  recordAmountDue: number
): boolean => {
  const rec = new Set(realLessonIds(recordLessonIds));
  const tgt = new Set(realLessonIds(targetLessonIds));
  if (rec.size === 0 || rec.size >= tgt.size) return false;
  const isStrictSubset = [...rec].every(id => tgt.has(id));
  return isStrictSubset && recordedMoney(incomingAmount) > recordedMoney(recordAmountDue);
};

/**
 * F2 (fourth-pass 2026-12-07): mirror of what markCyclePaymentPaid wrote —
 * clear one student's lesson-level payment entry (top-level
 * studentPayments AND report.studentPayments) from the given lessons,
 * e.g. when a quick-toggle un-pay reopens the debt. Only entries that
 * read 'paid'/'partial' are cleared — an 'exempted' entry is never the
 * payment record's doing and is left alone. The lesson's aggregate
 * paymentStatus/amountPaid are recomputed from the remaining entries:
 * with no settled entry left the lesson is 'pending' again, so the
 * reopened lessons re-enter the unpaid pool instead of staying hidden
 * behind a stale 'paid' entry (which also wrongly consumed advance
 * credit). Lessons without the student's entry are returned by reference
 * (unchanged). Pure: unit-tested in src/tests/fourthPassW3Payments.test.ts.
 */
export const removeStudentPaymentFromLessons = (
  lessons: Lesson[],
  opts: { studentId: string; groupId?: string; lessonIds?: string[]; lessonDates?: string[] }
): Lesson[] => {
  const targetIds = new Set(realLessonIds(opts.lessonIds));
  const targetDates = new Set<string>();
  if (targetIds.size === 0) {
    (opts.lessonDates || []).forEach(dStr => {
      if (!dStr || typeof dStr !== 'string') return;
      const iso = extractLessonLabelIsoDate(dStr);
      if (iso) targetDates.add(iso);
    });
  }
  const isSettledEntry = (sp: any): boolean => // round19: variant tokens settle too
    normToken(sp?.paymentStatus) === 'paid' || normToken(sp?.status) === 'paid' ||
    normToken(sp?.paymentStatus) === 'partial' || normToken(sp?.status) === 'partial';
  return lessons.map(l => {
    const matchesId = targetIds.has(trimId(l.id));
    const matchesDate = targetIds.size === 0 && targetDates.size > 0 &&
      (trimId(l.studentId) === trimId(opts.studentId) || (Boolean(trimId(opts.groupId)) && trimId(l.groupId) === trimId(opts.groupId))) &&
      targetDates.has(normalizeDateToISO(l.date || ''));
    if (!matchesId && !matchesDate) return l;
    const topEntry: any = entryForStudent(l.studentPayments, opts.studentId);
    const reportEntry: any = entryForStudent(l.report?.studentPayments, opts.studentId);
    // Team7 2026-12-21: mirror divergence — a settled entry living
    // only in report.studentPayments (top map pending/absent) used to
    // survive un-pay, so the report kept showing paid everywhere.
    const entry: any = isSettledEntry(topEntry) ? topEntry : reportEntry;
    if (!isSettledEntry(topEntry) && !isSettledEntry(reportEntry)) return l;
    // R20-finance1: un-pay/refund IS the explicit unpaid mark. Deleting
    // the entry erased it and the offline-paid-by-rule fallback hid
    // the reopened debt everywhere. Write an explicit pending entry
    // (amountPaid 0, amountDue preserved from the settled entry —
    // never invented) in both maps.
    const pendingEntry = {
      ...(entry && typeof entry === 'object' ? entry : {}),
      studentId: opts.studentId,
      paymentStatus: 'pending',
      status: 'pending',
      amountPaid: 0,
      amount: 0,
      explicitUnpaid: true,
    };
    const strip = (entries: Record<string, any> | undefined): Record<string, any> | undefined => {
      if (!entries) return entries;
      const key = Object.keys(entries).find(k => k.trim() === trimId(opts.studentId));
      if (!key) return entries;
      return { ...entries, [key]: { ...pendingEntry, ...(entries[key]?.amountDue !== undefined ? { amountDue: entries[key].amountDue } : {}) } };
    };
    const nextStudentPayments = strip(l.studentPayments as any);
    const nextReportStudentPayments = l.report ? strip(l.report.studentPayments as any) : undefined;
    // The report map mirrors the top-level map — count each student once.
    const sourceEntries = (nextStudentPayments ?? nextReportStudentPayments ?? {}) as Record<string, any>;
    const totalPaid = Math.round(Object.values(sourceEntries).reduce((sum: number, sp: any) => sum + (recordedMoney(sp?.amountPaid) || recordedMoney(sp?.amount)), 0) * 100) / 100;
    const anySettled = Object.values(sourceEntries).some((sp: any) => // round19
      normToken(sp?.paymentStatus) === 'paid' || normToken(sp?.status) === 'paid' ||
      normToken(sp?.paymentStatus) === 'partial' || normToken(sp?.status) === 'partial' ||
      normToken(sp?.paymentStatus) === 'exempted' || normToken(sp?.status) === 'exempted');
    const overallStatus: PaymentStatus = (totalPaid > 0 || anySettled) ? 'partial' : 'pending';
    return {
      ...l,
      paymentStatus: overallStatus,
      amountPaid: totalPaid,
      studentPayments: nextStudentPayments,
      report: l.report ? {
        ...l.report,
        paymentStatus: overallStatus,
        amountPaid: totalPaid,
        studentPayments: nextReportStudentPayments
      } : undefined
    } as Lesson;
  });
};

export const recalculatePendingPaymentsForGroupPriceChange = (
  payments: PaymentRecord[],
  groupId: string,
  groupStudentIds: Set<string>,
  effectivePrice: number,
  targetBundle: number,
  wrapMutationFn: <T>(item: T) => T = (x) => x
): { updatedPayments: PaymentRecord[]; changed: boolean } => {
  // Team7 2026-12-21: bundle 0 divided into Infinity amountDue and a
  // negative/NaN price minted negative/NaN debt. Zero price is a real
  // teacher choice and still reprices (to 0, never due).
  const price = signedMoney(effectivePrice);
  const bundleTarget = recordedCount(targetBundle);
  if (typeof effectivePrice === 'boolean' || !Number.isFinite(parseHumanNumber(effectivePrice)) || price < 0
    || bundleTarget < 1) {
    return { updatedPayments: payments, changed: false };
  }
  effectivePrice = price;
  targetBundle = bundleTarget;
  let changed = false;
  const updatedPayments = payments.map(p => {
    if (!p || isDeletedRecord(p) || normToken(p.status) === 'paid' || normToken(p.status) === 'exempted' || normToken(p.paymentType) === 'exemption' || normToken(p.paymentType) === 'advance_payment') { // round19: settled/advance variant never repriced
      return p;
    }
    const studentIds = new Set([...(groupStudentIds || [])].map(trimId));
    const matchesGroup = trimId(p.groupId) === trimId(groupId) && (!trimId(p.studentId) || studentIds.has(trimId(p.studentId)));
    const studentBelongsToGroup = Boolean(trimId(p.studentId) && studentIds.has(trimId(p.studentId)) && (!trimId(p.groupId) || trimId(p.groupId) === trimId(groupId)));
    if (!matchesGroup && !studentBelongsToGroup) return p;

    // F6 (fourth-pass 2026-12-07): only a record that covers a FULL
    // targetBundle may be repriced to the full package price. A
    // partial-bundle pending record (e.g. a prorated 2-of-4 cycle) keeps
    // its prorated amount — repricing it billed parents a full package
    // for two lessons — and its `Session n/m` labels stay as they are.
    // A record with no usable lesson ids cannot be shown to cover a full
    // bundle, so it is left untouched too.
    const recordRealIds = realLessonIds([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]);
    if (recordRealIds.length < targetBundle) {
      return p;
    }

    changed = true;
    const updatedDates = (p.lessonDates || []).map(d =>
      typeof d === 'string'
        ? normalizeDigits(d).replace(/Session\s*(\d+)\s*\/\s*(\d+)/g, `Session $1/${targetBundle}`)
        : d
    );
    const paid = recordedMoney(p.amountPaid);
    const discount = recordedMoney(p.discountAmount);
    // Review 2026-12-15 P2-10: a record covering TWO cycles (8 lessons
    // at bundle 4) reprices to two packages — the old code set it to
    // ONE package price and erased half the debt.
    const scaledPrice = Math.round(effectivePrice * (recordRealIds.length / targetBundle) * 100) / 100;
    const newRemainingBalance = Math.max(0, Math.round((scaledPrice - paid - discount) * 100) / 100);
    const nextStatus: PaymentRecord['status'] =
      newRemainingBalance === 0 && (paid > 0 || discount > 0)
        ? 'paid'
        : paid > 0
          ? 'partial'
          : (normToken(p.status) || p.status) as PaymentRecord['status']; // round19

    return wrapMutationFn({
      ...p,
      bundleSize: recordRealIds.length,
      amountDue: scaledPrice,
      discountAmount: discount > 0 ? discount : p.discountAmount,
      remainingBalance: newRemainingBalance,
      status: nextStatus,
      lessonDates: updatedDates
    } as PaymentRecord);
  });

  return { updatedPayments, changed };
};

