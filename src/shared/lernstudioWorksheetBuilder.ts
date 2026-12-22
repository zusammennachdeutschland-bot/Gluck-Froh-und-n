import { LernstudioSet, LernstudioItem, VerbConjugationForms } from '../types/lernstudio';
import type { WorksheetOptions } from './lernstudioPdfUtils'; // type-only: value import dragged jspdf/html2canvas into entry
import { escapeHtml } from './securityUtils';
import { isGenericTeacherName, TEACHER_BRAND_NAME } from '../utils/teacherUtils';
import {
  DistractorDomain,
  FALLBACK_NOUN_DISTRACTORS,
  FALLBACK_VERB_DISTRACTORS,
  TAGGED_DOMAIN_DISTRACTORS,
  isGermanNumberWord,
  isGreetingOrPoliteTerm
} from './lernstudioDistractors';
import { getVerbByInfinitive } from './verbEngine';
import { hasGrammarContent, getGrammarLessonExercises, shuffleGrammarExerciseForDisplay } from './grammarEngine';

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


// ==========================================
// 0. BUILD STAMP & PAGE CONSTANTS
// ==========================================

export const WORKSHEET_BUILD_ID = 'ws-8';

// R23 R35: include flags arriving as 'false'/'لا'/0 (stored options)
// still printed the section, and includeAnswerKey:'false' printed the
// teacher key. Variant-aware option reader.
// Local copy (vocabularyAdapter imports this module — no cycle).
const wsItemGone = (item: any): boolean => {
  if (!item || typeof item !== 'object') return false;
  const k = (v: unknown) => typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
        .trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  const flag = (v: unknown) => v === true || v === 1 ||
    ['true', 'yes', 'on', '1', '١', 'نعم', 'أيوه', 'ايوه', 'محذوف', 'مؤرشف']
      .includes(k(v));
  const stamp = (v: unknown) => (typeof v === 'number' && v > 0) ||
    (typeof v === 'string' && v.trim() !== '' &&
      !['false', 'no', 'off', '0', 'null', 'undefined', 'لا'].includes(k(v)));
  return flag(item.deleted) || flag(item.isDeleted) ||
    flag(item.archived) || flag(item.isArchived) ||
    stamp(item.deletedAt) || stamp(item.archivedAt) ||
    ['deleted', 'is_deleted', 'archived', 'is_archived',
      'محذوف', 'مؤرشف', 'gelöscht', 'archiviert'].includes(k(item.status));
};
const wsOptFlag = (v: unknown): boolean | null => {
  if (v === true || v === 1) return true;
  if (v === false || v === 0) return false;
  if (typeof v !== 'string') return null;
  const k = v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
    .trim().toLowerCase();
  if (['true', 'yes', 'on', '1', '١', 'نعم'].includes(k)) return true;
  if (['false', 'no', 'off', '0', '٠', 'لا'].includes(k)) return false;
  return null;
};

/** Army-learning #4: only strict inline raster data URLs may reach
 * worksheet HTML (injected via innerHTML) — `data:image/png" onerror=…`
 * must never break out of the src attribute. */
export function isSafeWorksheetImageUrl(value: unknown): boolean {
  // R23 R33: a charset parameter (valid data URL) was rejected and
  // the image dropped, while '====' passed as base64 and rendered
  // a broken worksheet image.
  if (typeof value !== 'string') return false;
  const m = value.trim().match(
    /^data:image\/(?:png|jpeg|jpg|webp|gif)(?:;[a-z0-9-]+=[^;,]+)*;base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!m) return false;
  const clean = m[1].replace(/\s+/g, '');
  return clean.length >= 4 && clean.length % 4 === 0
    && /^[A-Za-z0-9+/]+={0,2}$/.test(clean);
}

export const A4_PAGE_WIDTH_PX = 794;
export const A4_PAGE_HEIGHT_PX = 1123;
export const PAGE_PADDING_TOP_PX = 28;
export const PAGE_PADDING_BOTTOM_PX = 52; // Reserves space for footer
export const PAGE_PADDING_X_PX = 36;
export const PAGE_CONTENT_WIDTH_PX = A4_PAGE_WIDTH_PX - PAGE_PADDING_X_PX * 2; // 722px
export const DEFAULT_PAGE_CONTENT_HEIGHT_PX = 990; // Safe height inside 1123px A4 page
export const RUNNING_HEADER_HEIGHT_PX = 40;

// ==========================================
// 1. HELPERS & EMOJI / TEXT NORMALIZATION
// ==========================================

export function stripCopySuffix(title: string | undefined): string {
  if (typeof title !== 'string' || !title) return '';
  // R23 R30: numbered copy suffixes ('(Copy 2)' / '(نسخة ٢)' /
  // '(Kopie 2)' / '(٢)') survived into the worksheet title.
  // R23 R40: fullwidth copy suffix ('（２）' / '（Ｃｏｐｙ）') kept.
  let out = title
    .replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  // R23 R44: repeated markers ('Copy of Copy of Set' / 'Set copy (2)'
  // / 'Set - Copy (2)') survived one pass — strip until stable.
  for (let i = 0; i < 4; i++) {
    // R23 R46: '(Copy 2).' trailing full stop kept the marker alive.
    const base = /(?:copy|kopie|نسخة|duplicate|duplikat)/i.test(out)
      ? out.replace(/\.$/, '') : out;
    const next = applyReplacements(base, [
      // R23 R46: duplicate/Duplikat and colon prefixes ('Copy: Set').
      [/^(?:Duplicate of|Duplikat von)\s+/i, ''],
      // R48: 'Duplicate Set'/'Copy 2 - Set'/'نسخة ٢ - Set'/'Copy_of_Set'
      // prefixes survived ('Duplicate the words' is a real title, kept).
      [/^(?:Duplicate|Duplikat)\s+(?=[A-ZÄÖÜ0-9\u0600-\u06FF])/, ''],
      [/^(?:Copy|Kopie|نسخة)\s*[0-9٠-٩۰-۹]+\s*[-–—]\s*/i, ''], [/^(?:Copy|Kopie)_(?:of|von)_/i, ''],
      [/^(?:Copy|Kopie|نسخة)\s*:\s*/i, ''], [/^(?:Duplicate|Duplikat)\s*:\s*/i, ''],
      // R51: 'Duplicate: Set'
      // R23 R47: 'Copy - Set'/'Copy Copy Set' survived.
      [/^(?:Copy|Kopie|نسخة|Duplicate|Duplikat)\s*[-–—]\s*/i, ''], [/^(?:(?:Copy|Kopie|نسخة)\s+){2,}/i, ''],
      // R23 R43: Drive copy PREFIXES ('Copy of'/'Kopie von'/'نسخة من')
      // survived (R42 covered suffixes); bare 'Set copy 2' too.
      [/^(?:Kopie der Kopie von|copy of a copy of)\s*:?\s*/i, ''],
      // R57
      [/^(?:Copy of|Kopie von|نسخة من)\s*:\s*/i, ''],
      // R52: 'نسخة من: Set'
      [/^(?:Copy of|Kopie von|نسخة من)\s+/i, ''],
      // R50: bare/numbered-colon/underscored-numbered copy prefixes
      // ('نسخة Set' / 'Kopie 2: Set' / 'Copy_2_of_Set') survived;
      // an Arabic title after نسخة is a real title, kept.
      [/^نسخة\s+(?=[A-Za-zÄÖÜ])/, ''],
      // R54: digit lookahead ate 'نسخة 2 من:'
      [/^(?:Copy|Kopie)\s+[0-9٠-٩۰-۹]+\s*:\s*/i, ''], [/^نسخة\s*[0-9٠-٩۰-۹]+\s*:\s*/, ''],
      [/^(?:Copy|Kopie)_[0-9٠-٩۰-۹]+_(?:of|von)_/i, ''],
      // R23 R45: numbered prefixes ('Copy 2 of'/'نسخة ٢ من') and
      // bracket suffixes ('Set [Copy]') survived.
      [/^(?:Copy|Kopie)\s+[0-9٠-٩۰-۹]+\s+(?:of|von)\s+/i, ''],
      [/^(?:Copy|Kopie)\s*\([0-9٠-٩۰-۹]+\)\s+(?:of|von)\s+/i, ''],
      // R49: 'Kopie (2) von'
      [/^نسخة\s*\([0-9٠-٩۰-۹]+\)\s+من\s*:\s*/, ''],
      // R53: 'نسخة (2) من: Set'
      [/^نسخة\s*\([0-9٠-٩۰-۹]+\)\s+من\s+/, ''],
      // R49: 'نسخة (٢) من'
      [/^(?:Copy|Kopie)\s*\([0-9٠-٩۰-۹]+\)\s*:\s*/i, ''],
      // R53: 'Copy (2): Set'
      [/^نسخة\s+(?:رقم\s+)?[0-9٠-٩۰-۹]+\s+من\s*:?\s*/, ''],
      // R54: 'نسخة 2 من:'/'نسخة رقم 2 من:'
      [/^نسخة\s+(?:أخرى|ثانية|ثالثة|رابعة|خامسة|جديدة|إضافية|مكررة|مطابقة)\s+من\s*:?\s*/, ''],
      // R55/R56; R58: نسخة ثالثة من
      [/^نسخة\s+(?:أخرى|ثانية|جديدة)\s*:\s*/, ''],
      // R56: 'نسخة أخرى: Set'
      [/^(?:Another copy of|New copy of|Neue Kopie von|Weitere Kopie von)\s*:?\s*/i, ''],
      // R56; R58: new copy of
      [/^النسخة\s+(?:الثانية|الثالثة|الرابعة|الخامسة|السادسة|الأولى|الاولى|المكررة|الجديدة)\s+من\s*:?\s*/, ''],
      // R57; R58: النسخة الثالثة من
      [/^النسخة\s+[0-9٠-٩۰-۹]+\s+من\s*:?\s*/, ''],
      // R57: النسخة 2 من
      [/^نسخة\s+مكررة\s*:\s*/, ''],
      // R57: نسخة مكررة:
      [/^نسخة\s*\([0-9٠-٩۰-۹]+\)\s+(?=[A-Za-zÄÖÜ])/, ''],
      // R57: نسخة (2) Set
      [/^(?:[0-9]+\.|zweite|erste|dritte|vierte|fünfte)\s+Kopie\s+von\s*:?\s*/i, ''],
      // R57; R58: dritte Kopie von
      [/^(?:second|first|third|fourth|fifth)\s+copy\s+of\s*:?\s*/i, ''],
      // R57; R58: third copy of
      [/^[0-9]+(?:st|nd|rd|th)\s+copy\s+of\s*:?\s*/i, ''],
      // R59: 3rd copy of
      [/^(?:Copy|Kopie)\s*(?:#|Nr\.?|No\.?)\s*[0-9٠-٩۰-۹]+\s*(?::|\s+(?:of|von))\s*/i, ''],
      // R54; R58: Kopie Nr. 2 von/Copy No. 2 of
      [/\s*\[(?:(?:النسخة|نسخة)\s+(?:الثانية|ثانية|الثالثة|ثالثة|الرابعة|رابعة|الخامسة|خامسة|الأولى|أولى)|(?:zweite|erste|dritte|vierte|fünfte)\s+kopie|(?:second|first|third|fourth|fifth)\s+copy|(?:Copy|Kopie)\s*(?:Nr\.?|No\.?|#)\s*[0-9٠-٩۰-۹]+|(?:النسخة|نسخة)\s+رقم\s*[0-9٠-٩۰-۹]+|[0-9]+\.\s*(?:Copy|Kopie)|(?:Copy|Kopie|النسخة|نسخة|Duplicate|Duplikat)(?:\s*(?:[0-9٠-٩۰-۹]+|(?:one|two|three|four|five|six|seven|eight|nine|ten|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|واحد|اثنان|اثنين|ثلاثة|ثلاث|أربعة|أربع|خمسة|خمس|ستة|ست|سبعة|سبع|ثمانية|ثماني|تسعة|تسع|عشرة|عشر)))?)\]/gi, ''],
      // R59: [3. Kopie]
      [/\s*\{(?:Copy|Kopie|نسخة|Duplicate|Duplikat)(?:\s*[0-9٠-٩۰-۹]+)?\}/gi, ''],
      // R46: '{Copy}'
      [/\s*\((?:(?:another|new|second|first|third|fourth|fifth)\s+copy|[0-9]+(?:st|nd|rd|th)\s+copy|(?:neue|weitere|zweite|erste|dritte|vierte|fünfte)\s+kopie|[0-9]+\.\s+(?:kopie|copy)|(?:النسخة|نسخة)\s+رقم\s+(?:[0-9٠-٩۰-۹]+|(?:one|two|three|four|five|six|seven|eight|nine|ten|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|واحد|اثنان|اثنين|ثلاثة|ثلاث|أربعة|أربع|خمسة|خمس|ستة|ست|سبعة|سبع|ثمانية|ثماني|تسعة|تسع|عشرة|عشر))|نسخة\s+(?:ثانية|ثالثة|رابعة|خامسة)|النسخة\s+(?:الثانية|الثالثة|الرابعة|الخامسة)|Copy|Kopie|النسخة|نسخة|Duplicate|Duplikat)(?:\s+(?:of|von|من)\s+(?:Copy|Kopie|نسخة|Duplicate|Duplikat))?(?:\s*(?:#|Nr\.?|No\.?)?\s*(?:[0-9٠-٩۰-۹]+|(?:one|two|three|four|five|six|seven|eight|nine|ten|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|واحد|اثنان|اثنين|ثلاثة|ثلاث|أربعة|أربع|خمسة|خمس|ستة|ست|سبعة|سبع|ثمانية|ثماني|تسعة|تسع|عشرة|عشر)))?\)/gi, ''],
      // R47/R54/R59: '(3rd copy)'/'(copy three)'/'(نسخة رقم ثلاثة)'
      // R23 R42: Drive-style dash/bare suffixes ('Set - Copy' /
      // 'مجموعة نسخة ٢') survived into the printed worksheet title.
      [/\s*[-–—|/]\s*(?:(?:النسخة|نسخة)\s+رقم\s*[0-9٠-٩۰-۹]+|(?:Copy|Kopie)\s*(?:Nr\.?|No\.?)\s*[0-9٠-٩۰-۹]+|(?:another|new|second|first|third|fourth|fifth)\s+copy|(?:neue|weitere|zweite|erste|dritte|vierte|fünfte)\s+kopie|نسخة\s+(?:ثانية|ثالثة|رابعة|خامسة)|النسخة\s+(?:الثانية|الثالثة|الرابعة|الخامسة)|Copy|Kopie|النسخة|نسخة|Duplicate|Duplikat)(?:\s*#?\s*(?:[0-9٠-٩۰-۹]+|(?:one|two|three|four|five|six|seven|eight|nine|ten|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|واحد|اثنان|اثنين|ثلاثة|ثلاث|أربعة|أربع|خمسة|خمس|ستة|ست|سبعة|سبع|ثمانية|ثماني|تسعة|تسع|عشرة|عشر)))?$/i, ''],
      // R53/R56/R59: Set — Kopie drei
      [/\s+نسخة(?:\s*[0-9٠-٩۰-۹]+)?$/, ''],
      [/\s+(?:(?:revised|edited|updated|final|last|closing|farewell|souvenir|celebration|festival|carnival|show|presentation|training|educational|school|university|academic|research|scientific|artistic|literary|poetic|musical|theatrical|cinematic|television|radio|newspaper|magazine|periodical|bulletin|printed|photocopied|scanned|digital|electronic|virtual|cloud|archived|preserved|stored|deposited|recorded|transferred|migrated|duplicated|additional|alternative|secondary|office|home|class|student|family|administrative|personal|private|public|governmental|ministerial|municipal|regional|local|national|international|global|cosmic|galactic|stellar|planetary|solar|lunar|terrestrial|marine|aerial|space|orbital)\s+)?(?:Copy|Kopie|Duplicate|Duplikat)(?:\s*[0-9٠-٩۰-۹]+)?$/i, ''],
      // R89: bare educational copy left 'educational' // R88: bare training copy left 'training' // R76: bare revised copy left 'revised'; R78: bare final copy left 'final'; R80: bare closing copy left 'closing'; R85: bare carnival copy left 'carnival'; R86: bare show copy left 'show'; R87: bare presentation copy left 'presentation'
      [/\s*\([0-9٠-٩۰-۹]+\)$/, ''], [/\s*\[[0-9٠-٩۰-۹]+\]$/, ''],
      // R46: 'Set [2]'
      [/[-_]+(?:copy|kopie)(?:[-_ ][0-9٠-٩۰-۹]+)?$/i, ''],
      // R47/R48: 'Set_copy'/'Set__Copy'
      // R47: dash+bare double-strip in one pass left 'Set -' behind.
      [/\s*[-–—]\s*$/, (m) => (/(?:copy|kopie|نسخة|duplicate|duplikat)/i.test(out) ? '' : m)],
      // R63: {النسخة الثانية}/«النسخة الثانية»/نسخة مكررة/(مكرر)/
      // النسخة ٢/[النسخة رقم اثنين]/[zweite Version] survived.
      [/\s*\{(?:النسخة|نسخة)\s+(?:الثانية|ثانية|الثالثة|ثالثة|الرابعة|رابعة|الخامسة|خامسة|الأولى|أولى|المكررة|مكررة)\}/g, ''],
      [/\s*«(?:النسخة|نسخة)\s+(?:الثانية|ثانية|الثالثة|ثالثة|الرابعة|رابعة|الخامسة|خامسة|الأولى|أولى|المكررة|مكررة)»/g, ''],
      [/\s*\[النسخة\s+رقم\s+(?:اثنين|اثنتين|ثلاثة|أربعة|خمسة)\]/g, ''],
      [/\s*\[(?:zweite|erste|dritte|vierte|fünfte)\s+version\]/gi, ''],
      [/\s*\[(?:second|first|third|fourth|fifth)\s+version\]/gi, ''], [/\s*\(مكرر\)$/, ''],
      [/(?:\s+[-–—])?\s+نسخة\s+مكررة$/, ''],
      // R121: 'Set - نسخة مكررة' left a dangling dash
      [/\s+النسخة\s*[0-9٠-٩۰-۹]+$/, ''],
      // R64: نسخة جديدة/(جديد)/[نسخة حديثة]/{نسخة أخرى}/[neue Version] survived.
      [/\s*\[(?:نسخة|النسخة)\s+(?:حديثة|جديدة|أخرى)\]/g, ''],
      [/\s*\{(?:نسخة|النسخة)\s+(?:أخرى|جديدة|حديثة)\}/g, ''],
      [/\s*«(?:نسخة|النسخة)\s+(?:أخرى|جديدة|حديثة)»/g, ''], [/\s*\[(?:neue|weitere)\s+version\]/gi, ''],
      [/\s*\[(?:new|another)\s+version\]/gi, ''], [/\s*\((?:neue|weitere)\s+version\)/gi, ''],
      [/\s*\(جديد\)$/, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:جديدة|الجديدة|حديثة|الحديثة|أخرى|الأخرى)$/, ''],
      // R65: نسخة محدثة/(نسخة جديدة)/[جديد]/{جديد}/«جديد»/(new version) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:جديدة|الجديدة|حديثة|محدثة)\)$/g, ''], [/\s*\[جديد\]$/g, ''],
      [/\s*\{جديد\}$/g, ''], [/\s*«جديد»$/g, ''], [/\s*\((?:new|another)\s+version\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:محدثة|المحدثة)$/, ''],
      // R66: نسخة منقحة/(نسخة منقحة)/[منقحة]/{منقحة}/«منقحة»/(revised version) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:منقحة|المنقحة)\)$/g, ''], [/\s*\[منقحة\]$/g, ''], [/\s*\{منقحة\}$/g, ''],
      [/\s*«منقحة»$/g, ''], [/\s*\((?:revised|updated)\s+version\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:منقحة|المنقحة)$/, ''],
      // R67: نسخة نهائية/(نسخة نهائية)/[نهائية]/{نهائية}/«نهائية»/(final version) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:نهائية|النهائية)\)$/g, ''], [/\s*\[نهائية\]$/g, ''],
      [/\s*\{نهائية\}$/g, ''], [/\s*«نهائية»$/g, ''], [/\s*\(final\s+version\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:نهائية|النهائية)$/, ''],
      // R68: نسخة معتمدة/(نسخة معتمدة)/[معتمدة]/{معتمدة}/«معتمدة»/(approved version) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:معتمدة|المعتمدة)\)$/g, ''], [/\s*\[معتمدة\]$/g, ''],
      [/\s*\{معتمدة\}$/g, ''], [/\s*«معتمدة»$/g, ''], [/\s*\(approved\s+version\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:معتمدة|المعتمدة)$/, ''],
      // R69: نسخة رسمية/(نسخة رسمية)/[رسمية]/{رسمية}/«رسمية»/(official version) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:رسمية|الرسمية)\)$/g, ''], [/\s*\[رسمية\]$/g, ''], [/\s*\{رسمية\}$/g, ''],
      [/\s*«رسمية»$/g, ''], [/\s*\(official\s+version\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:رسمية|الرسمية)$/, ''],
      // R70: نسخة تجريبية/(نسخة تجريبية)/[تجريبية]/{تجريبية}/«تجريبية»/(trial version) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:تجريبية|التجريبية)\)$/g, ''], [/\s*\[تجريبية\]$/g, ''],
      [/\s*\{تجريبية\}$/g, ''], [/\s*«تجريبية»$/g, ''], [/\s*\(trial\s+version\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:تجريبية|التجريبية)$/, ''],
      // R71: نسخة احتياطية/(نسخة احتياطية)/[احتياطية]/{احتياطية}/«احتياطية»/(backup copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:احتياطية|الاحتياطية)\)$/g, ''], [/\s*\[احتياطية\]$/g, ''],
      [/\s*\{احتياطية\}$/g, ''], [/\s*«احتياطية»$/g, ''], [/\s*\(backup\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:احتياطية|الاحتياطية)$/, ''],
      // R72: نسخة إضافية/(نسخة إضافية)/[إضافية]/{إضافية}/«إضافية»/(extra copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:إضافية|الإضافية)\)$/g, ''], [/\s*\[إضافية\]$/g, ''],
      [/\s*\{إضافية\}$/g, ''], [/\s*«إضافية»$/g, ''], [/\s*\(extra\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:إضافية|الإضافية)$/, ''],
      // R73: نسخة مؤقتة/(نسخة مؤقتة)/[مؤقتة]/{مؤقتة}/«مؤقتة»/(temporary copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:مؤقتة|المؤقتة)\)$/g, ''], [/\s*\[مؤقتة\]$/g, ''], [/\s*\{مؤقتة\}$/g, ''],
      [/\s*«مؤقتة»$/g, ''], [/\s*\(temporary\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:مؤقتة|المؤقتة)$/, ''],
      // R74: نسخة تجريبية/(نسخة تجريبية)/[تجريبية]/{تجريبية}/«تجريبية»/(trial copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:تجريبية|التجريبية)\)$/g, ''], [/\s*\[تجريبية\]$/g, ''],
      [/\s*\{تجريبية\}$/g, ''], [/\s*«تجريبية»$/g, ''], [/\s*\(trial\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:تجريبية|التجريبية)$/, ''],
      // R75: نسخة معدلة/(نسخة معدلة)/[معدلة]/{معدلة}/«معدلة»/(edited copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:معدلة|المعدلة)\)$/g, ''], [/\s*\[معدلة\]$/g, ''], [/\s*\{معدلة\}$/g, ''],
      [/\s*«معدلة»$/g, ''], [/\s*\(edited\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:معدلة|المعدلة)$/, ''],
      // R76: (revised copy)/revised copy survived (نسخة منقحة since R66).
      [/\s*\(revised\s+copy\)$/gi, ''], [/\s*(?:[-–—]\s*)?revised\s+copy$/gi, ''],
      // R77: [محدثة]/{محدثة}/«محدثة»/(updated copy) survived
      // (نسخة محدثة/updated copy bare since R65/R76).
      [/\s*\[محدثة\]$/g, ''], [/\s*\{محدثة\}$/g, ''], [/\s*«محدثة»$/g, ''], [/\s*\(updated\s+copy\)$/gi, ''],
      // R78: (final copy) survived (نسخة نهائية bare since R67).
      [/\s*\(final\s+copy\)$/gi, ''],
      // R79: نسخة أخيرة/last copy bare, [أخيرة]/{أخيرة}/«أخيرة»/(last copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:أخيرة|الأخيرة)\)$/g, ''], [/\s*\[أخيرة\]$/g, ''], [/\s*\{أخيرة\}$/g, ''],
      [/\s*«أخيرة»$/g, ''], [/\s*\(last\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:أخيرة|الأخيرة)$/, ''],
      // R80: نسخة ختامية/closing copy bare, [ختامية]/{ختامية}/«ختامية»/(closing copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:ختامية|الختامية)\)$/g, ''], [/\s*\[ختامية\]$/g, ''],
      [/\s*\{ختامية\}$/g, ''], [/\s*«ختامية»$/g, ''], [/\s*\(closing\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?closing\s+copy$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:ختامية|الختامية)$/, ''],
      // R81: نسخة وداعية/farewell copy bare, [وداعية]/{وداعية}/«وداعية»/(farewell copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:وداعية|الوداعية)\)$/g, ''], [/\s*\[وداعية\]$/g, ''],
      [/\s*\{وداعية\}$/g, ''], [/\s*«وداعية»$/g, ''], [/\s*\(farewell\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?farewell\s+copy$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:وداعية|الوداعية)$/, ''],
      // R82: نسخة تذكارية/souvenir copy bare, [تذكارية]/{تذكارية}/«تذكارية»/(souvenir copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:تذكارية|التذكارية)\)$/g, ''], [/\s*\[تذكارية\]$/g, ''],
      [/\s*\{تذكارية\}$/g, ''], [/\s*«تذكارية»$/g, ''], [/\s*\(souvenir\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?souvenir\s+copy$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:تذكارية|التذكارية)$/, ''],
      // R83: نسخة احتفالية/celebration copy bare, [احتفالية]/{احتفالية}/«احتفالية»/(celebration copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:احتفالية|الاحتفالية)\)$/g, ''], [/\s*\[احتفالية\]$/g, ''],
      [/\s*\{احتفالية\}$/g, ''], [/\s*«احتفالية»$/g, ''], [/\s*\(celebration\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?celebration\s+copy$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:احتفالية|الاحتفالية)$/, ''],
      // R84: نسخة مهرجانية/festival copy bare, [مهرجانية]/{مهرجانية}/«مهرجانية»/(festival copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:مهرجانية|المهرجانية)\)$/g, ''], [/\s*\[مهرجانية\]$/g, ''],
      [/\s*\{مهرجانية\}$/g, ''], [/\s*«مهرجانية»$/g, ''], [/\s*\(festival\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?festival\s+copy$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:مهرجانية|المهرجانية)$/, ''],
      // R85: نسخة كرنفالية/carnival copy bare, [كرنفالية]/{كرنفالية}/«كرنفالية»/(carnival copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:كرنفالية|الكرنفالية)\)$/g, ''], [/\s*\[كرنفالية\]$/g, ''],
      [/\s*\{كرنفالية\}$/g, ''], [/\s*«كرنفالية»$/g, ''], [/\s*\(carnival\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?carnival\s+copy$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:كرنفالية|الكرنفالية)$/, ''],
      // R86: نسخة استعراضية/show copy bare, [استعراضية]/{استعراضية}/«استعراضية»/(show copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:استعراضية|الاستعراضية)\)$/g, ''], [/\s*\[استعراضية\]$/g, ''],
      [/\s*\{استعراضية\}$/g, ''], [/\s*«استعراضية»$/g, ''], [/\s*\(show\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?show\s+copy$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:استعراضية|الاستعراضية)$/, ''],
      // R87: نسخة عرضية/presentation copy bare, [عرضية]/{عرضية}/«عرضية»/(presentation copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:عرضية|العرضية)\)$/g, ''], [/\s*\[عرضية\]$/g, ''], [/\s*\{عرضية\}$/g, ''],
      [/\s*«عرضية»$/g, ''], [/\s*\(presentation\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?presentation\s+copy$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:عرضية|العرضية)$/, ''],
      // R88: نسخة تدريبية/training copy bare, [تدريبية]/{تدريبية}/«تدريبية»/(training copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:تدريبية|التدريبية)\)$/g, ''], [/\s*\[تدريبية\]$/g, ''],
      [/\s*\{تدريبية\}$/g, ''], [/\s*«تدريبية»$/g, ''], [/\s*\(training\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?training\s+copy$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:تدريبية|التدريبية)$/, ''],
      // R89: نسخة تعليمية/educational copy bare, [تعليمية]/{تعليمية}/«تعليمية»/(educational copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:تعليمية|التعليمية)\)$/g, ''], [/\s*\[تعليمية\]$/g, ''],
      [/\s*\{تعليمية\}$/g, ''], [/\s*«تعليمية»$/g, ''], [/\s*\(educational\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?educational\s+copy$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:تعليمية|التعليمية)$/, ''],
      // R90: نسخة مدرسية/school copy bare, [مدرسية]/{مدرسية}/«مدرسية»/(school copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:مدرسية|المدرسية)\)$/g, ''], [/\s*\[مدرسية\]$/g, ''],
      [/\s*\{مدرسية\}$/g, ''], [/\s*«مدرسية»$/g, ''], [/\s*\(school\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?school\s+copy$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:مدرسية|المدرسية)$/, ''],
      // R91: نسخة جامعية/university copy bare, [جامعية]/{جامعية}/«جامعية»/(university copy) survived.
      [/\s*\((?:نسخة|النسخة)\s+(?:جامعية|الجامعية)\)$/g, ''], [/\s*\[جامعية\]$/g, ''],
      [/\s*\{جامعية\}$/g, ''], [/\s*«جامعية»$/g, ''], [/\s*\(university\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?university\s+copy$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:جامعية|الجامعية)$/, ''],
      // R92: نسخة أكاديمية/academic copy bare, [أكاديمية]/{أكاديمية}/«أكاديمية»/(academic copy) survived.
      // R93: نسخة بحثية/research copy bare+bracketed survived likewise.
      // R94: نسخة علمية/scientific copy bare+bracketed survived likewise.
      // R95: نسخة فنية/artistic copy bare+bracketed survived likewise.
      // R96: نسخة أدبية/literary copy bare+bracketed survived likewise.
      // R97: نسخة شعرية/poetic copy bare+bracketed survived likewise.
      // R98: نسخة موسيقية/musical copy bare+bracketed survived likewise.
      // R99: نسخة مسرحية/theatrical copy bare+bracketed survived likewise.
      // R100: نسخة سينمائية/cinematic copy bare+bracketed survived likewise.
      // R101: نسخة تلفزيونية/television copy bare+bracketed survived likewise.
      // R102: نسخة إذاعية/radio copy bare+bracketed survived likewise.
      // R103: نسخة صحفية/newspaper copy bare+bracketed survived likewise.
      // R104: نسخة مجلة/magazine copy bare+bracketed survived likewise.
      // R105: نسخة دورية/periodical copy bare+bracketed survived likewise.
      // R106: نسخة نشرة/bulletin copy bare+bracketed survived likewise.
      // R107: نسخة مطبوعة/printed copy bare+bracketed survived likewise.
      // R108: نسخة مصورة/photocopied copy bare+bracketed survived likewise.
      // R109: نسخة ممسوحة/scanned copy bare+bracketed survived likewise.
      // R110: نسخة رقمية/digital copy bare+bracketed survived likewise.
      // R111: نسخة إلكترونية/electronic copy bare+bracketed survived likewise.
      // R112: نسخة افتراضية/virtual copy bare+bracketed survived likewise.
      // R113: نسخة سحابية/cloud copy bare+bracketed survived likewise.
      // R114: نسخة مؤرشفة/archived copy bare+bracketed survived likewise.
      // R115: نسخة محفوظة/preserved copy bare+bracketed survived likewise.
      // R116: نسخة مخزنة/stored copy bare+bracketed survived likewise.
      // R117: نسخة مودعة/deposited copy bare+bracketed survived likewise.
      // R118: نسخة مسجلة/recorded copy bare+bracketed survived likewise.
      // R119: نسخة منقولة/transferred copy bare+bracketed survived likewise.
      // R120: نسخة مهجرة/migrated copy bare+bracketed survived likewise.
      // R121: نسخة مكررة/duplicated copy bracketed+definite survived likewise (bare نسخة مكررة already worked).
      // R122: نسخة إضافية/additional copy English bare+bracketed survived likewise (Arabic already worked).
      // R123: نسخة بديلة/alternative copy bare+bracketed+definite survived likewise.
      // R124: نسخة ثانوية/secondary copy bare+bracketed+definite survived likewise.
      // R125: نسخة مكتبية/office copy bare+bracketed+definite survived likewise.
      // R126: نسخة منزلية/home copy bare+bracketed+definite survived likewise.
      // R127: نسخة صفية/class copy bare+bracketed+definite survived likewise.
      // R128: نسخة طلابية/student copy bare+bracketed+definite survived likewise.
      // R129: نسخة أسرية/family copy bare+bracketed+definite survived likewise.
      // R130: نسخة إدارية/administrative copy bare+bracketed+definite survived likewise (نسخة مدرسية/school copy already worked).
      // R131: نسخة شخصية/personal copy bare+bracketed+definite survived likewise (نسخة إدارية/administrative copy already worked).
      // R132: نسخة خاصة/private copy bare+bracketed+definite survived likewise (نسخة شخصية/personal copy already worked).
      // R133: نسخة عامة/public copy bare+bracketed+definite survived likewise (نسخة خاصة/private copy already worked).
      // R134: نسخة حكومية/governmental copy bare+bracketed+definite survived likewise (نسخة عامة/public copy already worked).
      // R135: نسخة وزارية/ministerial copy bare+bracketed+definite survived likewise (نسخة حكومية/governmental copy already worked).
      // R136: نسخة بلدية/municipal copy bare+bracketed+definite survived likewise (نسخة وزارية/ministerial copy already worked).
      // R137: نسخة إقليمية/regional copy bare+bracketed+definite survived likewise (نسخة بلدية/municipal copy already worked).
      // R138: نسخة محلية/local copy bare+bracketed+definite survived likewise (نسخة إقليمية/regional copy already worked).
      // R139: نسخة وطنية/national copy bare+bracketed+definite survived likewise (نسخة محلية/local copy already worked).
      // R140: نسخة دولية/international copy bare+bracketed+definite survived likewise (نسخة وطنية/national copy already worked).
      // R141: نسخة عالمية/global copy bare+bracketed+definite survived likewise (نسخة دولية/international copy already worked).
      // R142: نسخة كونية/cosmic copy bare+bracketed+definite survived likewise (نسخة عالمية/global copy already worked).
      // R143: نسخة مجرية/galactic copy bare+bracketed+definite survived likewise (نسخة كونية/cosmic copy already worked).
      // R144: نسخة نجمية/stellar copy bare+bracketed+definite survived likewise (نسخة مجرية/galactic copy already worked).
      // R145: نسخة كوكبية/planetary copy bare+bracketed+definite survived likewise (نسخة نجمية/stellar copy already worked).
      [/\s*\((?:نسخة|النسخة)\s+(?:أكاديمية|الأكاديمية|بحثية|البحثية|علمية|العلمية|فنية|الفنية|أدبية|الأدبية|شعرية|الشعرية|موسيقية|الموسيقية|مسرحية|المسرحية|سينمائية|السينمائية|تلفزيونية|التلفزيونية|إذاعية|الإذاعية|صحفية|الصحفية|مجلة|المجلة|دورية|الدورية|نشرة|النشرة|مطبوعة|المطبوعة|مصورة|المصورة|ممسوحة|الممسوحة|رقمية|الرقمية|إلكترونية|الإلكترونية|افتراضية|الافتراضية|سحابية|مؤرشفة|محفوظة|مخزنة|مودعة|مسجلة|منقولة|مهجرة|مكررة|السحابية|المؤرشفة|المحفوظة|المخزنة|المودعة|المسجلة|المنقولة|المهجرة|المكررة|بديلة|البديلة|ثانوية|الثانوية|مكتبية|المكتبية|منزلية|المنزلية|صفية|الصفية|طلابية|الطلابية|أسرية|الأسرية|إدارية|الإدارية|شخصية|الشخصية|خاصة|الخاصة|عامة|العامة|حكومية|الحكومية|وزارية|الوزارية|بلدية|البلدية|إقليمية|الإقليمية|محلية|المحلية|وطنية|الوطنية|دولية|الدولية|عالمية|العالمية|كونية|الكونية|مجرية|المجرية|نجمية|النجمية|كوكبية|الكوكبية|شمسية|الشمسية|قمرية|أرضية|القمرية|أرضية|الأرضية|بحرية|البحرية|جوية|الجوية|فضائية|الفضائية|مدارية|المدارية)\)$/g, ''],
      [/\s*\[(?:أكاديمية|بحثية|علمية|فنية|أدبية|شعرية|موسيقية|مسرحية|سينمائية|تلفزيونية|إذاعية|صحفية|مجلة|دورية|نشرة|مطبوعة|مصورة|ممسوحة|رقمية|إلكترونية|افتراضية|سحابية|مؤرشفة|محفوظة|مخزنة|مودعة|مسجلة|منقولة|مهجرة|مكررة|بديلة|ثانوية|مكتبية|منزلية|صفية|طلابية|أسرية|إدارية|شخصية|خاصة|عامة|حكومية|وزارية|بلدية|إقليمية|محلية|وطنية|دولية|عالمية|كونية|مجرية|نجمية|كوكبية|شمسية|الشمسية|قمرية|القمرية|أرضية|الأرضية|بحرية|جوية|فضائية|مدارية)\]$/g, ''],
      [/\s*\{(?:أكاديمية|بحثية|علمية|فنية|أدبية|شعرية|موسيقية|مسرحية|سينمائية|تلفزيونية|إذاعية|صحفية|مجلة|دورية|نشرة|مطبوعة|مصورة|ممسوحة|رقمية|إلكترونية|افتراضية|سحابية|مؤرشفة|محفوظة|مخزنة|مودعة|مسجلة|منقولة|مهجرة|مكررة|بديلة|ثانوية|مكتبية|منزلية|صفية|طلابية|أسرية|إدارية|شخصية|خاصة|عامة|حكومية|وزارية|بلدية|إقليمية|محلية|وطنية|دولية|عالمية|كونية|مجرية|نجمية|كوكبية|شمسية|الشمسية|قمرية|القمرية|أرضية|الأرضية|بحرية|جوية|فضائية|مدارية)\}$/g, ''],
      [/\s*«(?:أكاديمية|بحثية|علمية|فنية|أدبية|شعرية|موسيقية|مسرحية|سينمائية|تلفزيونية|إذاعية|صحفية|مجلة|دورية|نشرة|مطبوعة|مصورة|ممسوحة|رقمية|إلكترونية|افتراضية|سحابية|مؤرشفة|محفوظة|مخزنة|مودعة|مسجلة|منقولة|مهجرة|مكررة|بديلة|ثانوية|مكتبية|منزلية|صفية|طلابية|أسرية|إدارية|شخصية|خاصة|عامة|حكومية|وزارية|بلدية|إقليمية|محلية|وطنية|دولية|عالمية|كونية|مجرية|نجمية|كوكبية|شمسية|الشمسية|قمرية|القمرية|أرضية|الأرضية|بحرية|جوية|فضائية|مدارية)»$/g, ''],
      [/\s*\((?:academic|research|scientific|artistic|literary|poetic|musical|theatrical|cinematic|television|radio|newspaper|magazine|periodical|bulletin|printed|photocopied|scanned|digital|electronic|virtual|cloud|archived|preserved|stored|deposited|recorded|transferred|migrated|duplicated|additional|alternative|secondary|office|home|class|student|family|administrative|personal|private|public|governmental|ministerial|municipal|regional|local|national|international|global|cosmic|galactic|stellar|planetary|solar|lunar|terrestrial|marine|aerial|space|orbital)\s+copy\)$/gi, ''],
      [/\s*(?:[-–—]\s*)?(?:academic|research|scientific|artistic|literary|poetic|musical|theatrical|cinematic|television|radio|newspaper|magazine|periodical|bulletin|printed|photocopied|scanned|digital|electronic|virtual|cloud|archived|preserved|stored|deposited|recorded|transferred|migrated|duplicated|additional|alternative|secondary|office|home|class|student|family|administrative|personal|private|public|governmental|ministerial|municipal|regional|local|national|international|global|cosmic|galactic|stellar|planetary|solar|lunar|terrestrial|marine|aerial|space|orbital)\s+copy$/gi, ''],
      [/\s*(?:\[solar\]|\{solar\}|«solar»|\(solar\))$/i, ''],
      // R153: bracketed [solar]/{solar}/«solar»/(solar) survived (bare solar copy already worked)
      [/\s*(?:\[lunar\]|\{lunar\}|«lunar»|\(lunar\))$/i, ''],
      // R154: bracketed [lunar]/{lunar}/«lunar»/(lunar) survived (bare lunar copy already worked)
      [/\s*(?:\[terrestrial\]|\{terrestrial\}|«terrestrial»|\(terrestrial\))$/i, ''],
      // R155: bracketed [terrestrial]/{terrestrial}/«terrestrial»/(terrestrial) survived (bare terrestrial copy already worked)
      [/\s*(?:\[marine\]|\{marine\}|«marine»|\(marine\)|\[البحرية\]|\{البحرية\}|«البحرية»|\(البحرية\))$/i, ''],
      // R156: bracketed [marine]/{marine}/«marine»/(marine) + definite [البحرية] survived (bare marine copy already worked)
      [/\s*(?:\[aerial\]|\{aerial\}|«aerial»|\(aerial\)|\[الجوية\]|\{الجوية\}|«الجوية»|\(الجوية\))$/i, ''],
      // R157: bracketed [aerial]/{aerial}/«aerial»/(aerial) + definite [الجوية] survived (bare aerial copy/[جوية] already worked)
      [/\s*(?:\[space\]|\{space\}|«space»|\(space\)|\[الفضائية\]|\{الفضائية\}|«الفضائية»|\(الفضائية\))$/i, ''],
      // R158: bracketed [space]/{space}/«space»/(space) + definite [الفضائية] survived (bare space copy/[فضائية] already worked)
      [/\s*(?:\[orbital\]|\{orbital\}|«orbital»|\(orbital\)|\[المدارية\]|\{المدارية\}|«المدارية»|\(المدارية\))$/i, ''],
      // R159: bracketed [orbital]/{orbital}/«orbital»/(orbital) + definite [المدارية] survived (bare orbital copy/[مدارية] already worked)
      [/\s*(?:\[cosmic\]|\{cosmic\}|«cosmic»|\(cosmic\)|\[الكونية\]|\{الكونية\}|«الكونية»|\(الكونية\))$/i, ''],
      // R160: bracketed [cosmic]/{cosmic}/«cosmic»/(cosmic) + definite [الكونية] survived (bare cosmic copy/[كونية] already worked)
      [/\s*(?:\[stellar\]|\{stellar\}|«stellar»|\(stellar\)|\[النجمية\]|\{النجمية\}|«النجمية»|\(النجمية\))$/i, ''],
      // R161: bracketed [stellar]/{stellar}/«stellar»/(stellar) + definite [النجمية] survived (bare stellar copy/[نجمية] already worked)
      [/\s*(?:\[galactic\]|\{galactic\}|«galactic»|\(galactic\)|\[المجرية\]|\{المجرية\}|«المجرية»|\(المجرية\))$/i, ''],
      // R162: bracketed [galactic]/{galactic}/«galactic»/(galactic) + definite [المجرية] survived (bare galactic copy/[نجمية] already worked)
      [/\s*(?:\[planetary\]|\{planetary\}|«planetary»|\(planetary\)|\[الكوكبية\]|\{الكوكبية\}|«الكوكبية»|\(الكوكبية\))$/i, ''],
      // R163: bracketed [planetary]/{planetary}/«planetary»/(planetary) + definite [الكوكبية] survived (bare planetary copy/[كوكبية] already worked)
      [/\s*\(الشمسية\)$/, ''],
      // R164: definite paren (الشمسية) survived (bare نسخة شمسية/solar copy, [solar]/{solar}/«solar»/(solar) and [الشمسية]/{الشمسية}/«الشمسية» already worked)
      [/\s*(?:[-–—]\s*)?(?:نسخة|النسخة)\s+(?:أكاديمية|الأكاديمية|بحثية|البحثية|علمية|العلمية|فنية|الفنية|أدبية|الأدبية|شعرية|الشعرية|موسيقية|الموسيقية|مسرحية|المسرحية|سينمائية|السينمائية|تلفزيونية|التلفزيونية|إذاعية|الإذاعية|صحفية|الصحفية|مجلة|المجلة|دورية|الدورية|نشرة|النشرة|مطبوعة|المطبوعة|مصورة|المصورة|ممسوحة|الممسوحة|رقمية|الرقمية|إلكترونية|الإلكترونية|افتراضية|الافتراضية|سحابية|مؤرشفة|محفوظة|مخزنة|مودعة|مسجلة|منقولة|مهجرة|مكررة|السحابية|المؤرشفة|المحفوظة|المخزنة|المودعة|المسجلة|المنقولة|المهجرة|المكررة|بديلة|البديلة|ثانوية|الثانوية|مكتبية|المكتبية|منزلية|المنزلية|صفية|الصفية|طلابية|الطلابية|أسرية|الأسرية|إدارية|الإدارية|شخصية|الشخصية|خاصة|الخاصة|عامة|العامة|حكومية|الحكومية|وزارية|الوزارية|بلدية|البلدية|إقليمية|الإقليمية|محلية|المحلية|وطنية|الوطنية|دولية|الدولية|عالمية|العالمية|كونية|الكونية|مجرية|المجرية|نجمية|النجمية|كوكبية|الكوكبية|شمسية|الشمسية|قمرية|أرضية|القمرية|أرضية|الأرضية|بحرية|البحرية|جوية|الجوية|فضائية|الفضائية|مدارية|المدارية)$/, ''],
    ])
    .trim();
    if (next === out.trim()) { out = next; break; }
    out = next;
  }
  return out;
}

/**
 * Converts keycap-digit emojis (e.g. "2️⃣0️⃣", "6️⃣0️⃣", "🔟", "💯") into clean plain text ("20", "60", "10", "100")
 * without spaces or variation selector gaps.
 */
export function normalizeDisplayEmoji(emoji: string | undefined): { text: string; isNumberBadge: boolean } {
  if (!emoji) return { text: '', isNumberBadge: false };

  let normalized = emoji
    .normalize('NFKC') // R40: fullwidth digit badge ('２０') not a number
    .trim()
    // R23 R30: Arabic-Indic digit badges ('٢٠') were not numbers.
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
    .replace(/🔟/g, '10')
    .replace(/💯/g, '100')
    .replace(/([0-9#*])\uFE0F?\u20E3/g, '$1')
    .replace(/\uFE0F/g, '');

  normalized = normalized.replace(/(\d)\s+(?=\d)/g, '$1').trim();

  const isNumberBadge = /^\d+$/.test(normalized);
  return { text: normalized, isNumberBadge };
}

export function stripEmoji(str: string): string {
  if (typeof str !== 'string' || !str) return '';
  return str
    .replace(/([0-9#*])\uFE0F?\u20E3/g, '')
    .replace(/🔟|💯/g, '')
    // R23 R27: flags (regional indicators), ZWJ sequences and
    // newer pictographs survived into worksheet word text.
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F\u200D\u{1F1E6}-\u{1F1FF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeArabicHint(str: string | undefined): string {
  // R23 R32: a numeric synced arabic field crashed worksheet build;
  // fullwidth brackets （كلب） and ZWSP padding kept the brackets on
  // the printed hint.
  if (typeof str !== 'string' || !str) return '';
  let cleaned = str.normalize('NFKC')
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '').trim();
  while (cleaned.startsWith('((') && cleaned.endsWith('))')) {
    cleaned = '(' + cleaned.slice(2, -2).trim() + ')';
  }
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    const inner = cleaned.slice(1, -1).trim();
    let balance = 0;
    let ok = true;
    for (let i = 0; i < inner.length; i++) {
      if (inner[i] === '(') balance++;
      if (inner[i] === ')') balance--;
      if (balance < 0) {
        ok = false;
        break;
      }
    }
    if (ok && balance === 0) {
      cleaned = inner;
    }
  }
  return cleaned;
}

const GERMAN_WORD_TO_NUMERAL: Record<string, string> = {
  null: '0',
  eins: '1',
  zwei: '2',
  drei: '3',
  vier: '4',
  fünf: '5',
  sechs: '6',
  sieben: '7',
  acht: '8',
  neun: '9',
  zehn: '10',
  elf: '11',
  zwölf: '12',
  dreizehn: '13',
  vierzehn: '14',
  fünfzehn: '15',
  sechzehn: '16',
  siebzehn: '17',
  achtzehn: '18',
  neunzehn: '19',
  zwanzig: '20',
  dreißig: '30',
  dreissig: '30',
  vierzig: '40',
  fünfzig: '50',
  sechzig: '60',
  siebzig: '70',
  achtzig: '80',
  neunzig: '90',
  hundert: '100',
  einhundert: '100',
  tausend: '1000',
  eintausend: '1000'
};

export function extractNumeralForItem(item: LernstudioItem): string | undefined {
  if (!item || typeof item !== 'object') return undefined;
  const normEmoji = normalizeDisplayEmoji(typeof item.emoji === 'string' ? item.emoji : undefined);
  if (normEmoji.isNumberBadge && normEmoji.text) {
    return normEmoji.text;
  }
  const cleanGerman = stripEmoji(typeof item.german === 'string' ? item.german : '')
    .normalize('NFKC').toLowerCase().trim()
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10));
  // R23 R40: a plain/Arabic/fullwidth digit item ('10'/'١٠'/'１０')
  // got no numeral badge at all.
  if (/^\d+$/.test(cleanGerman)) return cleanGerman;
  // R48: grouped digit item ('1.000'/'10.000'/'1.000.000') got no badge.
  if (/^\d{1,3}(?:\.\d{3})+$/.test(cleanGerman)) return cleanGerman.replace(/\./g, '');
  // R49: decimal item ('1,5' / 'eins Komma fünf') got no badge.
  if (/^\d+,\d+$/.test(cleanGerman)) return cleanGerman;
  const komma = cleanGerman.match(/^(\S+) komma (\S+)$/);
  if (komma && GERMAN_WORD_TO_NUMERAL[komma[1]] && GERMAN_WORD_TO_NUMERAL[komma[2]]) {
    return `${GERMAN_WORD_TO_NUMERAL[komma[1]]},${GERMAN_WORD_TO_NUMERAL[komma[2]]}`;
  }
  // R50: fraction ('1/2'), dotted ordinal ('1.') and anderthalb
  // items got no badge.
  const rawGerman = stripEmoji(typeof item.german === 'string' ? item.german : '').trim();
  const unicodeFraction: Record<string, string> = { '½': '1/2', '¼': '1/4', '¾': '3/4', '⅓': '1/3', '⅔': '2/3' };
  if (Object.prototype.hasOwnProperty.call(unicodeFraction, rawGerman)) return unicodeFraction[rawGerman]; // 'constructor' leaked Object
  const mixedUnicode = rawGerman.match(/^(\d+)([½¼¾⅓⅔])$/);
  if (mixedUnicode) return `${mixedUnicode[1]} ${unicodeFraction[mixedUnicode[2]]}`;
  // (raw check first: NFKC turns '1½' into '11⁄2')
  const fraction = cleanGerman.match(/^(\d+)[\/⁄](\d+)$/);
  if (fraction && Number(fraction[2]) > 0) return `${fraction[1]}/${fraction[2]}`;
  // R51: fraction words / unicode / mixed ('ein Drittel'/'die
  // Hälfte'/'½' via NFKC '1⁄2'/'1 1/2'/'نصف') got no badge.
  const mixed = cleanGerman.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed && Number(mixed[3]) > 0) return cleanGerman;
  const FRACTION_WORDS: Record<string, string> = {
    'ein drittel': '1/3', 'zwei drittel': '2/3', 'ein viertel': '1/4',
    'drei viertel': '3/4', 'die hälfte': '1/2', 'hälfte': '1/2',
    'نصف': '1/2', 'ربع': '1/4', 'ثلث': '1/3', 'ثلاثة أرباع': '3/4',
    'ثلثان': '2/3', 'ثلثين': '2/3',
    // R52: الخمس/سدس/العشر fractions got no badge.
    'الخمس': '1/5', 'سدس': '1/6', 'السدس': '1/6', 'العشر': '1/10',
    // R53: الربع/الثمن/ثلاثة أخماس fractions got no badge.
    'الربع': '1/4', 'الثلث': '1/3', 'الثمن': '1/8', 'السبع': '1/7',
    'التسع': '1/9', 'ثلاثة أخماس': '3/5', 'أربعة أخماس': '4/5',
    'خمسة أسداس': '5/6',
    // R54: النصف/خمسة أثمان/سبعة أعشار fractions got no badge.
    'النصف': '1/2', 'خمسة أثمان': '5/8', 'سبعة أعشار': '7/10',
    'الثلثان': '2/3', 'تسعة أعشار': '9/10', // R55
    'الربعان': '1/2', 'الخمسة أسداس': '5/6', 'سبعة أثمان': '7/8',
    'ثلاثة أعشار': '3/10', // R56
    'أربعة أسباع': '4/7', 'خمسة أتساع': '5/9', 'ستة أسباع': '6/7',
    'النصفان': '1/2', // R57
    'خمسة أسباع': '5/7', 'ثلاثة أتساع': '3/9', 'أربعة أتساع': '4/9', // R58
    'سبعة أتساع': '7/9', // R59
    'ثمانية أعشار': '8/10', // R60
    'ستة أعشار': '6/10', 'أربعة أعشار': '4/10', // R61
    'خمسة أعشار': '5/10', // R62
  };
  const fractionKey = cleanGerman.replace(/[ـ\u064B-\u065F\u0670]/g, '');
  if (Object.prototype.hasOwnProperty.call(FRACTION_WORDS, fractionKey)) {
    return FRACTION_WORDS[fractionKey];
  }
  // R52: -tel fractions ('ein Fünftel' … 'ein Zehntel') got no badge.
  const telFraction = cleanGerman.match(
    /^(ein|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun)\s+(drittel|viertel|fünftel|sechstel|siebtel|achtel|neuntel|zehntel|elftel|zwölftel|dreizehntel|vierzehntel|fünfzehntel|sechzehntel|siebzehntel|achtzehntel|neunzehntel|zwanzigstel|einundzwanzigstel|zweiundzwanzigstel|dreiundzwanzigstel|vierundzwanzigstel|fünfundzwanzigstel|dreißigstel|vierzigstel|fünfzigstel|sechzigstel|siebzigstel|achtzigstel|neunzigstel|hundertstel|tausendstel|millionstel|milliardstel)$/); // R53-R55; R56: Siebzehntel..Milliardstel
  if (telFraction) {
    const denom: Record<string, number> = {
      drittel: 3, viertel: 4, 'fünftel': 5, sechstel: 6, siebtel: 7,
      achtel: 8, neuntel: 9, zehntel: 10, elftel: 11, 'zwölftel': 12,
      dreizehntel: 13, vierzehntel: 14, 'fünfzehntel': 15, sechzehntel: 16,
      siebzehntel: 17, achtzehntel: 18, neunzehntel: 19,
      zwanzigstel: 20, einundzwanzigstel: 21, zweiundzwanzigstel: 22,
      dreiundzwanzigstel: 23, vierundzwanzigstel: 24,
      'fünfundzwanzigstel': 25, 'dreißigstel': 30, vierzigstel: 40,
      'fünfzigstel': 50, sechzigstel: 60, siebzigstel: 70,
      achtzigstel: 80, neunzigstel: 90,
      hundertstel: 100, tausendstel: 1000, millionstel: 1000000,
      milliardstel: 1000000000, // R56
    };
    const numer = GERMAN_WORD_TO_NUMERAL[telFraction[1] === 'ein' ? 'eins' : telFraction[1]];
    if (numer && Number(numer) < denom[telFraction[2]]) {
      return `${numer}/${denom[telFraction[2]]}`;
    }
  }
  // R52: percent item ('50%' / 'fünfzig Prozent' / '٥٠٪') got no badge.
  const percent = cleanGerman.match(/^(\d+(?:[.,]\d+)?)\s*(?:%|٪|prozent)$/)
    || cleanGerman.match(/^(\S+)\s+prozent$/)
    || cleanGerman.match(/^(\S+)\s+(?:بالمائة|بالمئة|في المائة|في المئة)$/); // R63: عشرون بالمائة
  if (percent) {
    const value = /^\d/.test(percent[1])
      ? percent[1] : GERMAN_WORD_TO_NUMERAL[percent[1]]
        // R53: compound percent word ('fünfundzwanzig Prozent').
        ?? extractNumeralForItem({ german: percent[1] } as LernstudioItem);
    if (value) return `${value}%`;
  }
  if (/^\d+\.$/.test(cleanGerman)) return cleanGerman;
  if (cleanGerman === 'anderthalb' || cleanGerman === 'eineinhalb') return '1,5';
  if (cleanGerman === 'zweieinhalb') return '2,5';
  // R49: ordinal item ('erste'/'zwölfte'/'einundzwanzigste') got no badge.
  const ORDINALS: Record<string, string> = {
    erste: '1.', zweite: '2.', dritte: '3.', vierte: '4.', fünfte: '5.',
    sechste: '6.', siebte: '7.', achte: '8.', neunte: '9.', zehnte: '10.',
    elfte: '11.', zwölfte: '12.',
  };
  if (Object.prototype.hasOwnProperty.call(ORDINALS, cleanGerman)) return ORDINALS[cleanGerman];
  // R57: 'der erste'/'die zweite'/'hundertster'/'tausendster' no badge.
  const articleOrdinal = cleanGerman.match(/^(?:der|die|das|den|dem|des)\s+(\S+)$/); // R58: den dritten/dem ersten
  if (articleOrdinal) {
    const n = extractNumeralForItem({ german: articleOrdinal[1] } as LernstudioItem);
    if (n && /^\d+\.$/.test(n)) return n;
  }
  if (cleanGerman === 'hundertster' || cleanGerman === 'hundertste') return '100.';
  if (cleanGerman === 'tausendster' || cleanGerman === 'tausendste') return '1000.';
  if (cleanGerman === 'zweihundertster' || cleanGerman === 'zweihundertste') return '200.'; // R58
  if (cleanGerman === 'dreihundertster' || cleanGerman === 'dreihundertste') return '300.'; // R59
  if (cleanGerman === 'vierhundertster' || cleanGerman === 'vierhundertste') return '400.'; // R60
  if (cleanGerman === 'achthundertster' || cleanGerman === 'achthundertste') return '800.'; // R60
  if (cleanGerman === 'fünfhundertster' || cleanGerman === 'fünfhundertste') return '500.'; // R61
  if (cleanGerman === 'sechshundertster' || cleanGerman === 'sechshundertste') return '600.'; // R61
  if (cleanGerman === 'siebenhundertster' || cleanGerman === 'siebenhundertste') return '700.'; // R61
  if (cleanGerman === 'neunhundertster' || cleanGerman === 'neunhundertste') return '900.'; // R61
  if (cleanGerman === 'zweitausendster' || cleanGerman === 'zweitausendste') return '2000.'; // R63
  if (cleanGerman === 'dreitausendster' || cleanGerman === 'dreitausendste') return '3000.'; // R64
  if (cleanGerman === 'viertausendster' || cleanGerman === 'viertausendste') return '4000.'; // R65
  if (cleanGerman === 'fünftausendster' || cleanGerman === 'fünftausendste') return '5000.'; // R66
  if (cleanGerman === 'sechstausendster' || cleanGerman === 'sechstausendste') return '6000.'; // R67
  if (cleanGerman === 'siebentausendster' || cleanGerman === 'siebentausendste') return '7000.'; // R68
  if (cleanGerman === 'achttausendster' || cleanGerman === 'achttausendste') return '8000.'; // R69
  if (cleanGerman === 'neuntausendster' || cleanGerman === 'neuntausendste') return '9000.'; // R70
  if (cleanGerman === 'zehntausendster' || cleanGerman === 'zehntausendste') return '10000.'; // R71
  if (cleanGerman === 'elftausendster' || cleanGerman === 'elftausendste') return '11000.'; // R72
  if (cleanGerman === 'zwölftausendster' || cleanGerman === 'zwölftausendste') return '12000.'; // R73
  if (cleanGerman === 'dreizehntausendster' || cleanGerman === 'dreizehntausendste') return '13000.'; // R74
  if (cleanGerman === 'vierzehntausendster' || cleanGerman === 'vierzehntausendste') return '14000.'; // R75
  if (cleanGerman === 'fünfzehntausendster' || cleanGerman === 'fünfzehntausendste') return '15000.'; // R76
  if (cleanGerman === 'sechzehntausendster' || cleanGerman === 'sechzehntausendste') return '16000.'; // R76
  if (cleanGerman === 'siebzehntausendster' || cleanGerman === 'siebzehntausendste') return '17000.'; // R77
  if (cleanGerman === 'achtzehntausendster' || cleanGerman === 'achtzehntausendste') return '18000.'; // R77
  if (cleanGerman === 'neunzehntausendster' || cleanGerman === 'neunzehntausendste') return '19000.'; // R78
  if (cleanGerman === 'zwanzigtausendster' || cleanGerman === 'zwanzigtausendste') return '20000.'; // R78
  if (cleanGerman === 'einundzwanzigtausendster' || cleanGerman === 'einundzwanzigtausendste') return '21000.'; // R79
  if (cleanGerman === 'zweiundzwanzigtausendster' || cleanGerman === 'zweiundzwanzigtausendste') return '22000.'; // R79
  if (cleanGerman === 'dreiundzwanzigtausendster' || cleanGerman === 'dreiundzwanzigtausendste') return '23000.'; // R80
  if (cleanGerman === 'vierundzwanzigtausendster' || cleanGerman === 'vierundzwanzigtausendste') return '24000.'; // R81
  if (cleanGerman === 'fünfundzwanzigtausendster' || cleanGerman === 'fünfundzwanzigtausendste') return '25000.'; // R82
  if (cleanGerman === 'sechsundzwanzigtausendster' || cleanGerman === 'sechsundzwanzigtausendste') return '26000.'; // R83
  if (cleanGerman === 'siebenundzwanzigtausendster' || cleanGerman === 'siebenundzwanzigtausendste') return '27000.'; // R84
  if (cleanGerman === 'achtundzwanzigtausendster' || cleanGerman === 'achtundzwanzigtausendste') return '28000.'; // R85
  if (cleanGerman === 'neunundzwanzigtausendster' || cleanGerman === 'neunundzwanzigtausendste') return '29000.'; // R86
  if (cleanGerman === 'dreißigtausendster' || cleanGerman === 'dreißigtausendste') return '30000.'; // R87
  if (cleanGerman === 'einunddreißigtausendster' || cleanGerman === 'einunddreißigtausendste') return '31000.'; // R88
  if (cleanGerman === 'zweiunddreißigtausendster' || cleanGerman === 'zweiunddreißigtausendste') return '32000.'; // R89
  if (cleanGerman === 'dreiunddreißigtausendster' || cleanGerman === 'dreiunddreißigtausendste') return '33000.'; // R90
  if (cleanGerman === 'vierunddreißigtausendster' || cleanGerman === 'vierunddreißigtausendste') return '34000.'; // R91
  // R92: fünfunddreißigtausendster no badge; general <head>tausendster.
  const tausendOrdinal = cleanGerman.match(/^(.+)tausend(?:ster|stes|ste|sten|stem)$/); // R105: +…tausendsten/-stem; R127: +…tausendstes
  if (tausendOrdinal) {
    const headNum = extractNumeralForItem({ german: tausendOrdinal[1] } as LernstudioItem);
    if (headNum && /^\d+$/.test(headNum)) return `${Number(headNum) * 1000}.`;
  }
  // R57: 'ein Paar'/'zwei Paar' no badge.
  const paarDe = cleanGerman.match(/^(ein|eine|zwei|drei|vier|fünf|sechs|sieben|acht|neun)\s+paar$/);
  if (paarDe) {
    const unit = paarDe[1] === 'ein' || paarDe[1] === 'eine'
      ? 1 : Number(GERMAN_WORD_TO_NUMERAL[paarDe[1]]);
    if (Number.isFinite(unit)) return String(unit * 2);
  }
  // R51: declined ordinal endings ('erster'/'zwanzigster'/
  // 'einundzwanzigster') got no badge — normalise to the -e form.
  const ordinalVariant = cleanGerman.replace(/(?:en|em|er|es)$/, 'e');
  if (ordinalVariant !== cleanGerman
    && (Object.prototype.hasOwnProperty.call(ORDINALS, ordinalVariant)
      || /(?:zehnte|zigste|ßigste)$/.test(ordinalVariant))) {
    const variantNum = extractNumeralForItem({ german: ordinalVariant } as LernstudioItem);
    if (variantNum) return variantNum;
  }
  const ordinalBase = cleanGerman.endsWith('zehnte') ? cleanGerman.slice(0, -2)
    : /(?:zig|ßig)ste$/.test(cleanGerman) ? cleanGerman.slice(0, -3) : '';
  if (ordinalBase) {
    const baseNum = extractNumeralForItem({ german: ordinalBase } as LernstudioItem);
    if (baseNum && /^\d+$/.test(baseNum)) return `${baseNum}.`;
  }
  // R23 R9: 'constructor' resolved through the prototype chain and
  // returned a function as the numeral badge.
  if (Object.prototype.hasOwnProperty.call(GERMAN_WORD_TO_NUMERAL, cleanGerman)) {
    return GERMAN_WORD_TO_NUMERAL[cleanGerman];
  }
  // R23 R41: an Arabic numeral word in the german field ('عشرة', AI
  // import swapped the columns) got no badge.
  const ARABIC_WORD_TO_NUMERAL: Record<string, string> = {
    'صفر': '0', 'واحد': '1', 'اثنان': '2', 'اثنين': '2', 'ثلاثة': '3',
    'ثلاثه': '3', 'أربعة': '4', 'اربعة': '4', 'خمسة': '5', 'خمسه': '5',
    'ستة': '6', 'سته': '6', 'سبعة': '7', 'سبعه': '7', 'ثمانية': '8',
    'ثمانيه': '8', 'تسعة': '9', 'تسعه': '9', 'عشرة': '10', 'عشره': '10',
    'عشرون': '20', 'عشرين': '20', 'مائة': '100', 'مئة': '100', 'ألف': '1000',
    // R23 R44: Arabic tens beyond عشرون and the teens got no badge.
    'أحد عشر': '11', 'احد عشر': '11', 'اثنا عشر': '12', 'اثني عشر': '12',
    'ثلاثة عشر': '13', 'أربعة عشر': '14', 'اربعة عشر': '14',
    'خمسة عشر': '15', 'ستة عشر': '16', 'سبعة عشر': '17',
    'ثمانية عشر': '18', 'تسعة عشر': '19',
    'ثلاثون': '30', 'ثلاثين': '30', 'أربعون': '40', 'اربعون': '40',
    'أربعين': '40', 'اربعين': '40', 'خمسون': '50', 'خمسين': '50',
    'ستون': '60', 'ستين': '60', 'سبعون': '70', 'سبعين': '70',
    'ثمانون': '80', 'ثمانين': '80', 'تسعون': '90', 'تسعين': '90',
    // R23 R45: duals/hundreds compounds got no badge.
    'مائتان': '200', 'مائتين': '200', 'مئتان': '200', 'مئتين': '200',
    'ألفان': '2000', 'ألفين': '2000', 'الفان': '2000', 'الفين': '2000',
    'ثلاثمائة': '300', 'أربعمائة': '400', 'اربعمائة': '400',
    'خمسمائة': '500', 'ستمائة': '600', 'سبعمائة': '700',
    'ثمانمائة': '800', 'تسعمائة': '900',
    // R23 R46: feminine teens + million got no badge.
    'إحدى عشرة': '11', 'احدى عشرة': '11', 'اثنتا عشرة': '12',
    'اثنتي عشرة': '12', 'مليون': '1000000', 'مليونان': '2000000',
    'مليونين': '2000000',
    // R23 R47: مليار dual got no badge.
    'مليار': '1000000000', 'ملياران': '2000000000', 'مليارين': '2000000000',
    // R50: Arabic ordinals got no badge.
    'الأول': '1.', 'الاول': '1.', 'الثاني': '2.', 'الثالث': '3.',
    'الرابع': '4.', 'الخامس': '5.', 'السادس': '6.', 'السابع': '7.',
    'الثامن': '8.', 'التاسع': '9.', 'العاشر': '10.',
    'الحادي عشر': '11.', 'الثاني عشر': '12.',
    // R53: feminine ordinals got no badge.
    'الأولى': '1.', 'الاولى': '1.', 'الثانية': '2.', 'الثالثة': '3.',
    'الرابعة': '4.', 'الخامسة': '5.', 'السادسة': '6.', 'السابعة': '7.',
    'الثامنة': '8.', 'التاسعة': '9.', 'العاشرة': '10.',
    'الحادية عشرة': '11.', 'الثانية عشرة': '12.',
    'العشرون': '20.', 'العشرين': '20.', // R51
    'المائة': '100.', 'المئة': '100.', // R54: hundredth ordinal
    'المليون': '1000000', 'الألف': '1000', 'العشرة': '10', // R55: definite cardinals
    'المليار': '1000000000', 'المليونان': '2000000', 'المليونين': '2000000',
    'الألفان': '2000', 'الألفين': '2000',
    'الثلاثون': '30.', 'الثلاثين': '30.', 'الأربعون': '40.', 'الأربعين': '40.',
    'الخمسون': '50.', 'الستون': '60.', 'السبعون': '70.', 'الثمانون': '80.',
    'التسعون': '90.', 'نصف المليون': '500000', 'ربع المليون': '250000',
    'ثلاثة أرباع المليون': '750000', 'الدزينة': '12', 'نصف دزينة': '6', // R56
    'نصف': '1/2', 'ربع': '1/4', 'ثلث': '1/3', 'ثلاثة أرباع': '3/4',
    // R57: مليار ونصف/نصف مليار/مائتا مليون/نصف ألف/الواحد والعشرون.
    'مليار ونصف': '1500000000', 'نصف مليار': '500000000',
    'ربع مليار': '250000000', 'ثلاثة مليارات ونصف': '3500000000',
    'مائتا مليون': '200000000', 'مئتا مليون': '200000000',
    'نصف ألف': '500', 'ألف ونصف': '1500', 'دزينة': '12',
    'الملياران': '2000000000', 'المليارين': '2000000000',
    'الواحد والعشرون': '21.', 'الواحدة والعشرون': '21.',
    // R58: نصف مليون/دزينتان/تريليون/المائة والعشرون.
    'نصف مليون': '500000', 'مليون ونصف': '1500000',
    'خمسة ملايين ونصف': '5500000', 'ملياران ونصف': '2500000000',
    'تريليون': '1000000000000', 'ألف مليار': '1000000000000',
    'دزينتان': '24', 'دزينتين': '24', 'ثلاث دزينات': '36',
    'المائة والعشرون': '120.', 'المئة والعشرون': '120.',
    // R59: المائتان والعشرون/ثلاثة تريليونات/ستة ملايين ونصف/نصف تريليون.
    'خمس': '5', 'ست': '6', 'سبع': '7', 'ثماني': '8', 'تسع': '9', 'ثلاث': '3', 'أربع': '4', // R59: خمس دزينات head
    'المائتان والعشرون': '220.', 'المائتين والعشرين': '220.',
    'ثلاثة تريليونات': '3000000000000', 'نصف تريليون': '500000000000',
    'ستة ملايين ونصف': '6500000', 'ثلاث مليارات ونصف': '3500000000',
    '4٫5 مليون': '4500000', '4.5 مليون': '4500000', '4,5 مليون': '4500000',
    // R60: المائتان والثلاثون/أربعة ملايين ونصف/ثلاثة أرباع مليون/مائتا ألف.
    'المائتان والثلاثون': '230.', 'المائتين والثلاثين': '230.',
    'أربعة ملايين ونصف': '4500000', 'خمسة مليارات ونصف': '5500000000',
    'أربعة تريليونات': '4000000000000', 'ثلاثة أرباع مليون': '750000',
    'مائتا ألف': '200000', 'مئتا ألف': '200000',
    '١٫٥ مليار': '1500000000', '1٫5 مليار': '1500000000',
    '1.5 مليار': '1500000000', '1,5 مليار': '1500000000',
    // R61: المائتان والأربعون/ستة مليارات ونصف/خمسة تريليونات/ربع مليون.
    'المائتان والأربعون': '240.', 'المائتين والأربعين': '240.',
    'المائتان والخمسون': '250.', 'المائتان والستون': '260.',
    'ستة مليارات ونصف': '6500000000', 'خمسة تريليونات': '5000000000000',
    'ربع مليون': '250000',
    '٢٫٥ مليار': '2500000000', '2٫5 مليار': '2500000000',
    '2.5 مليار': '2500000000', '2,5 مليار': '2500000000',
    // R62: المائتان والسبعون/سبعة مليارات ونصف/ستة تريليونات.
    'المائتان والسبعون': '270.', 'المائتان والثمانون': '280.',
    'المائتان والتسعون': '290.', 'أربعمائة ألف': '400000',
    'خمسمائة ألف': '500000', 'سبعة مليارات ونصف': '7500000000',
    'ستة تريليونات': '6000000000000',
    '٣٫٥ مليار': '3500000000', '3٫5 مليار': '3500000000',
    '3.5 مليار': '3500000000', '3,5 مليار': '3500000000',
    // R63: الثلاثمائة والخمسة/ثمانية مليارات ونصف/سبعة تريليونات.
    'الثلاثمائة والخمسة': '305', 'ثمانية مليارات ونصف': '8500000000',
    'سبعة تريليونات': '7000000000000',
    '٤٫٥ مليار': '4500000000', '4٫5 مليار': '4500000000',
    '4.5 مليار': '4500000000', '4,5 مليار': '4500000000',
    // R64: الأربعمائة والسادس/تسعة مليارات ونصف/ثمانية تريليونات.
    'الأربعمائة والسادس': '406', 'تسعة مليارات ونصف': '9500000000',
    'ثمانية تريليونات': '8000000000000',
    '٥٫٥ مليار': '5500000000', '5٫5 مليار': '5500000000',
    '5.5 مليار': '5500000000', '5,5 مليار': '5500000000',
    // R65: الخمسمائة والسابع/الستمائة والثامن/تسعة تريليونات/٦٫٥ مليار.
    'الخمسمائة والسابع': '507', 'الستمائة والثامن': '608',
    'تسعة تريليونات': '9000000000000',
    '٦٫٥ مليار': '6500000000', '6٫5 مليار': '6500000000',
    '6.5 مليار': '6500000000', '6,5 مليار': '6500000000',
    // R66: السبعمائة والتاسع/الثمانمائة والعاشر/عشرة مليارات ونصف/٧٫٥ مليار.
    'السبعمائة والتاسع': '709', 'الثمانمائة والعاشر': '810',
    'عشرة مليارات ونصف': '10500000000',
    'عشرة تريليونات': '10000000000000',
    '٧٫٥ مليار': '7500000000', '7٫5 مليار': '7500000000',
    '7.5 مليار': '7500000000', '7,5 مليار': '7500000000',
    // R67: التسعمائة والحادي عشر/أحد عشر مليارا ونصف/٨٫٥ مليار.
    'التسعمائة والحادي عشر': '911',
    'أحد عشر مليارا ونصف': '11500000000',
    'اثنا عشر تريليونا': '12000000000000',
    '٨٫٥ مليار': '8500000000', '8٫5 مليار': '8500000000',
    '8.5 مليار': '8500000000', '8,5 مليار': '8500000000',
    // R68: التسعمائة والثاني عشر/اثنا عشر مليارا ونصف/٩٫٥ مليار.
    'التسعمائة والثاني عشر': '912',
    'اثنا عشر مليارا ونصف': '12500000000',
    'ثلاثة عشر تريليونا': '13000000000000',
    '٩٫٥ مليار': '9500000000', '9٫5 مليار': '9500000000',
    '9.5 مليار': '9500000000', '9,5 مليار': '9500000000',
    // R69: التسعمائة والثالث عشر/ثلاثة عشر مليارا ونصف/١٠٫٥ مليار.
    'التسعمائة والثالث عشر': '913',
    'ثلاثة عشر مليارا ونصف': '13500000000',
    'أربعة عشر تريليونا': '14000000000000',
    '١٠٫٥ مليار': '10500000000', '10٫5 مليار': '10500000000',
    '10.5 مليار': '10500000000', '10,5 مليار': '10500000000',
    // R70: التسعمائة والرابع عشر/أربعة عشر مليارا ونصف/١١٫٥ مليار.
    'التسعمائة والرابع عشر': '914',
    'أربعة عشر مليارا ونصف': '14500000000',
    'خمسة عشر تريليونا': '15000000000000',
    '١١٫٥ مليار': '11500000000', '11٫5 مليار': '11500000000',
    '11.5 مليار': '11500000000', '11,5 مليار': '11500000000',
    // R71: التسعمائة والخامس عشر/ستة عشر مليارا ونصف/١٢٫٥ مليار.
    'التسعمائة والخامس عشر': '915',
    'ستة عشر مليارا ونصف': '16500000000',
    'ستة عشر تريليونا': '16000000000000',
    '١٢٫٥ مليار': '12500000000', '12٫5 مليار': '12500000000',
    '12.5 مليار': '12500000000', '12,5 مليار': '12500000000',
    // R72: التسعمائة والسادس عشر/سبعة عشر مليارا ونصف/١٣٫٥ مليار.
    'التسعمائة والسادس عشر': '916',
    'سبعة عشر مليارا ونصف': '17500000000',
    'سبعة عشر تريليونا': '17000000000000',
    '١٣٫٥ مليار': '13500000000', '13٫5 مليار': '13500000000',
    '13.5 مليار': '13500000000', '13,5 مليار': '13500000000',
    // R73: التسعمائة والسابع عشر/ثمانية عشر مليارا ونصف/١٤٫٥ مليار.
    'التسعمائة والسابع عشر': '917',
    'ثمانية عشر مليارا ونصف': '18500000000',
    'ثمانية عشر تريليونا': '18000000000000',
    '١٤٫٥ مليار': '14500000000', '14٫5 مليار': '14500000000',
    '14.5 مليار': '14500000000', '14,5 مليار': '14500000000',
    // R74: التسعمائة والثامن عشر/تسعة عشر مليارا ونصف/١٥٫٥ مليار.
    'التسعمائة والثامن عشر': '918',
    'تسعة عشر مليارا ونصف': '19500000000',
    'تسعة عشر تريليونا': '19000000000000',
    '١٥٫٥ مليار': '15500000000', '15٫5 مليار': '15500000000',
    '15.5 مليار': '15500000000', '15,5 مليار': '15500000000',
    // R75: التسعمائة والتاسع عشر/عشرون مليارا ونصف/١٦٫٥ مليار.
    'التسعمائة والتاسع عشر': '919',
    // R76: التسعمائة والعشرون/واحد وعشرون مليارا ونصف/١٧٫٥ مليار.
    'التسعمائة والعشرون': '920', 'التسعمائة والحادي والعشرون': '921',
    'واحد وعشرون مليارا ونصف': '21500000000',
    'واحد وعشرون تريليونا': '21000000000000',
    '١٧٫٥ مليار': '17500000000', '17٫5 مليار': '17500000000',
    '17.5 مليار': '17500000000', '17,5 مليار': '17500000000',
    // R77: التسعمائة والثاني والعشرون/اثنان وعشرون مليارا ونصف/١٨٫٥ مليار.
    'التسعمائة والثاني والعشرون': '922', 'التسعمائة والثالث والعشرون': '923',
    'اثنان وعشرون مليارا ونصف': '22500000000',
    'اثنان وعشرون تريليونا': '22000000000000',
    '١٨٫٥ مليار': '18500000000', '18٫5 مليار': '18500000000',
    '18.5 مليار': '18500000000', '18,5 مليار': '18500000000',
    // R78: التسعمائة والرابع والعشرون/ثلاثة وعشرون مليارا ونصف/١٩٫٥ مليار.
    'التسعمائة والرابع والعشرون': '924', 'التسعمائة والخامس والعشرون': '925',
    'ثلاثة وعشرون مليارا ونصف': '23500000000',
    'ثلاثة وعشرون تريليونا': '23000000000000',
    '١٩٫٥ مليار': '19500000000', '19٫5 مليار': '19500000000',
    '19.5 مليار': '19500000000', '19,5 مليار': '19500000000',
    // R79: التسعمائة والسادس والعشرون/أربعة وعشرون مليارا ونصف/٢٠٫٥ مليار.
    'التسعمائة والسادس والعشرون': '926', 'التسعمائة والسابع والعشرون': '927',
    'أربعة وعشرون مليارا ونصف': '24500000000',
    'أربعة وعشرون تريليونا': '24000000000000',
    '٢٠٫٥ مليار': '20500000000', '20٫5 مليار': '20500000000',
    '20.5 مليار': '20500000000', '20,5 مليار': '20500000000',
    // R80: التسعمائة والثامن والعشرون/خمسة وعشرون مليارا ونصف/٢١٫٥ مليار.
    'التسعمائة والثامن والعشرون': '928', 'التسعمائة والتاسع والعشرون': '929',
    'خمسة وعشرون مليارا ونصف': '25500000000',
    'خمسة وعشرون تريليونا': '25000000000000',
    '٢١٫٥ مليار': '21500000000', '21٫5 مليار': '21500000000',
    '21.5 مليار': '21500000000', '21,5 مليار': '21500000000',
    // R81: التسعمائة والثلاثون/ستة وعشرون مليارا ونصف/٢٢٫٥ مليار.
    'التسعمائة والثلاثون': '930', 'التسعمائة والحادي والثلاثون': '931',
    'ستة وعشرون مليارا ونصف': '26500000000',
    'ستة وعشرون تريليونا': '26000000000000',
    '٢٢٫٥ مليار': '22500000000', '22٫5 مليار': '22500000000',
    '22.5 مليار': '22500000000', '22,5 مليار': '22500000000',
    // R82: التسعمائة والثاني والثلاثون/سبعة وعشرون مليارا ونصف/٢٣٫٥ مليار.
    'التسعمائة والثاني والثلاثون': '932', 'التسعمائة والثالث والثلاثون': '933',
    'سبعة وعشرون مليارا ونصف': '27500000000',
    'سبعة وعشرون تريليونا': '27000000000000',
    '٢٣٫٥ مليار': '23500000000', '23٫5 مليار': '23500000000',
    '23.5 مليار': '23500000000', '23,5 مليار': '23500000000',
    // R83: التسعمائة والرابع والثلاثون/تمانية وعشرون مليارا ونصف/٢٤٫٥ مليار.
    'التسعمائة والرابع والثلاثون': '934', 'التسعمائة والخامس والثلاثون': '935',
    'ثمانية وعشرون مليارا ونصف': '28500000000', 'تمانية وعشرون مليارا ونصف': '28500000000',
    'ثمانية وعشرون تريليونا': '28000000000000', 'تمانية وعشرون تريليونا': '28000000000000',
    '٢٤٫٥ مليار': '24500000000', '24٫5 مليار': '24500000000',
    '24.5 مليار': '24500000000', '24,5 مليار': '24500000000',
    // R84: التسعمائة والسادس والثلاثون/تسعة وعشرون مليارا ونصف/٢٥٫٥ مليار.
    'التسعمائة والسادس والثلاثون': '936', 'التسعمائة والسابع والثلاثون': '937',
    'تسعة وعشرون مليارا ونصف': '29500000000',
    'تسعة وعشرون تريليونا': '29000000000000',
    '٢٥٫٥ مليار': '25500000000', '25٫5 مليار': '25500000000',
    '25.5 مليار': '25500000000', '25,5 مليار': '25500000000',
    // R85: التسعمائة والثامن والثلاثون/تلاتين مليارا ونصف/٢٦٫٥ مليار.
    'التسعمائة والثامن والثلاثون': '938', 'التسعمائة والتاسع والثلاثون': '939',
    'تلاتين مليارا ونصف': '30500000000', 'ثلاثون مليارا ونصف': '30500000000',
    'تلاتين تريليونا': '30000000000000', 'ثلاثون تريليونا': '30000000000000',
    '٢٦٫٥ مليار': '26500000000', '26٫5 مليار': '26500000000',
    '26.5 مليار': '26500000000', '26,5 مليار': '26500000000',
    // R86: التسعمائة والأربعون/واحد وتلاتين مليارا ونصف/٢٧٫٥ مليار.
    'التسعمائة والأربعون': '940', 'التسعمائة والواحد والأربعون': '941',
    'واحد وتلاتين مليارا ونصف': '31500000000', 'واحد وثلاثون مليارا ونصف': '31500000000',
    'واحد وتلاتين تريليونا': '31000000000000', 'واحد وثلاثون تريليونا': '31000000000000',
    '٢٧٫٥ مليار': '27500000000', '27٫5 مليار': '27500000000',
    '27.5 مليار': '27500000000', '27,5 مليار': '27500000000',
    // R87: التسعمائة والثاني والأربعون/اتنين وتلاتين مليارا ونصف/٢٨٫٥ مليار.
    'التسعمائة والثاني والأربعون': '942', 'التسعمائة والثالث والأربعون': '943',
    'اتنين وتلاتين مليارا ونصف': '32500000000', 'اثنان وثلاثون مليارا ونصف': '32500000000',
    'اتنين وتلاتين تريليونا': '32000000000000', 'اثنان وثلاثون تريليونا': '32000000000000',
    '٢٨٫٥ مليار': '28500000000', '28٫5 مليار': '28500000000',
    '28.5 مليار': '28500000000', '28,5 مليار': '28500000000',
    // R88: التسعمائة والرابع والأربعون/تلاتة وتلاتين مليارا ونصف/٢٩٫٥ مليار.
    'التسعمائة والرابع والأربعون': '944', 'التسعمائة والخامس والأربعون': '945',
    'تلاتة وتلاتين مليارا ونصف': '33500000000', 'ثلاثة وثلاثون مليارا ونصف': '33500000000',
    'تلاتة وتلاتين تريليونا': '33000000000000', 'ثلاثة وثلاثون تريليونا': '33000000000000',
    '٢٩٫٥ مليار': '29500000000', '29٫5 مليار': '29500000000',
    '29.5 مليار': '29500000000', '29,5 مليار': '29500000000',
    // R89: التسعمائة والسادس والأربعون/أربعة وتلاتين مليارا ونصف/٣٠٫٥ مليار.
    'التسعمائة والسادس والأربعون': '946', 'التسعمائة والسابع والأربعون': '947',
    'أربعة وتلاتين مليارا ونصف': '34500000000', 'أربعة وثلاثون مليارا ونصف': '34500000000',
    'أربعة وتلاتين تريليونا': '34000000000000', 'أربعة وثلاثون تريليونا': '34000000000000',
    '٣٠٫٥ مليار': '30500000000', '30٫5 مليار': '30500000000',
    '30.5 مليار': '30500000000', '30,5 مليار': '30500000000',
    // R90: التسعمائة والثامن والأربعون/خمسة وتلاتين مليارا ونصف/٣١٫٥ مليار.
    'التسعمائة والثامن والأربعون': '948', 'التسعمائة والتاسع والأربعون': '949',
    'خمسة وتلاتين مليارا ونصف': '35500000000', 'خمسة وثلاثون مليارا ونصف': '35500000000',
    'خمسة وتلاتين تريليونا': '35000000000000', 'خمسة وثلاثون تريليونا': '35000000000000',
    '٣١٫٥ مليار': '31500000000', '31٫5 مليار': '31500000000',
    '31.5 مليار': '31500000000', '31,5 مليار': '31500000000',
    // R91: التسعمائة والخمسون/ستة وتلاتين مليارا ونصف/٣٢٫٥ مليار.
    'التسعمائة والخمسون': '950', 'التسعمائة والحادي والخمسون': '951',
    'ستة وتلاتين مليارا ونصف': '36500000000', 'ستة وثلاثون مليارا ونصف': '36500000000',
    'ستة وتلاتين تريليونا': '36000000000000', 'ستة وثلاثون تريليونا': '36000000000000',
    '٣٢٫٥ مليار': '32500000000', '32٫5 مليار': '32500000000',
    '32.5 مليار': '32500000000', '32,5 مليار': '32500000000',
    // R92: التسعمائة والثاني والخمسون/سبعة وتلاتين مليارا ونصف/٣٣٫٥ مليار.
    'التسعمائة والثاني والخمسون': '952', 'التسعمائة والثالث والخمسون': '953',
    'سبعة وتلاتين مليارا ونصف': '37500000000', 'سبعة وثلاثون مليارا ونصف': '37500000000',
    'سبعة وتلاتين تريليونا': '37000000000000', 'سبعة وثلاثون تريليونا': '37000000000000',
    '٣٣٫٥ مليار': '33500000000', '33٫5 مليار': '33500000000',
    '33.5 مليار': '33500000000', '33,5 مليار': '33500000000',
    // R93: التسعمائة والرابع والخمسون (+955)/
    // تمانية وتلاتين مليارا ونصف/٣٤٫٥ مليار.
    'التسعمائة والرابع والخمسون': '954', 'التسعمائة والخامس والخمسون': '955',
    'تمانية وتلاتين مليارا ونصف': '38500000000', 'ثمانية وثلاثون مليارا ونصف': '38500000000',
    'تمانية وتلاتين تريليونا': '38000000000000', 'ثمانية وثلاثون تريليونا': '38000000000000',
    '٣٤٫٥ مليار': '34500000000', '34٫5 مليار': '34500000000',
    '34.5 مليار': '34500000000', '34,5 مليار': '34500000000',
    '٣٨٫٥ مليار': '38500000000', '38٫5 مليار': '38500000000',
    '38.5 مليار': '38500000000', '38,5 مليار': '38500000000',
    // R94: التسعمائة والسادس والخمسون (+957)/تسعة وتلاتين مليارا ونصف/٣٩٫٥ مليار.
    'التسعمائة والسادس والخمسون': '956', 'التسعمائة والسابع والخمسون': '957',
    'تسعة وتلاتين مليارا ونصف': '39500000000', 'تسعة وثلاثون مليارا ونصف': '39500000000',
    'تسعة وتلاتين تريليونا': '39000000000000', 'تسعة وثلاثون تريليونا': '39000000000000',
    '٣٩٫٥ مليار': '39500000000', '39٫5 مليار': '39500000000',
    '39.5 مليار': '39500000000', '39,5 مليار': '39500000000',
    // R95: التسعمائة والثامن والخمسون (+959)/أربعين مليارا ونصف/٤٠٫٥ مليار.
    'التسعمائة والثامن والخمسون': '958', 'التسعمائة والتاسع والخمسون': '959',
    'أربعين مليارا ونصف': '40500000000', 'أربعون مليارا ونصف': '40500000000',
    'أربعين تريليونا': '40000000000000', 'أربعون تريليونا': '40000000000000',
    '٤٠٫٥ مليار': '40500000000', '40٫5 مليار': '40500000000',
    '40.5 مليار': '40500000000', '40,5 مليار': '40500000000',
    // R96: التسعمائة والتاسع والخمسون (+960)/واحد وأربعين مليارا ونصف/٤١٫٥ مليار.
    'التسعمائة والستون': '960',
    'واحد وأربعين مليارا ونصف': '41500000000', 'واحد وأربعون مليارا ونصف': '41500000000',
    'واحد وأربعين تريليونا': '41000000000000', 'واحد وأربعون تريليونا': '41000000000000',
    '٤١٫٥ مليار': '41500000000', '41٫5 مليار': '41500000000',
    '41.5 مليار': '41500000000', '41,5 مليار': '41500000000',
    // R97: التسعمائة والواحد والستون (+962)/اتنين وأربعين مليارا ونصف/٤٢٫٥ مليار.
    'التسعمائة والواحد والستون': '961', 'التسعمائة والثاني والستون': '962',
    'اتنين وأربعين مليارا ونصف': '42500000000', 'اتنين وأربعون مليارا ونصف': '42500000000',
    'اثنان وأربعون مليارا ونصف': '42500000000',
    'اتنين وأربعين تريليونا': '42000000000000', 'اتنين وأربعون تريليونا': '42000000000000',
    'اثنان وأربعون تريليونا': '42000000000000',
    '٤٢٫٥ مليار': '42500000000', '42٫5 مليار': '42500000000',
    '42.5 مليار': '42500000000', '42,5 مليار': '42500000000',
    // R98: التسعمائة والثالث والستون (+964)/تلاتة وأربعين مليارا ونصف/٤٣٫٥ مليار.
    'التسعمائة والثالث والستون': '963', 'التسعمائة والرابع والستون': '964',
    'تلاتة وأربعين مليارا ونصف': '43500000000', 'ثلاثة وأربعون مليارا ونصف': '43500000000',
    'تلاتة وأربعين تريليونا': '43000000000000', 'ثلاثة وأربعون تريليونا': '43000000000000',
    '٤٣٫٥ مليار': '43500000000', '43٫5 مليار': '43500000000',
    '43.5 مليار': '43500000000', '43,5 مليار': '43500000000',
    // R99: التسعمائة والخامس والستون (+966)/أربعة وأربعين مليارا ونصف/٤٤٫٥ مليار.
    'التسعمائة والخامس والستون': '965', 'التسعمائة والسادس والستون': '966',
    'أربعة وأربعين مليارا ونصف': '44500000000', 'أربعة وأربعون مليارا ونصف': '44500000000',
    'أربعة وأربعين تريليونا': '44000000000000', 'أربعة وأربعون تريليونا': '44000000000000',
    '٤٤٫٥ مليار': '44500000000', '44٫5 مليار': '44500000000',
    '44.5 مليار': '44500000000', '44,5 مليار': '44500000000',
    // R100: التسعمائة والسابع والستون (+968)/خمسة وأربعين مليارا ونصف/٤٥٫٥ مليار.
    'التسعمائة والسابع والستون': '967', 'التسعمائة والثامن والستون': '968',
    'خمسة وأربعين مليارا ونصف': '45500000000', 'خمسة وأربعون مليارا ونصف': '45500000000',
    'خمسة وأربعين تريليونا': '45000000000000', 'خمسة وأربعون تريليونا': '45000000000000',
    '٤٥٫٥ مليار': '45500000000', '45٫5 مليار': '45500000000',
    '45.5 مليار': '45500000000', '45,5 مليار': '45500000000',
    // R101: التسعمائة والتاسع والستون (+970)/ستة وأربعين مليارا ونصف/٤٦٫٥ مليار.
    'التسعمائة والتاسع والستون': '969', 'التسعمائة والسبعون': '970',
    'ستة وأربعين مليارا ونصف': '46500000000', 'ستة وأربعون مليارا ونصف': '46500000000',
    'ستة وأربعين تريليونا': '46000000000000', 'ستة وأربعون تريليونا': '46000000000000',
    '٤٦٫٥ مليار': '46500000000', '46٫5 مليار': '46500000000',
    '46.5 مليار': '46500000000', '46,5 مليار': '46500000000',
    // R102: التسعمائة والواحد والسبعون (+972)/سبعة وأربعين مليارا ونصف/٤٧٫٥ مليار.
    'التسعمائة والواحد والسبعون': '971', 'التسعمائة والحادي والسبعون': '971',
    'التسعمائة والثاني والسبعون': '972',
    'سبعة وأربعين مليارا ونصف': '47500000000', 'سبعة وأربعون مليارا ونصف': '47500000000',
    'سبعة وأربعين تريليونا': '47000000000000', 'سبعة وأربعون تريليونا': '47000000000000',
    '٤٧٫٥ مليار': '47500000000', '47٫5 مليار': '47500000000',
    '47.5 مليار': '47500000000', '47,5 مليار': '47500000000',
    // R103: التسعمائة والثالث والسبعون (+974)/تمانية وأربعين مليارا ونصف/٤٨٫٥ مليار.
    'التسعمائة والثالث والسبعون': '973', 'التسعمائة والرابع والسبعون': '974',
    'تمانية وأربعين مليارا ونصف': '48500000000', 'ثمانية وأربعين مليارا ونصف': '48500000000',
    'ثمانية وأربعون مليارا ونصف': '48500000000', 'ثمانيه وأربعون مليارا ونصف': '48500000000',
    'تمانية وأربعين تريليونا': '48000000000000', 'ثمانية وأربعين تريليونا': '48000000000000',
    'ثمانية وأربعون تريليونا': '48000000000000',
    '٤٨٫٥ مليار': '48500000000', '48٫5 مليار': '48500000000',
    '48.5 مليار': '48500000000', '48,5 مليار': '48500000000',
    // R104: التسعمائة والخامس والسبعون (+976)/تسعة وأربعين مليارا ونصف/٤٩٫٥ مليار.
    // R105: التسعمائة والسابع والسبعون (+978)/خمسين مليارا ونصف/٥٠٫٥ مليار.
    'التسعمائة والخامس والسبعون': '975', 'التسعمائة والسادس والسبعون': '976',
    'تسعة وأربعين مليارا ونصف': '49500000000', 'تسعة وأربعون مليارا ونصف': '49500000000',
    'تسعه وأربعون مليارا ونصف': '49500000000',
    'تسعة وأربعين تريليونا': '49000000000000', 'تسعة وأربعون تريليونا': '49000000000000',
    '٤٩٫٥ مليار': '49500000000', '49٫5 مليار': '49500000000',
    '49.5 مليار': '49500000000', '49,5 مليار': '49500000000',
    'التسعمائة والسابع والسبعون': '977', 'التسعمائة والثامن والسبعون': '978',
    'خمسين مليارا ونصف': '50500000000', 'خمسون مليارا ونصف': '50500000000',
    'خمسين تريليونا': '50000000000000', 'خمسون تريليونا': '50000000000000',
    '٥٠٫٥ مليار': '50500000000', '50٫5 مليار': '50500000000',
    '50.5 مليار': '50500000000', '50,5 مليار': '50500000000',
    // R106: التسعمائة والتاسع والسبعون (+980)/واحد وخمسين مليارا ونصف/٥١٫٥ مليار.
    'التسعمائة والتاسع والسبعون': '979', 'التسعمائة والثمانون': '980',
    'واحد وخمسين مليارا ونصف': '51500000000', 'واحد وخمسون مليارا ونصف': '51500000000',
    'واحد وخمسين تريليونا': '51000000000000', 'واحد وخمسون تريليونا': '51000000000000',
    '٥١٫٥ مليار': '51500000000', '51٫5 مليار': '51500000000',
    '51.5 مليار': '51500000000', '51,5 مليار': '51500000000',
    // R107: التسعمائة والحادي والثمانون (+982)/اتنين وخمسين مليارا ونصف/٥٢٫٥ مليار.
    'التسعمائة والحادي والثمانون': '981', 'التسعمائة والثاني والثمانون': '982',
    'اتنين وخمسين مليارا ونصف': '52500000000', 'اثنان وخمسون مليارا ونصف': '52500000000',
    'اتنين وخمسين تريليونا': '52000000000000', 'اثنان وخمسون تريليونا': '52000000000000',
    '٥٢٫٥ مليار': '52500000000', '52٫5 مليار': '52500000000',
    '52.5 مليار': '52500000000', '52,5 مليار': '52500000000',
    // R108: التسعمائة والثالث والثمانون (+984)/تلاتة وخمسين مليارا ونصف/٥٣٫٥ مليار.
    'التسعمائة والثالث والثمانون': '983', 'التسعمائة والرابع والثمانون': '984',
    'تلاتة وخمسين مليارا ونصف': '53500000000', 'ثلاثة وخمسون مليارا ونصف': '53500000000',
    'تلاتة وخمسين تريليونا': '53000000000000', 'ثلاثة وخمسون تريليونا': '53000000000000',
    '٥٣٫٥ مليار': '53500000000', '53٫5 مليار': '53500000000',
    '53.5 مليار': '53500000000', '53,5 مليار': '53500000000',
    // R109: التسعمائة والخامس والثمانون (+986)/أربعة وخمسين مليارا ونصف/٥٤٫٥ مليار.
    'التسعمائة والخامس والثمانون': '985', 'التسعمائة والسادس والثمانون': '986',
    'أربعة وخمسين مليارا ونصف': '54500000000', 'أربعة وخمسون مليارا ونصف': '54500000000',
    'أربعة وخمسين تريليونا': '54000000000000', 'أربعة وخمسون تريليونا': '54000000000000',
    '٥٤٫٥ مليار': '54500000000', '54٫5 مليار': '54500000000',
    '54.5 مليار': '54500000000', '54,5 مليار': '54500000000',
    // R110: التسعمائة والسابع والثمانون (+988)/خمسة وخمسين مليارا ونصف/٥٥٫٥ مليار.
    'التسعمائة والسابع والثمانون': '987', 'التسعمائة والثامن والثمانون': '988',
    'خمسة وخمسين مليارا ونصف': '55500000000', 'خمسة وخمسون مليارا ونصف': '55500000000',
    'خمسة وخمسين تريليونا': '55000000000000', 'خمسة وخمسون تريليونا': '55000000000000',
    '٥٥٫٥ مليار': '55500000000', '55٫5 مليار': '55500000000',
    '55.5 مليار': '55500000000', '55,5 مليار': '55500000000',
    // R111: التسعمائة والتاسع والثمانون (+990)/ستة وخمسين مليارا ونصف/٥٦٫٥ مليار.
    'التسعمائة والتاسع والثمانون': '989', 'التسعمائة والتسعون': '990',
    'التسعمائة والتسعين': '990',
    'ستة وخمسين مليارا ونصف': '56500000000', 'ستة وخمسون مليارا ونصف': '56500000000',
    'ستة وخمسين تريليونا': '56000000000000', 'ستة وخمسون تريليونا': '56000000000000',
    '٥٦٫٥ مليار': '56500000000', '56٫5 مليار': '56500000000',
    '56.5 مليار': '56500000000', '56,5 مليار': '56500000000',
    // R112: التسعمائة والحادي والتسعون (+992)/سبعة وخمسين مليارا ونصف/٥٧٫٥ مليار.
    'التسعمائة والحادي والتسعون': '991', 'التسعمائة والثاني والتسعون': '992',
    'التسعمائة والحادي والتسعين': '991', 'التسعمائة والثاني والتسعين': '992',
    'سبعة وخمسين مليارا ونصف': '57500000000', 'سبعة وخمسون مليارا ونصف': '57500000000',
    'سبعة وخمسين تريليونا': '57000000000000', 'سبعة وخمسون تريليونا': '57000000000000',
    '٥٧٫٥ مليار': '57500000000', '57٫5 مليار': '57500000000',
    '57.5 مليار': '57500000000', '57,5 مليار': '57500000000',
    // R113: التسعمائة والثالث والتسعون (+994)/تمانية وخمسين مليارا ونصف/٥٨٫٥ مليار.
    'التسعمائة والثالث والتسعون': '993', 'التسعمائة والرابع والتسعون': '994',
    'التسعمائة والثالث والتسعين': '993', 'التسعمائة والرابع والتسعين': '994',
    'تمانية وخمسين مليارا ونصف': '58500000000', 'ثمانية وخمسين مليارا ونصف': '58500000000',
    'ثمانية وخمسون مليارا ونصف': '58500000000',
    'تمانية وخمسين تريليونا': '58000000000000', 'ثمانية وخمسين تريليونا': '58000000000000',
    'ثمانية وخمسون تريليونا': '58000000000000',
    '٥٨٫٥ مليار': '58500000000', '58٫5 مليار': '58500000000',
    '58.5 مليار': '58500000000', '58,5 مليار': '58500000000',
    // R114: التسعمائة والخامس والتسعون (+996)/تسعة وخمسين مليارا ونصف/٥٩٫٥ مليار.
    'التسعمائة والخامس والتسعون': '995', 'التسعمائة والسادس والتسعون': '996',
    'التسعمائة والخامس والتسعين': '995', 'التسعمائة والسادس والتسعين': '996',
    'تسعة وخمسين مليارا ونصف': '59500000000', 'تسعة وخمسون مليارا ونصف': '59500000000',
    'تسعة وخمسين تريليونا': '59000000000000', 'تسعة وخمسون تريليونا': '59000000000000',
    '٥٩٫٥ مليار': '59500000000', '59٫5 مليار': '59500000000',
    '59.5 مليار': '59500000000', '59,5 مليار': '59500000000',
    // R115: التسعمائة والسابع والتسعون (+998)/ستين مليارا ونصف/٦٠٫٥ مليار.
    'التسعمائة والسابع والتسعون': '997', 'التسعمائة والثامن والتسعون': '998',
    'التسعمائة والسابع والتسعين': '997', 'التسعمائة والثامن والتسعين': '998',
    'ستين مليارا ونصف': '60500000000', 'ستون مليارا ونصف': '60500000000',
    'ستين تريليونا': '60000000000000', 'ستون تريليونا': '60000000000000',
    '٦٠٫٥ مليار': '60500000000', '60٫5 مليار': '60500000000',
    '60.5 مليار': '60500000000', '60,5 مليار': '60500000000',
    // R116: التسعمائة والتاسع والتسعون (999, الألف=1000 neighbour)/واحد وستين مليارا ونصف/٦١٫٥ مليار.
    'التسعمائة والتاسع والتسعون': '999', 'التسعمائة والتاسع والتسعين': '999',
    'واحد وستين مليارا ونصف': '61500000000', 'واحد وستون مليارا ونصف': '61500000000',
    'واحد وستين تريليونا': '61000000000000', 'واحد وستون تريليونا': '61000000000000',
    '٦١٫٥ مليار': '61500000000', '61٫5 مليار': '61500000000',
    '61.5 مليار': '61500000000', '61,5 مليار': '61500000000',
    // R117: الألف والواحد (1001)/الألف واتنين (1002)/اتنين وستين مليارا ونصف/٦٢٫٥ مليار.
    'الألف والواحد': '1001', 'الألف واتنين': '1002', 'الواحد': '1', 'اتنين': '2',
    'اتنين وستين مليارا ونصف': '62500000000', 'اثنين وستين مليارا ونصف': '62500000000', 'اثنان وستون مليارا ونصف': '62500000000',
    'اتنين وستين تريليونا': '62000000000000', 'اثنين وستين تريليونا': '62000000000000', 'اثنان وستون تريليونا': '62000000000000',
    '٦٢٫٥ مليار': '62500000000', '62٫5 مليار': '62500000000',
    '62.5 مليار': '62500000000', '62,5 مليار': '62500000000',
    // R118: الألف وتلاتة (1003)/الألف واربع (1004) probe-swap (الألف وثلاثة/الألف وأربعة neighbours already work)/تلاتة وستين مليارا ونصف/٦٣٫٥ مليار.
    'الألف وتلاتة': '1003', 'الألف واربع': '1004',
    'تلاتة وستين مليارا ونصف': '63500000000', 'ثلاثة وستين مليارا ونصف': '63500000000', 'ثلاثة وستون مليارا ونصف': '63500000000',
    'تلاتة وستين تريليونا': '63000000000000', 'ثلاثة وستين تريليونا': '63000000000000', 'ثلاثة وستون تريليونا': '63000000000000',
    '٦٣٫٥ مليار': '63500000000', '63٫5 مليار': '63500000000',
    '63.5 مليار': '63500000000', '63,5 مليار': '63500000000',
    // R119: الألف والخمسة (1005)/الألف والستة (1006) definite-swap (الألف وخمسة/الألف وستة neighbours already work)/اربعة وستين مليارا ونصف/٦٤٫٥ مليار.
    'الألف والخمسة': '1005', 'الألف والستة': '1006',
    'اربعة وستين مليارا ونصف': '64500000000', 'أربعة وستين مليارا ونصف': '64500000000', 'أربعة وستون مليارا ونصف': '64500000000',
    'اربعة وستين تريليونا': '64000000000000', 'أربعة وستين تريليونا': '64000000000000', 'أربعة وستون تريليونا': '64000000000000',
    '٦٤٫٥ مليار': '64500000000', '64٫5 مليار': '64500000000',
    '64.5 مليار': '64500000000', '64,5 مليار': '64500000000',
    // R120: الألف والسبعة (1007)/الألف والثمانية (1008) definite-swap (الألف وسبعة/الألف وثمانية neighbours already work)/خمسة وستين مليارا ونصف/٦٥٫٥ مليار.
    'الألف والسبعة': '1007', 'الألف والثمانية': '1008',
    'خمسة وستين مليارا ونصف': '65500000000', 'خمسة وستون مليارا ونصف': '65500000000',
    'خمسة وستين تريليونا': '65000000000000', 'خمسة وستون تريليونا': '65000000000000',
    '٦٥٫٥ مليار': '65500000000', '65٫5 مليار': '65500000000',
    '65.5 مليار': '65500000000', '65,5 مليار': '65500000000',
    // R121: الألف والتسعة (1009)/الألف والعشرة (1010) definite-swap (الألف وتسعة/الألف وعشرة neighbours already work)/ستة وستين مليارا ونصف/٦٦٫٥ مليار.
    'الألف والتسعة': '1009', 'الألف والعشرة': '1010',
    'ستة وستين مليارا ونصف': '66500000000', 'ستة وستون مليارا ونصف': '66500000000',
    'ستة وستين تريليونا': '66000000000000', 'ستة وستون تريليونا': '66000000000000',
    '٦٦٫٥ مليار': '66500000000', '66٫5 مليار': '66500000000',
    '66.5 مليار': '66500000000', '66,5 مليار': '66500000000',
    // R122: الألف والأحد عشر (1011)/الألف والاثنا عشر (1012) definite-swap (الألف وأحد عشر/الألف واثنا عشر neighbours already work)/سبعة وستين مليارا ونصف/٦٧٫٥ مليار.
    'الألف والأحد عشر': '1011', 'الألف والاثنا عشر': '1012',
    'سبعة وستين مليارا ونصف': '67500000000', 'سبعة وستون مليارا ونصف': '67500000000',
    'سبعة وستين تريليونا': '67000000000000', 'سبعة وستون تريليونا': '67000000000000',
    '٦٧٫٥ مليار': '67500000000', '67٫5 مليار': '67500000000',
    '67.5 مليار': '67500000000', '67,5 مليار': '67500000000',
    // R123: الألف والثالثة عشر (1013)/الألف والرابعة عشر (1014) definite-swap (الألف وثلاثة عشر/الألف وأربعة عشر neighbours already work)/ثمانية وستين مليارا ونصف/٦٨٫٥ مليار.
    'الألف والثالثة عشر': '1013', 'الألف والرابعة عشر': '1014',
    'ثمانية وستين مليارا ونصف': '68500000000', 'ثمانية وستون مليارا ونصف': '68500000000',
    'ثمانية وستين تريليونا': '68000000000000', 'ثمانية وستون تريليونا': '68000000000000',
    '٦٨٫٥ مليار': '68500000000', '68٫5 مليار': '68500000000',
    '68.5 مليار': '68500000000', '68,5 مليار': '68500000000',
    // R124: الألف والخامسة عشر (1015)/الألف والسادسة عشر (1016) definite-swap (الألف وخمسة عشر/الألف وستة عشر neighbours already work)/تسعة وستين مليارا ونصف/٦٩٫٥ مليار.
    'الألف والخامسة عشر': '1015', 'الألف والسادسة عشر': '1016',
    'تسعة وستين مليارا ونصف': '69500000000', 'تسعة وستون مليارا ونصف': '69500000000',
    'تسعة وستين تريليونا': '69000000000000', 'تسعة وستون تريليونا': '69000000000000',
    '٦٩٫٥ مليار': '69500000000', '69٫5 مليار': '69500000000',
    '69.5 مليار': '69500000000', '69,5 مليار': '69500000000',
    // R125: الألف والسابعة عشر (1017)/الألف والثامنة عشر (1018) definite-swap (الألف وسبعة عشر/الألف وثمانية عشر neighbours already work)/سبعين مليارا ونصف/٧٠٫٥ مليار.
    'الألف والسابعة عشر': '1017', 'الألف والثامنة عشر': '1018',
    'سبعين مليارا ونصف': '70500000000', 'سبعون مليارا ونصف': '70500000000',
    'سبعين تريليونا': '70000000000000', 'سبعون تريليونا': '70000000000000',
    '٧٠٫٥ مليار': '70500000000', '70٫5 مليار': '70500000000',
    '70.5 مليار': '70500000000', '70,5 مليار': '70500000000',
    // R126: الألف والتاسعة عشر (1019) definite-swap (الألف وتسعة عشر/الألف والعشرون (1020) neighbours already work)/واحد وسبعين مليارا ونصف/٧١٫٥ مليار.
    'الألف والتاسعة عشر': '1019',
    'واحد وسبعين مليارا ونصف': '71500000000', 'واحد وسبعون مليارا ونصف': '71500000000',
    'واحد وسبعين تريليونا': '71000000000000', 'واحد وسبعون تريليونا': '71000000000000',
    '٧١٫٥ مليار': '71500000000', '71٫5 مليار': '71500000000',
    '71.5 مليار': '71500000000', '71,5 مليار': '71500000000',
    // R127: الألف وواحدة وعشرون (1021)/الألف واثنتين وعشرون (1022) feminine-indefinite (masculine/definite-feminine neighbours already work)/اثنين وسبعين مليارا ونصف/٧٢٫٥ مليار.
    'الألف وواحدة وعشرون': '1021', 'الألف واثنتين وعشرون': '1022',
    'اثنين وسبعين مليارا ونصف': '72500000000', 'اثنان وسبعون مليارا ونصف': '72500000000',
    'اثنين وسبعين تريليونا': '72000000000000', 'اثنان وسبعون تريليونا': '72000000000000',
    '٧٢٫٥ مليار': '72500000000', '72٫5 مليار': '72500000000',
    '72.5 مليار': '72500000000', '72,5 مليار': '72500000000',
    // R128: الألف والثلاثة والعشرون/الألف والثلاث والعشرون (1023)/الألف والأربعة والعشرون/الألف والأربع والعشرون (1024) definite-swap (indefinite/definite-feminine neighbours already work)/ثلاثة وسبعين مليارا ونصف/٧٣٫٥ مليار.
    'الألف والثلاثة والعشرون': '1023', 'الألف والثلاث والعشرون': '1023',
    'الألف والأربعة والعشرون': '1024', 'الألف والأربع والعشرون': '1024',
    'ثلاثة وسبعين مليارا ونصف': '73500000000', 'ثلاثة وسبعون مليارا ونصف': '73500000000',
    'ثلاثة وسبعين تريليونا': '73000000000000', 'ثلاثة وسبعون تريليونا': '73000000000000',
    '٧٣٫٥ مليار': '73500000000', '73٫5 مليار': '73500000000',
    '73.5 مليار': '73500000000', '73,5 مليار': '73500000000',
    // R129: الألف والخمسة والعشرون/الألف والخمس والعشرون (1025)/الألف والستة والعشرون/الألف والست والعشرون (1026) definite-swap (indefinite/definite-feminine neighbours already work)/أربعة وسبعين مليارا ونصف/٧٤٫٥ مليار.
    'الألف والخمسة والعشرون': '1025', 'الألف والخمس والعشرون': '1025',
    'الألف والستة والعشرون': '1026', 'الألف والست والعشرون': '1026',
    'أربعة وسبعين مليارا ونصف': '74500000000', 'أربعة وسبعون مليارا ونصف': '74500000000',
    'أربعة وسبعين تريليونا': '74000000000000', 'أربعة وسبعون تريليونا': '74000000000000',
    '٧٤٫٥ مليار': '74500000000', '74٫5 مليار': '74500000000',
    '74.5 مليار': '74500000000', '74,5 مليار': '74500000000',
    // R130: الألف والسبعة والعشرون/الألف والسبع والعشرون (1027)/الألف والثمانية والعشرون/الألف والثمان والعشرون (1028) definite-swap (indefinite/definite-feminine neighbours already work)/خمسة وسبعين مليارا ونصف/٧٥٫٥ مليار.
    'الألف والسبعة والعشرون': '1027', 'الألف والسبع والعشرون': '1027',
    'الألف والثمانية والعشرون': '1028', 'الألف والثمان والعشرون': '1028',
    'خمسة وسبعين مليارا ونصف': '75500000000', 'خمسة وسبعون مليارا ونصف': '75500000000',
    'خمسة وسبعين تريليونا': '75000000000000', 'خمسة وسبعون تريليونا': '75000000000000',
    '٧٥٫٥ مليار': '75500000000', '75٫5 مليار': '75500000000',
    '75.5 مليار': '75500000000', '75,5 مليار': '75500000000',
    // R131: الألف والتسعة والعشرون/الألف والتسع والعشرون (1029) definite-swap (1030 definite neighbour already works)/ستة وسبعين مليارا ونصف/٧٦٫٥ مليار.
    'الألف والتسعة والعشرون': '1029', 'الألف والتسع والعشرون': '1029',
    'ستة وسبعين مليارا ونصف': '76500000000', 'ستة وسبعون مليارا ونصف': '76500000000',
    'ستة وسبعين تريليونا': '76000000000000', 'ستة وسبعون تريليونا': '76000000000000',
    '٧٦٫٥ مليار': '76500000000', '76٫5 مليار': '76500000000',
    '76.5 مليار': '76500000000', '76,5 مليار': '76500000000',
    // R132: الألف وواحدة وثلاثون (1031 feminine)/الألف والاثنان والثلاثون (1032) definite-swap (1031 masculine definite neighbour already works)/سبعة وسبعين مليارا ونصف/٧٧٫٥ مليار.
    'الألف وواحدة وثلاثون': '1031', 'الألف وواحدة وثلاثين': '1031',
    'الألف والواحدة والثلاثون': '1031', 'الألف والواحدة والثلاثين': '1031',
    'الألف والاثنان والثلاثون': '1032', 'الألف والاثنين والثلاثين': '1032',
    'الألف واثنتان وثلاثون': '1032', 'الألف واثنتين وثلاثين': '1032',
    'الألف والاثنتان والثلاثون': '1032', 'الألف والاثنتين والثلاثين': '1032',
    'سبعة وسبعين مليارا ونصف': '77500000000', 'سبعة وسبعون مليارا ونصف': '77500000000',
    'سبعة وسبعين تريليونا': '77000000000000', 'سبعة وسبعون تريليونا': '77000000000000',
    '٧٧٫٥ مليار': '77500000000', '77٫5 مليار': '77500000000',
    '77.5 مليار': '77500000000', '77,5 مليار': '77500000000',
    // R133: الألف والثلاثة والثلاثون/الألف والثلاث والثلاثون (1033)/الألف والأربعة والثلاثون/الألف والأربع والثلاثون (1034) definite-swap (indefinite/الثالث/الرابع neighbours already work)/ثمانية وسبعين مليارا ونصف/٧٨٫٥ مليار.
    'الألف والثلاثة والثلاثون': '1033', 'الألف والثلاثة والثلاثين': '1033',
    'الألف والثلاث والثلاثون': '1033', 'الألف والثلاث والثلاثين': '1033',
    'الألف والأربعة والثلاثون': '1034', 'الألف والأربعة والثلاثين': '1034',
    'الألف والأربع والثلاثون': '1034', 'الألف والأربع والثلاثين': '1034',
    'ثمانية وسبعين مليارا ونصف': '78500000000', 'ثمانية وسبعون مليارا ونصف': '78500000000',
    'ثمانية وسبعين تريليونا': '78000000000000', 'ثمانية وسبعون تريليونا': '78000000000000',
    '٧٨٫٥ مليار': '78500000000', '78٫5 مليار': '78500000000',
    '78.5 مليار': '78500000000', '78,5 مليار': '78500000000',
    // R134: الألف والخمسة والثلاثون/الألف والخمس والثلاثون (1035)/الألف والستة والثلاثون/الألف والست والثلاثون (1036) definite-swap (indefinite/الخامس/السادس neighbours already work)/تسعة وسبعين مليارا ونصف/٧٩٫٥ مليار.
    'الألف والخمسة والثلاثون': '1035', 'الألف والخمسة والثلاثين': '1035',
    'الألف والخمس والثلاثون': '1035', 'الألف والخمس والثلاثين': '1035',
    'الألف والستة والثلاثون': '1036', 'الألف والستة والثلاثين': '1036',
    'الألف والست والثلاثون': '1036', 'الألف والست والثلاثين': '1036',
    'تسعة وسبعين مليارا ونصف': '79500000000', 'تسعة وسبعون مليارا ونصف': '79500000000',
    'تسعة وسبعين تريليونا': '79000000000000', 'تسعة وسبعون تريليونا': '79000000000000',
    '٧٩٫٥ مليار': '79500000000', '79٫5 مليار': '79500000000',
    '79.5 مليار': '79500000000', '79,5 مليار': '79500000000',
    // R135: الألف والسبعة والثلاثون/الألف والسبع والثلاثون (1037)/الألف والثمانية والثلاثون/الألف والثماني والثلاثون (1038) definite-swap (indefinite/السابع/الثامن neighbours already work)/ثمانين مليارا ونصف/٨٠٫٥ مليار.
    'الألف والسبعة والثلاثون': '1037', 'الألف والسبعة والثلاثين': '1037',
    'الألف والسبع والثلاثون': '1037', 'الألف والسبع والثلاثين': '1037',
    'الألف والثمانية والثلاثون': '1038', 'الألف والثمانية والثلاثين': '1038',
    'الألف والثماني والثلاثون': '1038', 'الألف والثماني والثلاثين': '1038',
    'ثمانين مليارا ونصف': '80500000000', 'ثمانون مليارا ونصف': '80500000000',
    'ثمانين تريليونا': '80000000000000', 'ثمانون تريليونا': '80000000000000',
    '٨٠٫٥ مليار': '80500000000', '80٫5 مليار': '80500000000',
    '80.5 مليار': '80500000000', '80,5 مليار': '80500000000',
    // R136: الألف والتسعة والثلاثون/الألف والتسع والثلاثون (1039) definite-swap (1040 neighbours already worked).
    'الألف والتسعة والثلاثون': '1039', 'الألف والتسعة والثلاثين': '1039',
    'الألف والتسع والثلاثون': '1039', 'الألف والتسع والثلاثين': '1039',
    'واحد وثمانين مليارا ونصف': '81500000000', 'واحد وثمانون مليارا ونصف': '81500000000',
    'إحدى وثمانين مليارا ونصف': '81500000000',
    'واحد وثمانين تريليونا': '81000000000000', 'واحد وثمانون تريليونا': '81000000000000',
    '٨١٫٥ مليار': '81500000000', '81٫5 مليار': '81500000000',
    '81.5 مليار': '81500000000', '81,5 مليار': '81500000000',
    // R137: اثنين وثمانين مليارا ونصف/تريليونا (82.5B/82T) + الألف والاثنان والأربعون (1042) definite-swap (1041 neighbours already worked).
    'الألف والاثنان والأربعون': '1042', 'الألف والاثنان والأربعين': '1042',
    'الألف والاثنين والأربعين': '1042', 'الألف والاثنتان والأربعون': '1042',
    'الألف والاثنتين والأربعين': '1042',
    'اثنين وثمانين مليارا ونصف': '82500000000', 'اثنان وثمانون مليارا ونصف': '82500000000',
    'اثنتين وثمانين مليارا ونصف': '82500000000',
    'اثنين وثمانين تريليونا': '82000000000000', 'اثنان وثمانون تريليونا': '82000000000000',
    '٨٢٫٥ مليار': '82500000000', '82٫5 مليار': '82500000000',
    '82.5 مليار': '82500000000', '82,5 مليار': '82500000000',
    // R138: ثلاثة وثمانين مليارا ونصف/تريليونا (83.5B/83T) + الألف والثلاثة والأربعون (1043) definite kin (1042 neighbours already worked).
    'الألف والثلاثة والأربعون': '1043', 'الألف والثلاثة والأربعين': '1043',
    'الألف والثلاث والأربعون': '1043', 'الألف والثلاث والأربعين': '1043',
    'ثلاثة وثمانين مليارا ونصف': '83500000000', 'ثلاثة وثمانون مليارا ونصف': '83500000000',
    'ثلاث وثمانين مليارا ونصف': '83500000000',
    'ثلاثة وثمانين تريليونا': '83000000000000', 'ثلاثة وثمانون تريليونا': '83000000000000',
    '٨٣٫٥ مليار': '83500000000', '83٫5 مليار': '83500000000',
    '83.5 مليار': '83500000000', '83,5 مليار': '83500000000',
    // R139: أربعة وثمانين مليارا ونصف/تريليونا (84.5B/84T) + الألف والأربعة والأربعون (1044) definite kin (1043 neighbours already worked).
    'الألف والأربعة والأربعون': '1044', 'الألف والأربعة والأربعين': '1044',
    'الألف والأربع والأربعون': '1044', 'الألف والأربع والأربعين': '1044',
    'أربعة وثمانين مليارا ونصف': '84500000000', 'أربعة وثمانون مليارا ونصف': '84500000000',
    'أربع وثمانين مليارا ونصف': '84500000000',
    'أربعة وثمانين تريليونا': '84000000000000', 'أربعة وثمانون تريليونا': '84000000000000',
    '٨٤٫٥ مليار': '84500000000', '84٫5 مليار': '84500000000',
    '84.5 مليار': '84500000000', '84,5 مليار': '84500000000',
    // R140: خمسة وثمانين مليارا ونصف/تريليونا (85.5B/85T) + الألف والخمسة والأربعون (1045) definite kin (1044 neighbours already worked).
    'الألف والخمسة والأربعون': '1045', 'الألف والخمسة والأربعين': '1045',
    'الألف والخمس والأربعون': '1045', 'الألف والخمس والأربعين': '1045',
    'خمسة وثمانين مليارا ونصف': '85500000000', 'خمسة وثمانون مليارا ونصف': '85500000000',
    'خمس وثمانين مليارا ونصف': '85500000000',
    'خمسة وثمانين تريليونا': '85000000000000', 'خمسة وثمانون تريليونا': '85000000000000',
    '٨٥٫٥ مليار': '85500000000', '85٫5 مليار': '85500000000',
    '85.5 مليار': '85500000000', '85,5 مليار': '85500000000',
    // R141: ستة وثمانين مليارا ونصف/تريليونا (86.5B/86T) + الألف والستة والأربعون (1046) definite kin (1045 neighbours already worked).
    'الألف والستة والأربعون': '1046', 'الألف والستة والأربعين': '1046',
    'الألف والست والأربعون': '1046', 'الألف والست والأربعين': '1046',
    'ستة وثمانين مليارا ونصف': '86500000000', 'ستة وثمانون مليارا ونصف': '86500000000',
    'ست وثمانين مليارا ونصف': '86500000000',
    'ستة وثمانين تريليونا': '86000000000000', 'ستة وثمانون تريليونا': '86000000000000',
    '٨٦٫٥ مليار': '86500000000', '86٫5 مليار': '86500000000',
    '86.5 مليار': '86500000000', '86,5 مليار': '86500000000',
    // R142: سبعة وثمانين مليارا ونصف/تريليونا (87.5B/87T) + الألف والسبعة والأربعون (1047) definite kin (1046 neighbours already worked).
    'الألف والسبعة والأربعون': '1047', 'الألف والسبعة والأربعين': '1047',
    'الألف والسبع والأربعون': '1047', 'الألف والسبع والأربعين': '1047',
    'سبعة وثمانين مليارا ونصف': '87500000000', 'سبعة وثمانون مليارا ونصف': '87500000000',
    'سبع وثمانين مليارا ونصف': '87500000000',
    'سبعة وثمانين تريليونا': '87000000000000', 'سبعة وثمانون تريليونا': '87000000000000',
    '٨٧٫٥ مليار': '87500000000', '87٫5 مليار': '87500000000',
    '87.5 مليار': '87500000000', '87,5 مليار': '87500000000',
    // R143: ثمانية وثمانين مليارا ونصف/تريليونا (88.5B/88T) + الألف والثمانية والأربعون (1048) definite kin (1047 neighbours already worked).
    'الألف والثمانية والأربعون': '1048', 'الألف والثمانية والأربعين': '1048',
    'الألف والثمان والأربعون': '1048', 'الألف والثمان والأربعين': '1048',
    'ثمانية وثمانين مليارا ونصف': '88500000000', 'ثمانية وثمانون مليارا ونصف': '88500000000',
    'ثمان وثمانين مليارا ونصف': '88500000000',
    'ثمانية وثمانين تريليونا': '88000000000000', 'ثمانية وثمانون تريليونا': '88000000000000',
    '٨٨٫٥ مليار': '88500000000', '88٫5 مليار': '88500000000',
    '88.5 مليار': '88500000000', '88,5 مليار': '88500000000',
    // R144: تسعة وثمانين مليارا ونصف/تريليونا (89.5B/89T) + الألف والتسعة والأربعون (1049) definite kin (1048 neighbours already worked).
    'الألف والتسعة والأربعون': '1049', 'الألف والتسعة والأربعين': '1049',
    'الألف والتسع والأربعون': '1049', 'الألف والتسع والأربعين': '1049',
    'تسعة وثمانين مليارا ونصف': '89500000000', 'تسعة وثمانون مليارا ونصف': '89500000000',
    'تسع وثمانين مليارا ونصف': '89500000000',
    'تسعة وثمانين تريليونا': '89000000000000', 'تسعة وثمانون تريليونا': '89000000000000',
    '٨٩٫٥ مليار': '89500000000', '89٫5 مليار': '89500000000',
    '89.5 مليار': '89500000000', '89,5 مليار': '89500000000',
    // R145: تسعين مليارا ونصف/تريليونا (90.5B/90T) + الألف والخمسين (1050) definite oblique kin (والخمسون neighbours already worked).
    'الألف والخمسين': '1050',
    'تسعين مليارا ونصف': '90500000000', 'تسعون مليارا ونصف': '90500000000',
    'تسعين تريليونا': '90000000000000', 'تسعون تريليونا': '90000000000000',
    '٩٠٫٥ مليار': '90500000000', '90٫5 مليار': '90500000000',
    '90.5 مليار': '90500000000', '90,5 مليار': '90500000000',
    // R146: واحد وتسعين مليارا ونصف/تريليونا (91.5B/91T) + الألف والواحد والخمسين (1051) definite-oblique/feminine kin (والواحد والخمسون neighbours already worked).
    'الألف والواحد والخمسين': '1051', 'الألف والواحدة والخمسون': '1051',
    'الألف والواحدة والخمسين': '1051', 'الألف وإحدى وخمسون': '1051',
    'الألف وإحدى وخمسين': '1051',
    'واحد وتسعين مليارا ونصف': '91500000000', 'واحد وتسعون مليارا ونصف': '91500000000',
    'إحدى وتسعين مليارا ونصف': '91500000000',
    'واحد وتسعين تريليونا': '91000000000000', 'واحد وتسعون تريليونا': '91000000000000',
    '٩١٫٥ مليار': '91500000000', '91٫5 مليار': '91500000000',
    '91.5 مليار': '91500000000', '91,5 مليار': '91500000000',
    // R147: اثنان وتسعين مليارا ونصف/تريليونا (92.5B/92T) + الألف والاثنان والخمسين (1052) definite-oblique/feminine kin (والثاني والخمسون neighbours already worked).
    'الألف والاثنان والخمسين': '1052', 'الألف والاثنان والخمسون': '1052',
    'الألف والاثنين والخمسين': '1052', 'الألف والاثنتان والخمسون': '1052',
    'الألف والاثنتان والخمسين': '1052', 'الألف والاثنتين والخمسين': '1052',
    'الألف واثنتان وخمسون': '1052', 'الألف واثنتان وخمسين': '1052',
    'الألف واثنتين وخمسين': '1052',
    'اثنان وتسعين مليارا ونصف': '92500000000', 'اثنان وتسعون مليارا ونصف': '92500000000',
    'اثنين وتسعين مليارا ونصف': '92500000000', 'اتنين وتسعين مليارا ونصف': '92500000000',
    'اثنتان وتسعين مليارا ونصف': '92500000000', 'اثنتين وتسعين مليارا ونصف': '92500000000',
    'اثنان وتسعين تريليونا': '92000000000000', 'اثنان وتسعون تريليونا': '92000000000000',
    'اثنين وتسعين تريليونا': '92000000000000', 'اتنين وتسعين تريليونا': '92000000000000',
    'اثنتان وتسعين تريليونا': '92000000000000', 'اثنتين وتسعين تريليونا': '92000000000000',
    '٩٢٫٥ مليار': '92500000000', '92٫5 مليار': '92500000000',
    '92.5 مليار': '92500000000', '92,5 مليار': '92500000000',
    // R148: ثلاثة وتسعين مليارا ونصف/تريليونا (93.5B/93T) + الألف والثلاثة والخمسين (1053) definite kin (والثالث والخمسون neighbours already worked).
    'الألف والثلاثة والخمسين': '1053', 'الألف والثلاثة والخمسون': '1053',
    'الألف والثلاث والخمسين': '1053', 'الألف والثلاث والخمسون': '1053',
    'ثلاثة وتسعين مليارا ونصف': '93500000000', 'ثلاثة وتسعون مليارا ونصف': '93500000000',
    'ثلاث وتسعين مليارا ونصف': '93500000000', 'ثلاث وتسعون مليارا ونصف': '93500000000',
    'تلاتة وتسعين مليارا ونصف': '93500000000',
    'ثلاثة وتسعين تريليونا': '93000000000000', 'ثلاثة وتسعون تريليونا': '93000000000000',
    'ثلاث وتسعين تريليونا': '93000000000000', 'تلاتة وتسعين تريليونا': '93000000000000',
    'ثلاث وتسعون تريليونا': '93000000000000',
    '٩٣٫٥ مليار': '93500000000', '93٫5 مليار': '93500000000',
    '93.5 مليار': '93500000000', '93,5 مليار': '93500000000',
    // R149: أربعة وتسعين مليارا ونصف/تريليونا (94.5B/94T) + الألف والأربعة والخمسين (1054) definite kin (والرابع والخمسون neighbours already worked).
    'الألف والأربعة والخمسين': '1054', 'الألف والأربعة والخمسون': '1054',
    'الألف والأربع والخمسين': '1054', 'الألف والأربع والخمسون': '1054',
    'أربعة وتسعين مليارا ونصف': '94500000000', 'أربعة وتسعون مليارا ونصف': '94500000000',
    'أربع وتسعين مليارا ونصف': '94500000000', 'أربع وتسعون مليارا ونصف': '94500000000',
    'اربعة وتسعين مليارا ونصف': '94500000000',
    'أربعة وتسعين تريليونا': '94000000000000', 'أربعة وتسعون تريليونا': '94000000000000',
    'أربع وتسعين تريليونا': '94000000000000', 'اربعة وتسعين تريليونا': '94000000000000',
    'أربع وتسعون تريليونا': '94000000000000',
    '٩٤٫٥ مليار': '94500000000', '94٫5 مليار': '94500000000',
    '94.5 مليار': '94500000000', '94,5 مليار': '94500000000',
    // R150: خمسة وتسعين مليارا ونصف/تريليونا (95.5B/95T) + الألف والخمسة والخمسين (1055) definite kin (والخامس والخمسون neighbours already worked).
    'الألف والخمسة والخمسين': '1055', 'الألف والخمسة والخمسون': '1055',
    'الألف والخمس والخمسين': '1055', 'الألف والخمس والخمسون': '1055',
    'خمسة وتسعين مليارا ونصف': '95500000000', 'خمسة وتسعون مليارا ونصف': '95500000000',
    'خمس وتسعين مليارا ونصف': '95500000000', 'خمس وتسعون مليارا ونصف': '95500000000',
    'خمسه وتسعين مليارا ونصف': '95500000000',
    'خمسة وتسعين تريليونا': '95000000000000', 'خمسة وتسعون تريليونا': '95000000000000',
    'خمس وتسعين تريليونا': '95000000000000', 'خمسه وتسعين تريليونا': '95000000000000',
    'خمس وتسعون تريليونا': '95000000000000',
    '٩٥٫٥ مليار': '95500000000', '95٫5 مليار': '95500000000',
    '95.5 مليار': '95500000000', '95,5 مليار': '95500000000',
    // R151: ستة وتسعين مليارا ونصف/تريليونا (96.5B/96T) + الألف والستة والخمسين (1056) definite kin (والسادس والخمسون neighbours already worked).
    'الألف والستة والخمسين': '1056', 'الألف والستة والخمسون': '1056',
    'الألف والست والخمسين': '1056', 'الألف والست والخمسون': '1056',
    'ستة وتسعين مليارا ونصف': '96500000000', 'ستة وتسعون مليارا ونصف': '96500000000',
    'ست وتسعين مليارا ونصف': '96500000000', 'ست وتسعون مليارا ونصف': '96500000000',
    'سته وتسعين مليارا ونصف': '96500000000',
    'ستة وتسعين تريليونا': '96000000000000', 'ستة وتسعون تريليونا': '96000000000000',
    'ست وتسعين تريليونا': '96000000000000', 'سته وتسعين تريليونا': '96000000000000',
    'ست وتسعون تريليونا': '96000000000000',
    '٩٦٫٥ مليار': '96500000000', '96٫5 مليار': '96500000000',
    '96.5 مليار': '96500000000', '96,5 مليار': '96500000000',
    // R152: سبعة وتسعين مليارا ونصف/تريليونا (97.5B/97T) + الألف والسبعة والخمسين (1057) definite kin (والسابع والخمسون neighbours already worked).
    'الألف والسبعة والخمسين': '1057', 'الألف والسبعة والخمسون': '1057',
    'الألف والسبع والخمسين': '1057', 'الألف والسبع والخمسون': '1057',
    'سبعة وتسعين مليارا ونصف': '97500000000', 'سبعة وتسعون مليارا ونصف': '97500000000',
    'سبع وتسعين مليارا ونصف': '97500000000', 'سبع وتسعون مليارا ونصف': '97500000000',
    'سبعه وتسعين مليارا ونصف': '97500000000',
    'سبعة وتسعين تريليونا': '97000000000000', 'سبعة وتسعون تريليونا': '97000000000000',
    'سبع وتسعين تريليونا': '97000000000000', 'سبعه وتسعين تريليونا': '97000000000000',
    'سبع وتسعون تريليونا': '97000000000000',
    '٩٧٫٥ مليار': '97500000000', '97٫5 مليار': '97500000000',
    '97.5 مليار': '97500000000', '97,5 مليار': '97500000000',
    // R153: ثمانية وتسعين مليارا ونصف/تريليونا (98.5B/98T) + الألف والثمانية والخمسين (1058) definite kin (والثامن والخمسون neighbours already worked).
    'الألف والثمانية والخمسين': '1058', 'الألف والثمانية والخمسون': '1058',
    'الألف والثمان والخمسين': '1058', 'الألف والثمان والخمسون': '1058',
    'الألف وثمان وخمسين': '1058',
    'ثمانية وتسعين مليارا ونصف': '98500000000', 'ثمانية وتسعون مليارا ونصف': '98500000000',
    'ثمان وتسعين مليارا ونصف': '98500000000', 'ثمان وتسعون مليارا ونصف': '98500000000',
    'ثمانيه وتسعين مليارا ونصف': '98500000000',
    'ثمانية وتسعين تريليونا': '98000000000000', 'ثمانية وتسعون تريليونا': '98000000000000',
    'ثمان وتسعين تريليونا': '98000000000000', 'ثمانيه وتسعين تريليونا': '98000000000000',
    'ثمان وتسعون تريليونا': '98000000000000',
    '٩٨٫٥ مليار': '98500000000', '98٫5 مليار': '98500000000',
    '98.5 مليار': '98500000000', '98,5 مليار': '98500000000',
    // R154: تسعة وتسعين مليارا ونصف/تريليونا (99.5B/99T) + الألف والتسعة والخمسين (1059) definite kin (والتاسع والخمسون neighbours already worked).
    'الألف والتسعة والخمسين': '1059', 'الألف والتسعة والخمسون': '1059',
    'الألف والتسع والخمسين': '1059', 'الألف والتسع والخمسون': '1059',
    'تسعة وتسعين مليارا ونصف': '99500000000', 'تسعة وتسعون مليارا ونصف': '99500000000',
    'تسع وتسعين مليارا ونصف': '99500000000', 'تسع وتسعون مليارا ونصف': '99500000000',
    'تسعه وتسعين مليارا ونصف': '99500000000',
    'تسعة وتسعين تريليونا': '99000000000000', 'تسعة وتسعون تريليونا': '99000000000000',
    'تسع وتسعين تريليونا': '99000000000000', 'تسعه وتسعين تريليونا': '99000000000000',
    'تسع وتسعون تريليونا': '99000000000000',
    '٩٩٫٥ مليار': '99500000000', '99٫5 مليار': '99500000000',
    '99.5 مليار': '99500000000', '99,5 مليار': '99500000000',
    // R155: مائة مليارا ونصف/تريليونا (100.5B/100T) + الألف والستين (1060) definite-oblique kin (والستون neighbours already worked).
    'الألف والستين': '1060',
    'مائة مليارا ونصف': '100500000000', 'مئة مليارا ونصف': '100500000000',
    'مائة ونصف مليار': '100500000000', 'مئة ونصف مليار': '100500000000',
    'مايه مليارا ونصف': '100500000000',
    'مائة تريليونا': '100000000000000', 'مئة تريليونا': '100000000000000',
    'مايه تريليونا': '100000000000000',
    '١٠٠٫٥ مليار': '100500000000', '100٫5 مليار': '100500000000',
    '100.5 مليار': '100500000000', '100,5 مليار': '100500000000',
    // R156: مائة وواحد مليارا ونصف/تريليونا (101.5B/101T) + الألف والواحد والستين (1061) definite-oblique kin (والواحد والستون/والحادي والستين neighbours already worked).
    'الألف والواحد والستين': '1061', 'الألف والواحدة والستين': '1061',
    'الألف والواحدة والستون': '1061',
    'مائة وواحد مليارا ونصف': '101500000000', 'مئة وواحد مليارا ونصف': '101500000000',
    'مائة وواحد ونصف مليار': '101500000000', 'مئة وواحد ونصف مليار': '101500000000',
    'مايه وواحد مليارا ونصف': '101500000000',
    'مائة وواحد تريليونا': '101000000000000', 'مئة وواحد تريليونا': '101000000000000',
    'مايه وواحد تريليونا': '101000000000000',
    '١٠١٫٥ مليار': '101500000000', '101٫5 مليار': '101500000000',
    '101.5 مليار': '101500000000', '101,5 مليار': '101500000000',
    // R157: مائة واثنان مليارا ونصف/تريليونا (102.5B/102T) + الألف والاثنان والستين (1062) definite kin (واثنان وستين/والثاني والستين neighbours already worked).
    'الألف والاثنان والستين': '1062', 'الألف والاثنان والستون': '1062',
    'الألف والاثنين والستين': '1062', 'الألف والاثنتان والستين': '1062',
    'الألف والاثنتان والستون': '1062', 'الألف والاثنتين والستين': '1062',
    'مائة واثنان مليارا ونصف': '102500000000', 'مئة واثنان مليارا ونصف': '102500000000',
    'مائة واثنين مليارا ونصف': '102500000000', 'مائة واثنتان مليارا ونصف': '102500000000',
    'مائة واثنان ونصف مليار': '102500000000', 'مئة واثنان ونصف مليار': '102500000000',
    'مايه واثنان مليارا ونصف': '102500000000',
    'مائة واثنان تريليونا': '102000000000000', 'مئة واثنان تريليونا': '102000000000000',
    'مايه واثنان تريليونا': '102000000000000', 'مائة واثنين تريليونا': '102000000000000',
    '١٠٢٫٥ مليار': '102500000000', '102٫5 مليار': '102500000000',
    '102.5 مليار': '102500000000', '102,5 مليار': '102500000000',
    // R158: مائة وثلاثة مليارا ونصف/تريليونا (103.5B/103T) + الألف والثلاثة والستين (1063) definite kin (وثلاثة وستين/والثالث والستين neighbours already worked).
    'الألف والثلاثة والستين': '1063', 'الألف والثلاثة والستون': '1063',
    'الألف والثلاث والستين': '1063', 'الألف والثلاث والستون': '1063',
    'مائة وثلاثة مليارا ونصف': '103500000000', 'مئة وثلاثة مليارا ونصف': '103500000000',
    'مائة وثلاث مليارا ونصف': '103500000000',
    'مائة وثلاثة ونصف مليار': '103500000000', 'مئة وثلاثة ونصف مليار': '103500000000',
    'مايه وثلاثة مليارا ونصف': '103500000000',
    'مائة وثلاثة تريليونا': '103000000000000', 'مئة وثلاثة تريليونا': '103000000000000',
    'مايه وثلاثة تريليونا': '103000000000000', 'مائة وثلاث تريليونا': '103000000000000',
    '١٠٣٫٥ مليار': '103500000000', '103٫5 مليار': '103500000000',
    '103.5 مليار': '103500000000', '103,5 مليار': '103500000000',
    // R159: مائة وأربعة مليارا ونصف/تريليونا (104.5B/104T) + الألف والأربعة والستين (1064) definite kin (وأربعة وستين/والرابع والستين neighbours already worked).
    'الألف والأربعة والستين': '1064', 'الألف والأربعة والستون': '1064',
    'الألف والأربع والستين': '1064', 'الألف والأربع والستون': '1064',
    'مائة وأربعة مليارا ونصف': '104500000000', 'مئة وأربعة مليارا ونصف': '104500000000',
    'مائة وأربع مليارا ونصف': '104500000000',
    'مائة وأربعة ونصف مليار': '104500000000', 'مئة وأربعة ونصف مليار': '104500000000',
    'مايه وأربعة مليارا ونصف': '104500000000',
    'مائة وأربعة تريليونا': '104000000000000', 'مئة وأربعة تريليونا': '104000000000000',
    'مايه وأربعة تريليونا': '104000000000000', 'مائة وأربع تريليونا': '104000000000000',
    '١٠٤٫٥ مليار': '104500000000', '104٫5 مليار': '104500000000',
    '104.5 مليار': '104500000000', '104,5 مليار': '104500000000',
    // R160: مائة وخمسة مليارا ونصف/تريليونا (105.5B/105T) + الألف والخمسة والستين (1065) definite kin (وخمسة وستين/والخامس والستين neighbours already worked).
    'الألف والخمسة والستين': '1065', 'الألف والخمسة والستون': '1065',
    'الألف والخمس والستين': '1065', 'الألف والخمس والستون': '1065',
    'مائة وخمسة مليارا ونصف': '105500000000', 'مئة وخمسة مليارا ونصف': '105500000000',
    'مائة وخمس مليارا ونصف': '105500000000',
    'مائة وخمسة ونصف مليار': '105500000000', 'مئة وخمسة ونصف مليار': '105500000000',
    'مايه وخمسة مليارا ونصف': '105500000000',
    'مائة وخمسة تريليونا': '105000000000000', 'مئة وخمسة تريليونا': '105000000000000',
    'مايه وخمسة تريليونا': '105000000000000', 'مائة وخمس تريليونا': '105000000000000',
    '١٠٥٫٥ مليار': '105500000000', '105٫5 مليار': '105500000000',
    '105.5 مليار': '105500000000', '105,5 مليار': '105500000000',
    // R161: مائة وستة مليارا ونصف/تريليونا (106.5B/106T) + الألف والستة والستين (1066) definite kin (وستة وستين/والسادس والستين neighbours already worked).
    'الألف والستة والستين': '1066', 'الألف والستة والستون': '1066',
    'الألف والست والستين': '1066', 'الألف والست والستون': '1066',
    'مائة وستة مليارا ونصف': '106500000000', 'مئة وستة مليارا ونصف': '106500000000',
    'مائة وست مليارا ونصف': '106500000000',
    'مائة وستة ونصف مليار': '106500000000', 'مئة وستة ونصف مليار': '106500000000',
    'مايه وستة مليارا ونصف': '106500000000',
    'مائة وستة تريليونا': '106000000000000', 'مئة وستة تريليونا': '106000000000000',
    'مايه وستة تريليونا': '106000000000000', 'مائة وست تريليونا': '106000000000000',
    '١٠٦٫٥ مليار': '106500000000', '106٫5 مليار': '106500000000',
    '106.5 مليار': '106500000000', '106,5 مليار': '106500000000',
    // R162: مائة وسبعة مليارا ونصف/تريليونا (107.5B/106T) + الألف والسبعة والستين (1067) definite kin (وسبعة وستين/والسادس والستين neighbours already worked).
    'الألف والسبعة والستين': '1067', 'الألف والسبعة والستون': '1067',
    'الألف والسبع والستين': '1067', 'الألف والسبع والستون': '1067',
    'مائة وسبعة مليارا ونصف': '107500000000', 'مئة وسبعة مليارا ونصف': '107500000000',
    'مائة وسبع مليارا ونصف': '107500000000',
    'مائة وسبعة ونصف مليار': '107500000000', 'مئة وسبعة ونصف مليار': '107500000000',
    'مايه وسبعة مليارا ونصف': '107500000000',
    'مائة وسبعة تريليونا': '107000000000000', 'مئة وسبعة تريليونا': '107000000000000',
    'مايه وسبعة تريليونا': '107000000000000', 'مائة وسبع تريليونا': '107000000000000',
    '١٠٧٫٥ مليار': '107500000000', '107٫5 مليار': '107500000000',
    '107.5 مليار': '107500000000', '107,5 مليار': '107500000000',
    // R163: مائة وثمانية مليارا ونصف/تريليونا (108.5B/108T) + الألف والثمانية والستين (1068) definite kin (وثمانية وستين/والثامن والستين neighbours already worked).
    'الألف والثمانية والستين': '1068', 'الألف والثمانية والستون': '1068',
    'الألف والثماني والستين': '1068', 'الألف والثماني والستون': '1068',
    'الألف وثمان وستين': '1068',
    'مائة وثمانية مليارا ونصف': '108500000000', 'مئة وثمانية مليارا ونصف': '108500000000',
    'مائة وثمان مليارا ونصف': '108500000000',
    'مائة وثمانية ونصف مليار': '108500000000', 'مئة وثمانية ونصف مليار': '108500000000',
    'مايه وثمانية مليارا ونصف': '108500000000',
    'مائة وثمانية تريليونا': '108000000000000', 'مئة وثمانية تريليونا': '108000000000000',
    'مايه وثمانية تريليونا': '108000000000000', 'مائة وثمان تريليونا': '108000000000000',
    '١٠٨٫٥ مليار': '108500000000', '108٫5 مليار': '108500000000',
    '108.5 مليار': '108500000000', '108,5 مليار': '108500000000',
    // R164: مائة وتسعة مليارا ونصف/تريليونا (109.5B/109T) + الألف والتسعة والستين (1069) definite kin (وتسعة وستين/والتاسع والستين neighbours already worked).
    'الألف والتسعة والستين': '1069', 'الألف والتسعة والستون': '1069',
    'الألف والتسع والستين': '1069', 'الألف والتسع والستون': '1069',
    'الألف وتسع وستين': '1069',
    'مائة وتسعة مليارا ونصف': '109500000000', 'مئة وتسعة مليارا ونصف': '109500000000',
    'مائة وتسع مليارا ونصف': '109500000000',
    'مائة وتسعة ونصف مليار': '109500000000', 'مئة وتسعة ونصف مليار': '109500000000',
    'مايه وتسعة مليارا ونصف': '109500000000',
    'مائة وتسعة تريليونا': '109000000000000', 'مئة وتسعة تريليونا': '109000000000000',
    'مايه وتسعة تريليونا': '109000000000000', 'مائة وتسع تريليونا': '109000000000000',
    'einhundertneun Billionen': '109000000000000', 'hundertneun Billionen': '109000000000000',
    '١٠٩٫٥ مليار': '109500000000', '109٫5 مليار': '109500000000',
    '109.5 مليار': '109500000000', '109,5 مليار': '109500000000',
    'عشرون مليارا ونصف': '20500000000',
    'عشرون تريليونا': '20000000000000',
    '١٦٫٥ مليار': '16500000000', '16٫5 مليار': '16500000000',
    '16.5 مليار': '16500000000', '16,5 مليار': '16500000000',
  };
  // R23 R44: compound 'خمسة وعشرون' (unit + و + ten) got no badge.
  const arabicNumeralWord = (key: string): string | undefined => {
    if (Object.prototype.hasOwnProperty.call(ARABIC_WORD_TO_NUMERAL, key)) {
      return ARABIC_WORD_TO_NUMERAL[key];
    }
    // R23 R46: 'ثلاثة آلاف'/'مائة ألف' got no badge.
    // R23 R47: 'ثلاثة ملايين'/'خمسة وعشرون ألفاً' got no badge.
    const dozens = key.match(/^(.+?)\s+دزينات$/); // R59: خمس دزينات
    if (dozens) {
      const head = arabicNumeralWord(dozens[1]);
      if (head && Number(head) >= 2) return String(Number(head) * 12);
    }
    const millions = key.match(/^(.+?)\s+(?:ملايين|مليارات|مليونا|مليوناً|مليون)$/); // R56: عشرون مليونا/مائة مليون
    if (millions) {
      const head = arabicNumeralWord(millions[1]);
      if (head && Number(head) >= 2) {
        return String(Number(head) * (key.endsWith('مليارات') ? 1000000000 : 1000000));
      }
    }
    const thousands = key.match(/^(.+?)\s+(?:آلاف|الاف|ألفاً|الفاً|ألفا|الفا|ألف|الف)$/);
    if (thousands) {
      const head = arabicNumeralWord(thousands[1]);
      if (head && Number(head) >= 2) return String(Number(head) * 1000);
    }
    // R52: compound ordinal ('الحادي والعشرون' 21. / 'الثاني
    // والعشرون' 22.) got no badge / a cardinal badge.
    const ordinalCompound = key.match(
      /^(الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|الحادية|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة)\s+و(العشر(?:ون|ين)|الثلاث(?:ون|ين)|الأربع(?:ون|ين)|الخمس(?:ون|ين)|الست(?:ون|ين)|السبع(?:ون|ين)|الثمان(?:ون|ين)|التسع(?:ون|ين))$/); // R53: feminine; R58: الحادي والثلاثون
    if (ordinalCompound) {
      const units: Record<string, number> = {
        'الحادي': 1, 'الثاني': 2, 'الثالث': 3, 'الرابع': 4, 'الخامس': 5,
        'السادس': 6, 'السابع': 7, 'الثامن': 8, 'التاسع': 9,
        'الحادية': 1, 'الثانية': 2, 'الثالثة': 3, 'الرابعة': 4,
        'الخامسة': 5, 'السادسة': 6, 'السابعة': 7, 'الثامنة': 8, 'التاسعة': 9,
      };
      const tensBase: Record<string, number> = { 'العشرون': 20, 'العشرين': 20, 'الثلاثون': 30, 'الثلاثين': 30, 'الأربعون': 40, 'الأربعين': 40, 'الخمسون': 50, 'الخمسين': 50, 'الستون': 60, 'الستين': 60, 'السبعون': 70, 'السبعين': 70, 'الثمانون': 80, 'الثمانين': 80, 'التسعون': 90, 'التسعين': 90 };
      return `${(tensBase[ordinalCompound[2]] ?? 20) + units[ordinalCompound[1]]}.`;
    }
    // R23 R46: 'مائتان وخمسون'/'ثلاثمائة وخمسة وعشرون' got no badge —
    // a hundred-or-more head plus a smaller و-rest sums.
    const sum = key.match(/^(.+?)\s+و(.+)$/);
    if (sum) {
      const head = arabicNumeralWord(sum[1]);
      const rest = arabicNumeralWord(sum[2]);
      if (head && rest && Number(head) >= 100 && Number(rest) < Number(head)) {
        return String(Number(head) + Number(rest));
      }
    }
    const m = key.match(/^(\S+)\s+و(\S+)$/);
    if (m
      && Object.prototype.hasOwnProperty.call(ARABIC_WORD_TO_NUMERAL, m[1])
      && Object.prototype.hasOwnProperty.call(ARABIC_WORD_TO_NUMERAL, m[2])) {
      const unit = Number(ARABIC_WORD_TO_NUMERAL[m[1]]);
      const ten = Number(ARABIC_WORD_TO_NUMERAL[m[2]]);
      if (unit >= 1 && unit <= 9 && ten >= 20 && ten <= 90 && ten % 10 === 0) {
        return String(unit + ten);
      }
    }
    return undefined;
  };
  // R23 R42: diacritic/tatweel numeral word ('عَشَرَة'/'عشــرة') missed.
  const arKey = cleanGerman.replace(/[ـ\u064B-\u065F\u0670]/g, '');
  const arWord = arabicNumeralWord(arKey);
  if (arWord) return arWord;
  // R23 R43: compound German numerals (einundzwanzig/zweihundert,
  // core A1 numbers) got no badge.
  const compound = cleanGerman.match(
    /^(ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun)und(zwanzig|dreißig|dreissig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig)$/);
  if (compound) {
    const unit = GERMAN_WORD_TO_NUMERAL[compound[1] === 'ein' ? 'eins' : compound[1]];
    const ten = GERMAN_WORD_TO_NUMERAL[compound[2]];
    if (unit && ten) return String(Number(unit) + Number(ten));
  }
  const hundreds = cleanGerman.match(/^(ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun)hundert$/);
  if (hundreds) {
    const unit = GERMAN_WORD_TO_NUMERAL[hundreds[1] === 'ein' ? 'eins' : hundreds[1]];
    if (unit) return String(Number(unit) * 100);
  }
  // R23 R46: dreitausend / einhundertzwanzig / eine Million (core
  // A1/A2 numbers) got no badge.
  const thousandsDe = cleanGerman.match(/^(ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun)tausend$/);
  if (thousandsDe) {
    const unit = GERMAN_WORD_TO_NUMERAL[thousandsDe[1] === 'ein' ? 'eins' : thousandsDe[1]];
    if (unit) return String(Number(unit) * 1000);
  }
  // R23 R47: zehntausend/fünfzehntausend/einhunderttausend and
  // eine Milliarde got no badge.
  const tenThousandsDe = cleanGerman.match(
    /^(zehn|elf|zwölf|dreizehn|vierzehn|fünfzehn|sechzehn|siebzehn|achtzehn|neunzehn|zwanzig|dreißig|dreissig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig)tausend$/);
  if (tenThousandsDe) {
    const unit = GERMAN_WORD_TO_NUMERAL[tenThousandsDe[1]];
    if (unit) return String(Number(unit) * 1000);
  }
  const hundredThousandsDe = cleanGerman.match(
    /^(?:(ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun))?hunderttausend$/);
  if (hundredThousandsDe) {
    const unit = hundredThousandsDe[1]
      ? Number(GERMAN_WORD_TO_NUMERAL[hundredThousandsDe[1] === 'ein' ? 'eins' : hundredThousandsDe[1]])
      : 1;
    if (Number.isFinite(unit)) return String(unit * 100000);
  }
  // R48: zweitausendfünfhundert / einundzwanzigtausend got no badge —
  // recurse on the shorter head/rest only (never on 'tausend' itself).
  const thousandRestDe = cleanGerman.match(
    /^(ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun)tausend(.+)$/);
  if (thousandRestDe && !thousandRestDe[2].includes('tausend')) {
    const head = Number(GERMAN_WORD_TO_NUMERAL[thousandRestDe[1] === 'ein' ? 'eins' : thousandRestDe[1]]);
    const rest = Number(extractNumeralForItem({ german: thousandRestDe[2] } as LernstudioItem));
    if (Number.isFinite(head) && Number.isFinite(rest) && rest > 0 && rest < 1000) {
      return String(head * 1000 + rest);
    }
  }
  const compoundThousandDe = cleanGerman.match(/^(.+?)tausend$/);
  if (compoundThousandDe && !compoundThousandDe[1].includes('tausend')
    && !compoundThousandDe[1].includes('hundert')) {
    const head = Number(extractNumeralForItem({ german: compoundThousandDe[1] } as LernstudioItem));
    if (Number.isFinite(head) && head >= 21 && head < 100) return String(head * 1000);
  }
  const milliardeDe = cleanGerman.match(/^(?:(ein|eine|zwei|drei|vier|fünf|sechs|sieben|acht|neun)\s+)?milliarde[n]?$/);
  if (milliardeDe) {
    const unit = milliardeDe[1] && milliardeDe[1] !== 'ein' && milliardeDe[1] !== 'eine'
      ? Number(GERMAN_WORD_TO_NUMERAL[milliardeDe[1]]) : 1;
    if (Number.isFinite(unit)) return String(unit * 1000000000);
  }
  const hundredRest = cleanGerman.match(
    /^(?:(ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun))?hundert((?:ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun)und(?:zwanzig|dreißig|dreissig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig)|zwanzig|dreißig|dreissig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf)$/);
  if (hundredRest) {
    const head = hundredRest[1]
      ? Number(GERMAN_WORD_TO_NUMERAL[hundredRest[1] === 'ein' ? 'eins' : hundredRest[1]]) * 100
      : 100;
    const restWord = hundredRest[2];
    const restCompound = restWord.match(
      /^(ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun)und(zwanzig|dreißig|dreissig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig)$/);
    const rest = restCompound
      ? Number(GERMAN_WORD_TO_NUMERAL[restCompound[1] === 'ein' ? 'eins' : restCompound[1]])
        + Number(GERMAN_WORD_TO_NUMERAL[restCompound[2]])
      : Number(GERMAN_WORD_TO_NUMERAL[restWord]);
    if (Number.isFinite(head) && Number.isFinite(rest)) return String(head + rest);
  }
  // R56: 'ein Dutzend'/'zwei Dutzend'/'ein halbes Dutzend' no badge.
  const dutzendDe = cleanGerman.match(/^(?:(ein|eine|zwei|drei|vier|fünf|sechs|sieben|acht|neun)\s+)?(halbes\s+)?dutzend$/);
  if (dutzendDe) {
    if (dutzendDe[2]) return '6';
    const unit = dutzendDe[1] && dutzendDe[1] !== 'ein' && dutzendDe[1] !== 'eine'
      ? Number(GERMAN_WORD_TO_NUMERAL[dutzendDe[1]]) : 1;
    if (Number.isFinite(unit)) return String(unit * 12);
  }
  // R57: 'eine halbe Milliarde'/'anderthalb Milliarden'/
  // 'fünfundzwanzig Millionen'/'zweihundert Millionen' no badge.
  if (cleanGerman === 'eine halbe milliarde') return '500000000';
  if (cleanGerman === 'anderthalb milliarden' || cleanGerman === 'eineinhalb milliarden') return '1500000000';
  if (cleanGerman === 'zweieinhalb milliarden') return '2500000000'; // R58
  if (cleanGerman === 'fünfeinhalb millionen') return '5500000'; // R58
  if (cleanGerman === 'tausend milliarden') return '1000000000000'; // R58
  if (cleanGerman === 'sechseinhalb millionen') return '6500000'; // R59
  if (cleanGerman === 'dreieinhalb milliarden') return '3500000000'; // R59
  if (cleanGerman === 'eine halbe billion') return '500000000000'; // R59
  if (cleanGerman === 'viereinhalb millionen') return '4500000'; // R60
  if (cleanGerman === 'fünfeinhalb milliarden') return '5500000000'; // R60
  if (cleanGerman === 'eine viertelmillion') return '250000'; // R60
  if (cleanGerman === 'drei viertelmillionen') return '750000'; // R60
  if (cleanGerman === 'eine dreiviertelmillion') return '750000'; // R61
  if (cleanGerman === 'eine halbe million') return '500000'; // R61
  if (cleanGerman === 'sechseinhalb milliarden') return '6500000000'; // R61
  if (cleanGerman === 'fünf billionen') return '5000000000000'; // R61
  if (cleanGerman === 'siebeneinhalb milliarden') return '7500000000'; // R62
  if (cleanGerman === 'achteinhalb milliarden') return '8500000000'; // R63
  if (cleanGerman === 'neuneinhalb milliarden') return '9500000000'; // R64
  if (cleanGerman === 'eineinhalb millionen') return '1500000'; // R64
  if (cleanGerman === 'dreieinhalb millionen') return '3500000'; // R65
  if (cleanGerman === 'zehn milliarden') return '10000000000'; // R65
  if (cleanGerman === 'zehn billionen') return '10000000000000'; // R65
  if (cleanGerman === 'zehneinhalb milliarden') return '10500000000'; // R66
  if (cleanGerman === 'elf billionen') return '11000000000000'; // R66
  if (cleanGerman === 'siebeneinhalb millionen') return '7500000'; // R66
  if (cleanGerman === 'elfeinhalb milliarden') return '11500000000'; // R67
  if (cleanGerman === 'zwölf billionen') return '12000000000000'; // R67
  if (cleanGerman === 'achteinhalb millionen') return '8500000'; // R67
  if (cleanGerman === 'zwölfeinhalb milliarden') return '12500000000'; // R68
  if (cleanGerman === 'dreizehn billionen') return '13000000000000'; // R68
  if (cleanGerman === 'neuneinhalb millionen') return '9500000'; // R68
  if (cleanGerman === 'dreizehneinhalb milliarden') return '13500000000'; // R69
  if (cleanGerman === 'vierzehn billionen') return '14000000000000'; // R69
  if (cleanGerman === 'zehneinhalb millionen') return '10500000'; // R69
  if (cleanGerman === 'vierzehneinhalb milliarden') return '14500000000'; // R70
  if (cleanGerman === 'fünfzehn billionen') return '15000000000000'; // R70
  if (cleanGerman === 'elfeinhalb millionen') return '11500000'; // R70
  if (cleanGerman === 'sechzehneinhalb milliarden') return '16500000000'; // R71
  if (cleanGerman === 'sechzehn billionen') return '16000000000000'; // R71
  if (cleanGerman === 'zwölfeinhalb millionen') return '12500000'; // R71
  if (cleanGerman === 'siebzehneinhalb milliarden') return '17500000000'; // R72
  if (cleanGerman === 'siebzehn billionen') return '17000000000000'; // R72
  if (cleanGerman === 'dreizehneinhalb millionen') return '13500000'; // R72
  if (cleanGerman === 'achtzehneinhalb milliarden') return '18500000000'; // R73
  if (cleanGerman === 'achtzehn billionen') return '18000000000000'; // R73
  if (cleanGerman === 'neunzehneinhalb milliarden') return '19500000000'; // R74
  if (cleanGerman === 'neunzehn billionen') return '19000000000000'; // R74
  if (cleanGerman === 'zwanzigeinhalb milliarden') return '20500000000'; // R75
  if (cleanGerman === 'zwanzig billionen') return '20000000000000'; // R75
  if (cleanGerman === 'einundzwanzigeinhalb milliarden') return '21500000000'; // R76
  if (cleanGerman === 'einundzwanzig billionen') return '21000000000000'; // R76
  if (cleanGerman === 'zweiundzwanzigeinhalb milliarden') return '22500000000'; // R77
  if (cleanGerman === 'zweiundzwanzig billionen') return '22000000000000'; // R77
  if (cleanGerman === 'dreiundzwanzigeinhalb milliarden') return '23500000000'; // R78
  if (cleanGerman === 'dreiundzwanzig billionen') return '23000000000000'; // R78
  if (cleanGerman === 'vierundzwanzigeinhalb milliarden') return '24500000000'; // R79
  if (cleanGerman === 'vierundzwanzig billionen') return '24000000000000'; // R79
  if (cleanGerman === 'fünfundzwanzigeinhalb milliarden') return '25500000000'; // R80
  if (cleanGerman === 'fünfundzwanzig billionen') return '25000000000000'; // R80
  if (cleanGerman === 'sechsundzwanzigeinhalb milliarden') return '26500000000'; // R81
  if (cleanGerman === 'sechsundzwanzig billionen') return '26000000000000'; // R81
  if (cleanGerman === 'siebenundzwanzigeinhalb milliarden') return '27500000000'; // R82
  if (cleanGerman === 'siebenundzwanzig billionen') return '27000000000000'; // R82
  if (cleanGerman === 'achtundzwanzigeinhalb milliarden') return '28500000000'; // R83
  if (cleanGerman === 'achtundzwanzig billionen') return '28000000000000'; // R83
  if (cleanGerman === 'neunundzwanzigeinhalb milliarden') return '29500000000'; // R84
  if (cleanGerman === 'neunundzwanzig billionen') return '29000000000000'; // R84
  if (cleanGerman === 'dreißigeinhalb milliarden') return '30500000000'; // R85
  if (cleanGerman === 'dreißig billionen') return '30000000000000'; // R85
  if (cleanGerman === 'einunddreißigeinhalb milliarden') return '31500000000'; // R86
  if (cleanGerman === 'einunddreißig billionen') return '31000000000000'; // R86
  if (cleanGerman === 'zweiunddreißigeinhalb milliarden') return '32500000000'; // R87
  if (cleanGerman === 'zweiunddreißig billionen') return '32000000000000'; // R87
  if (cleanGerman === 'dreiunddreißigeinhalb milliarden') return '33500000000'; // R88
  if (cleanGerman === 'dreiunddreißig billionen') return '33000000000000'; // R88
  if (cleanGerman === 'vierunddreißigeinhalb milliarden') return '34500000000'; // R89
  if (cleanGerman === 'vierunddreißig billionen') return '34000000000000'; // R89
  if (cleanGerman === 'fünfunddreißigeinhalb milliarden') return '35500000000'; // R90
  if (cleanGerman === 'fünfunddreißig billionen') return '35000000000000'; // R90
  if (cleanGerman === 'sechsunddreißigeinhalb milliarden') return '36500000000'; // R91
  if (cleanGerman === 'sechsunddreißig billionen') return '36000000000000'; // R91
  if (cleanGerman === 'siebenunddreißigeinhalb milliarden') return '37500000000'; // R92
  if (cleanGerman === 'siebenunddreißig billionen') return '37000000000000'; // R92
  if (cleanGerman === 'achtunddreißigeinhalb milliarden') return '38500000000'; // R93
  if (cleanGerman === 'achtunddreißig billionen') return '38000000000000'; // R93
  if (cleanGerman === 'neununddreißigeinhalb milliarden') return '39500000000'; // R94
  if (cleanGerman === 'neununddreißig billionen') return '39000000000000'; // R94
  if (cleanGerman === 'vierzigeinhalb milliarden') return '40500000000'; // R95
  if (cleanGerman === 'vierzig billionen') return '40000000000000'; // R95
  if (cleanGerman === 'einundvierzigeinhalb milliarden') return '41500000000'; // R96
  if (cleanGerman === 'einundvierzig billionen') return '41000000000000'; // R96
  if (cleanGerman === 'zweiundvierzigeinhalb milliarden') return '42500000000'; // R97
  if (cleanGerman === 'zweiundvierzig billionen') return '42000000000000'; // R97
  if (cleanGerman === 'dreiundvierzigeinhalb milliarden') return '43500000000'; // R98
  if (cleanGerman === 'dreiundvierzig billionen') return '43000000000000'; // R98
  if (cleanGerman === 'vierundvierzigeinhalb milliarden') return '44500000000'; // R99
  if (cleanGerman === 'vierundvierzig billionen') return '44000000000000'; // R99
  if (cleanGerman === 'fünfundvierzigeinhalb milliarden') return '45500000000'; // R100
  if (cleanGerman === 'fünfundvierzig billionen') return '45000000000000'; // R100
  if (cleanGerman === 'sechsundvierzigeinhalb milliarden') return '46500000000'; // R101
  if (cleanGerman === 'sechsundvierzig billionen') return '46000000000000'; // R101
  if (cleanGerman === 'siebenundvierzigeinhalb milliarden') return '47500000000'; // R102
  if (cleanGerman === 'siebenundvierzig billionen') return '47000000000000'; // R102
  if (cleanGerman === 'achtundvierzigeinhalb milliarden') return '48500000000'; // R103
  if (cleanGerman === 'achtundvierzig billionen') return '48000000000000'; // R103
  if (cleanGerman === 'neunundvierzigeinhalb milliarden') return '49500000000'; // R104
  if (cleanGerman === 'neunundvierzig billionen') return '49000000000000'; // R104
  if (cleanGerman === 'fünfzigeinhalb milliarden') return '50500000000'; // R105
  if (cleanGerman === 'fünfzig billionen') return '50000000000000'; // R105
  if (cleanGerman === 'einundfünfzigeinhalb milliarden') return '51500000000'; // R106
  if (cleanGerman === 'einundfünfzig billionen') return '51000000000000'; // R106
  if (cleanGerman === 'zweiundfünfzigeinhalb milliarden') return '52500000000'; // R107
  if (cleanGerman === 'zweiundfünfzig billionen') return '52000000000000'; // R107
  if (cleanGerman === 'dreiundfünfzigeinhalb milliarden') return '53500000000'; // R108
  if (cleanGerman === 'dreiundfünfzig billionen') return '53000000000000'; // R108
  if (cleanGerman === 'vierundfünfzigeinhalb milliarden') return '54500000000'; // R109
  if (cleanGerman === 'vierundfünfzig billionen') return '54000000000000'; // R109
  if (cleanGerman === 'fünfundfünfzigeinhalb milliarden') return '55500000000'; // R110
  if (cleanGerman === 'fünfundfünfzig billionen') return '55000000000000'; // R110
  if (cleanGerman === 'sechsundfünfzigeinhalb milliarden') return '56500000000'; // R111
  if (cleanGerman === 'sechsundfünfzig billionen') return '56000000000000'; // R111
  if (cleanGerman === 'siebenundfünfzigeinhalb milliarden') return '57500000000'; // R112
  if (cleanGerman === 'siebenundfünfzig billionen') return '57000000000000'; // R112
  if (cleanGerman === 'achtundfünfzigeinhalb milliarden') return '58500000000'; // R113
  if (cleanGerman === 'achtundfünfzig billionen') return '58000000000000'; // R113
  if (cleanGerman === 'neunundfünfzigeinhalb milliarden') return '59500000000'; // R114
  if (cleanGerman === 'neunundfünfzig billionen') return '59000000000000'; // R114
  if (cleanGerman === 'sechzigeinhalb milliarden') return '60500000000'; // R115
  if (cleanGerman === 'sechzig billionen') return '60000000000000'; // R115
  if (cleanGerman === 'einundsechzigeinhalb milliarden') return '61500000000'; // R116
  if (cleanGerman === 'einundsechzig billionen') return '61000000000000'; // R116
  if (cleanGerman === 'zweiundsechzigeinhalb milliarden') return '62500000000'; // R117
  if (cleanGerman === 'zweiundsechzig billionen') return '62000000000000'; // R117
  if (cleanGerman === 'dreiundsechzigeinhalb milliarden') return '63500000000'; // R118
  if (cleanGerman === 'dreiundsechzig billionen') return '63000000000000'; // R118
  if (cleanGerman === 'vierundsechzigeinhalb milliarden') return '64500000000'; // R119
  if (cleanGerman === 'vierundsechzig billionen') return '64000000000000'; // R119
  if (cleanGerman === 'fünfundsechzigeinhalb milliarden') return '65500000000'; // R120
  if (cleanGerman === 'fünfundsechzig billionen') return '65000000000000'; // R120
  if (cleanGerman === 'sechsundsechzigeinhalb milliarden') return '66500000000'; // R121
  if (cleanGerman === 'sechsundsechzig billionen') return '66000000000000'; // R121
  if (cleanGerman === 'siebenundsechzigeinhalb milliarden') return '67500000000'; // R122
  if (cleanGerman === 'siebenundsechzig billionen') return '67000000000000'; // R122
  if (cleanGerman === 'achtundsechzigeinhalb milliarden') return '68500000000'; // R123
  if (cleanGerman === 'achtundsechzig billionen') return '68000000000000'; // R123
  if (cleanGerman === 'neunundsechzigeinhalb milliarden') return '69500000000'; // R124
  if (cleanGerman === 'neunundsechzig billionen') return '69000000000000'; // R124
  if (cleanGerman === 'siebzigeinhalb milliarden') return '70500000000'; // R125
  if (cleanGerman === 'siebzig billionen') return '70000000000000'; // R125
  if (cleanGerman === 'einundsiebzigeinhalb milliarden') return '71500000000'; // R126
  if (cleanGerman === 'einundsiebzig billionen') return '71000000000000'; // R126
  if (cleanGerman === 'zweiundsiebzigeinhalb milliarden') return '72500000000'; // R127
  if (cleanGerman === 'zweiundsiebzig billionen') return '72000000000000'; // R127
  if (cleanGerman === 'dreiundsiebzigeinhalb milliarden') return '73500000000'; // R128
  if (cleanGerman === 'dreiundsiebzig billionen') return '73000000000000'; // R128
  if (cleanGerman === 'vierundsiebzigeinhalb milliarden') return '74500000000'; // R129
  if (cleanGerman === 'vierundsiebzig billionen') return '74000000000000'; // R129
  if (cleanGerman === 'fünfundsiebzigeinhalb milliarden') return '75500000000'; // R130
  if (cleanGerman === 'fünfundsiebzig billionen') return '75000000000000'; // R130
  if (cleanGerman === 'sechsundsiebzigeinhalb milliarden') return '76500000000'; // R131
  if (cleanGerman === 'sechsundsiebzig billionen') return '76000000000000'; // R131
  if (cleanGerman === 'siebenundsiebzigeinhalb milliarden') return '77500000000'; // R132
  if (cleanGerman === 'siebenundsiebzig billionen') return '77000000000000'; // R132
  if (cleanGerman === 'achtundsiebzigeinhalb milliarden') return '78500000000'; // R133
  if (cleanGerman === 'achtundsiebzig billionen') return '78000000000000'; // R133
  if (cleanGerman === 'neunundsiebzigeinhalb milliarden') return '79500000000'; // R134
  if (cleanGerman === 'neunundsiebzig billionen') return '79000000000000'; // R134
  if (cleanGerman === 'achtzigeinhalb milliarden') return '80500000000'; // R135
  if (cleanGerman === 'einundachtzigeinhalb milliarden') return '81500000000'; // R136
  if (cleanGerman === 'einundachtzig billionen') return '81000000000000'; // R136
  if (cleanGerman === 'zweiundachtzigeinhalb milliarden') return '82500000000'; // R137
  if (cleanGerman === 'zweiundachtzig billionen') return '82000000000000'; // R137
  if (cleanGerman === 'dreiundachtzigeinhalb milliarden') return '83500000000'; // R138
  if (cleanGerman === 'dreiundachtzig billionen') return '83000000000000'; // R138
  if (cleanGerman === 'vierundachtzigeinhalb milliarden') return '84500000000'; // R139
  if (cleanGerman === 'vierundachtzig billionen') return '84000000000000'; // R139
  if (cleanGerman === 'fünfundachtzigeinhalb milliarden') return '85500000000'; // R140
  if (cleanGerman === 'fünfundachtzig billionen') return '85000000000000'; // R140
  if (cleanGerman === 'sechsundachtzigeinhalb milliarden') return '86500000000'; // R141
  if (cleanGerman === 'sechsundachtzig billionen') return '86000000000000'; // R141
  if (cleanGerman === 'siebenundachtzigeinhalb milliarden') return '87500000000'; // R142
  if (cleanGerman === 'siebenundachtzig billionen') return '87000000000000'; // R142
  if (cleanGerman === 'achtundachtzigeinhalb milliarden') return '88500000000'; // R143
  if (cleanGerman === 'achtundachtzig billionen') return '88000000000000'; // R143
  if (cleanGerman === 'neunundachtzigeinhalb milliarden') return '89500000000'; // R144
  if (cleanGerman === 'neunundachtzig billionen') return '89000000000000'; // R144
  if (cleanGerman === 'neunzigeinhalb milliarden') return '90500000000'; // R145
  if (cleanGerman === 'neunzig billionen') return '90000000000000'; // R145
  if (cleanGerman === 'einundneunzigeinhalb milliarden') return '91500000000'; // R146
  if (cleanGerman === 'einundneunzig billionen') return '91000000000000'; // R146
  if (cleanGerman === 'zweiundneunzigeinhalb milliarden') return '92500000000'; // R147
  if (cleanGerman === 'zweiundneunzig billionen') return '92000000000000'; // R147
  if (cleanGerman === 'dreiundneunzigeinhalb milliarden') return '93500000000'; // R148
  if (cleanGerman === 'dreiundneunzig billionen') return '93000000000000'; // R148
  if (cleanGerman === 'vierundneunzigeinhalb milliarden') return '94500000000'; // R149
  if (cleanGerman === 'vierundneunzig billionen') return '94000000000000'; // R149
  if (cleanGerman === 'fünfundneunzigeinhalb milliarden') return '95500000000'; // R150
  if (cleanGerman === 'fünfundneunzig billionen') return '95000000000000'; // R150
  if (cleanGerman === 'sechsundneunzigeinhalb milliarden') return '96500000000'; // R151
  if (cleanGerman === 'sechsundneunzig billionen') return '96000000000000'; // R151
  if (cleanGerman === 'siebenundneunzigeinhalb milliarden') return '97500000000'; // R152
  if (cleanGerman === 'siebenundneunzig billionen') return '97000000000000'; // R152
  if (cleanGerman === 'achtundneunzigeinhalb milliarden') return '98500000000'; // R153
  if (cleanGerman === 'achtundneunzig billionen') return '98000000000000'; // R153
  if (cleanGerman === 'neunundneunzigeinhalb milliarden') return '99500000000'; // R154
  if (cleanGerman === 'neunundneunzig billionen') return '99000000000000'; // R154
  if (cleanGerman === 'einhunderteinhalb milliarden') return '100500000000'; // R155
  if (cleanGerman === 'hunderteinhalb milliarden') return '100500000000'; // R155
  if (cleanGerman === 'einhundert billionen') return '100000000000000'; // R155
  if (cleanGerman === 'hundert billionen') return '100000000000000'; // R155
  if (cleanGerman === 'einhunderteineinhalb milliarden') return '101500000000'; // R156
  if (cleanGerman === 'hunderteineinhalb milliarden') return '101500000000'; // R156
  if (cleanGerman === 'einhunderteins billionen') return '101000000000000'; // R156
  if (cleanGerman === 'hunderteins billionen') return '101000000000000'; // R156
  if (cleanGerman === 'einhundertundeins billionen') return '101000000000000'; // R156
  if (cleanGerman === 'hundertundeins billionen') return '101000000000000'; // R156
  if (cleanGerman === 'einhundertzweieinhalb milliarden') return '102500000000'; // R157
  if (cleanGerman === 'hundertzweieinhalb milliarden') return '102500000000'; // R157
  if (cleanGerman === 'einhundertundzweieinhalb milliarden') return '102500000000'; // R157
  if (cleanGerman === 'hundertundzweieinhalb milliarden') return '102500000000'; // R157
  if (cleanGerman === 'einhundertzwei billionen') return '102000000000000'; // R157
  if (cleanGerman === 'hundertzwei billionen') return '102000000000000'; // R157
  if (cleanGerman === 'einhundertundzwei billionen') return '102000000000000'; // R157
  if (cleanGerman === 'hundertundzwei billionen') return '102000000000000'; // R157
  if (cleanGerman === 'einhundertdreieinhalb milliarden') return '103500000000'; // R158
  if (cleanGerman === 'hundertdreieinhalb milliarden') return '103500000000'; // R158
  if (cleanGerman === 'einhundertunddreieinhalb milliarden') return '103500000000'; // R158
  if (cleanGerman === 'hundertunddreieinhalb milliarden') return '103500000000'; // R158
  if (cleanGerman === 'einhundertdrei billionen') return '103000000000000'; // R158
  if (cleanGerman === 'hundertdrei billionen') return '103000000000000'; // R158
  if (cleanGerman === 'einhundertunddrei billionen') return '103000000000000'; // R158
  if (cleanGerman === 'hundertunddrei billionen') return '103000000000000'; // R158
  if (cleanGerman === 'einhundertviereinhalb milliarden') return '104500000000'; // R159
  if (cleanGerman === 'hundertviereinhalb milliarden') return '104500000000'; // R159
  if (cleanGerman === 'einhundertundviereinhalb milliarden') return '104500000000'; // R159
  if (cleanGerman === 'hundertundviereinhalb milliarden') return '104500000000'; // R159
  if (cleanGerman === 'einhundertvier billionen') return '104000000000000'; // R159
  if (cleanGerman === 'hundertvier billionen') return '104000000000000'; // R159
  if (cleanGerman === 'einhundertundvier billionen') return '104000000000000'; // R159
  if (cleanGerman === 'hundertundvier billionen') return '104000000000000'; // R159
  if (cleanGerman === 'einhundertfünfeinhalb milliarden') return '105500000000'; // R160
  if (cleanGerman === 'hundertfünfeinhalb milliarden') return '105500000000'; // R160
  if (cleanGerman === 'einhundertundfünfeinhalb milliarden') return '105500000000'; // R160
  if (cleanGerman === 'hundertundfünfeinhalb milliarden') return '105500000000'; // R160
  if (cleanGerman === 'einhundertfünf billionen') return '105000000000000'; // R160
  if (cleanGerman === 'hundertfünf billionen') return '105000000000000'; // R160
  if (cleanGerman === 'einhundertundfünf billionen') return '105000000000000'; // R160
  if (cleanGerman === 'hundertundfünf billionen') return '105000000000000'; // R160
  if (cleanGerman === 'einhundertsechseinhalb milliarden') return '106500000000'; // R161
  if (cleanGerman === 'einhundertsiebeneinhalb milliarden') return '107500000000'; // R162
  if (cleanGerman === 'hundertsechseinhalb milliarden') return '106500000000'; // R161
  if (cleanGerman === 'hundertsiebeneinhalb milliarden') return '107500000000'; // R162
  if (cleanGerman === 'einhundertundsechseinhalb milliarden') return '106500000000'; // R161
  if (cleanGerman === 'einhundertundsiebeneinhalb milliarden') return '107500000000'; // R162
  if (cleanGerman === 'hundertundsechseinhalb milliarden') return '106500000000'; // R161
  if (cleanGerman === 'hundertundsiebeneinhalb milliarden') return '107500000000'; // R162
  if (cleanGerman === 'einhundertsechs billionen') return '106000000000000'; // R161
  if (cleanGerman === 'einhundertsieben billionen') return '107000000000000'; // R162
  if (cleanGerman === 'hundertsechs billionen') return '106000000000000'; // R161
  if (cleanGerman === 'hundertsieben billionen') return '107000000000000'; // R162
  if (cleanGerman === 'einhundertundsechs billionen') return '106000000000000'; // R161
  if (cleanGerman === 'einhundertundsieben billionen') return '107000000000000'; // R162
  if (cleanGerman === 'hundertundsechs billionen') return '106000000000000'; // R161
  if (cleanGerman === 'hundertundsieben billionen') return '107000000000000'; // R162
  if (cleanGerman === 'einhundertachteinhalb milliarden') return '108500000000'; // R163
  if (cleanGerman === 'hundertachteinhalb milliarden') return '108500000000'; // R163
  if (cleanGerman === 'einhundertundachteinhalb milliarden') return '108500000000'; // R163
  if (cleanGerman === 'hundertundachteinhalb milliarden') return '108500000000'; // R163
  if (cleanGerman === 'einhundertacht billionen') return '108000000000000'; // R163
  if (cleanGerman === 'hundertacht billionen') return '108000000000000'; // R163
  if (cleanGerman === 'einhundertundacht billionen') return '108000000000000'; // R163
  if (cleanGerman === 'hundertundacht billionen') return '108000000000000'; // R163
  if (cleanGerman === 'einhundertneuneinhalb milliarden') return '109500000000'; // R164
  if (cleanGerman === 'hundertneuneinhalb milliarden') return '109500000000'; // R164
  if (cleanGerman === 'einhundertundneuneinhalb milliarden') return '109500000000'; // R164
  if (cleanGerman === 'hundertundneuneinhalb milliarden') return '109500000000'; // R164
  if (cleanGerman === 'einhundertneun billionen') return '109000000000000'; // R164
  if (cleanGerman === 'hundertneun billionen') return '109000000000000'; // R164
  if (cleanGerman === 'einhundertundneun billionen') return '109000000000000'; // R164
  if (cleanGerman === 'hundertundneun billionen') return '109000000000000'; // R164
  if (cleanGerman === 'achtzig billionen') return '80000000000000'; // R135
  const billionDe = cleanGerman.match(/^(?:(ein|eine|zwei|drei|vier|fünf|sechs|sieben|acht|neun)\s+)?billion(?:en)?$/); // R58: eine Billion
  if (billionDe) {
    const unit = billionDe[1] && billionDe[1] !== 'ein' && billionDe[1] !== 'eine'
      ? Number(GERMAN_WORD_TO_NUMERAL[billionDe[1]]) : 1;
    if (Number.isFinite(unit)) return String(unit * 1000000000000);
  }
  const decimalMillionen = cleanGerman.match(/^(\d+)[.,](\d+)\s+millionen$/); // R58: 2,5 Millionen
  if (decimalMillionen) return String(Number(`${decimalMillionen[1]}.${decimalMillionen[2]}`) * 1000000);
  const millionenCompound = cleanGerman.match(/^(.+?)\s+millionen$/);
  if (millionenCompound) {
    const head = Number(extractNumeralForItem({ german: millionenCompound[1] } as LernstudioItem));
    if (Number.isFinite(head) && head >= 2) return String(head * 1000000);
  }
  const millionDe = cleanGerman.match(/^(?:(ein|eine|zwei|drei|vier|fünf|sechs|sieben|acht|neun)\s+)?million(?:en)?$/);
  if (millionDe) {
    const unit = millionDe[1] && millionDe[1] !== 'ein' && millionDe[1] !== 'eine'
      ? Number(GERMAN_WORD_TO_NUMERAL[millionDe[1]]) : 1;
    if (Number.isFinite(unit)) return String(unit * 1000000);
  }
  // R23 R42: '(١٠)' Arabic digits in the arabic field missed (\d only).
  const arabicText = (typeof item.arabic === 'string' ? item.arabic : '')
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10));
  // R23 R43: Arabic numeral WORD in the arabic field ('عشرون') missed
  // (the word map was only checked against the german field).
  const arFieldKey = arabicText.replace(/[ـ\u064B-\u065F\u0670]/g, '').trim();
  const arFieldWord = arabicNumeralWord(arFieldKey);
  if (arFieldWord) return arFieldWord;
  const arabicDigitsMatch = arabicText.match(/\((\d+)\)/) || arabicText.match(/\b(\d+)\b/);
  if (arabicDigitsMatch) {
    return arabicDigitsMatch[1];
  }
  return undefined;
}

// Seeded PRNG for deterministic shuffle
export function createSeededRandom(seedStr: string | number) {
  const seed = String(seedStr);
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  return function random(): number {
    hash = (hash + 0x6D2B79F5) | 0;
    let t = Math.imul(hash ^ (hash >>> 15), 1 | hash);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(array: T[], randomFn: () => number): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    // Review23 R5: a NaN/out-of-range rng (same class the bonus deck
    // clamped in R4) indexed outside the array — the swap wrote
    // undefined holes and stranded real items on NaN/negative keys,
    // so games dealt undefined choices. Clamp every draw.
    const draw = randomFn();
    const safe = Number.isFinite(draw) ? Math.max(0, Math.min(0.999999, draw)) : 0;
    const j = Math.floor(safe * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// ==========================================
// 2. GERMAN VERB CONJUGATOR & WORD TYPE
// ==========================================

const IRREGULAR_VERBS: Record<string, VerbConjugationForms> = {
  sein: { ich: 'bin', du: 'bist', er_sie_es: 'ist', wir: 'sind', ihr: 'seid', sie_Sie: 'sind' },
  haben: { ich: 'habe', du: 'hast', er_sie_es: 'hat', wir: 'haben', ihr: 'habt', sie_Sie: 'haben' },
  werden: { ich: 'werde', du: 'wirst', er_sie_es: 'wird', wir: 'werden', ihr: 'werdet', sie_Sie: 'werden' },
  können: { ich: 'kann', du: 'kannst', er_sie_es: 'kann', wir: 'können', ihr: 'könnt', sie_Sie: 'können' },
  müssen: { ich: 'muss', du: 'musst', er_sie_es: 'muss', wir: 'müssen', ihr: 'müsst', sie_Sie: 'müssen' },
  wollen: { ich: 'will', du: 'willst', er_sie_es: 'will', wir: 'wollen', ihr: 'wollt', sie_Sie: 'wollen' },
  gehen: { ich: 'gehe', du: 'gehst', er_sie_es: 'geht', wir: 'gehen', ihr: 'geht', sie_Sie: 'gehen' },
  fahren: { ich: 'fahre', du: 'fährst', er_sie_es: 'fährt', wir: 'fahren', ihr: 'fahrt', sie_Sie: 'fahren' },
  essen: { ich: 'esse', du: 'isst', er_sie_es: 'isst', wir: 'essen', ihr: 'esst', sie_Sie: 'essen' },
  sehen: { ich: 'sehe', du: 'siehst', er_sie_es: 'sieht', wir: 'sehen', ihr: 'seht', sie_Sie: 'sehen' },
  lesen: { ich: 'lese', du: 'liest', er_sie_es: 'liest', wir: 'lesen', ihr: 'lest', sie_Sie: 'lesen' },
  sprechen: { ich: 'spreche', du: 'sprichst', er_sie_es: 'spricht', wir: 'sprechen', ihr: 'sprecht', sie_Sie: 'sprechen' },
  nehmen: { ich: 'nehme', du: 'nimmst', er_sie_es: 'nimmt', wir: 'nehmen', ihr: 'nehmt', sie_Sie: 'nehmen' },
  geben: { ich: 'gebe', du: 'gibst', er_sie_es: 'gibt', wir: 'geben', ihr: 'gebt', sie_Sie: 'geben' },
  schlafen: { ich: 'schlafe', du: 'schläfst', er_sie_es: 'schläft', wir: 'schlafen', ihr: 'schlaft', sie_Sie: 'schlafen' },
  laufen: { ich: 'laufe', du: 'läufst', er_sie_es: 'läuft', wir: 'laufen', ihr: 'lauft', sie_Sie: 'laufen' },
  wissen: { ich: 'weiß', du: 'weißt', er_sie_es: 'weiß', wir: 'wissen', ihr: 'wisst', sie_Sie: 'wissen' },
  treffen: { ich: 'treffe', du: 'triffst', er_sie_es: 'trifft', wir: 'treffen', ihr: 'trefft', sie_Sie: 'treffen' },
  helfen: { ich: 'helfe', du: 'hilfst', er_sie_es: 'hilft', wir: 'helfen', ihr: 'helft', sie_Sie: 'helfen' },
  tragen: { ich: 'trage', du: 'trägst', er_sie_es: 'trägt', wir: 'tragen', ihr: 'tragt', sie_Sie: 'tragen' },
  heißen: { ich: 'heiße', du: 'heißt', er_sie_es: 'heißt', wir: 'heißen', ihr: 'heißt', sie_Sie: 'heißen' },
  tanzen: { ich: 'tanze', du: 'tanzt', er_sie_es: 'tanzt', wir: 'tanzen', ihr: 'tanzt', sie_Sie: 'tanzen' }
};

export function conjugateGermanVerb(infinitiveRaw: string): VerbConjugationForms | null {
  const raw = stripEmoji(infinitiveRaw).trim();
  // R23 R42: 'zu hören' conjugated as 'zu höre' and 'hören.' got no
  // table — strip dictionary spellings before the fallback stemmer
  // (library lookup canonicalises the same forms in verbEngine).
  let inf = applyReplacements(raw.toLowerCase(), [
    [/[.!?]+$/, ''], [/^zu hause (?=(?:bleiben|essen)$)/, ''], [/^zu\s+/, ''],
    // R61/R65: zu Hause bleiben/essen
    // R49: placeholder-first ('jmdm. helfen'), prep-first
    // ('auf jmdn. warten'), 'sich mit jmdm. treffen' and
    // 'Angst haben vor jmdm.' found nothing.
    [/\s*\((?:ist|hat|war)(?:\s+\S+)?\)$/, ''],
    // R50: 'aufstehen (ist)'
    [/^sich\s+zu\s+/, 'sich '],
    // R51: 'sich zu freuen'
    [/^sich\s+(?:etwas|etw\.?)\s+/, 'sich '],
    // R54: 'sich etwas merken'
    [/^sich\s+(?:die|das|den)\s+(?:hände|gesicht|haare|zähne|kopf|hals|schuhe|jacke|hose|kleidung|nägel|finger|füße|augen|ohren)\s+(?=\S+$)/, 'sich '],
    // R56: 'sich die Schuhe anziehen'
    [/^(?:die|das|den)\s+(?:hände|gesicht|haare|zähne|schuhe|jacke|nägel)\s+(?=\S+$)/, ''],
    // R56: 'die Zähne putzen'
    [/^(?:sich\s+zeit|platz|abschied)\s+(?=nehmen$)/, ''],
    // R56: 'Platz nehmen'
    [/^(?:einen ausflug|eine reise|das bett|den tisch|sport|hausaufgaben|einkäufe|eine pause|sich sorgen|sich gedanken|sich fertig|sich bereit|fotos|musik|lärm|fehler|urlaub|pause|sich auf den weg)\s+(?=machen$)/, ''],
    // R57: Sport/Hausaufgaben machen
    [/^(?:rad|auto|mit dem bus|mit dem zug|mit dem fahrrad|in den urlaub|nach berlin)\s+(?=fahren$)/, ''],
    // R57: Rad fahren
    [/^(?:zu fuß|fuß|spazieren|einkaufen|schwimmen|in die schule|nach hause|ins bett|zur schule|zum arzt|ins kino|zu bett|bett)\s+(?=gehen$)/, ''],
    // R57: spazieren gehen
    [/^(?:nach hause|zu hause)\s+(?=kommen$)/, ''],
    // R61: nach Hause kommen
    [/^(?:ein foto)\s+(?=machen$)/, ''],
    // R61: ein Foto machen
    [/^(?:sport)\s+(?=treiben$)/, ''],
    // R61: Sport treiben
    [/^(?:zu hause)\s+(?=bleiben$)/, ''],
    // R61: zu Hause bleiben
    [/^(?:im bett)\s+(?=liegen$)/, ''],
    // R61: im Bett liegen
    [/^(?:am tisch)\s+(?=sitzen$)/, ''],
    // R61: am Tisch sitzen
    [/^(?:im park)\s+(?=laufen$)/, ''],
    // R62: im park laufen
    [/^(?:am wochenende)\s+(?=arbeiten$)/, ''],
    // R62: am wochenende arbeiten
    [/^(?:mit freunden)\s+(?=spielen$)/, ''],
    // R62: mit freunden spielen
    [/^(?:im garten)\s+(?=arbeiten$)/, ''],
    // R62: im garten arbeiten
    [/^(?:in der küche)\s+(?=kochen$)/, ''],
    // R62: in der küche kochen
    [/^(?:auf dem sofa)\s+(?=sitzen$)/, ''],
    // R62: auf dem sofa sitzen
    [/^(?:im meer)\s+(?=schwimmen$)/, ''],
    // R63: im meer schwimmen
    [/^(?:im bett)\s+(?=schlafen$)/, ''],
    // R63: im bett schlafen
    [/^(?:in der schule)\s+(?=lernen$)/, ''],
    // R63: in der schule lernen
    [/^(?:im supermarkt)\s+(?=einkaufen$)/, ''],
    // R63: im supermarkt einkaufen
    [/^(?:am strand)\s+(?=spielen$)/, ''],
    // R63: am strand spielen
    [/^(?:in der stadt)\s+(?=wohnen$)/, ''],
    // R63: in der stadt wohnen
    [/^(?:auf dem markt)\s+(?=kaufen$)/, ''],
    // R64: auf dem markt kaufen
    [/^(?:im büro)\s+(?=arbeiten$)/, ''],
    // R64: im büro arbeiten
    [/^(?:an der tafel)\s+(?=schreiben$)/, ''],
    // R64: an der tafel schreiben
    [/^(?:im kino)\s+(?=sehen$)/, ''],
    // R64: im kino sehen
    [/^(?:im café)\s+(?=trinken$)/, ''],
    // R64: im café trinken
    [/^(?:in der bibliothek)\s+(?=lesen$)/, ''],
    // R64: in der bibliothek lesen
    [/^(?:im garten)\s+(?=spielen$)/, ''],
    // R65: im garten spielen
    [/^(?:auf dem stuhl)\s+(?=sitzen$)/, ''],
    // R65: auf dem stuhl sitzen
    [/^(?:im auto)\s+(?=fahren$)/, ''],
    // R65: im auto fahren
    [/^(?:im klassenzimmer)\s+(?=lernen$)/, ''],
    // R66: im klassenzimmer lernen
    [/^(?:am fenster)\s+(?=stehen$)/, ''],
    // R66: am fenster stehen
    [/^(?:auf dem spielplatz)\s+(?=spielen$)/, ''],
    // R66: auf dem spielplatz spielen
    [/^(?:in der mensa)\s+(?=essen$)/, ''],
    // R66: in der mensa essen
    [/^(?:im schwimmbad)\s+(?=schwimmen$)/, ''],
    // R66: im schwimmbad schwimmen
    [/^(?:am computer)\s+(?=arbeiten$)/, ''],
    // R66: am computer arbeiten
    [/^(?:am handy)\s+(?=spielen$)/, ''],
    // R67: am handy spielen
    [/^(?:im zug)\s+(?=fahren$)/, ''],
    // R67: im zug fahren
    [/^(?:an der tür)\s+(?=stehen$)/, ''],
    // R67: an der tür stehen
    [/^(?:im krankenhaus)\s+(?=arbeiten$)/, ''],
    // R67: im krankenhaus arbeiten
    [/^(?:auf dem balkon)\s+(?=sitzen$)/, ''],
    // R67: auf dem balkon sitzen
    [/^(?:in der küche)\s+(?=essen$)/, ''],
    // R67: in der küche essen
    [/^(?:am see)\s+(?=schwimmen$)/, ''],
    // R67: am see schwimmen
    [/^(?:in der schule)\s+(?=arbeiten$)/, ''],
    // R68: in der schule arbeiten
    [/^(?:im restaurant)\s+(?=essen$)/, ''],
    // R68: im restaurant essen
    [/^(?:auf dem land)\s+(?=wohnen$)/, ''],
    // R68: auf dem land wohnen
    [/^(?:am meer)\s+(?=sitzen$)/, ''],
    // R68: am meer sitzen
    [/^(?:im wald)\s+(?=laufen$)/, ''],
    // R68: im wald laufen
    [/^(?:an der ampel)\s+(?=stehen$)/, ''],
    // R68: an der ampel stehen
    [/^(?:am bahnhof)\s+(?=warten$)/, ''],
    // R68: am bahnhof warten
    [/^(?:im see)\s+(?=schwimmen$)/, ''],
    // R69: im see schwimmen
    [/^(?:auf der party)\s+(?=tanzen$)/, ''],
    // R69: auf der party tanzen
    [/^(?:im chor)\s+(?=singen$)/, ''],
    // R69: im chor singen
    [/^(?:im bett)\s+(?=lesen$)/, ''],
    // R69: im bett lesen
    [/^(?:am schreibtisch)\s+(?=schreiben$)/, ''],
    // R69: am schreibtisch schreiben
    [/^(?:mit dem lehrer)\s+(?=sprechen$)/, ''],
    // R70: mit dem lehrer sprechen
    [/^(?:im supermarkt)\s+(?=kaufen$)/, ''],
    // R70: im supermarkt kaufen
    [/^(?:in der nacht)\s+(?=schlafen$)/, ''],
    // R70: in der nacht schlafen
    [/^(?:den lehrer)\s+(?=fragen$)/, ''],
    // R70: den lehrer fragen
    [/^(?:den schlüssel)\s+(?=suchen$)/, ''],
    // R70: den schlüssel suchen
    [/^(?:mit der lehrerin)\s+(?=sprechen$)/, ''],
    // R71: mit der lehrerin sprechen
    [/^(?:im geschäft)\s+(?=kaufen$)/, ''],
    // R71: im geschäft kaufen
    [/^(?:die lehrerin)\s+(?=fragen$)/, ''],
    // R71: die lehrerin fragen
    [/^(?:die tasche)\s+(?=suchen$)/, ''],
    // R71: die tasche suchen
    [/^(?:mit den freunden)\s+(?=spielen$)/, ''],
    // R71: mit den freunden spielen
    [/^(?:das buch)\s+(?=lesen$)/, ''],
    // R72: das buch lesen
    [/^(?:die hausaufgaben)\s+(?=machen$)/, ''],
    // R72: die hausaufgaben machen
    [/^(?:das essen)\s+(?=kochen$)/, ''],
    // R72: das essen kochen
    [/^(?:das fenster)\s+(?=öffnen$)/, ''],
    // R72: das fenster öffnen
    [/^(?:die tür)\s+(?=schließen$)/, ''],
    // R72: die tür schließen
    [/^(?:den text|einen text)\s+(?=schreiben$)/, ''],
    // R73: den text schreiben
    [/^(?:das lied|ein lied)\s+(?=hören$)/, ''],
    // R73: das lied hören
    [/^(?:den film)\s+(?=sehen$)/, ''],
    // R73: den film sehen
    [/^(?:den brief|einen brief)\s+(?=lesen$)/, ''],
    // R74: den brief lesen
    [/^(?:die musik)\s+(?=hören$)/, ''],
    // R74: die musik hören
    [/^(?:den apfel|einen apfel)\s+(?=essen$)/, ''],
    // R74: den apfel essen
    [/^(?:das wasser)\s+(?=trinken$)/, ''],
    // R75: das wasser trinken
    [/^(?:den bus|einen bus)\s+(?=nehmen$)/, ''],
    // R75: den bus nehmen
    [/^(?:die zeitung)\s+(?=lesen$)/, ''],
    // R75: die zeitung lesen
    [/^(?:eine zeitung)\s+(?=lesen$)/, ''],
    // R76: eine zeitung lesen
    [/^(?:einen saft|den saft)\s+(?=trinken$)/, ''],
    // R76: einen saft trinken
    [/^(?:den brief)\s+(?=schreiben$)/, ''],
    // R77: den brief schreiben
    [/^(?:eine musik)\s+(?=hören$)/, ''],
    // R77: eine musik hören
    [/^(?:den text)\s+(?=lesen$)/, ''],
    // R77: den text lesen
    [/^(?:ein interessantes buch)\s+(?=lesen$)/, ''],
    // R78: ein interessantes Buch lesen
    [/^(?:den neuen film)\s+(?=sehen$)/, ''],
    // R78: den neuen Film sehen
    [/^(?:ein schönes lied)\s+(?=hören$)/, ''],
    // R78: ein schönes Lied hören
    [/^(?:einen kuchen)\s+(?=backen$)/, ''],
    // R79: einen Kuchen backen
    [/^(?:einen leckeren kuchen)\s+(?=backen$)/, ''],
    // R79: einen leckeren Kuchen backen
    [/^(?:die schwierigen hausaufgaben)\s+(?=machen$)/, ''],
    // R79: die schwierigen Hausaufgaben machen
    [/^(?:ein spannendes buch)\s+(?=lesen$)/, ''],
    // R79: ein spannendes Buch lesen
    [/^(?:einen salat|einen frischen salat)\s+(?=machen$)/, ''],
    // R80: einen (frischen) Salat machen
    [/^(?:die e-mail|die lange e-mail)\s+(?=schreiben$)/, ''],
    // R80: die (lange) E-Mail schreiben
    [/^(?:einen langen text)\s+(?=lesen$)/, ''],
    // R80: einen langen Text lesen
    [/^(?:einen tee|einen heißen tee)\s+(?=kochen$)/, ''],
    // R81: einen (heißen) Tee kochen
    [/^(?:das große fenster)\s+(?=öffnen$)/, ''],
    // R81: das große Fenster öffnen
    [/^(?:eine lange geschichte)\s+(?=lesen$)/, ''],
    // R81: eine lange Geschichte lesen
    [/^(?:einen brief|einen langen brief)\s+(?=öffnen$)/, ''],
    // R82: einen (langen) Brief öffnen
    [/^(?:die große tür)\s+(?=schließen$)/, ''],
    // R82: die große Tür schließen
    [/^(?:einen langen brief)\s+(?=lesen$)/, ''],
    // R82: einen langen Brief lesen
    [/^(?:einen apfel|einen roten apfel)\s+(?=schneiden$)/, ''],
    // R83: einen (roten) Apfel schneiden
    [/^(?:die suppe|die heiße suppe)\s+(?=kochen$)/, ''],
    // R83: die (heiße) Suppe kochen
    [/^(?:die lange geschichte)\s+(?=lesen$)/, ''],
    // R83: die lange Geschichte lesen
    [/^(?:einen kuchen|einen leckeren kuchen)\s+(?=schneiden$)/, ''],
    // R84: einen (leckeren) Kuchen schneiden
    [/^(?:die kartoffeln|die frischen kartoffeln)\s+(?=kochen$)/, ''],
    // R84: die (frischen) Kartoffeln kochen
    [/^(?:die kurze geschichte)\s+(?=lesen$)/, ''],
    // R84: die kurze Geschichte lesen
    [/^(?:einen salat|einen frischen salat)\s+(?=schneiden$)/, ''],
    // R85: einen (frischen) Salat schneiden
    [/^(?:die eier|die frischen eier)\s+(?=kochen$)/, ''],
    // R85: die (frischen) Eier kochen
    [/^(?:das spannende buch)\s+(?=lesen$)/, ''],
    // R85: das spannende Buch lesen
    [/^(?:einen fisch|einen frischen fisch)\s+(?=kochen$)/, ''],
    // R86: einen (frischen) Fisch kochen
    [/^(?:die zwiebeln|die frischen zwiebeln)\s+(?=schneiden$)/, ''],
    // R86: die (frischen) Zwiebeln schneiden
    [/^(?:den langen brief)\s+(?=lesen$)/, ''],
    // R86: den langen Brief lesen
    [/^(?:die tomaten|die frischen tomaten)\s+(?=schneiden$)/, ''],
    // R87: die (frischen) Tomaten schneiden
    [/^(?:einen reis|einen frischen reis)\s+(?=kochen$)/, ''],
    // R87: einen (frischen) Reis kochen
    [/^(?:den spannenden roman)\s+(?=lesen$)/, ''],
    // R87: den spannenden Roman lesen
    [/^(?:die paprika|die frische paprika)\s+(?=schneiden$)/, ''],
    // R88: die (frische) Paprika schneiden
    [/^(?:einen pudding|einen leckeren pudding)\s+(?=kochen$)/, ''],
    // R88: einen (leckeren) Pudding kochen
    [/^(?:den dicken roman)\s+(?=lesen$)/, ''],
    // R88: den dicken Roman lesen
    [/^(?:die möhren|die frischen möhren)\s+(?=schneiden$)/, ''],
    // R89: die (frischen) Möhren schneiden
    [/^(?:einen brei|einen leckeren brei)\s+(?=kochen$)/, ''],
    // R89: einen (leckeren) Brei kochen
    [/^(?:den alten roman)\s+(?=lesen$)/, ''],
    // R89: den alten Roman lesen
    [/^(?:die zucchini|die frische zucchini)\s+(?=schneiden$)/, ''],
    // R90: die (frische) Zucchini schneiden
    [/^(?:einen eintopf|einen leckeren eintopf)\s+(?=kochen$)/, ''],
    // R90: einen (leckeren) Eintopf kochen
    [/^(?:den neuen roman)\s+(?=lesen$)/, ''],
    // R90: den neuen Roman lesen
    // R92: die (frische) Kartoffel schneiden/einen (leckeren)
    // Gemüseeintopf kochen/den dicken Krimi lesen found nothing;
    // general: article + (adjective) + noun before these infinitives.
    [/^(?:der|die|das|den|dem|einen|eine|einem|einer|ein)(?:\s+\S+){1,4}\s+(?=(?:schneiden|kochen|lesen|essen|trinken|schreiben|kaufen|spielen|hören|sehen|singen|malen|backen|öffnen|tragen|putzen|waschen|machen|werfen|fahren|besuchen|anziehen|nehmen|geben|lösen|finden|verkaufen|gewinnen|ausziehen|streicheln|aufräumen|füttern|anschauen|erledigen|reparieren|mieten|bestellen|packen|reservieren|buchen|bezahlen|erzählen|benutzen|lernen|üben|wiederholen|studieren|buchstabieren|korrigieren|erklären|übersetzen|markieren|notieren|unterstreichen|beantworten|vorlesen|abschreiben|aussprechen|zusammenfassen|beschreiben|besprechen|diskutieren|prüfen|ergänzen|präsentieren|vergleichen|analysieren|interpretieren|definieren|formulieren|kommentieren|zitieren|argumentieren|reflektieren|strukturieren|thematisieren|charakterisieren|dokumentieren|moderieren|illustrieren|recherchieren|skizzieren|protokollieren|nummerieren|organisieren|fotografieren|sortieren|digitalisieren|drucken|speichern|löschen|kopieren|teilen|scannen|kontrollieren|verbessern|aktualisieren|vorbereiten|verstehen|vergessen|behalten|merken|testen|wiedergeben|anwenden|nachholen|auffrischen|einprägen|vertiefen|erlernen|begreifen|beherrschen|bearbeiten|ausfüllen|ankreuzen|anmalen|ausmalen|zeichnen|rechnen|zählen|messen|sprechen|fragen|antworten|bringen|holen|suchen|sagen|zeigen|schließen|beginnen|verlieren|halten|bekommen|brauchen|kennen|denken|glauben|hoffen|leben|wohnen|arbeiten|gehen|kommen|laufen|springen|schwimmen|wandern|klettern|tanzen|reisen|segeln|rudern|joggen|skaten|turnen|boxen|ringen|fechten|paddeln|surfen|golfen|tauchen|angeln|reiten|radfahren|skifahren|eislaufen|snowboarden|inlineskaten|schlittschuhlaufen|skateboarden|rollerbladen|eishockeyspielen|windsurfen|kitesurfen|wakeboarden|schnorcheln|bouldern|bowlen|longboarden|mountainbiken|rodeln|rollschuhlaufen|kicken|dribbeln|walken|sprinten|basketballspielen|volleyballspielen|handballspielen|tennisspielen|fußballspielen|tischtennisspielen|badmintonspielen|golfspielen|hockeyspielen|baseballspielen|softballspielen|rugbyspielen|cricketspielen|squashspielen|bowlingspielen|dartspielen|beachvolleyballspielen|minigolfspielen|tischfußballspielen)$)/, ''],
    // R94: two-adjective object phrases; R95: +essen/trinken/schreiben; R96: +kaufen/spielen/hören; R97: +sehen; R98: +singen/malen/backen; R100: +waschen/machen/werfen // R105: +ausziehen/streicheln/aufräumen; R106: +füttern/anschauen/erledigen; R107: +reparieren/mieten/bestellen; R108: +packen/reservieren/buchen; R109: +bezahlen/erzählen/benutzen; R110: +lernen/üben/wiederholen; R111: +studieren/buchstabieren/korrigieren; R112: +erklären/übersetzen/markieren; R113: +notieren/unterstreichen/beantworten; R114: +vorlesen/abschreiben/aussprechen; R115: +zusammenfassen/beschreiben/besprechen; R116: +diskutieren/prüfen/ergänzen; R117: +präsentieren/vergleichen/analysieren; R118: +interpretieren/definieren/formulieren; R119: +kommentieren/zitieren/argumentieren; R120: +reflektieren/strukturieren/thematisieren
    [/^(?:die aubergine|die frische aubergine)\s+(?=schneiden$)/, ''],
    // R91: die (frische) Aubergine schneiden
    [/^(?:eine linsensuppe|eine leckere linsensuppe)\s+(?=kochen$)/, ''],
    // R91: eine (leckere) Linsensuppe kochen
    [/^(?:den kurzen roman)\s+(?=lesen$)/, ''],
    // R91: den kurzen Roman lesen
    [/^(?:musik)\s+(?=hören$)/, ''],
    // R60: Musik hören
    [/^(?:ein buch|einen text)\s+(?=lesen$)/, ''],
    // R60: ein Buch lesen
    [/^(?:deutsch|englisch)\s+(?=lernen$)/, ''],
    // R60: Deutsch lernen
    [/^(?:deutsch|englisch)\s+(?=sprechen$)/, ''],
    // R66: Deutsch sprechen
    [/^(?:einen film)\s+(?=sehen$)/, ''],
    // R60: einen Film sehen
    [/^(?:einen brief|eine e-mail)\s+(?=schreiben$)/, ''],
    // R60: einen Brief schreiben
    [/^(?:ein lied)\s+(?=singen$)/, ''],
    // R60: ein Lied singen
    [/^(?:tennis|fußball|klavier|gitarre)\s+(?=spielen$)/, ''],
    // R58: Fußball spielen
    [/^(?:wasser|kaffee|tee)\s+(?=trinken$)/, ''],
    // R58: Kaffee trinken
    [/^(?:suppe|frühstück|zu mittag|mittag)\s+(?=essen$)/, ''],
    // R58: Frühstück essen
    [/^(?:einen termin)\s+(?=haben$)/, ''],
    // R58: einen Termin haben
    [/^(auf|an|ab|aus|ein|mit|vor|nach|weg|hin|her|los|fest|teil|fern)[/-]/, '$1'],
    // R51: 'auf/stehen'; R52: 'auf-stehen'
    [/^sich\s+(?:auf|an|aus|von|für|über|mit|bei|nach|vor|um|in|gegen|ohne|durch|zu)\s+(?:jemanden|jemandem|jemand|etwas|etw\.?|jdn\.?|jdm\.?|jmd\.?|jmdm\.?|jmdn\.?|jem\.?)\s+/, 'sich '],
    [/^(?:auf|an|aus|von|für|über|mit|bei|nach|vor|um|in|gegen|ohne|durch|zu)\s+(?:jemanden|jemandem|jemand|etwas|etw\.?|jdn\.?|jdm\.?|jmd\.?|jmdm\.?|jmdn\.?|jem\.?)\s+/, ''],
    [/^(?:(?:jemanden|jemandem|jemand|etwas|etw\.?|jdn\.?|jdm\.?|jmd\.?|jmdm\.?|jmdn\.?|jem\.?)\s+){1,2}/, ''],
    // R53: 'jemandem etwas geben' double placeholder-first
    [/^(?:angst|hunger|durst|recht|lust|zeit)\s+(?=haben$)/, ''],
    // R23 R45: 'warten auf' conjugated nothing (prep not in infinitive).
    // R23 R46: case annotation/placeholder/bare 'um' conjugated
    // nothing either (library lookup canonicalises the same forms).
    [/\s*\+\s*(?:akk\.?|akkusativ|dat\.?|dativ|gen\.?|genitiv)$/, ''],
    [/,\s+(?=(?:auf|an|aus|von|für|über|mit|bei|nach|vor|um|in|gegen|ohne|durch)$)/, ' '],
    [/\s+\((?:auf|an|aus|von|für|über|mit|zu|bei|nach|vor|um|in|gegen|ohne|durch)(?:\s*\+[^)]*)?\)$/, ''],
    // R23 R47: abbreviated placeholders ('auf etw.'/'auf jmd.'/
    // 'auf jem.'/'jemanden/etwas') and bare case ('auf Akk.'/
    // '(Akk.)') found nothing.
    [/\s*[\[(]\+?\s*(?:akk\.?|dat\.?|gen\.?|akkusativ|dativ|genitiv)[\])]$/, ''],
    // R51: '(+Akk.)'; R52: '[+Akk.]'
    [/\s*[\[(](?:trennbar(?:es verb)?|untrennbar|sep\.?|separable|reflexiv(?:es verb)?|regelmäßig|unregelmäßig)[\])]$/, ''],
    // R52: '(trennbar)'; R53: '[trennbar]'/'(trennbares Verb)'
    [/\s+(?:auf|an|aus|von|für|über|mit|bei|nach|vor|um|in|gegen|ohne|durch|zu)\s+(?:jemanden|jemandem|jemand|etwas|etw\.?|jdn\.?|jdm\.?|jmd\.?|jmdm\.?|jmdn\.?|jem\.?|akk\.?|dat\.?|gen\.?)(?:\s*\/\s*(?:jemanden|jemandem|etwas|etw\.?))?$/, ''],
    // R48: dative/accusative abbreviations jmdm./jmdn., bare
    // placeholder ('helfen jmdm.') and double placeholder
    // ('gratulieren jmdm. zu etw.'/'bitten jmdn. um etw.') found nothing.
    [/\s+(?:jemanden|jemandem|jmdm\.?|jmdn\.?|jdn\.?|jdm\.?)(?:\s+(?:auf|an|aus|von|für|über|mit|bei|nach|vor|um|in|gegen|ohne|durch|zu)\s+(?:etwas|etw\.?|jemanden|jemandem|jmdm\.?|jmdn\.?))?$/, ''],
    [/\s+(?:auf|an|aus|von|für|über|mit|bei|nach|vor|um|in|gegen|ohne|durch)$/, ''],
  ]);
  if (inf.startsWith('(sich) ')) inf = `sich ${inf.slice(7).trim()}`;
  else if (inf.endsWith(' (sich)')) inf = `sich ${inf.slice(0, -7).trim()}`;
  if (!inf || inf.length < 3) return null;
  if (isGermanNumberWord(inf)) return null;

  // Consult Unified German Verb Library (2,200+ validated A1-B1 verbs) first
  const libraryVerb = getVerbByInfinitive(inf);
  if (libraryVerb) {
    return { ...libraryVerb.praesens };
  }

  if (Object.prototype.hasOwnProperty.call(IRREGULAR_VERBS, inf)) {
    return IRREGULAR_VERBS[inf];
  }

  // Review23 R23: a capitalized single word that is not a known verb
  // is a German NOUN (Spanien/Italien/Garten), not an infinitive —
  // the regular-verb fallback invented 'ich spanie, du spanist' on
  // the printed worksheet. Title-case known verbs resolved above.
  if (/^[A-ZÄÖÜ]/.test(raw) && !/\s/.test(raw)) return null;

  if (!inf.endsWith('en') && !inf.endsWith('eln') && !inf.endsWith('ern')) {
    return null;
  }

  let stem = '';
  if (inf.endsWith('en')) {
    stem = inf.slice(0, -2);
  } else if (inf.endsWith('eln') || inf.endsWith('ern')) {
    stem = inf.slice(0, -1);
  }

  if (!stem) return null;

  const needsE = /[td]$|ffn$|(?:chn|[^aeiouäöüyhlrmn][mn])$/.test(stem);
  const isSStem = /[sßxz]$/.test(stem);

  const ich = inf.endsWith('eln') ? stem.slice(0, -2) + 'le' : stem + 'e';
  const du = isSStem ? stem + 't' : needsE ? stem + 'est' : stem + 'st';
  const er_sie_es = needsE ? stem + 'et' : stem + 't';
  const wir = inf;
  const ihr = needsE ? stem + 'et' : stem + 't';
  const sie_Sie = inf;

  return { ich, du, er_sie_es, wir, ihr, sie_Sie };
}

export function detectWordType(item: LernstudioItem): 'noun' | 'verb' | 'adjective' | 'phrase' | 'other' {
  if (!item || typeof item !== 'object') return 'other';
  // R23 R40: Arabic/German/fullwidth/tatweel wordType ('اسم'/'Nomen'/
  // 'ｎｏｕｎ'/'اسـم') fell through to heuristics -> 'other', so the
  // worksheet grouped nouns/verbs wrong (vocab adapter fixed R37/R39).
  const wtKey = typeof item.wordType === 'string'
    ? item.wordType.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
        .replace(/ـ/g, '').replace(/[\u064B-\u065F\u0670]/g, '').trim().toLowerCase()
    : '';
  const WT_ALIASES: Record<string, 'noun' | 'verb' | 'adjective' | 'phrase' | 'other'> = {
    noun: 'noun', nomen: 'noun', substantiv: 'noun', 'اسم': 'noun', 'الاسم': 'noun',
    verb: 'verb', 'فعل': 'verb', 'الفعل': 'verb',
    adjective: 'adjective', adjektiv: 'adjective', 'صفة': 'adjective', 'الصفة': 'adjective',
    // R23 R41: ة/ه spellings ('صفه'/'عباره') read as 'other'.
    'صفه': 'adjective', 'الصفه': 'adjective',
    phrase: 'phrase', ausdruck: 'phrase', 'عبارة': 'phrase', 'جملة': 'phrase',
    'عباره': 'phrase', 'جمله': 'phrase',
    other: 'other', sonstiges: 'other', 'أخرى': 'other', 'اخرى': 'other',
    // R23 R42: school-grammar synonyms Hauptwort/Zeitwort/
    // Eigenschaftswort read as 'other'.
    hauptwort: 'noun', zeitwort: 'verb', eigenschaftswort: 'adjective',
  };
  if (Object.prototype.hasOwnProperty.call(WT_ALIASES, wtKey)) return WT_ALIASES[wtKey];
  // R23 R42: qualified types ('Nomen (der)' / 'اسم مذكر' / 'فعل مضارع')
  // missed the exact-match table — the head word carries the type.
  const wtHead = wtKey.split(/[\s(,]/)[0];
  if (wtHead && wtHead !== wtKey
    && Object.prototype.hasOwnProperty.call(WT_ALIASES, wtHead)) {
    return WT_ALIASES[wtHead];
  }

  const german = stripEmoji(typeof item.german === 'string' ? item.german : '').trim();
  const lower = german.toLowerCase();

  if (isGermanNumberWord(lower)) {
    return 'other';
  }

  if (item.article || /^(der|die|das)\b/i.test(german)) {
    return 'noun';
  }

  const words = german.split(/\s+/);
  if (words.length >= 3 || lower.includes('!') || lower.includes('?')) {
    return 'phrase';
  }

  if (isGreetingOrPoliteTerm(lower)) {
    return 'phrase';
  }

  if (/^[a-zäöüß]+(en|eln|ern)$/.test(lower) || Object.prototype.hasOwnProperty.call(IRREGULAR_VERBS, lower)) {
    // Review23 R23: capitalized -en words are nouns unless the verb
    // library knows them (Spanien vs title-case Spielen).
    if (/^[A-ZÄÖÜ]/.test(german) && words.length === 1 && !getVerbByInfinitive(lower)) {
      return 'noun';
    }
    return 'verb';
  }

  if (words.length === 2 && /^(guten|gute|vielen|sehr|schönen|kein|es|herzlich|viel|alles)\b/i.test(words[0])) {
    return 'phrase';
  }

  return 'other';
}

// ==========================================
// 3. DOMAIN DETECTION & ODD-ONE-OUT VALIDATION
// ==========================================

export function detectSetDomains(set: LernstudioSet): Set<DistractorDomain> {
  const domains = new Set<DistractorDomain>();
  if (!set || typeof set !== 'object') return domains;

  // R23 R27: NFD titles ('Mo\u0308bel') missed every umlaut domain
  // pattern, so distractors came from the wrong pool; junk-typed
  // meta fields stringified into the scan text.
  const metaText = (v: unknown): string => (typeof v === 'string' ? v : '');
  const metaParts = [
    metaText(set.title),
    metaText(set.topic),
    metaText(set.titleTranslations?.ar),
    metaText(set.titleTranslations?.de),
    metaText(set.titleTranslations?.en),
    metaText(set.topicTranslations?.ar),
    metaText(set.topicTranslations?.de),
    metaText(set.topicTranslations?.en)
  ]
    .join(' ')
    .normalize('NFC')
    .toLowerCase();

  if (/zahl|rechnen|nummer|ziffer|أرقام|ارقام|حساب|العد|عشرات|number|math/i.test(metaParts)) {
    domains.add('numbers');
  }
  if (/höflich|begrüßung|gruß|gruss|تحية|تحيات|تهذيب|آداب|اداب|تعارف|وداع|polite|greeting/i.test(metaParts)) {
    domains.add('greetings');
    domains.add('politeness');
  }
  if (/tier|حيوان|animal/i.test(metaParts)) domains.add('animals');
  if (/möbel|haus|zimmer|أثاث|منزل|غرفة|furniture/i.test(metaParts)) domains.add('furniture');
  if (/essen|trinken|lebensmittel|obst|gemüse|طعام|شراب|أكل|فواكه|food/i.test(metaParts)) domains.add('food');
  if (/farb|لون|ألوان|color/i.test(metaParts)) domains.add('colors');
  if (/schul|مدرسة|أدوات مدرسية|school/i.test(metaParts)) domains.add('school');
  if (/körper|جسم|body/i.test(metaParts)) domains.add('body');
  if (/kleidung|ملابس|clothes/i.test(metaParts)) domains.add('clothes');
  if (/verkehr|fahrzeug|مواصلات|مركبات|transport/i.test(metaParts)) domains.add('transport');
  if (/familie|عائلة|أسرة|family/i.test(metaParts)) domains.add('family');

  const items = Array.isArray(set.items) ? set.items : [];
  let numberItemCount = 0;
  let politeItemCount = 0;

  for (const item of items) {
    if (!item || !item.german) continue;
    const cleanG = stripEmoji(item.german).normalize('NFC').toLowerCase().trim();
    const cat = (typeof item.category === 'string' ? item.category : '').normalize('NFC').toLowerCase();

    if (cat.includes('number') || cat.includes('zahl')) domains.add('numbers');
    if (cat.includes('greet') || cat.includes('polite') || cat.includes('höflich')) {
      domains.add('greetings');
      domains.add('politeness');
    }
    if (cat.includes('animal') || cat.includes('tier')) domains.add('animals');
    if (cat.includes('furniture') || cat.includes('möbel')) domains.add('furniture');
    if (cat.includes('food') || cat.includes('essen')) domains.add('food');
    if (cat.includes('color') || cat.includes('farb')) domains.add('colors');
    if (cat.includes('school') || cat.includes('schul')) domains.add('school');
    if (cat.includes('body') || cat.includes('körper')) domains.add('body');
    if (cat.includes('cloth') || cat.includes('kleid')) domains.add('clothes');
    if (cat.includes('transport') || cat.includes('verkehr')) domains.add('transport');

    if (isGermanNumberWord(cleanG) || normalizeDisplayEmoji(item.emoji).isNumberBadge) {
      numberItemCount++;
    }
    if (isGreetingOrPoliteTerm(cleanG)) {
      politeItemCount++;
    }

    for (const tagged of TAGGED_DOMAIN_DISTRACTORS) {
      if (tagged.word.toLowerCase() === cleanG || tagged.word.toLowerCase().replace(/^(der|die|das)\s+/, '') === cleanG) {
        domains.add(tagged.domain);
      }
    }
  }

  if (numberItemCount >= 2 || (items.length > 0 && numberItemCount === items.length)) {
    domains.add('numbers');
  }
  if (politeItemCount >= 2 || (items.length > 0 && politeItemCount === items.length)) {
    domains.add('greetings');
    domains.add('politeness');
  }

  return domains;
}

export function isValidOddOneOut(
  question: OddOneOutQuestion,
  setOrWords: LernstudioSet | string[]
): boolean {
  if (!question || !Array.isArray(question.options) || question.options.length !== 4) return false;
  if (question.options.some((o) => !o || typeof o.text !== 'string')) return false;
  const promptDe = typeof question.promptDe === 'string' ? question.promptDe : '';

  const correctOpts = question.options.filter((o) => o.isCorrect);
  if (correctOpts.length !== 1) return false;

  const optionTextsLower = question.options.map((o) => o.text.toLowerCase().trim());
  if (new Set(optionTextsLower).size !== 4) return false;

  const correctText = correctOpts[0].text.trim();
  const correctTextLower = correctText.toLowerCase();

  const setWordsLower: string[] = Array.isArray(setOrWords)
    ? setOrWords.map((w) => stripEmoji(w).toLowerCase().trim())
    : (setOrWords.items || []).map((i) => stripEmoji(i.german).toLowerCase().trim());

  if (setWordsLower.includes(correctTextLower)) return false;

  const domains: Set<DistractorDomain> = Array.isArray(setOrWords)
    ? detectSetDomains({
        id: 'temp',
        title: '',
        topic: '',
        level: 'A1',
        difficulty: 'easy',
        createdAt: '',
        updatedAt: 0,
        items: setOrWords.map((w, idx) => ({ id: `${idx}`, german: w, arabic: '' }))
      })
    : detectSetDomains(setOrWords);

  if (domains.has('numbers')) {
    if (isGermanNumberWord(correctTextLower) || /\d/.test(correctTextLower)) {
      return false;
    }
  }

  if (domains.has('greetings') || domains.has('politeness')) {
    if (isGreetingOrPoliteTerm(correctTextLower)) {
      return false;
    }
  }

  if (promptDe.includes('Artikel')) {
    const articles = question.options.map((o) => {
      const m = o.text.trim().match(/^(der|die|das)\b/i);
      return m ? m[1].toLowerCase() : '';
    });
    if (articles.some((a) => !a)) return false;
    const correctArt = correctOpts[0].text.trim().match(/^(der|die|das)\b/i)?.[1]?.toLowerCase();
    const otherArts = question.options
      .filter((o) => !o.isCorrect)
      .map((o) => o.text.trim().match(/^(der|die|das)\b/i)?.[1]?.toLowerCase());
    if (!correctArt || otherArts.some((a) => a !== otherArts[0]) || correctArt === otherArts[0]) {
      return false;
    }
  }

  if (promptDe.includes('Pronomen')) {
    const hasPronoun = (txt: string) => /^(ich|du|er|sie|es|wir|ihr)\s+/i.test(txt.trim());
    if (hasPronoun(correctText)) return false;
    const others = question.options.filter((o) => !o.isCorrect);
    if (others.some((o) => !hasPronoun(o.text))) return false;
  }

  if (promptDe.includes('Thema')) {
    const matchedTag = TAGGED_DOMAIN_DISTRACTORS.find(
      (d) => d.word.toLowerCase() === correctTextLower
    );
    if (matchedTag && domains.has(matchedTag.domain)) {
      return false;
    }
  }

  return true;
}

// ==========================================
// 4. SENTENCE BLOCK REBUILDER
// ==========================================

export function rebuildSentence4Elements(
  germanSentence: string
): [string, string, string, string] | null {
  if (typeof germanSentence !== 'string') return null;
  const clean = germanSentence.normalize('NFC')
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '').trim().replace(/\s+/g, ' ');
  const words = clean.split(' ');
  if (words.length < 3) return null;

  if (words.length <= 4) {
    const pad = [...words];
    while (pad.length < 4) pad.push('');
    return [pad[0], pad[1], pad[2], pad[3]];
  }

  const totalWords = words.length;
  const c1Count = Math.floor(totalWords / 4);
  const c2Count = Math.floor((totalWords - c1Count) / 3);
  const c3Count = Math.floor((totalWords - c1Count - c2Count) / 2);

  const chunk1 = words.slice(0, c1Count).join(' ');
  const chunk2 = words.slice(c1Count, c1Count + c2Count).join(' ');
  const chunk3 = words.slice(c1Count + c2Count, c1Count + c2Count + c3Count).join(' ');
  const chunk4 = words.slice(c1Count + c2Count + c3Count).join(' ');

  return [chunk1, chunk2, chunk3, chunk4];
}

export function isSentence4ElementsValid(
  germanSentence: string | undefined,
  blocks: [string, string, string, string] | undefined
): boolean {
  if (typeof germanSentence !== 'string' || !germanSentence
    || !Array.isArray(blocks) || blocks.length !== 4) return false;
  // R23 R32: NFD blocks / Arabic punctuation rejected a valid
  // sentence4 split, so AI import rebuilt (re-chunked) it instead.
  const norm = (v: string) => v.normalize('NFKC')
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .toLowerCase().trim().replace(/[.?!,;:؟،؛]/g, '').replace(/\s+/g, ' ').trim();
  return norm(germanSentence) === norm(blocks.map((b) => String(b ?? '')).join(' '));
}

// ==========================================
// 5. MISSING LETTERS GENERATOR
// ==========================================

export function createMissingLetterWord(word: string, randomFn: () => number): { gappedWord: string; answer: string } {
  const cleanWord = stripEmoji(word).trim();
  if (!cleanWord) return { gappedWord: word, answer: word };

  const parts = cleanWord.split(' ');
  if (parts.length > 1) {
    // Review23 R22: phrases are not missing-letter material (every
    // other surface rejects them) — the old generator masked a
    // consonant in EVERY word ('gu_en Mor_en'). Only article+noun
    // keeps its article and masks the noun; anything else gets no
    // gap, so the worksheet exercise skips the item.
    if (
      parts.length === 2 &&
      ['der', 'die', 'das'].includes(parts[0].toLowerCase())
    ) {
      return {
        gappedWord: `${parts[0].toLowerCase()} ${createSingleWordGap(parts[1], randomFn, true)}`,
        answer: cleanWord
      };
    }
    return { gappedWord: cleanWord, answer: cleanWord };
  }

  return { gappedWord: createSingleWordGap(cleanWord, randomFn, true), answer: cleanWord };
}

function createSingleWordGap(word: string, randomFn: () => number, forceAtLeastOne: boolean = false): string {
  if (word.length <= 1) return word;
  if (word.length <= 3 && !forceAtLeastOne) return word;

  // R22: exactly ONE missing letter (the stored-mask rule everywhere
  // else); long words got two gaps here.
  const numGaps = 1;

  // Team7: internal CONSONANTS only (Abdo's missing-letter rule — a
  // masked vowel or last letter, 'H_nd'/'Hun_', breaks pronounceability
  // and the game adapter rejects the same mask).
  const eligibleIndices: number[] = [];
  for (let i = 1; i < word.length - 1; i++) {
    const char = word[i];
    if (/[bcdfghjklmnpqrstvwxyzß]/i.test(char)) {
      eligibleIndices.push(i);
    }
  }

  if (eligibleIndices.length === 0) return word;

  const shuffledIndices = seededShuffle(eligibleIndices, randomFn);
  const gapIndices = new Set(shuffledIndices.slice(0, Math.min(numGaps, shuffledIndices.length)));

  let result = '';
  for (let i = 0; i < word.length; i++) {
    if (gapIndices.has(i)) {
      result += '_';
    } else {
      result += word[i];
    }
  }
  return result;
}

// ==========================================
// 6. BLOCK PAGINATION ENGINE
// ==========================================

export interface WorksheetBlock {
  id: string;
  type: 'header' | 'ex_title' | 'question' | 'pic_row' | 'vocab_table' | 'teacher_key' | 'vocab_row';
  exerciseId?: string;
  height: number;
  html: string;
}

export function paginateBlocks(
  blocks: WorksheetBlock[],
  pageContentHeight: number = DEFAULT_PAGE_CONTENT_HEIGHT_PX,
  runningHeaderHeight: number = RUNNING_HEADER_HEIGHT_PX
): WorksheetBlock[][] {
  if (!Array.isArray(blocks)) return [];
  // R23 R9: NaN/negative heights poisoned currentHeight and split
  // every following block onto its own page.
  blocks = blocks.filter((b) => b && typeof b === 'object').map((b) => ({
    ...b,
    height: Number.isFinite(b.height) ? Math.max(0, b.height) : 0,
  }));
  if (!Number.isFinite(pageContentHeight) || pageContentHeight <= 0) {
    pageContentHeight = DEFAULT_PAGE_CONTENT_HEIGHT_PX;
  }
  if (!Number.isFinite(runningHeaderHeight) || runningHeaderHeight < 0) {
    runningHeaderHeight = RUNNING_HEADER_HEIGHT_PX;
  }
  const pages: WorksheetBlock[][] = [];
  let currentPage: WorksheetBlock[] = [];
  let currentHeight = 0;

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const isFirstPage = pages.length === 0;
    const availableHeight = isFirstPage
      ? pageContentHeight
      : pageContentHeight - runningHeaderHeight;

    // Rule 4: Vocabulary table always starts on a new page when transitioning from exercises
    const prevBlock = currentPage[currentPage.length - 1];
    if (
      block.type === 'vocab_table' &&
      currentPage.length > 0 &&
      prevBlock?.type !== 'vocab_table'
    ) {
      pages.push(currentPage);
      currentPage = [block];
      currentHeight = block.height;
      continue;
    }

    // Rule 2 & Whole-Exercise Cohesion:
    if (block.type === 'ex_title') {
      const nextBlock = blocks[i + 1];
      const nextHeight =
        nextBlock && (nextBlock.type === 'question' || nextBlock.type === 'pic_row')
          ? nextBlock.height
          : 0;
      const minRequiredForStart = block.height + nextHeight;

      let totalExerciseHeight = block.height;
      if (block.exerciseId) {
        for (let j = i + 1; j < blocks.length; j++) {
          if (blocks[j].exerciseId === block.exerciseId) {
            totalExerciseHeight += blocks[j].height;
          } else {
            break;
          }
        }
      }

      const pageHasExercisesAlready = currentPage.some((b) => b.type !== 'header');
      const nextPageCap = pageContentHeight - runningHeaderHeight;

      if (currentHeight + minRequiredForStart > availableHeight && currentPage.length > 0) {
        if (pageHasExercisesAlready || minRequiredForStart <= nextPageCap) {
          pages.push(currentPage);
          currentPage = [block];
          currentHeight = block.height;
          continue;
        }
      }

      if (
        pageHasExercisesAlready &&
        currentHeight + totalExerciseHeight > availableHeight &&
        totalExerciseHeight <= nextPageCap
      ) {
        pages.push(currentPage);
        currentPage = [block];
        currentHeight = block.height;
        continue;
      }
    }

    if (currentHeight + block.height <= availableHeight || currentPage.length === 0) {
      currentPage.push(block);
      currentHeight += block.height;
    } else {
      pages.push(currentPage);
      currentPage = [block];
      currentHeight = block.height;
    }
  }

  if (currentPage.length > 0) {
    pages.push(currentPage);
  }

  return pages;
}

// ==========================================
// 7. WORKSHEET DATA STRUCTURES & BUILDER
// ==========================================

export interface MatchingQuestionItem {
  number: number;
  german: string;
  correctLetter: string;
}

export interface MatchingChoiceItem {
  letter: string;
  arabic: string;
}

export interface MissingLetterQuestion {
  number: number;
  gappedWord: string;
  arabicHint: string;
  fullWord: string;
}

export interface OddOneOutQuestion {
  number: number;
  promptDe: string;
  promptAr: string;
  hint?: string;
  options: { letter: string; text: string; isCorrect: boolean }[];
  correctLetter: string;
  correctText: string;
}

export interface GrammarQuestion {
  number: number;
  promptDe: string;
  promptAr: string;
  writingPrompt: string;
  correctAnswer: string;
}

export interface PictureQuestion {
  number: number;
  imageUrl?: string;
  emoji?: string;
  numeralBadge?: string;
  correctWord: string;
  arabicHint?: string;
}

export interface SentenceOrderQuestion {
  number: number;
  arabicHint: string;
  shuffledChips: string[];
  correctSentence: string;
}

export interface WorksheetData {
  buildId: string;
  title: string;
  titleArabic: string;
  level: string;
  grade: string;
  topic: string;
  schoolName: string;
  teacherName: string;
  dateStr: string;
  isTeacherKey: boolean;
  isNounSet: boolean;
  isNumberSet: boolean;
  setDomains: DistractorDomain[];
  matching?: {
    questions: MatchingQuestionItem[];
    choices: MatchingChoiceItem[];
  };
  missingLetters?: MissingLetterQuestion[];
  oddOneOut?: OddOneOutQuestion[];
  grammar?: GrammarQuestion[];
  pictures?: {
    instrDe: string;
    instrAr: string;
    items: PictureQuestion[];
    wordBank?: string[];
    isNounSet: boolean;
    isNumberSet: boolean;
  };
  sentenceOrder?: SentenceOrderQuestion[];
  grammarGuide?: {
    lessonTitleDe: string;
    lessonTitleAr: string;
    explanationDe?: string;
    explanationAr?: string;
    rules: {
      titleDe: string;
      titleAr: string;
      explanationDe: string;
      explanationAr: string;
      pattern?: string;
      table?: { headers: string[]; rows: string[][] };
    }[];
    examples: {
      german: string;
      arabic: string;
      noteAr?: string;
    }[];
  };
  grammarLessonExercises?: {
    number: number;
    type: string;
    promptDe: string;
    promptAr: string;
    options?: string[];
    wordBank?: string[];
    correctAnswer: string;
    explanationDe?: string;
    explanationAr?: string;
  }[];
  vocabularyTable?: {
    showArticles: boolean;
    showPlural: boolean;
    items: {
      german: string;
      article?: string;
      plural?: string;
      exampleGerman?: string;
      arabic: string;
      emoji?: string;
      isNumberBadge?: boolean;
    }[];
  };
}

export function buildWorksheetData(
  set: LernstudioSet,
  options: WorksheetOptions = {}
): WorksheetData {
  const isTeacherKey = wsOptFlag(options.includeAnswerKey) === true;
  const variant = options.variant && options.variant >= 1 ? options.variant : 1;
  const questionsLimit =
    options.questionsPerExercise && options.questionsPerExercise >= 3
      ? options.questionsPerExercise
      : 8;

  const randomFn = createSeededRandom(`${set.id}_v${variant}`);

  const cleanTitle = stripCopySuffix(set.title || set.topic || 'Arbeitsblatt');
  const cleanTopic = stripCopySuffix(set.topic || set.title || 'Deutsch');

  const rawSchool = (options.schoolName || '').trim();
  // Review21: branding always shows — fall back to the set's own
  // creator name when the caller passes none / the field was cleared.
  const rawTeacher =
    (options.teacherName || '').trim() ||
    String((set as any).createdByTeacherName || '').trim();
  const validTeacher = rawTeacher && !/^\d+$/.test(rawTeacher) ? rawTeacher : '';

  // Review21: the teacher name used to become the school line and
  // then be blanked as a duplicate — the Lehrer/in branding line
  // vanished. School defaults to Glück Lernstudio, teacher shows too.
  const safeSchool = rawSchool || 'Glück Lernstudio';
  // Team34: branding always shows — no teacher name (or the school name
  // typed into the teacher field) used to blank the Lehrer/in line on
  // the printed worksheet. Fall back to the brand name instead.
  const safeTeacher =
    validTeacher && validTeacher !== safeSchool && !isGenericTeacherName(validTeacher)
      ? validTeacher
      : TEACHER_BRAND_NAME;

  let safeGrade = options.gradeName || set.grade || '';
  if (!safeGrade || /جريد/i.test(safeGrade)) {
    safeGrade = '____________';
  }

  // Review21: English-only items are saveable everywhere else; the
  // worksheet silently dropped them (empty sheet for such a set).
  const validItems: LernstudioItem[] = ((set.items || []) as LernstudioItem[])
    .filter(
      (item: any) =>
        item &&
        typeof item === 'object' &&
        // R23 R35: tombstoned items printed on the worksheet.
        !wsItemGone(item) &&
        String(item.german || '').trim() &&
        // CrossC: whitespace-only arabic counted as a meaning and
        // printed blank instead of falling back to english.
        (String(item.arabic || '').trim() || String(item.english || '').trim())
    )
    .map((item: any) =>
      String(item.arabic || '').trim() ? item : { ...item, arabic: item.english }
    );
  const setDomainsSet = detectSetDomains(set);
  const isNumberSet = setDomainsSet.has('numbers');
  const isNounSet = !isNumberSet && validItems.filter((i: any) => detectWordType(i) === 'noun').length >= 3;

  const result: WorksheetData = {
    buildId: WORKSHEET_BUILD_ID,
    title: cleanTitle,
    titleArabic: stripCopySuffix(
      set.titleTranslations?.ar ||
        set.topicTranslations?.ar ||
        set.grammarContent?.lessonTitleAr ||
        'ورقة عمل تعليمية'
    ),
    // Review21: legacy B1+ sets print the A2 cap, not B1, on a
    // kids' worksheet badge.
    // CrossC: parse the CEFR prefix like clampLernstudioLevel — a
    // sub-level set (A2.1/B1.1) or lowercase level demoted to A1.
    level: (() => {
      // R23 R38: fullwidth/Arabic-digit level ('Ａ２'/'A٢') demoted to A1.
      const m = String(set.level || '').normalize('NFKC')
        .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
        .trim().toUpperCase().match(/([ABC])[\s_-]*([12])(?:\.[12])?\b/);
      return m && !(m[1] === 'A' && m[2] === '1') ? 'A2' : 'A1';
    })(),
    grade: safeGrade,
    topic: cleanTopic,
    schoolName: safeSchool,
    teacherName: safeTeacher,
    dateStr: options.dateStr || new Date().toLocaleDateString('de-DE'),
    isTeacherKey,
    isNounSet,
    isNumberSet,
    setDomains: Array.from(setDomainsSet)
  };

  const setWordsList = validItems.map((i) => stripEmoji(i.german).trim());
  const setWordsLowerSet = new Set(setWordsList.map((w) => w.toLowerCase()));

  // -------------------------------------------------------------
  // EXERCISE 1: MATCHING (توصيل) - No duplicates
  // -------------------------------------------------------------
  if (wsOptFlag(options.includeMatching) !== false && validItems.length >= 3) {
    const uniqueByGerman: LernstudioItem[] = [];
    const seenG = new Set<string>();
    for (const item of seededShuffle(validItems, randomFn)) {
      const key = stripEmoji(item.german).toLowerCase().trim();
      if (!seenG.has(key)) {
        seenG.add(key);
        uniqueByGerman.push(item);
      }
    }
    // Team7: two items sharing one Arabic meaning ('حيوان' for Hund and
    // Katze) printed the same choice twice and the answer key pointed
    // both questions at the FIRST letter. One meaning = one question.
    const uniqueByMeaning: LernstudioItem[] = [];
    const seenMeaning = new Set<string>();
    for (const item of uniqueByGerman) {
      const meaningKey = normalizeArabicHint(item.arabic).trim().toLowerCase();
      if (!meaningKey || seenMeaning.has(meaningKey)) continue;
      seenMeaning.add(meaningKey);
      uniqueByMeaning.push(item);
    }
    const selected = uniqueByMeaning.slice(0, questionsLimit);
    const shuffledArabic = seededShuffle(
      selected.map((it, sourceIdx) => ({
        id: it.id,
        sourceIdx,
        arabic: normalizeArabicHint(it.arabic)
      })),
      randomFn
    );

    const letterCodes = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const choices: MatchingChoiceItem[] = shuffledArabic.map((item, idx) => ({
      letter: letterCodes[idx] || `${idx + 1}`,
      arabic: item.arabic
    }));

    const questions: MatchingQuestionItem[] = selected.map((item, idx) => {
      const art = item.german.match(/^(der|die|das)\b/i)?.[1]?.toLowerCase() || item.article;
      const cleanG = stripEmoji(item.german).trim();
      const displayGerman =
        art && !cleanG.toLowerCase().startsWith(art) ? `${art} ${cleanG}` : cleanG;

      const matchedChoice = choices[shuffledArabic.findIndex((c) => c.sourceIdx === idx)];
      return {
        number: idx + 1,
        german: displayGerman,
        correctLetter: matchedChoice ? matchedChoice.letter : 'A'
      };
    });

    if (questions.length >= 3) {
      result.matching = { questions, choices };
    }
  }

  // -------------------------------------------------------------
  // EXERCISE 2: MISSING LETTERS (حروف ناقصة) - No duplicates
  // -------------------------------------------------------------
  if (wsOptFlag(options.includeMissingLetters) !== false && validItems.length >= 3) {
    const uniqueByGerman: LernstudioItem[] = [];
    const seenG = new Set<string>();
    for (const item of seededShuffle(validItems, randomFn)) {
      const key = stripEmoji(item.german).toLowerCase().trim();
      if (!seenG.has(key)) {
        seenG.add(key);
        uniqueByGerman.push(item);
      }
    }
    const selected = uniqueByGerman.slice(0, questionsLimit);
    const questions: MissingLetterQuestion[] = [];
    for (const item of selected) {
      let promptStr = item.missingLetterWord;
      const fullWord = stripEmoji(item.german).trim();
      // Team7: a stored mask hiding a vowel / first / last letter (most
      // legacy batch masks) must not print — regenerate a consonant
      // mask, and skip the item when no internal consonant exists
      // instead of printing the whole word as its own question.
      const mainWord = fullWord.replace(/^(der|die|das)\s+/i, '');
      const storedMain = String(promptStr || '').replace(/^(der|die|das)\s+/i, '');
      const blankAt = storedMain.indexOf('_');
      const storedArticle = String(promptStr || '').trim().match(/^(der|die|das)\s+/i)?.[1].toLowerCase();
      const realArticle = fullWord.match(/^(der|die|das)\s+/i)?.[1].toLowerCase();
      const storedValid =
        // R22: a phrase mask, or a mask printed with the WRONG
        // article ('die Hu_d' for der Hund), taught the wrong word.
        !/\s/.test(mainWord) &&
        (!storedArticle || storedArticle === realArticle) &&
        storedMain.length === mainWord.length &&
        blankAt > 0 &&
        blankAt < mainWord.length - 1 &&
        (storedMain.match(/_/g) || []).length === 1 &&
        /[bcdfghjklmnpqrstvwxyzß]/i.test(mainWord[blankAt] || '') &&
        storedMain.split('').every((ch, i) => ch === '_' || ch.toLowerCase() === mainWord[i]?.toLowerCase());
      if (!storedValid) {
        promptStr = createMissingLetterWord(fullWord, randomFn).gappedWord;
      }
      if (!promptStr || !promptStr.includes('_') || promptStr === fullWord) continue;
      questions.push({
        number: questions.length + 1,
        gappedWord: promptStr,
        arabicHint: normalizeArabicHint(item.arabic),
        fullWord
      });
    }

    if (questions.length >= 3) {
      result.missingLetters = questions;
    }
  }

  // -------------------------------------------------------------
  // EXERCISE 3: ODD ONE OUT (Strict Domain & Grammar Filtering)
  // -------------------------------------------------------------
  if (wsOptFlag(options.includeOddOneOut) !== false && validItems.length >= 3) {
    const questions: OddOneOutQuestion[] = [];
    const setNouns = validItems.filter((i) => detectWordType(i) === 'noun');
    const setVerbs = validItems.filter((i) => detectWordType(i) === 'verb');

    // Case A: NOUN SET (Article rule)
    if (setNouns.length >= 3 && !isNumberSet) {
      const getArt = (n: LernstudioItem): 'der' | 'die' | 'das' | undefined => {
        // Team7: the printed article wins over a contradicting field,
        // same as the sorting game.
        const m = stripEmoji(n.german).match(/^(der|die|das)\b/i);
        if (m) return m[1].toLowerCase() as 'der' | 'die' | 'das';
        return n.article === 'der' || n.article === 'die' || n.article === 'das' ? n.article : undefined;
      };
      const formatNoun = (n: LernstudioItem): string => {
        const art = getArt(n) || 'der';
        const clean = stripEmoji(n.german).replace(/^(der|die|das)\s+/i, '').trim();
        return `${art} ${clean}`;
      };

      const derNouns = setNouns.filter((n) => getArt(n) === 'der').map(formatNoun);
      const dieNouns = setNouns.filter((n) => getArt(n) === 'die').map(formatNoun);
      const dasNouns = setNouns.filter((n) => getArt(n) === 'das').map(formatNoun);

      const pools = [
        {
          art: 'der' as const,
          items: derNouns,
          fallbacks: FALLBACK_NOUN_DISTRACTORS.filter((f) => f.article === 'der').map((f) => f.german)
        },
        {
          art: 'die' as const,
          items: dieNouns,
          fallbacks: FALLBACK_NOUN_DISTRACTORS.filter((f) => f.article === 'die').map((f) => f.german)
        },
        {
          art: 'das' as const,
          items: dasNouns,
          fallbacks: FALLBACK_NOUN_DISTRACTORS.filter((f) => f.article === 'das').map((f) => f.german)
        }
      ];

      const usedCorrectWords = new Set<string>();

      for (let i = 0; i < Math.min(questionsLimit, 12); i++) {
        const targetPoolIdx = i % 3;
        const mainPool = pools[targetPoolIdx];
        const diffPool = pools[(targetPoolIdx + 1) % 3];

        const uniqueSame = Array.from(new Set([...mainPool.items, ...mainPool.fallbacks]));
        const uniqueDiff = Array.from(new Set(diffPool.fallbacks)).filter(
          (x) =>
            !uniqueSame.includes(x) &&
            !setWordsLowerSet.has(x.toLowerCase()) &&
            !setWordsLowerSet.has(x.replace(/^(der|die|das)\s+/i, '').toLowerCase()) &&
            !usedCorrectWords.has(x.toLowerCase())
        );

        if (uniqueSame.length >= 3 && uniqueDiff.length >= 1) {
          const same3 = seededShuffle(uniqueSame, randomFn).slice(0, 3);
          const odd1 = seededShuffle(uniqueDiff, randomFn)[0];

          const optsRaw = [
            ...same3.map((text) => ({ text, isCorrect: false })),
            { text: odd1, isCorrect: true }
          ];
          const shuffledOpts = seededShuffle(optsRaw, randomFn);
          const letterCodes = ['A', 'B', 'C', 'D'];

          const formattedOpts = shuffledOpts.map((opt, idx) => ({
            letter: letterCodes[idx],
            text: opt.text,
            isCorrect: opt.isCorrect
          }));

          const correctOpt = formattedOpts.find((o) => o.isCorrect)!;

          const qObj: OddOneOutQuestion = {
            number: questions.length + 1,
            promptDe: 'Welches Nomen hat einen anderen Artikel?',
            promptAr: 'أي اسم له أرتيكل مختلف؟',
            options: formattedOpts,
            correctLetter: correctOpt.letter,
            correctText: correctOpt.text
          };

          if (isValidOddOneOut(qObj, set)) {
            usedCorrectWords.add(odd1.toLowerCase());
            questions.push(qObj);
          }
        }
      }
    }

    // Case B: VERB SET (Pronoun rule)
    if (questions.length === 0 && setVerbs.length >= 3 && !isNumberSet) {
      const setVerbInfs = setVerbs.map((v) => stripEmoji(v.german).toLowerCase().trim());
      const verbsToUse = Array.from(new Set(setVerbInfs));

      const outsideVerbs = FALLBACK_VERB_DISTRACTORS.map((f) => f.infinitive).filter(
        (inf) => !setVerbInfs.includes(inf.toLowerCase())
      );

      const usedCorrectVerbs = new Set<string>();

      for (let i = 0; i < Math.min(questionsLimit, outsideVerbs.length); i++) {
        const availableOutside = outsideVerbs.filter((v) => !usedCorrectVerbs.has(v.toLowerCase()));
        if (verbsToUse.length >= 3 && availableOutside.length >= 1) {
          const selected3Verbs = seededShuffle(verbsToUse, randomFn).slice(0, 3);
          const odd1Infinitive = seededShuffle(availableOutside, randomFn)[0];

          const conj1 = conjugateGermanVerb(selected3Verbs[0] as string);
          const conj2 = conjugateGermanVerb(selected3Verbs[1] as string);
          const conj3 = conjugateGermanVerb(selected3Verbs[2] as string);

          if (conj1 && conj2 && conj3) {
            const pronounForms = [
              `ich ${conj1.ich}`,
              `du ${conj2.du}`,
              `er ${conj3.er_sie_es}`
            ];
            const odd1 = odd1Infinitive.toLowerCase();

            const optsRaw = [
              ...pronounForms.map((text) => ({ text, isCorrect: false })),
              { text: odd1, isCorrect: true }
            ];
            const shuffledOpts = seededShuffle(optsRaw, randomFn);
            const letterCodes = ['A', 'B', 'C', 'D'];

            const formattedOpts = shuffledOpts.map((opt, idx) => ({
              letter: letterCodes[idx],
              text: opt.text,
              isCorrect: opt.isCorrect
            }));

            const correctOpt = formattedOpts.find((o) => o.isCorrect)!;

            const qObj: OddOneOutQuestion = {
              number: questions.length + 1,
              promptDe: 'Welche Form hat kein Pronomen?',
              promptAr: 'أي كلمة ليست متصرفة مع ضمير؟',
              options: formattedOpts,
              correctLetter: correctOpt.letter,
              correctText: correctOpt.text
            };

            if (isValidOddOneOut(qObj, set)) {
              usedCorrectVerbs.add(odd1);
              questions.push(qObj);
            }
          }
        }
      }
    }

    // Case C: TOPIC / DOMAIN RULE
    if (questions.length === 0) {
      const uniqueSetWords = Array.from(new Set(setWordsList));

      const unrelatedCandidates = TAGGED_DOMAIN_DISTRACTORS.filter((cand) => {
        if (setDomainsSet.has(cand.domain)) return false;
        const wLower = cand.word.toLowerCase();
        if (setWordsLowerSet.has(wLower)) return false;
        if (setDomainsSet.has('numbers') && (isGermanNumberWord(wLower) || /\d/.test(wLower))) {
          return false;
        }
        if (
          (setDomainsSet.has('greetings') || setDomainsSet.has('politeness')) &&
          isGreetingOrPoliteTerm(wLower)
        ) {
          return false;
        }
        return true;
      }).map((c) => c.word);

      const shuffledOutside = seededShuffle(unrelatedCandidates, randomFn);
      const maxQuestions = Math.min(questionsLimit, shuffledOutside.length);

      if (uniqueSetWords.length >= 3) {
        for (let i = 0; i < maxQuestions; i++) {
          const same3 = seededShuffle(uniqueSetWords, randomFn).slice(0, 3);
          const odd1 = shuffledOutside[i];

          if (same3.length === 3 && odd1) {
            const optsRaw = [
              ...same3.map((text) => ({ text, isCorrect: false })),
              { text: odd1, isCorrect: true }
            ];
            const shuffledOpts = seededShuffle(optsRaw, randomFn);
            const letterCodes = ['A', 'B', 'C', 'D'];

            const formattedOpts: { letter: string; text: string; isCorrect: boolean; }[] = shuffledOpts.map((opt, idx) => ({
              letter: letterCodes[idx] || 'A',
              text: opt.text as string,
              isCorrect: opt.isCorrect
            }));

            const correctOpt = formattedOpts.find((o) => o.isCorrect)!;

            const qObj: OddOneOutQuestion = {
              number: questions.length + 1,
              promptDe: 'Welches Wort passt nicht zum Thema?',
              promptAr: 'أي كلمة لا تنتمي للموضوع؟',
              options: formattedOpts,
              correctLetter: correctOpt.letter,
              correctText: correctOpt.text
            };

            if (isValidOddOneOut(qObj, set)) {
              questions.push(qObj);
            }
          }
        }
      }
    }

    if (questions.length >= 3) {
      result.oddOneOut = questions.slice(0, questionsLimit);
    }
  }

  // -------------------------------------------------------------
  // EXERCISE 4: GRAMMAR (قواعد)
  // -------------------------------------------------------------
  if (wsOptFlag(options.includeGrammar) !== false && validItems.length >= 3 && !isNumberSet) {
    const grammarQuestions: GrammarQuestion[] = [];
    const verbsInSet = validItems.filter((i) => detectWordType(i) === 'verb');
    const nounsInSet = validItems.filter((i) => detectWordType(i) === 'noun');

    if (verbsInSet.length >= 3) {
      const selectedVerbs = seededShuffle(verbsInSet, randomFn).slice(0, questionsLimit);
      selectedVerbs.forEach((item, idx) => {
        const conj = conjugateGermanVerb(item.german);
        if (conj) {
          grammarQuestions.push({
            number: idx + 1,
            promptDe: `Konjugiere das Verb: (${stripEmoji(item.german)})`,
            promptAr: `صرف الفعل في المضارع: (${normalizeArabicHint(item.arabic)})`,
            writingPrompt: `ich _____, du _____, er/sie/es _____`,
            correctAnswer: `ich ${conj.ich}, du ${conj.du}, er/sie/es ${conj.er_sie_es}`
          });
        }
      });
    } else if (nounsInSet.length >= 3) {
      const nounsWithPlural = nounsInSet.filter(
        (n) => n.plural && n.plural.trim() && n.plural.trim() !== '-'
      );
      if (nounsWithPlural.length >= 4) {
        const selected = seededShuffle(nounsWithPlural, randomFn).slice(0, questionsLimit);
        selected.forEach((item, idx) => {
          const art =
            item.german.match(/^(der|die|das)\b/i)?.[1]?.toLowerCase() || item.article;
          // Team7: never invent 'der' for a noun whose article is unknown.
          if (!art) return;
          const cleanG = stripEmoji(item.german).replace(/^(der|die|das)\s+/i, '').trim();
          grammarQuestions.push({
            number: grammarQuestions.length + 1,
            promptDe: `Bilde die Pluralform:`,
            promptAr: `اكتب صيغة الجمع للاسم:`,
            writingPrompt: `${art} ${cleanG}  →  ____________________`,
            correctAnswer: item.plural || `die ${cleanG}n`
          });
        });
      } else {
        const selected = seededShuffle(nounsInSet, randomFn).slice(0, questionsLimit);
        selected.forEach((item, idx) => {
          const art =
            item.german.match(/^(der|die|das)\b/i)?.[1]?.toLowerCase() || item.article;
          if (!art) return;
          const cleanG = stripEmoji(item.german).replace(/^(der|die|das)\s+/i, '').trim();
          grammarQuestions.push({
            number: grammarQuestions.length + 1,
            promptDe: `Ergänze den Artikel (der / die / das):`,
            promptAr: `أكمل الأرتيكل المناسب (der / die / das):`,
            writingPrompt: `_____ ${cleanG}  (${normalizeArabicHint(item.arabic)})`,
            correctAnswer: `${art} ${cleanG}`
          });
        });
      }
    }

    if (grammarQuestions.length >= 3) {
      result.grammar = grammarQuestions.slice(0, questionsLimit);
    }
  }

  // -------------------------------------------------------------
  // EXERCISE 5: PICTURES / NUMERAL WORDS
  // -------------------------------------------------------------
  if (wsOptFlag(options.includePictures) !== false && validItems.length >= 3) {
    const picEligible = validItems.filter((i) => {
      if (i.imageUrl && isSafeWorksheetImageUrl(i.imageUrl)) return true;
      if (i.emoji && i.emoji.trim()) return true;
      if (isNumberSet && extractNumeralForItem(i)) return true;
      return false;
    });

    if (picEligible.length >= 3) {
      const selected = seededShuffle(picEligible, randomFn).slice(0, Math.min(questionsLimit, 8));
      const items: PictureQuestion[] = selected.map((item, idx) => {
        const art = item.german.match(/^(der|die|das)\b/i)?.[1]?.toLowerCase() || item.article;
        const cleanG = stripEmoji(item.german).trim();
        const correctWord =
          art && !cleanG.toLowerCase().startsWith(art) ? `${art} ${cleanG}` : cleanG;

        const normEmoji = normalizeDisplayEmoji(item.emoji);
        const numeralBadge = isNumberSet
          ? extractNumeralForItem(item) || (normEmoji.isNumberBadge ? normEmoji.text : undefined)
          : normEmoji.isNumberBadge
          ? normEmoji.text
          : undefined;

        return {
          number: idx + 1,
          imageUrl:
            item.imageUrl && isSafeWorksheetImageUrl(item.imageUrl) ? item.imageUrl : undefined,
          emoji: numeralBadge ? undefined : normEmoji.text || undefined,
          numeralBadge,
          correctWord,
          arabicHint: undefined
        };
      });

      const wordBank = seededShuffle(
        items.map((it) => it.correctWord),
        randomFn
      );

      const instrDe = isNumberSet
        ? 'Schreibe die Zahl als Wort.'
        : isNounSet
        ? 'Schreibe das passende Wort unter das Bild.'
        : 'Wähle das passende Wort aus der Wörterbox und schreibe es unter das Symbol.';

      const instrAr = isNumberSet
        ? 'اكتب الرقم بالحروف (بالألمانية):'
        : isNounSet
        ? 'اكتب الكلمة المناسبة تحت كل صورة:'
        : 'اختر الكلمة المناسبة من الصندوق واكتبها تحت كل رمز:';

      result.pictures = {
        instrDe,
        instrAr,
        items,
        wordBank: isNounSet ? undefined : wordBank,
        isNounSet,
        isNumberSet
      };
    }
  }

  // -------------------------------------------------------------
  // EXERCISE 6: SENTENCE ORDER
  // -------------------------------------------------------------
  if (wsOptFlag(options.includeSentenceBuilder) !== false && validItems.length >= 3) {
    const sentenceItems = validItems.filter(
      (i) => i.exampleSentenceGerman && i.exampleSentenceArabic
    );

    if (sentenceItems.length >= 3) {
      const selected = seededShuffle(sentenceItems, randomFn).slice(0, Math.min(questionsLimit, 8));
      const questions: SentenceOrderQuestion[] = [];

      selected.forEach((item) => {
        const exGerman = item.exampleSentenceGerman!.trim();
        const exArabic = item.exampleSentenceArabic!.trim();

        let blocks: [string, string, string, string] | null = null;
        if (isSentence4ElementsValid(exGerman, item.sentence4Elements)) {
          blocks = item.sentence4Elements!;
        } else {
          blocks = rebuildSentence4Elements(exGerman);
        }

        if (blocks && blocks.filter(Boolean).length >= 3) {
          const cleanBlocks = blocks.filter(Boolean);
          let shuffled = seededShuffle(cleanBlocks, randomFn);
          if (shuffled.join(' ') === cleanBlocks.join(' ') && cleanBlocks.length > 1) {
            shuffled = [cleanBlocks[1], cleanBlocks[0], ...cleanBlocks.slice(2)];
          }

          questions.push({
            number: questions.length + 1,
            arabicHint: normalizeArabicHint(exArabic),
            shuffledChips: shuffled,
            correctSentence: exGerman
          });
        }
      });

      if (questions.length >= 3) {
        result.sentenceOrder = questions;
      }
    }
  }

  // -------------------------------------------------------------
  // LAST PAGE: VOCABULARY TABLE (جدول المفردات والمعاني)
  // -------------------------------------------------------------
  if (wsOptFlag(options.includeVocabularyTable) !== false && validItems.length > 0) {
    const showPlural = validItems.some(
      (i) => i.plural && i.plural.trim() && i.plural.trim() !== '-'
    );
    const showArticles = validItems.some(
      (i) => i.article || /^(der|die|das)\b/i.test(i.german)
    );

    const tableItems = validItems.map((i) => {
      const normE = normalizeDisplayEmoji(i.emoji);
      const numForItem = isNumberSet ? extractNumeralForItem(i) : undefined;
      return {
        german: stripEmoji(i.german).trim(),
        article: i.article,
        plural: i.plural && i.plural.trim() !== '-' ? i.plural.trim() : undefined,
        exampleGerman: i.exampleSentenceGerman ? i.exampleSentenceGerman.trim() : undefined,
        arabic: normalizeArabicHint(i.arabic),
        emoji: numForItem || normE.text || undefined,
        isNumberBadge: Boolean(numForItem || normE.isNumberBadge)
      };
    });

    result.vocabularyTable = {
      showArticles,
      showPlural,
      items: tableItems
    };
  }

  // -------------------------------------------------------------
  // UNIFIED GRAMMAR LESSON GUIDE & EXERCISES (for grammar & mixed sets)
  // -------------------------------------------------------------
  if (hasGrammarContent(set) && set.grammarContent) {
    const gc = set.grammarContent;
    result.grammarGuide = {
      lessonTitleDe: gc.lessonTitleDe || cleanTitle,
      lessonTitleAr: gc.lessonTitleAr || result.titleArabic,
      explanationDe: gc.explanationDe || undefined,
      explanationAr: gc.explanationAr || undefined,
      rules: (gc.rules || []).map((r) => ({
        titleDe: r.titleDe || r.title || r.titleAr || 'Regel',
        titleAr: r.titleAr || r.title || r.titleDe || 'قاعدة',
        explanationDe: r.summaryDe || '',
        explanationAr: r.summaryAr || '',
        pattern: r.pattern || undefined,
        table: r.table && Array.isArray(r.table.headers) && r.table.headers.length > 0 ? r.table : undefined
      })),
      examples: (gc.examples || []).map((ex) => ({
        german: ex.german,
        arabic: ex.arabic,
        noteAr: ex.noteAr || ex.noteDe || undefined
      }))
    };

    const lessonExercises = getGrammarLessonExercises(set);
    if (lessonExercises.length > 0) {
      const selectedExercises = lessonExercises.slice(0, Math.max(questionsLimit, 10));
      // R15-14: stored options put the correct answer first; shuffle per
      // exercise + worksheet variant so position varies (answer key is
      // value-based and stays correct).
      result.grammarLessonExercises = selectedExercises.map((rawEx, idx) => {
        const ex = shuffleGrammarExerciseForDisplay(rawEx, `${set.id}_v${variant}`);
        return {
        number: idx + 1,
        type: ex.type,
        promptDe: ex.question,
        promptAr: ex.prompt || '',
        options: Array.isArray(ex.options) && ex.options.length > 0 ? ex.options : undefined,
        wordBank: Array.isArray(ex.tokens) && ex.tokens.length > 0 ? ex.tokens : undefined,
        correctAnswer: ex.correctAnswer,
        explanationDe: ex.explanationDe || undefined,
        explanationAr: ex.explanationAr || undefined
        };
      });
    }
  }

  return result;
}

// ==========================================
// 8. SHARED STYLES & ATOMIC BLOCK BUILDER (CLEAN BOX-FREE DESIGN)
// ==========================================

export function getWorksheetCss(): string {
  return `
    @page {
      size: A4 portrait;
      margin: 0;
    }

    .ws-root, .ws-root * {
      box-sizing: border-box !important;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    .ws-root {
      font-family: system-ui, -apple-system, 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif !important;
      background: #ffffff !important;
      color: #111827 !important;
      font-size: 13px !important;
      line-height: 1.45 !important;
      width: 794px !important;
      direction: ltr !important;
      text-align: left !important;
      margin: 0 !important;
      padding: 0 !important;
    }

    .page {
      width: 794px !important;
      height: 1123px !important;
      max-height: 1123px !important;
      padding: 28px 36px 52px 36px !important;
      margin: 0 !important;
      background: #ffffff !important;
      position: relative !important;
      box-sizing: border-box !important;
      overflow: hidden !important;
      display: block !important;
      direction: ltr !important;
      text-align: left !important;
      break-after: page;
      page-break-after: always;
    }

    .page-content {
      width: 722px !important;
      max-height: 1043px !important;
      display: block !important;
      overflow: hidden !important;
      box-sizing: border-box !important;
      direction: ltr !important;
    }

    .ws-block {
      width: 100% !important;
      max-width: 722px !important;
      flex-shrink: 0 !important;
      box-sizing: border-box !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }

    .running-header {
      display: flex !important;
      justify-content: space-between !important;
      align-items: center !important;
      border-bottom: 1.5px solid #111827;
      padding-bottom: 6px;
      margin-bottom: 12px;
      font-size: 12px;
      font-weight: 700;
      color: #374151;
      height: 30px;
      width: 100% !important;
    }

    .de-text {
      direction: ltr !important;
      text-align: left !important;
      unicode-bidi: isolate !important;
    }

    .ar-text {
      direction: rtl !important;
      text-align: right !important;
      unicode-bidi: isolate !important;
      font-family: system-ui, -apple-system, 'Segoe UI', Tahoma, Arial, sans-serif !important;
    }

    /* HEADER STYLING */
    .header-box {
      display: block !important;
      border: 1.5px solid #1f2937;
      border-radius: 10px;
      padding: 10px 14px;
      margin-bottom: 12px;
      background: #ffffff;
    }

    .header-top {
      display: flex !important;
      justify-content: space-between !important;
      align-items: flex-start !important;
      border-bottom: 1px solid #d1d5db;
      padding-bottom: 8px;
      margin-bottom: 8px;
    }

    .school-title {
      font-size: 15px;
      font-weight: 800;
      color: #111827;
      margin-bottom: 2px;
    }

    .sheet-title-de {
      font-size: 18px;
      font-weight: 900;
      color: #1e40af;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }

    .sheet-title-ar {
      font-size: 13px;
      font-weight: 700;
      color: #4b5563;
      margin-top: 2px;
    }

    .level-badge {
      display: inline-block;
      background: #1e40af;
      color: #ffffff;
      font-size: 12px;
      font-weight: 800;
      padding: 2px 10px;
      border-radius: 16px;
      margin-left: 8px;
    }

    .student-fields-grid {
      display: grid !important;
      grid-template-columns: 2fr 1.1fr 1.1fr 1fr !important;
      gap: 10px !important;
      font-size: 12px;
      font-weight: 700;
    }

    .field-line {
      border-bottom: 1.5px dashed #6b7280;
      display: inline-block;
      min-width: 90px;
      height: 18px;
      margin-left: 4px;
    }

    .sub-header-line {
      display: flex !important;
      justify-content: space-between !important;
      font-size: 12px;
      color: #374151;
      font-weight: 600;
      margin-top: 6px;
      padding-top: 6px;
      border-top: 1px dotted #d1d5db;
    }

    /* EXERCISE TITLE BLOCK (Clean bottom border, no gray box) */
    .exercise-header-block {
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      background: transparent !important;
      border: none !important;
      border-bottom: 2px solid #1e40af !important;
      padding: 6px 0 6px 0;
      margin-top: 12px;
      margin-bottom: 8px;
      break-after: avoid !important;
      page-break-after: avoid !important;
    }

    .ex-num-badge {
      width: 24px;
      height: 24px;
      background: #1e40af;
      color: #ffffff;
      border-radius: 50%;
      display: inline-flex !important;
      align-items: center !important;
      justify-content: center !important;
      font-weight: 800;
      font-size: 13px;
      margin-right: 10px;
      flex-shrink: 0;
    }

    .ex-instructions {
      flex: 1;
    }

    .ex-instr-de {
      font-size: 13px;
      font-weight: 800;
      color: #111827;
    }

    .ex-instr-ar {
      font-size: 12px;
      font-weight: 700;
      color: #374151;
    }

    .ex-points {
      font-size: 12px;
      font-weight: 700;
      color: #374151;
      margin-left: 8px;
      flex-shrink: 0;
    }

    /* MATCHING 2-COLUMN GRID LAYOUT (Clean rows, no gray boxes) */
    .matching-grid {
      display: grid !important;
      grid-template-columns: 1fr 1fr !important;
      gap: 32px !important;
      align-items: start !important;
      margin-bottom: 8px;
    }

    .matching-item {
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      padding: 5px 4px;
      background: transparent !important;
      border: none !important;
      border-bottom: 1px dotted #d1d5db !important;
      margin-bottom: 4px;
      min-height: 34px;
      font-size: 13px;
    }

    .matching-box {
      width: 26px;
      height: 22px;
      border: 1.5px solid #4b5563;
      border-radius: 4px;
      display: inline-flex !important;
      align-items: center !important;
      justify-content: center !important;
      font-weight: 800;
      font-size: 12px;
      background: #ffffff;
      color: #166534;
      margin-left: 8px;
    }

    .dot-node {
      width: 7px;
      height: 7px;
      background: #374151;
      border-radius: 50%;
      display: inline-block;
      flex-shrink: 0;
    }

    /* MISSING LETTERS ROW (Clean open row, no gray background box) */
    .missing-row {
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      padding: 6px 2px;
      background: transparent !important;
      border: none !important;
      border-bottom: 1px dotted #d1d5db !important;
      margin-bottom: 4px;
      min-height: 34px;
    }

    .writing-line-tall {
      display: inline-block;
      min-width: 140px;
      border-bottom: 1.5px solid #374151;
      height: 24px;
      vertical-align: bottom;
      margin-left: 10px;
    }

    /* ODD ONE OUT QUESTION BLOCK (Clean open row, no background boxes) */
    .odd-card {
      display: block !important;
      margin-bottom: 4px;
      padding: 6px 2px;
      background: transparent !important;
      border: none !important;
      border-bottom: 1px dotted #d1d5db !important;
    }

    .options-grid {
      display: grid !important;
      grid-template-columns: repeat(4, 1fr) !important;
      gap: 10px !important;
      margin-top: 2px;
    }

    .option-btn {
      padding: 3px 4px;
      border: none !important;
      background: transparent !important;
      font-size: 13px;
      font-weight: 600;
      text-align: left;
      color: #111827;
    }

    .option-correct {
      color: #166534 !important;
      font-weight: 800 !important;
      text-decoration: underline !important;
    }

    /* GRAMMAR QUESTION BLOCK (Clean open row, no background box) */
    .grammar-row {
      display: block !important;
      padding: 6px 2px;
      background: transparent !important;
      border: none !important;
      border-bottom: 1px dotted #d1d5db !important;
      margin-bottom: 4px;
      font-size: 13px;
    }

    /* PICTURES GRID ROW (4 COLUMNS PER ROW, clean open cells) */
    .pictures-row-grid {
      display: grid !important;
      grid-template-columns: repeat(4, 1fr) !important;
      gap: 14px !important;
      margin-bottom: 8px;
    }

    .picture-cell {
      border: none !important;
      padding: 8px 4px;
      text-align: center;
      background: transparent !important;
    }

    .picture-display {
      height: 48px;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
      margin-bottom: 4px;
      letter-spacing: 0px !important;
    }

    .numeral-badge {
      display: inline-block !important;
      color: #1e3a8a;
      font-size: 24px;
      font-weight: 900;
      letter-spacing: 0px !important;
      font-variant-numeric: tabular-nums;
    }

    .word-bank-box {
      border-bottom: 1px dashed #9ca3af;
      background: transparent !important;
      padding: 4px 0 8px 0;
      margin-bottom: 8px;
      font-size: 13px;
      font-weight: 700;
      color: #1e40af;
      text-align: center;
    }

    /* SENTENCE ORDER ROW (Clean open row, no chip boxes or background boxes!) */
    .sentence-row {
      display: block !important;
      padding: 7px 2px;
      background: transparent !important;
      border: none !important;
      border-bottom: 1px dotted #d1d5db !important;
      margin-bottom: 4px;
    }

    .chip-text {
      display: inline;
      font-weight: 700;
      font-size: 13px;
      color: #111827;
    }

    .chip-sep {
      display: inline;
      font-weight: 800;
      color: #6b7280;
      margin: 0 6px;
    }

    /* VOCABULARY TABLE STYLING */
    .data-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 6px;
    }

    .data-table th, .data-table td {
      border: 1px solid #9ca3af;
      padding: 7px 10px;
      font-size: 12px;
    }

    .data-table th {
      background: #f3f4f6;
      font-weight: 800;
      color: #111827;
    }

    .table-num-badge {
      display: inline-block;
      color: #1e40af;
      font-weight: 800;
      font-size: 12px;
      letter-spacing: 0px !important;
      margin-right: 6px;
    }

    /* FOOTER STYLING (MIN 12PX FONT) */
    .footer-bar {
      position: absolute;
      bottom: 16px;
      left: 36px;
      right: 36px;
      height: 26px;
      display: flex !important;
      justify-content: space-between !important;
      align-items: center !important;
      font-size: 12px !important;
      font-weight: 600;
      color: #4b5563;
      border-top: 1px solid #d1d5db;
      padding-top: 6px;
    }

    .teacher-answer {
      color: #166534 !important;
      font-weight: 800 !important;
      font-size: 12px !important;
    }

    .grammar-guide-card {
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 8px 12px;
      margin-bottom: 8px;
      background: #f8fafc;
    }

    .grammar-pattern-chip {
      display: inline-block;
      font-family: monospace;
      font-size: 12px;
      font-weight: 800;
      color: #1e40af;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-radius: 5px;
      padding: 2px 7px;
      margin-top: 3px;
    }

    .grammar-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 6px;
    }

    .grammar-table th, .grammar-table td {
      border: 1px solid #cbd5e1;
      padding: 4px 8px;
      font-size: 12px;
      text-align: left;
    }

    .grammar-table th {
      background: #e2e8f0;
      font-weight: 800;
      color: #111827;
    }

    .grammar-ex-card {
      padding: 6px 4px;
      border-bottom: 1px dotted #d1d5db;
      margin-bottom: 6px;
    }
  `;
}

export function buildWorksheetBlocks(
  set: LernstudioSet,
  options: WorksheetOptions = {}
): { data: WorksheetData; blocks: WorksheetBlock[] } {
  const data = buildWorksheetData(set, options);
  const isTeacher = data.isTeacherKey;
  const blocks: WorksheetBlock[] = [];
  const answerKeyEntries: { exName: string; answers: string[] }[] = [];

  // 1. HEADER BLOCK
  const subHeaderHtml = data.teacherName
    ? `
      <div class="sub-header-line">
        <span><strong>Lehrer/in:</strong> ${escapeHtml(data.teacherName)}</span>
        <span><strong>Fach:</strong> Deutsch (اللغة الألمانية)</span>
      </div>
    `
    : '';

  const headerHtml = `
    <div class="ws-block header-box" data-block-id="doc_header">
      <div class="header-top">
        <div>
          <div class="school-title">${escapeHtml(data.schoolName)}</div>
          <div style="display: flex; align-items: center;">
            <span class="sheet-title-de">${isTeacher ? 'LÖSUNGSSCHLÜSSEL' : 'ARBEITSBLATT'}</span>
            <span class="level-badge">${escapeHtml(data.level)}</span>
          </div>
          <div class="sheet-title-ar ar-text" dir="rtl">${isTeacher ? 'نموذج إجابة المعلم' : escapeHtml(data.titleArabic)}</div>
        </div>
        <div class="ar-text" dir="rtl" style="padding-left: 8px;">
          <div style="font-size: 12px; font-weight: 700; color: #4b5563;" dir="rtl">Thema / الموضوع:</div>
          <div style="font-size: 14px; font-weight: 800; color: #111827;" dir="rtl">${escapeHtml(data.topic)}</div>
        </div>
      </div>

      <div class="student-fields-grid">
        <div><strong>Name / الاسم:</strong> <span class="field-line"></span></div>
        <div><strong>Klasse:</strong> <span style="color:#111827;">${escapeHtml(data.grade)}</span></div>
        <div><strong>Datum:</strong> <span style="color:#111827;">${escapeHtml(data.dateStr)}</span></div>
        <div><strong>Punkte:</strong> <span style="border-bottom: 1.5px solid #000; min-width: 30px; display: inline-block;"></span></div>
      </div>
      ${subHeaderHtml}
    </div>
  `;
  blocks.push({
    id: 'doc_header',
    type: 'header',
    height: data.teacherName ? 140 : 118,
    html: headerHtml
  });

  let exerciseCounter = 1;

  // -------------------------------------------------------------
  // GRAMMAR LESSON GUIDE (Rules, Tables & Bilingual Examples)
  // -------------------------------------------------------------
  if (data.grammarGuide) {
    const gg = data.grammarGuide;
    if (gg.explanationDe || gg.explanationAr || gg.rules.length > 0) {
      blocks.push({
        id: 'grammar_guide_title',
        type: 'ex_title',
        exerciseId: 'grammar_guide',
        height: 54,
        html: `
          <div class="ws-block exercise-header-block" data-block-id="grammar_guide_title">
            <div style="display: flex; align-items: center;">
              <span class="ex-num-badge">G</span>
              <div class="ex-instructions">
                <div class="ex-instr-de de-text" dir="ltr">${escapeHtml(gg.lessonTitleDe)} — Grammatik-Regeln</div>
                <div class="ex-instr-ar ar-text" dir="rtl">${escapeHtml(gg.lessonTitleAr)} — ملخص القاعدة والشرح</div>
              </div>
            </div>
            <span class="ex-points">(${gg.rules.length} Regeln)</span>
          </div>
        `
      });

      if (gg.explanationDe || gg.explanationAr) {
        blocks.push({
          id: 'grammar_guide_overview',
          type: 'question',
          exerciseId: 'grammar_guide',
          height: 82,
          html: `
            <div class="ws-block grammar-guide-card" data-block-id="grammar_guide_overview">
              ${gg.explanationDe ? `<div class="de-text" dir="ltr" style="font-size: 12px; font-weight: 700; color: #111827; margin-bottom: 3px;">${escapeHtml(gg.explanationDe)}</div>` : ''}
              ${gg.explanationAr ? `<div class="ar-text" dir="rtl" style="font-size: 12px; font-weight: 600; color: #374151;">${escapeHtml(gg.explanationAr)}</div>` : ''}
            </div>
          `
        });
      }

      gg.rules.forEach((rule, rIdx) => {
        const tableRowsHtml = rule.table
          ? `
            <table class="grammar-table de-text" dir="ltr">
              <thead>
                <tr>${rule.table.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>
              </thead>
              <tbody>
                ${rule.table.rows.map((row) => `<tr>${row.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}
              </tbody>
            </table>
          `
          : '';
        const estH = 74 + (rule.pattern ? 24 : 0) + (rule.table ? 32 + rule.table.rows.length * 26 : 0);
        blocks.push({
          id: `grammar_rule_${rIdx + 1}`,
          type: 'question',
          exerciseId: 'grammar_guide',
          height: Math.min(estH, 420),
          html: `
            <div class="ws-block grammar-guide-card" data-block-id="grammar_rule_${rIdx + 1}">
              <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 10px;">
                <span class="de-text" dir="ltr" style="font-size: 13px; font-weight: 800; color: #1e40af;">${rIdx + 1}. ${escapeHtml(rule.titleDe)}</span>
                <span class="ar-text" dir="rtl" style="font-size: 12px; font-weight: 700; color: #1f2937;">${escapeHtml(rule.titleAr)}</span>
              </div>
              ${rule.pattern ? `<div><span class="grammar-pattern-chip de-text" dir="ltr">${escapeHtml(rule.pattern)}</span></div>` : ''}
              ${rule.explanationDe ? `<div class="de-text" dir="ltr" style="font-size: 12px; color: #111827; margin-top: 4px;">${escapeHtml(rule.explanationDe)}</div>` : ''}
              ${rule.explanationAr ? `<div class="ar-text" dir="rtl" style="font-size: 12px; color: #374151; margin-top: 2px;">${escapeHtml(rule.explanationAr)}</div>` : ''}
              ${tableRowsHtml}
            </div>
          `
        });
      });

      if (gg.examples.length > 0) {
        const shownExamples = gg.examples.slice(0, 6);
        const rowsHtml = shownExamples
          .map(
            (ex, idx) => `
              <div style="display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; border-bottom: 1px dotted #e5e7eb;">
                <span class="de-text" dir="ltr" style="font-size: 12px; font-weight: 700; color: #111827;">${idx + 1}. ${escapeHtml(ex.german)}</span>
                <span class="ar-text" dir="rtl" style="font-size: 12px; font-weight: 600; color: #374151;">${escapeHtml(ex.arabic)}</span>
              </div>
            `
          )
          .join('');
        blocks.push({
          id: 'grammar_examples_box',
          type: 'question',
          exerciseId: 'grammar_guide',
          height: 44 + shownExamples.length * 28,
          html: `
            <div class="ws-block grammar-guide-card" data-block-id="grammar_examples_box">
              <div style="display: flex; justify-content: space-between; font-size: 12px; font-weight: 800; color: #1e40af; margin-bottom: 4px;">
                <span class="de-text" dir="ltr">Beispiele</span>
                <span class="ar-text" dir="rtl">أمثلة تطبيقية</span>
              </div>
              ${rowsHtml}
            </div>
          `
        });
      }
    }
  }

  // -------------------------------------------------------------
  // GRAMMAR LESSON INTERACTIVE EXERCISES (MCQ / Fill Blank / Ordering / Correction)
  // -------------------------------------------------------------
  if (data.grammarLessonExercises && data.grammarLessonExercises.length > 0) {
    const exNum = exerciseCounter++;
    const exId = `ex_${exNum}_grammar_lesson`;
    const answersList: string[] = [];

    blocks.push({
      id: `${exId}_title`,
      type: 'ex_title',
      exerciseId: exId,
      height: 48,
      html: `
        <div class="ws-block exercise-header-block" data-block-id="${exId}_title">
          <div style="display: flex; align-items: center;">
            <span class="ex-num-badge">${exNum}</span>
            <div class="ex-instructions">
              <div class="ex-instr-de de-text" dir="ltr">Grammatik-Übungen zum Thema</div>
              <div class="ex-instr-ar ar-text" dir="rtl">تدريبات القواعد التفاعلية على الدرس:</div>
            </div>
          </div>
          <span class="ex-points">(${data.grammarLessonExercises.length} Punkte)</span>
        </div>
      `
    });

    data.grammarLessonExercises.forEach((q) => {
      answersList.push(`${q.number}) ${q.correctAnswer}`);
      const qBlockId = `${exId}_q_${q.number}`;

      let bodyHtml = '';
      let estH = 66;
      if (q.options && q.options.length > 0) {
        const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
        const optsHtml = q.options
          .map((opt, oIdx) => {
            const isCorrectOpt = isTeacher && opt.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();
            return `
              <div class="option-btn de-text ${isCorrectOpt ? 'option-correct' : ''}" dir="ltr" style="font-size: 12px;">
                <strong>${letters[oIdx] || oIdx + 1})</strong> ${escapeHtml(opt)}
              </div>
            `;
          })
          .join('');
        bodyHtml = `<div class="options-grid" style="margin-top: 4px;">${optsHtml}</div>`;
        estH += Math.ceil(q.options.length / 2) * 28;
      } else if (q.wordBank && q.wordBank.length > 0) {
        const chipsHtml = q.wordBank.map((w) => `<span class="chip-text">${escapeHtml(w)}</span>`).join('<span class="chip-sep">/</span>');
        bodyHtml = `
          <div class="de-text" dir="ltr" style="margin-top: 4px; font-size: 12px;">${chipsHtml}</div>
          <div style="margin-top: 4px; font-size: 12px; font-weight: 700;">Antwort: <span class="writing-line-tall" style="min-width: 440px;"></span></div>
        `;
        estH += 46;
      } else {
        bodyHtml = `
          <div style="margin-top: 4px; font-size: 12px; font-weight: 700;">Antwort: <span class="writing-line-tall" style="min-width: 440px;"></span></div>
        `;
        estH += 24;
      }

      blocks.push({
        id: qBlockId,
        type: 'question',
        exerciseId: exId,
        height: estH + (isTeacher ? 20 : 0),
        html: `
          <div class="ws-block grammar-ex-card" data-block-id="${qBlockId}">
            <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 10px;">
              <span class="de-text" dir="ltr" style="font-size: 13px; font-weight: 800; color: #111827;">${q.number}) ${escapeHtml(q.promptDe)}</span>
              ${q.promptAr ? `<span class="ar-text" dir="rtl" style="font-size: 12px; font-weight: 700; color: #374151;">${escapeHtml(q.promptAr)}</span>` : ''}
            </div>
            ${bodyHtml}
            ${isTeacher ? `<div class="teacher-answer de-text" dir="ltr" style="margin-top: 4px;">[Lösung: ${escapeHtml(q.correctAnswer)}]</div>` : ''}
          </div>
        `
      });
    });

    answerKeyEntries.push({ exName: `Übung ${exNum} (Grammatik-Aufgaben)`, answers: answersList });
  }

  // -------------------------------------------------------------
  // EXERCISE 1: MATCHING (2-Column Grid Side-by-Side)
  // -------------------------------------------------------------
  if (data.matching && data.matching.questions.length > 0) {
    const exNum = exerciseCounter++;
    const exId = `ex_${exNum}_matching`;
    const answersList: string[] = [];

    blocks.push({
      id: `${exId}_title`,
      type: 'ex_title',
      exerciseId: exId,
      height: 48,
      html: `
        <div class="ws-block exercise-header-block" data-block-id="${exId}_title">
          <div style="display: flex; align-items: center;">
            <span class="ex-num-badge">${exNum}</span>
            <div class="ex-instructions">
              <div class="ex-instr-de de-text" dir="ltr">Verbinde die Wörter mit der richtigen Bedeutung.</div>
              <div class="ex-instr-ar ar-text" dir="rtl">صل الكلمة الألمانية بالمعنى العربي المناسب:</div>
            </div>
          </div>
          <span class="ex-points">(${data.matching.questions.length} Punkte)</span>
        </div>
      `
    });

    let leftColHtml = '';
    data.matching.questions.forEach((q) => {
      answersList.push(`${q.number}) ${q.correctLetter}`);
      leftColHtml += `
        <div class="matching-item">
          <div class="de-text" dir="ltr" style="display: flex; align-items: center;">
            <span style="font-weight: 800; margin-right: 6px;">${q.number}.</span>
            <span style="font-weight: 700; color: #111827;">${escapeHtml(q.german)}</span>
            <span class="matching-box">${isTeacher ? escapeHtml(q.correctLetter) : ''}</span>
          </div>
          <span class="dot-node"></span>
        </div>
      `;
    });

    let rightColHtml = '';
    data.matching.choices.forEach((c) => {
      rightColHtml += `
        <div class="matching-item" style="justify-content: flex-start;">
          <span class="dot-node" style="margin-right: 10px;"></span>
          <span style="font-weight: 800; color: #1e40af; margin-right: 8px;">${escapeHtml(c.letter)}.</span>
          <span class="ar-text" dir="rtl" style="font-weight: 700; color: #1f2937;">${escapeHtml(c.arabic)}</span>
        </div>
      `;
    });

    const matchingGridHeight = data.matching.questions.length * 38 + 8;
    blocks.push({
      id: `${exId}_grid`,
      type: 'question',
      exerciseId: exId,
      height: matchingGridHeight,
      html: `
        <div class="ws-block matching-grid" data-block-id="${exId}_grid">
          <div>${leftColHtml}</div>
          <div>${rightColHtml}</div>
        </div>
      `
    });

    answerKeyEntries.push({ exName: `Übung ${exNum} (Wort-Zuordnung)`, answers: answersList });
  }

  // -------------------------------------------------------------
  // EXERCISE 2: MISSING LETTERS
  // -------------------------------------------------------------
  if (data.missingLetters && data.missingLetters.length > 0) {
    const exNum = exerciseCounter++;
    const exId = `ex_${exNum}_missing`;
    const answersList: string[] = [];

    blocks.push({
      id: `${exId}_title`,
      type: 'ex_title',
      exerciseId: exId,
      height: 48,
      html: `
        <div class="ws-block exercise-header-block" data-block-id="${exId}_title">
          <div style="display: flex; align-items: center;">
            <span class="ex-num-badge">${exNum}</span>
            <div class="ex-instructions">
              <div class="ex-instr-de de-text" dir="ltr">Ergänze die fehlenden Buchstaben.</div>
              <div class="ex-instr-ar ar-text" dir="rtl">أكمل الحروف الناقصة واكتب الكلمة كاملة:</div>
            </div>
          </div>
          <span class="ex-points">(${data.missingLetters.length} Punkte)</span>
        </div>
      `
    });

    data.missingLetters.forEach((q) => {
      answersList.push(`${q.number}) ${q.fullWord}`);
      const qBlockId = `${exId}_q_${q.number}`;
      blocks.push({
        id: qBlockId,
        type: 'question',
        exerciseId: exId,
        height: 38,
        html: `
          <div class="ws-block missing-row" data-block-id="${qBlockId}">
            <div class="de-text" dir="ltr" style="display: flex; align-items: center;">
              <span style="font-weight: 800; min-width: 26px;">${q.number})</span>
              <span style="font-family: monospace; font-size: 15px; font-weight: 800; letter-spacing: 2px; color: #111827; margin-right: 12px;">
                ${escapeHtml(q.gappedWord)}
              </span>
              <span class="writing-line-tall"></span>
              ${isTeacher ? `<span class="teacher-answer" style="margin-left: 10px;">[${escapeHtml(q.fullWord)}]</span>` : ''}
            </div>
            <div class="ar-text" dir="rtl" style="font-weight: 700; color: #374151; font-size: 12px;">
              ${escapeHtml(q.arabicHint)}
            </div>
          </div>
        `
      });
    });

    answerKeyEntries.push({ exName: `Übung ${exNum} (Buchstaben ergänzen)`, answers: answersList });
  }

  // -------------------------------------------------------------
  // EXERCISE 3: ODD ONE OUT
  // -------------------------------------------------------------
  if (data.oddOneOut && data.oddOneOut.length > 0) {
    const exNum = exerciseCounter++;
    const exId = `ex_${exNum}_odd`;
    const answersList: string[] = [];

    blocks.push({
      id: `${exId}_title`,
      type: 'ex_title',
      exerciseId: exId,
      height: 62,
      html: `
        <div class="ws-block exercise-header-block" data-block-id="${exId}_title">
          <div style="display: flex; align-items: center;">
            <span class="ex-num-badge">${exNum}</span>
            <div class="ex-instructions">
              <div class="ex-instr-de de-text" dir="ltr">${escapeHtml(data.oddOneOut[0]?.promptDe || 'Welches Wort passt nicht zum Thema?')}</div>
              <div class="ex-instr-ar ar-text" dir="rtl">${escapeHtml(data.oddOneOut[0]?.promptAr || 'أي كلمة لا تنتمي للموضوع؟')}</div>
              <div style="font-size: 12px; font-weight: 700; color: #1e40af; margin-top: 2px;">(Thema: ${escapeHtml(data.topic)})</div>
            </div>
          </div>
          <span class="ex-points">(${data.oddOneOut.length} Punkte)</span>
        </div>
      `
    });

    data.oddOneOut.forEach((q) => {
      answersList.push(`${q.number}) ${q.correctLetter} (${q.correctText})`);
      const qBlockId = `${exId}_q_${q.number}`;

      const optsHtml = q.options
        .map((opt) => {
          const isOptCorrect = isTeacher && opt.isCorrect;
          return `
            <div class="option-btn de-text ${isOptCorrect ? 'option-correct' : ''}" dir="ltr">
              <strong>${escapeHtml(opt.letter)})</strong> ${escapeHtml(opt.text)}
            </div>
          `;
        })
        .join('');

      blocks.push({
        id: qBlockId,
        type: 'question',
        exerciseId: exId,
        height: 44,
        html: `
          <div class="ws-block odd-card" data-block-id="${qBlockId}">
            <div style="display: flex; align-items: center; gap: 10px;">
              <span style="font-size: 13px; font-weight: 800; color: #111827; min-width: 24px;">${q.number}.</span>
              <div class="options-grid" style="flex: 1;">
                ${optsHtml}
              </div>
            </div>
          </div>
        `
      });
    });

    answerKeyEntries.push({ exName: `Übung ${exNum} (Was passt nicht?)`, answers: answersList });
  }

  // -------------------------------------------------------------
  // EXERCISE 4: GRAMMAR
  // -------------------------------------------------------------
  if (data.grammar && data.grammar.length > 0) {
    const exNum = exerciseCounter++;
    const exId = `ex_${exNum}_grammar`;
    const answersList: string[] = [];

    blocks.push({
      id: `${exId}_title`,
      type: 'ex_title',
      exerciseId: exId,
      height: 48,
      html: `
        <div class="ws-block exercise-header-block" data-block-id="${exId}_title">
          <div style="display: flex; align-items: center;">
            <span class="ex-num-badge">${exNum}</span>
            <div class="ex-instructions">
              <div class="ex-instr-de de-text" dir="ltr">Grammatik-Übung</div>
              <div class="ex-instr-ar ar-text" dir="rtl">تمرين القواعد:</div>
            </div>
          </div>
          <span class="ex-points">(${data.grammar.length} Punkte)</span>
        </div>
      `
    });

    data.grammar.forEach((q) => {
      answersList.push(`${q.number}) ${q.correctAnswer}`);
      const qBlockId = `${exId}_q_${q.number}`;

      blocks.push({
        id: qBlockId,
        type: 'question',
        exerciseId: exId,
        height: 54,
        html: `
          <div class="ws-block grammar-row" data-block-id="${qBlockId}">
            <div style="display: flex; justify-content: space-between; margin-bottom: 3px;">
              <span class="de-text" dir="ltr" style="font-weight: 800; color: #111827;">${q.number}) ${escapeHtml(q.promptDe)}</span>
              <span class="ar-text" dir="rtl" style="font-weight: 700; color: #374151; font-size: 12px;">${escapeHtml(q.promptAr)}</span>
            </div>
            <div class="de-text" dir="ltr" style="font-weight: 700; color: #1f2937; font-family: monospace; font-size: 13px;">
              ${escapeHtml(q.writingPrompt)}
              ${isTeacher ? `<span class="teacher-answer" style="margin-left: 12px;">[Lösung: ${escapeHtml(q.correctAnswer)}]</span>` : ''}
            </div>
          </div>
        `
      });
    });

    answerKeyEntries.push({ exName: `Übung ${exNum} (Grammatik)`, answers: answersList });
  }

  // -------------------------------------------------------------
  // EXERCISE 5: PICTURES / NUMERAL WORDS (4 items per row in 4-column grid, no boxes!)
  // -------------------------------------------------------------
  if (data.pictures && data.pictures.items.length > 0) {
    const exNum = exerciseCounter++;
    const exId = `ex_${exNum}_pictures`;
    const answersList: string[] = [];

    const wordBankHtml =
      data.pictures.wordBank && data.pictures.wordBank.length > 0
        ? `
          <div class="word-bank-box de-text" dir="ltr">
            <strong>Wörterbox:</strong> ${data.pictures.wordBank.map((w) => escapeHtml(w)).join('  •  ')}
          </div>
        `
        : '';

    blocks.push({
      id: `${exId}_title`,
      type: 'ex_title',
      exerciseId: exId,
      height: wordBankHtml ? 82 : 48,
      html: `
        <div class="ws-block" data-block-id="${exId}_title" style="display: block;">
          <div class="exercise-header-block">
            <div style="display: flex; align-items: center;">
              <span class="ex-num-badge">${exNum}</span>
              <div class="ex-instructions">
                <div class="ex-instr-de de-text" dir="ltr">${escapeHtml(data.pictures.instrDe)}</div>
                <div class="ex-instr-ar ar-text" dir="rtl">${escapeHtml(data.pictures.instrAr)}</div>
              </div>
            </div>
            <span class="ex-points">(${data.pictures.items.length} Punkte)</span>
          </div>
          ${wordBankHtml}
        </div>
      `
    });

    for (let i = 0; i < data.pictures.items.length; i += 4) {
      const rowItems = data.pictures.items.slice(i, i + 4);
      const rowBlockId = `${exId}_row_${Math.floor(i / 4) + 1}`;

      const cellsHtml = rowItems
        .map((p) => {
          answersList.push(`${p.number}) ${p.correctWord}`);
          const visualContent = p.imageUrl
            ? `<img src="${escapeHtml(p.imageUrl)}" alt="picture" style="max-height: 46px; max-width: 100%; object-fit: contain;" />`
            : p.numeralBadge
            ? `<span class="numeral-badge">${escapeHtml(p.numeralBadge)}</span>`
            : `<span style="font-size: 34px; letter-spacing: 0px;">${escapeHtml(p.emoji || '📷')}</span>`;

          return `
            <div class="picture-cell">
              <div class="picture-display">
                ${visualContent}
              </div>
              <div style="margin-top: 4px; display: flex; align-items: flex-end; justify-content: center;">
                <span style="font-weight: 800; font-size: 12px; margin-right: 4px;">${p.number}.</span>
                <span class="writing-line-tall" style="min-width: 105px; margin-left: 0;"></span>
              </div>
              ${isTeacher ? `<div class="teacher-answer" style="margin-top: 4px;">[${escapeHtml(p.correctWord)}]</div>` : ''}
            </div>
          `;
        })
        .join('');

      blocks.push({
        id: rowBlockId,
        type: 'pic_row',
        exerciseId: exId,
        height: isTeacher ? 124 : 104,
        html: `
          <div class="ws-block pictures-row-grid" data-block-id="${rowBlockId}">
            ${cellsHtml}
          </div>
        `
      });
    }

    answerKeyEntries.push({ exName: `Übung ${exNum} (Bilder / Zahlen)`, answers: answersList });
  }

  // -------------------------------------------------------------
  // EXERCISE 6: SENTENCE ORDER (Clean open rows & slash-separated words — ZERO background boxes!)
  // -------------------------------------------------------------
  if (data.sentenceOrder && data.sentenceOrder.length > 0) {
    const exNum = exerciseCounter++;
    const exId = `ex_${exNum}_sentence`;
    const answersList: string[] = [];

    blocks.push({
      id: `${exId}_title`,
      type: 'ex_title',
      exerciseId: exId,
      height: 48,
      html: `
        <div class="ws-block exercise-header-block" data-block-id="${exId}_title">
          <div style="display: flex; align-items: center;">
            <span class="ex-num-badge">${exNum}</span>
            <div class="ex-instructions">
              <div class="ex-instr-de de-text" dir="ltr">Bringe die Satzteile in die richtige Reihenfolge.</div>
              <div class="ex-instr-ar ar-text" dir="rtl">رتب أجزاء الجملة لتكوين جملة ألمانية صحيحة:</div>
            </div>
          </div>
          <span class="ex-points">(${data.sentenceOrder.length} Punkte)</span>
        </div>
      `
    });

    data.sentenceOrder.forEach((q) => {
      answersList.push(`${q.number}) ${q.correctSentence}`);
      const qBlockId = `${exId}_q_${q.number}`;

      const chipsHtml = q.shuffledChips
        .map((chip) => `<span class="chip-text">${escapeHtml(chip)}</span>`)
        .join('<span class="chip-sep">/</span>');

      blocks.push({
        id: qBlockId,
        type: 'question',
        exerciseId: exId,
        height: isTeacher ? 86 : 68,
        html: `
          <div class="ws-block sentence-row" data-block-id="${qBlockId}">
            <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 4px; gap: 12px;">
              <div class="de-text" dir="ltr" style="flex: 1;">
                <span style="font-weight: 800; margin-right: 6px;">${q.number})</span>
                ${chipsHtml}
              </div>
              <div class="ar-text" dir="rtl" style="font-size: 12px; font-weight: 700; color: #374151; flex-shrink: 0;">
                ${escapeHtml(q.arabicHint)}
              </div>
            </div>
            <div style="margin-top: 2px; font-size: 13px; font-weight: 700; color: #1f2937;">
              Antwort: <span class="writing-line-tall" style="min-width: 520px;"></span>
              ${isTeacher ? `<div class="teacher-answer" style="margin-top: 4px;">[Lösung: ${escapeHtml(q.correctSentence)}]</div>` : ''}
            </div>
          </div>
        `
      });
    });

    answerKeyEntries.push({ exName: `Übung ${exNum} (Satzbau)`, answers: answersList });
  }

  // -------------------------------------------------------------
  // VOCABULARY TABLE (chunked into max 14 rows per page block)
  // -------------------------------------------------------------
  if (data.vocabularyTable && data.vocabularyTable.items.length > 0) {
    const tableData = data.vocabularyTable;
    const chunkSize = 14;

    for (let cIdx = 0; cIdx < tableData.items.length; cIdx += chunkSize) {
      const chunkItems = tableData.items.slice(cIdx, cIdx + chunkSize);
      const isFirstChunk = cIdx === 0;
      const blockId = `vocab_table_chunk_${Math.floor(cIdx / chunkSize) + 1}`;

      const rowsHtml = chunkItems
        .map((item, idx) => {
          const rowNumber = cIdx + idx + 1;
          const artDisplay = item.article
            ? `<span style="color: #1e40af; font-weight: 800; margin-right: 4px;">${escapeHtml(item.article)}</span>`
            : '';
          const emojiDisplay = item.emoji
            ? item.isNumberBadge
              ? `<span class="table-num-badge">${escapeHtml(item.emoji)}</span>`
              : `<span style="margin-right: 6px; letter-spacing: 0px;">${escapeHtml(item.emoji)}</span>`
            : '';

          return `
            <tr>
              <td style="text-align: center; font-weight: 800; color: #4b5563;">${rowNumber}</td>
              <td class="de-text" dir="ltr" style="font-weight: 700;">
                ${emojiDisplay}${artDisplay}${escapeHtml(item.german)}
              </td>
              ${tableData.showPlural ? `<td class="de-text" dir="ltr" style="font-weight: 600;">${escapeHtml(item.plural || '–')}</td>` : ''}
              <td class="de-text" dir="ltr" style="color: #374151;">${escapeHtml(item.exampleGerman || '–')}</td>
              <td class="ar-text" dir="rtl" style="font-weight: 700; color: #111827;">${escapeHtml(item.arabic)}</td>
            </tr>
          `;
        })
        .join('');

      const estHeight = 95 + 38 + chunkItems.length * 40;
      blocks.push({
        id: blockId,
        type: 'vocab_table',
        height: estHeight,
        html: `
          <div class="ws-block" data-block-id="${blockId}" style="display: block;">
            <div class="header-box" style="margin-bottom: 10px; padding: 10px 14px;">
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <div>
                  <div class="sheet-title-de" style="font-size: 16px;">WORTSCHATZ-ÜBERSICHT${!isFirstChunk ? ' (Fortsetzung)' : ''}</div>
                  <div class="sheet-title-ar ar-text" dir="rtl">جدول المفردات والمعاني - ${escapeHtml(data.title)}</div>
                </div>
                <span class="level-badge">${escapeHtml(data.level)}</span>
              </div>
            </div>

            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 6%;">#</th>
                  <th style="width: 24%; text-align: left;" class="de-text">Deutsch (Wort)</th>
                  ${tableData.showPlural ? `<th style="width: 18%; text-align: left;" class="de-text">Plural (الجمع)</th>` : ''}
                  <th style="width: 30%; text-align: left;" class="de-text">Beispielsatz</th>
                  <th style="width: 22%; text-align: right;" class="ar-text" dir="rtl">الترجمة العربية</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </div>
        `
      });
    }
  }

  // -------------------------------------------------------------
  // TEACHER ANSWER KEY BLOCK
  // -------------------------------------------------------------
  if (isTeacher && answerKeyEntries.length > 0) {
    const entriesHtml = answerKeyEntries
      .map(
        (entry) => `
          <div style="break-inside: avoid; page-break-inside: avoid; padding: 6px 8px; border-bottom: 1px dotted #86efac;">
            <strong style="color: #15803d; font-size: 12px;">${escapeHtml(entry.exName)}:</strong>
            <div style="color: #166534; margin-top: 3px; font-weight: 600; font-size: 12px;">
              ${entry.answers.map((a) => escapeHtml(a)).join(' • ')}
            </div>
          </div>
        `
      )
      .join('');

    const estKeyHeight = 65 + Math.ceil(answerKeyEntries.length / 2) * 58;
    blocks.push({
      id: 'teacher_answer_key_summary',
      type: 'teacher_key',
      height: estKeyHeight,
      html: `
        <div class="ws-block" data-block-id="teacher_answer_key_summary" style="display: block; margin-top: 14px; padding: 12px; border: 1.5px dashed #166534; border-radius: 10px;">
          <div style="font-weight: 800; color: #166534; font-size: 13px; margin-bottom: 8px;">
            🔑 LÖSUNGSSCHLÜSSEL FÜR DEN LEHRER (ملخص الإجابات للمعلم)
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; font-size: 12px;">
            ${entriesHtml}
          </div>
        </div>
      `
    });
  }

  return { data, blocks };
}

export function renderPaginatedWorksheetHtml(
  data: WorksheetData,
  paginatedPages: WorksheetBlock[][]
): string {
  const isTeacher = data.isTeacherKey;
  const totalPages = Math.max(1, paginatedPages.length);

  const pagesHtml = paginatedPages
    .map((pageBlocks, idx) => {
      const pageNum = idx + 1;
      const runningHeaderHtml =
        pageNum > 1
          ? `
            <div class="running-header">
              <span>Arbeitsblatt: ${escapeHtml(data.title)} (${escapeHtml(data.level)})</span>
              <span>Name: ________________________</span>
            </div>
          `
          : '';

      const blocksInnerHtml = pageBlocks.map((b) => b.html).join('\n');

      return `
        <div class="page" dir="ltr" data-page-number="${pageNum}" data-total-pages="${totalPages}">
          <div class="page-content" dir="ltr">
            ${runningHeaderHtml}
            ${blocksInnerHtml}
          </div>
          <div class="footer-bar" dir="ltr">
            <span>${escapeHtml(data.schoolName)} • ${escapeHtml(data.title)}</span>
            <span>Seite ${pageNum}/${totalPages} • ${WORKSHEET_BUILD_ID}</span>
            <span>Datum: ${escapeHtml(data.dateStr)}</span>
          </div>
        </div>
      `;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="de" dir="ltr">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(data.title)} - ${isTeacher ? 'Lehrerversion' : 'Arbeitsblatt'} (${WORKSHEET_BUILD_ID})</title>
  <style>${getWorksheetCss()}</style>
</head>
<body dir="ltr" style="margin:0;padding:0;background:#ffffff;">
<div class="ws-root" dir="ltr">
${pagesHtml}
</div>
</body>
</html>`;
}

export function buildWorksheetHtml(
  set: LernstudioSet,
  options: WorksheetOptions = {},
  customPageContentHeight: number = DEFAULT_PAGE_CONTENT_HEIGHT_PX
): string {
  console.log(`[LernstudioWorksheet] Generating HTML with build stamp: ${WORKSHEET_BUILD_ID}`);
  const { data, blocks } = buildWorksheetBlocks(set, options);
  const paginatedPages = paginateBlocks(blocks, customPageContentHeight, RUNNING_HEADER_HEIGHT_PX);
  return renderPaginatedWorksheetHtml(data, paginatedPages);
}
