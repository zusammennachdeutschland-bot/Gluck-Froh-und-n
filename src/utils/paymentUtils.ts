import { Student, Group, Lesson, PaymentRecord, PaymentStatus, ScheduleRecurrence } from '../types';
import { areDuplicateLessons, compareLessonsChronologically, doesLessonMatchScope, isEffectivelyOfflineLesson, isGroupPerLesson, isLessonEffectivelyPaidForStudent, normalizeName, normalizeTime, resolveLessonCycleNumber } from './lessonUtils';
import type { LessonCycleResolution } from './lessonUtils';
import { normalizeDigits, resolveStudentWhatsAppContact } from './phoneUtils';
import { normalizeDateToISO, formatLocalDate, parseHumanNumber } from './timeUtils';
import { alignStudentRecurrenceForGroup, getDayNumber, isDateMatchingGroupRecurrence } from './scheduleUtils';
import { resolvePaymentDueTiming } from '../shared/paymentDueTiming';
import { isArchivedRecord, isDeletedRecord, isLiveActiveRecord } from './studentGroupGuards';
import { lookupPaymentRecordedToken } from '../shared/recordedTokenSynonyms';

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
// Recorded-token synonyms (R33/R38 + R58-R164 synthetic rounds):
// the dictionary stack now lives once in
// ../shared/recordedTokenSynonyms (shared with financeService,
// compact grouped encoding, decoded lazily on first lookup) instead
// of a ~720 KB copy in each file inside the entry chunk. Lookup
// semantics are unchanged (see that module for the exact deltas).
const normalizeRecordedTokenRaw = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const t = v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return lookupPaymentRecordedToken(t) || t;
};
// Perf 2026-12-22: this runs per lesson/payment row per render. Tokens repeat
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
const dueCyclesSlot = (
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  create: boolean,
): WeakMap<object, DueCyclesCacheEntry> | null => {
  let byGroups = dueCyclesCache.get(students);
  if (!byGroups) {
    if (!create) return null;
    byGroups = new WeakMap(); dueCyclesCache.set(students, byGroups);
  }
  let byLessons = byGroups.get(groups);
  if (!byLessons) {
    if (!create) return null;
    byLessons = new WeakMap(); byGroups.set(groups, byLessons);
  }
  let byPayments = byLessons.get(lessons);
  if (!byPayments) {
    if (!create) return null;
    byPayments = new WeakMap(); byLessons.set(lessons, byPayments);
  }
  return byPayments;
};
const dueCyclesKey = (
  students: Student[], groups: Group[], lessons: Lesson[], payments: PaymentRecord[],
) => ({
  day: formatLocalDate(),
  lens: `${students.length}/${groups.length}/${lessons.length}/${payments.length}`,
});

/**
 * Hang hunt 2026-12-24 (home render / navigation): the cached
 * result for these exact inputs, or null when it has not been
 * computed yet — WITHOUT running the derivation. Home/dock
 * surfaces use this to paint first and compute on idle
 * (useDuePaymentCycles) instead of blocking the navigation
 * commit on the full due-cycle derivation (~76 ms desktop CPU at
 * 71 students/1800 lessons/600 payments, several x that on phone).
 */
export const peekCachedDuePaymentCycles = (
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  payments: PaymentRecord[]
): DuePaymentCycle[] | null => {
  if (!Array.isArray(students) || !Array.isArray(groups) || !Array.isArray(lessons) || !Array.isArray(payments)) {
    return null;
  }
  const slot = dueCyclesSlot(students, groups, lessons, false);
  const hit = slot?.get(payments);
  if (!hit) return null;
  const { day, lens } = dueCyclesKey(students, groups, lessons, payments);
  return hit.day === day && hit.lens === lens ? hit.result : null;
};

export const calculateDuePaymentCycles = (
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  payments: PaymentRecord[]
): DuePaymentCycle[] => {
  if (!Array.isArray(students) || !Array.isArray(groups) || !Array.isArray(lessons) || !Array.isArray(payments)) {
    return calculateDuePaymentCyclesRaw(students, groups, lessons, payments);
  }
  const cached = peekCachedDuePaymentCycles(students, groups, lessons, payments);
  if (cached) return cached;
  const result = calculateDuePaymentCyclesRaw(students, groups, lessons, payments);
  const { day, lens } = dueCyclesKey(students, groups, lessons, payments);
  dueCyclesSlot(students, groups, lessons, true)?.set(payments, { day, lens, result });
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

