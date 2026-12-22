import { storage } from '../services/storageService';
import { LernstudioGameResult } from '../types/lernstudio';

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


export const LERNSTUDIO_GAME_RESULTS_STORAGE_KEY = 'dl_lernstudio_game_results';
const MAX_STORED_GAME_RESULTS = 200;

export interface LernstudioSetGameStats {
  attempts: number;
  /** Best raw score within the last-played mode only (see N9-S6). */
  bestScore: number;
  lastScore: number;
  lastAccuracy?: number;
  lastPlayedAt: number;
  lastMode: string;
  /**
   * N9-S6: best raw score per game mode. Arcade scores are combo-inflated
   * (hundreds) while quiz scores are counts (~10), so taking the max score
   * across all modes let one WordNinja run permanently dwarf every quiz
   * best. `bestScore` is now the best of `lastMode` only; per-mode bests
   * live here.
   */
  bestByMode: Record<string, number>;
}

function setOwnScore(map: Record<string, number>, key: string, value: number): void {
  // Team33 #3: defineProperty so a '__proto__' key is an own property,
  // not a prototype mutation that swallows the score.
  Object.defineProperty(map, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true
  });
}

// R23 R25: string numbers from sync zeroed score/accuracy/team
// scores, and passed:'false' (truthy) passed at >=60% accuracy.
const resultNumber = (v: unknown): number => {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string' || !v.trim()) return NaN;
  // R23 R28: Arabic-Indic digit scores/accuracy zeroed the result.
  // R30: grouped ('1,000'/'١٬٠٠٠') and percent ('60%') forms too.
  // R23 R41: fullwidth/circled score+accuracy ('８０'/'⑧⓪') had no
  // NFKC here and zeroed a passing result.
  let t = applyReplacements(v.trim().normalize('NFKC'), [
    // R50: labelled/word scores ('Score: 8'/'Punktzahl: 8'/'النتيجة: 8'
    // /'acht Punkte'/'٨ نقاط'/'8 P.') zeroed the result.
    [/^(?:richtige antworten|عدد الإجابات الصحيحة|نسبة الصواب|أجبت عن|أجبت على|deine punktzahl|dein ergebnis|you scored|حصلت على|حصل على|نسبة الدقة|دقتك|richtigkeit|richtig|erreichte punkte|gesamtpunktzahl|gesamtpunkte|endstand|spielstand|ergebnisstand|punktestand|score|punktzahl|punkte|ergebnis|result|trefferquote|erfolgsquote|richtigquote|correct rate|success rate|accuracy rate|genauigkeit|accuracy|sterne|stars|نجوم|نسبة الإجابات الصحيحة|نسبة النجاح|نسبة الصحة|معدل الدقة|دقة الإجابات|دقة الإجابة|الدقة|النقاط|نقاطك|النتيجة|نتيجة|الدرجة|درجتك|نتيجتك|نتيجته|نتيجتها|أحرزت|احرزت|سجلت|you got|geschafft|نسبة الصح|نسبة صحة الإجابات)\s*:?\s+/i, ''],
    // R51/R53 labels; R58: سجلت/You got/Geschafft:/نسبة الصح; R54: Gesamtpunktzahl/النقاط:/نقاطك:
    [/^du hast\s+/i, ''],
    // R51: 'Du hast 8 Punkte'
    [/^(?:ثماني|ثمانية)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة)$/, '8'],
    [/^(?:تسع|تسعة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة)$/, '9'],
    // R60: تسع إجابات صحيحة
    [/^(?:عشر|عشرة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|أسئلة)$/, '10'],
    // R61: عشر إجابات صحيحة/أجبت عن عشرة أسئلة
    [/^(?:إحدى عشرة|أحد عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '11'],
    // R62: إحدى عشرة إجابة صحيحة
    [/^(?:اثنتا عشرة|اثنا عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '12'],
    // R62: اثنتا عشرة إجابة صحيحة
    [/^(?:ثلاث عشرة|ثلاثة عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً|سؤالا صحيحا|سؤالاً صحيحاً)$/, '13'],
    // R63: ثلاث عشرة إجابة صحيحة
    [/^(?:أربع عشرة|أربعة عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '14'],
    // R63: أربع عشرة إجابة صحيحة
    [/^(?:خمس عشرة|خمسة عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '15'],
    // R63: خمس عشرة إجابة صحيحة
    [/^(?:ست عشرة|ستة عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '16'],
    // R64: ست عشرة إجابة صحيحة
    [/^(?:سبع عشرة|سبعة عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '17'],
    // R64: سبع عشرة إجابة صحيحة
    [/^(?:ثماني عشرة|ثمانية عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '18'],
    // R64: ثماني عشرة إجابة صحيحة
    [/^(?:تسع عشرة|تسعة عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '19'],
    // R64: تسع عشرة إجابة صحيحة
    [/^(?:عشرون|عشرين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '20'],
    // R65: عشرون إجابة صحيحة
    [/^(?:واحد وعشرون|واحدة وعشرون|إحدى وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '21'],
    // R65: واحد وعشرون إجابة صحيحة
    [/^(?:اثنتان وعشرون|اثنان وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '22'],
    // R65: اثنتان وعشرون إجابة صحيحة
    [/^(?:خمس وعشرون|خمسة وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '25'],
    // R65: خمس وعشرون إجابة صحيحة
    [/^(?:ستة وعشرون|ست وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '26'],
    // R66: ستة وعشرون إجابة صحيحة
    [/^(?:سبعة وعشرون|سبع وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '27'],
    // R66: سبعة وعشرون إجابة صحيحة
    [/^(?:ثمانية وعشرون|ثماني وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '28'],
    // R66: ثمانية وعشرون إجابة صحيحة
    [/^(?:ثلاثون|ثلاثين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '30'],
    // R66: ثلاثون إجابة صحيحة
    [/^(?:واحد وثلاثون|واحدة وثلاثون|إحدى وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '31'],
    // R67
    [/^(?:اثنان وثلاثون|اثنتان وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '32'],
    // R67
    [/^(?:ثلاثة وثلاثون|ثلاث وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '33'],
    // R67
    [/^(?:أربعون|أربعين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '40'],
    // R67: أربعون إجابة صحيحة/أجبت عن ثلاثين سؤالا
    [/^(?:أربعة وثلاثون|أربع وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '34'],
    // R68
    [/^(?:خمسة وثلاثون|خمس وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '35'],
    // R68
    [/^(?:ستة وثلاثون|ست وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '36'],
    // R68
    [/^(?:واحد وأربعون|واحدة وأربعون|إحدى وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '41'],
    // R68
    [/^(?:خمسون|خمسين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '50'],
    // R68: خمسون إجابة صحيحة/أجبت عن خمسين سؤالا
    [/^(?:سبعة وثلاثون|سبع وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '37'],
    // R69
    [/^(?:ثمانية وثلاثون|ثماني وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '38'],
    // R69
    [/^(?:تسعة وثلاثون|تسع وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '39'],
    // R69
    [/^(?:اثنان وأربعون|اثنتان وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '42'],
    // R69
    [/^(?:ستون|ستين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '60'],
    // R69: ستون إجابة صحيحة/أجبت عن ستين سؤالا
    [/^(?:ثلاثة وأربعون|ثلاث وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '43'],
    // R70
    [/^(?:أربعة وأربعون|أربع وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '44'],
    // R70
    [/^(?:خمسة وأربعون|خمس وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '45'],
    // R70
    [/^(?:سبعون|سبعين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '70'],
    // R70: سبعون إجابة صحيحة/أجبت عن
    [/^(?:ستة وأربعون|ست وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '46'],
    // R71
    [/^(?:سبعة وأربعون|سبع وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '47'],
    // R71
    [/^(?:ثمانية وأربعون|ثماني وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '48'],
    // R71
    [/^(?:ثمانون|ثمانين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '80'],
    // R71: ثمانون إجابة صحيحة/أجبت عن ثمانين سبعين سؤالا
    [/^(?:تسعة وأربعون|تسع وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '49'],
    // R72
    [/^(?:واحد وخمسون|واحدة وخمسون|إحدى وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '51'],
    // R72
    [/^(?:تسعون|تسعين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '90'],
    // R72: تسعون إجابة صحيحة/أجبت عن تسعين سؤالا
    [/^(?:اثنان وخمسون|اثنين وخمسون|اثنتان وخمسون|اثنتين وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '52'],
    // R73
    [/^(?:ثلاثة وخمسون|ثلاث وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '53'],
    // R73
    [/^(?:أربعة وخمسون|أربع وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '54'],
    // R74
    [/^(?:خمسة وخمسون|خمس وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '55'],
    // R74
    [/^(?:ستة وخمسون|ست وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '56'],
    // R75
    [/^(?:سبعة وخمسون|سبع وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '57'],
    // R75
    [/^(?:ثمانية وخمسون|ثماني وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '58'],
    // R76
    [/^(?:تسعة وخمسون|تسع وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '59'],
    // R76
    [/^(?:واحد وستون|واحدة وستون|إحدى وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '61'],
    // R77
    [/^(?:اثنان وستون|اثنين وستون|اثنتان وستون|اثنتين وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '62'],
    // R77
    [/^(?:einundsechzig|zweiundsechzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string) => _m.toLowerCase().startsWith('ein') ? '61' : '62'],
    // R77
    [/^(?:ثلاثة وستون|ثلاث وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '63'],
    // R78
    [/^(?:أربعة وستون|أربع وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '64'],
    // R78
    [/^(?:خمسة وستون|خمس وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '65'],
    // R78
    [/^(?:ستة وستون|ست وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '66'],
    // R79
    [/^(?:سبعة وستون|سبع وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '67'],
    // R79
    [/^(?:ثمانية وستون|ثماني وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '68'],
    // R79
    [/^(?:تسعة وستون|تسع وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '69'],
    // R80
    [/^(?:سبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '70'],
    // R80
    [/^(?:واحد وسبعون|واحدة وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '71'],
    // R81
    [/^(?:اتنين وسبعون|اثنان وسبعون|اثنين وسبعون|اثنتان وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '72'],
    // R81
    [/^(einundsiebzig|zweiundsiebzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einundsiebzig: '71', zweiundsiebzig: '72' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R81
    [/^(?:تلاتة وسبعون|ثلاثة وسبعون|ثلاث وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '73'],
    // R82
    [/^(?:أربعة وسبعون|اربعة وسبعون|أربع وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '74'],
    // R82
    [/^(?:خمسة وسبعون|خمس وسبعون|خمسة وسبعين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '75'],
    // R83
    [/^(?:ستة وسبعون|سته وسبعون|ست وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '76'],
    // R83
    [/^(fünfundsiebzig|sechsundsiebzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ 'fünfundsiebzig': '75', sechsundsiebzig: '76' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R83
    [/^(?:سبعة وسبعون|سبع وسبعون|سبعة وسبعين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '77'],
    // R84
    [/^(?:تمانية وسبعون|ثمانية وسبعون|ثماني وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '78'],
    // R84
    [/^(siebenundsiebzig|achtundsiebzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ siebenundsiebzig: '77', achtundsiebzig: '78' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R84
    [/^(?:تسعة وسبعون|تسع وسبعون|تسعة وسبعين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '79'],
    // R85
    [/^(?:تمانين|ثمانون|ثمانين|تمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '80'],
    // R85
    [/^(neunundsiebzig|achtzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ neunundsiebzig: '79', achtzig: '80' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R85
    [/^(?:واحد وتمانين|واحد وثمانون|واحد وثمانين|واحدة وتمانين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '81'],
    // R86
    [/^(?:اتنين وتمانين|اثنان وثمانون|اتنين وثمانون|اثنين وثمانين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '82'],
    // R86
    [/^(einundachtzig|zweiundachtzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einundachtzig: '81', zweiundachtzig: '82' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R86
    [/^(?:تلاتة وتمانين|ثلاثة وثمانون|تلاتة وثمانون|ثلاثة وتمانين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '83'],
    // R87
    [/^(?:أربعة وتمانين|أربعة وثمانون|اربعة وتمانين|اربعة وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '84'],
    // R87
    [/^(dreiundachtzig|vierundachtzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ dreiundachtzig: '83', vierundachtzig: '84' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R87
    [/^(?:خمسة وتمانين|خمسة وثمانون|خمسة وثمانين|خمس وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '85'],
    // R88
    [/^(?:ستة وتمانين|ستة وثمانون|ستة وثمانين|ست وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '86'],
    // R88
    [/^(fünfundachtzig|sechsundachtzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ fünfundachtzig: '85', sechsundachtzig: '86' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R88
    [/^(?:سبعة وتمانين|سبعة وثمانون|سبعة وثمانين|سبع وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '87'],
    // R89
    [/^(?:تمانية وتمانين|ثمانية وثمانون|تمانية وثمانين|ثمان وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '88'],
    // R89
    [/^(siebenundachtzig|achtundachtzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ siebenundachtzig: '87', achtundachtzig: '88' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R89
    [/^(?:تسعة وتمانين|تسعة وثمانون|تسعة وثمانين|تسع وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '89'],
    // R90
    [/^(?:واحد وتسعين|واحد وتسعون|واحد وتسعين|واحدة وتسعين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '91'],
    // R91
    [/^(?:اتنين وتسعين|اثنان وتسعون|اتنين وتسعون|اثنين وتسعين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '92'],
    // R91
    [/^(neunundachtzig|neunzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ neunundachtzig: '89', neunzig: '90' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R90
    [/^(?:تلاتة وتسعين|ثلاثة وتسعون|تلاتة وتسعون|ثلاثة وتسعين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '93'],
    // R92
    [/^(?:أربعة وتسعين|أربعة وتسعون|اربعة وتسعين|اربعة وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '94'],
    // R92
    [/^(dreiundneunzig|vierundneunzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ dreiundneunzig: '93', vierundneunzig: '94' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R92
    [/^(?:خمسة وتسعين|خمسة وتسعون|خمس وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '95'],
    // R93
    [/^(?:ستة وتسعين|ستة وتسعون|ست وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '96'],
    // R93
    [/^(fünfundneunzig|sechsundneunzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ fünfundneunzig: '95', sechsundneunzig: '96' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R93
    [/^(?:سبعة وتسعين|سبعة وتسعون|سبع وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '97'],
    // R94
    [/^(?:تمانية وتسعين|ثمانية وتسعون|تمانية وتسعون|ثمان وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '98'],
    // R94
    [/^(siebenundneunzig|achtundneunzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ siebenundneunzig: '97', achtundneunzig: '98' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R94
    [/^(?:تسعة وتسعين|تسعة وتسعون|تسع وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '99'],
    // R95
    [/^(?:مائة|مئة|مية)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '100'],
    // R95
    [/^(neunundneunzig|hundert|einhundert)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ neunundneunzig: '99', hundert: '100', einhundert: '100' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R95
    [/^(?:مائة وواحد|مائة وواحدة|مئة وواحد|مئة وواحدة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '101'],
    // R96
    [/^(?:مائة واتنين|مائة واثنان|مائة واثنين|مئة واثنان|مئة واثنين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '102'],
    // R96
    [/^(einhunderteins|einhundertzwei|hundertundeins|hundertundzwei)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhunderteins: '101', einhundertzwei: '102', hundertundeins: '101', hundertundzwei: '102' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R96
    [/^(?:مائة وتلاتة|مائة وثلاثة|مئة وثلاثة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '103'],
    // R97
    [/^(?:مائة وأربعة|مائة واربعة|مئة وأربعة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '104'],
    // R97
    [/^(einhundertdrei|einhundertvier|hundertunddrei|hundertundvier)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertdrei: '103', einhundertvier: '104', hundertunddrei: '103', hundertundvier: '104' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R97
    [/^(?:مائة وخمسة|مائة وخمس|مئة وخمسة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '105'],
    // R98
    [/^(?:مائة وستة|مائة وست|مئة وستة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '106'],
    // R98
    [/^(einhundertfünf|einhundertsechs|hundertundfünf|hundertundsechs)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertfünf: '105', einhundertsechs: '106', hundertundfünf: '105', hundertundsechs: '106' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R98
    [/^(?:مائة وسبعة|مائة وسبع|مئة وسبعة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '107'],
    // R99
    [/^(?:مائة وتسعة|مائة وتسع|مئة وتسعة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '109'],
    // R100
    [/^(?:مائة وتمانية|مائة وثمانية|مئة وثمانية)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '108'],
    // R99
    [/^(?:مائة وعشرة|مائة وعشر|مئة وعشرة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '110'],
    // R100
    [/^(einhundertsieben|einhundertacht|hundertundsieben|hundertundacht)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertsieben: '107', einhundertacht: '108', hundertundsieben: '107', hundertundacht: '108' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R99
    [/^(einhundertneun|einhundertzehn|hundertundneun|hundertundzehn)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertneun: '109', einhundertzehn: '110', hundertundneun: '109', hundertundzehn: '110' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R100
    [/^(?:مائة وحداشر|مائة وأحد عشر|مئة وأحد عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '111'],
    // R101
    [/^(?:مائة واتناشر|مائة واثنا عشر|مئة واثنا عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '112'],
    // R101
    [/^(?:مائة وتلتاشر|مائة وثلاثة عشر|مئة وثلاثة عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '113'],
    // R102
    [/^(?:مائة وأربعتاشر|مائة وأربعة عشر|مئة وأربعة عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '114'],
    // R102
    [/^(?:مائة وخمستاشر|مائة وخمسة عشر|مئة وخمسة عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '115'],
    // R103
    [/^(?:مائة وستاشر|مائة وستة عشر|مئة وستة عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '116'],
    // R103
    [/^(?:مائة وسبعتاشر|مائة وسبعة عشر|مئة وسبعة عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '117'],
    // R104
    [/^(?:مائة وتمنتاشر|مائة وثمانية عشر|مئة وثمانية عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '118'],
    // R104
    [/^(?:مائة وتسعتاشر|مائة وتسعة عشر|مئة وتسعة عشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '119'],
    // R105
    [/^(?:مائة وعشرين|مائة وعشرون|مئة وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '120'],
    // R105
    [/^(einhundertdreizehn|einhundertvierzehn|hundertunddreizehn|hundertundvierzehn)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertdreizehn: '113', einhundertvierzehn: '114', hundertunddreizehn: '113', hundertundvierzehn: '114' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R102
    [/^(einhundertfünfzehn|einhundertsechzehn|hundertundfünfzehn|hundertundsechzehn)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertfünfzehn: '115', einhundertsechzehn: '116', hundertundfünfzehn: '115', hundertundsechzehn: '116' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R103
    [/^(einhundertsiebzehn|einhundertachtzehn|hundertundsiebzehn|hundertundachtzehn)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertsiebzehn: '117', einhundertachtzehn: '118', hundertundsiebzehn: '117', hundertundachtzehn: '118' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R104
    [/^(einhundertneunzehn|einhundertzwanzig|hundertundneunzehn|hundertundzwanzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertneunzehn: '119', einhundertzwanzig: '120', hundertundneunzehn: '119', hundertundzwanzig: '120' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R105
    [/^(?:مائة وواحد وعشرين|مائة وواحد وعشرون|مئة وواحد وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '121'],
    // R106
    [/^(?:مائة واتنين وعشرين|مائة واثنان وعشرون|مائة واثنين وعشرون|مئة واثنان وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '122'],
    // R106
    [/^(einhunderteinundzwanzig|einhundertzweiundzwanzig|hundertundeinundzwanzig|hundertundzweiundzwanzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhunderteinundzwanzig: '121', einhundertzweiundzwanzig: '122', hundertundeinundzwanzig: '121', hundertundzweiundzwanzig: '122' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R106
    [/^(?:مائة وتلاتة وعشرين|مائة وثلاثة وعشرون|مئة وثلاثة وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '123'],
    // R107
    [/^(?:مائة وأربعة وعشرين|مائة وأربعة وعشرون|مئة وأربعة وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '124'],
    // R107
    [/^(einhundertdreiundzwanzig|einhundertvierundzwanzig|hundertunddreiundzwanzig|hundertundvierundzwanzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertdreiundzwanzig: '123', einhundertvierundzwanzig: '124', hundertunddreiundzwanzig: '123', hundertundvierundzwanzig: '124' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R107
    [/^(?:مائة وخمسة وعشرين|مائة وخمسة وعشرون|مئة وخمسة وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '125'],
    // R108
    [/^(?:مائة وستة وعشرين|مائة وستة وعشرون|مئة وستة وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '126'],
    // R108
    [/^(einhundertfünfundzwanzig|einhundertsechsundzwanzig|hundertundfünfundzwanzig|hundertundsechsundzwanzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertfünfundzwanzig: '125', einhundertsechsundzwanzig: '126', hundertundfünfundzwanzig: '125', hundertundsechsundzwanzig: '126' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R108
    [/^(?:مائة وسبعة وعشرين|مائة وسبعة وعشرون|مئة وسبعة وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '127'],
    // R109
    [/^(?:مائة وتمنية وعشرين|مائة وثمانية وعشرين|مائة وثمانية وعشرون|مئة وثمانية وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '128'],
    // R109
    [/^(einhundertsiebenundzwanzig|einhundertachtundzwanzig|hundertundsiebenundzwanzig|hundertundachtundzwanzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertsiebenundzwanzig: '127', einhundertachtundzwanzig: '128', hundertundsiebenundzwanzig: '127', hundertundachtundzwanzig: '128' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R109
    [/^(?:مائة وتسعة وعشرين|مائة وتسعة وعشرون|مئة وتسعة وعشرون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '129'],
    // R110
    [/^(?:مائة وتلاتين|مائة وثلاثين|مائة وثلاثون|مئة وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '130'],
    // R110
    [/^(einhundertneunundzwanzig|einhundertdreißig|hundertundneunundzwanzig|hundertunddreißig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertneunundzwanzig: '129', einhundertdreißig: '130', hundertundneunundzwanzig: '129', hundertunddreißig: '130' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R110
    [/^(?:مائة وواحد وتلاتين|مائة وواحد وثلاثين|مائة وواحد وثلاثون|مئة وواحد وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '131'],
    // R111
    [/^(?:مائة واتنين وتلاتين|مائة واثنين وثلاثين|مائة واثنان وثلاثون|مئة واثنان وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '132'],
    // R111
    [/^(einhunderteinunddreißig|einhundertzweiunddreißig|hundertundeinunddreißig|hundertundzweiunddreißig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhunderteinunddreißig: '131', einhundertzweiunddreißig: '132', hundertundeinunddreißig: '131', hundertundzweiunddreißig: '132' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R111
    [/^(?:مائة وتلاتة وتلاتين|مائة وثلاثة وثلاثين|مائة وثلاثة وثلاثون|مئة وثلاثة وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '133'],
    // R112
    [/^(?:مائة وأربعة وتلاتين|مائة وأربعة وثلاثين|مائة وأربعة وثلاثون|مئة وأربعة وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '134'],
    // R112
    [/^(einhundertdreiunddreißig|einhundertvierunddreißig|hundertunddreiunddreißig|hundertundvierunddreißig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertdreiunddreißig: '133', einhundertvierunddreißig: '134', hundertunddreiunddreißig: '133', hundertundvierunddreißig: '134' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R112// R109
    [/^(?:مائة وخمسة وتلاتين|مائة وخمسة وثلاثين|مائة وخمسة وثلاثون|مئة وخمسة وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '135'],
    // R113
    [/^(?:مائة وستة وتلاتين|مائة وستة وثلاثين|مائة وستة وثلاثون|مئة وستة وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '136'],
    // R113
    [/^(einhundertfünfunddreißig|einhundertsechsunddreißig|hundertundfünfunddreißig|hundertundsechsunddreißig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertfünfunddreißig: '135', einhundertsechsunddreißig: '136', hundertundfünfunddreißig: '135', hundertundsechsunddreißig: '136' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R113
    [/^(?:مائة وسبعة وتلاتين|مائة وسبعة وثلاثين|مائة وسبعة وثلاثون|مئة وسبعة وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '137'],
    // R114
    [/^(?:مائة وتمانية وتلاتين|مائة وثمانية وتلاتين|مائة وثمانية وثلاثين|مائة وثمانية وثلاثون|مئة وثمانية وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '138'],
    // R114
    [/^(einhundertsiebenunddreißig|einhundertachtunddreißig|hundertundsiebenunddreißig|hundertundachtunddreißig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertsiebenunddreißig: '137', einhundertachtunddreißig: '138', hundertundsiebenunddreißig: '137', hundertundachtunddreißig: '138' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R114
    [/^(?:مائة وتسعة وتلاتين|مائة وتسعة وثلاثين|مائة وتسعة وثلاثون|مئة وتسعة وثلاثون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '139'],
    // R115
    [/^(?:مائة وأربعين|مائة وأربعون|مئة وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '140'],
    // R115
    [/^(einhundertneununddreißig|einhundertvierzig|hundertundneununddreißig|hundertundvierzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertneununddreißig: '139', einhundertvierzig: '140', hundertundneununddreißig: '139', hundertundvierzig: '140' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R115
    [/^(?:مائة وواحد وأربعين|مائة وواحد وأربعون|مئة وواحد وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '141'],
    // R116
    [/^(?:مائة واتنين وأربعين|مائة واثنين وأربعين|مائة واثنان وأربعون|مئة واثنان وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '142'],
    // R116
    [/^(einhunderteinundvierzig|einhundertzweiundvierzig|hundertundeinundvierzig|hundertundzweiundvierzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhunderteinundvierzig: '141', einhundertzweiundvierzig: '142', hundertundeinundvierzig: '141', hundertundzweiundvierzig: '142' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R116
    [/^(?:مائة وتلاتة وأربعين|مائة وثلاثة وأربعين|مائة وثلاثة وأربعون|مئة وثلاثة وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '143'],
    // R117
    [/^(?:مائة وأربعة وأربعين|مائة وأربعة وأربعون|مئة وأربعة وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '144'],
    // R117
    [/^(einhundertdreiundvierzig|einhundertvierundvierzig|hundertunddreiundvierzig|hundertundvierundvierzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertdreiundvierzig: '143', einhundertvierundvierzig: '144', hundertunddreiundvierzig: '143', hundertundvierundvierzig: '144' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R117
    [/^(?:مائة وخمسة وأربعين|مائة وخمسة وأربعون|مئة وخمسة وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '145'],
    // R118
    [/^(?:مائة وستة وأربعين|مائة وستة وأربعون|مئة وستة وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '146'],
    // R118
    [/^(einhundertfünfundvierzig|einhundertsechsundvierzig|hundertundfünfundvierzig|hundertundsechsundvierzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertfünfundvierzig: '145', einhundertsechsundvierzig: '146', hundertundfünfundvierzig: '145', hundertundsechsundvierzig: '146' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R118
    [/^(?:مائة وسبعة وأربعين|مائة وسبعة وأربعون|مئة وسبعة وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '147'],
    // R119
    [/^(?:مائة وثمانية وأربعين|مائة وثمانية وأربعون|مئة وثمانية وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '148'],
    // R119
    [/^(?:مائة وتسعة وأربعين|مائة وتسعة وأربعون|مئة وتسعة وأربعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '149'],
    // R120
    [/^(?:مائة وخمسين|مائة وخمسون|مئة وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '150'],
    // R120
    [/^(einhundertneunundvierzig|einhundertfünfzig|hundertundneunundvierzig|hundertundfünfzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertneunundvierzig: '149', einhundertfünfzig: '150', hundertundneunundvierzig: '149', hundertundfünfzig: '150' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R120
    [/^(?:مائة وواحد وخمسين|مائة وواحد وخمسون|مئة وواحد وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '151'],
    // R121
    [/^(?:مائة واتنين وخمسين|مائة واثنين وخمسين|مائة واثنان وخمسون|مئة واثنان وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '152'],
    // R121
    [/^(einhunderteinundfünfzig|einhundertzweiundfünfzig|hundertundeinundfünfzig|hundertundzweiundfünfzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhunderteinundfünfzig: '151', einhundertzweiundfünfzig: '152', hundertundeinundfünfzig: '151', hundertundzweiundfünfzig: '152' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R121
    [/^(?:مائة وتلاتة وخمسين|مائة وثلاثة وخمسين|مائة وثلاثة وخمسون|مئة وثلاثة وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '153'],
    // R122
    [/^(?:مائة وأربعة وخمسين|مائة وأربعة وخمسون|مئة وأربعة وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '154'],
    // R122
    [/^(einhundertdreiundfünfzig|einhundertvierundfünfzig|hundertunddreiundfünfzig|hundertundvierundfünfzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertdreiundfünfzig: '153', einhundertvierundfünfzig: '154', hundertunddreiundfünfzig: '153', hundertundvierundfünfzig: '154' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R122
    [/^(?:مائة وخمسة وخمسين|مائة وخمسة وخمسون|مئة وخمسة وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '155'],
    // R123
    [/^(?:مائة وستة وخمسين|مائة وستة وخمسون|مئة وستة وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '156'],
    // R123
    [/^(einhundertfünfundfünfzig|einhundertsechsundfünfzig|hundertundfünfundfünfzig|hundertundsechsundfünfzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertfünfundfünfzig: '155', einhundertsechsundfünfzig: '156', hundertundfünfundfünfzig: '155', hundertundsechsundfünfzig: '156' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R123
    [/^(?:مائة وسبعة وخمسين|مائة وسبعة وخمسون|مئة وسبعة وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '157'],
    // R124
    [/^(?:مائة وثمانية وخمسين|مائة وثمانية وخمسون|مئة وثمانية وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '158'],
    // R124
    [/^(einhundertsiebenundfünfzig|einhundertachtundfünfzig|hundertundsiebenundfünfzig|hundertundachtundfünfzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertsiebenundfünfzig: '157', einhundertachtundfünfzig: '158', hundertundsiebenundfünfzig: '157', hundertundachtundfünfzig: '158' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R124
    [/^(?:مائة وتسعة وخمسين|مائة وتسعة وخمسون|مئة وتسعة وخمسون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '159'],
    // R125
    [/^(?:مائة وستين|مائة وستون|مئة وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '160'],
    // R125
    [/^(einhundertneunundfünfzig|einhundertsechzig|hundertundneunundfünfzig|hundertundsechzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertneunundfünfzig: '159', einhundertsechzig: '160', hundertundneunundfünfzig: '159', hundertundsechzig: '160' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R125
    [/^(?:مائة وواحد وستين|مائة وواحد وستون|مئة وواحد وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '161'],
    // R126
    [/^(?:مائة واثنين وستين|مائة واثنان وستون|مئة واثنان وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '162'],
    // R126
    [/^(einhunderteinundsechzig|einhundertzweiundsechzig|hundertundeinundsechzig|hundertundzweiundsechzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhunderteinundsechzig: '161', einhundertzweiundsechzig: '162', hundertundeinundsechzig: '161', hundertundzweiundsechzig: '162' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R126
    [/^(?:مائة وثلاثة وستين|مائة وثلاثة وستون|مئة وثلاثة وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '163'],
    // R127
    [/^(?:مائة وأربعة وستين|مائة وأربعة وستون|مئة وأربعة وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '164'],
    // R127
    [/^(?:مائة وخمسة وستين|مائة وخمسة وستون|مئة وخمسة وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '165'],
    // R128
    [/^(?:مائة وسبعة وستين|مائة وسبعة وستون|مئة وسبعة وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '167'],
    // R129
    [/^(?:مائة وستة وستين|مائة وستة وستون|مئة وستة وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '166'],
    // R128
    [/^(?:مائة وثمانية وستين|مائة وثمانية وستون|مئة وثمانية وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '168'],
    // R129
    [/^(?:مائة وتسعة وستين|مائة وتسعة وستون|مئة وتسعة وستون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '169'],
    // R130
    [/^(?:مائة وسبعين|مائة وسبعون|مئة وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '170'],
    // R130
    [/^(?:مائة وواحد وسبعين|مائة وواحد وسبعون|مئة وواحد وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '171'],
    // R131
    [/^(?:مائة واثنين وسبعين|مائة واثنان وسبعون|مئة واثنان وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '172'],
    // R131
    [/^(?:مائة وثلاثة وسبعين|مائة وثلاثة وسبعون|مئة وثلاثة وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '173'],
    // R132
    [/^(?:مائة وأربعة وسبعين|مائة وأربعة وسبعون|مئة وأربعة وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '174'],
    // R132
    [/^(?:مائة وخمسة وسبعين|مائة وخمسة وسبعون|مئة وخمسة وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '175'],
    // R133
    [/^(?:مائة وستة وسبعين|مائة وستة وسبعون|مئة وستة وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '176'],
    // R133
    [/^(?:مائة وسبعة وسبعين|مائة وسبعة وسبعون|مئة وسبعة وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '177'],
    // R134
    [/^(?:مائة وثمانية وسبعين|مائة وثمانية وسبعون|مئة وثمانية وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '178'],
    // R134
    [/^(?:مائة وتسعة وسبعين|مائة وتسعة وسبعون|مئة وتسعة وسبعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '179'],
    // R135
    [/^(?:مائة وثمانين|مائة وثمانون|مئة وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '180'],
    // R135
    [/^(?:مائة وواحد وثمانين|مائة وواحد وثمانون|مئة وواحد وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '181'],
    // R136
    [/^(?:مائة واثنين وثمانين|مائة واثنان وثمانون|مئة واثنان وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '182'],
    // R136
    [/^(?:مائة وثلاثة وثمانين|مائة وثلاثة وثمانون|مئة وثلاثة وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '183'],
    // R137
    [/^(?:مائة وأربعة وثمانين|مائة وأربعة وثمانون|مئة وأربعة وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '184'],
    // R137
    [/^(?:مائة وخمسة وثمانين|مائة وخمسة وثمانون|مئة وخمسة وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '185'],
    // R138
    [/^(?:مائة وستة وثمانين|مائة وستة وثمانون|مئة وستة وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '186'],
    // R138
    [/^(?:مائة وسبعة وثمانين|مائة وسبعة وثمانون|مئة وسبعة وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '187'],
    // R139
    [/^(?:مائة وثمانية وثمانين|مائة وثمانية وثمانون|مئة وثمانية وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '188'],
    // R139
    [/^(?:مائة وتسعة وثمانين|مائة وتسعة وثمانون|مئة وتسعة وثمانون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '189'],
    // R140
    [/^(?:مائة وتسعين|مائة وتسعون|مئة وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '190'],
    // R140
    [/^(?:مائة وواحد وتسعين|مائة وواحد وتسعون|مائة وواحدة وتسعين|مائة وواحدة وتسعون|مئة وواحد وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '191'],
    // R141
    [/^(?:مائة واثنين وتسعين|مائة واثنان وتسعون|مائة واثنتين وتسعين|مائة واثنتان وتسعون|مئة واثنان وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '192'],
    // R141
    [/^(?:مائة وثلاثة وتسعين|مائة وثلاثة وتسعون|مائة وثلاث وتسعين|مائة وثلاث وتسعون|مئة وثلاثة وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '193'],
    // R142
    [/^(?:مائة وأربعة وتسعين|مائة وأربعة وتسعون|مائة وأربع وتسعين|مائة وأربع وتسعون|مئة وأربعة وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '194'],
    // R142
    [/^(?:مائة وخمسة وتسعين|مائة وخمسة وتسعون|مائة وخمس وتسعين|مائة وخمس وتسعون|مئة وخمسة وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '195'],
    // R143
    [/^(?:مائة وستة وتسعين|مائة وستة وتسعون|مائة وست وتسعين|مائة وست وتسعون|مئة وستة وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '196'],
    // R143
    [/^(?:مائة وسبعة وتسعين|مائة وسبعة وتسعون|مائة وسبع وتسعين|مائة وسبع وتسعون|مئة وسبعة وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '197'],
    // R144
    [/^(?:مائة وثمانية وتسعين|مائة وثمانية وتسعون|مائة وثمان وتسعين|مائة وثمان وتسعون|مئة وثمانية وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '198'],
    // R144
    [/^(?:مائة وتسعة وتسعين|مائة وتسعة وتسعون|مائة وتسع وتسعين|مائة وتسع وتسعون|مئة وتسعة وتسعون)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '199'],
    // R145
    [/^(?:مائتان|مائتين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '200'],
    // R145
    [/^(?:مائتان وواحد|مائتان وواحدة|مائتين وواحد|مائتين وواحدة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '201'],
    // R146
    [/^(?:مائتان واثنان|مائتان واثنتان|مائتين واثنين|مائتين واثنتين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '202'],
    // R146
    [/^(?:مائتان وثلاثة|مائتان وثلاث|مائتين وثلاثة|مائتين وثلاث)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '203'],
    // R147
    [/^(?:مائتان وأربعة|مائتان وأربع|مائتين وأربعة|مائتين وأربع)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '204'],
    // R147
    [/^(?:مائتان وخمسة|مائتان وخمس|مائتين وخمسة|مائتين وخمس)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '205'],
    // R148
    [/^(?:مائتان وستة|مائتان وست|مائتين وستة|مائتين وست)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '206'],
    // R148
    [/^(?:مائتان وسبعة|مائتان وسبع|مائتين وسبعة|مائتين وسبع)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '207'],
    // R149
    [/^(?:مائتان وثمانية|مائتان وثماني|مائتين وثمانية|مائتين وثماني)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '208'],
    // R149
    [/^(?:مائتان وتسعة|مائتان وتسع|مائتين وتسعة|مائتين وتسع)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '209'],
    // R150
    [/^(?:مائتان وعشرة|مائتان وعشر|مائتين وعشرة|مائتين وعشر)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '210'],
    // R150
    [/^(?:مائتان وأحد عشر|مائتان وإحدى عشرة|مائتين وأحد عشر|مائتين وإحدى عشرة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '211'],
    // R151
    [/^(?:مائتان واثنا عشر|مائتان واثنتا عشرة|مائتين واثنا عشر|مائتين واثنتا عشرة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '212'],
    // R151
    [/^(?:مائتان وثلاثة عشر|مائتان وثلاث عشرة|مائتين وثلاثة عشر|مائتين وثلاث عشرة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '213'],
    // R152
    [/^(?:مائتان وأربعة عشر|مائتان وأربع عشرة|مائتين وأربعة عشر|مائتين وأربع عشرة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '214'],
    // R152
    [/^(?:مائتان وخمسة عشر|مائتان وخمس عشرة|مائتين وخمسة عشر|مائتين وخمس عشرة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '215'],
    // R153
    [/^(?:مائتان وستة عشر|مائتان وست عشرة|مائتين وستة عشر|مائتين وست عشرة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '216'],
    // R153
    [/^(?:مائتان وسبعة عشر|مائتان وسبع عشرة|مائتين وسبعة عشر|مائتين وسبع عشرة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '217'],
    // R154
    [/^(?:مائتان وثمانية عشر|مائتان وثماني عشرة|مائتين وثمانية عشر|مائتين وثماني عشرة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '218'],
    // R154
    [/^(?:مائتان وتسعة عشر|مائتان وتسع عشرة|مائتين وتسعة عشر|مائتين وتسع عشرة)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '219'],
    // R155
    [/^(?:مائتان وعشرون|مائتان وعشرين|مائتين وعشرون|مائتين وعشرين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '220'],
    // R155
    [/^(?:مائتان وواحد وعشرون|مائتان وواحدة وعشرون|مائتان وإحدى وعشرون|مائتين وواحد وعشرين|مائتين وواحدة وعشرين|مائتين وإحدى وعشرين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '221'],
    // R156
    [/^(?:مائتان واثنان وعشرون|مائتان واثنتان وعشرون|مائتين واثنين وعشرين|مائتين واثنتين وعشرين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '222'],
    // R156
    [/^(?:مائتان وثلاثة وعشرون|مائتان وثلاث وعشرون|مائتين وثلاثة وعشرين|مائتين وثلاث وعشرين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '223'],
    // R157
    [/^(?:مائتان وأربعة وعشرون|مائتان وأربع وعشرون|مائتين وأربعة وعشرين|مائتين وأربع وعشرين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '224'],
    // R157
    [/^(?:مائتان وخمسة وعشرون|مائتان وخمس وعشرون|مائتين وخمسة وعشرين|مائتين وخمس وعشرين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '225'],
    // R158
    [/^(?:مائتان وستة وعشرون|مائتان وست وعشرون|مائتين وستة وعشرين|مائتين وست وعشرين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '226'],
    // R158
    [/^(?:مائتان وسبعة وعشرون|مائتان وسبع وعشرون|مائتين وسبعة وعشرين|مائتين وسبع وعشرين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '227'],
    // R159
    [/^(?:مائتان وثمانية وعشرون|مائتان وثمان وعشرون|مائتين وثمانية وعشرين|مائتين وثمان وعشرين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '228'],
    // R159
    [/^(?:مائتان وتسعة وعشرون|مائتان وتسع وعشرون|مائتين وتسعة وعشرين|مائتين وتسع وعشرين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '229'],
    // R160
    [/^(?:مائتان وثلاثون|مائتان وثلاثين|مائتين وثلاثون|مائتين وثلاثين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '230'],
    // R160
    [/^(?:مائتان وواحد وثلاثون|مائتان وواحدة وثلاثون|مائتان وإحدى وثلاثون|مائتين وواحد وثلاثين|مائتين وواحدة وثلاثين|مائتين وإحدى وثلاثين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '231'],
    // R161
    [/^(?:مائتان واثنان وثلاثون|مائتان واثنتان وثلاثون|مائتان واثنين وثلاثين|مائتان واثنتين وثلاثين|مائتين واثنان وثلاثون|مائتين واثنين وثلاثين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '232'],
    // R161
    [/^(?:مائتان وثلاثة وثلاثون|مائتان وثلاث وثلاثون|مائتان وثلاث وثلاثون|مائتين وثلاثة وثلاثين|مائتين وثلاث وثلاثين|مائتين وثلاث وثلاثين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '233'],
    // R162
    [/^(?:مائتان وأربعة وثلاثون|مائتان وأربع وثلاثون|مائتان وأربعة وثلاثين|مائتان وأربع وثلاثين|مائتين وأربعة وثلاثون|مائتين وأربعة وثلاثين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '234'],
    // R162
    [/^(?:مائتان وخمسة وثلاثون|مائتان وخمس وثلاثون|مائتان وخمسة وثلاثين|مائتان وخمس وثلاثين|مائتين وخمسة وثلاثون|مائتين وخمسة وثلاثين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '235'],
    // R163
    [/^(?:مائتان وستة وثلاثون|مائتان وست وثلاثون|مائتان وستة وثلاثين|مائتان وست وثلاثين|مائتين وستة وثلاثون|مائتين وستة وثلاثين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '236'],
    // R163
    [/^(?:مائتان وسبعة وثلاثون|مائتان وسبع وثلاثون|مائتان وسبعة وثلاثين|مائتان وسبع وثلاثين|مائتين وسبعة وثلاثون|مائتين وسبعة وثلاثين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '237'],
    // R164
    [/^(?:مائتان وثمانية وثلاثون|مائتان وثمان وثلاثون|مائتان وثمانية وثلاثين|مائتان وثمان وثلاثين|مائتين وثمانية وثلاثون|مائتين وثمانية وثلاثين)\s+(?:نقاط|نقطة|إجابات صحيحة|إجابة صحيحة|أسئلة صحيحة|سؤالا|سؤالاً)$/, '238'],
    // R164
    [/^(einhundertfünfundsechzig|einhundertsechsundsechzig|hundertundfünfundsechzig|hundertundsechsundsechzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertfünfundsechzig: '165', einhundertundfünfundsechzig: '165', einhundertsechsundsechzig: '166', einhundertundsechsundsechzig: '166', hundertundfünfundsechzig: '165', hundertundsechsundsechzig: '166' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R128
    [/^(einhundertsiebenundsechzig|einhundertachtundsechzig|hundertundsiebenundsechzig|hundertundachtundsechzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertsiebenundsechzig: '167', einhundertundsiebenundsechzig: '167', einhundertachtundsechzig: '168', einhundertundachtundsechzig: '168', hundertundsiebenundsechzig: '167', hundertundachtundsechzig: '168' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R129
    [/^(einhundertneunundsechzig|einhundertsiebzig|hundertundneunundsechzig|hundertundsiebzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertneunundsechzig: '169', einhundertundneunundsechzig: '169', einhundertsiebzig: '170', einhundertundsiebzig: '170', hundertundneunundsechzig: '169', hundertundsiebzig: '170' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R130
    [/^(einhunderteinundsiebzig|einhundertzweiundsiebzig|hundertundeinundsiebzig|hundertundzweiundsiebzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhunderteinundsiebzig: '171', einhundertundeinundsiebzig: '171', einhundertzweiundsiebzig: '172', einhundertundzweiundsiebzig: '172', hundertundeinundsiebzig: '171', hundertundzweiundsiebzig: '172' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R131
    [/^(einhundertdreiundsiebzig|einhundertvierundsiebzig|hundertunddreiundsiebzig|hundertundvierundsiebzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertdreiundsiebzig: '173', einhundertunddreiundsiebzig: '173', einhundertvierundsiebzig: '174', einhundertundvierundsiebzig: '174', hundertunddreiundsiebzig: '173', hundertundvierundsiebzig: '174' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R132
    [/^(einhundertfünfundsiebzig|einhundertsechsundsiebzig|hundertundfünfundsiebzig|hundertundsechsundsiebzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertfünfundsiebzig: '175', einhundertundfünfundsiebzig: '175', einhundertsechsundsiebzig: '176', einhundertundsechsundsiebzig: '176', hundertundfünfundsiebzig: '175', hundertundsechsundsiebzig: '176' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R133
    [/^(einhundertsiebenundsiebzig|einhundertachtundsiebzig|hundertundsiebenundsiebzig|hundertundachtundsiebzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertsiebenundsiebzig: '177', einhundertundsiebenundsiebzig: '177', einhundertachtundsiebzig: '178', einhundertundachtundsiebzig: '178', hundertundsiebenundsiebzig: '177', hundertundachtundsiebzig: '178' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R134
    [/^(einhundertneunundsiebzig|einhundertachtzig|hundertundneunundsiebzig|hundertundachtzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertneunundsiebzig: '179', einhundertundneunundsiebzig: '179', einhundertachtzig: '180', einhundertundachtzig: '180', hundertundneunundsiebzig: '179', hundertundachtzig: '180' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R135
    [/^(einhunderteinundachtzig|einhundertzweiundachtzig|hundertundeinundachtzig|hundertundzweiundachtzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhunderteinundachtzig: '181', einhundertundeinundachtzig: '181', einhundertzweiundachtzig: '182', einhundertundzweiundachtzig: '182', hundertundeinundachtzig: '181', hundertundzweiundachtzig: '182' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R136
    [/^(einhundertdreiundachtzig|einhundertvierundachtzig|hundertunddreiundachtzig|hundertundvierundachtzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertdreiundachtzig: '183', einhundertunddreiundachtzig: '183', einhundertvierundachtzig: '184', einhundertundvierundachtzig: '184', hundertunddreiundachtzig: '183', hundertundvierundachtzig: '184' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R137
    [/^(einhundertfünfundachtzig|einhundertsechsundachtzig|hundertundfünfundachtzig|hundertundsechsundachtzig|einhundertsiebenundachtzig|einhundertachtundachtzig|hundertundsiebenundachtzig|hundertundachtundachtzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertfünfundachtzig: '185', einhundertundfünfundachtzig: '185', einhundertsechsundachtzig: '186', einhundertundsechsundachtzig: '186', hundertundfünfundachtzig: '185', hundertundsechsundachtzig: '186', einhundertsiebenundachtzig: '187', einhundertundsiebenundachtzig: '187', einhundertachtundachtzig: '188', einhundertundachtundachtzig: '188', hundertundsiebenundachtzig: '187', hundertundachtundachtzig: '188' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R138
    [/^(einhundertneunundachtzig|einhundertneunzig|hundertundneunundachtzig|hundertundneunzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertneunundachtzig: '189', einhundertundneunundachtzig: '189', einhundertneunzig: '190', einhundertundneunzig: '190', hundertundneunundachtzig: '189', hundertundneunzig: '190' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R140
    [/^(einhunderteinundneunzig|einhundertzweiundneunzig|hundertundeinundneunzig|hundertundzweiundneunzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhunderteinundneunzig: '191', einhundertundeinundneunzig: '191', einhundertzweiundneunzig: '192', einhundertundzweiundneunzig: '192', hundertundeinundneunzig: '191', hundertundzweiundneunzig: '192' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R141
    [/^(einhundertdreiundneunzig|einhundertvierundneunzig|hundertunddreiundneunzig|hundertundvierundneunzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertdreiundneunzig: '193', einhundertunddreiundneunzig: '193', einhundertvierundneunzig: '194', einhundertundvierundneunzig: '194', hundertunddreiundneunzig: '193', hundertundvierundneunzig: '194' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R142
    [/^(einhundertfünfundneunzig|einhundertsechsundneunzig|hundertundfünfundneunzig|hundertundsechsundneunzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertfünfundneunzig: '195', einhundertundfünfundneunzig: '195', einhundertsechsundneunzig: '196', einhundertundsechsundneunzig: '196', hundertundfünfundneunzig: '195', hundertundsechsundneunzig: '196' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R143
    [/^(einhundertsiebenundneunzig|einhundertachtundneunzig|hundertundsiebenundneunzig|hundertundachtundneunzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertsiebenundneunzig: '197', einhundertundsiebenundneunzig: '197', einhundertachtundneunzig: '198', einhundertundachtundneunzig: '198', hundertundsiebenundneunzig: '197', hundertundachtundneunzig: '198' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R144
    [/^(einhundertneunundneunzig|zweihundert|hundertundneunundneunzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertneunundneunzig: '199', hundertundneunundneunzig: '199', zweihundert: '200' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R145
    [/^(zweihunderteins|zweihundertein|zweihundertundeins|zweihundertundein|zweihundertzwei|zweihundertundzwei)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihunderteins: '201', zweihundertein: '201', zweihundertundeins: '201', zweihundertundein: '201', zweihundertzwei: '202', zweihundertundzwei: '202' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R146
    [/^(zweihundertdrei|zweihundertunddrei|zweihundertvier|zweihundertundvier)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertdrei: '203', zweihundertunddrei: '203', zweihundertvier: '204', zweihundertundvier: '204' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R147
    [/^(zweihundertfünf|zweihundertundfünf|zweihundertsechs|zweihundertundsechs)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertfünf: '205', zweihundertundfünf: '205', zweihundertsechs: '206', zweihundertundsechs: '206' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R148
    [/^(zweihundertsieben|zweihundertundsieben|zweihundertacht|zweihundertundacht)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertsieben: '207', zweihundertundsieben: '207', zweihundertacht: '208', zweihundertundacht: '208' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R149
    [/^(zweihundertneun|zweihundertundneun|zweihundertzehn|zweihundertundzehn)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertneun: '209', zweihundertundneun: '209', zweihundertzehn: '210', zweihundertundzehn: '210' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R150
    [/^(zweihundertelf|zweihundertundelf|zweihundertzwölf|zweihundertundzwölf)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertelf: '211', zweihundertundelf: '211', zweihundertzwölf: '212', zweihundertundzwölf: '212' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R151
    [/^(zweihundertdreizehn|zweihundertunddreizehn|zweihundertvierzehn|zweihundertundvierzehn)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertdreizehn: '213', zweihundertunddreizehn: '213', zweihundertvierzehn: '214', zweihundertundvierzehn: '214' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R152
    [/^(zweihundertfünfzehn|zweihundertundfünfzehn|zweihundertsechzehn|zweihundertundsechzehn)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertfünfzehn: '215', zweihundertundfünfzehn: '215', zweihundertsechzehn: '216', zweihundertundsechzehn: '216' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R153
    [/^(zweihundertsiebzehn|zweihundertundsiebzehn|zweihundertachtzehn|zweihundertundachtzehn)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertsiebzehn: '217', zweihundertundsiebzehn: '217', zweihundertachtzehn: '218', zweihundertundachtzehn: '218' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R154
    [/^(zweihundertneunzehn|zweihundertundneunzehn|zweihundertzwanzig|zweihundertundzwanzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertneunzehn: '219', zweihundertundneunzehn: '219', zweihundertzwanzig: '220', zweihundertundzwanzig: '220' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R155
    [/^(zweihunderteinundzwanzig|zweihundertundeinundzwanzig|zweihundertzweiundzwanzig|zweihundertundzweiundzwanzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihunderteinundzwanzig: '221', zweihundertundeinundzwanzig: '221', zweihundertzweiundzwanzig: '222', zweihundertundzweiundzwanzig: '222' } as Record<string, string>)[w.toLowerCase()] ?? _m],
    // R156
    [/^(zweihundertdreiundzwanzig|zweihundertunddreiundzwanzig|zweihundertvierundzwanzig|zweihundertundvierundzwanzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertdreiundzwanzig: '223', zweihundertunddreiundzwanzig: '223', zweihundertvierundzwanzig: '224', zweihundertundvierundzwanzig: '224' } as Record<string, string>)[w.toLowerCase()] ?? _m],
    // R157
    [/^(zweihundertfünfundzwanzig|zweihundertundfünfundzwanzig|zweihundertsechsundzwanzig|zweihundertundsechsundzwanzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertfünfundzwanzig: '225', zweihundertundfünfundzwanzig: '225', zweihundertsechsundzwanzig: '226', zweihundertundsechsundzwanzig: '226' } as Record<string, string>)[w.toLowerCase()] ?? _m],
    // R158
    [/^(zweihundertsiebenundzwanzig|zweihundertundsiebenundzwanzig|zweihundertachtundzwanzig|zweihundertundachtundzwanzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertsiebenundzwanzig: '227', zweihundertundsiebenundzwanzig: '227', zweihundertachtundzwanzig: '228', zweihundertundachtundzwanzig: '228' } as Record<string, string>)[w.toLowerCase()] ?? _m],
    // R159
    [/^(zweihundertneunundzwanzig|zweihundertundneunundzwanzig|zweihundertdreißig|zweihundertunddreißig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertneunundzwanzig: '229', zweihundertundneunundzwanzig: '229', zweihundertdreißig: '230', zweihundertunddreißig: '230' } as Record<string, string>)[w.toLowerCase()] ?? _m],
    // R160
    [/^(zweihunderteinunddreißig|zweihundertundeinunddreißig|zweihundertzweiunddreißig|zweihundertundzweiunddreißig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihunderteinunddreißig: '231', zweihundertundeinunddreißig: '231', zweihundertzweiunddreißig: '232', zweihundertundzweiunddreißig: '232' } as Record<string, string>)[w.toLowerCase()] ?? _m],
    // R161
    [/^(zweihundertdreiunddreißig|zweihundertunddreiunddreißig|zweihundertvierunddreißig|zweihundertundvierunddreißig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertdreiunddreißig: '233', zweihundertunddreiunddreißig: '233', zweihundertvierunddreißig: '234', zweihundertundvierunddreißig: '234' } as Record<string, string>)[w.toLowerCase()] ?? _m],
    // R162
    [/^(zweihundertfünfunddreißig|zweihundertundfünfunddreißig|zweihundertsechsunddreißig|zweihundertundsechsunddreißig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertfünfunddreißig: '235', zweihundertundfünfunddreißig: '235', zweihundertsechsunddreißig: '236', zweihundertundsechsunddreißig: '236' } as Record<string, string>)[w.toLowerCase()] ?? _m],
    // R163
    [/^(zweihundertsiebenunddreißig|zweihundertundsiebenunddreißig|zweihundertachtunddreißig|zweihundertundachtunddreißig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ zweihundertsiebenunddreißig: '237', zweihundertundsiebenunddreißig: '237', zweihundertachtunddreißig: '238', zweihundertundachtunddreißig: '238' } as Record<string, string>)[w.toLowerCase()] ?? _m],
    // R164
    [/^(einhundertdreiundsechzig|einhundertvierundsechzig|hundertunddreiundsechzig|hundertundvierundsechzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertdreiundsechzig: '163', einhundertvierundsechzig: '164', hundertunddreiundsechzig: '163', hundertundvierundsechzig: '164' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R127
    [/^(einhundertsiebenundvierzig|einhundertachtundvierzig|hundertundsiebenundvierzig|hundertundachtundvierzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertsiebenundvierzig: '147', einhundertachtundvierzig: '148', hundertundsiebenundvierzig: '147', hundertundachtundvierzig: '148' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R119
    [/^(einhundertelf|einhundertzwölf|hundertundelf|hundertundzwölf)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einhundertelf: '111', einhundertzwölf: '112', hundertundelf: '111', hundertundzwölf: '112' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R101
    [/^(einundneunzig|zweiundneunzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ einundneunzig: '91', zweiundneunzig: '92' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R91
    [/^(dreiundsiebzig|vierundsiebzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ dreiundsiebzig: '73', vierundsiebzig: '74' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R82
    [/^(neunundsechzig|siebzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ neunundsechzig: '69', siebzig: '70' } as Record<string, string>)[w.toLowerCase()] ?? _m],
    // R80
    [/^(?:dreiundsechzig|vierundsechzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string) => _m.toLowerCase().startsWith('drei') ? '63' : '64'],
    // R78
    [/^(sechsundsechzig|siebenundsechzig)\s+(?:punkte?n?|richtige\s+antworten|richtige\s+fragen)\.?$/i, (_m: string, w: string) => ({ sechsundsechzig: '66', siebenundsechzig: '67' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R79
    [/^(أربعة|اربعة|خمسة|خمس|ستة|ست|سبعة|سبع)\s+(?:نجوم|نقاط)$/, (_m: string, w: string) => ({ 'أربعة': '4', 'اربعة': '4', 'خمسة': '5', 'خمس': '5', 'ستة': '6', 'ست': '6', 'سبعة': '7', 'سبع': '7' } as Record<string, string>)[w] ?? w],
    // R57: أربعة نجوم; R58: خمسة نجوم
    [/^(ستون|سبعون|ثمانون|تسعون)\s+(?:بالمئة|بالمائة|في المئة|في المائة)$/, (_m: string, w: string) => ({ 'ستون': '60', 'سبعون': '70', 'ثمانون': '80', 'تسعون': '90' } as Record<string, string>)[w] ?? w],
    // R53: ثمانون بالمئة; R54: ثمانون في المئة accuracy
    [/^(?:achtzig|neunzig|sechzig|siebzig)\s+prozent$/i, (_m: string) => ({ achtzig: '80', neunzig: '90', sechzig: '60', siebzig: '70' } as Record<string, string>)[_m.split(/\s+/)[0].toLowerCase()] ?? _m],
    // R51: achtzig Prozent
    [/^(null|eins|ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|dreizehn|vierzehn|fünfzehn|sechzehn|siebzehn|achtzehn|neunzehn|zwanzig|einundzwanzig|zweiundzwanzig|fünfundzwanzig|sechsundzwanzig|siebenundzwanzig|dreißig|einunddreißig|zweiunddreißig|dreiunddreißig|vierzig|vierunddreißig|fünfunddreißig|sechsunddreißig|siebenunddreißig|achtunddreißig|neununddreißig|einundvierzig|zweiundvierzig|dreiundvierzig|vierundvierzig|fünfundvierzig|sechsundvierzig|siebenundvierzig|achtundvierzig|neunundvierzig|einundfünfzig|vierundfünfzig|fünfundfünfzig|sechsundfünfzig|siebenundfünfzig|achtundfünfzig|neunundfünfzig|zweiundfünfzig|dreiundfünfzig|fünfzig|sechzig|siebzig|achtzig|neunzig)(?:\s+(?:punkte?n?|points?|pts\.?|sterne|stars?|richtige\s+antworten|richtige\s+fragen|correct\s+answers|نقاط|نقطة|نجوم|إجابات\s+صحيحة))?\.?$/i, (_m: string, w: string) => ({ null: '0', eins: '1', ein: '1', zwei: '2', drei: '3', vier: '4', 'fünf': '5', sechs: '6', sieben: '7', acht: '8', neun: '9', zehn: '10', elf: '11', 'zwölf': '12', dreizehn: '13', vierzehn: '14', 'fünfzehn': '15', sechzehn: '16', siebzehn: '17', achtzehn: '18', neunzehn: '19', zwanzig: '20', einundzwanzig: '21', zweiundzwanzig: '22', 'fünfundzwanzig': '25', sechsundzwanzig: '26', siebenundzwanzig: '27', 'dreißig': '30', 'einunddreißig': '31', 'zweiunddreißig': '32', 'dreiunddreißig': '33', vierzig: '40', 'vierunddreißig': '34', 'fünfunddreißig': '35', 'sechsunddreißig': '36', 'siebenunddreißig': '37', 'achtunddreißig': '38', 'neununddreißig': '39', einundvierzig: '41', zweiundvierzig: '42', dreiundvierzig: '43', vierundvierzig: '44', 'fünfundvierzig': '45', sechsundvierzig: '46', siebenundvierzig: '47', achtundvierzig: '48', neunundvierzig: '49', einundfünfzig: '51', vierundfünfzig: '54', fünfundfünfzig: '55', sechsundfünfzig: '56', siebenundfünfzig: '57', achtundfünfzig: '58', neunundfünfzig: '59', zweiundfünfzig: '52', dreiundfünfzig: '53', 'fünfzig': '50', sechzig: '60', siebzig: '70', achtzig: '80', neunzig: '90' } as Record<string, string>)[w.toLowerCase()] ?? w],
    [/^(?:ألف|الف)(?:\s+(?:مرة|مرات))?\.?$/, '1000'],
    [/^(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty)(?:\s+(?:correct\s+answers|points?|stars?))?\.?$/i, (_m: string, w: string) => ({ zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12', twenty: '20' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R59: eight correct answers // R48: ألف
    [/^(اثنان وعشرون مليارا ونصف|zweiundzwanzigeinhalb milliarden|اثنان وعشرون تريليونا|zweiundzwanzig billionen|١٨٫٥ مليار|18٫5 مليار|18\.5 مليار|18,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اثنان وعشرون مليارا ونصف': '22500000000', 'zweiundzwanzigeinhalb milliarden': '22500000000', 'اثنان وعشرون تريليونا': '22000000000000', 'zweiundzwanzig billionen': '22000000000000', '١٨٫٥ مليار': '18500000000', '18٫5 مليار': '18500000000', '18.5 مليار': '18500000000', '18,5 مليار': '18500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R77
    [/^(ثلاثة وعشرون مليارا ونصف|dreiundzwanzigeinhalb milliarden|ثلاثة وعشرون تريليونا|dreiundzwanzig billionen|١٩٫٥ مليار|19٫5 مليار|19\.5 مليار|19,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثلاثة وعشرون مليارا ونصف': '23500000000', 'dreiundzwanzigeinhalb milliarden': '23500000000', 'ثلاثة وعشرون تريليونا': '23000000000000', 'dreiundzwanzig billionen': '23000000000000', '١٩٫٥ مليار': '19500000000', '19٫5 مليار': '19500000000', '18.5 مليار': '19500000000', '19,5 مليار': '19500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R78
    [/^(أربعة وعشرون مليارا ونصف|vierundzwanzigeinhalb milliarden|أربعة وعشرون تريليونا|vierundzwanzig billionen|٢٠٫٥ مليار|20٫5 مليار|20\.5 مليار|20,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'أربعة وعشرون مليارا ونصف': '24500000000', 'vierundzwanzigeinhalb milliarden': '24500000000', 'أربعة وعشرون تريليونا': '24000000000000', 'vierundzwanzig billionen': '24000000000000', '٢٠٫٥ مليار': '20500000000', '20٫5 مليار': '20500000000', '20.5 مليار': '20500000000', '20,5 مليار': '20500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R79
    [/^(ستة وعشرون مليارا ونصف|sechsundzwanzigeinhalb milliarden|ستة وعشرون تريليونا|sechsundzwanzig billionen|٢٢٫٥ مليار|22٫5 مليار|22\.5 مليار|22,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ستة وعشرون مليارا ونصف': '26500000000', 'sechsundzwanzigeinhalb milliarden': '26500000000', 'ستة وعشرون تريليونا': '26000000000000', 'sechsundzwanzig billionen': '26000000000000', '٢٢٫٥ مليار': '22500000000', '22٫5 مليار': '22500000000', '22.5 مليار': '22500000000', '22,5 مليار': '22500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R81
    [/^(سبعة وعشرون مليارا ونصف|siebenundzwanzigeinhalb milliarden|سبعة وعشرون تريليونا|siebenundzwanzig billionen|٢٣٫٥ مليار|23٫5 مليار|23\.5 مليار|23,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'سبعة وعشرون مليارا ونصف': '27500000000', 'siebenundzwanzigeinhalb milliarden': '27500000000', 'سبعة وعشرون تريليونا': '27000000000000', 'siebenundzwanzig billionen': '27000000000000', '٢٣٫٥ مليار': '23500000000', '23٫5 مليار': '23500000000', '22.5 مليار': '23500000000', '23,5 مليار': '23500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R82
    [/^(ثمانية وعشرون مليارا ونصف|تمانية وعشرون مليارا ونصف|achtundzwanzigeinhalb milliarden|ثمانية وعشرون تريليونا|تمانية وعشرون تريليونا|achtundzwanzig billionen|٢٤٫٥ مليار|24٫5 مليار|24\.5 مليار|24,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثمانية وعشرون مليارا ونصف': '28500000000', 'تمانية وعشرون مليارا ونصف': '28500000000', 'achtundzwanzigeinhalb milliarden': '28500000000', 'ثمانية وعشرون تريليونا': '28000000000000', 'تمانية وعشرون تريليونا': '28000000000000', 'achtundzwanzig billionen': '28000000000000', '٢٤٫٥ مليار': '24500000000', '24٫5 مليار': '24500000000', '24.5 مليار': '24500000000', '24,5 مليار': '24500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R83
    [/^(تسعة وعشرون مليارا ونصف|neunundzwanzigeinhalb milliarden|تسعة وعشرون تريليونا|neunundzwanzig billionen|٢٥٫٥ مليار|25٫5 مليار|25\.5 مليار|25,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تسعة وعشرون مليارا ونصف': '29500000000', 'neunundzwanzigeinhalb milliarden': '29500000000', 'تسعة وعشرون تريليونا': '29000000000000', 'neunundzwanzig billionen': '29000000000000', '٢٥٫٥ مليار': '25500000000', '25٫5 مليار': '25500000000', '25.5 مليار': '25500000000', '25,5 مليار': '25500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R84
    [/^(تلاتين مليارا ونصف|ثلاثون مليارا ونصف|dreißigeinhalb milliarden|تلاتين تريليونا|ثلاثون تريليونا|dreißig billionen|٢٦٫٥ مليار|26٫5 مليار|26\.5 مليار|26,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تلاتين مليارا ونصف': '30500000000', 'ثلاثون مليارا ونصف': '30500000000', 'dreißigeinhalb milliarden': '30500000000', 'تلاتين تريليونا': '30000000000000', 'ثلاثون تريليونا': '30000000000000', 'dreißig billionen': '30000000000000', '٢٦٫٥ مليار': '26500000000', '26٫5 مليار': '26500000000', '26.5 مليار': '26500000000', '26,5 مليار': '26500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R85
    [/^(واحد وتلاتين مليارا ونصف|واحد وثلاثون مليارا ونصف|einunddreißigeinhalb milliarden|واحد وتلاتين تريليونا|واحد وثلاثون تريليونا|einunddreißig billionen|٢٧٫٥ مليار|27٫5 مليار|27\.5 مليار|27,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'واحد وتلاتين مليارا ونصف': '31500000000', 'واحد وثلاثون مليارا ونصف': '31500000000', 'einunddreißigeinhalb milliarden': '31500000000', 'واحد وتلاتين تريليونا': '31000000000000', 'واحد وثلاثون تريليونا': '31000000000000', 'einunddreißig billionen': '31000000000000', '٢٧٫٥ مليار': '27500000000', '27٫5 مليار': '27500000000', '27.5 مليار': '27500000000', '27,5 مليار': '27500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R86
    [/^(اتنين وتلاتين مليارا ونصف|اثنان وثلاثون مليارا ونصف|zweiunddreißigeinhalb milliarden|اتنين وتلاتين تريليونا|اثنان وثلاثون تريليونا|zweiunddreißig billionen|٢٨٫٥ مليار|28٫5 مليار|28\.5 مليار|28,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اتنين وتلاتين مليارا ونصف': '32500000000', 'اثنان وثلاثون مليارا ونصف': '32500000000', 'zweiunddreißigeinhalb milliarden': '32500000000', 'اتنين وتلاتين تريليونا': '32000000000000', 'اثنان وثلاثون تريليونا': '32000000000000', 'zweiunddreißig billionen': '32000000000000', '٢٨٫٥ مليار': '28500000000', '28٫5 مليار': '28500000000', '28.5 مليار': '28500000000', '28,5 مليار': '28500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R87
    [/^(سبعة وتلاتين مليارا ونصف|سبعة وثلاثون مليارا ونصف|siebenunddreißigeinhalb milliarden|سبعة وتلاتين تريليونا|سبعة وثلاثون تريليونا|siebenunddreißig billionen|٣٣٫٥ مليار|33٫5 مليار|33\.5 مليار|33,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'سبعة وتلاتين مليارا ونصف': '37500000000', 'سبعة وثلاثون مليارا ونصف': '37500000000', 'siebenunddreißigeinhalb milliarden': '37500000000', 'سبعة وتلاتين تريليونا': '37000000000000', 'سبعة وثلاثون تريليونا': '37000000000000', 'siebenunddreißig billionen': '37000000000000', '٣٣٫٥ مليار': '33500000000', '33٫5 مليار': '33500000000', '33.5 مليار': '33500000000', '33,5 مليار': '33500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R92
    [/^(تمانية وتلاتين مليارا ونصف|ثمانية وثلاثون مليارا ونصف|achtunddreißigeinhalb milliarden|تمانية وتلاتين تريليونا|ثمانية وثلاثون تريليونا|achtunddreißig billionen|٣٤٫٥ مليار|34٫5 مليار|34\.5 مليار|34,5 مليار|٣٨٫٥ مليار|38٫5 مليار|38\.5 مليار|38,5 مليار|تسعة وتلاتين مليارا ونصف|تسعة وثلاثون مليارا ونصف|neununddreißigeinhalb milliarden|تسعة وتلاتين تريليونا|تسعة وثلاثون تريليونا|neununddreißig billionen|٣٩٫٥ مليار|39٫5 مليار|39\.5 مليار|39,5 مليار|أربعين مليارا ونصف|أربعون مليارا ونصف|vierzigeinhalb milliarden|أربعين تريليونا|أربعون تريليونا|vierzig billionen|٤٠٫٥ مليار|40٫5 مليار|40\.5 مليار|40,5 مليار|واحد وأربعين مليارا ونصف|واحد وأربعون مليارا ونصف|einundvierzigeinhalb milliarden|واحد وأربعين تريليونا|واحد وأربعون تريليونا|einundvierzig billionen|٤١٫٥ مليار|41٫5 مليار|41\.5 مليار|41,5 مليار|اتنين وأربعين مليارا ونصف|اتنين وأربعون مليارا ونصف|اثنان وأربعون مليارا ونصف|zweiundvierzigeinhalb milliarden|اتنين وأربعين تريليونا|اتنين وأربعون تريليونا|اثنان وأربعون تريليونا|zweiundvierzig billionen|٤٢٫٥ مليار|42٫5 مليار|42\.5 مليار|42,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تمانية وتلاتين مليارا ونصف': '38500000000', 'ثمانية وثلاثون مليارا ونصف': '38500000000', 'achtunddreißigeinhalb milliarden': '38500000000', 'تمانية وتلاتين تريليونا': '38000000000000', 'ثمانية وثلاثون تريليونا': '38000000000000', 'achtunddreißig billionen': '38000000000000', '٣٤٫٥ مليار': '34500000000', '34٫5 مليار': '34500000000', '34.5 مليار': '34500000000', '34,5 مليار': '34500000000', '٣٨٫٥ مليار': '38500000000', '38٫5 مليار': '38500000000', '38.5 مليار': '38500000000', '38,5 مليار': '38500000000', 'تسعة وتلاتين مليارا ونصف': '39500000000', 'تسعة وثلاثون مليارا ونصف': '39500000000', 'neununddreißigeinhalb milliarden': '39500000000', 'تسعة وتلاتين تريليونا': '39000000000000', 'تسعة وثلاثون تريليونا': '39000000000000', 'neununddreißig billionen': '39000000000000', '٣٩٫٥ مليار': '39500000000', '39٫5 مليار': '39500000000', '39.5 مليار': '39500000000', '39,5 مليار': '39500000000', 'أربعين مليارا ونصف': '40500000000', 'أربعون مليارا ونصف': '40500000000', 'vierzigeinhalb milliarden': '40500000000', 'أربعين تريليونا': '40000000000000', 'أربعون تريليونا': '40000000000000', 'vierzig billionen': '40000000000000', '٤٠٫٥ مليار': '40500000000', '40٫5 مليار': '40500000000', '40.5 مليار': '40500000000', '40,5 مليار': '40500000000', 'واحد وأربعين مليارا ونصف': '41500000000', 'واحد وأربعون مليارا ونصف': '41500000000', 'einundvierzigeinhalb milliarden': '41500000000', 'واحد وأربعين تريليونا': '41000000000000', 'واحد وأربعون تريليونا': '41000000000000', 'einundvierzig billionen': '41000000000000', '٤١٫٥ مليار': '41500000000', '41٫5 مليار': '41500000000', '41.5 مليار': '41500000000', '41,5 مليار': '41500000000', 'اتنين وأربعين مليارا ونصف': '42500000000', 'اتنين وأربعون مليارا ونصف': '42500000000', 'اثنان وأربعون مليارا ونصف': '42500000000', 'zweiundvierzigeinhalb milliarden': '42500000000', 'اتنين وأربعين تريليونا': '42000000000000', 'اتنين وأربعون تريليونا': '42000000000000', 'اثنان وأربعون تريليونا': '42000000000000', 'zweiundvierzig billionen': '42000000000000', '٤٢٫٥ مليار': '42500000000', '42٫5 مليار': '42500000000', '42.5 مليار': '42500000000', '42,5 مليار': '42500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R93
    [/^(تلاتة وأربعين مليارا ونصف|تلاتة وأربعون مليارا ونصف|ثلاثة وأربعون مليارا ونصف|ثلاثة وأربعين مليارا ونصف|dreiundvierzigeinhalb milliarden|تلاتة وأربعين تريليونا|ثلاثة وأربعون تريليونا|dreiundvierzig billionen|٤٣٫٥ مليار|43٫5 مليار|43\.5 مليار|43,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تلاتة وأربعين مليارا ونصف': '43500000000', 'تلاتة وأربعون مليارا ونصف': '43500000000', 'ثلاثة وأربعون مليارا ونصف': '43500000000', 'ثلاثة وأربعين مليارا ونصف': '43500000000', 'dreiundvierzigeinhalb milliarden': '43500000000', 'تلاتة وأربعين تريليونا': '43000000000000', 'ثلاثة وأربعون تريليونا': '43000000000000', 'dreiundvierzig billionen': '43000000000000', '٤٣٫٥ مليار': '43500000000', '43٫5 مليار': '43500000000', '43.5 مليار': '43500000000', '43,5 مليار': '43500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R98: تلاتة وأربعين مليارا ونصف 43.5B
    [/^(أربعة وأربعين مليارا ونصف|أربعة وأربعون مليارا ونصف|اربعة وأربعون مليارا ونصف|اربعة وأربعين مليارا ونصف|vierundvierzigeinhalb milliarden|أربعة وأربعين تريليونا|أربعة وأربعون تريليونا|vierundvierzig billionen|٤٤٫٥ مليار|44٫5 مليار|44\.5 مليار|44,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'أربعة وأربعين مليارا ونصف': '44500000000', 'أربعة وأربعون مليارا ونصف': '44500000000', 'اربعة وأربعون مليارا ونصف': '44500000000', 'اربعة وأربعين مليارا ونصف': '44500000000', 'vierundvierzigeinhalb milliarden': '44500000000', 'أربعة وأربعين تريليونا': '44000000000000', 'أربعة وأربعون تريليونا': '44000000000000', 'vierundvierzig billionen': '44000000000000', '٤٤٫٥ مليار': '44500000000', '44٫5 مليار': '44500000000', '44.5 مليار': '44500000000', '44,5 مليار': '44500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R99
    [/^(خمسة وأربعين مليارا ونصف|خمسة وأربعون مليارا ونصف|خمسه وأربعون مليارا ونصف|خمسه وأربعين مليارا ونصف|fünfundvierzigeinhalb milliarden|خمسة وأربعين تريليونا|خمسة وأربعون تريليونا|fünfundvierzig billionen|٤٥٫٥ مليار|45٫5 مليار|45\.5 مليار|45,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'خمسة وأربعين مليارا ونصف': '45500000000', 'خمسة وأربعون مليارا ونصف': '45500000000', 'خمسه وأربعون مليارا ونصف': '45500000000', 'خمسه وأربعين مليارا ونصف': '45500000000', 'fünfundvierzigeinhalb milliarden': '45500000000', 'خمسة وأربعين تريليونا': '45000000000000', 'خمسة وأربعون تريليونا': '45000000000000', 'fünfundvierzig billionen': '45000000000000', '٤٥٫٥ مليار': '45500000000', '45٫5 مليار': '45500000000', '45.5 مليار': '45500000000', '45,5 مليار': '45500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R100
    [/^(ستة وأربعين مليارا ونصف|ستة وأربعون مليارا ونصف|سته وأربعون مليارا ونصف|سته وأربعين مليارا ونصف|sechsundvierzigeinhalb milliarden|ستة وأربعين تريليونا|ستة وأربعون تريليونا|sechsundvierzig billionen|٤٦٫٥ مليار|46٫5 مليار|46\.5 مليار|46,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ستة وأربعين مليارا ونصف': '46500000000', 'ستة وأربعون مليارا ونصف': '46500000000', 'سته وأربعون مليارا ونصف': '46500000000', 'سته وأربعين مليارا ونصف': '46500000000', 'sechsundvierzigeinhalb milliarden': '46500000000', 'ستة وأربعين تريليونا': '46000000000000', 'ستة وأربعون تريليونا': '46000000000000', 'sechsundvierzig billionen': '46000000000000', '٤٦٫٥ مليار': '46500000000', '46٫5 مليار': '46500000000', '46.5 مليار': '46500000000', '46,5 مليار': '46500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R101
    [/^(سبعة وأربعين مليارا ونصف|سبعة وأربعون مليارا ونصف|سبعه وأربعون مليارا ونصف|سبعه وأربعين مليارا ونصف|siebenundvierzigeinhalb milliarden|سبعة وأربعين تريليونا|سبعة وأربعون تريليونا|siebenundvierzig billionen|٤٧٫٥ مليار|47٫5 مليار|47\.5 مليار|47,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'سبعة وأربعين مليارا ونصف': '47500000000', 'سبعة وأربعون مليارا ونصف': '47500000000', 'سبعه وأربعون مليارا ونصف': '47500000000', 'سبعه وأربعين مليارا ونصف': '47500000000', 'siebenundvierzigeinhalb milliarden': '47500000000', 'سبعة وأربعين تريليونا': '47000000000000', 'سبعة وأربعون تريليونا': '47000000000000', 'siebenundvierzig billionen': '47000000000000', '٤٧٫٥ مليار': '47500000000', '47٫5 مليار': '47500000000', '47.5 مليار': '47500000000', '47,5 مليار': '47500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R102
    [/^(تمانية وأربعين مليارا ونصف|ثمانية وأربعين مليارا ونصف|ثمانية وأربعون مليارا ونصف|ثمانيه وأربعون مليارا ونصف|ثمانيه وأربعين مليارا ونصف|achtundvierzigeinhalb milliarden|تمانية وأربعين تريليونا|ثمانية وأربعين تريليونا|ثمانية وأربعون تريليونا|achtundvierzig billionen|٤٨٫٥ مليار|48٫5 مليار|48\.5 مليار|48,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تمانية وأربعين مليارا ونصف': '48500000000', 'ثمانية وأربعين مليارا ونصف': '48500000000', 'ثمانية وأربعون مليارا ونصف': '48500000000', 'ثمانيه وأربعون مليارا ونصف': '48500000000', 'ثمانيه وأربعين مليارا ونصف': '48500000000', 'achtundvierzigeinhalb milliarden': '48500000000', 'تمانية وأربعين تريليونا': '48000000000000', 'ثمانية وأربعين تريليونا': '48000000000000', 'ثمانية وأربعون تريليونا': '48000000000000', 'achtundvierzig billionen': '48000000000000', '٤٨٫٥ مليار': '48500000000', '48٫5 مليار': '48500000000', '48.5 مليار': '48500000000', '48,5 مليار': '48500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R103
    [/^(تسعة وأربعين مليارا ونصف|تسعة وأربعون مليارا ونصف|تسعه وأربعون مليارا ونصف|تسعه وأربعين مليارا ونصف|neunundvierzigeinhalb milliarden|تسعة وأربعين تريليونا|تسعة وأربعون تريليونا|neunundvierzig billionen|٤٩٫٥ مليار|49٫5 مليار|49\.5 مليار|49,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تسعة وأربعين مليارا ونصف': '49500000000', 'تسعة وأربعون مليارا ونصف': '49500000000', 'تسعه وأربعون مليارا ونصف': '49500000000', 'تسعه وأربعين مليارا ونصف': '49500000000', 'neunundvierzigeinhalb milliarden': '49500000000', 'تسعة وأربعين تريليونا': '49000000000000', 'تسعة وأربعون تريليونا': '49000000000000', 'neunundvierzig billionen': '49000000000000', '٤٩٫٥ مليار': '49500000000', '49٫5 مليار': '49500000000', '49.5 مليار': '49500000000', '49,5 مليار': '49500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R104
    [/^(خمسين مليارا ونصف|خمسون مليارا ونصف|خمسون مليارا ونصف|خمسين مليارا ونصف|fünfzigeinhalb milliarden|خمسين تريليونا|خمسون تريليونا|fünfzig billionen|٥٠٫٥ مليار|50٫5 مليار|50\.5 مليار|50,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'خمسين مليارا ونصف': '50500000000', 'خمسون مليارا ونصف': '50500000000', 'fünfzigeinhalb milliarden': '50500000000', 'خمسين تريليونا': '50000000000000', 'خمسون تريليونا': '50000000000000', 'fünfzig billionen': '50000000000000', '٥٠٫٥ مليار': '50500000000', '50٫5 مليار': '50500000000', '49.5 مليار': '50500000000', '50,5 مليار': '50500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R105
    [/^(اتنين وخمسين مليارا ونصف|اثنان وخمسون مليارا ونصف|zweiundfünfzigeinhalb milliarden|اتنين وخمسين تريليونا|اثنان وخمسون تريليونا|zweiundfünfzig billionen|٥٢٫٥ مليار|52٫5 مليار|52\.5 مليار|52,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اتنين وخمسين مليارا ونصف': '52500000000', 'اثنان وخمسون مليارا ونصف': '52500000000', 'zweiundfünfzigeinhalb milliarden': '52500000000', 'اتنين وخمسين تريليونا': '52000000000000', 'اثنان وخمسون تريليونا': '52000000000000', 'zweiundfünfzig billionen': '52000000000000', '٥٢٫٥ مليار': '52500000000', '52٫5 مليار': '52500000000', '51.5 مليار': '52500000000', '52,5 مليار': '52500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R107
    [/^(تلاتة وخمسين مليارا ونصف|ثلاثة وخمسون مليارا ونصف|dreiundfünfzigeinhalb milliarden|تلاتة وخمسين تريليونا|ثلاثة وخمسون تريليونا|dreiundfünfzig billionen|٥٣٫٥ مليار|53٫5 مليار|53\.5 مليار|53,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تلاتة وخمسين مليارا ونصف': '53500000000', 'ثلاثة وخمسون مليارا ونصف': '53500000000', 'dreiundfünfzigeinhalb milliarden': '53500000000', 'تلاتة وخمسين تريليونا': '53000000000000', 'ثلاثة وخمسون تريليونا': '53000000000000', 'dreiundfünfzig billionen': '53000000000000', '٥٣٫٥ مليار': '53500000000', '53٫5 مليار': '53500000000', '51.5 مليار': '53500000000', '53,5 مليار': '53500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R108
    [/^(أربعة وخمسين مليارا ونصف|أربعة وخمسون مليارا ونصف|vierundfünfzigeinhalb milliarden|أربعة وخمسين تريليونا|أربعة وخمسون تريليونا|vierundfünfzig billionen|٥٤٫٥ مليار|54٫5 مليار|54\.5 مليار|54,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'أربعة وخمسين مليارا ونصف': '54500000000', 'أربعة وخمسون مليارا ونصف': '54500000000', 'vierundfünfzigeinhalb milliarden': '54500000000', 'أربعة وخمسين تريليونا': '54000000000000', 'أربعة وخمسون تريليونا': '54000000000000', 'vierundfünfzig billionen': '54000000000000', '٥٤٫٥ مليار': '54500000000', '54٫5 مليار': '54500000000', '54.5 مليار': '54500000000', '54,5 مليار': '54500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R109
    [/^(خمسة وخمسين مليارا ونصف|خمسة وخمسون مليارا ونصف|fünfundfünfzigeinhalb milliarden|خمسة وخمسين تريليونا|خمسة وخمسون تريليونا|fünfundfünfzig billionen|٥٥٫٥ مليار|55٫5 مليار|55\.5 مليار|55,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'خمسة وخمسين مليارا ونصف': '55500000000', 'خمسة وخمسون مليارا ونصف': '55500000000', 'fünfundfünfzigeinhalb milliarden': '55500000000', 'خمسة وخمسين تريليونا': '55000000000000', 'خمسة وخمسون تريليونا': '55000000000000', 'fünfundfünfzig billionen': '55000000000000', '٥٥٫٥ مليار': '55500000000', '55٫5 مليار': '55500000000', '55.5 مليار': '55500000000', '55,5 مليار': '55500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R110
    [/^(ستة وخمسين مليارا ونصف|ستة وخمسون مليارا ونصف|sechsundfünfzigeinhalb milliarden|ستة وخمسين تريليونا|ستة وخمسون تريليونا|sechsundfünfzig billionen|٥٦٫٥ مليار|56٫5 مليار|56\.5 مليار|56,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ستة وخمسين مليارا ونصف': '56500000000', 'ستة وخمسون مليارا ونصف': '56500000000', 'sechsundfünfzigeinhalb milliarden': '56500000000', 'ستة وخمسين تريليونا': '56000000000000', 'ستة وخمسون تريليونا': '56000000000000', 'sechsundfünfzig billionen': '56000000000000', '٥٦٫٥ مليار': '56500000000', '56٫5 مليار': '56500000000', '56.5 مليار': '56500000000', '56,5 مليار': '56500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R111
    [/^(سبعة وخمسين مليارا ونصف|سبعة وخمسون مليارا ونصف|siebenundfünfzigeinhalb milliarden|سبعة وخمسين تريليونا|سبعة وخمسون تريليونا|siebenundfünfzig billionen|٥٧٫٥ مليار|57٫5 مليار|57\.5 مليار|57,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'سبعة وخمسين مليارا ونصف': '57500000000', 'سبعة وخمسون مليارا ونصف': '57500000000', 'siebenundfünfzigeinhalb milliarden': '57500000000', 'سبعة وخمسين تريليونا': '57000000000000', 'سبعة وخمسون تريليونا': '57000000000000', 'siebenundfünfzig billionen': '57000000000000', '٥٧٫٥ مليار': '57500000000', '57٫5 مليار': '57500000000', '57.5 مليار': '57500000000', '57,5 مليار': '57500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R112
    [/^(تمانية وخمسين مليارا ونصف|ثمانية وخمسين مليارا ونصف|ثمانية وخمسون مليارا ونصف|achtundfünfzigeinhalb milliarden|تمانية وخمسين تريليونا|ثمانية وخمسين تريليونا|ثمانية وخمسون تريليونا|achtundfünfzig billionen|٥٨٫٥ مليار|58٫5 مليار|58\.5 مليار|58,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تمانية وخمسين مليارا ونصف': '58500000000', 'ثمانية وخمسين مليارا ونصف': '58500000000', 'ثمانية وخمسون مليارا ونصف': '58500000000', 'achtundfünfzigeinhalb milliarden': '58500000000', 'تمانية وخمسين تريليونا': '58000000000000', 'ثمانية وخمسين تريليونا': '58000000000000', 'ثمانية وخمسون تريليونا': '58000000000000', 'achtundfünfzig billionen': '58000000000000', '٥٨٫٥ مليار': '58500000000', '58٫5 مليار': '58500000000', '58.5 مليار': '58500000000', '58,5 مليار': '58500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R113
    [/^(تسعة وخمسين مليارا ونصف|تسعة وخمسون مليارا ونصف|neunundfünfzigeinhalb milliarden|تسعة وخمسين تريليونا|تسعة وخمسون تريليونا|neunundfünfzig billionen|٥٩٫٥ مليار|59٫5 مليار|59\.5 مليار|59,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تسعة وخمسين مليارا ونصف': '59500000000', 'تسعة وخمسون مليارا ونصف': '59500000000', 'neunundfünfzigeinhalb milliarden': '59500000000', 'تسعة وخمسين تريليونا': '59000000000000', 'تسعة وخمسون تريليونا': '59000000000000', 'neunundfünfzig billionen': '59000000000000', '٥٩٫٥ مليار': '59500000000', '59٫5 مليار': '59500000000', '59.5 مليار': '59500000000', '59,5 مليار': '59500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R114
    [/^(ستين مليارا ونصف|ستون مليارا ونصف|sechzigeinhalb milliarden|ستين تريليونا|ستون تريليونا|sechzig billionen|٦٠٫٥ مليار|60٫5 مليار|59\.5 مليار|60,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ستين مليارا ونصف': '60500000000', 'ستون مليارا ونصف': '60500000000', 'sechzigeinhalb milliarden': '60500000000', 'ستين تريليونا': '60000000000000', 'ستون تريليونا': '60000000000000', 'sechzig billionen': '60000000000000', '٦٠٫٥ مليار': '60500000000', '60٫5 مليار': '60500000000', '60.5 مليار': '60500000000', '60,5 مليار': '60500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R115
    [/^(واحد وستين مليارا ونصف|واحد وستون مليارا ونصف|einundsechzigeinhalb milliarden|واحد وستين تريليونا|واحد وستون تريليونا|einundsechzig billionen|٦١٫٥ مليار|61٫5 مليار|61\.5 مليار|61,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'واحد وستين مليارا ونصف': '61500000000', 'واحد وستون مليارا ونصف': '61500000000', 'einundsechzigeinhalb milliarden': '61500000000', 'واحد وستين تريليونا': '61000000000000', 'واحد وستون تريليونا': '61000000000000', 'einundsechzig billionen': '61000000000000', '٦١٫٥ مليار': '61500000000', '61٫5 مليار': '61500000000', '61.5 مليار': '61500000000', '61,5 مليار': '61500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R116
    [/^(تلاتة وستين مليارا ونصف|ثلاثة وستين مليارا ونصف|ثلاثة وستون مليارا ونصف|dreiundsechzigeinhalb milliarden|تلاتة وستين تريليونا|ثلاثة وستين تريليونا|ثلاثة وستون تريليونا|dreiundsechzig billionen|٦٣٫٥ مليار|63٫5 مليار|63\.5 مليار|63,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تلاتة وستين مليارا ونصف': '63500000000', 'ثلاثة وستين مليارا ونصف': '63500000000', 'ثلاثة وستون مليارا ونصف': '63500000000', 'dreiundsechzigeinhalb milliarden': '63500000000', 'تلاتة وستين تريليونا': '63000000000000', 'ثلاثة وستين تريليونا': '63000000000000', 'ثلاثة وستون تريليونا': '63000000000000', 'dreiundsechzig billionen': '63000000000000', '٦٣٫٥ مليار': '63500000000', '63٫5 مليار': '63500000000', '63.5 مليار': '63500000000', '63,5 مليار': '63500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R118
    [/^(اربعة وستين مليارا ونصف|أربعة وستين مليارا ونصف|أربعة وستون مليارا ونصف|vierundsechzigeinhalb milliarden|اربعة وستين تريليونا|أربعة وستين تريليونا|أربعة وستون تريليونا|vierundsechzig billionen|٦٤٫٥ مليار|64٫5 مليار|63\.5 مليار|64,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اربعة وستين مليارا ونصف': '64500000000', 'أربعة وستين مليارا ونصف': '64500000000', 'أربعة وستون مليارا ونصف': '64500000000', 'vierundsechzigeinhalb milliarden': '64500000000', 'اربعة وستين تريليونا': '64000000000000', 'أربعة وستين تريليونا': '64000000000000', 'أربعة وستون تريليونا': '64000000000000', 'vierundsechzig billionen': '64000000000000', '٦٤٫٥ مليار': '64500000000', '64٫5 مليار': '64500000000', '64.5 مليار': '64500000000', '64,5 مليار': '64500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R119
    [/^(خمسة وستين مليارا ونصف|خمسة وستون مليارا ونصف|fünfundsechzigeinhalb milliarden|خمسة وستين تريليونا|خمسة وستون تريليونا|fünfundsechzig billionen|٦٥٫٥ مليار|65٫5 مليار|65\.5 مليار|65,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'خمسة وستين مليارا ونصف': '65500000000', 'خمسة وستون مليارا ونصف': '65500000000', 'fünfundsechzigeinhalb milliarden': '65500000000', 'خمسة وستين تريليونا': '65000000000000', 'خمسة وستون تريليونا': '65000000000000', 'fünfundsechzig billionen': '65000000000000', '٦٥٫٥ مليار': '65500000000', '65٫5 مليار': '65500000000', '65.5 مليار': '65500000000', '65,5 مليار': '65500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R120
    [/^(ستة وستين مليارا ونصف|ستة وستون مليارا ونصف|sechsundsechzigeinhalb milliarden|ستة وستين تريليونا|ستة وستون تريليونا|sechsundsechzig billionen|٦٦٫٥ مليار|66٫5 مليار|66\.5 مليار|66,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ستة وستين مليارا ونصف': '66500000000', 'ستة وستون مليارا ونصف': '66500000000', 'sechsundsechzigeinhalb milliarden': '66500000000', 'ستة وستين تريليونا': '66000000000000', 'ستة وستون تريليونا': '66000000000000', 'sechsundsechzig billionen': '66000000000000', '٦٦٫٥ مليار': '66500000000', '66٫5 مليار': '66500000000', '66.5 مليار': '66500000000', '66,5 مليار': '66500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R121
    [/^(سبعة وستين مليارا ونصف|سبعة وستون مليارا ونصف|siebenundsechzigeinhalb milliarden|سبعة وستين تريليونا|سبعة وستون تريليونا|siebenundsechzig billionen|٦٧٫٥ مليار|67٫5 مليار|67\.5 مليار|67,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'سبعة وستين مليارا ونصف': '67500000000', 'سبعة وستون مليارا ونصف': '67500000000', 'siebenundsechzigeinhalb milliarden': '67500000000', 'سبعة وستين تريليونا': '67000000000000', 'سبعة وستون تريليونا': '67000000000000', 'siebenundsechzig billionen': '67000000000000', '٦٧٫٥ مليار': '67500000000', '67٫5 مليار': '67500000000', '66.5 مليار': '67500000000', '67,5 مليار': '67500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R122
    [/^(ثمانية وستين مليارا ونصف|ثمانية وستون مليارا ونصف|achtundsechzigeinhalb milliarden|ثمانية وستين تريليونا|ثمانية وستون تريليونا|achtundsechzig billionen|٦٨٫٥ مليار|68٫5 مليار|68\.5 مليار|68,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثمانية وستين مليارا ونصف': '68500000000', 'ثمانية وستون مليارا ونصف': '68500000000', 'achtundsechzigeinhalb milliarden': '68500000000', 'ثمانية وستين تريليونا': '68000000000000', 'ثمانية وستون تريليونا': '68000000000000', 'achtundsechzig billionen': '68000000000000', '٦٨٫٥ مليار': '68500000000', '68٫5 مليار': '68500000000', '68.5 مليار': '68500000000', '68,5 مليار': '68500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R123
    [/^(تسعة وستين مليارا ونصف|تسعة وستون مليارا ونصف|neunundsechzigeinhalb milliarden|تسعة وستين تريليونا|تسعة وستون تريليونا|neunundsechzig billionen|٦٩٫٥ مليار|69٫5 مليار|69\.5 مليار|69,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تسعة وستين مليارا ونصف': '69500000000', 'تسعة وستون مليارا ونصف': '69500000000', 'neunundsechzigeinhalb milliarden': '69500000000', 'تسعة وستين تريليونا': '69000000000000', 'تسعة وستون تريليونا': '69000000000000', 'neunundsechzig billionen': '69000000000000', '٦٩٫٥ مليار': '69500000000', '69٫5 مليار': '69500000000', '69.5 مليار': '69500000000', '69,5 مليار': '69500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R124
    [/^(سبعين مليارا ونصف|سبعون مليارا ونصف|siebzigeinhalb milliarden|سبعين تريليونا|سبعون تريليونا|siebzig billionen|٧٠٫٥ مليار|70٫5 مليار|70\.5 مليار|70,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'سبعين مليارا ونصف': '70500000000', 'سبعون مليارا ونصف': '70500000000', 'siebzigeinhalb milliarden': '70500000000', 'سبعين تريليونا': '70000000000000', 'سبعون تريليونا': '70000000000000', 'siebzig billionen': '70000000000000', '٧٠٫٥ مليار': '70500000000', '70٫5 مليار': '70500000000', '70.5 مليار': '70500000000', '70,5 مليار': '70500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R125
    [/^(واحد وسبعين مليارا ونصف|واحد وسبعون مليارا ونصف|einundsiebzigeinhalb milliarden|واحد وسبعين تريليونا|واحد وسبعون تريليونا|einundsiebzig billionen|٧١٫٥ مليار|71٫5 مليار|71\.5 مليار|71,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'واحد وسبعين مليارا ونصف': '71500000000', 'واحد وسبعون مليارا ونصف': '71500000000', 'einundsiebzigeinhalb milliarden': '71500000000', 'واحد وسبعين تريليونا': '71000000000000', 'واحد وسبعون تريليونا': '71000000000000', 'einundsiebzig billionen': '71000000000000', '٧١٫٥ مليار': '71500000000', '71٫5 مليار': '71500000000', '71.5 مليار': '71500000000', '71,5 مليار': '71500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R126
    [/^(اثنين وسبعين مليارا ونصف|اثنان وسبعون مليارا ونصف|zweiundsiebzigeinhalb milliarden|اثنين وسبعين تريليونا|اثنان وسبعون تريليونا|zweiundsiebzig billionen|٧٢٫٥ مليار|72٫5 مليار|72\.5 مليار|72,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اثنين وسبعين مليارا ونصف': '72500000000', 'اثنان وسبعون مليارا ونصف': '72500000000', 'zweiundsiebzigeinhalb milliarden': '72500000000', 'اثنين وسبعين تريليونا': '72000000000000', 'اثنان وسبعون تريليونا': '72000000000000', 'zweiundsiebzig billionen': '72000000000000', '٧٢٫٥ مليار': '72500000000', '72٫5 مليار': '72500000000', '72.5 مليار': '72500000000', '72,5 مليار': '72500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R127
    [/^(ثلاثة وسبعين مليارا ونصف|ثلاثة وسبعون مليارا ونصف|dreiundsiebzigeinhalb milliarden|ثلاثة وسبعين تريليونا|ثلاثة وسبعون تريليونا|dreiundsiebzig billionen|٧٣٫٥ مليار|73٫5 مليار|73\.5 مليار|73,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثلاثة وسبعين مليارا ونصف': '73500000000', 'ثلاثة وسبعون مليارا ونصف': '73500000000', 'dreiundsiebzigeinhalb milliarden': '73500000000', 'ثلاثة وسبعين تريليونا': '73000000000000', 'ثلاثة وسبعون تريليونا': '73000000000000', 'dreiundsiebzig billionen': '73000000000000', '٧٣٫٥ مليار': '73500000000', '73٫5 مليار': '73500000000', '73.5 مليار': '73500000000', '73,5 مليار': '73500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R128
    [/^(أربعة وسبعين مليارا ونصف|أربعة وسبعون مليارا ونصف|vierundsiebzigeinhalb milliarden|أربعة وسبعين تريليونا|أربعة وسبعون تريليونا|vierundsiebzig billionen|٧٤٫٥ مليار|74٫5 مليار|74\.5 مليار|74,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'أربعة وسبعين مليارا ونصف': '74500000000', 'أربعة وسبعون مليارا ونصف': '74500000000', 'vierundsiebzigeinhalb milliarden': '74500000000', 'أربعة وسبعين تريليونا': '74000000000000', 'أربعة وسبعون تريليونا': '74000000000000', 'vierundsiebzig billionen': '74000000000000', '٧٤٫٥ مليار': '74500000000', '74٫5 مليار': '74500000000', '74.5 مليار': '74500000000', '74,5 مليار': '74500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R129
    [/^(خمسة وسبعين مليارا ونصف|خمسة وسبعون مليارا ونصف|fünfundsiebzigeinhalb milliarden|خمسة وسبعين تريليونا|خمسة وسبعون تريليونا|fünfundsiebzig billionen|٧٥٫٥ مليار|75٫5 مليار|75\.5 مليار|75,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'خمسة وسبعين مليارا ونصف': '75500000000', 'خمسة وسبعون مليارا ونصف': '75500000000', 'fünfundsiebzigeinhalb milliarden': '75500000000', 'خمسة وسبعين تريليونا': '75000000000000', 'خمسة وسبعون تريليونا': '75000000000000', 'fünfundsiebzig billionen': '75000000000000', '٧٥٫٥ مليار': '75500000000', '75٫5 مليار': '75500000000', '74.5 مليار': '75500000000', '75,5 مليار': '75500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R130
    [/^(ستة وسبعين مليارا ونصف|ستة وسبعون مليارا ونصف|sechsundsiebzigeinhalb milliarden|ستة وسبعين تريليونا|ستة وسبعون تريليونا|sechsundsiebzig billionen|٧٦٫٥ مليار|76٫5 مليار|76\.5 مليار|76,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ستة وسبعين مليارا ونصف': '76500000000', 'ستة وسبعون مليارا ونصف': '76500000000', 'sechsundsiebzigeinhalb milliarden': '76500000000', 'ستة وسبعين تريليونا': '76000000000000', 'ستة وسبعون تريليونا': '76000000000000', 'sechsundsiebzig billionen': '76000000000000', '٧٦٫٥ مليار': '76500000000', '76٫5 مليار': '76500000000', '76.5 مليار': '76500000000', '76,5 مليار': '76500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R131
    [/^(سبعة وسبعين مليارا ونصف|سبعة وسبعون مليارا ونصف|siebenundsiebzigeinhalb milliarden|سبعة وسبعين تريليونا|سبعة وسبعون تريليونا|siebenundsiebzig billionen|٧٧٫٥ مليار|77٫5 مليار|76\.5 مليار|77,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'سبعة وسبعين مليارا ونصف': '77500000000', 'سبعة وسبعون مليارا ونصف': '77500000000', 'siebenundsiebzigeinhalb milliarden': '77500000000', 'سبعة وسبعين تريليونا': '77000000000000', 'سبعة وسبعون تريليونا': '77000000000000', 'siebenundsiebzig billionen': '77000000000000', '٧٧٫٥ مليار': '77500000000', '77٫5 مليار': '77500000000', '77.5 مليار': '77500000000', '77,5 مليار': '77500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R132
    [/^(ثمانية وسبعين مليارا ونصف|ثمانية وسبعون مليارا ونصف|achtundsiebzigeinhalb milliarden|ثمانية وسبعين تريليونا|ثمانية وسبعون تريليونا|achtundsiebzig billionen|٧٨٫٥ مليار|78٫5 مليار|78\.5 مليار|78,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثمانية وسبعين مليارا ونصف': '78500000000', 'ثمانية وسبعون مليارا ونصف': '78500000000', 'achtundsiebzigeinhalb milliarden': '78500000000', 'ثمانية وسبعين تريليونا': '78000000000000', 'ثمانية وسبعون تريليونا': '78000000000000', 'achtundsiebzig billionen': '78000000000000', '٧٨٫٥ مليار': '78500000000', '78٫5 مليار': '78500000000', '78.5 مليار': '78500000000', '78,5 مليار': '78500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R133
    [/^(تسعة وسبعين مليارا ونصف|تسعة وسبعون مليارا ونصف|neunundsiebzigeinhalb milliarden|تسعة وسبعين تريليونا|تسعة وسبعون تريليونا|neunundsiebzig billionen|٧٩٫٥ مليار|79٫5 مليار|79\.5 مليار|79,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تسعة وسبعين مليارا ونصف': '79500000000', 'تسعة وسبعون مليارا ونصف': '79500000000', 'neunundsiebzigeinhalb milliarden': '79500000000', 'تسعة وسبعين تريليونا': '79000000000000', 'تسعة وسبعون تريليونا': '79000000000000', 'neunundsiebzig billionen': '79000000000000', '٧٩٫٥ مليار': '79500000000', '79٫5 مليار': '79500000000', '79.5 مليار': '79500000000', '79,5 مليار': '79500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R134
    [/^(ثمانين مليارا ونصف|ثمانون مليارا ونصف|achtzigeinhalb milliarden|ثمانين تريليونا|ثمانون تريليونا|achtzig billionen|٨٠٫٥ مليار|80٫5 مليار|80\.5 مليار|80,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثمانين مليارا ونصف': '80500000000', 'ثمانون مليارا ونصف': '80500000000', 'achtzigeinhalb milliarden': '80500000000', 'ثمانين تريليونا': '80000000000000', 'ثمانون تريليونا': '80000000000000', 'achtzig billionen': '80000000000000', '٨٠٫٥ مليار': '80500000000', '80٫5 مليار': '80500000000', '80.5 مليار': '80500000000', '80,5 مليار': '80500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R135
    [/^(واحد وثمانين مليارا ونصف|واحد وثمانون مليارا ونصف|إحدى وثمانين مليارا ونصف|einundachtzigeinhalb milliarden|واحد وثمانين تريليونا|واحد وثمانون تريليونا|einundachtzig billionen|٨١٫٥ مليار|81٫5 مليار|81\.5 مليار|81,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'واحد وثمانين مليارا ونصف': '81500000000', 'واحد وثمانون مليارا ونصف': '81500000000', 'إحدى وثمانين مليارا ونصف': '81500000000', 'einundachtzigeinhalb milliarden': '81500000000', 'واحد وثمانين تريليونا': '81000000000000', 'واحد وثمانون تريليونا': '81000000000000', 'einundachtzig billionen': '81000000000000', '٨١٫٥ مليار': '81500000000', '81٫5 مليار': '81500000000', '81.5 مليار': '81500000000', '81,5 مليار': '81500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R136
    [/^(اثنين وثمانين مليارا ونصف|اثنان وثمانون مليارا ونصف|اثنتين وثمانين مليارا ونصف|zweiundachtzigeinhalb milliarden|اثنين وثمانين تريليونا|اثنان وثمانون تريليونا|zweiundachtzig billionen|٨٢٫٥ مليار|82٫5 مليار|82\.5 مليار|82,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اثنين وثمانين مليارا ونصف': '82500000000', 'اثنان وثمانون مليارا ونصف': '82500000000', 'اثنتين وثمانين مليارا ونصف': '82500000000', 'zweiundachtzigeinhalb milliarden': '82500000000', 'اثنين وثمانين تريليونا': '82000000000000', 'اثنان وثمانون تريليونا': '82000000000000', 'zweiundachtzig billionen': '82000000000000', '٨٢٫٥ مليار': '82500000000', '82٫5 مليار': '82500000000', '82.5 مليار': '82500000000', '82,5 مليار': '82500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R137
    [/^(ثلاثة وثمانين مليارا ونصف|ثلاثة وثمانون مليارا ونصف|ثلاث وثمانين مليارا ونصف|dreiundachtzigeinhalb milliarden|ثلاثة وثمانين تريليونا|ثلاثة وثمانون تريليونا|dreiundachtzig billionen|٨٣٫٥ مليار|83٫5 مليار|83\.5 مليار|83,5 مليار|أربعة وثمانين مليارا ونصف|أربعة وثمانون مليارا ونصف|أربع وثمانين مليارا ونصف|vierundachtzigeinhalb milliarden|أربعة وثمانين تريليونا|أربعة وثمانون تريليونا|vierundachtzig billionen|٨٤٫٥ مليار|84٫5 مليار|84\.5 مليار|84,5 مليار|خمسة وثمانين مليارا ونصف|خمسة وثمانون مليارا ونصف|خمس وثمانين مليارا ونصف|fünfundachtzigeinhalb milliarden|خمسة وثمانين تريليونا|خمسة وثمانون تريليونا|fünfundachtzig billionen|٨٥٫٥ مليار|85٫5 مليار|85\.5 مليار|85,5 مليار|ستة وثمانين مليارا ونصف|ستة وثمانون مليارا ونصف|ست وثمانين مليارا ونصف|sechsundachtzigeinhalb milliarden|ستة وثمانين تريليونا|ستة وثمانون تريليونا|sechsundachtzig billionen|٨٦٫٥ مليار|86٫5 مليار|86\.5 مليار|86,5 مليار|سبعة وثمانين مليارا ونصف|سبعة وثمانون مليارا ونصف|سبع وثمانين مليارا ونصف|siebenundachtzigeinhalb milliarden|سبعة وثمانين تريليونا|سبعة وثمانون تريليونا|siebenundachtzig billionen|٨٧٫٥ مليار|87٫5 مليار|87\.5 مليار|87,5 مليار|ثمانية وثمانين مليارا ونصف|ثمانية وثمانون مليارا ونصف|ثمان وثمانين مليارا ونصف|achtundachtzigeinhalb milliarden|ثمانية وثمانين تريليونا|ثمانية وثمانون تريليونا|achtundachtzig billionen|٨٨٫٥ مليار|88٫5 مليار|88\.5 مليار|88,5 مليار|تسعة وثمانين مليارا ونصف|تسعة وثمانون مليارا ونصف|تسع وثمانين مليارا ونصف|neunundachtzigeinhalb milliarden|تسعة وثمانين تريليونا|تسعة وثمانون تريليونا|neunundachtzig billionen|٨٩٫٥ مليار|89٫5 مليار|89\.5 مليار|89,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثلاثة وثمانين مليارا ونصف': '83500000000', 'ثلاثة وثمانون مليارا ونصف': '83500000000', 'ثلاث وثمانين مليارا ونصف': '83500000000', 'dreiundachtzigeinhalb milliarden': '83500000000', 'ثلاثة وثمانين تريليونا': '83000000000000', 'ثلاثة وثمانون تريليونا': '83000000000000', 'dreiundachtzig billionen': '83000000000000', '٨٣٫٥ مليار': '83500000000', '83٫5 مليار': '83500000000', '82.5 مليار': '83500000000', '83,5 مليار': '83500000000', 'أربعة وثمانين مليارا ونصف': '84500000000', 'أربعة وثمانون مليارا ونصف': '84500000000', 'أربع وثمانين مليارا ونصف': '84500000000', 'vierundachtzigeinhalb milliarden': '84500000000', 'أربعة وثمانين تريليونا': '84000000000000', 'أربعة وثمانون تريليونا': '84000000000000', 'vierundachtzig billionen': '84000000000000', '٨٤٫٥ مليار': '84500000000', '84٫5 مليار': '84500000000', '84.5 مليار': '84500000000', '84,5 مليار': '84500000000', 'خمسة وثمانين مليارا ونصف': '85500000000', 'خمسة وثمانون مليارا ونصف': '85500000000', 'خمس وثمانين مليارا ونصف': '85500000000', 'fünfundachtzigeinhalb milliarden': '85500000000', 'خمسة وثمانين تريليونا': '85000000000000', 'خمسة وثمانون تريليونا': '85000000000000', 'fünfundachtzig billionen': '85000000000000', '٨٥٫٥ مليار': '85500000000', '85٫5 مليار': '85500000000', '85.5 مليار': '85500000000', '85,5 مليار': '85500000000', 'ستة وثمانين مليارا ونصف': '86500000000', 'ستة وثمانون مليارا ونصف': '86500000000', 'ست وثمانين مليارا ونصف': '86500000000', 'sechsundachtzigeinhalb milliarden': '86500000000', 'ستة وثمانين تريليونا': '86000000000000', 'ستة وثمانون تريليونا': '86000000000000', 'sechsundachtzig billionen': '86000000000000', '٨٦٫٥ مليار': '86500000000', '86٫5 مليار': '86500000000', '86.5 مليار': '86500000000', '86,5 مليار': '86500000000', 'سبعة وثمانين مليارا ونصف': '87500000000', 'سبعة وثمانون مليارا ونصف': '87500000000', 'سبع وثمانين مليارا ونصف': '87500000000', 'siebenundachtzigeinhalb milliarden': '87500000000', 'سبعة وثمانين تريليونا': '87000000000000', 'سبعة وثمانون تريليونا': '87000000000000', 'siebenundachtzig billionen': '87000000000000', '٨٧٫٥ مليار': '87500000000', '87٫5 مليار': '87500000000', '87.5 مليار': '87500000000', '87,5 مليار': '87500000000', 'ثمانية وثمانين مليارا ونصف': '88500000000', 'ثمانية وثمانون مليارا ونصف': '88500000000', 'ثمان وثمانين مليارا ونصف': '88500000000', 'achtundachtzigeinhalb milliarden': '88500000000', 'ثمانية وثمانين تريليونا': '88000000000000', 'ثمانية وثمانون تريليونا': '88000000000000', 'achtundachtzig billionen': '88000000000000', '٨٨٫٥ مليار': '88500000000', '88٫5 مليار': '88500000000', '88.5 مليار': '88500000000', '88,5 مليار': '88500000000', 'تسعة وثمانين مليارا ونصف': '89500000000', 'تسعة وثمانون مليارا ونصف': '89500000000', 'تسع وثمانين مليارا ونصف': '89500000000', 'neunundachtzigeinhalb milliarden': '89500000000', 'تسعة وثمانين تريليونا': '89000000000000', 'تسعة وثمانون تريليونا': '89000000000000', 'neunundachtzig billionen': '89000000000000', '٨٩٫٥ مليار': '89500000000', '89٫5 مليار': '89500000000', '89.5 مليار': '89500000000', '89,5 مليار': '89500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R138+R143+R144
    [/^(تسعين مليارا ونصف|تسعون مليارا ونصف|neunzigeinhalb milliarden|تسعين تريليونا|تسعون تريليونا|neunzig billionen|٩٠٫٥ مليار|90٫5 مليار|90\.5 مليار|90,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تسعين مليارا ونصف': '90500000000', 'تسعون مليارا ونصف': '90500000000', 'neunzigeinhalb milliarden': '90500000000', 'تسعين تريليونا': '90000000000000', 'تسعون تريليونا': '90000000000000', 'neunzig billionen': '90000000000000', '٩٠٫٥ مليار': '90500000000', '90٫5 مليار': '90500000000', '90.5 مليار': '90500000000', '90,5 مليار': '90500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R145
    [/^(واحد وتسعين مليارا ونصف|واحد وتسعون مليارا ونصف|إحدى وتسعين مليارا ونصف|einundneunzigeinhalb milliarden|واحد وتسعين تريليونا|واحد وتسعون تريليونا|einundneunzig billionen|٩١٫٥ مليار|91٫5 مليار|91\.5 مليار|91,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'واحد وتسعين مليارا ونصف': '91500000000', 'واحد وتسعون مليارا ونصف': '91500000000', 'إحدى وتسعين مليارا ونصف': '91500000000', 'einundneunzigeinhalb milliarden': '91500000000', 'واحد وتسعين تريليونا': '91000000000000', 'واحد وتسعون تريليونا': '91000000000000', 'einundneunzig billionen': '91000000000000', '٩١٫٥ مليار': '91500000000', '91٫5 مليار': '91500000000', '91.5 مليار': '91500000000', '91,5 مليار': '91500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R146
    [/^(اثنان وتسعين مليارا ونصف|اثنان وتسعون مليارا ونصف|اثنين وتسعين مليارا ونصف|اتنين وتسعين مليارا ونصف|اثنتان وتسعين مليارا ونصف|اثنتين وتسعين مليارا ونصف|zweiundneunzigeinhalb milliarden|اثنان وتسعين تريليونا|اثنان وتسعون تريليونا|اثنين وتسعين تريليونا|اتنين وتسعين تريليونا|اثنتان وتسعين تريليونا|اثنتين وتسعين تريليونا|zweiundneunzig billionen|٩٢٫٥ مليار|92٫5 مليار|92\.5 مليار|92,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اثنان وتسعين مليارا ونصف': '92500000000', 'اثنان وتسعون مليارا ونصف': '92500000000', 'اثنين وتسعين مليارا ونصف': '92500000000', 'اتنين وتسعين مليارا ونصف': '92500000000', 'اثنتان وتسعين مليارا ونصف': '92500000000', 'اثنتين وتسعين مليارا ونصف': '92500000000', 'zweiundneunzigeinhalb milliarden': '92500000000', 'اثنان وتسعين تريليونا': '92000000000000', 'اثنان وتسعون تريليونا': '92000000000000', 'اثنين وتسعين تريليونا': '92000000000000', 'اتنين وتسعين تريليونا': '92000000000000', 'اثنتان وتسعين تريليونا': '92000000000000', 'اثنتين وتسعين تريليونا': '92000000000000', 'zweiundneunzig billionen': '92000000000000', '٩٢٫٥ مليار': '92500000000', '92٫5 مليار': '92500000000', '92.5 مليار': '92500000000', '92,5 مليار': '92500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R147
    [/^(ثلاثة وتسعين مليارا ونصف|ثلاثة وتسعون مليارا ونصف|ثلاث وتسعين مليارا ونصف|تلاتة وتسعين مليارا ونصف|ثلاث وتسعون مليارا ونصف|ثلاثة وتسعين مليارا ونصف|dreiundneunzigeinhalb milliarden|ثلاثة وتسعين تريليونا|ثلاثة وتسعون تريليونا|ثلاث وتسعين تريليونا|تلاتة وتسعين تريليونا|ثلاث وتسعون تريليونا|ثلاثة وتسعين تريليونا|dreiundneunzig billionen|٩٣٫٥ مليار|93٫5 مليار|93\.5 مليار|93,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثلاثة وتسعين مليارا ونصف': '93500000000', 'ثلاثة وتسعون مليارا ونصف': '93500000000', 'ثلاث وتسعين مليارا ونصف': '93500000000', 'تلاتة وتسعين مليارا ونصف': '93500000000', 'ثلاث وتسعون مليارا ونصف': '93500000000', 'dreiundneunzigeinhalb milliarden': '93500000000', 'ثلاثة وتسعين تريليونا': '93000000000000', 'ثلاثة وتسعون تريليونا': '93000000000000', 'ثلاث وتسعين تريليونا': '93000000000000', 'تلاتة وتسعين تريليونا': '93000000000000', 'ثلاث وتسعون تريليونا': '93000000000000', 'dreiundneunzig billionen': '93000000000000', '٩٣٫٥ مليار': '93500000000', '93٫5 مليار': '93500000000', '93.5 مليار': '93500000000', '93,5 مليار': '93500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R148
    [/^(أربعة وتسعين مليارا ونصف|أربعة وتسعون مليارا ونصف|أربع وتسعين مليارا ونصف|اربعة وتسعين مليارا ونصف|أربع وتسعون مليارا ونصف|أربعة وتسعين مليارا ونصف|vierundneunzigeinhalb milliarden|أربعة وتسعين تريليونا|أربعة وتسعون تريليونا|أربع وتسعين تريليونا|اربعة وتسعين تريليونا|أربع وتسعون تريليونا|أربعة وتسعين تريليونا|vierundneunzig billionen|٩٤٫٥ مليار|94٫5 مليار|93\.5 مليار|94,5 مليار|خمسة وتسعين مليارا ونصف|خمسة وتسعون مليارا ونصف|خمس وتسعين مليارا ونصف|خمس وتسعون مليارا ونصف|خمسه وتسعين مليارا ونصف|fünfundneunzigeinhalb milliarden|خمسة وتسعين تريليونا|خمسة وتسعون تريليونا|خمس وتسعين تريليونا|خمسه وتسعين تريليونا|خمس وتسعون تريليونا|fünfundneunzig billionen|٩٥٫٥ مليار|95٫5 مليار|95\.5 مليار|95,5 مليار|ستة وتسعين مليارا ونصف|ستة وتسعون مليارا ونصف|ست وتسعين مليارا ونصف|ست وتسعون مليارا ونصف|سته وتسعين مليارا ونصف|sechsundneunzigeinhalb milliarden|ستة وتسعين تريليونا|ستة وتسعون تريليونا|ست وتسعين تريليونا|سته وتسعين تريليونا|ست وتسعون تريليونا|sechsundneunzig billionen|٩٦٫٥ مليار|96٫5 مليار|96\.5 مليار|96,5 مليار|سبعة وتسعين مليارا ونصف|سبعة وتسعون مليارا ونصف|سبع وتسعين مليارا ونصف|سبع وتسعون مليارا ونصف|سبعه وتسعين مليارا ونصف|siebenundneunzigeinhalb milliarden|سبعة وتسعين تريليونا|سبعة وتسعون تريليونا|سبع وتسعين تريليونا|سبعه وتسعين تريليونا|سبع وتسعون تريليونا|siebenundneunzig billionen|٩٧٫٥ مليار|97٫5 مليار|97\.5 مليار|97,5 مليار|ثمانية وتسعين مليارا ونصف|ثمانية وتسعون مليارا ونصف|ثمان وتسعين مليارا ونصف|ثمان وتسعون مليارا ونصف|ثمانيه وتسعين مليارا ونصف|achtundneunzigeinhalb milliarden|ثمانية وتسعين تريليونا|ثمانية وتسعون تريليونا|ثمانيه وتسعين تريليونا|ثمان وتسعين تريليونا|ثمان وتسعون تريليونا|achtundneunzig billionen|٩٨٫٥ مليار|98٫5 مليار|98\.5 مليار|98,5 مليار|تسعة وتسعين مليارا ونصف|تسعة وتسعون مليارا ونصف|تسع وتسعين مليارا ونصف|تسع وتسعون مليارا ونصف|تسعه وتسعين مليارا ونصف|neunundneunzigeinhalb milliarden|تسعة وتسعين تريليونا|تسعة وتسعون تريليونا|تسعه وتسعين تريليونا|تسع وتسعين تريليونا|تسع وتسعون تريليونا|neunundneunzig billionen|٩٩٫٥ مليار|99٫5 مليار|99\.5 مليار|99,5 مليار|مائة مليارا ونصف|مئة مليارا ونصف|مائة ونصف مليار|مئة ونصف مليار|مايه مليارا ونصف|einhunderteinhalb milliarden|hunderteinhalb milliarden|مائة تريليونا|مئة تريليونا|مايه تريليونا|einhundert billionen|hundert billionen|١٠٠٫٥ مليار|100٫5 مليار|100\.5 مليار|100,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'أربعة وتسعين مليارا ونصف': '94500000000', 'أربعة وتسعون مليارا ونصف': '94500000000', 'أربع وتسعين مليارا ونصف': '94500000000', 'اربعة وتسعين مليارا ونصف': '94500000000', 'أربع وتسعون مليارا ونصف': '94500000000', 'vierundneunzigeinhalb milliarden': '94500000000', 'أربعة وتسعين تريليونا': '94000000000000', 'أربعة وتسعون تريليونا': '94000000000000', 'أربع وتسعين تريليونا': '94000000000000', 'اربعة وتسعين تريليونا': '94000000000000', 'أربع وتسعون تريليونا': '94000000000000', 'vierundneunzig billionen': '94000000000000', '٩٤٫٥ مليار': '94500000000', '94٫5 مليار': '94500000000', '94.5 مليار': '94500000000', '94,5 مليار': '94500000000', 'خمسة وتسعين مليارا ونصف': '95500000000', 'خمسة وتسعون مليارا ونصف': '95500000000', 'خمس وتسعين مليارا ونصف': '95500000000', 'خمس وتسعون مليارا ونصف': '95500000000', 'خمسه وتسعين مليارا ونصف': '95500000000', 'fünfundneunzigeinhalb milliarden': '95500000000', 'خمسة وتسعين تريليونا': '95000000000000', 'خمسة وتسعون تريليونا': '95000000000000', 'خمس وتسعين تريليونا': '95000000000000', 'خمسه وتسعين تريليونا': '95000000000000', 'خمس وتسعون تريليونا': '95000000000000', 'fünfundneunzig billionen': '95000000000000', '٩٥٫٥ مليار': '95500000000', '95٫5 مليار': '95500000000', '95.5 مليار': '95500000000', '95,5 مليار': '95500000000', 'ستة وتسعين مليارا ونصف': '96500000000', 'ستة وتسعون مليارا ونصف': '96500000000', 'ست وتسعين مليارا ونصف': '96500000000', 'ست وتسعون مليارا ونصف': '96500000000', 'سته وتسعين مليارا ونصف': '96500000000', 'sechsundneunzigeinhalb milliarden': '96500000000', 'ستة وتسعين تريليونا': '96000000000000', 'ستة وتسعون تريليونا': '96000000000000', 'ست وتسعين تريليونا': '96000000000000', 'سته وتسعين تريليونا': '96000000000000', 'ست وتسعون تريليونا': '96000000000000', 'sechsundneunzig billionen': '96000000000000', '٩٦٫٥ مليار': '96500000000', '96٫5 مليار': '96500000000', '96.5 مليار': '96500000000', '96,5 مليار': '96500000000', 'سبعة وتسعين مليارا ونصف': '97500000000', 'سبعة وتسعون مليارا ونصف': '97500000000', 'سبع وتسعين مليارا ونصف': '97500000000', 'سبع وتسعون مليارا ونصف': '97500000000', 'سبعه وتسعين مليارا ونصف': '97500000000', 'siebenundneunzigeinhalb milliarden': '97500000000', 'سبعة وتسعين تريليونا': '97000000000000', 'سبعة وتسعون تريليونا': '97000000000000', 'سبع وتسعين تريليونا': '97000000000000', 'سبعه وتسعين تريليونا': '97000000000000', 'سبع وتسعون تريليونا': '97000000000000', 'siebenundneunzig billionen': '97000000000000', '٩٧٫٥ مليار': '97500000000', '97٫5 مليار': '97500000000', '97.5 مليار': '97500000000', '97,5 مليار': '97500000000', 'ثمانية وتسعين مليارا ونصف': '98500000000', 'ثمانية وتسعون مليارا ونصف': '98500000000', 'ثمان وتسعين مليارا ونصف': '98500000000', 'ثمان وتسعون مليارا ونصف': '98500000000', 'ثمانيه وتسعين مليارا ونصف': '98500000000', 'achtundneunzigeinhalb milliarden': '98500000000', 'ثمانية وتسعين تريليونا': '98000000000000', 'ثمانية وتسعون تريليونا': '98000000000000', 'ثمانيه وتسعين تريليونا': '98000000000000', 'ثمان وتسعين تريليونا': '98000000000000', 'ثمان وتسعون تريليونا': '98000000000000', 'achtundneunzig billionen': '98000000000000', '٩٨٫٥ مليار': '98500000000', '98٫5 مليار': '98500000000', '98.5 مليار': '98500000000', '98,5 مليار': '98500000000', 'تسعة وتسعين مليارا ونصف': '99500000000', 'تسعة وتسعون مليارا ونصف': '99500000000', 'تسع وتسعين مليارا ونصف': '99500000000', 'تسع وتسعون مليارا ونصف': '99500000000', 'تسعه وتسعين مليارا ونصف': '99500000000', 'neunundneunzigeinhalb milliarden': '99500000000', 'تسعة وتسعين تريليونا': '99000000000000', 'تسعة وتسعون تريليونا': '99000000000000', 'تسعه وتسعين تريليونا': '99000000000000', 'تسع وتسعين تريليونا': '99000000000000', 'تسع وتسعون تريليونا': '99000000000000', 'neunundneunzig billionen': '99000000000000', '٩٩٫٥ مليار': '99500000000', '99٫5 مليار': '99500000000', '99.5 مليار': '99500000000', '99,5 مليار': '99500000000', 'مائة مليارا ونصف': '100500000000', 'مئة مليارا ونصف': '100500000000', 'مائة ونصف مليار': '100500000000', 'مئة ونصف مليار': '100500000000', 'مايه مليارا ونصف': '100500000000', 'einhunderteinhalb milliarden': '100500000000', 'hunderteinhalb milliarden': '100500000000', 'مائة تريليونا': '100000000000000', 'مئة تريليونا': '100000000000000', 'مايه تريليونا': '100000000000000', 'einhundert billionen': '100000000000000', 'hundert billionen': '100000000000000', '١٠٠٫٥ مليار': '100500000000', '100٫5 مليار': '100500000000', '100.5 مليار': '100500000000', '100,5 مليار': '100500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R149
    [/^(مائة وواحد مليارا ونصف|مئة وواحد مليارا ونصف|مائة وواحد ونصف مليار|مئة وواحد ونصف مليار|مايه وواحد مليارا ونصف|einhunderteineinhalb milliarden|hunderteineinhalb milliarden|مائة وواحد تريليونا|مئة وواحد تريليونا|مايه وواحد تريليونا|einhunderteins billionen|hunderteins billionen|einhundertundeins billionen|hundertundeins billionen|١٠١٫٥ مليار|101٫5 مليار|101\.5 مليار|101,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وواحد مليارا ونصف': '101500000000', 'مئة وواحد مليارا ونصف': '101500000000', 'مائة وواحد ونصف مليار': '101500000000', 'مئة وواحد ونصف مليار': '101500000000', 'مايه وواحد مليارا ونصف': '101500000000', 'einhunderteineinhalb milliarden': '101500000000', 'hunderteineinhalb milliarden': '101500000000', 'مائة وواحد تريليونا': '101000000000000', 'مئة وواحد تريليونا': '101000000000000', 'مايه وواحد تريليونا': '101000000000000', 'einhunderteins billionen': '101000000000000', 'hunderteins billionen': '101000000000000', 'einhundertundeins billionen': '101000000000000', 'hundertundeins billionen': '101000000000000', '١٠١٫٥ مليار': '101500000000', '101٫5 مليار': '101500000000', '101.5 مليار': '101500000000', '101,5 مليار': '101500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R156: 101.5B/101T counters
    [/^(مائة واثنان مليارا ونصف|مئة واثنان مليارا ونصف|مائة واثنين مليارا ونصف|مائة واثنتان مليارا ونصف|مائة واثنان ونصف مليار|مئة واثنان ونصف مليار|مايه واثنان مليارا ونصف|einhundertzweieinhalb milliarden|hundertzweieinhalb milliarden|einhundertundzweieinhalb milliarden|hundertundzweieinhalb milliarden|مائة واثنان تريليونا|مئة واثنان تريليونا|مايه واثنان تريليونا|مائة واثنين تريليونا|einhundertzwei billionen|hundertzwei billionen|einhundertundzwei billionen|hundertundzwei billionen|١٠٢٫٥ مليار|102٫5 مليار|102\.5 مليار|102,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة واثنان مليارا ونصف': '102500000000', 'مئة واثنان مليارا ونصف': '102500000000', 'مائة واثنين مليارا ونصف': '102500000000', 'مائة واثنتان مليارا ونصف': '102500000000', 'مائة واثنان ونصف مليار': '102500000000', 'مئة واثنان ونصف مليار': '102500000000', 'مايه واثنان مليارا ونصف': '102500000000', 'einhundertzweieinhalb milliarden': '102500000000', 'hundertzweieinhalb milliarden': '102500000000', 'einhundertundzweieinhalb milliarden': '102500000000', 'hundertundzweieinhalb milliarden': '102500000000', 'مائة واثنان تريليونا': '102000000000000', 'مئة واثنان تريليونا': '102000000000000', 'مايه واثنان تريليونا': '102000000000000', 'مائة واثنين تريليونا': '102000000000000', 'einhundertzwei billionen': '102000000000000', 'hundertzwei billionen': '102000000000000', 'einhundertundzwei billionen': '102000000000000', 'hundertundzwei billionen': '102000000000000', '١٠٢٫٥ مليار': '102500000000', '102٫5 مليار': '102500000000', '102.5 مليار': '102500000000', '102,5 مليار': '102500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R157: 102.5B/102T counters
    [/^(مائة وثلاثة مليارا ونصف|مئة وثلاثة مليارا ونصف|مائة وثلاث مليارا ونصف|مائة وثلاثة ونصف مليار|مئة وثلاثة ونصف مليار|مايه وثلاثة مليارا ونصف|einhundertdreieinhalb milliarden|hundertdreieinhalb milliarden|einhundertunddreieinhalb milliarden|hundertunddreieinhalb milliarden|مائة وثلاثة تريليونا|مئة وثلاثة تريليونا|مايه وثلاثة تريليونا|مائة وثلاث تريليونا|einhundertdrei billionen|hundertdrei billionen|einhundertunddrei billionen|hundertunddrei billionen|١٠٣٫٥ مليار|103٫5 مليار|103\.5 مليار|103,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وثلاثة مليارا ونصف': '103500000000', 'مئة وثلاثة مليارا ونصف': '103500000000', 'مائة وثلاث مليارا ونصف': '103500000000', 'مائة وثلاثة ونصف مليار': '103500000000', 'مئة وثلاثة ونصف مليار': '103500000000', 'مايه وثلاثة مليارا ونصف': '103500000000', 'einhundertdreieinhalb milliarden': '103500000000', 'hundertdreieinhalb milliarden': '103500000000', 'einhundertunddreieinhalb milliarden': '103500000000', 'hundertunddreieinhalb milliarden': '103500000000', 'مائة وثلاثة تريليونا': '103000000000000', 'مئة وثلاثة تريليونا': '103000000000000', 'مايه وثلاثة تريليونا': '103000000000000', 'مائة وثلاث تريليونا': '103000000000000', 'einhundertdrei billionen': '103000000000000', 'hundertdrei billionen': '103000000000000', 'einhundertunddrei billionen': '103000000000000', 'hundertunddrei billionen': '103000000000000', '١٠٣٫٥ مليار': '103500000000', '103٫5 مليار': '103500000000', '103.5 مليار': '103500000000', '103,5 مليار': '103500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R158: 103.5B/103T counters
    [/^(مائة وأربعة مليارا ونصف|مئة وأربعة مليارا ونصف|مائة وأربع مليارا ونصف|مائة وأربعة ونصف مليار|مئة وأربعة ونصف مليار|مايه وأربعة مليارا ونصف|einhundertviereinhalb milliarden|hundertviereinhalb milliarden|einhundertundviereinhalb milliarden|hundertundviereinhalb milliarden|مائة وأربعة تريليونا|مئة وأربعة تريليونا|مايه وأربعة تريليونا|مائة وأربع تريليونا|einhundertvier billionen|hundertvier billionen|einhundertundvier billionen|hundertundvier billionen|١٠٤٫٥ مليار|104٫5 مليار|104\.5 مليار|104,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وأربعة مليارا ونصف': '104500000000', 'مئة وأربعة مليارا ونصف': '104500000000', 'مائة وأربع مليارا ونصف': '104500000000', 'مائة وأربعة ونصف مليار': '104500000000', 'مئة وأربعة ونصف مليار': '104500000000', 'مايه وأربعة مليارا ونصف': '104500000000', 'einhundertviereinhalb milliarden': '104500000000', 'hundertviereinhalb milliarden': '104500000000', 'einhundertundviereinhalb milliarden': '104500000000', 'hundertundviereinhalb milliarden': '104500000000', 'مائة وأربعة تريليونا': '104000000000000', 'مئة وأربعة تريليونا': '104000000000000', 'مايه وأربعة تريليونا': '104000000000000', 'مائة وأربع تريليونا': '104000000000000', 'einhundertvier billionen': '104000000000000', 'hundertvier billionen': '104000000000000', 'einhundertundvier billionen': '104000000000000', 'hundertundvier billionen': '104000000000000', '١٠٤٫٥ مليار': '104500000000', '104٫5 مليار': '104500000000', '103.5 مليار': '104500000000', '104,5 مليار': '104500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R159: 104.5B/104T counters
    [/^(مائة وخمسة مليارا ونصف|مئة وخمسة مليارا ونصف|مائة وخمس مليارا ونصف|مائة وخمسة ونصف مليار|مئة وخمسة ونصف مليار|مايه وخمسة مليارا ونصف|einhundertfünfeinhalb milliarden|hundertfünfeinhalb milliarden|einhundertundfünfeinhalb milliarden|hundertundfünfeinhalb milliarden|مائة وخمسة تريليونا|مئة وخمسة تريليونا|مايه وخمسة تريليونا|مائة وخمس تريليونا|einhundertfünf billionen|hundertfünf billionen|einhundertundfünf billionen|hundertundfünf billionen|١٠٥٫٥ مليار|105٫5 مليار|105\.5 مليار|105,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وخمسة مليارا ونصف': '105500000000', 'مئة وخمسة مليارا ونصف': '105500000000', 'مائة وخمس مليارا ونصف': '105500000000', 'مائة وخمسة ونصف مليار': '105500000000', 'مئة وخمسة ونصف مليار': '105500000000', 'مايه وخمسة مليارا ونصف': '105500000000', 'einhundertfünfeinhalb milliarden': '105500000000', 'hundertfünfeinhalb milliarden': '105500000000', 'einhundertundfünfeinhalb milliarden': '105500000000', 'hundertundfünfeinhalb milliarden': '105500000000', 'مائة وخمسة تريليونا': '105000000000000', 'مئة وخمسة تريليونا': '105000000000000', 'مايه وخمسة تريليونا': '105000000000000', 'مائة وخمس تريليونا': '105000000000000', 'einhundertfünf billionen': '105000000000000', 'hundertfünf billionen': '105000000000000', 'einhundertundfünf billionen': '105000000000000', 'hundertundfünf billionen': '105000000000000', '١٠٥٫٥ مليار': '105500000000', '105٫5 مليار': '105500000000', '105.5 مليار': '105500000000', '105,5 مليار': '105500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R160: 105.5B/105T counters
    [/^(مائة وستة مليارا ونصف|مئة وستة مليارا ونصف|مائة وست مليارا ونصف|مائة وستة ونصف مليار|مئة وستة ونصف مليار|مايه وستة مليارا ونصف|einhundertsechseinhalb milliarden|hundertsechseinhalb milliarden|einhundertundsechseinhalb milliarden|hundertundsechseinhalb milliarden|مائة وستة تريليونا|مئة وستة تريليونا|مايه وستة تريليونا|مائة وست تريليونا|einhundertsechs billionen|hundertsechs billionen|einhundertundsechs billionen|hundertundsechs billionen|١٠٦٫٥ مليار|106٫5 مليار|106\.5 مليار|106,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وستة مليارا ونصف': '106500000000', 'مئة وستة مليارا ونصف': '106500000000', 'مائة وست مليارا ونصف': '106500000000', 'مائة وستة ونصف مليار': '106500000000', 'مئة وستة ونصف مليار': '106500000000', 'مايه وستة مليارا ونصف': '106500000000', 'einhundertsechseinhalb milliarden': '106500000000', 'hundertsechseinhalb milliarden': '106500000000', 'einhundertundsechseinhalb milliarden': '106500000000', 'hundertundsechseinhalb milliarden': '106500000000', 'مائة وستة تريليونا': '106000000000000', 'مئة وستة تريليونا': '106000000000000', 'مايه وستة تريليونا': '106000000000000', 'مائة وست تريليونا': '106000000000000', 'einhundertsechs billionen': '106000000000000', 'hundertsechs billionen': '106000000000000', 'einhundertundsechs billionen': '106000000000000', 'hundertundsechs billionen': '106000000000000', '١٠٦٫٥ مليار': '106500000000', '106٫5 مليار': '106500000000', '106.5 مليار': '106500000000', '106,5 مليار': '106500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R161: 106.5B/106T counters
    [/^(مائة وسبعة مليارا ونصف|مئة وسبعة مليارا ونصف|مائة وسبع مليارا ونصف|مائة وسبعة ونصف مليار|مئة وسبعة ونصف مليار|مايه وسبعة مليارا ونصف|einhundertsiebeneinhalb milliarden|hundertsiebeneinhalb milliarden|einhundertundsiebeneinhalb milliarden|hundertundsiebeneinhalb milliarden|مائة وسبعة تريليونا|مئة وسبعة تريليونا|مايه وسبعة تريليونا|مائة وسبع تريليونا|einhundertsieben billionen|hundertsieben billionen|einhundertundsieben billionen|hundertundsieben billionen|١٠٧٫٥ مليار|107٫5 مليار|107\.5 مليار|107,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وسبعة مليارا ونصف': '107500000000', 'مئة وسبعة مليارا ونصف': '107500000000', 'مائة وسبع مليارا ونصف': '107500000000', 'مائة وسبعة ونصف مليار': '107500000000', 'مئة وسبعة ونصف مليار': '107500000000', 'مايه وسبعة مليارا ونصف': '107500000000', 'einhundertsiebeneinhalb milliarden': '107500000000', 'hundertsiebeneinhalb milliarden': '107500000000', 'einhundertundsiebeneinhalb milliarden': '107500000000', 'hundertundsiebeneinhalb milliarden': '107500000000', 'مائة وسبعة تريليونا': '107000000000000', 'مئة وسبعة تريليونا': '107000000000000', 'مايه وسبعة تريليونا': '107000000000000', 'مائة وسبع تريليونا': '107000000000000', 'einhundertsieben billionen': '107000000000000', 'hundertsieben billionen': '107000000000000', 'einhundertundsieben billionen': '107000000000000', 'hundertundsieben billionen': '107000000000000', '١٠٧٫٥ مليار': '107500000000', '107٫5 مليار': '107500000000', '106.5 مليار': '107500000000', '107,5 مليار': '107500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R162: 107.5B/107T counters
    [/^(مائة وثمانية مليارا ونصف|مئة وثمانية مليارا ونصف|مائة وثمان مليارا ونصف|مائة وثمانية ونصف مليار|مئة وثمانية ونصف مليار|مايه وثمانية مليارا ونصف|einhundertachteinhalb milliarden|hundertachteinhalb milliarden|einhundertundachteinhalb milliarden|hundertundachteinhalb milliarden|مائة وثمانية تريليونا|مئة وثمانية تريليونا|مايه وثمانية تريليونا|مائة وثمان تريليونا|einhundertacht billionen|hundertacht billionen|einhundertundacht billionen|hundertundacht billionen|١٠٨٫٥ مليار|108٫5 مليار|108\.5 مليار|108,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وثمانية مليارا ونصف': '108500000000', 'مئة وثمانية مليارا ونصف': '108500000000', 'مائة وثمان مليارا ونصف': '108500000000', 'مائة وثمانية ونصف مليار': '108500000000', 'مئة وثمانية ونصف مليار': '108500000000', 'مايه وثمانية مليارا ونصف': '108500000000', 'einhundertachteinhalb milliarden': '108500000000', 'hundertachteinhalb milliarden': '108500000000', 'einhundertundachteinhalb milliarden': '108500000000', 'hundertundachteinhalb milliarden': '108500000000', 'مائة وثمانية تريليونا': '108000000000000', 'مئة وثمانية تريليونا': '108000000000000', 'مايه وثمانية تريليونا': '108000000000000', 'مائة وثمان تريليونا': '108000000000000', 'einhundertacht billionen': '108000000000000', 'hundertacht billionen': '108000000000000', 'einhundertundacht billionen': '108000000000000', 'hundertundacht billionen': '108000000000000', '١٠٨٫٥ مليار': '108500000000', '108٫5 مليار': '108500000000', '108.5 مليار': '108500000000', '108,5 مليار': '108500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R163: 108.5B/108T counters
    [/^(مائة وتسعة مليارا ونصف|مئة وتسعة مليارا ونصف|مائة وتسع مليارا ونصف|مائة وتسعة ونصف مليار|مئة وتسعة ونصف مليار|مايه وتسعة مليارا ونصف|einhundertneuneinhalb milliarden|hundertneuneinhalb milliarden|einhundertundneuneinhalb milliarden|hundertundneuneinhalb milliarden|مائة وتسعة تريليونا|مئة وتسعة تريليونا|مايه وتسعة تريليونا|مائة وتسع تريليونا|einhundertneun billionen|hundertneun billionen|einhundertundneun billionen|hundertundneun billionen|١٠٩٫٥ مليار|109٫5 مليار|109\.5 مليار|109,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وتسعة مليارا ونصف': '109500000000', 'مئة وتسعة مليارا ونصف': '109500000000', 'مائة وتسع مليارا ونصف': '109500000000', 'مائة وتسعة ونصف مليار': '109500000000', 'مئة وتسعة ونصف مليار': '109500000000', 'مايه وتسعة مليارا ونصف': '109500000000', 'einhundertneuneinhalb milliarden': '109500000000', 'hundertneuneinhalb milliarden': '109500000000', 'einhundertundneuneinhalb milliarden': '109500000000', 'hundertundneuneinhalb milliarden': '109500000000', 'مائة وتسعة تريليونا': '109000000000000', 'مئة وتسعة تريليونا': '109000000000000', 'مايه وتسعة تريليونا': '109000000000000', 'مائة وتسع تريليونا': '109000000000000', 'einhundertneun billionen': '109000000000000', 'hundertneun billionen': '109000000000000', 'einhundertundneun billionen': '109000000000000', 'hundertundneun billionen': '109000000000000', '١٠٩٫٥ مليار': '109500000000', '109٫5 مليار': '109500000000', '109.5 مليار': '109500000000', '109,5 مليار': '109500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R164: 109.5B/109T counters
    [/^(اتنين وستين مليارا ونصف|اثنين وستين مليارا ونصف|اثنان وستون مليارا ونصف|zweiundsechzigeinhalb milliarden|اتنين وستين تريليونا|اثنين وستين تريليونا|اثنان وستون تريليونا|zweiundsechzig billionen|٦٢٫٥ مليار|62٫5 مليار|62\.5 مليار|62,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اتنين وستين مليارا ونصف': '62500000000', 'اثنين وستين مليارا ونصف': '62500000000', 'اثنان وستون مليارا ونصف': '62500000000', 'zweiundsechzigeinhalb milliarden': '62500000000', 'اتنين وستين تريليونا': '62000000000000', 'اثنين وستين تريليونا': '62000000000000', 'اثنان وستون تريليونا': '62000000000000', 'zweiundsechzig billionen': '62000000000000', '٦٢٫٥ مليار': '62500000000', '62٫5 مليار': '62500000000', '62.5 مليار': '62500000000', '62,5 مليار': '62500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R117
    [/^(واحد وخمسين مليارا ونصف|واحد وخمسون مليارا ونصف|einundfünfzigeinhalb milliarden|واحد وخمسين تريليونا|واحد وخمسون تريليونا|einundfünfzig billionen|٥١٫٥ مليار|51٫5 مليار|51\.5 مليار|51,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'واحد وخمسين مليارا ونصف': '51500000000', 'واحد وخمسون مليارا ونصف': '51500000000', 'einundfünfzigeinhalb milliarden': '51500000000', 'واحد وخمسين تريليونا': '51000000000000', 'واحد وخمسون تريليونا': '51000000000000', 'einundfünfzig billionen': '51000000000000', '٥١٫٥ مليار': '51500000000', '51٫5 مليار': '51500000000', '51.5 مليار': '51500000000', '51,5 مليار': '51500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R106
    [/^(ستة وتلاتين مليارا ونصف|ستة وثلاثون مليارا ونصف|sechsunddreißigeinhalb milliarden|ستة وتلاتين تريليونا|ستة وثلاثون تريليونا|sechsunddreißig billionen|٣٢٫٥ مليار|32٫5 مليار|32\.5 مليار|32,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ستة وتلاتين مليارا ونصف': '36500000000', 'ستة وثلاثون مليارا ونصف': '36500000000', 'sechsunddreißigeinhalb milliarden': '36500000000', 'ستة وتلاتين تريليونا': '36000000000000', 'ستة وثلاثون تريليونا': '36000000000000', 'sechsunddreißig billionen': '36000000000000', '٣٢٫٥ مليار': '32500000000', '32٫5 مليار': '32500000000', '32.5 مليار': '32500000000', '32,5 مليار': '32500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R91
    [/^(خمسة وتلاتين مليارا ونصف|خمسة وثلاثون مليارا ونصف|fünfunddreißigeinhalb milliarden|خمسة وتلاتين تريليونا|خمسة وثلاثون تريليونا|fünfunddreißig billionen|٣١٫٥ مليار|31٫5 مليار|31\.5 مليار|31,5 مليار|أربعة وتلاتين مليارا ونصف|أربعة وثلاثون مليارا ونصف|vierunddreißigeinhalb milliarden|أربعة وتلاتين تريليونا|أربعة وثلاثون تريليونا|vierunddreißig billionen|٣٠٫٥ مليار|30٫5 مليار|30\.5 مليار|30,5 مليار|تلاتة وتلاتين مليارا ونصف|ثلاثة وثلاثون مليارا ونصف|dreiunddreißigeinhalb milliarden|تلاتة وتلاتين تريليونا|ثلاثة وثلاثون تريليونا|dreiunddreißig billionen|٢٩٫٥ مليار|29٫5 مليار|29\.5 مليار|29,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'خمسة وتلاتين مليارا ونصف': '35500000000', 'خمسة وثلاثون مليارا ونصف': '35500000000', 'fünfunddreißigeinhalb milliarden': '35500000000', 'خمسة وتلاتين تريليونا': '35000000000000', 'خمسة وثلاثون تريليونا': '35000000000000', 'fünfunddreißig billionen': '35000000000000', '٣١٫٥ مليار': '31500000000', '31٫5 مليار': '31500000000', '31.5 مليار': '31500000000', '31,5 مليار': '31500000000', 'أربعة وتلاتين مليارا ونصف': '34500000000', 'أربعة وثلاثون مليارا ونصف': '34500000000', 'vierunddreißigeinhalb milliarden': '34500000000', 'أربعة وتلاتين تريليونا': '34000000000000', 'أربعة وثلاثون تريليونا': '34000000000000', 'vierunddreißig billionen': '34000000000000', '٣٠٫٥ مليار': '30500000000', '30٫5 مليار': '30500000000', '30.5 مليار': '30500000000', '30,5 مليار': '30500000000', 'تلاتة وتلاتين مليارا ونصف': '33500000000', 'ثلاثة وثلاثون مليارا ونصف': '33500000000', 'dreiunddreißigeinhalb milliarden': '33500000000', 'تلاتة وتلاتين تريليونا': '33000000000000', 'ثلاثة وثلاثون تريليونا': '33000000000000', 'dreiunddreißig billionen': '33000000000000', '٢٩٫٥ مليار': '29500000000', '29٫5 مليار': '29500000000', '29.5 مليار': '29500000000', '29,5 مليار': '29500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R88
    [/^(خمسة وعشرون مليارا ونصف|fünfundzwanzigeinhalb milliarden|خمسة وعشرون تريليونا|fünfundzwanzig billionen|٢١٫٥ مليار|21٫5 مليار|21\.5 مليار|21,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'خمسة وعشرون مليارا ونصف': '25500000000', 'fünfundzwanzigeinhalb milliarden': '25500000000', 'خمسة وعشرون تريليونا': '25000000000000', 'fünfundzwanzig billionen': '25000000000000', '٢١٫٥ مليار': '21500000000', '21٫5 مليار': '21500000000', '21.5 مليار': '21500000000', '21,5 مليار': '21500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R80
    [/^(واحد وعشرون مليارا ونصف|einundzwanzigeinhalb milliarden|واحد وعشرون تريليونا|einundzwanzig billionen|١٧٫٥ مليار|17٫5 مليار|17\.5 مليار|17,5 مليار|عشرون مليارا ونصف|zwanzigeinhalb milliarden|عشرون تريليونا|zwanzig billionen|١٦٫٥ مليار|16٫5 مليار|16\.5 مليار|16,5 مليار|تسعة عشر مليارا ونصف|neunzehneinhalb milliarden|تسعة عشر تريليونا|neunzehn billionen|١٥٫٥ مليار|15٫5 مليار|15\.5 مليار|15,5 مليار|ثمانية عشر مليارا ونصف|achtzehneinhalb milliarden|ثمانية عشر تريليونا|achtzehn billionen|١٤٫٥ مليار|14٫5 مليار|14\.5 مليار|14,5 مليار|سبعة عشر مليارا ونصف|siebzehneinhalb milliarden|سبعة عشر تريليونا|siebzehn billionen|١٣٫٥ مليار|13٫5 مليار|13\.5 مليار|13,5 مليار|ستة عشر مليارا ونصف|sechzehneinhalb milliarden|ستة عشر تريليونا|sechzehn billionen|١٢٫٥ مليار|12٫5 مليار|12\.5 مليار|12,5 مليار|أربعة عشر مليارا ونصف|vierzehneinhalb milliarden|خمسة عشر تريليونا|fünfzehn billionen|١١٫٥ مليار|11٫5 مليار|11\.5 مليار|11,5 مليار|ثلاثة عشر مليارا ونصف|dreizehneinhalb milliarden|أربعة عشر تريليونا|vierzehn billionen|١٠٫٥ مليار|10٫5 مليار|10\.5 مليار|10,5 مليار|اثنا عشر مليارا ونصف|zwölfeinhalb milliarden|ثلاثة عشر تريليونا|dreizehn billionen|٩٫٥ مليار|9٫5 مليار|9\.5 مليار|9,5 مليار|أحد عشر مليارا ونصف|elfeinhalb milliarden|اثنا عشر تريليونا|zwölf billionen|٨٫٥ مليار|8٫5 مليار|8\.5 مليار|8,5 مليار|عشرة مليارات ونصف|zehneinhalb milliarden|عشرة تريليونات|elf billionen|٧٫٥ مليار|7٫5 مليار|7\.5 مليار|7,5 مليار|zehn milliarden|تسعة تريليونات|zehn billionen|٦٫٥ مليار|6٫5 مليار|6\.5 مليار|6,5 مليار|تسعة مليارات ونصف|neuneinhalb milliarden|ثمانية تريليونات|neun billionen|٥٫٥ مليار|5٫5 مليار|5\.5 مليار|5,5 مليار|سبعمائة ألف|siebenhunderttausend|ثمانمائة ألف|achthunderttausend|ثمانية مليارات ونصف|achteinhalb milliarden|سبعة تريليونات|acht billionen|٤٫٥ مليار|4٫5 مليار|4\.5 مليار|4,5 مليار|أربعمائة ألف|vierhunderttausend|خمسمائة ألف|fünfhunderttausend|سبعة مليارات ونصف|siebeneinhalb milliarden|ستة تريليونات|sieben billionen|٣٫٥ مليار|3٫5 مليار|3\.5 مليار|3,5 مليار|سبعون ألفا|siebzigtausend|ستمائة ألف|sechshunderttausend|ثلاثمائة ألف|dreihunderttausend|ستة مليارات ونصف|sechseinhalb milliarden|خمسة تريليونات|fünf billionen|eine dreiviertelmillion|٢٫٥ مليار|2٫5 مليار|2\.5 مليار|2,5 مليار|تسعون ألفا|ثمانون ألفا|neunzigtausend|achtzigtausend|تسعمائة ألف|neunhunderttausend|مائتا ألف|zweihunderttausend|أربعة ملايين ونصف|viereinhalb millionen|خمسة مليارات ونصف|fünfeinhalb milliarden|أربعة تريليونات|vier billionen|eine viertelmillion|ثلاثة أرباع مليون|drei viertelmillionen|١٫٥ مليار|1٫5 مليار|1\.5 مليار|1,5 مليار|ثمانون مليونا|تسعون مليونا|sechs milliarden|sieben milliarden|siebzig millionen|achtzig millionen|3,5 millionen|٤٫٥ مليون|4٫5 مليون|4.5 مليون|drei billionen|ثلاثة تريليونات|ستة ملايين ونصف|sechseinhalb millionen|ثلاث مليارات ونصف|dreieinhalb milliarden|نصف تريليون|eine halbe billion|خمسة ملايين ونصف|ملياران ونصف|خمسون مليونا|أربعون مليونا|ستون مليونا|سبعون مليونا|fünfeinhalb millionen|zweieinhalb milliarden|vier milliarden|fünf milliarden|fünfzig millionen|vierzig millionen|sechzig millionen|2,5 millionen|2\.5 millionen|٣٫٥ مليون|3٫5 مليون|3\.5 مليون|2,5 milliarden|تريليون|ألف مليار|eine billion|zwei billionen|tausend milliarden|ثلاثة مليارات ونصف|خمسة وعشرون مليونا|ثلاثون مليونا|مليار ونصف|نصف مليار|ربع مليار|مائتا مليون|مئتا مليون|eine halbe milliarde|anderthalb milliarden|1,5 milliarden|drei milliarden|fünfundzwanzig millionen|dreißig millionen|zweihundert millionen|نصف ألف|ألف ونصف|ثلاثة أرباع المليون|واحد وعشرون مليونا|eineinhalb millionen|anderthalb millionen|zweieinhalb millionen|einundzwanzig millionen|eine halbe million|tausend millionen|hundert millionen|zwanzig millionen|ثلاثة مليارات|خمسة مليارات|عشرة مليارات|مليونان ونصف|مليون ونصف|عشرون مليونا|مائة مليون|مئة مليون|ألف مليون|نصف مليون|ربع مليون|ملياران|مليارين|1,5 millionen|1\.5 millionen|مليون ومائة ألف|ثلاثة ملايين|خمسة ملايين|عشرة ملايين|مليونان|مليونين|مليون|مليار|eine million|zwei millionen|drei millionen|zehn millionen|1 million|2 millionen|million|eine milliarde|zwei milliarden|milliarde|ثلاثة عشر ألفا|خمسة عشر ألفا|مائة ألف|مئة ألف|عشرة آلاف وخمسمائة|ألف ومائتان|ألفا ومائة|dreizehntausend|fünfzehntausend|einhunderttausend|hunderttausend|zehntausendfünfhundert|tausendfünfhundert|أحد عشر ألفا|اثنا عشر ألفا|عشرون ألفا|ثلاثون ألفا|ألف وثلاثمائة|ألفان وثلاثمائة|خمسة آلاف وخمسمائة|أربعة آلاف وخمسمائة|ألف ومائة وخمسون|ألف ومئتان وخمسون|elftausend|zwölftausend|zwanzigtausend|dreißigtausend|eintausendzweihundert|zweitausenddreihundert|fünftausendfünfhundert|viertausendfünfhundert|ألف وخمسمائة|ألفان وخمسمائة|ستة آلاف|سبعة آلاف|ثمانية آلاف|تسعة آلاف|عشرة آلاف|ثلثمائة|اربعمائة|سبعمائة|ثمانمائة|viertausend|sechtausend|siebentausend|achttausend|neuntausend|zweihundertfünfzig|eintausendfünfhundert|zweitausendfünfhundert|ألف ومائة|ألف ومئة|ألف ومئتان|ألفان ومائة|أربعة آلاف|ثلاثمائة|أربعمائة|ستمائة|تسعمائة|vierhundert|sechshundert|dreitausend|fünftausend|خمسة آلاف|مئتان|مائتين|مئة|مائة|خمسمائة|ألفان|ألفين|ثلاثة آلاف|zweihundert|dreihundert|einhundert|eintausend|zweitausend|hundert|fünfhundert|tausend)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'واحد وعشرون مليارا ونصف': '21500000000', 'einundzwanzigeinhalb milliarden': '21500000000', 'واحد وعشرون تريليونا': '21000000000000', 'einundzwanzig billionen': '21000000000000', '١٧٫٥ مليار': '17500000000', '17٫5 مليار': '17500000000', '17.5 مليار': '17500000000', '17,5 مليار': '17500000000', 'عشرون مليارا ونصف': '20500000000', 'zwanzigeinhalb milliarden': '20500000000', 'عشرون تريليونا': '20000000000000', 'zwanzig billionen': '20000000000000', '١٦٫٥ مليار': '16500000000', '16٫5 مليار': '16500000000', '16.5 مليار': '16500000000', '16,5 مليار': '16500000000', 'تسعة عشر مليارا ونصف': '19500000000', 'neunzehneinhalb milliarden': '19500000000', 'تسعة عشر تريليونا': '19000000000000', 'neunzehn billionen': '19000000000000', '١٥٫٥ مليار': '15500000000', '15٫5 مليار': '15500000000', '15.5 مليار': '15500000000', '15,5 مليار': '15500000000', 'ثمانية عشر مليارا ونصف': '18500000000', 'achtzehneinhalb milliarden': '18500000000', 'ثمانية عشر تريليونا': '18000000000000', 'achtzehn billionen': '18000000000000', '١٤٫٥ مليار': '14500000000', '14٫5 مليار': '14500000000', '14.5 مليار': '14500000000', '14,5 مليار': '14500000000', 'سبعة عشر مليارا ونصف': '17500000000', 'siebzehneinhalb milliarden': '17500000000', 'سبعة عشر تريليونا': '17000000000000', 'siebzehn billionen': '17000000000000', '١٣٫٥ مليار': '13500000000', '13٫5 مليار': '13500000000', '13.5 مليار': '13500000000', '13,5 مليار': '13500000000', 'ستة عشر مليارا ونصف': '16500000000', 'sechzehneinhalb milliarden': '16500000000', 'ستة عشر تريليونا': '16000000000000', 'sechzehn billionen': '16000000000000', '١٢٫٥ مليار': '12500000000', '12٫5 مليار': '12500000000', '12.5 مليار': '12500000000', '12,5 مليار': '12500000000', 'أربعة عشر مليارا ونصف': '14500000000', 'vierzehneinhalb milliarden': '14500000000', 'خمسة عشر تريليونا': '15000000000000', 'fünfzehn billionen': '15000000000000', '١١٫٥ مليار': '11500000000', '11٫5 مليار': '11500000000', '11.5 مليار': '11500000000', '11,5 مليار': '11500000000', 'ثلاثة عشر مليارا ونصف': '13500000000', 'dreizehneinhalb milliarden': '13500000000', 'أربعة عشر تريليونا': '14000000000000', 'vierzehn billionen': '14000000000000', '١٠٫٥ مليار': '10500000000', '10٫5 مليار': '10500000000', '10.5 مليار': '10500000000', '10,5 مليار': '10500000000', 'اثنا عشر مليارا ونصف': '12500000000', 'zwölfeinhalb milliarden': '12500000000', 'ثلاثة عشر تريليونا': '13000000000000', 'dreizehn billionen': '13000000000000', '٩٫٥ مليار': '9500000000', '9٫5 مليار': '9500000000', '9.5 مليار': '9500000000', '9,5 مليار': '9500000000', 'أحد عشر مليارا ونصف': '11500000000', 'elfeinhalb milliarden': '11500000000', 'اثنا عشر تريليونا': '12000000000000', 'zwölf billionen': '12000000000000', '٨٫٥ مليار': '8500000000', '8٫5 مليار': '8500000000', '8.5 مليار': '8500000000', '8,5 مليار': '8500000000', 'عشرة مليارات ونصف': '10500000000', 'zehneinhalb milliarden': '10500000000', 'عشرة تريليونات': '10000000000000', 'elf billionen': '11000000000000', '٧٫٥ مليار': '7500000000', '7٫5 مليار': '7500000000', '7.5 مليار': '7500000000', '7,5 مليار': '7500000000', 'zehn milliarden': '10000000000', 'تسعة تريليونات': '9000000000000', 'zehn billionen': '10000000000000', '٦٫٥ مليار': '6500000000', '6٫5 مليار': '6500000000', '6.5 مليار': '6500000000', '6,5 مليار': '6500000000', 'تسعة مليارات ونصف': '9500000000', 'neuneinhalb milliarden': '9500000000', 'ثمانية تريليونات': '8000000000000', 'neun billionen': '9000000000000', '٥٫٥ مليار': '5500000000', '5٫5 مليار': '5500000000', '5.5 مليار': '5500000000', '5,5 مليار': '5500000000', 'سبعمائة ألف': '700000', 'siebenhunderttausend': '700000', 'ثمانمائة ألف': '800000', 'achthunderttausend': '800000', 'ثمانية مليارات ونصف': '8500000000', 'achteinhalb milliarden': '8500000000', 'سبعة تريليونات': '7000000000000', 'acht billionen': '8000000000000', '٤٫٥ مليار': '4500000000', '4٫5 مليار': '4500000000', '4.5 مليار': '4500000000', '4,5 مليار': '4500000000', 'أربعمائة ألف': '400000', 'vierhunderttausend': '400000', 'خمسمائة ألف': '500000', 'fünfhunderttausend': '500000', 'سبعة مليارات ونصف': '7500000000', 'siebeneinhalb milliarden': '7500000000', 'ستة تريليونات': '6000000000000', 'sieben billionen': '7000000000000', '٣٫٥ مليار': '3500000000', '3٫5 مليار': '3500000000', '3.5 مليار': '3500000000', '3,5 مليار': '3500000000', 'سبعون ألفا': '70000', 'siebzigtausend': '70000', 'ستمائة ألف': '600000', 'sechshunderttausend': '600000', 'ثلاثمائة ألف': '300000', 'dreihunderttausend': '300000', 'ستة مليارات ونصف': '6500000000', 'sechseinhalb milliarden': '6500000000', 'خمسة تريليونات': '5000000000000', 'fünf billionen': '5000000000000', 'eine dreiviertelmillion': '750000', '٢٫٥ مليار': '2500000000', '2٫5 مليار': '2500000000', '2.5 مليار': '2500000000', '2,5 مليار': '2500000000', 'تسعون ألفا': '90000', 'ثمانون ألفا': '80000', 'neunzigtausend': '90000', 'achtzigtausend': '80000', 'تسعمائة ألف': '900000', 'neunhunderttausend': '900000', 'مائتا ألف': '200000', 'zweihunderttausend': '200000', 'أربعة ملايين ونصف': '4500000', 'viereinhalb millionen': '4500000', 'خمسة مليارات ونصف': '5500000000', 'fünfeinhalb milliarden': '5500000000', 'أربعة تريليونات': '4000000000000', 'vier billionen': '4000000000000', 'eine viertelmillion': '250000', 'ثلاثة أرباع مليون': '750000', 'drei viertelmillionen': '750000', '١٫٥ مليار': '1500000000', '1٫5 مليار': '1500000000', '1.5 مليار': '1500000000', '1,5 مليار': '1500000000', 'ثمانون مليونا': '80000000', 'تسعون مليونا': '90000000', 'sechs milliarden': '6000000000', 'sieben milliarden': '7000000000', 'siebzig millionen': '70000000', 'achtzig millionen': '80000000', '3,5 millionen': '3500000', '٤٫٥ مليون': '4500000', '4٫5 مليون': '4500000', '4.5 مليون': '4500000', 'drei billionen': '3000000000000', 'ثلاثة تريليونات': '3000000000000', 'ستة ملايين ونصف': '6500000', 'sechseinhalb millionen': '6500000', 'ثلاث مليارات ونصف': '3500000000', 'dreieinhalb milliarden': '3500000000', 'نصف تريليون': '500000000000', 'eine halbe billion': '500000000000', 'خمسة ملايين ونصف': '5500000', 'ملياران ونصف': '2500000000', 'خمسون مليونا': '50000000', 'أربعون مليونا': '40000000', 'ستون مليونا': '60000000', 'سبعون مليونا': '70000000', 'fünfeinhalb millionen': '5500000', 'zweieinhalb milliarden': '2500000000', 'vier milliarden': '4000000000', 'fünf milliarden': '5000000000', 'fünfzig millionen': '50000000', 'vierzig millionen': '40000000', 'sechzig millionen': '60000000', '2,5 millionen': '2500000', '2.5 millionen': '2500000', '٣٫٥ مليون': '3500000', '3٫5 مليون': '3500000', '3.5 مليون': '3500000', '2,5 milliarden': '2500000000', 'تريليون': '1000000000000', 'ألف مليار': '1000000000000', 'eine billion': '1000000000000', 'zwei billionen': '2000000000000', 'tausend milliarden': '1000000000000', 'ثلاثة مليارات ونصف': '3500000000', 'خمسة وعشرون مليونا': '25000000', 'ثلاثون مليونا': '30000000', 'مليار ونصف': '1500000000', 'نصف مليار': '500000000', 'ربع مليار': '250000000', 'مائتا مليون': '200000000', 'مئتا مليون': '200000000', 'eine halbe milliarde': '500000000', 'anderthalb milliarden': '1500000000', '1,5 milliarden': '1500000000', 'drei milliarden': '3000000000', 'fünfundzwanzig millionen': '25000000', 'dreißig millionen': '30000000', 'zweihundert millionen': '200000000', 'نصف ألف': '500', 'ألف ونصف': '1500', 'ثلاثة أرباع المليون': '750000', 'واحد وعشرون مليونا': '21000000', 'eineinhalb millionen': '1500000', 'anderthalb millionen': '1500000', 'zweieinhalb millionen': '2500000', 'einundzwanzig millionen': '21000000', 'eine halbe million': '500000', 'tausend millionen': '1000000000', 'hundert millionen': '100000000', 'zwanzig millionen': '20000000', 'ثلاثة مليارات': '3000000000', 'خمسة مليارات': '5000000000', 'عشرة مليارات': '10000000000', 'مليونان ونصف': '2500000', 'مليون ونصف': '1500000', 'عشرون مليونا': '20000000', 'مائة مليون': '100000000', 'مئة مليون': '100000000', 'ألف مليون': '1000000000', 'نصف مليون': '500000', 'ربع مليون': '250000', 'ملياران': '2000000000', 'مليارين': '2000000000', '1,5 millionen': '1500000', '1.5 millionen': '1500000', 'مليون ومائة ألف': '1100000', 'ثلاثة ملايين': '3000000', 'خمسة ملايين': '5000000', 'عشرة ملايين': '10000000', 'مليونان': '2000000', 'مليونين': '2000000', 'مليون': '1000000', 'مليار': '1000000000', 'eine million': '1000000', 'zwei millionen': '2000000', 'drei millionen': '3000000', 'zehn millionen': '10000000', '1 million': '1000000', '2 millionen': '2000000', 'million': '1000000', 'eine milliarde': '1000000000', 'zwei milliarden': '2000000000', 'milliarde': '1000000000', 'ثلاثة عشر ألفا': '13000', 'خمسة عشر ألفا': '15000', 'مائة ألف': '100000', 'مئة ألف': '100000', 'عشرة آلاف وخمسمائة': '10500', 'ألف ومائتان': '1200', 'ألفا ومائة': '1100', 'dreizehntausend': '13000', 'fünfzehntausend': '15000', 'einhunderttausend': '100000', 'hunderttausend': '100000', 'zehntausendfünfhundert': '10500', 'tausendfünfhundert': '1500', 'أحد عشر ألفا': '11000', 'اثنا عشر ألفا': '12000', 'عشرون ألفا': '20000', 'ثلاثون ألفا': '30000', 'ألف وثلاثمائة': '1300', 'ألفان وثلاثمائة': '2300', 'خمسة آلاف وخمسمائة': '5500', 'أربعة آلاف وخمسمائة': '4500', 'ألف ومائة وخمسون': '1150', 'ألف ومئتان وخمسون': '1250', 'elftausend': '11000', 'zwölftausend': '12000', 'zwanzigtausend': '20000', 'dreißigtausend': '30000', 'eintausendzweihundert': '1200', 'zweitausenddreihundert': '2300', 'fünftausendfünfhundert': '5500', 'viertausendfünfhundert': '4500', 'ألف وخمسمائة': '1500', 'ألفان وخمسمائة': '2500', 'ستة آلاف': '6000', 'سبعة آلاف': '7000', 'ثمانية آلاف': '8000', 'تسعة آلاف': '9000', 'عشرة آلاف': '10000', 'ثلثمائة': '300', 'اربعمائة': '400', 'سبعمائة': '700', 'ثمانمائة': '800', viertausend: '4000', sechtausend: '6000', siebentausend: '7000', achttausend: '8000', neuntausend: '9000', 'zweihundertfünfzig': '250', eintausendfünfhundert: '1500', zweitausendfünfhundert: '2500', 'ألف ومائة': '1100', 'ألف ومئة': '1100', 'ألف ومئتان': '1200', 'ألفان ومائة': '2100', 'أربعة آلاف': '4000', 'ثلاثمائة': '300', 'أربعمائة': '400', 'ستمائة': '600', 'تسعمائة': '900', vierhundert: '400', sechshundert: '600', dreitausend: '3000', 'fünftausend': '5000', 'خمسة آلاف': '5000', 'مئتان': '200', 'مائتين': '200', 'مئة': '100', 'مائة': '100', 'خمسمائة': '500', 'ألفان': '2000', 'ألفين': '2000', 'ثلاثة آلاف': '3000', zweihundert: '200', dreihundert: '300', einhundert: '100', eintausend: '1000', zweitausend: '2000', hundert: '100', 'fünfhundert': '500', tausend: '1000' } as Record<string, string>)[w.toLowerCase()] ?? w],
    // R49/R50/R53 word counters; R54: ثلاثة عشر ألفا/dreizehntausend…
    [/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)],
    [/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x6f0)],
    // R23 R42: '٨٠ بالمئة' accuracy zeroed (٪/% stripped, word not).
    // R23 R43: '80 Prozent' accuracy / '8 Punkte' score zeroed.
    [/أسئلة\s+بشكل\s+صحيح|بشكل\s+صحيح|punkte\s+geschafft|points\s+scored|richtig,\s*\d+\s+falsch|correct,\s*\d+\s+wrong|geschafft|scored|points?|richtige\s+fragen|antworten\s+waren\s+richtig|correct\s+questions|questions\s+answered\s+correctly|answers\s+correct|إجابات\s+صحيحة|أسئلة\s+صحيحة|إجابات\s+صح|صحيحة|sterne\s+erreicht|punkte\s+erreicht|erreicht|stars|٪|%|في المئة|في المائة|بالمئة|بالمائة|prozent|percent|vom hundert|v\.\s*h\.|\bvh\b|korrekt|antworten|beantwortet|treffern|treffer|fragen|richtige?n?\s+antworten|correct\s+answers|questions?\s+correct|أسئلة\s+صحيحة|إجابات\s+صحيحة|إجابة\s+صحيحة|richtig|correct|right|punkte?n?|pkt\.?|p\.|نقاط|نقطة|sterne|pct|مرة يومياً|مرة يوميا|يومياً|يوميا|مرة باليوم|مرة في اليوم|مرةً|مرة|مرات|تسبيحات|تسبيحة|تسبيح|ذكر/gi, ''],
  ]).trim() // R46/R47/R48: يومياً/Pkt./Sterne
    .replace(/^[~≈«"“*]\s*/, '').replace(/\s*[»"”*!]$/, '') // R47: '~1000'/'«1000»'/'*1000'
    // R23 R44: '(1000)' parenthesised counter zeroed.
    // R23 R45: '1000x'/'×1000'/'1000+' counters zeroed likewise.
    .replace(/^[\[(](.*)[\])]$/, '$1').trim() // R46: '[1000]'
    .replace(/(\d)\s*[- ]?mal[.!]?$/i, '$1') // R46/R47: '1000-mal.'/'1000 mal!'
    .replace(/^[×x]\s*/i, '').replace(/\s*[x×+]$/i, '').replace(/\s*\.$/, '').trim(); // R46: '1000 مرةً.'
  // R23 R42: space/apostrophe grouping ('1 000' / "1'000") zeroed too.
  // R23 R43: German dot grouping ('1.000') read as 1.
  if (/^[+-]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) {
    t = t.replace(/\./g, '').replace(',', '.');
  } else if (/^[+-]?\d{1,3}([,٬'’_\s\u00a0\u202f]\d{3})+(\.\d+)?$/.test(t)) {
    t = t.replace(/[,٬'’_\s\u00a0\u202f]/g, '');
  } else t = t.replace('٫', '.').replace(',', '.');
  return Number(t);
};
// R23 R42: a fraction score ('8/10' / '٨ من ١٠', how results are
// written/shared) zeroed the score and failed a passing result;
// fraction accuracy ('80/100') zeroed likewise.
const resultFraction = (v: unknown): [number, number] | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim().normalize('NFKC')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
  // R23 R43: German '8 von 10' / '8/10 Punkte' zeroed likewise.
  // R23 R44: '8 out of 10' / '٨ من أصل ١٠' / '8 von 10 Punkten' zeroed.
  // R23 R45: '8 of 10' / labelled 'Score: 8/10' zeroed likewise.
  // R23 R47: '8/10 pts'/'Score 8 of 10' (no colon)/'8 من 10 نقاط'/
  // '8/10 (80%)'/'80% (8/10)' zeroed likewise.
  // R49: word fraction ('acht von zehn' / '٨ من عشرة') zeroed.
  const wordNums: Record<string, string> = {
    null: '0', eins: '1', ein: '1', zwei: '2', drei: '3', vier: '4',
    fünf: '5', sechs: '6', sieben: '7', acht: '8', neun: '9', zehn: '10',
    elf: '11', zwölf: '12', zwanzig: '20',
    // R50: English word fraction ('eight out of ten').
    zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5',
    six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
    eleven: '11', twelve: '12', twenty: '20',
    'واحد': '1', 'اثنان': '2', 'ثلاثة': '3', 'أربعة': '4', 'خمسة': '5',
    'ستة': '6', 'سبعة': '7', 'ثمانية': '8', 'تسعة': '9', 'عشرة': '10',
  };
  const tWords = t.replace(/(^|[\s/])(null|eins|ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|zwanzig|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|واحد|اثنان|ثلاثة|أربعة|خمسة|ستة|سبعة|ثمانية|تسعة|عشرة)(?=[\s/]|$)/gi, // R52: 'acht/zehn' word-slash
    (_m, pre: string, w: string) => `${pre}${wordNums[w.toLowerCase()] ?? w}`);
  const m = tWords.replace(/^(?:dein ergebnis|deine punktzahl|du hast|erreichte punkte|gesamtpunktzahl|gesamtpunkte|endstand|spielstand|ergebnisstand|punktestand|score|punktzahl|punkte|ergebnis|result|sterne|stars|نجوم|richtig|النقاط|نقاطك|النتيجة|نتيجة|الدرجة|درجتك|نتيجتك|نتيجته|نتيجتها|حصل على|حصلت على|جبت|جبتي|أحرزت|سجلت|you got|geschafft)\s*:?\s+/i, '') // R51-R53 labels; R58: سجلت 8 من 10/You got/Geschafft:; R57: جبت 8 من 10; R54: Gesamtpunktzahl/النقاط:
    .replace(/^\d+(?:\.\d+)?%\s*\((.*)\)$/, '$1')
    .match(/^(\d+(?:[.,]\d+)?)\s*(?:punkte?n?\s+|نقاط\s+|correct\s+answers?\s+|richtige?n?\s+antworten\s+|إجابات صحيحة\s+|أسئلة صحيحة\s+|correct\s+|richtige?n?\s+|sterne\s+|stars?\s+|نجوم\s+|treffer\s+)?(?:\/|out of|of|aus|من أصل|من|von|:)\s*(\d+(?:[.,]\d+)?)\s*(?:punkte?n? erreicht|sterne erreicht|fragen richtig(?: beantwortet)?|punkte?n?|points?|pts|sterne|stars?|fragen|نقاط|نقطة|نجوم|صحيحة|صح|إجابات صحيحة|أسئلة صحيحة|answers correct|correct|korrekt|right|sternen|antworten richtig|richtig beantwortet|richtig|treffern|treffer|⭐|★|✅|✔|✓)?\s*(?:\(\d+(?:[.,]\d+)?%\))?$/i); // R46-R53; R54: korrekt/Antworten richtig/Treffer/Sterne von
  if (!m) return null;
  const den = Number(m[2].replace(',', '.'));
  return den > 0 ? [Number(m[1].replace(',', '.')), den] : null;
};
const resultKey = (v: unknown): string => typeof v === 'string'
  ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff\ufe0f]/g, '').trim().toLowerCase() // R47: ✔️
  : '';
// R23 R38: fullwidth id/setId split merge slots from their twins.
const resultId = (v: unknown): string =>
  typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim()
  : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const resultFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  // R23 R44: bestanden/ناجح/✓/ja passed flags read as failed
  // ('nicht bestanden' is not in the list, so it still fails).
  ['true', 'yes', 'ja', 'on', '1', '١', 'نعم', 'أيوه', 'ايوه',
   'bestanden', 'pass', 'passed', 'ناجح', 'ناجحة', '✓', '✔',
   // R23 R45: erfolgreich/اجتاز/'bestanden ✓' read as failed
   // ('nicht erfolgreich' is not in the list, so it still fails).
   'erfolgreich', 'اجتاز', 'اجتازت', 'bestanden ✓', 'bestanden ✔',
   // R23 R46: نجح/gewonnen/won/فاز/✅ read as failed; 'passed!'/
   // 'Bestanden.' punctuation too ('لم ينجح'/'nicht gewonnen' stay out).
   'نجح', 'نجحت', 'gewonnen', 'won', 'فاز', 'فازت', '✅',
   // R23 R47: 'passed ✓'/'gewonnen 🏆'/bare 🏆 read as failed.
   'passed ✓', 'gewonnen 🏆', '🏆',
   // R48: Sieg/geschafft/wahr/⭐/👍 read as failed
   // ('kein Sieg'/'nicht geschafft'/'👎' stay out).
   'sieg', 'geschafft', 'wahr', '⭐', '👍',
   // R49: أحسنت/knapp bestanden/gut gemacht read as failed
   // ('nicht gut gemacht'/'knapp durchgefallen' stay out).
   'أحسنت', 'احسنت', 'knapp bestanden', 'gut gemacht',
   // R50: '✓ bestanden'/super/ممتاز read as failed
   // ('nicht super'/'غير ممتاز' stay out).
   '✓ bestanden', '✔ bestanden', 'super', 'toll', 'bravo',
   'ممتاز', 'ممتازة', 'جيد جدا', 'جيد جداً',
   // R51: sehr gut/ausgezeichnet/رائع/برافو/👏/🎉/ناجح ✓ read as
   // failed ('nicht sehr gut'/'غير رائع'/'sehr schlecht' stay out).
   'sehr gut', 'ausgezeichnet', 'رائع', 'رائعة', 'برافو', '👏', '🎉',
   'ناجح ✓', 'ناجح ✔',
   // R52: مبروك/🏅/🥇/💯/erfolgreich abgeschlossen/sehr gut
   // gemacht/أحسنت صنعا/gut read as failed ('nicht gut' stays out).
   'مبروك', '🏅', '🥇', '💯', 'erfolgreich abgeschlossen',
   'sehr gut gemacht', 'أحسنت صنعا', 'أحسنت صنعاً', 'gut',
   // R53: toll gemacht/prima/klasse/wunderbar/fantastisch/عظيم/
   // أبدعت/ناجح بامتياز/well done/great job/excellent/perfect/🌟
   // read as failed ('nicht prima'/'راسب' stay out).
   'toll gemacht', 'prima', 'klasse', 'wunderbar', 'fantastisch',
   'عظيم', 'أبدعت', 'ابدعت', 'ناجح بامتياز', 'well done', 'great job',
   'excellent', 'perfect', '🌟', 'sehr erfolgreich',
   // R54: super gemacht/success read as failed
   // ('nicht super gemacht'/'no success' stay out).
   'super gemacht', 'success',
   // R56: bestanden mit Auszeichnung/passed with distinction/
   // اجتاز بنجاح read as failed (negations stay out).
   'bestanden mit auszeichnung', 'mit auszeichnung bestanden',
   'sehr gut bestanden', 'gut bestanden', 'erfolgreich bestanden',
   'ناجح بتقدير ممتاز', 'اجتاز بنجاح', 'نجح بتفوق',
   'passed with distinction', 'passed with honors',
   'successfully completed', 'completed successfully',
   'erfolgreich abgeschlossen ✓', 'erfolgreich abgeschlossen ✔',
   // R57: Du hast bestanden/you passed/مبروك نجحت read as failed.
   'du hast bestanden', 'you passed', 'مبروك نجحت', 'اجتزت',
   'أحسنت نجحت', 'احسنت نجحت', 'gerade so bestanden',
   // R58: Du hast es geschafft/نجاح/أنجزت بنجاح read as failed.
   'gut gemacht, bestanden', 'أحسنت، نجحت', 'well done, you passed', // R59 (negations stay out)
   'super, geschafft', 'رائع، أنجزتها', 'great job, you did it', 'لقد نجحت في اللعبة', // R60 (nicht geschafft/لم تنجزها stay out)
   'klasse, bestanden', 'bravo, du hast es geschafft', 'مبروك، فزت', // R61 (nicht gewonnen/لم تفز stay out)
   'you won the game', 'du hast gewonnen', 'لقد فزت',
   'super, du hast gewonnen', 'herzlichen glückwunsch, bestanden', 'تهانينا، فزت', // R62 (negations stay out)
   'أحسنت، فزت', 'رائع، فزت', 'toll, du hast es geschafft', // R63 (nicht bestanden/لم تنجح stay out)
  'أنت الفائز', 'gut gemacht, du hast gewonnen', 'well done, you won', // R64 (nicht gewonnen/لم تفز stay out)
  'أحسنت، لقد فزت', 'مبروك، نجحت', 'أنت ناجح', 'you did it', // R65 (negations stay out)
  'عمل رائع، لقد فزت', 'رائع، لقد نجحت', 'great job, you passed', // R66 (negations stay out)
  'ممتاز، نجحت في اللعبة', 'excellent, you passed', // R67 (negations stay out)
  'أحسنت، أنت الفائز', 'مبروك، أنت الفائز', 'you are the winner', // R68 (negations stay out)
  'رائع، لقد فزت', 'ممتاز، لقد نجحت', // R69 (لم تفز/du hast verloren stay out)
  'برافو، لقد نجحت', 'glückwunsch, du hast gewonnen', // R70 (لم تنجح بعد/du hast nicht gewonnen stay out)
  'super, du hast bestanden', 'toll, du hast gewonnen', 'congratulations, you won', // R71 (negations stay out)
  'prima, du hast bestanden', 'prima, du hast gewonnen', 'great, you won', 'klasse, du hast gewonnen', 'ممتاز، فزت', 'برافو، فزت', // R72 (negations stay out)
  'toll, du hast bestanden', 'excellent, you won', 'klasse, du hast bestanden', 'prima, du hast es geschafft', 'ممتاز، لقد فزت', 'برافو، لقد فزت', // R73 (negations stay out)
  'wunderbar, du hast gewonnen', 'great, you passed', 'أحسنت، لقد نجحت', 'gut gemacht, du hast bestanden', 'congratulations, you passed', 'رائع، أنت الفائز', // R74 (negations stay out)
  'fantastisch, du hast gewonnen', 'fantastisch, du hast bestanden', 'super gemacht, du hast gewonnen', // R75 (negations stay out)
  'wunderbar du hast gewonnen', 'wunderbar! du hast gewonnen', 'wunderbar du hast bestanden', 'toll du hast gewonnen', 'großartig du hast gewonnen', 'أحسنت لقد فزت', 'رائع لقد فزت', // R76 (negations stay out)
  'glückwunsch du hast gewonnen', 'glückwunsch! du hast gewonnen', 'glückwunsch du hast bestanden', 'herzlichen glückwunsch du hast gewonnen', 'مبروك لقد فزت', 'تهانينا لقد فزت', // R77 (negations stay out)
  'herzlichen glückwunsch! du hast gewonnen', 'herzlichen glückwunsch, du hast bestanden', 'herzlichen glückwunsch du hast bestanden', // R78 (negations stay out)
  'gratulation du hast gewonnen', 'gratulation! du hast gewonnen', 'gratulation, du hast bestanden', 'gratulation du hast bestanden', // R79 (negations stay out)
  'toll gemacht du hast gewonnen', 'toll gemacht! du hast gewonnen', 'toll gemacht, du hast bestanden', 'toll gemacht du hast bestanden', // R80 (negations stay out)
  'super gemacht du hast gewonnen', 'super gemacht! du hast gewonnen', 'super gemacht, du hast bestanden', 'super gemacht du hast bestanden', // R81 (negations stay out)
  'klasse gemacht du hast gewonnen', 'klasse gemacht! du hast gewonnen', 'klasse gemacht, du hast bestanden', 'klasse gemacht du hast bestanden', // R82 (negations stay out)
  'wow gemacht du hast gewonnen', 'wow gemacht! du hast gewonnen', 'wow gemacht, du hast bestanden', 'wow gemacht du hast bestanden', // R83 (negations stay out)
  'yay gemacht du hast gewonnen', 'yay gemacht! du hast gewonnen', 'yay gemacht, du hast bestanden', 'yay gemacht du hast bestanden', // R84 (negations stay out)
  'hurra gemacht du hast gewonnen', 'hurra gemacht! du hast gewonnen', 'hurra gemacht, du hast bestanden', 'hurra gemacht du hast bestanden', // R85 (negations stay out)
  'juhu gemacht du hast gewonnen', 'juhu gemacht! du hast gewonnen', 'juhu gemacht, du hast bestanden', 'juhu gemacht du hast bestanden', // R86 (negations stay out)
  'bravo gemacht du hast gewonnen', 'bravo gemacht! du hast gewonnen', 'bravo gemacht, du hast bestanden', 'bravo gemacht du hast bestanden', // R87 (negations stay out)
  'toll gemacht du hast gewonnen', 'toll gemacht! du hast gewonnen', 'toll gemacht, du hast bestanden', 'toll gemacht du hast bestanden', // R88 (negations stay out)
  'stark gemacht du hast gewonnen', 'stark gemacht! du hast gewonnen', 'stark gemacht, du hast bestanden', 'stark gemacht du hast bestanden', // R89 (negations stay out)
  'cool gemacht du hast gewonnen', 'cool gemacht! du hast gewonnen', 'cool gemacht, du hast bestanden', 'cool gemacht du hast bestanden', // R90 (negations stay out)
  'fein gemacht du hast gewonnen', 'fein gemacht! du hast gewonnen', 'fein gemacht, du hast bestanden', 'fein gemacht du hast bestanden', // R91 (negations stay out)
  'gut gemacht du hast gewonnen', 'gut gemacht! du hast gewonnen', 'gut gemacht, du hast bestanden', 'gut gemacht du hast bestanden', // R92 (negations stay out)
  'schön gemacht du hast gewonnen', 'schön gemacht! du hast gewonnen', 'schön gemacht, du hast bestanden', 'schön gemacht du hast bestanden', // R93 (negations stay out)
  'prima gemacht du hast gewonnen', 'prima gemacht! du hast gewonnen', 'prima gemacht, du hast bestanden', 'prima gemacht du hast bestanden', // R94 (negations stay out)
  'wunderbar gemacht du hast gewonnen', 'wunderbar gemacht! du hast gewonnen', 'wunderbar gemacht, du hast bestanden', 'wunderbar gemacht du hast bestanden', // R95 (negations stay out)
  'fantastisch gemacht du hast gewonnen', 'fantastisch gemacht! du hast gewonnen', 'fantastisch gemacht, du hast bestanden', 'fantastisch gemacht du hast bestanden', // R96 (negations stay out)
  'großartig gemacht du hast gewonnen', 'großartig gemacht! du hast gewonnen', 'großartig gemacht, du hast bestanden', 'großartig gemacht du hast bestanden', // R97 (negations stay out)
  'herrlich gemacht du hast gewonnen', 'herrlich gemacht! du hast gewonnen', 'herrlich gemacht, du hast bestanden', 'herrlich gemacht du hast bestanden', // R98 (negations stay out)
  'prächtig gemacht du hast gewonnen', 'prächtig gemacht! du hast gewonnen', 'prächtig gemacht, du hast bestanden', 'prächtig gemacht du hast bestanden', // R99 (negations stay out)
  'ausgezeichnet gemacht du hast gewonnen', 'ausgezeichnet gemacht! du hast gewonnen', 'ausgezeichnet gemacht, du hast bestanden', 'ausgezeichnet gemacht du hast bestanden', // R100 (negations stay out)
  'hervorragend gemacht du hast gewonnen', 'hervorragend gemacht! du hast gewonnen', 'hervorragend gemacht, du hast bestanden', 'hervorragend gemacht du hast bestanden', // R101 (negations stay out)
  'glänzend gemacht du hast gewonnen', 'glänzend gemacht! du hast gewonnen', 'glänzend gemacht, du hast bestanden', 'glänzend gemacht du hast bestanden', // R102 (negations stay out)
  'großartig gemacht du hast gewonnen', 'großartig gemacht! du hast gewonnen', 'großartig gemacht, du hast bestanden', 'großartig gemacht du hast bestanden', // R103 (negations stay out)
  'phänomenal gemacht du hast gewonnen', 'phänomenal gemacht! du hast gewonnen', 'phänomenal gemacht, du hast bestanden', 'phänomenal gemacht du hast bestanden', // R104 (negations stay out)
  'spektakulär gemacht du hast gewonnen', 'spektakulär gemacht! du hast gewonnen', 'spektakulär gemacht, du hast bestanden', 'spektakulär gemacht du hast bestanden', // R105 (negations stay out)
  'grandios gemacht du hast gewonnen', 'grandios gemacht! du hast gewonnen', 'grandios gemacht, du hast bestanden', 'grandios gemacht du hast bestanden', // R106 (negations stay out)
  'fabelhaft gemacht du hast gewonnen', 'fabelhaft gemacht! du hast gewonnen', 'fabelhaft gemacht, du hast bestanden', 'fabelhaft gemacht du hast bestanden', // R107 (negations stay out)
  'traumhaft gemacht du hast gewonnen', 'traumhaft gemacht! du hast gewonnen', 'traumhaft gemacht, du hast bestanden', 'traumhaft gemacht du hast bestanden', // R108 (negations stay out)
  'himmlisch gemacht du hast gewonnen', 'himmlisch gemacht! du hast gewonnen', 'himmlisch gemacht, du hast bestanden', 'himmlisch gemacht du hast bestanden', // R109 (negations stay out)
  'göttlich gemacht du hast gewonnen', 'göttlich gemacht! du hast gewonnen', 'göttlich gemacht, du hast bestanden', 'göttlich gemacht du hast bestanden', // R110 (negations stay out)
  'engelsgleich gemacht du hast gewonnen', 'engelsgleich gemacht! du hast gewonnen', 'engelsgleich gemacht, du hast bestanden', 'engelsgleich gemacht du hast bestanden', // R111 (negations stay out)
  'paradiesisch gemacht du hast gewonnen', 'paradiesisch gemacht! du hast gewonnen', 'paradiesisch gemacht, du hast bestanden', 'paradiesisch gemacht du hast bestanden', // R112 (negations stay out)
  'zauberhaft gemacht du hast gewonnen', 'zauberhaft gemacht! du hast gewonnen', 'zauberhaft gemacht, du hast bestanden', 'zauberhaft gemacht du hast bestanden', // R113 (negations stay out)
  'wundervoll gemacht du hast gewonnen', 'wundervoll gemacht! du hast gewonnen', 'wundervoll gemacht, du hast bestanden', 'wundervoll gemacht du hast bestanden', // R114 (negations stay out)
  'bezaubernd gemacht du hast gewonnen', 'bezaubernd gemacht! du hast gewonnen', 'bezaubernd gemacht, du hast bestanden', 'bezaubernd gemacht du hast bestanden', // R115 (negations stay out)
  'erfreulich gemacht du hast gewonnen', 'erfreulich gemacht! du hast gewonnen', 'erfreulich gemacht, du hast bestanden', 'erfreulich gemacht du hast bestanden', // R116 (negations stay out)
  'beglückend gemacht du hast gewonnen', 'beglückend gemacht! du hast gewonnen', 'beglückend gemacht, du hast bestanden', 'beglückend gemacht du hast bestanden', // R117 (negations stay out)
  'beseligend gemacht du hast gewonnen', 'beseligend gemacht! du hast gewonnen', 'beseligend gemacht, du hast bestanden', 'beseligend gemacht du hast bestanden', // R118 (negations stay out)
  'erfrischend gemacht du hast gewonnen', 'erfrischend gemacht! du hast gewonnen', 'erfrischend gemacht, du hast bestanden', 'erfrischend gemacht du hast bestanden', // R119 (negations stay out)
  'belebend gemacht du hast gewonnen', 'belebend gemacht! du hast gewonnen', 'belebend gemacht, du hast bestanden', 'belebend gemacht du hast bestanden', // R120 (negations stay out)
  'motivierend gemacht du hast gewonnen', 'motivierend gemacht! du hast gewonnen', 'motivierend gemacht, du hast bestanden', 'motivierend gemacht du hast bestanden', // R121 (negations stay out)
  'inspirierend gemacht du hast gewonnen', 'inspirierend gemacht! du hast gewonnen', 'inspirierend gemacht, du hast bestanden', 'inspirierend gemacht du hast bestanden', // R122 (negations stay out)
  'ermutigend gemacht du hast gewonnen', 'ermutigend gemacht! du hast gewonnen', 'ermutigend gemacht, du hast bestanden', 'ermutigend gemacht du hast bestanden', // R123 (negations stay out)
  'unterstützend gemacht du hast gewonnen', 'unterstützend gemacht! du hast gewonnen', 'unterstützend gemacht, du hast bestanden', 'unterstützend gemacht du hast bestanden', // R124 (negations stay out)
  'fördernd gemacht du hast gewonnen', 'fördernd gemacht! du hast gewonnen', 'fördernd gemacht, du hast bestanden', 'fördernd gemacht du hast bestanden', // R125 (negations stay out)
  'helfend gemacht du hast gewonnen', 'helfend gemacht! du hast gewonnen', 'helfend gemacht, du hast bestanden', 'helfend gemacht du hast bestanden', // R126 (negations stay out)
  'beistehend gemacht du hast gewonnen', 'beistehend gemacht! du hast gewonnen', 'beistehend gemacht, du hast bestanden', 'beistehend gemacht du hast bestanden', // R127 (negations stay out)
  'assistierend gemacht du hast gewonnen', 'assistierend gemacht! du hast gewonnen', 'assistierend gemacht, du hast bestanden', 'assistierend gemacht du hast bestanden', // R128 (negations stay out)
  'mitwirkend gemacht du hast gewonnen', 'mitwirkend gemacht! du hast gewonnen', 'mitwirkend gemacht, du hast bestanden', 'mitwirkend gemacht du hast bestanden', // R129 (negations stay out)
  'teilnehmend gemacht du hast gewonnen', 'teilnehmend gemacht! du hast gewonnen', 'teilnehmend gemacht, du hast bestanden', 'teilnehmend gemacht du hast bestanden', // R130 (negations stay out)
  'beteiligt gemacht du hast gewonnen', 'beteiligt gemacht! du hast gewonnen', 'beteiligt gemacht, du hast bestanden', 'beteiligt gemacht du hast bestanden', // R131 (negations stay out)
  'beitretend gemacht du hast gewonnen', 'beitretend gemacht! du hast gewonnen', 'beitretend gemacht, du hast bestanden', 'beitretend gemacht du hast bestanden', // R132 (negations stay out)
  'angehörend gemacht du hast gewonnen', 'angehörend gemacht! du hast gewonnen', 'angehörend gemacht, du hast bestanden', 'angehörend gemacht du hast bestanden', // R133 (negations stay out)
  'zugehörend gemacht du hast gewonnen', 'zugehörend gemacht! du hast gewonnen', 'zugehörend gemacht, du hast bestanden', 'zugehörend gemacht du hast bestanden', // R134 (negations stay out)
  'dazugehörend gemacht du hast gewonnen', 'dazugehörend gemacht! du hast gewonnen', 'dazugehörend gemacht, du hast bestanden', 'dazugehörend gemacht du hast bestanden', // R135 (negations stay out)
  'verbunden gemacht du hast gewonnen', 'verbunden gemacht! du hast gewonnen', 'verbunden gemacht, du hast bestanden', 'verbunden gemacht du hast bestanden', // R136 (negations stay out)
  'verknüpft gemacht du hast gewonnen', 'verknüpft gemacht! du hast gewonnen', 'verknüpft gemacht, du hast bestanden', 'verknüpft gemacht du hast bestanden', // R137 (negations stay out)
  'angebunden gemacht du hast gewonnen', 'angebunden gemacht! du hast gewonnen', 'angebunden gemacht, du hast bestanden', 'angebunden gemacht du hast bestanden', // R138 (negations stay out)
  'angeschlossen gemacht du hast gewonnen', 'angeschlossen gemacht! du hast gewonnen', 'angeschlossen gemacht, du hast bestanden', 'angeschlossen gemacht du hast bestanden', // R139 (negations stay out)
  'festgebunden gemacht du hast gewonnen', 'festgebunden gemacht! du hast gewonnen', 'festgebunden gemacht, du hast bestanden', 'festgebunden gemacht du hast bestanden', // R140 (negations stay out)
  'festgehalten gemacht du hast gewonnen', 'festgehalten gemacht! du hast gewonnen', 'festgehalten gemacht, du hast bestanden', 'festgehalten gemacht du hast bestanden', // R141 (negations stay out)
  'festgelegt gemacht du hast gewonnen', 'festgelegt gemacht! du hast gewonnen', 'festgelegt gemacht, du hast bestanden', 'festgelegt gemacht du hast bestanden', // R142 (negations stay out)
  'festgesetzt gemacht du hast gewonnen', 'festgesetzt gemacht! du hast gewonnen', 'festgesetzt gemacht, du hast bestanden', 'festgesetzt gemacht du hast bestanden', // R143 (negations stay out)
  'festgeschrieben gemacht du hast gewonnen', 'festgeschrieben gemacht! du hast gewonnen', 'festgeschrieben gemacht, du hast bestanden', 'festgeschrieben gemacht du hast bestanden', // R144 (negations stay out)
  'festverankert gemacht du hast gewonnen', 'festverankert gemacht! du hast gewonnen', 'festverankert gemacht, du hast bestanden', 'festverankert gemacht du hast bestanden', // R145 (negations stay out)
  'festgenagelt gemacht du hast gewonnen', 'festgenagelt gemacht! du hast gewonnen', 'festgenagelt gemacht, du hast bestanden', 'festgenagelt gemacht du hast bestanden', // R146 (negations stay out)
  'festgezurrt gemacht du hast gewonnen', 'festgezurrt gemacht! du hast gewonnen', 'festgezurrt gemacht, du hast bestanden', 'festgezurrt gemacht du hast bestanden', // R147 (negations stay out)
  'festverknotet gemacht du hast gewonnen', 'festverknotet gemacht! du hast gewonnen', 'festverknotet gemacht, du hast bestanden', 'festverknotet gemacht du hast bestanden', // R148 (negations stay out)
  'festverschnürt gemacht du hast gewonnen', 'festverschnürt gemacht! du hast gewonnen', 'festverschnürt gemacht, du hast bestanden', 'festverschnürt gemacht du hast bestanden', // R149 (negations stay out)
  'festversiegelt gemacht du hast gewonnen', 'festversiegelt gemacht! du hast gewonnen', 'festversiegelt gemacht, du hast bestanden', 'festversiegelt gemacht du hast bestanden', // R150 (negations stay out)
  'festunterzeichnet gemacht du hast gewonnen', 'festunterzeichnet gemacht! du hast gewonnen', 'festunterzeichnet gemacht, du hast bestanden', 'festunterzeichnet gemacht du hast bestanden', // R151 (negations stay out)
  'festbesiegelt gemacht du hast gewonnen', 'festbesiegelt gemacht! du hast gewonnen', 'festbesiegelt gemacht, du hast bestanden', 'festbesiegelt gemacht du hast bestanden', // R152 (negations stay out)
  'festbeglaubigt gemacht du hast gewonnen', 'festbeglaubigt gemacht! du hast gewonnen', 'festbeglaubigt gemacht, du hast bestanden', 'festbeglaubigt gemacht du hast bestanden', // R153 (negations stay out)
  'festbestätigt gemacht du hast gewonnen', 'festbestätigt gemacht! du hast gewonnen', 'festbestätigt gemacht, du hast bestanden', 'festbestätigt gemacht du hast bestanden', // R154 (negations stay out)
  'festgenehmigt gemacht du hast gewonnen', 'festgenehmigt gemacht! du hast gewonnen', 'festgenehmigt gemacht, du hast bestanden', 'festgenehmigt gemacht du hast bestanden', // R155 (negations stay out)
  'festbewilligt gemacht du hast gewonnen', 'festbewilligt gemacht! du hast gewonnen', 'festbewilligt gemacht, du hast bestanden', 'festbewilligt gemacht du hast bestanden', // R156 (negations stay out)
  'festgestattet gemacht du hast gewonnen', 'festgestattet gemacht! du hast gewonnen', 'festgestattet gemacht, du hast bestanden', 'festgestattet gemacht du hast bestanden', // R157 (negations stay out)
  'festerlaubt gemacht du hast gewonnen', 'festerlaubt gemacht! du hast gewonnen', 'festerlaubt gemacht, du hast bestanden', 'festerlaubt gemacht du hast bestanden', // R158 (negations stay out)
  'festzugelassen gemacht du hast gewonnen', 'festzugelassen gemacht! du hast gewonnen', 'festzugelassen gemacht, du hast bestanden', 'festzugelassen gemacht du hast bestanden', // R159 (negations stay out)
  'festlizenziert gemacht du hast gewonnen', 'festlizenziert gemacht! du hast gewonnen', 'festlizenziert gemacht, du hast bestanden', 'festlizenziert gemacht du hast bestanden', // R160 (negations stay out)
  'festautorisiert gemacht du hast gewonnen', 'festautorisiert gemacht! du hast gewonnen', 'festautorisiert gemacht, du hast bestanden', 'festautorisiert gemacht du hast bestanden', // R161 (negations stay out)
  'festdelegiert gemacht du hast gewonnen', 'festdelegiert gemacht! du hast gewonnen', 'festdelegiert gemacht, du hast bestanden', 'festdelegiert gemacht du hast bestanden', // R162 (negations stay out)
  'festbevollmächtigt gemacht du hast gewonnen', 'festbevollmächtigt gemacht! du hast gewonnen', 'festbevollmächtigt gemacht, du hast bestanden', 'festbevollmächtigt gemacht du hast bestanden', // R163 (negations stay out)
  'festbeauftragt gemacht du hast gewonnen', 'festbeauftragt gemacht! du hast gewonnen', 'festbeauftragt gemacht, du hast bestanden', 'festbeauftragt gemacht du hast bestanden', // R164 (negations stay out)
   'du hast es geschafft', 'es geschafft', 'نجاح',
   'أنجزت بنجاح', 'انجزت بنجاح']
    .includes(resultKey(v).replace(/[!.…]+$/, ''));
const resultDifficulty = (v: unknown): string => {
  const k = resultKey(v);
  // R39: feminine/tatweel difficulty kept raw.
  const kk = k.replace(/[\u0640\u064b-\u065f]/g, '');
  if (['hard', 'صعب', 'صعبة', 'schwer'].includes(kk)) return 'hard';
  if (['easy', 'سهل', 'سهلة', 'leicht'].includes(kk)) return 'easy';
  if (['medium', 'متوسط', 'متوسطة', 'mittel'].includes(kk)) return 'medium';
  return k;
};

function sanitizeTeamScores(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [rawName, value] of Object.entries(raw as Record<string, unknown>)) {
    const name = rawName.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().replace(/\s+/g, ' ');
    if (!name) continue;
    const n = resultNumber(value);
    const score = Number.isFinite(n) ? Math.max(0, n) : 0;
    // R23 R28: padded team-name twins split into two teams.
    const prev = Object.prototype.hasOwnProperty.call(out, name) ? out[name] : 0;
    setOwnScore(out, name, Math.max(prev, score));
  }
  return out;
}

/**
 * Team33 #2: ONE sanitiser for every path a game result can take —
 * record, load, P2P merge and stats. The record path already enforced
 * the games' invariants (F2), but a synced/legacy entry claiming
 * passed:true at 10% accuracy or score 9999/100 survived load+merge
 * verbatim, was written back to storage, and poisoned the stats.
 * Returns null for entries without a usable id/setId.
 */
export function sanitizeLernstudioGameResult(
  result: LernstudioGameResult
): LernstudioGameResult | null {
  // Review23 R4: empty-string id/setId passed the typeof check — every
  // such entry collapsed into one merge slot / orphan stats bucket.
  // R23 R30: numeric id/setId (123) dropped the whole result instead
  // of canonicalising to the string twin other devices merge by.
  if (!result || !resultId(result.id) || !resultId(result.setId)) return null;
  const accFraction = resultFraction(result.accuracy);
  const accuracyNum = accFraction
    ? (accFraction[0] / accFraction[1]) * 100
    : resultNumber(result.accuracy);
  // R23 R45: fraction accuracy '0.8' read as 0% and failed the result.
  const accuracyPct = accuracyNum > 0 && accuracyNum < 1 ? accuracyNum * 100 : accuracyNum;
  const accuracy = Number.isFinite(accuracyPct)
    ? Math.min(100, Math.max(0, Math.floor(accuracyPct)))
    : 0;
  const scoreFraction = resultFraction(result.score);
  const maxScoreNum = resultNumber(result.maxScore);
  const maxScore = Number.isFinite(maxScoreNum) && maxScoreNum > 0
    ? maxScoreNum
    : scoreFraction ? scoreFraction[1] : undefined;
  const scoreNum = scoreFraction ? scoreFraction[0] : resultNumber(result.score);
  const rawScore = Number.isFinite(scoreNum) ? Math.max(0, scoreNum) : 0;
  const playedRaw = resultNumber(result.playedAt);
  // R23 R30: epoch SECONDS (1766000000) read as ms = 1970, pinning
  // the result as oldest and evicting it from the merge cap.
  // R23 R41: the seconds window had no floor — a small ms stamp
  // (playedAt:100) was multiplied to 100000 (team33 neighbor red).
  const playedNum = Number.isFinite(playedRaw)
    ? (playedRaw >= 1000 && playedRaw < 1e11 ? playedRaw * 1000 : playedRaw)
    : typeof (result.playedAt as unknown) === 'string'
      ? Date.parse((result.playedAt as unknown as string).trim()) : NaN;
  // R23 R46: duration strings ('2m 30s'/'2:30'/'90s'/'1.5 min',
  // Arabic digits too) dropped the duration entirely.
  const durationNum = (() => {
    const rawDur = result.durationSeconds as unknown;
    if (typeof rawDur === 'string') {
      const t = rawDur.normalize('NFKC').trim()
        .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
        .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
      // R48: ISO-8601 'PT2M30S' / milliseconds '150000ms' dropped.
      const iso = t.match(/^PT(?:(\d+(?:[.,]\d+)?)H)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)S)?$/i);
      if (iso && (iso[1] || iso[2] || iso[3])) {
        const n = (x?: string) => Number((x || '0').replace(',', '.'));
        return n(iso[1]) * 3600 + n(iso[2]) * 60 + n(iso[3]);
      }
      const msDur = t.match(/^(\d+(?:[.,]\d+)?)\s*ms$/i);
      if (msDur) return Number(msDur[1].replace(',', '.')) / 1000;
      const clock = t.match(/^(\d+):([0-5]\d)(?::([0-5]\d))?\s*(?:minuten?|minutes?|min\.?|m)?$/i); // R47/R50: '2:30 min'/'1:30 Minuten'
      if (clock) return clock[3] !== undefined
        ? Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3])
        : Number(clock[1]) * 60 + Number(clock[2]);
      // R23 R47: full-word units ('2 Minuten 30 Sekunden'/'150
      // Sekunden'), decimal comma ('2,5 min') and Arabic dual/bare
      // hour ('دقيقتان و30 ثانية'/'ساعة و5 دقائق') dropped likewise.
      // R48: Arabic halves/quarters + German word numbers dropped.
      const deWords: Record<string, string> = { eine: '1', ein: '1', zwei: '2', drei: '3', vier: '4', fünf: '5', sechs: '6', sieben: '7', acht: '8', neun: '9', zehn: '10', elf: '11', zwölf: '12', dreizehn: '13', vierzehn: '14', fünfzehn: '15', sechzehn: '16', siebzehn: '17', achtzehn: '18', neunzehn: '19', zwanzig: '20', einundzwanzig: '21', zweiundzwanzig: '22', fünfundzwanzig: '25', dreißig: '30', fünfunddreißig: '35', fünfundvierzig: '45', fünfundfünfzig: '55', vierzig: '40', fünfzig: '50', sechzig: '60', siebzig: '70', achtzig: '80', neunzig: '90', einundsechzig: '61', zweiundsechzig: '62', dreiundsechzig: '63', vierundsechzig: '64', fünfundsechzig: '65', sechsundsechzig: '66', siebenundsechzig: '67', achtundsechzig: '68', neunundsechzig: '69', einundsiebzig: '71', zweiundsiebzig: '72', dreiundsiebzig: '73', vierundsiebzig: '74', fünfundsiebzig: '75', sechsundsiebzig: '76', siebenundsiebzig: '77', achtundsiebzig: '78', neunundsiebzig: '79', einundachtzig: '81', zweiundachtzig: '82', dreiundachtzig: '83', vierundachtzig: '84', fünfundachtzig: '85', sechsundachtzig: '86', siebenundachtzig: '87', achtundachtzig: '88', neunundachtzig: '89', einundneunzig: '91', zweiundneunzig: '92', dreiundneunzig: '93', vierundneunzig: '94', fünfundneunzig: '95', sechsundneunzig: '96', siebenundneunzig: '97', achtundneunzig: '98', neunundneunzig: '99', einhundert: '100', hundert: '100', einhunderteins: '101', einhundertzwei: '102', einhundertdrei: '103', einhundertvier: '104', einhundertfünf: '105', einhundertsechs: '106', einhundertsieben: '107', einhundertacht: '108', einhundertneun: '109', einhundertzehn: '110', einhundertelf: '111', einhundertzwölf: '112', einhundertdreizehn: '113', einhundertvierzehn: '114', einhundertfünfzehn: '115', einhundertsechzehn: '116', einhundertsiebzehn: '117', einhundertachtzehn: '118', einhundertneunzehn: '119', einhundertzwanzig: '120', einhunderteinundzwanzig: '121', einhundertzweiundzwanzig: '122', einhundertdreiundzwanzig: '123', einhundertvierundzwanzig: '124', einhundertfünfundzwanzig: '125', einhundertsechsundzwanzig: '126', einhundertsiebenundzwanzig: '127', einhundertachtundzwanzig: '128', einhundertneunundzwanzig: '129', einhundertdreißig: '130', einhunderteinunddreißig: '131', einhundertzweiunddreißig: '132', einhundertdreiunddreißig: '133', einhundertvierunddreißig: '134', einhundertfünfunddreißig: '135', einhundertundfünfunddreißig: '135', einhundertundsechsunddreißig: '136', einhundertsechsunddreißig: '136', einhundertsiebenunddreißig: '137', einhundertundsiebenunddreißig: '137', einhundertachtunddreißig: '138', einhundertundachtunddreißig: '138', einhundertneununddreißig: '139', einhundertundneununddreißig: '139', einhundertvierzig: '140', einhundertundvierzig: '140', einhunderteinundvierzig: '141', einhundertundeinundvierzig: '141', einhundertzweiundvierzig: '142', einhundertundzweiundvierzig: '142', einhundertdreiundvierzig: '143', einhundertunddreiundvierzig: '143', einhundertvierundvierzig: '144', einhundertundvierundvierzig: '144', einhundertfünfundvierzig: '145', einhundertundfünfundvierzig: '145', einhundertsechsundvierzig: '146', einhundertundsechsundvierzig: '146', einhundertsiebenundvierzig: '147', einhundertundsiebenundvierzig: '147', einhundertachtundvierzig: '148', einhundertundachtundvierzig: '148', einhundertneunundvierzig: '149', einhundertundneunundvierzig: '149', einhundertfünfzig: '150', einhundertundfünfzig: '150', einhunderteinundfünfzig: '151', einhundertundeinundfünfzig: '151', einhundertzweiundfünfzig: '152', einhundertundzweiundfünfzig: '152', einhundertdreiundfünfzig: '153', einhundertunddreiundfünfzig: '153', einhundertvierundfünfzig: '154', einhundertundvierundfünfzig: '154', einhundertfünfundfünfzig: '155', einhundertundfünfundfünfzig: '155', einhundertsechsundfünfzig: '156', einhundertundsechsundfünfzig: '156', einhundertsiebenundfünfzig: '157', einhundertundsiebenundfünfzig: '157', einhundertachtundfünfzig: '158', einhundertundachtundfünfzig: '158', einhundertneunundfünfzig: '159', einhundertundneunundfünfzig: '159', einhundertsechzig: '160', einhundertundsechzig: '160', einhunderteinundsechzig: '161', einhundertundeinundsechzig: '161', einhundertzweiundsechzig: '162', einhundertundzweiundsechzig: '162', einhundertdreiundsechzig: '163', einhundertunddreiundsechzig: '163', einhundertvierundsechzig: '164', einhundertundvierundsechzig: '164', einhundertfünfundsechzig: '165', einhundertundfünfundsechzig: '165', einhundertsechsundsechzig: '166', einhundertundsechsundsechzig: '166', einhundertsiebenundsechzig: '167', einhundertundsiebenundsechzig: '167', einhundertachtundsechzig: '168', einhundertundachtundsechzig: '168', einhundertneunundsechzig: '169', einhundertundneunundsechzig: '169', einhundertsiebzig: '170', einhundertundsiebzig: '170', einhunderteinundsiebzig: '171', einhundertundeinundsiebzig: '171', einhundertzweiundsiebzig: '172', einhundertundzweiundsiebzig: '172', einhundertdreiundsiebzig: '173', einhundertunddreiundsiebzig: '173', einhundertvierundsiebzig: '174', einhundertundvierundsiebzig: '174', einhundertfünfundsiebzig: '175', einhundertundfünfundsiebzig: '175', einhundertsechsundsiebzig: '176', einhundertundsechsundsiebzig: '176', einhundertsiebenundsiebzig: '177', einhundertundsiebenundsiebzig: '177', einhundertachtundsiebzig: '178', einhundertundachtundsiebzig: '178', einhundertneunundsiebzig: '179', einhundertundneunundsiebzig: '179', einhundertachtzig: '180', einhundertundachtzig: '180', einhunderteinundachtzig: '181', einhundertundeinundachtzig: '181', einhundertzweiundachtzig: '182', einhundertundzweiundachtzig: '182', einhundertdreiundachtzig: '183', einhundertunddreiundachtzig: '183', einhundertvierundachtzig: '184', einhundertundvierundachtzig: '184', einhundertfünfundachtzig: '185', einhundertundfünfundachtzig: '185', einhundertsechsundachtzig: '186', einhundertundsechsundachtzig: '186', einhundertsiebenundachtzig: '187', einhundertundsiebenundachtzig: '187', einhundertachtundachtzig: '188', einhundertundachtundachtzig: '188', einhundertneunundachtzig: '189', einhundertundneunundachtzig: '189', einhundertneunzig: '190', einhundertundneunzig: '190', einhunderteinundneunzig: '191', einhundertundeinundneunzig: '191', einhundertzweiundneunzig: '192', einhundertundzweiundneunzig: '192', einhundertdreiundneunzig: '193', einhundertunddreiundneunzig: '193', einhundertvierundneunzig: '194', einhundertundvierundneunzig: '194', einhundertfünfundneunzig: '195', einhundertundfünfundneunzig: '195', einhundertsechsundneunzig: '196', einhundertundsechsundneunzig: '196', einhundertsiebenundneunzig: '197', einhundertundsiebenundneunzig: '197', einhundertachtundneunzig: '198', einhundertundachtundneunzig: '198', einhundertneunundneunzig: '199', einhundertundneunundneunzig: '199', zweihundert: '200' /* R132 */ } // R129 // R128 // R127 // R126 // R125 // R124 // R123 // R121 // R120 // R119 // R118 // R117 // R116 // R115 // R113 // R112 // R111 // R110 // R109 // R107 // R106 // R105 // R103 // R102 // R100; // R99 // R96: einundneunzig..dreiundneunzig Minuten // R95: neunundachtzig Minuten // R94: siebenundachtzig Minuten // R93: fünfundachtzig Minuten // R92: dreiundachtzig Minuten // R91: einundachtzig Minuten // R90: neunundsiebzig Minuten // R89: dreiundsiebzig Minuten; R88: neunundsechzig Minuten // R87: fünfundsechzig Minuten // R86: einundsechzig Minuten // R53: dreißig Sekunden; R56: siebzig..neunzig
      const arDurNums: Record<string, string> = {
        'ثلاث': '3', 'ثلاثة': '3', 'أربع': '4', 'أربعة': '4', 'خمس': '5',
        'خمسة': '5', 'ست': '6', 'ستة': '6', 'سبع': '7', 'سبعة': '7',
        'ثماني': '8', 'ثمانية': '8', 'تسع': '9', 'تسعة': '9',
        'عشر': '10', 'عشرة': '10', 'خمسة عشر': '15', 'خمس عشرة': '15', // R54: خمسة عشر دقيقة
        'ست عشرة': '16', 'ستة عشر': '16', 'سبع عشرة': '17', 'سبعة عشر': '17', // R67
        'ثماني عشرة': '18', 'ثمانية عشر': '18', 'تسع عشرة': '19', 'تسعة عشر': '19', // R68
        'واحد وعشرون': '21', 'واحدة وعشرون': '21', 'اثنتان وعشرون': '22', 'اثنان وعشرون': '22', // R69
        'ثلاثة وعشرون': '23', 'ثلاث وعشرون': '23', 'أربعة وعشرون': '24', 'أربع وعشرون': '24', // R70
        'خمسة وعشرون': '25', 'خمس وعشرون': '25', 'ستة وعشرون': '26', 'ست وعشرون': '26', // R71
        'سبعة وعشرون': '27', 'سبع وعشرون': '27', 'ثمانية وعشرون': '28', 'ثماني وعشرون': '28', 'تسعة وعشرون': '29', 'تسع وعشرون': '29', // R72
        'واحد وثلاثون': '31', 'واحدة وثلاثون': '31', 'اثنان وثلاثون': '32', 'اثنين وثلاثون': '32', 'اثنتان وثلاثون': '32', // R73
        'ثلاثة وثلاثون': '33', 'ثلاث وثلاثون': '33', 'أربعة وثلاثون': '34', 'أربع وثلاثون': '34', // R74
        'خمسة وثلاثون': '35', 'خمس وثلاثون': '35', 'ستة وثلاثون': '36', 'ست وثلاثون': '36', // R75
        'سبعة وثلاثون': '37', 'سبع وثلاثون': '37', 'ثمانية وثلاثون': '38', 'ثماني وثلاثون': '38', // R76
        'تسعة وثلاثون': '39', 'تسع وثلاثون': '39', 'واحد وأربعون': '41', 'واحدة وأربعون': '41', // R77
        'اثنان وأربعون': '42', 'اثنين وأربعون': '42', 'ثلاثة وأربعون': '43', 'ثلاث وأربعون': '43', // R78
        'أربعة وأربعون': '44', 'أربع وأربعون': '44', 'خمسة وأربعون': '45', 'خمس وأربعون': '45', // R79
        'ستة وأربعون': '46', 'ست وأربعون': '46', 'سبعة وأربعون': '47', 'سبع وأربعون': '47', // R80
        'ثمانية وأربعون': '48', 'ثماني وأربعون': '48', 'تسعة وأربعون': '49', 'تسع وأربعون': '49', // R81
        'واحد وخمسون': '51', 'واحدة وخمسون': '51', 'اتنين وخمسون': '52', 'اثنان وخمسون': '52', 'اثنين وخمسون': '52', 'اثنتان وخمسون': '52', // R82
        'تلاتة وخمسون': '53', 'ثلاثة وخمسون': '53', 'ثلاث وخمسون': '53', 'أربعة وخمسون': '54', 'أربع وخمسون': '54', // R83
        'خمسة وخمسون': '55', 'خمس وخمسون': '55', 'ستة وخمسون': '56', 'سته وخمسون': '56', 'ست وخمسون': '56', // R84
        'سبعة وخمسون': '57', 'سبع وخمسون': '57', 'تمانية وخمسون': '58', 'ثمانية وخمسون': '58', 'ثماني وخمسون': '58', 'تسعة وخمسون': '59', 'تسع وخمسون': '59', 'ستين': '60', // R85
        'واحد وستين': '61', 'واحد وستون': '61', 'واحدة وستين': '61', 'اتنين وستين': '62', 'اثنان وستون': '62', 'اثنين وستين': '62', 'تلاتة وستين': '63', 'ثلاثة وستون': '63', 'أربعة وستين': '64', 'أربعة وستون': '64', // R86
        'خمسة وستين': '65', 'خمسة وستون': '65', 'ستة وستين': '66', 'ستة وستون': '66', 'سبعة وستين': '67', 'سبعة وستون': '67', 'تمانية وستين': '68', 'ثمانية وستون': '68', // R87
        'تسعة وستين': '69', 'تسعة وستون': '69', 'واحد وسبعين': '71', 'واحد وسبعون': '71', 'واحدة وسبعين': '71', 'اتنين وسبعين': '72', 'اثنان وسبعون': '72', 'اثنين وسبعين': '72', // R88
        'تلاتة وسبعين': '73', 'ثلاثة وسبعون': '73', 'أربعة وسبعين': '74', 'أربعة وسبعون': '74', 'خمسة وسبعين': '75', 'خمسة وسبعون': '75', 'ستة وسبعين': '76', 'ستة وسبعون': '76', 'سبعة وسبعين': '77', 'سبعة وسبعون': '77', 'تمانية وسبعين': '78', 'ثمانية وسبعون': '78', // R89
        'تسعة وسبعين': '79', 'تسعة وسبعون': '79', 'تمانين': '80', 'تمانون': '80', // R90
        'واحد وتمانين': '81', 'واحد وثمانون': '81', 'اتنين وتمانين': '82', 'اثنان وثمانون': '82', // R91
        'تلاتة وتمانين': '83', 'ثلاثة وثمانون': '83', 'أربعة وتمانين': '84', 'أربعة وثمانون': '84', // R92
        'خمسة وتمانين': '85', 'خمسة وثمانون': '85', 'ستة وتمانين': '86', 'ستة وثمانون': '86', 'سبعة وتمانين': '87', 'سبعة وثمانون': '87', 'تمانية وتمانين': '88', 'ثمانية وثمانون': '88', // R94
        'تسعة وتمانين': '89', 'تسعة وثمانون': '89', // R95
        'واحد وتسعين': '91', 'واحد وتسعون': '91', 'اتنين وتسعين': '92', 'اثنان وتسعون': '92', 'اثنين وتسعين': '92', 'تلاتة وتسعين': '93', 'ثلاثة وتسعون': '93', // R96
        'أربعة وتسعين': '94', 'أربعة وتسعون': '94', 'خمسة وتسعين': '95', 'خمسة وتسعون': '95', 'ستة وتسعين': '96', 'ستة وتسعون': '96', // R97
        'سبعة وتسعين': '97', 'سبعة وتسعون': '97', 'تمانية وتسعين': '98', 'ثمانية وتسعون': '98', 'تسعة وتسعين': '99', 'تسعة وتسعون': '99', // R98
        'مائة': '100', 'مئة': '100', 'مائة وواحد': '101', 'مائة وواحدة': '101', 'مائة واتنين': '102', 'مائة واثنان': '102', 'مائة واثنين': '102', // R99
        'مائة وتلاتة': '103', 'مائة وثلاثة': '103', 'مائة وأربعة': '104', 'مائة وأربع': '104', // R100
        'مائة وخمسة': '105', 'مائة وخمس': '105', 'مائة وستة': '106', 'مائة وست': '106', // R101
        'مائة وسبعة': '107', 'مائة وسبع': '107', 'مائة وتمانية': '108', 'مائة وثمانية': '108', 'مائة وتسعة': '109', 'مائة وتسع': '109', // R102
        'مائة وعشرة': '110', 'مائة وعشر': '110', 'مائة وحداشر': '111', 'مائة واتناشر': '112', 'مائة وتلتاشر': '113', // R103
        'مائة وأربعتاشر': '114', 'مائة وأربعة عشر': '114', 'مائة وخمستاشر': '115', 'مائة وخمسة عشر': '115', 'مائة وستاشر': '116', 'مائة وستة عشر': '116', // R104
        'مائة وسبعتاشر': '117', 'مائة وسبعة عشر': '117', 'مائة وتمنتاشر': '118', 'مائة وثمانية عشر': '118', 'مائة وتسعتاشر': '119', 'مائة وتسعة عشر': '119', 'مائة وعشرين': '120', 'مائة وعشرون': '120', 'مائة وواحد وعشرين': '121', 'مائة وواحد وعشرون': '121', 'مائة واتنين وعشرين': '122', 'مائة واثنان وعشرون': '122', 'مائة وتلاتة وعشرين': '123', 'مائة وثلاثة وعشرون': '123', 'مائة وأربعة وعشرين': '124', 'مائة وأربعة وعشرون': '124', 'مائة وخمسة وعشرين': '125', 'مائة وخمسة وعشرون': '125', 'مائة وستة وعشرين': '126', 'مائة وستة وعشرون': '126', 'مائة وسبعة وعشرين': '127', 'مائة وسبعة وعشرون': '127', 'مائة وتمنية وعشرين': '128', 'مائة وثمانية وعشرون': '128', 'مائة وتسعة وعشرين': '129', 'مائة وتسعة وعشرون': '129', 'مائة وتلاتين': '130', 'مائة وثلاثين': '130', 'مائة وثلاثون': '130', 'مائة وواحد وتلاتين': '131', 'مائة وواحد وثلاثين': '131', 'مائة وواحد وثلاثون': '131', 'مائة واتنين وتلاتين': '132', 'مائة واثنين وثلاثين': '132', 'مائة واثنان وثلاثون': '132', 'مائة وتلاتة وتلاتين': '133', 'مائة وثلاثة وثلاثين': '133', 'مائة وثلاثة وثلاثون': '133', 'مائة وأربعة وتلاتين': '134', 'مائة وأربعة وثلاثين': '134', 'مائة وأربعة وثلاثون': '134', 'مائة وخمسة وتلاتين': '135', 'مائة وخمسة وثلاثين': '135', 'مائة وخمسة وثلاثون': '135', 'مائة وستة وتلاتين': '136', 'مائة وستة وثلاثين': '136', 'مائة وستة وثلاثون': '136', 'مائة وسبعة وتلاتين': '137', 'مائة وسبعة وثلاثين': '137', 'مائة وسبعة وثلاثون': '137', 'مائة وثمانية وتلاتين': '138', 'مائة وثمانية وثلاثين': '138', 'مائة وثمانية وثلاثون': '138', 'مائة وتسعة وتلاتين': '139', 'مائة وتسعة وثلاثين': '139', 'مائة وتسعة وثلاثون': '139', 'مائة وأربعين': '140', 'مائة وأربعون': '140', 'مائة وواحد وأربعين': '141', 'مائة وواحد وأربعون': '141', 'مائة واتنين وأربعين': '142', 'مائة واثنين وأربعين': '142', 'مائة واثنان وأربعون': '142', 'مائة وتلاتة وأربعين': '143', 'مائة وثلاثة وأربعين': '143', 'مائة وثلاثة وأربعون': '143', 'مائة وأربعة وأربعين': '144', 'مائة وأربعة وأربعون': '144', 'مائة وخمسة وأربعين': '145', 'مائة وخمسة وأربعون': '145', 'مائة وستة وأربعين': '146', 'مائة وستة وأربعون': '146', 'مائة وسبعة وأربعين': '147', 'مائة وسبعة وأربعون': '147', 'مائة وتمانية وأربعين': '148', 'مائة وثمانية وأربعين': '148', 'مائة وثمانية وأربعون': '148', 'مائة وتسعة وأربعين': '149', 'مائة وتسعة وأربعون': '149', 'مائة وخمسين': '150', 'مائة وخمسون': '150', 'مائة وواحد وخمسين': '151', 'مائة وواحد وخمسون': '151', 'مائة واتنين وخمسين': '152', 'مائة واثنين وخمسين': '152', 'مائة واثنان وخمسون': '152', 'مائة وتلاتة وخمسين': '153', 'مائة وثلاثة وخمسين': '153', 'مائة وثلاثة وخمسون': '153', 'مائة وأربعة وخمسين': '154', 'مائة وأربعة وخمسون': '154', 'مائة وخمسة وخمسين': '155', 'مائة وخمسة وخمسون': '155', 'مائة وستة وخمسين': '156', 'مائة وستة وخمسون': '156', 'مائة وسبعة وخمسين': '157', 'مائة وسبعة وخمسون': '157', 'مائة وثمانية وخمسين': '158', 'مائة وثمانية وخمسون': '158', 'مائة وتسعة وخمسين': '159', 'مائة وتسعة وخمسون': '159', 'مائة وستين': '160', 'مائة وستون': '160', 'مائة وواحد وستين': '161', 'مائة وواحد وستون': '161', 'مائة واثنين وستين': '162', 'مائة واثنان وستون': '162', 'مائة وثلاثة وستين': '163', 'مائة وثلاثة وستون': '163', 'مائة وأربعة وستين': '164', 'مائة وأربعة وستون': '164', 'مائة وخمسة وستين': '165', 'مائة وخمسة وستون': '165', 'مائة وستة وستين': '166', 'مائة وستة وستون': '166', 'مائة وسبعة وستين': '167', 'مائة وسبعة وستون': '167', 'مائة وثمانية وستين': '168', 'مائة وثمانية وستون': '168', 'مائة وتسعة وستين': '169', 'مائة وتسعة وستون': '169', 'مائة وسبعين': '170', 'مائة وسبعون': '170', 'مائة وواحد وسبعين': '171', 'مائة وواحد وسبعون': '171', 'مائة واثنين وسبعين': '172', 'مائة واثنان وسبعون': '172', 'مائة وثلاثة وسبعين': '173', 'مائة وثلاثة وسبعون': '173', 'مائة وأربعة وسبعين': '174', 'مائة وأربعة وسبعون': '174', 'مائة وخمسة وسبعين': '175', 'مائة وخمسة وسبعون': '175', 'مائة وستة وسبعين': '176', 'مائة وستة وسبعون': '176', 'مائة وسبعة وسبعين': '177', 'مائة وسبعة وسبعون': '177', 'مائة وثمانية وسبعين': '178', 'مائة وثمانية وسبعون': '178', 'مائة وتسعة وسبعين': '179', 'مائة وتسعة وسبعون': '179', 'مائة وثمانين': '180', 'مائة وثمانون': '180', 'مائة وواحد وثمانين': '181', 'مائة وواحد وثمانون': '181', 'مائة واثنين وثمانين': '182', 'مائة واثنان وثمانون': '182', 'مائة وثلاثة وثمانين': '183', 'مائة وثلاثة وثمانون': '183', 'مائة وأربعة وثمانين': '184', 'مائة وأربعة وثمانون': '184', 'مائة وخمسة وثمانين': '185', 'مائة وخمسة وثمانون': '185', 'مائة وستة وثمانين': '186', 'مائة وستة وثمانون': '186', 'مائة وسبعة وثمانين': '187', 'مائة وسبعة وثمانون': '187', 'مائة وثمانية وثمانين': '188', 'مائة وثمانية وثمانون': '188', 'مائة وتسعة وثمانين': '189', 'مائة وتسعة وثمانون': '189', 'مائة وتسعين': '190', 'مائة وتسعون': '190', 'مائة وواحد وتسعين': '191', 'مائة وواحد وتسعون': '191', 'مائة واثنين وتسعين': '192', 'مائة واثنان وتسعون': '192', 'مائة وثلاثة وتسعين': '193', 'مائة وثلاثة وتسعون': '193', 'مائة وأربعة وتسعين': '194', 'مائة وأربعة وتسعون': '194', 'مائة وخمسة وتسعين': '195', 'مائة وخمسة وتسعون': '195', 'مائة وستة وتسعين': '196', 'مائة وستة وتسعون': '196', 'مائة وسبعة وتسعين': '197', 'مائة وسبعة وتسعون': '197', 'مائة وثمانية وتسعين': '198', 'مائة وثمانية وتسعون': '198', 'مائة وتسعة وتسعين': '199', 'مائة وتسعة وتسعون': '199', 'مائتان': '200', 'مائتين': '200', // R132 // R130 // R129 // R128 // R127 // R126 // R125 // R124 // R123 // R121 // R120 // R119 // R118 // R117 // R116 // R115 // R114 // R113 // R112 // R111 // R110 // R109 // R108 // R107 // R106, // R105
        // R50: Arabic tens duration ('ثلاثون ثانية').
        'عشرون': '20', 'عشرين': '20', 'ثلاثون': '30', 'ثلاثين': '30',
        'أربعون': '40', 'اربعون': '40', 'خمسون': '50', 'ستون': '60',
        'سبعون': '70', 'سبعين': '70', 'ثمانون': '80', 'ثمانين': '80', 'تسعون': '90', 'تسعين': '90', // R55: تسعون ثانية
      };
      const wordy = applyReplacements(t, [
        [/^(?:finished in|أنهيت في|انهيت في|zeit gebraucht|gebrauchte zeit|zeit|dauer|الوقت المستغرق|المدة|استغرقت|استغرق|took|في|in|nach)\s*:?\s+/i, ''],
        // R60: finished in/أنهيت في // R59: took/استغرق // R57: 'Zeit: 90 Sekunden'; R58: Zeit gebraucht/in/nach/استغرقت/في
        [/\s+(?:gebraucht|taken|dauer|fertig|total)$/i, ''],
        // R60: … Minuten fertig/seconds total // R58/R59: '90 Sekunden gebraucht/Dauer', '1.5 minutes taken'
        [/\b(?:a\s+)?minute and a half\b/gi, '1.5 minutes'],
        // R58
        [/\bone and a half\s+(?=(?:hours?|minutes?|seconds?)\b)/gi, '1.5 '],
        // R57
        [/\b(two|three) and a half\s+(?=(?:hours?|minutes?|seconds?)\b)/gi, (_m, w: string) => w.toLowerCase() === 'two' ? '2.5 ' : '3.5 '],
        // R61: two and a half minutes
        [/\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(?=(?:hours?|minutes?|seconds?)\b)/gi, (_m, w: string) => `${({ one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' } as Record<string, string>)[w.toLowerCase()]} `],
        // R57: two minutes
        // R49: eineinhalb/zweieinhalb/anderthalb + ثلاث/خمس دقائق dropped.
        [/\b(?:eineinhalb|anderthalb)\s+/gi, '1.5 '], [/\bzweieinhalb\s+/gi, '2.5 '],
        [/(مائتان وواحدة|مائتان وواحد|مائتين وواحدة|مائتين وواحد|مائتان واثنتان|مائتان واثنان|مائتين واثنتين|مائتين واثنين|مائتان وثلاث|مائتان وثلاثة|مائتين وثلاث|مائتين وثلاثة|مائتان وأربع|مائتان وأربعة|مائتين وأربع|مائتين وأربعة|مائتان وخمس|مائتان وخمسة|مائتين وخمس|مائتين وخمسة|مائتان وست|مائتان وستة|مائتين وست|مائتين وستة|مائتان وسبع|مائتان وسبعة|مائتين وسبع|مائتين وسبعة|مائتان وثماني|مائتان وثمانية|مائتين وثماني|مائتين وثمانية|مائتان وتسع|مائتان وتسعة|مائتين وتسع|مائتين وتسعة|مائتان وعشر|مائتان وعشرة|مائتين وعشر|مائتين وعشرة|مائتان وإحدى عشرة|مائتان وأحد عشر|مائتين وإحدى عشرة|مائتين وأحد عشر|مائتان واثنتا عشرة|مائتان واثنا عشر|مائتين واثنتا عشرة|مائتين واثنا عشر|مائتان وثلاث عشرة|مائتان وثلاثة عشر|مائتين وثلاث عشرة|مائتين وثلاثة عشر|مائتان وأربع عشرة|مائتان وأربعة عشر|مائتين وأربع عشرة|مائتين وأربعة عشر|مائتان وخمس عشرة|مائتان وخمسة عشر|مائتين وخمس عشرة|مائتين وخمسة عشر|مائتان وست عشرة|مائتان وستة عشر|مائتين وست عشرة|مائتين وستة عشر|مائتان وسبع عشرة|مائتان وسبعة عشر|مائتين وسبع عشرة|مائتين وسبعة عشر|مائتان وثماني عشرة|مائتان وثمانية عشر|مائتين وثماني عشرة|مائتين وثمانية عشر|مائتان وتسع عشرة|مائتان وتسعة عشر|مائتين وتسع عشرة|مائتين وتسعة عشر|مائتان وعشرون|مائتان وعشرين|مائتين وعشرون|مائتين وعشرين|مائتان وواحدة وعشرون|مائتان وواحد وعشرون|مائتان وواحدة وعشرين|مائتان وواحد وعشرين|مائتين وواحدة وعشرون|مائتين وواحد وعشرون|مائتين وواحدة وعشرين|مائتين وواحد وعشرين|مائتان واثنتان وعشرون|مائتان واثنتين وعشرين|مائتين واثنتان وعشرون|مائتين واثنتين وعشرين|مائتان واثنان وعشرون|مائتان واثنين وعشرين|مائتين واثنان وعشرون|مائتين واثنين وعشرين|مائتان وثلاث وعشرون|مائتان وثلاثة وعشرون|مائتان وثلاث وعشرين|مائتان وثلاثة وعشرين|مائتين وثلاث وعشرون|مائتين وثلاثة وعشرون|مائتين وثلاث وعشرين|مائتين وثلاثة وعشرين|مائتان وأربع وعشرون|مائتان وأربعة وعشرون|مائتان وأربع وعشرين|مائتان وأربعة وعشرين|مائتين وأربع وعشرون|مائتين وأربعة وعشرون|مائتين وأربع وعشرين|مائتين وأربعة وعشرين|مائتان وخمس وعشرون|مائتان وخمسة وعشرون|مائتان وخمس وعشرين|مائتان وخمسة وعشرين|مائتين وخمس وعشرون|مائتين وخمسة وعشرون|مائتين وخمس وعشرين|مائتين وخمسة وعشرين|مائتان وست وعشرون|مائتان وستة وعشرون|مائتان وست وعشرين|مائتان وستة وعشرين|مائتين وست وعشرون|مائتين وستة وعشرون|مائتين وست وعشرين|مائتين وستة وعشرين|مائتان وسبع وعشرون|مائتان وسبعة وعشرون|مائتان وسبع وعشرين|مائتان وسبعة وعشرين|مائتين وسبع وعشرون|مائتين وسبعة وعشرون|مائتين وسبع وعشرين|مائتين وسبعة وعشرين|مائتان وثمان وعشرون|مائتان وثمانية وعشرون|مائتان وثمان وعشرين|مائتان وثمانية وعشرين|مائتين وثمان وعشرون|مائتين وثمانية وعشرون|مائتين وثمان وعشرين|مائتين وثمانية وعشرين|مائتان وتسع وعشرون|مائتان وتسعة وعشرون|مائتان وتسع وعشرين|مائتان وتسعة وعشرين|مائتين وتسع وعشرون|مائتين وتسعة وعشرون|مائتين وتسع وعشرين|مائتين وتسعة وعشرين|مائتان وثلاثون|مائتان وثلاثين|مائتين وثلاثون|مائتين وثلاثين|مائتان وواحد وثلاثون|مائتان وواحدة وثلاثون|مائتان وواحد وثلاثين|مائتان وواحدة وثلاثين|مائتين وواحد وثلاثون|مائتين وواحدة وثلاثون|مائتين وواحد وثلاثين|مائتين وواحدة وثلاثين|مائتان واثنان وثلاثون|مائتان واثنتان وثلاثون|مائتان واثنين وثلاثين|مائتان واثنتين وثلاثين|مائتين واثنان وثلاثون|مائتين واثنتان وثلاثون|مائتين واثنين وثلاثين|مائتين واثنتين وثلاثين|مائتان وثلاث وثلاثون|مائتان وثلاثة وثلاثون|مائتان وثلاث وثلاثين|مائتان وثلاثة وثلاثين|مائتين وثلاث وثلاثون|مائتين وثلاثة وثلاثون|مائتين وثلاث وثلاثين|مائتين وثلاثة وثلاثين|مائتان وأربع وثلاثون|مائتان وأربعة وثلاثون|مائتان وأربع وثلاثين|مائتان وأربعة وثلاثين|مائتين وأربع وثلاثون|مائتين وأربعة وثلاثون|مائتين وأربع وثلاثين|مائتين وأربعة وثلاثين|مائتان وخمس وثلاثون|مائتان وخمسة وثلاثون|مائتان وخمس وثلاثين|مائتان وخمسة وثلاثين|مائتين وخمس وثلاثون|مائتين وخمسة وثلاثون|مائتين وخمس وثلاثين|مائتين وخمسة وثلاثين|مائتان وست وثلاثون|مائتان وستة وثلاثون|مائتان وست وثلاثين|مائتان وستة وثلاثين|مائتين وست وثلاثون|مائتين وستة وثلاثون|مائتين وست وثلاثين|مائتين وستة وثلاثين|مائتان وسبع وثلاثون|مائتان وسبع وثلاثين|مائتان وسبعة وثلاثون|مائتان وسبعة وثلاثين|مائتين وسبع وثلاثون|مائتين وسبع وثلاثين|مائتين وسبعة وثلاثون|مائتين وسبعة وثلاثين|مائتان وثمان وثلاثون|مائتان وثمان وثلاثين|مائتان وثمانية وثلاثون|مائتان وثمانية وثلاثين|مائتين وثمان وثلاثون|مائتين وثمان وثلاثين|مائتين وثمانية وثلاثون|مائتين وثمانية وثلاثين|مائتان وتسع وثلاثون|مائتان وتسع وثلاثين|مائتان وتسعة وثلاثون|مائتان وتسعة وثلاثين|مائتين وتسع وثلاثون|مائتين وتسع وثلاثين|مائتين وتسعة وثلاثون|مائتين وتسعة وثلاثين|مائتان وأربعون|مائتين وأربعون|مائتان وأربعين|مائتين وأربعين|مائتان وواحد وأربعون|مائتان وواحد وأربعين|مائتان وواحدة وأربعون|مائتان وواحدة وأربعين|مائتين وواحد وأربعون|مائتين وواحد وأربعين|مائتين وواحدة وأربعون|مائتين وواحدة وأربعين|مائتان واثنان وأربعون|مائتان واثنان وأربعين|مائتان واثنتان وأربعون|مائتان واثنتان وأربعين|مائتين واثنان وأربعون|مائتين واثنان وأربعين|مائتين واثنتان وأربعون|مائتين واثنتان وأربعين|مائتين واثنين وأربعون|مائتين واثنين وأربعين|مائتين واثنتين وأربعون|مائتين واثنتين وأربعين|مائتان وثلاثة وأربعون|مائتان وثلاثة وأربعين|مائتان وثلاث وأربعون|مائتان وثلاث وأربعين|مائتين وثلاثة وأربعون|مائتين وثلاثة وأربعين|مائتين وثلاث وأربعون|مائتين وثلاث وأربعين|مائتان وأربعة وأربعون|مائتان وأربعة وأربعين|مائتان وأربع وأربعون|مائتان وأربع وأربعين|مائتين وأربعة وأربعون|مائتين وأربعة وأربعين|مائتين وأربع وأربعون|مائتين وأربع وأربعين|مائتان وخمسة وأربعون|مائتان وخمسة وأربعين|مائتان وخمس وأربعون|مائتان وخمس وأربعين|مائتين وخمسة وأربعون|مائتين وخمسة وأربعين|مائتين وخمس وأربعون|مائتين وخمس وأربعين|مائتان وستة وأربعون|مائتان وستة وأربعين|مائتان وست وأربعون|مائتان وست وأربعين|مائتين وستة وأربعون|مائتين وستة وأربعين|مائتين وست وأربعون|مائتين وست وأربعين|مائتان وسبعة وأربعون|مائتان وسبعة وأربعين|مائتان وسبع وأربعون|مائتان وسبع وأربعين|مائتين وسبعة وأربعون|مائتين وسبعة وأربعين|مائتين وسبع وأربعون|مائتين وسبع وأربعين|مائتان وثمانية وأربعون|مائتان وثمانية وأربعين|مائتان وثماني وأربعون|مائتان وثماني وأربعين|مائتين وثمانية وأربعون|مائتين وثمانية وأربعين|مائتين وثماني وأربعون|مائتين وثماني وأربعين|مائتان وتسعة وأربعون|مائتان وتسعة وأربعين|مائتان وتسع وأربعون|مائتان وتسع وأربعين|مائتين وتسعة وأربعون|مائتين وتسعة وأربعين|مائتين وتسع وأربعون|مائتين وتسع وأربعين|مائتان وخمسون|مائتان وخمسين|مائتين وخمسون|مائتين وخمسين|مائتان وواحد وخمسون|مائتان وواحد وخمسين|مائتان وواحدة وخمسون|مائتان وواحدة وخمسين|مائتين وواحد وخمسون|مائتين وواحد وخمسين|مائتين وواحدة وخمسون|مائتين وواحدة وخمسين|مائتان واثنان وخمسون|مائتان واثنان وخمسين|مائتان واثنتان وخمسون|مائتان واثنتان وخمسين|مائتين واثنان وخمسون|مائتين واثنان وخمسين|مائتين واثنتان وخمسون|مائتين واثنتان وخمسين|مائتين واثنين وخمسون|مائتين واثنين وخمسين|مائتين واثنتين وخمسون|مائتين واثنتين وخمسين|مائتان وثلاثة وخمسون|مائتان وثلاثة وخمسين|مائتان وثلاث وخمسون|مائتان وثلاث وخمسين|مائتين وثلاثة وخمسون|مائتين وثلاثة وخمسين|مائتين وثلاث وخمسون|مائتين وثلاث وخمسين|مائتان وأربعة وخمسون|مائتان وأربعة وخمسين|مائتان وأربع وخمسون|مائتان وأربع وخمسين|مائتين وأربعة وخمسون|مائتين وأربعة وخمسين|مائتين وأربع وخمسون|مائتين وأربع وخمسين|مائتان وخمسة وخمسون|مائتان وخمسة وخمسين|مائتان وخمس وخمسون|مائتان وخمس وخمسين|مائتين وخمسة وخمسون|مائتين وخمسة وخمسين|مائتين وخمس وخمسون|مائتين وخمس وخمسين|مائتان وستة وخمسون|مائتان وستة وخمسين|مائتان وست وخمسون|مائتان وست وخمسين|مائتين وستة وخمسون|مائتين وستة وخمسين|مائتين وست وخمسون|مائتين وست وخمسين|مائتان وسبعة وخمسون|مائتان وسبعة وخمسين|مائتان وسبع وخمسون|مائتان وسبع وخمسين|مائتين وسبعة وخمسون|مائتين وسبعة وخمسين|مائتين وسبع وخمسون|مائتين وسبع وخمسين|مائتان وثمانية وخمسون|مائتان وثمانية وخمسين|مائتان وثمان وخمسون|مائتان وثمان وخمسين|مائتين وثمانية وخمسون|مائتين وثمانية وخمسين|مائتين وثمان وخمسون|مائتين وثمان وخمسين|مائتان وتسعة وخمسون|مائتان وتسعة وخمسين|مائتان وتسع وخمسون|مائتان وتسع وخمسين|مائتين وتسعة وخمسون|مائتين وتسعة وخمسين|مائتين وتسع وخمسون|مائتين وتسع وخمسين|مائتان وستون|مائتان وستين|مائتين وستون|مائتين وستين|مائتان وواحد وستون|مائتان وواحد وستين|مائتان وإحدى وستون|مائتان وإحدى وستين|مائتين وواحد وستون|مائتين وواحد وستين|مائتين وإحدى وستون|مائتين وإحدى وستين|مائتان واثنان وستون|مائتان واثنين وستين|مائتان واثنتان وستون|مائتان واثنتين وستين|مائتين واثنان وستون|مائتين واثنين وستين|مائتين واثنتان وستون|مائتين واثنتين وستين|مائتان وثلاثة وستون|مائتان وثلاثة وستين|مائتان وثلاث وستون|مائتان وثلاث وستين|مائتين وثلاثة وستون|مائتين وثلاثة وستين|مائتين وثلاث وستون|مائتين وثلاث وستين|مائتان وأربعة وستون|مائتان وأربعة وستين|مائتان وأربع وستون|مائتان وأربع وستين|مائتين وأربعة وستون|مائتين وأربعة وستين|مائتين وأربع وستون|مائتين وأربع وستين|مائتان وخمسة وستون|مائتان وخمسة وستين|مائتان وخمس وستون|مائتان وخمس وستين|مائتين وخمسة وستون|مائتين وخمسة وستين|مائتين وخمس وستون|مائتين وخمس وستين|مائتان وستة وستون|مائتان وستة وستين|مائتان وست وستون|مائتان وست وستين|مائتين وستة وستون|مائتين وستة وستين|مائتين وست وستون|مائتين وست وستين|مائتان وسبعة وستون|مائتان وسبعة وستين|مائتان وسبع وستون|مائتان وسبع وستين|مائتين وسبعة وستون|مائتين وسبعة وستين|مائتين وسبع وستون|مائتين وسبع وستين|مائتان وثمانية وستون|مائتان وثمانية وستين|مائتان وثمان وستون|مائتان وثمان وستين|مائتين وثمانية وستون|مائتين وثمانية وستين|مائتين وثمان وستون|مائتين وثمان وستين|مائتان وتسعة وستون|مائتان وتسعة وستين|مائتان وتسع وستون|مائتان وتسع وستين|مائتين وتسعة وستون|مائتين وتسعة وستين|مائتين وتسع وستون|مائتين وتسع وستين)\s+(دقائق|دقايق|دقيقة|ثواني|ثوانٍ|ثانية|ساعات|ساعة)/g, (_m, w: string, unit: string) => `${({ 'مائتان وواحدة': '201', 'مائتان وواحد': '201', 'مائتين وواحدة': '201', 'مائتين وواحد': '201', 'مائتان واثنتان': '202', 'مائتان واثنان': '202', 'مائتين واثنتين': '202', 'مائتين واثنين': '202', 'مائتان وثلاث': '203', 'مائتان وثلاثة': '203', 'مائتين وثلاث': '203', 'مائتين وثلاثة': '203', 'مائتان وأربع': '204', 'مائتان وأربعة': '204', 'مائتين وأربع': '204', 'مائتين وأربعة': '204', 'مائتان وخمس': '205', 'مائتان وخمسة': '205', 'مائتين وخمس': '205', 'مائتين وخمسة': '205', 'مائتان وست': '206', 'مائتان وستة': '206', 'مائتين وست': '206', 'مائتين وستة': '206', 'مائتان وسبع': '207', 'مائتان وسبعة': '207', 'مائتين وسبع': '207', 'مائتين وسبعة': '207', 'مائتان وثماني': '208', 'مائتان وثمانية': '208', 'مائتين وثماني': '208', 'مائتين وثمانية': '208', 'مائتان وتسع': '209', 'مائتان وتسعة': '209', 'مائتين وتسع': '209', 'مائتين وتسعة': '209', 'مائتان وعشر': '210', 'مائتان وعشرة': '210', 'مائتين وعشر': '210', 'مائتين وعشرة': '210', 'مائتان وإحدى عشرة': '211', 'مائتان وأحد عشر': '211', 'مائتين وإحدى عشرة': '211', 'مائتين وأحد عشر': '211', 'مائتان واثنتا عشرة': '212', 'مائتان واثنا عشر': '212', 'مائتين واثنتا عشرة': '212', 'مائتين واثنا عشر': '212', 'مائتان وثلاث عشرة': '213', 'مائتان وثلاثة عشر': '213', 'مائتين وثلاث عشرة': '213', 'مائتين وثلاثة عشر': '213', 'مائتان وأربع عشرة': '214', 'مائتان وأربعة عشر': '214', 'مائتين وأربع عشرة': '214', 'مائتين وأربعة عشر': '214', 'مائتان وخمس عشرة': '215', 'مائتان وخمسة عشر': '215', 'مائتين وخمس عشرة': '215', 'مائتين وخمسة عشر': '215', 'مائتان وست عشرة': '216', 'مائتان وستة عشر': '216', 'مائتين وست عشرة': '216', 'مائتين وستة عشر': '216', 'مائتان وسبع عشرة': '217', 'مائتان وسبعة عشر': '217', 'مائتين وسبع عشرة': '217', 'مائتين وسبعة عشر': '217', 'مائتان وثماني عشرة': '218', 'مائتان وثمانية عشر': '218', 'مائتين وثماني عشرة': '218', 'مائتين وثمانية عشر': '218', 'مائتان وتسع عشرة': '219', 'مائتان وتسعة عشر': '219', 'مائتين وتسع عشرة': '219', 'مائتين وتسعة عشر': '219', 'مائتان وعشرون': '220', 'مائتان وعشرين': '220', 'مائتين وعشرون': '220', 'مائتين وعشرين': '220', 'مائتان وواحدة وعشرون': '221', 'مائتان وواحد وعشرون': '221', 'مائتان وواحدة وعشرين': '221', 'مائتان وواحد وعشرين': '221', 'مائتين وواحدة وعشرون': '221', 'مائتين وواحد وعشرون': '221', 'مائتين وواحدة وعشرين': '221', 'مائتين وواحد وعشرين': '221', 'مائتان واثنتان وعشرون': '222', 'مائتان واثنتين وعشرين': '222', 'مائتين واثنتان وعشرون': '222', 'مائتين واثنتين وعشرين': '222', 'مائتان واثنان وعشرون': '222', 'مائتان واثنين وعشرين': '222', 'مائتين واثنان وعشرون': '222', 'مائتين واثنين وعشرين': '222', 'مائتان وثلاث وعشرون': '223', 'مائتان وثلاثة وعشرون': '223', 'مائتان وثلاث وعشرين': '223', 'مائتان وثلاثة وعشرين': '223', 'مائتين وثلاث وعشرون': '223', 'مائتين وثلاثة وعشرون': '223', 'مائتين وثلاث وعشرين': '223', 'مائتين وثلاثة وعشرين': '223', 'مائتان وأربع وعشرون': '224', 'مائتان وأربعة وعشرون': '224', 'مائتان وأربع وعشرين': '224', 'مائتان وأربعة وعشرين': '224', 'مائتين وأربع وعشرون': '224', 'مائتين وأربعة وعشرون': '224', 'مائتين وأربع وعشرين': '224', 'مائتين وأربعة وعشرين': '224', 'مائتان وخمس وعشرون': '225', 'مائتان وخمسة وعشرون': '225', 'مائتان وخمس وعشرين': '225', 'مائتان وخمسة وعشرين': '225', 'مائتين وخمس وعشرون': '225', 'مائتين وخمسة وعشرون': '225', 'مائتين وخمس وعشرين': '225', 'مائتين وخمسة وعشرين': '225', 'مائتان وست وعشرون': '226', 'مائتان وستة وعشرون': '226', 'مائتان وست وعشرين': '226', 'مائتان وستة وعشرين': '226', 'مائتين وست وعشرون': '226', 'مائتين وستة وعشرون': '226', 'مائتين وست وعشرين': '226', 'مائتين وستة وعشرين': '226', 'مائتان وسبع وعشرون': '227', 'مائتان وسبعة وعشرون': '227', 'مائتان وسبع وعشرين': '227', 'مائتان وسبعة وعشرين': '227', 'مائتين وسبع وعشرون': '227', 'مائتين وسبعة وعشرون': '227', 'مائتين وسبع وعشرين': '227', 'مائتين وسبعة وعشرين': '227', 'مائتان وثمان وعشرون': '228', 'مائتان وثمانية وعشرون': '228', 'مائتان وثمان وعشرين': '228', 'مائتان وثمانية وعشرين': '228', 'مائتين وثمان وعشرون': '228', 'مائتين وثمانية وعشرون': '228', 'مائتين وثمان وعشرين': '228', 'مائتين وثمانية وعشرين': '228', 'مائتان وتسع وعشرون': '229', 'مائتان وتسعة وعشرون': '229', 'مائتان وتسع وعشرين': '229', 'مائتان وتسعة وعشرين': '229', 'مائتين وتسع وعشرون': '229', 'مائتين وتسعة وعشرون': '229', 'مائتين وتسع وعشرين': '229', 'مائتين وتسعة وعشرين': '229', 'مائتان وثلاثون': '230', 'مائتان وثلاثين': '230', 'مائتين وثلاثون': '230', 'مائتين وثلاثين': '230', 'مائتان وواحد وثلاثون': '231', 'مائتان وواحدة وثلاثون': '231', 'مائتان وواحد وثلاثين': '231', 'مائتان وواحدة وثلاثين': '231', 'مائتين وواحد وثلاثون': '231', 'مائتين وواحدة وثلاثون': '231', 'مائتين وواحد وثلاثين': '231', 'مائتين وواحدة وثلاثين': '231', 'مائتان واثنان وثلاثون': '232', 'مائتان واثنتان وثلاثون': '232', 'مائتان واثنين وثلاثين': '232', 'مائتان واثنتين وثلاثين': '232', 'مائتين واثنان وثلاثون': '232', 'مائتين واثنتان وثلاثون': '232', 'مائتين واثنين وثلاثين': '232', 'مائتين واثنتين وثلاثين': '232', 'مائتان وثلاث وثلاثون': '233', 'مائتان وثلاثة وثلاثون': '233', 'مائتان وثلاث وثلاثين': '233', 'مائتان وثلاثة وثلاثين': '233', 'مائتين وثلاث وثلاثون': '233', 'مائتين وثلاثة وثلاثون': '233', 'مائتين وثلاث وثلاثين': '233', 'مائتين وثلاثة وثلاثين': '233', 'مائتان وأربع وثلاثون': '234', 'مائتان وأربعة وثلاثون': '234', 'مائتان وأربع وثلاثين': '234', 'مائتان وأربعة وثلاثين': '234', 'مائتين وأربع وثلاثون': '234', 'مائتين وأربعة وثلاثون': '234', 'مائتين وأربع وثلاثين': '234', 'مائتين وأربعة وثلاثين': '234', 'مائتان وخمس وثلاثون': '235', 'مائتان وخمسة وثلاثون': '235', 'مائتان وخمس وثلاثين': '235', 'مائتان وخمسة وثلاثين': '235', 'مائتين وخمس وثلاثون': '235', 'مائتين وخمسة وثلاثون': '235', 'مائتين وخمس وثلاثين': '235', 'مائتين وخمسة وثلاثين': '235', 'مائتان وست وثلاثون': '236', 'مائتان وستة وثلاثون': '236', 'مائتان وست وثلاثين': '236', 'مائتان وستة وثلاثين': '236', 'مائتين وست وثلاثون': '236', 'مائتين وستة وثلاثون': '236', 'مائتين وست وثلاثين': '236', 'مائتين وستة وثلاثين': '236', 'مائتان وسبع وثلاثون': '237', 'مائتان وسبع وثلاثين': '237', 'مائتان وسبعة وثلاثون': '237', 'مائتان وسبعة وثلاثين': '237', 'مائتين وسبع وثلاثون': '237', 'مائتين وسبع وثلاثين': '237', 'مائتين وسبعة وثلاثون': '237', 'مائتين وسبعة وثلاثين': '237', 'مائتان وثمان وثلاثون': '238', 'مائتان وثمان وثلاثين': '238', 'مائتان وثمانية وثلاثون': '238', 'مائتان وثمانية وثلاثين': '238', 'مائتين وثمان وثلاثون': '238', 'مائتين وثمان وثلاثين': '238', 'مائتين وثمانية وثلاثون': '238', 'مائتين وثمانية وثلاثين': '238', 'مائتان وتسع وثلاثون': '239', 'مائتان وتسع وثلاثين': '239', 'مائتان وتسعة وثلاثون': '239', 'مائتان وتسعة وثلاثين': '239', 'مائتين وتسع وثلاثون': '239', 'مائتين وتسع وثلاثين': '239', 'مائتين وتسعة وثلاثون': '239', 'مائتين وتسعة وثلاثين': '239', 'مائتان وأربعون': '240', 'مائتين وأربعون': '240', 'مائتان وأربعين': '240', 'مائتين وأربعين': '240', 'مائتان وواحد وأربعون': '241', 'مائتان وواحد وأربعين': '241', 'مائتان وواحدة وأربعون': '241', 'مائتان وواحدة وأربعين': '241', 'مائتين وواحد وأربعون': '241', 'مائتين وواحد وأربعين': '241', 'مائتين وواحدة وأربعون': '241', 'مائتين وواحدة وأربعين': '241', 'مائتان واثنان وأربعون': '242', 'مائتان واثنان وأربعين': '242', 'مائتان واثنتان وأربعون': '242', 'مائتان واثنتان وأربعين': '242', 'مائتين واثنان وأربعون': '242', 'مائتين واثنان وأربعين': '242', 'مائتين واثنتان وأربعون': '242', 'مائتين واثنتان وأربعين': '242', 'مائتين واثنين وأربعون': '242', 'مائتين واثنين وأربعين': '242', 'مائتين واثنتين وأربعون': '242', 'مائتين واثنتين وأربعين': '242', 'مائتان وثلاثة وأربعون': '243', 'مائتان وثلاثة وأربعين': '243', 'مائتان وثلاث وأربعون': '243', 'مائتان وثلاث وأربعين': '243', 'مائتين وثلاثة وأربعون': '243', 'مائتين وثلاثة وأربعين': '243', 'مائتين وثلاث وأربعون': '243', 'مائتين وثلاث وأربعين': '243', 'مائتان وأربعة وأربعون': '244', 'مائتان وأربعة وأربعين': '244', 'مائتان وأربع وأربعون': '244', 'مائتان وأربع وأربعين': '244', 'مائتين وأربعة وأربعون': '244', 'مائتين وأربعة وأربعين': '244', 'مائتين وأربع وأربعون': '244', 'مائتين وأربع وأربعين': '244', 'مائتان وخمسة وأربعون': '245', 'مائتان وخمسة وأربعين': '245', 'مائتان وخمس وأربعون': '245', 'مائتان وخمس وأربعين': '245', 'مائتين وخمسة وأربعون': '245', 'مائتين وخمسة وأربعين': '245', 'مائتين وخمس وأربعون': '245', 'مائتين وخمس وأربعين': '245', 'مائتان وستة وأربعون': '246', 'مائتان وستة وأربعين': '246', 'مائتان وست وأربعون': '246', 'مائتان وست وأربعين': '246', 'مائتين وستة وأربعون': '246', 'مائتين وستة وأربعين': '246', 'مائتين وست وأربعون': '246', 'مائتين وست وأربعين': '246', 'مائتان وسبعة وأربعون': '247', 'مائتان وسبعة وأربعين': '247', 'مائتان وسبع وأربعون': '247', 'مائتان وسبع وأربعين': '247', 'مائتين وسبعة وأربعون': '247', 'مائتين وسبعة وأربعين': '247', 'مائتين وسبع وأربعون': '247', 'مائتين وسبع وأربعين': '247', 'مائتان وثمانية وأربعون': '248', 'مائتان وثمانية وأربعين': '248', 'مائتان وثماني وأربعون': '248', 'مائتان وثماني وأربعين': '248', 'مائتين وثمانية وأربعون': '248', 'مائتين وثمانية وأربعين': '248', 'مائتين وثماني وأربعون': '248', 'مائتين وثماني وأربعين': '248', 'مائتان وتسعة وأربعون': '249', 'مائتان وتسعة وأربعين': '249', 'مائتان وتسع وأربعون': '249', 'مائتان وتسع وأربعين': '249', 'مائتين وتسعة وأربعون': '249', 'مائتين وتسعة وأربعين': '249', 'مائتين وتسع وأربعون': '249', 'مائتين وتسع وأربعين': '249', 'مائتان وخمسون': '250', 'مائتان وخمسين': '250', 'مائتين وخمسون': '250', 'مائتين وخمسين': '250', 'مائتان وواحد وخمسون': '251', 'مائتان وواحد وخمسين': '251', 'مائتان وواحدة وخمسون': '251', 'مائتان وواحدة وخمسين': '251', 'مائتين وواحد وخمسون': '251', 'مائتين وواحد وخمسين': '251', 'مائتين وواحدة وخمسون': '251', 'مائتين وواحدة وخمسين': '251', 'مائتان واثنان وخمسون': '252', 'مائتان واثنان وخمسين': '252', 'مائتان واثنتان وخمسون': '252', 'مائتان واثنتان وخمسين': '252', 'مائتين واثنان وخمسون': '252', 'مائتين واثنان وخمسين': '252', 'مائتين واثنتان وخمسون': '252', 'مائتين واثنتان وخمسين': '252', 'مائتين واثنين وخمسون': '252', 'مائتين واثنين وخمسين': '252', 'مائتين واثنتين وخمسون': '252', 'مائتين واثنتين وخمسين': '252', 'مائتان وثلاثة وخمسون': '253', 'مائتان وثلاثة وخمسين': '253', 'مائتان وثلاث وخمسون': '253', 'مائتان وثلاث وخمسين': '253', 'مائتين وثلاثة وخمسون': '253', 'مائتين وثلاثة وخمسين': '253', 'مائتين وثلاث وخمسون': '253', 'مائتين وثلاث وخمسين': '253', 'مائتان وأربعة وخمسون': '254', 'مائتان وأربعة وخمسين': '254', 'مائتان وأربع وخمسون': '254', 'مائتان وأربع وخمسين': '254', 'مائتين وأربعة وخمسون': '254', 'مائتين وأربعة وخمسين': '254', 'مائتين وأربع وخمسون': '254', 'مائتين وأربع وخمسين': '254', 'مائتان وخمسة وخمسون': '255', 'مائتان وخمسة وخمسين': '255', 'مائتان وخمس وخمسون': '255', 'مائتان وخمس وخمسين': '255', 'مائتين وخمسة وخمسون': '255', 'مائتين وخمسة وخمسين': '255', 'مائتين وخمس وخمسون': '255', 'مائتين وخمس وخمسين': '255', 'مائتان وستة وخمسون': '256', 'مائتان وستة وخمسين': '256', 'مائتان وست وخمسون': '256', 'مائتان وست وخمسين': '256', 'مائتين وستة وخمسون': '256', 'مائتين وستة وخمسين': '256', 'مائتين وست وخمسون': '256', 'مائتين وست وخمسين': '256', 'مائتان وسبعة وخمسون': '257', 'مائتان وسبعة وخمسين': '257', 'مائتان وسبع وخمسون': '257', 'مائتان وسبع وخمسين': '257', 'مائتين وسبعة وخمسون': '257', 'مائتين وسبعة وخمسين': '257', 'مائتين وسبع وخمسون': '257', 'مائتين وسبع وخمسين': '257', 'مائتان وثمانية وخمسون': '258', 'مائتان وثمانية وخمسين': '258', 'مائتان وثمان وخمسون': '258', 'مائتان وثمان وخمسين': '258', 'مائتين وثمانية وخمسون': '258', 'مائتين وثمانية وخمسين': '258', 'مائتين وثمان وخمسون': '258', 'مائتين وثمان وخمسين': '258', 'مائتان وتسعة وخمسون': '259', 'مائتان وتسعة وخمسين': '259', 'مائتان وتسع وخمسون': '259', 'مائتان وتسع وخمسين': '259', 'مائتين وتسعة وخمسون': '259', 'مائتين وتسعة وخمسين': '259', 'مائتين وتسع وخمسون': '259', 'مائتين وتسع وخمسين': '259', 'مائتان وستون': '260', 'مائتان وستين': '260', 'مائتين وستون': '260', 'مائتين وستين': '260', 'مائتان وواحد وستون': '261', 'مائتان وواحد وستين': '261', 'مائتان وإحدى وستون': '261', 'مائتان وإحدى وستين': '261', 'مائتين وواحد وستون': '261', 'مائتين وواحد وستين': '261', 'مائتين وإحدى وستون': '261', 'مائتين وإحدى وستين': '261', 'مائتان واثنان وستون': '262', 'مائتان واثنين وستين': '262', 'مائتان واثنتان وستون': '262', 'مائتان واثنتين وستين': '262', 'مائتين واثنان وستون': '262', 'مائتين واثنين وستين': '262', 'مائتين واثنتان وستون': '262', 'مائتين واثنتين وستين': '262', 'مائتان وثلاثة وستون': '263', 'مائتان وثلاثة وستين': '263', 'مائتان وثلاث وستون': '263', 'مائتان وثلاث وستين': '263', 'مائتين وثلاثة وستون': '263', 'مائتين وثلاثة وستين': '263', 'مائتين وثلاث وستون': '263', 'مائتين وثلاث وستين': '263', 'مائتان وأربعة وستون': '264', 'مائتان وأربعة وستين': '264', 'مائتان وأربع وستون': '264', 'مائتان وأربع وستين': '264', 'مائتين وأربعة وستون': '264', 'مائتين وأربعة وستين': '264', 'مائتين وأربع وستون': '264', 'مائتين وأربع وستين': '264', 'مائتان وخمسة وستون': '265', 'مائتان وخمسة وستين': '265', 'مائتان وخمس وستون': '265', 'مائتان وخمس وستين': '265', 'مائتين وخمسة وستون': '265', 'مائتين وخمسة وستين': '265', 'مائتين وخمس وستون': '265', 'مائتين وخمس وستين': '265', 'مائتان وستة وستون': '266', 'مائتان وستة وستين': '266', 'مائتان وست وستون': '266', 'مائتان وست وستين': '266', 'مائتين وستة وستون': '266', 'مائتين وستة وستين': '266', 'مائتين وست وستون': '266', 'مائتين وست وستين': '266', 'مائتان وسبعة وستون': '267', 'مائتان وسبعة وستين': '267', 'مائتان وسبع وستون': '267', 'مائتان وسبع وستين': '267', 'مائتين وسبعة وستون': '267', 'مائتين وسبعة وستين': '267', 'مائتين وسبع وستون': '267', 'مائتين وسبع وستين': '267', 'مائتان وثمانية وستون': '268', 'مائتان وثمانية وستين': '268', 'مائتان وثمان وستون': '268', 'مائتان وثمان وستين': '268', 'مائتين وثمانية وستون': '268', 'مائتين وثمانية وستين': '268', 'مائتين وثمان وستون': '268', 'مائتين وثمان وستين': '268', 'مائتان وتسعة وستون': '269', 'مائتان وتسعة وستين': '269', 'مائتان وتسع وستون': '269', 'مائتان وتسع وستين': '269', 'مائتين وتسعة وستون': '269', 'مائتين وتسعة وستين': '269', 'مائتين وتسع وستون': '269', 'مائتين وتسع وستين': '269' } as Record<string, string>)[w] ?? w} ${unit}`],
        [/(مائتان وسبعون|مائتان وسبعين|مائتين وسبعون|مائتين وسبعين|مائتان وواحد وسبعون|مائتان وواحدة وسبعون|مائتان وإحدى وسبعون|مائتان وواحد وسبعين|مائتان وواحدة وسبعين|مائتان وإحدى وسبعين|مائتين وواحد وسبعون|مائتين وواحدة وسبعون|مائتين وإحدى وسبعون|مائتين وواحد وسبعين|مائتين وواحدة وسبعين|مائتين وإحدى وسبعين|مائتان واثنان وسبعون|مائتان واثنتان وسبعون|مائتان واثنين وسبعين|مائتان واثنتين وسبعين|مائتين واثنان وسبعون|مائتين واثنتان وسبعون|مائتين واثنين وسبعين|مائتين واثنتين وسبعين)\s+(دقائق|دقايق|دقيقة|ثواني|ثوانٍ|ثانية|ساعات|ساعة)/g, (_m, w: string, unit: string) => `${({ 'مائتان وسبعون': '270', 'مائتان وسبعين': '270', 'مائتين وسبعون': '270', 'مائتين وسبعين': '270', 'مائتان وواحد وسبعون': '271', 'مائتان وواحدة وسبعون': '271', 'مائتان وإحدى وسبعون': '271', 'مائتان وواحد وسبعين': '271', 'مائتان وواحدة وسبعين': '271', 'مائتان وإحدى وسبعين': '271', 'مائتين وواحد وسبعون': '271', 'مائتين وواحدة وسبعون': '271', 'مائتين وإحدى وسبعون': '271', 'مائتين وواحد وسبعين': '271', 'مائتين وواحدة وسبعين': '271', 'مائتين وإحدى وسبعين': '271', 'مائتان واثنان وسبعون': '272', 'مائتان واثنتان وسبعون': '272', 'مائتان واثنين وسبعين': '272', 'مائتان واثنتين وسبعين': '272', 'مائتين واثنان وسبعون': '272', 'مائتين واثنتان وسبعون': '272', 'مائتين واثنين وسبعين': '272', 'مائتين واثنتين وسبعين': '272' } as Record<string, string>)[w] ?? w} ${unit}`],
        // R156: 270-272 durations
        [/(مائتان وثلاثة وسبعون|مائتان وثلاث وسبعون|مائتان وثلاثة وسبعين|مائتان وثلاث وسبعين|مائتين وثلاثة وسبعون|مائتين وثلاث وسبعون|مائتين وثلاثة وسبعين|مائتين وثلاث وسبعين|مائتان وأربعة وسبعون|مائتان وأربع وسبعون|مائتان وأربعة وسبعين|مائتان وأربع وسبعين|مائتين وأربعة وسبعون|مائتين وأربع وسبعون|مائتين وأربعة وسبعين|مائتين وأربع وسبعين|مائتان وخمسة وسبعون|مائتان وخمس وسبعون|مائتان وخمسة وسبعين|مائتان وخمس وسبعين|مائتين وخمسة وسبعون|مائتين وخمس وسبعون|مائتين وخمسة وسبعين|مائتين وخمس وسبعين)\s+(دقائق|دقايق|دقيقة|ثواني|ثوانٍ|ثانية|ساعات|ساعة)/g, (_m, w: string, unit: string) => `${({ 'مائتان وثلاثة وسبعون': '273', 'مائتان وثلاث وسبعون': '273', 'مائتان وثلاثة وسبعين': '273', 'مائتان وثلاث وسبعين': '273', 'مائتين وثلاثة وسبعون': '273', 'مائتين وثلاث وسبعون': '273', 'مائتين وثلاثة وسبعين': '273', 'مائتين وثلاث وسبعين': '273', 'مائتان وأربعة وسبعون': '274', 'مائتان وأربع وسبعون': '274', 'مائتان وأربعة وسبعين': '274', 'مائتان وأربع وسبعين': '274', 'مائتين وأربعة وسبعون': '274', 'مائتين وأربع وسبعون': '274', 'مائتين وأربعة وسبعين': '274', 'مائتين وأربع وسبعين': '274', 'مائتان وخمسة وسبعون': '275', 'مائتان وخمس وسبعون': '275', 'مائتان وخمسة وسبعين': '275', 'مائتان وخمس وسبعين': '275', 'مائتين وخمسة وسبعون': '275', 'مائتين وخمس وسبعون': '275', 'مائتين وخمسة وسبعين': '275', 'مائتين وخمس وسبعين': '275' } as Record<string, string>)[w] ?? w} ${unit}`],
        // R157: 273-275 durations
        [/(مائتان وستة وسبعون|مائتان وست وسبعون|مائتان وستة وسبعين|مائتان وست وسبعين|مائتين وستة وسبعون|مائتين وست وسبعون|مائتين وستة وسبعين|مائتين وست وسبعين|مائتان وسبعة وسبعون|مائتان وسبع وسبعون|مائتان وسبعة وسبعين|مائتان وسبع وسبعين|مائتين وسبعة وسبعون|مائتين وسبع وسبعون|مائتين وسبعة وسبعين|مائتين وسبع وسبعين|مائتان وثمانية وسبعون|مائتان وثمان وسبعون|مائتان وثمانية وسبعين|مائتان وثمان وسبعين|مائتين وثمانية وسبعون|مائتين وثمان وسبعون|مائتين وثمانية وسبعين|مائتين وثمان وسبعين)\s+(دقائق|دقايق|دقيقة|ثواني|ثوانٍ|ثانية|ساعات|ساعة)/g, (_m, w: string, unit: string) => `${({ 'مائتان وستة وسبعون': '276', 'مائتان وست وسبعون': '276', 'مائتان وستة وسبعين': '276', 'مائتان وست وسبعين': '276', 'مائتين وستة وسبعون': '276', 'مائتين وست وسبعون': '276', 'مائتين وستة وسبعين': '276', 'مائتين وست وسبعين': '276', 'مائتان وسبعة وسبعون': '277', 'مائتان وسبع وسبعون': '277', 'مائتان وسبعة وسبعين': '277', 'مائتان وسبع وسبعين': '277', 'مائتين وسبعة وسبعون': '277', 'مائتين وسبع وسبعون': '277', 'مائتين وسبعة وسبعين': '277', 'مائتين وسبع وسبعين': '277', 'مائتان وثمانية وسبعون': '278', 'مائتان وثمان وسبعون': '278', 'مائتان وثمانية وسبعين': '278', 'مائتان وثمان وسبعين': '278', 'مائتين وثمانية وسبعون': '278', 'مائتين وثمان وسبعون': '278', 'مائتين وثمانية وسبعين': '278', 'مائتين وثمان وسبعين': '278' } as Record<string, string>)[w] ?? w} ${unit}`],
        // R158: 276-278 durations
        [/(مائتان وتسعة وسبعون|مائتان وتسع وسبعون|مائتان وتسعة وسبعين|مائتان وتسع وسبعين|مائتين وتسعة وسبعون|مائتين وتسعة وسبعين|مائتان وثمانون|مائتان وثمانين|مائتين وثمانون|مائتين وثمانين|مائتان وواحد وثمانون|مائتان وواحدة وثمانون|مائتان وإحدى وثمانون|مائتان وواحد وثمانين|مائتين وواحد وثمانون|مائتين وواحد وثمانين)\s+(دقائق|دقايق|دقيقة|ثواني|ثوانٍ|ثانية|ساعات|ساعة)/g, (_m, w: string, unit: string) => `${({ 'مائتان وتسعة وسبعون': '279', 'مائتان وتسع وسبعون': '279', 'مائتان وتسعة وسبعين': '279', 'مائتان وتسع وسبعين': '279', 'مائتين وتسعة وسبعون': '279', 'مائتين وتسعة وسبعين': '279', 'مائتان وثمانون': '280', 'مائتان وثمانين': '280', 'مائتين وثمانون': '280', 'مائتين وثمانين': '280', 'مائتان وواحد وثمانون': '281', 'مائتان وواحدة وثمانون': '281', 'مائتان وإحدى وثمانون': '281', 'مائتان وواحد وثمانين': '281', 'مائتين وواحد وثمانون': '281', 'مائتين وواحد وثمانين': '281' } as Record<string, string>)[w] ?? w} ${unit}`],
        // R159: 279-281 durations
        [/(مائتان واثنان وثمانون|مائتان واثنتان وثمانون|مائتان واثنان وثمانين|مائتان واثنتين وثمانين|مائتين واثنان وثمانون|مائتين واثنان وثمانين|مائتان وثلاثة وثمانون|مائتان وثلاث وثمانون|مائتان وثلاثة وثمانين|مائتان وثلاث وثمانين|مائتين وثلاثة وثمانون|مائتين وثلاثة وثمانين|مائتان وأربعة وثمانون|مائتان وأربع وثمانون|مائتان وأربعة وثمانين|مائتان وأربع وثمانين|مائتين وأربعة وثمانون|مائتين وأربعة وثمانين)\s+(دقائق|دقايق|دقيقة|ثواني|ثوانٍ|ثانية|ساعات|ساعة)/g, (_m, w: string, unit: string) => `${({ 'مائتان واثنان وثمانون': '282', 'مائتان واثنتان وثمانون': '282', 'مائتان واثنان وثمانين': '282', 'مائتان واثنتين وثمانين': '282', 'مائتين واثنان وثمانون': '282', 'مائتين واثنان وثمانين': '282', 'مائتان وثلاثة وثمانون': '283', 'مائتان وثلاث وثمانون': '283', 'مائتان وثلاثة وثمانين': '283', 'مائتان وثلاث وثمانين': '283', 'مائتين وثلاثة وثمانون': '283', 'مائتين وثلاثة وثمانين': '283', 'مائتان وأربعة وثمانون': '284', 'مائتان وأربع وثمانون': '284', 'مائتان وأربعة وثمانين': '284', 'مائتان وأربع وثمانين': '284', 'مائتين وأربعة وثمانون': '284', 'مائتين وأربعة وثمانين': '284' } as Record<string, string>)[w]} ${unit}`],
        // R160: 282-284 durations
        [/(مائتان وخمسة وثمانون|مائتان وخمس وثمانون|مائتان وخمسة وثمانين|مائتان وخمس وثمانين|مائتين وخمسة وثمانون|مائتين وخمسة وثمانين|مائتان وستة وثمانون|مائتان وست وثمانون|مائتان وستة وثمانين|مائتان وست وثمانين|مائتين وستة وثمانون|مائتين وستة وثمانين|مائتان وسبعة وثمانون|مائتان وسبع وثمانون|مائتان وسبعة وثمانين|مائتان وسبع وثمانين|مائتين وسبعة وثمانون|مائتين وسبعة وثمانين)\s+(دقائق|دقايق|دقيقة|ثواني|ثوانٍ|ثانية|ساعات|ساعة)/g, (_m, w: string, unit: string) => `${({ 'مائتان وخمسة وثمانون': '285', 'مائتان وخمس وثمانون': '285', 'مائتان وخمسة وثمانين': '285', 'مائتان وخمس وثمانين': '285', 'مائتين وخمسة وثمانون': '285', 'مائتين وخمسة وثمانين': '285', 'مائتان وستة وثمانون': '286', 'مائتان وست وثمانون': '286', 'مائتان وستة وثمانين': '286', 'مائتان وست وثمانين': '286', 'مائتين وستة وثمانون': '286', 'مائتين وستة وثمانين': '286', 'مائتان وسبعة وثمانون': '287', 'مائتان وسبع وثمانون': '287', 'مائتان وسبعة وثمانين': '287', 'مائتان وسبع وثمانين': '287', 'مائتين وسبعة وثمانون': '287', 'مائتين وسبعة وثمانين': '287' } as Record<string, string>)[w]} ${unit}`],
        // R161: 285-287 durations
        [/(مائتان وثمانية وثمانون|مائتان وثمان وثمانون|مائتان وثمانية وثمانين|مائتان وثمان وثمانين|مائتين وثمانية وثمانون|مائتين وثمانية وثمانين|مائتان وتسعة وثمانون|مائتان وتسع وثمانون|مائتان وتسعة وثمانين|مائتان وتسع وثمانين|مائتين وتسعة وثمانون|مائتين وتسعة وثمانين|مائتان وتسعون|مائتان وتسعون|مائتان وتسعين|مائتان وتسعين|مائتين وتسعون|مائتين وتسعين)\s+(دقائق|دقايق|دقيقة|ثواني|ثوانٍ|ثانية|ساعات|ساعة)/g, (_m, w: string, unit: string) => `${({ 'مائتان وثمانية وثمانون': '288', 'مائتان وثمان وثمانون': '288', 'مائتان وثمانية وثمانين': '288', 'مائتان وثمان وثمانين': '288', 'مائتين وثمانية وثمانون': '288', 'مائتين وثمانية وثمانين': '288', 'مائتان وتسعة وثمانون': '289', 'مائتان وتسع وثمانون': '289', 'مائتان وتسعة وثمانين': '289', 'مائتان وتسع وثمانين': '289', 'مائتين وتسعة وثمانون': '289', 'مائتين وتسعة وثمانين': '289', 'مائتان وتسعون': '290', 'مائتان وتسعين': '290', 'مائتين وتسعون': '290', 'مائتين وتسعين': '290' } as Record<string, string>)[w]} ${unit}`],
        // R162: 288-290 durations
        [/(مائتان وواحد وتسعون|مائتان وواحدة وتسعون|مائتان وإحدى وتسعون|مائتان وواحد وتسعين|مائتان وواحدة وتسعين|مائتان وإحدى وتسعين|مائتين وواحد وتسعون|مائتين وواحد وتسعين|مائتان واثنان وتسعون|مائتان واثنتان وتسعون|مائتان واثنين وتسعين|مائتان واثنتين وتسعين|مائتين واثنان وتسعون|مائتين واثنين وتسعين|مائتان وثلاثة وتسعون|مائتان وثلاث وتسعون|مائتان وثلاثة وتسعين|مائتان وثلاث وتسعين|مائتين وثلاثة وتسعون|مائتين وثلاثة وتسعين)\s+(دقائق|دقايق|دقيقة|ثواني|ثوانٍ|ثانية|ساعات|ساعة)/g, (_m, w: string, unit: string) => `${({ 'مائتان وواحد وتسعون': '291', 'مائتان وواحدة وتسعون': '291', 'مائتان وإحدى وتسعون': '291', 'مائتان وواحد وتسعين': '291', 'مائتان وواحدة وتسعين': '291', 'مائتان وإحدى وتسعين': '291', 'مائتين وواحد وتسعون': '291', 'مائتين وواحد وتسعين': '291', 'مائتان واثنان وتسعون': '292', 'مائتان واثنتان وتسعون': '292', 'مائتان واثنين وتسعين': '292', 'مائتان واثنتين وتسعين': '292', 'مائتين واثنان وتسعون': '292', 'مائتين واثنين وتسعين': '292', 'مائتان وثلاثة وتسعون': '293', 'مائتان وثلاث وتسعون': '293', 'مائتان وثلاثة وتسعين': '293', 'مائتان وثلاث وتسعين': '293', 'مائتين وثلاثة وتسعون': '293', 'مائتين وثلاثة وتسعين': '293' } as Record<string, string>)[w]} ${unit}`],
        // R163: 291-293 durations
        [/(مائتان وأربعة وتسعون|مائتان وأربعة وتسعين|مائتان وأربع وتسعون|مائتان وأربع وتسعين|مائتان وخمسة وتسعون|مائتان وخمسة وتسعين|مائتان وخمس وتسعون|مائتان وخمس وتسعين|مائتان وستة وتسعون|مائتان وستة وتسعين|مائتان وست وتسعون|مائتان وست وتسعين|مائتين وأربعة وتسعون|مائتين وأربعة وتسعين|مائتين وخمسة وتسعون|مائتين وخمسة وتسعين|مائتين وستة وتسعون|مائتين وستة وتسعين)\s+(دقائق|دقايق|دقيقة|ثواني|ثوانٍ|ثانية|ساعات|ساعة)/g, (_m, w: string, unit: string) => `${({ 'مائتان وأربعة وتسعون': '294', 'مائتان وأربعة وتسعين': '294', 'مائتان وأربع وتسعون': '294', 'مائتان وأربع وتسعين': '294', 'مائتان وخمسة وتسعون': '295', 'مائتان وخمسة وتسعين': '295', 'مائتان وخمس وتسعون': '295', 'مائتان وخمس وتسعين': '295', 'مائتان وستة وتسعون': '296', 'مائتان وستة وتسعين': '296', 'مائتان وست وتسعون': '296', 'مائتان وست وتسعين': '296', 'مائتين وأربعة وتسعون': '294', 'مائتين وأربعة وتسعين': '294', 'مائتين وخمسة وتسعون': '295', 'مائتين وخمسة وتسعين': '295', 'مائتين وستة وتسعون': '296', 'مائتين وستة وتسعين': '296' } as Record<string, string>)[w]} ${unit}`],
        // R164: 294-296 durations
        [/(مائة وثمانية وتسعين|مائة وثمانية وتسعون|مائة وتسعة وتسعين|مائة وتسعة وتسعون|مائتان|مائتين|مائة وخمسة وتسعين|مائة وخمسة وتسعون|مائة وستة وتسعين|مائة وستة وتسعون|مائة وسبعة وتسعين|مائة وسبعة وتسعون|مائة واثنين وتسعين|مائة واثنان وتسعون|مائة وثلاثة وتسعين|مائة وثلاثة وتسعون|مائة وأربعة وتسعين|مائة وأربعة وتسعون|مائة وواحد وتسعين|مائة وواحد وتسعون|مائة وتسعة وثمانين|مائة وتسعة وثمانون|مائة وتسعين|مائة وتسعون|مائة وستة وثمانين|مائة وستة وثمانون|مائة وسبعة وثمانين|مائة وسبعة وثمانون|مائة وثمانية وثمانين|مائة وثمانية وثمانون|مائة وثلاثة وثمانين|مائة وثلاثة وثمانون|مائة وأربعة وثمانين|مائة وأربعة وثمانون|مائة وخمسة وثمانين|مائة وخمسة وثمانون|مائة وثمانين|مائة وثمانون|مائة وواحد وثمانين|مائة وواحد وثمانون|مائة واثنين وثمانين|مائة واثنان وثمانون|مائة وسبعة وسبعين|مائة وسبعة وسبعون|مائة وثمانية وسبعين|مائة وثمانية وسبعون|مائة وتسعة وسبعين|مائة وتسعة وسبعون|مائة وأربعة وسبعين|مائة وأربعة وسبعون|مائة وخمسة وسبعين|مائة وخمسة وسبعون|مائة وستة وسبعين|مائة وستة وسبعون|مائة وواحد وسبعين|مائة وواحد وسبعون|مائة واثنين وسبعين|مائة واثنان وسبعون|مائة وثلاثة وسبعين|مائة وثلاثة وسبعون|مائة وثمانية وستين|مائة وثمانية وستون|مائة وتسعة وستين|مائة وتسعة وستون|مائة وسبعين|مائة وسبعون|مائة وخمسة وستين|مائة وخمسة وستون|مائة وستة وستين|مائة وستة وستون|مائة وسبعة وستين|مائة وسبعة وستون|مائة واثنين وستين|مائة واثنان وستون|مائة وثلاثة وستين|مائة وثلاثة وستون|مائة وأربعة وستين|مائة وأربعة وستون|مائة وتسعة وخمسين|مائة وتسعة وخمسون|مائة وستين|مائة وستون|مائة وواحد وستين|مائة وواحد وستون|مائة وستة وخمسين|مائة وستة وخمسون|مائة وسبعة وخمسين|مائة وسبعة وخمسون|مائة وثمانية وخمسين|مائة وثمانية وخمسون|مائة وتلاتة وخمسين|مائة وثلاثة وخمسين|مائة وثلاثة وخمسون|مائة وأربعة وخمسين|مائة وأربعة وخمسون|مائة وخمسة وخمسين|مائة وخمسة وخمسون|مائة وخمسين|مائة وخمسون|مائة وواحد وخمسين|مائة وواحد وخمسون|مائة واتنين وخمسين|مائة واثنين وخمسين|مائة واثنان وخمسون|مائة وسبعة وأربعين|مائة وسبعة وأربعون|مائة وتمانية وأربعين|مائة وثمانية وأربعين|مائة وثمانية وأربعون|مائة وتسعة وأربعين|مائة وتسعة وأربعون|مائة وأربعة وأربعين|مائة وأربعة وأربعون|مائة وخمسة وأربعين|مائة وخمسة وأربعون|مائة وستة وأربعين|مائة وستة وأربعون|مائة وواحد وأربعين|مائة وواحد وأربعون|مائة واتنين وأربعين|مائة واثنين وأربعين|مائة واثنان وأربعون|مائة وتلاتة وأربعين|مائة وثلاثة وأربعين|مائة وثلاثة وأربعون|مائة وثمانية وتلاتين|مائة وثمانية وثلاثين|مائة وثمانية وثلاثون|مائة وتسعة وتلاتين|مائة وتسعة وثلاثين|مائة وتسعة وثلاثون|مائة وأربعين|مائة وأربعون|مائة وخمسة وتلاتين|مائة وخمسة وثلاثين|مائة وخمسة وثلاثون|مائة وستة وتلاتين|مائة وستة وثلاثين|مائة وستة وثلاثون|مائة وسبعة وتلاتين|مائة وسبعة وثلاثين|مائة وسبعة وثلاثون|مائة واتنين وتلاتين|مائة واثنين وثلاثين|مائة واثنان وثلاثون|مائة وتلاتة وتلاتين|مائة وثلاثة وثلاثين|مائة وثلاثة وثلاثون|مائة وأربعة وتلاتين|مائة وأربعة وثلاثين|مائة وأربعة وثلاثون|مائة وواحد وتلاتين|مائة وواحد وثلاثين|مائة وواحد وثلاثون|مائة وتسعة وعشرين|مائة وتسعة وعشرون|مائة وتلاتين|مائة وثلاثين|مائة وثلاثون|مائة وستة وعشرين|مائة وستة وعشرون|مائة وسبعة وعشرين|مائة وسبعة وعشرون|مائة وتمنية وعشرين|مائة وثمانية وعشرون|مائة وتلاتة وعشرين|مائة وثلاثة وعشرون|مائة وأربعة وعشرين|مائة وأربعة وعشرون|مائة وخمسة وعشرين|مائة وخمسة وعشرون|مائة وواحد وعشرين|مائة وواحد وعشرون|مائة واتنين وعشرين|مائة واثنان وعشرون|مائة وعشرين|مائة وعشرون|مائة وأربعتاشر|مائة وأربعة عشر|مائة وخمستاشر|مائة وخمسة عشر|مائة وستاشر|مائة وستة عشر|مائة وسبعتاشر|مائة وسبعة عشر|مائة وتمنتاشر|مائة وثمانية عشر|مائة وتسعتاشر|مائة وتسعة عشر|مائة وعشرة|مائة وعشر|مائة وحداشر|مائة واتناشر|مائة وتلتاشر|مائة وسبعة|مائة وسبع|مائة وتمانية|مائة وثمانية|مائة وتسعة|مائة وتسع|مائة وخمسة|مائة وخمس|مائة وستة|مائة وست|مائة وتلاتة|مائة وثلاثة|مائة وأربعة|مائة وأربع|مائة وواحد|مائة وواحدة|مائة واتنين|مائة واثنان|مائة واثنين|مائة|مئة|سبعة وتسعين|سبعة وتسعون|تمانية وتسعين|ثمانية وتسعون|تسعة وتسعين|تسعة وتسعون|أربعة وتسعين|أربعة وتسعون|خمسة وتسعين|خمسة وتسعون|ستة وتسعين|ستة وتسعون|واحد وتسعين|واحد وتسعون|اتنين وتسعين|اثنان وتسعون|اثنين وتسعين|تلاتة وتسعين|ثلاثة وتسعون|تسعة وتمانين|تسعة وثمانون|سبعة وتمانين|سبعة وثمانون|تمانية وتمانين|ثمانية وثمانون|خمسة وتمانين|خمسة وثمانون|ستة وتمانين|ستة وثمانون|تلاتة وتمانين|ثلاثة وثمانون|أربعة وتمانين|أربعة وثمانون|واحد وتمانين|واحد وثمانون|اتنين وتمانين|اثنان وثمانون|تسعة وسبعين|تسعة وسبعون|تمانين|تمانون|تلاتة وسبعين|ثلاثة وسبعون|أربعة وسبعين|أربعة وسبعون|خمسة وسبعين|خمسة وسبعون|ستة وسبعين|ستة وسبعون|سبعة وسبعين|سبعة وسبعون|تمانية وسبعين|ثمانية وسبعون|تسعة وستين|تسعة وستون|واحد وسبعين|واحد وسبعون|واحدة وسبعين|اتنين وسبعين|اثنان وسبعون|اثنين وسبعين|خمسة وستين|خمسة وستون|ستة وستين|ستة وستون|سبعة وستين|سبعة وستون|تمانية وستين|ثمانية وستون|واحد وستين|واحد وستون|واحدة وستين|اتنين وستين|اثنان وستون|اثنين وستين|تلاتة وستين|ثلاثة وستون|أربعة وستين|أربعة وستون|سبعة وخمسون|سبع وخمسون|تمانية وخمسون|ثمانية وخمسون|ثماني وخمسون|تسعة وخمسون|تسع وخمسون|ستين|خمسة وخمسون|خمس وخمسون|ستة وخمسون|سته وخمسون|ست وخمسون|تلاتة وخمسون|ثلاثة وخمسون|ثلاث وخمسون|أربعة وخمسون|أربع وخمسون|واحد وخمسون|واحدة وخمسون|اتنين وخمسون|اثنان وخمسون|اثنين وخمسون|اثنتان وخمسون|ثمانية وأربعون|ثماني وأربعون|تسعة وأربعون|تسع وأربعون|ستة وأربعون|ست وأربعون|سبعة وأربعون|سبع وأربعون|أربعة وأربعون|أربع وأربعون|خمسة وأربعون|خمس وأربعون|اثنان وأربعون|اثنين وأربعون|ثلاثة وأربعون|ثلاث وأربعون|تسعة وثلاثون|تسع وثلاثون|واحد وأربعون|واحدة وأربعون|سبعة وثلاثون|سبع وثلاثون|ثمانية وثلاثون|ثماني وثلاثون|خمسة وثلاثون|خمس وثلاثون|ستة وثلاثون|ست وثلاثون|ثلاثة وثلاثون|ثلاث وثلاثون|أربعة وثلاثون|أربع وثلاثون|واحد وثلاثون|واحدة وثلاثون|اثنان وثلاثون|اثنين وثلاثون|اثنتان وثلاثون|سبعة وعشرون|سبع وعشرون|ثمانية وعشرون|ثماني وعشرون|تسعة وعشرون|تسع وعشرون|خمسة وعشرون|خمس وعشرون|ستة وعشرون|ست وعشرون|ثلاثة وعشرون|ثلاث وعشرون|أربعة وعشرون|أربع وعشرون|واحد وعشرون|واحدة وعشرون|اثنتان وعشرون|اثنان وعشرون|ثماني عشرة|ثمانية عشر|تسع عشرة|تسعة عشر|ست عشرة|ستة عشر|سبع عشرة|سبعة عشر|خمسة عشر|خمس عشرة|عشرون|عشرين|ثلاثون|ثلاثين|أربعون|اربعون|خمسون|ستون|سبعون|سبعين|ثمانون|ثمانين|تسعون|تسعين|ثلاثة|ثلاث|أربعة|أربع|خمسة|خمس|ستة|ست|سبعة|سبع|ثمانية|ثماني|تسعة|تسع|عشرة|عشر)\s+(دقائق|دقايق|دقيقة|ثواني|ثوانٍ|ثانية|ساعات|ساعة)/g, (_m, w: string, unit: string) => `${arDurNums[w] ?? w} ${unit}`],
        [/(دقيقة|ساعة)\s+واحدة/g, '$1'],
        // R52: 'دقيقة واحدة'/'ساعة واحدة'
        [/^(\d+)h(\d{1,2})$/i, '$1 h $2 min'],
        // R52: '1h30'
        [/ثلاثة أرباع الساعة/g, '45 دقيقة'],
        // R53
        [/ساعة إلا ربع/g, '45 دقيقة'],
        // R53
        [/نصف ساعة/g, '30 دقيقة'], [/نص ساعة/g, '30 دقيقة'],
        // R53: Egyptian نص ساعة
        [/ثلث ساعة/g, '20 دقيقة'],
        // R54
        [/ربع ساعة/g, '15 دقيقة'], [/ساعتان ونصف|ساعتين ونصف/g, '2.5 ساعة'],
        // R53: dual + half
        [/ساعة ونصف/g, '90 دقيقة'], [/ساعة وربع/g, '75 دقيقة'],
        // R51
        [/(\d+) دقائق ونصف/g, (_m, w: string) => `${Number(w) + 0.5} دقيقة`],
        // R51: ثلاث دقائق ونصف (word already numeric)
        [/(خمس|ست|سبع|ثماني|تسع) و(\d+) ثانية/g, (_m, w: string, ten: string) => `${Number(arDurNums[w] ?? 0) + Number(ten)} ثانية`],
        // R51: خمس وأربعون ثانية (ten already numeric)
        [/(?:دقيقتان|دقيقتين)\s+(?:ونصف|ونص)/g, '2.5 دقيقة'],
        // R54: Egyptian دقيقتين ونص
        [/دقيقة ونصف/g, '1.5 دقيقة'], [/دقيقة ونص(?=\s|$)/g, '1.5 دقيقة'],
        // R53: Egyptian ونص
        [/نصف دقيقة/g, '30 ثانية'], [/ربع دقيقة/g, '15 ثانية'],
        // R50
        [/\b(?:eine\s+)?halbe\s+stunde\b/gi, '30 Minuten'],
        // R50
        [/\b(?:eine\s+)?viertelstunde\b/gi, '15 Minuten'],
        [/\b(?:eine\s+)?halbe\s+minute\b/gi, '30 Sekunden'],
        [/\b(zweihunderteins|zweihundertein|zweihundertundeins|zweihundertundein|zweihundertzwei|zweihundertundzwei|zweihundertdrei|zweihundertunddrei|zweihundertvier|zweihundertundvier|zweihundertfünf|zweihundertundfünf|zweihundertsechs|zweihundertundsechs|zweihundertsieben|zweihundertundsieben|zweihundertacht|zweihundertundacht|zweihundertneun|zweihundertundneun|zweihundertzehn|zweihundertundzehn|zweihundertelf|zweihundertundelf|zweihundertzwölf|zweihundertundzwölf|zweihundertdreizehn|zweihundertunddreizehn|zweihundertvierzehn|zweihundertundvierzehn|zweihundertfünfzehn|zweihundertundfünfzehn|zweihundertsechzehn|zweihundertundsechzehn|zweihundertsiebzehn|zweihundertundsiebzehn|zweihundertachtzehn|zweihundertundachtzehn|zweihundertneunzehn|zweihundertundneunzehn|zweihundertzwanzig|zweihundertundzwanzig|zweihunderteinundzwanzig|zweihundertundeinundzwanzig|zweihundertzweiundzwanzig|zweihundertundzweiundzwanzig|zweihundertdreiundzwanzig|zweihundertunddreiundzwanzig|zweihundertvierundzwanzig|zweihundertundvierundzwanzig|zweihundertfünfundzwanzig|zweihundertundfünfundzwanzig|zweihundertsechsundzwanzig|zweihundertundsechsundzwanzig|zweihundertsiebenundzwanzig|zweihundertundsiebenundzwanzig|zweihundertachtundzwanzig|zweihundertundachtundzwanzig|zweihundertneunundzwanzig|zweihundertundneunundzwanzig|zweihundertdreißig|zweihundertunddreißig|zweihunderteinunddreißig|zweihundertundeinunddreißig|zweihundertzweiunddreißig|zweihundertundzweiunddreißig|zweihundertdreiunddreißig|zweihundertunddreiunddreißig|zweihundertvierunddreißig|zweihundertundvierunddreißig|zweihundertfünfunddreißig|zweihundertundfünfunddreißig|zweihundertsechsunddreißig|zweihundertundsechsunddreißig|zweihundertsiebenunddreißig|zweihundertundsiebenunddreißig|zweihundertachtunddreißig|zweihundertundachtunddreißig|zweihundertneununddreißig|zweihundertundneununddreißig|zweihundertvierzig|zweihundertundvierzig|zweihunderteinundvierzig|zweihundertundeinundvierzig|zweihundertzweiundvierzig|zweihundertundzweiundvierzig|zweihundertdreiundvierzig|zweihundertunddreiundvierzig|zweihundertvierundvierzig|zweihundertundvierundvierzig|zweihundertfünfundvierzig|zweihundertundfünfundvierzig|zweihundertsechsundvierzig|zweihundertundsechsundvierzig|zweihundertsiebenundvierzig|zweihundertundsiebenundvierzig|zweihundertachtundvierzig|zweihundertundachtundvierzig|zweihundertneunundvierzig|zweihundertundneunundvierzig|zweihundertfünfzig|zweihundertundfünfzig|zweihunderteinundfünfzig|zweihundertundeinundfünfzig|zweihundertzweiundfünfzig|zweihundertundzweiundfünfzig|zweihundertdreiundfünfzig|zweihundertunddreiundfünfzig|zweihundertvierundfünfzig|zweihundertundvierundfünfzig|zweihundertfünfundfünfzig|zweihundertundfünfundfünfzig|zweihundertsechsundfünfzig|zweihundertundsechsundfünfzig|zweihundertsiebenundfünfzig|zweihundertundsiebenundfünfzig|zweihundertachtundfünfzig|zweihundertundachtundfünfzig|zweihundertneunundfünfzig|zweihundertundneunundfünfzig|zweihundertsechzig|zweihundertundsechzig|zweihunderteinundsechzig|zweihundertundeinundsechzig|zweihundertzweiundsechzig|zweihundertundzweiundsechzig|zweihundertdreiundsechzig|zweihundertunddreiundsechzig|zweihundertvierundsechzig|zweihundertundvierundsechzig|zweihundertfünfundsechzig|zweihundertundfünfundsechzig|zweihundertsechsundsechzig|zweihundertundsechsundsechzig|zweihundertsiebenundsechzig|zweihundertundsiebenundsechzig|zweihundertachtundsechzig|zweihundertundachtundsechzig|zweihundertneunundsechzig|zweihundertundneunundsechzig)\s+(?=(?:h|std\.?|stunden?|min\.?|minuten?|sek\.?|sekunden?)\b)/gi, (_m, w: string) => `${({ zweihunderteins: '201', zweihundertein: '201', zweihundertundeins: '201', zweihundertundein: '201', zweihundertzwei: '202', zweihundertundzwei: '202', zweihundertdrei: '203', zweihundertunddrei: '203', zweihundertvier: '204', zweihundertundvier: '204', zweihundertfünf: '205', zweihundertundfünf: '205', zweihundertsechs: '206', zweihundertundsechs: '206', zweihundertsieben: '207', zweihundertundsieben: '207', zweihundertacht: '208', zweihundertundacht: '208', zweihundertneun: '209', zweihundertundneun: '209', zweihundertzehn: '210', zweihundertundzehn: '210', zweihundertelf: '211', zweihundertundelf: '211', zweihundertzwölf: '212', zweihundertundzwölf: '212', zweihundertdreizehn: '213', zweihundertunddreizehn: '213', zweihundertvierzehn: '214', zweihundertundvierzehn: '214', zweihundertfünfzehn: '215', zweihundertundfünfzehn: '215', zweihundertsechzehn: '216', zweihundertundsechzehn: '216', zweihundertsiebzehn: '217', zweihundertundsiebzehn: '217', zweihundertachtzehn: '218', zweihundertundachtzehn: '218', zweihundertneunzehn: '219', zweihundertundneunzehn: '219', zweihundertzwanzig: '220', zweihundertundzwanzig: '220', zweihunderteinundzwanzig: '221', zweihundertundeinundzwanzig: '221', zweihundertzweiundzwanzig: '222', zweihundertundzweiundzwanzig: '222', zweihundertdreiundzwanzig: '223', zweihundertunddreiundzwanzig: '223', zweihundertvierundzwanzig: '224', zweihundertundvierundzwanzig: '224', zweihundertfünfundzwanzig: '225', zweihundertundfünfundzwanzig: '225', zweihundertsechsundzwanzig: '226', zweihundertundsechsundzwanzig: '226', zweihundertsiebenundzwanzig: '227', zweihundertundsiebenundzwanzig: '227', zweihundertachtundzwanzig: '228', zweihundertundachtundzwanzig: '228', zweihundertneunundzwanzig: '229', zweihundertundneunundzwanzig: '229', zweihundertdreißig: '230', zweihundertunddreißig: '230', zweihunderteinunddreißig: '231', zweihundertundeinunddreißig: '231', zweihundertzweiunddreißig: '232', zweihundertundzweiunddreißig: '232', zweihundertdreiunddreißig: '233', zweihundertunddreiunddreißig: '233', zweihundertvierunddreißig: '234', zweihundertundvierunddreißig: '234', zweihundertfünfunddreißig: '235', zweihundertundfünfunddreißig: '235', zweihundertsechsunddreißig: '236', zweihundertundsechsunddreißig: '236', zweihundertsiebenunddreißig: '237', zweihundertundsiebenunddreißig: '237', zweihundertachtunddreißig: '238', zweihundertundachtunddreißig: '238', zweihundertneununddreißig: '239', zweihundertundneununddreißig: '239', zweihundertvierzig: '240', zweihundertundvierzig: '240', zweihunderteinundvierzig: '241', zweihundertundeinundvierzig: '241', zweihundertzweiundvierzig: '242', zweihundertundzweiundvierzig: '242', zweihundertdreiundvierzig: '243', zweihundertunddreiundvierzig: '243', zweihundertvierundvierzig: '244', zweihundertundvierundvierzig: '244', zweihundertfünfundvierzig: '245', zweihundertundfünfundvierzig: '245', zweihundertsechsundvierzig: '246', zweihundertundsechsundvierzig: '246', zweihundertsiebenundvierzig: '247', zweihundertundsiebenundvierzig: '247', zweihundertachtundvierzig: '248', zweihundertundachtundvierzig: '248', zweihundertneunundvierzig: '249', zweihundertundneunundvierzig: '249', zweihundertfünfzig: '250', zweihundertundfünfzig: '250', zweihunderteinundfünfzig: '251', zweihundertundeinundfünfzig: '251', zweihundertzweiundfünfzig: '252', zweihundertundzweiundfünfzig: '252', zweihundertdreiundfünfzig: '253', zweihundertunddreiundfünfzig: '253', zweihundertvierundfünfzig: '254', zweihundertundvierundfünfzig: '254', zweihundertfünfundfünfzig: '255', zweihundertundfünfundfünfzig: '255', zweihundertsechsundfünfzig: '256', zweihundertundsechsundfünfzig: '256', zweihundertsiebenundfünfzig: '257', zweihundertundsiebenundfünfzig: '257', zweihundertachtundfünfzig: '258', zweihundertundachtundfünfzig: '258', zweihundertneunundfünfzig: '259', zweihundertundneunundfünfzig: '259', zweihundertsechzig: '260', zweihundertundsechzig: '260', zweihunderteinundsechzig: '261', zweihundertundeinundsechzig: '261', zweihundertzweiundsechzig: '262', zweihundertundzweiundsechzig: '262', zweihundertdreiundsechzig: '263', zweihundertunddreiundsechzig: '263', zweihundertvierundsechzig: '264', zweihundertundvierundsechzig: '264', zweihundertfünfundsechzig: '265', zweihundertundfünfundsechzig: '265', zweihundertsechsundsechzig: '266', zweihundertundsechsundsechzig: '266', zweihundertsiebenundsechzig: '267', zweihundertundsiebenundsechzig: '267', zweihundertachtundsechzig: '268', zweihundertundachtundsechzig: '268', zweihundertneunundsechzig: '269', zweihundertundneunundsechzig: '269' } as Record<string, string>)[w.toLowerCase()]} `],
        [/\b(zweihundertsiebzig|zweihundertundsiebzig|zweihunderteinundsiebzig|zweihundertundeinundsiebzig|zweihundertzweiundsiebzig|zweihundertundzweiundsiebzig)\s+(?=(?:h|std\.?|stunden?|min\.?|minuten?|sek\.?|sekunden?)\b)/gi, (_m, w: string) => `${({ zweihundertsiebzig: '270', zweihundertundsiebzig: '270', zweihunderteinundsiebzig: '271', zweihundertundeinundsiebzig: '271', zweihundertzweiundsiebzig: '272', zweihundertundzweiundsiebzig: '272' } as Record<string, string>)[w.toLowerCase()]} `],
        // R156: 270-272 durations
        [/\b(zweihundertdreiundsiebzig|zweihundertunddreiundsiebzig|zweihundertvierundsiebzig|zweihundertundvierundsiebzig|zweihundertfünfundsiebzig|zweihundertundfünfundsiebzig)\s+(?=(?:h|std\.?|stunden?|min\.?|minuten?|sek\.?|sekunden?)\b)/gi, (_m, w: string) => `${({ zweihundertdreiundsiebzig: '273', zweihundertunddreiundsiebzig: '273', zweihundertvierundsiebzig: '274', zweihundertundvierundsiebzig: '274', zweihundertfünfundsiebzig: '275', zweihundertundfünfundsiebzig: '275' } as Record<string, string>)[w.toLowerCase()]} `],
        // R157: 273-275 durations
        [/\b(zweihundertsechsundsiebzig|zweihundertundsechsundsiebzig|zweihundertsiebenundsiebzig|zweihundertundsiebenundsiebzig|zweihundertachtundsiebzig|zweihundertundachtundsiebzig)\s+(?=(?:h|std\.?|stunden?|min\.?|minuten?|sek\.?|sekunden?)\b)/gi, (_m, w: string) => `${({ zweihundertsechsundsiebzig: '276', zweihundertundsechsundsiebzig: '276', zweihundertsiebenundsiebzig: '277', zweihundertundsiebenundsiebzig: '277', zweihundertachtundsiebzig: '278', zweihundertundachtundsiebzig: '278' } as Record<string, string>)[w.toLowerCase()]} `],
        // R158: 276-278 durations
        [/\b(zweihundertneunundsiebzig|zweihundertundneunundsiebzig|zweihundertachtzig|zweihundertundachtzig|zweihunderteinundachtzig|zweihundertundeinundachtzig)\s+(?=(?:h|std\.?|stunden?|min\.?|minuten?|sek\.?|sekunden?)\b)/gi, (_m, w: string) => `${({ zweihundertneunundsiebzig: '279', zweihundertundneunundsiebzig: '279', zweihundertachtzig: '280', zweihundertundachtzig: '280', zweihunderteinundachtzig: '281', zweihundertundeinundachtzig: '281' } as Record<string, string>)[w.toLowerCase()]} `],
        // R159: 279-281 durations
        [/\b(zweihundertzweiundachtzig|zweihundertundzweiundachtzig|zweihundertdreiundachtzig|zweihundertunddreiundachtzig|zweihundertvierundachtzig|zweihundertundvierundachtzig)\s+(?=(?:h|std\.?|stunden?|min\.?|minuten?|sek\.?|sekunden?)\b)/gi, (_m, w: string) => `${({ zweihundertzweiundachtzig: '282', zweihundertundzweiundachtzig: '282', zweihundertdreiundachtzig: '283', zweihundertunddreiundachtzig: '283', zweihundertvierundachtzig: '284', zweihundertundvierundachtzig: '284' } as Record<string, string>)[w.toLowerCase()]} `],
        // R160: 282-284 durations
        [/\b(zweihundertfünfundachtzig|zweihundertundfünfundachtzig|zweihundertsechsundachtzig|zweihundertundsechsundachtzig|zweihundertsiebenundachtzig|zweihundertundsiebenundachtzig)\s+(?=(?:h|std\.?|stunden?|min\.?|minuten?|sek\.?|sekunden?)\b)/gi, (_m, w: string) => `${({ zweihundertfünfundachtzig: '285', zweihundertundfünfundachtzig: '285', zweihundertsechsundachtzig: '286', zweihundertundsechsundachtzig: '286', zweihundertsiebenundachtzig: '287', zweihundertundsiebenundachtzig: '287' } as Record<string, string>)[w.toLowerCase()]} `],
        // R161: 285-287 durations
        [/\b(zweihundertachtundachtzig|zweihundertundachtundachtzig|zweihundertneunundachtzig|zweihundertundneunundachtzig|zweihundertneunzig|zweihundertundneunzig)\s+(?=(?:h|std\.?|stunden?|min\.?|minuten?|sek\.?|sekunden?)\b)/gi, (_m, w: string) => `${({ zweihundertachtundachtzig: '288', zweihundertundachtundachtzig: '288', zweihundertneunundachtzig: '289', zweihundertundneunundachtzig: '289', zweihundertneunzig: '290', zweihundertundneunzig: '290' } as Record<string, string>)[w.toLowerCase()]} `],
        // R162: 288-290 durations
        [/\b(zweihunderteinundneunzig|zweihundertundeinundneunzig|zweihundertzweiundneunzig|zweihundertundzweiundneunzig|zweihundertdreiundneunzig|zweihundertunddreiundneunzig)\s+(?=(?:h|std\.?|stunden?|min\.?|minuten?|sek\.?|sekunden?)\b)/gi, (_m, w: string) => `${({ zweihunderteinundneunzig: '291', zweihundertundeinundneunzig: '291', zweihundertzweiundneunzig: '292', zweihundertundzweiundneunzig: '292', zweihundertdreiundneunzig: '293', zweihundertunddreiundneunzig: '293' } as Record<string, string>)[w.toLowerCase()]} `],
        // R163: 291-293 durations
        [/\b(zweihundertvierundneunzig|zweihundertundvierundneunzig|zweihundertfünfundneunzig|zweihundertundfünfundneunzig|zweihundertsechsundneunzig|zweihundertundsechsundneunzig)\s+(?=(?:h|std\.?|stunden?|min\.?|minuten?|sek\.?|sekunden?)\b)/gi, (_m, w: string) => `${({ zweihundertvierundneunzig: '294', zweihundertundvierundneunzig: '294', zweihundertfünfundneunzig: '295', zweihundertundfünfundneunzig: '295', zweihundertsechsundneunzig: '296', zweihundertundsechsundneunzig: '296' } as Record<string, string>)[w.toLowerCase()]} `],
        // R164: 291-293 durations
        [/\b(eine|ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|dreizehn|vierzehn|fünfzehn|sechzehn|siebzehn|achtzehn|neunzehn|zwanzig|einundzwanzig|zweiundzwanzig|fünfundzwanzig|dreißig|fünfunddreißig|vierzig|fünfundvierzig|fünfzig|fünfundfünfzig|sechzig|einundsechzig|zweiundsechzig|dreiundsechzig|vierundsechzig|fünfundsechzig|sechsundsechzig|siebenundsechzig|achtundsechzig|neunundsechzig|einundsiebzig|zweiundsiebzig|dreiundsiebzig|vierundsiebzig|fünfundsiebzig|sechsundsiebzig|siebenundsiebzig|achtundsiebzig|neunundsiebzig|einundachtzig|zweiundachtzig|dreiundachtzig|vierundachtzig|fünfundachtzig|sechsundachtzig|siebenundachtzig|achtundachtzig|neunundachtzig|einundneunzig|zweiundneunzig|dreiundneunzig|vierundneunzig|fünfundneunzig|sechsundneunzig|siebenundneunzig|achtundneunzig|neunundneunzig|einhunderteins|einhundertzwei|einhundertdrei|einhundertvier|einhundertfünf|einhundertsechs|einhundertsieben|einhundertacht|einhundertneun|einhundertzehn|einhundertelf|einhundertzwölf|einhundertdreizehn|einhundertvierzehn|einhundertfünfzehn|einhundertsechzehn|einhundertsiebzehn|einhundertachtzehn|einhundertneunzehn|einhundertzwanzig|einhunderteinundzwanzig|einhundertzweiundzwanzig|einhundertdreiundzwanzig|einhundertvierundzwanzig|einhundertfünfundzwanzig|einhundertsechsundzwanzig|einhundertsiebenundzwanzig|einhundertachtundzwanzig|einhundertneunundzwanzig|einhundertdreißig|einhunderteinunddreißig|einhundertzweiunddreißig|einhundertdreiunddreißig|einhundertvierunddreißig|einhundertfünfunddreißig|einhundertundfünfunddreißig|einhundertsechsunddreißig|einhundertundsechsunddreißig|einhundertsiebenunddreißig|einhundertundsiebenunddreißig|einhundertachtunddreißig|einhundertundachtunddreißig|einhundertneununddreißig|einhundertundneununddreißig|einhundertvierzig|einhundertundvierzig|einhunderteinundvierzig|einhundertundeinundvierzig|einhundertzweiundvierzig|einhundertundzweiundvierzig|einhundertdreiundvierzig|einhundertunddreiundvierzig|einhundertvierundvierzig|einhundertundvierundvierzig|einhundertfünfundvierzig|einhundertundfünfundvierzig|einhundertsechsundvierzig|einhundertundsechsundvierzig|einhundertsiebenundvierzig|einhundertundsiebenundvierzig|einhundertachtundvierzig|einhundertundachtundvierzig|einhundertneunundvierzig|einhundertundneunundvierzig|einhundertfünfzig|einhundertundfünfzig|einhunderteinundfünfzig|einhundertundeinundfünfzig|einhundertzweiundfünfzig|einhundertundzweiundfünfzig|einhundertdreiundfünfzig|einhundertunddreiundfünfzig|einhundertvierundfünfzig|einhundertundvierundfünfzig|einhundertfünfundfünfzig|einhundertundfünfundfünfzig|einhundertsechsundfünfzig|einhundertundsechsundfünfzig|einhundertsiebenundfünfzig|einhundertundsiebenundfünfzig|einhundertachtundfünfzig|einhundertundachtundfünfzig|einhundertneunundfünfzig|einhundertundneunundfünfzig|einhundertsechzig|einhundertundsechzig|einhunderteinundsechzig|einhundertundeinundsechzig|einhundertzweiundsechzig|einhundertundzweiundsechzig|einhundertdreiundsechzig|einhundertunddreiundsechzig|einhundertvierundsechzig|einhundertundvierundsechzig|einhundertfünfundsechzig|einhundertundfünfundsechzig|einhundertsechsundsechzig|einhundertundsechsundsechzig|einhundertsiebenundsechzig|einhundertundsiebenundsechzig|einhundertachtundsechzig|einhundertundachtundsechzig|einhundertneunundsechzig|einhundertundneunundsechzig|einhundertsiebzig|einhundertundsiebzig|einhunderteinundsiebzig|einhundertundeinundsiebzig|einhundertzweiundsiebzig|einhundertundzweiundsiebzig|einhundertdreiundsiebzig|einhundertunddreiundsiebzig|einhundertvierundsiebzig|einhundertundvierundsiebzig|einhundertfünfundsiebzig|einhundertundfünfundsiebzig|einhundertsechsundsiebzig|einhundertundsechsundsiebzig|einhundertsiebenundsiebzig|einhundertundsiebenundsiebzig|einhundertachtundsiebzig|einhundertundachtundsiebzig|einhundertneunundsiebzig|einhundertundneunundsiebzig|einhunderteinundachtzig|einhundertundeinundachtzig|einhundertzweiundachtzig|einhundertundzweiundachtzig|einhundertdreiundachtzig|einhundertunddreiundachtzig|einhundertvierundachtzig|einhundertundvierundachtzig|einhundertfünfundachtzig|einhundertundfünfundachtzig|einhundertsechsundachtzig|einhundertundsechsundachtzig|einhundertsiebenundachtzig|einhundertundsiebenundachtzig|einhundertachtundachtzig|einhundertundachtundachtzig|einhundertneunundachtzig|einhundertundneunundachtzig|einhundertneunzig|einhundertundneunzig|einhundertzweiundneunzig|einhundertundzweiundneunzig|einhundertdreiundneunzig|einhundertunddreiundneunzig|einhundertfünfundneunzig|einhundertundfünfundneunzig|einhundertsechsundneunzig|einhundertundsechsundneunzig|einhundertsiebenundneunzig|einhundertundsiebenundneunzig|einhundertvierundneunzig|einhundertundvierundneunzig|einhunderteinundneunzig|einhundertundeinundneunzig|einhundertachtzig|einhundertundachtzig|einhundertachtundneunzig|einhundertundachtundneunzig|einhundertneunundneunzig|einhundertundneunundneunzig|zweihundert|einhundert|hundert|siebzig|achtzig|neunzig)\s+(?=(?:h|std\.?|stunden?|min\.?|minuten?|sek\.?|sekunden?)\b)/gi, (_m, w: string) => `${deWords[w.toLowerCase()]} `],
        // R56: 'ninety seconds' / bare tens after minutes
        // ('eine Minute dreißig') dropped the duration.
        [/\b(thirty|forty|fifty|sixty|seventy|eighty|ninety)\s+(?=(?:hours?|minutes?|seconds?)\b)/gi, (_m, w: string) => `${({ thirty: '30', forty: '40', fifty: '50', sixty: '60', seventy: '70', eighty: '80', ninety: '90' } as Record<string, string>)[w.toLowerCase()]} `],
        [/(\d+\s+(?:minuten?|minute|min\.?))\s+(dreißig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig)$/i, (_m, head: string, w: string) => `${head} ${deWords[w.toLowerCase()]} Sekunden`],
        [/دقيقتان|دقيقتين/g, '2 دقيقة'], [/ساعتان|ساعتين/g, '2 ساعة'], [/(^|و\s*)ساعة(?=\s|$)/g, '$1 1 ساعة'],
        // R50: 'ساعتان'->'2 ساعة' was re-expanded to '2 1 ساعة'
        [/(^|و\s*)دقيقة(?=\s|$)/g, '$1 1 دقيقة'],
      ]).trim(); // R52: bare 'دقيقة'/'دقيقة واحدة'
      const parts = wordy.match(/^(?:(\d+(?:[.,]\d+)?)\s*(?:h|std\.?|stunden?|hours?|ساعة|ساعات))?\s*(?:(?:و|und|and)\s*)?(?:(\d+(?:[.,]\d+)?)\s*(?:m|min\.?|minuten?|minutes?|دقيقة|دقائق|دقايق))?\s*(?:(?:و|und|and)\s*)?(?:(\d+(?:[.,]\d+)?)\s*(?:s|sek\.?|sekunden?|seconds?|sec|ثانية|ثواني|ثوانٍ))?$/i); // R50: '1 min 30 sec'
      if (parts && (parts[1] || parts[2] || parts[3])) {
        const n = (x?: string) => Number((x || '0').replace(',', '.'));
        return n(parts[1]) * 3600 + n(parts[2]) * 60 + n(parts[3]);
      }
      // R52: same-unit compounds ('نصف ساعة و5 دقائق' -> '30 دقيقة
      // و5 دقائق') dropped — sum every unit pair when nothing but
      // و/spaces remains outside the pairs.
      const unitSecs: Record<string, number> = {
        h: 3600, std: 3600, stunde: 3600, stunden: 3600, hour: 3600,
        hours: 3600, 'ساعة': 3600, 'ساعات': 3600, m: 60, min: 60,
        minute: 60, minutes: 60, minuten: 60, 'دقيقة': 60, 'دقائق': 60, 'دقايق': 60,
        s: 1, sek: 1, sekunde: 1, sekunden: 1, sec: 1, second: 1,
        seconds: 1, 'ثانية': 1, 'ثواني': 1, 'ثوانٍ': 1,
      };
      const pairs = [...wordy.matchAll(/(\d+(?:[.,]\d+)?)\s*(h|std\.?|stunden?|hours?|ساعة|ساعات|m|min\.?|minuten?|minutes?|دقيقة|دقائق|دقايق|s|sek\.?|sekunden?|seconds?|sec|ثانية|ثواني|ثوانٍ)/gi)];
      if (pairs.length > 1
        && !wordy.replace(/(\d+(?:[.,]\d+)?)\s*(h|std\.?|stunden?|hours?|ساعة|ساعات|m|min\.?|minuten?|minutes?|دقيقة|دقائق|دقايق|s|sek\.?|sekunden?|seconds?|sec|ثانية|ثواني|ثوانٍ)/gi, '')
          .replace(/و/g, '').trim()) {
        return pairs.reduce((sum, p) =>
          sum + Number(p[1].replace(',', '.')) * (unitSecs[p[2].toLowerCase().replace(/\.$/, '')] ?? 0), 0);
      }
    }
    return resultNumber(rawDur);
  })();
  const teamScores = sanitizeTeamScores(result.teamScores);
  // R23 R17: padded id/setId/mode (' r1 '/' quiz ') split merge slots
  // and stats buckets from their unpadded twins; whitespace-only mode
  // survived as its own mode. Canonicalise all three.
  return {
    id: resultId(result.id),
    setId: resultId(result.setId),
    gameMode:
      typeof result.gameMode === 'string' && result.gameMode.trim()
        // R23 R28: 'word-ninja' split the best-by-mode bucket.
        // R30: camelCase 'wordNinja' split it too.
        ? (result.gameMode.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim()
            .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
            .toLowerCase().replace(/[\s-]+/g, '_') as LernstudioGameResult['gameMode'])
        : ('game' as LernstudioGameResult['gameMode']),
    score: maxScore !== undefined ? Math.min(rawScore, maxScore) : rawScore,
    ...(maxScore !== undefined ? { maxScore } : {}),
    accuracy,
    passed: resultFlag(result.passed) && accuracy >= 60,
    // Review23 R4: a far-future playedAt (clock skew / synced junk)
    // pinned itself as 'last played' forever and evicted real results
    // from the 200 cap in merge sort. Clamp to now.
    playedAt: Number.isFinite(playedNum)
      ? Math.min(Math.max(0, playedNum), Date.now())
      : 0,
    ...(Number.isFinite(durationNum) && durationNum >= 0
      ? { durationSeconds: durationNum }
      : {}),
    ...(typeof result.playerName === 'string' && result.playerName.trim()
      ? { playerName: result.playerName.normalize('NFC').trim().replace(/\s+/g, ' ') } : {}),
    ...(teamScores ? { teamScores } : {}),
    ...(typeof result.difficulty === 'string' && result.difficulty.trim()
      ? { difficulty: resultDifficulty(result.difficulty) as LernstudioGameResult['difficulty'] } : {})
  };
}

export async function loadLernstudioGameResults(): Promise<LernstudioGameResult[]> {
  try {
    const raw = await storage.getItem<LernstudioGameResult[]>(LERNSTUDIO_GAME_RESULTS_STORAGE_KEY);
    if (!Array.isArray(raw)) return [];
    // Team33 #2: stored entries obey the same invariants as recorded ones.
    return raw
      .map((r) => sanitizeLernstudioGameResult(r))
      .filter((r): r is LernstudioGameResult => r !== null);
  } catch {
    return [];
  }
}

// N9-S7: module-level write queue for recordLernstudioGameResult.
let recordWriteChain: Promise<unknown> = Promise.resolve();

export async function recordLernstudioGameResult(
  result: Omit<LernstudioGameResult, 'id' | 'playedAt'> & { id?: string; playedAt?: number }
): Promise<LernstudioGameResult[]> {
  // N9-S7: serialize writes through a promise chain. The old
  // load → prepend → slice → setItem read-modify-write let two
  // near-simultaneous completions read the same list, so the second write
  // dropped the first entry (and the P2P delta event never carried it).
  const run = recordWriteChain.then(() => recordLernstudioGameResultNow(result));
  // Keep the chain alive after a failure so one failed write cannot wedge
  // every later recording.
  recordWriteChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function recordLernstudioGameResultNow(
  result: Omit<LernstudioGameResult, 'id' | 'playedAt'> & { id?: string; playedAt?: number }
): Promise<LernstudioGameResult[]> {
  const existing = await loadLernstudioGameResults();
  // Team7: recording the same result id twice (retry/double callback)
  // stored two entries and double-counted attempts in the stats.
  if (resultId(result.id) && existing.some((r) => r.id === resultId(result.id))) return existing;
  // F2 + Team33 #2: the stored record must obey the games' own
  // invariants — a payload claiming passed:true below 60% accuracy (or
  // score above its declared max / NaN accuracy from a buggy game)
  // used to be stored verbatim and fed the stats/homework linkage as
  // a pass. Same sanitiser as load/merge/stats.
  const entry = sanitizeLernstudioGameResult({
    ...result,
    setId: resultId(result.setId) || 'unknown_set',
    id: resultId(result.id) || `ls_res_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    playedAt: Number.isFinite(resultNumber(result.playedAt)) && resultNumber(result.playedAt) > 0
      ? result.playedAt as number : Date.now()
  });
  if (!entry) return existing;
  const next = [entry, ...existing].slice(0, MAX_STORED_GAME_RESULTS);
  await storage.setItem(LERNSTUDIO_GAME_RESULTS_STORAGE_KEY, next);
  // S7 (sixth pass): AppContext listens for this and feeds the new list
  // into the P2P delta (getLocalData) + triggers a sync cycle, so game
  // history reaches the paired device instead of staying single-device.
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('gluck-lernstudio-game-results-updated', { detail: { results: next } })
    );
  }
  return next;
}

/**
 * S7 (sixth pass): append-only union merge for P2P sync. Game results are
 * immutable once recorded, so merging is a union by id — no last-write-wins
 * per field. Newest-first by playedAt, capped at 200 per device as before.
 */
export function mergeLernstudioGameResults(
  local: LernstudioGameResult[],
  incoming: LernstudioGameResult[]
): LernstudioGameResult[] {
  const byId = new Map<string, LernstudioGameResult>();
  // Team33 #2: sanitise BOTH sides — a synced/legacy entry must not
  // survive the union verbatim and get written back to storage.
  for (const raw of Array.isArray(local) ? local : []) {
    const r = sanitizeLernstudioGameResult(raw);
    if (r && !byId.has(r.id)) byId.set(r.id, r);
  }
  for (const raw of Array.isArray(incoming) ? incoming : []) {
    const r = sanitizeLernstudioGameResult(raw);
    if (r && !byId.has(r.id)) byId.set(r.id, r);
  }
  return Array.from(byId.values())
    .sort((a, b) => (Number(b.playedAt) || 0) - (Number(a.playedAt) || 0))
    .slice(0, MAX_STORED_GAME_RESULTS);
}

export function buildSetGameStatsMap(
  results: LernstudioGameResult[]
): Map<string, LernstudioSetGameStats> {
  const map = new Map<string, LernstudioSetGameStats>();
  for (const raw of Array.isArray(results) ? results : []) {
    // Team33 #2/#3: stats read through the same sanitiser (score capped
    // at maxScore, accuracy floored/clamped, NaN -> 0) so a poisoned
    // synced entry can never inflate best/last. F2: Math.max(NaN, x)
    // is NaN, so this must happen before any max().
    const r = sanitizeLernstudioGameResult(raw);
    if (!r || !r.setId) continue;
    const mode = r.gameMode || 'unknown';
    const prev = map.get(r.setId);
    if (!prev) {
      const bestByMode: Record<string, number> = {};
      setOwnScore(bestByMode, mode, r.score);
      map.set(r.setId, {
        attempts: 1,
        bestScore: r.score,
        lastScore: r.score,
        lastAccuracy: r.accuracy,
        lastPlayedAt: r.playedAt,
        lastMode: mode,
        bestByMode
      });
    } else {
      prev.attempts += 1;
      const prevBest = Object.prototype.hasOwnProperty.call(prev.bestByMode, mode)
        ? prev.bestByMode[mode]
        : r.score;
      setOwnScore(prev.bestByMode, mode, Math.max(prevBest, r.score));
      if (r.playedAt >= prev.lastPlayedAt) {
        prev.lastScore = r.score;
        prev.lastAccuracy = r.accuracy;
        prev.lastPlayedAt = r.playedAt;
        prev.lastMode = mode;
      }
    }
  }
  // N9-S6: the headline best is the best of the LAST-PLAYED mode only, so
  // scores from different modes (and different scales) are never compared
  // against each other. A WordNinja 320 no longer overwrites a quiz best
  // of 10 — each mode keeps its own best in `bestByMode`.
  for (const stats of map.values()) {
    stats.bestScore = stats.bestByMode[stats.lastMode] ?? stats.bestScore;
  }
  return map;
}
