/**
 * Utility functions for student Arabic-to-English name transliteration and Two-Part Name formatting.
 * Useful for automated certificate name generation, internal student records, and English contacts.
 */

const COMMON_ARABIC_NAME_MAP: Record<string, string> = {
  'محمد': 'Mohamed',
  'محمود': 'Mahmoud',
  'أحمد': 'Ahmed',
  'احمد': 'Ahmed',
  'علي': 'Ali',
  'إبراهيم': 'Ibrahim',
  'ابراهيم': 'Ibrahim',
  'عمر': 'Omar',
  'عمرو': 'Amr',
  'يوسف': 'Youssef',
  'خالد': 'Khaled',
  'كريم': 'Karim',
  'طارق': 'Tarek',
  'يحيى': 'Yahia',
  'مصطفى': 'Mostafa',
  'حسن': 'Hassan',
  'حسين': 'Hussein',
  'سيف': 'Saif',
  'مالك': 'Malek',
  'آدم': 'Adam',
  'ادم': 'Adam',
  'حمزة': 'Hamza',
  'اسامة': 'Osama',
  'أسامة': 'Osama',
  'زياد': 'Ziad',
  'ياسين': 'Yassin',
  'أنس': 'Anas',
  'انس': 'Anas',
  'بلال': 'Belal',
  'معاذ': 'Moaaz',
  'مروان': 'Marwan',
  'عبدالرحمن': 'Abdelrahman',
  'عبد الرحمن': 'Abdelrahman',
  'عبدالله': 'Abdallah',
  'عبد الله': 'Abdallah',
  'عبدالعزيز': 'Abdelaziz',
  'مريم': 'Mariam',
  'نور': 'Nour',
  'سارة': 'Sara',
  'ساره': 'Sara',
  'فريدة': 'Farida',
  'ملك': 'Malak',
  'حبيبة': 'Habiba',
  'جنى': 'Jana',
  'سلمى': 'Salma',
  'ليلى': 'Laila',
  'شهد': 'Shahd',
  'روان': 'Rowan',
  'رنا': 'Rana',
  'ندى': 'Nada',
  'منى': 'Mona',
  'نهى': 'Noha',
  'هند': 'Hend',
  'يارا': 'Yara',
  'تسنيم': 'Tasneem',
  'جودي': 'Joudy',
  'كنزي': 'Kenzy',
  'نادين': 'Nadine',
  'كارما': 'Karma',
  'ريتال': 'Rital',
  'سما': 'Sama',
  'فاطمة': 'Fatma',
  'فاطمه': 'Fatma',
  'عائشة': 'Aisha',
  'خديجة': 'Khadija',
  'هاجر': 'Hagar',
  'إسراء': 'Esraa',
  'اسراء': 'Esraa',
  'شيماء': 'Shaimaa',
  'دعاء': 'Doaa',
  'وفاء': 'Wafaa',
  'ولاء': 'Walaa',
  'حنين': 'Haneen',
  'ريماس': 'Remas',
  // Group-name Englishization (2026-12-21): common student names that the
  // letter-by-letter fallback mangled (كندا -> Knda, حسام -> Hsam, ...).
  // NOTE: 'جودي' intentionally stays 'Joudy' here — certificates keep the
  // established spelling; only group names override it to 'Judy' below.
  'حسام': 'Hossam',
  'عبد العزيز': 'Abdelaziz',
  'كندا': 'Kinda',
  'جوليا': 'Julia',
  'لارا': 'Lara',
  'مليكة': 'Malika',
  'ماليكا': 'Malika',
  'آسر': 'Asser',
  'اسر': 'Asser',
  'ياسمين': 'Yasmin',
  'ليان': 'Layan',
  'بانا': 'Bana',
  'أروى': 'Arwa',
  'اروى': 'Arwa',
  'لجين': 'Lojain',
  'فيروز': 'Fairoz',
  'تالين': 'Taleen',
  'تالا': 'Tala',
  'تيم': 'Tim',
  'تاليا': 'Talia',
  'بسملة': 'Basmala',
  'زينة': 'Zeina',
  'ريم': 'Reem',
  'هانا': 'Hannah',
  'ليندا': 'Linda',
  'سيلا': 'Sila',
  'فؤاد': 'Fouad',
  'عثمان': 'Osman',
  'إسلام': 'Islam',
  'اسلام': 'Islam',
  'سيد': 'Sayed',
  'السيد': 'El-Sayed',
  'الشريف': 'El-Sherif',
  'النجار': 'El-Naggar',
  'عادل': 'Adel',
  'سامي': 'Samy',
  'هاني': 'Hany',
  'رامي': 'Ramy',
  'شريف': 'Sherif',
  'نادر': 'Nader',
  'باسم': 'Basem',
  'تامر': 'Tamer',
  'عماد': 'Emad',
  'جهاد': 'Gehad',
  'فارس': 'Fares',
  'سليم': 'Selim',
  'نبيل': 'Nabil',
  'يمنى': 'Yomna',
  // و-initial names, so the group converter's attached-و ("und") split
  // never eats a real name (وليد is Waleed, not "und Leed").
  'وليد': 'Waleed',
  'وائل': 'Wael',
  'وسام': 'Wessam',
  'وسيم': 'Waseem',
  'وحيد': 'Wahid',
  'وجيه': 'Wagih',
  'وداد': 'Wedad',
  'وردة': 'Warda',
  'ورد': 'Ward',
  'وعد': 'Waad',
  'وصال': 'Wesal'
};

const ARABIC_CHAR_MAP: Record<string, string> = {
  'ا': 'a', 'أ': 'a', 'إ': 'e', 'آ': 'aa', 'ء': '', 'ئ': 'e', 'ؤ': 'o',
  'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'g', 'ح': 'h', 'خ': 'kh',
  'د': 'd', 'ذ': 'th', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh',
  'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh',
  'ف': 'f', 'ق': 'k', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n',
  'ه': 'h', 'ة': 'a', 'و': 'w', 'ي': 'y', 'ى': 'a'
};

/**
 * Formats any student name (Arabic or English) as a clean two-part name (الاسم الثنائي).
 * Handles compound prefixes like "عبد الرحمن" or "Abdel Rahman".
 */
export function ensureTwoPartName(fullName: string): string {
  if (!fullName || !fullName.trim()) return '';
  const trimmed = fullName.trim();

  // If the name is in Latin/English characters
  if (/^[a-zA-Z\s'-]+$/.test(trimmed)) {
    const parts = trimmed.split(/\s+/).filter(Boolean);
    if (parts.length <= 2) {
      return parts.map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(' ');
    }

    const firstLower = parts[0].toLowerCase();
    const compoundPrefixes = ['abdel', 'abdul', 'abd', 'el', 'al'];

    if (compoundPrefixes.includes(firstLower) && parts.length >= 3) {
      const compoundFirst = `${parts[0]}${parts[1].toLowerCase()}`;
      const formattedFirst = compoundFirst.charAt(0).toUpperCase() + compoundFirst.slice(1);
      const secondPart = parts[2].charAt(0).toUpperCase() + parts[2].slice(1).toLowerCase();
      return `${formattedFirst} ${secondPart}`;
    }

    const p1 = parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase();
    const p2 = parts[1].charAt(0).toUpperCase() + parts[1].slice(1).toLowerCase();
    return `${p1} ${p2}`;
  }

  // If the name is in Arabic characters
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length <= 2) {
    return words.join(' ');
  }

  // Handle Arabic compound prefix "عبد" or "أبو" or "أم" or "آل"
  const firstWord = words[0];
  if ((firstWord === 'عبد' || firstWord === 'أبو' || firstWord === 'أم' || firstWord === 'آل') && words.length >= 3) {
    const compoundFirstName = `${words[0]} ${words[1]}`;
    const secondName = words[2];
    return `${compoundFirstName} ${secondName}`;
  }

  return `${words[0]} ${words[1]}`;
}

export function transliterateArabicWord(word: string): string {
  const clean = word.trim();
  if (!clean) return '';
  if (COMMON_ARABIC_NAME_MAP[clean]) {
    return COMMON_ARABIC_NAME_MAP[clean];
  }

  // Fallback transliteration
  let result = '';
  for (let i = 0; i < clean.length; i++) {
    const char = clean[i];
    if (ARABIC_CHAR_MAP[char] !== undefined) {
      result += ARABIC_CHAR_MAP[char];
    } else if (/[a-zA-Z0-9]/.test(char)) {
      result += char;
    }
  }

  if (!result) return clean;
  return result.charAt(0).toUpperCase() + result.slice(1).toLowerCase();
}

export function transliterateArabicNameToEnglish(fullName: string): string {
  if (!fullName || !fullName.trim()) return '';
  const twoPart = ensureTwoPartName(fullName.trim());

  // If already in English/Latin
  if (/^[a-zA-Z\s.-]+$/.test(twoPart)) {
    return ensureTwoPartName(twoPart);
  }

  const words = twoPart.split(/\s+/);
  // S8-149: two-word map keys ('عبد الرحمن' -> Abdelrahman) must be checked
  // before splitting word-by-word, which produced 'Abdalrhmn'.
  const parts: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const pair = i + 1 < words.length ? `${words[i]} ${words[i + 1]}` : '';
    if (pair && COMMON_ARABIC_NAME_MAP[pair]) {
      parts.push(COMMON_ARABIC_NAME_MAP[pair]);
      i++;
    } else {
      parts.push(transliterateArabicWord(words[i]));
    }
  }
  const englishTrans = parts.filter(Boolean).join(' ');

  return ensureTwoPartName(englishTrans);
}

/* ------------------------------------------------------------------ */
/* Group names in English (2026-12-21)                                 */
/*                                                                     */
/* Group names must read in Latin letters ("Judy Hossam El-Din",      */
/* "Kinda und Judy", "Grade 5 ... (Kopie)"). Unlike certificate       */
/* names there is NO two-part truncation here: every token and every  */
/* separator (commas, hyphens, parentheses, Latin words, digits) is   */
/* preserved, only Arabic words/phrases are replaced.                 */
/* ------------------------------------------------------------------ */

// Arabic letters only — Arabic-Indic digits and Arabic punctuation
// (، ؟) alone do not make a name "Arabic".
const ARABIC_LETTER_RE = /[\u0621-\u064A\u066E-\u06D3\u06FA-\u06FC\u06FF\uFB50-\uFDCF\uFDF0-\uFFFD\uFE70-\uFEFC]/;

export function hasArabicText(s?: string | null): boolean {
  return typeof s === 'string' && ARABIC_LETTER_RE.test(s);
}

type GroupNameStudent = { name?: string; nameAr?: string; certificateName?: string; nameEn?: string };

/** Group-only word overrides/keywords. 'جودي' -> 'Judy' here only; the
 * certificate map above keeps 'Joudy', so student certificate names are
 * never changed by group conversion. */
const GROUP_WORD_MAP: Record<string, string> = {
  'جودي': 'Judy',
  'الدين': 'El-Din',
  'و': 'und',
  'مجموعة': 'Group',
  'مجموعه': 'Group',
  'المجموعة': 'Group',
  'جروب': 'Group',
  'الجروب': 'Group',
  'الصف': 'Grade',
  'برايفت': 'Private',
  'برايفيت': 'Private',
  'خاص': 'Private',
  'الخاص': 'Private',
  'أونلاين': 'Online',
  'اونلاين': 'Online',
  'الأونلاين': 'Online',
  'أوفلاين': 'Offline',
  'اوفلاين': 'Offline',
  'حضوري': 'Offline',
  'الحضوري': 'Offline',
  // Team11 2026-12-21: grade ordinals + lesson keywords the letter
  // fallback mangled (الصف الخامس -> "Grade Alkhams", حصص -> "Hss").
  'الأول': '1', 'الاول': '1', 'أول': '1', 'اول': '1',
  'الثاني': '2', 'ثاني': '2',
  'الثالث': '3', 'ثالث': '3',
  'الرابع': '4', 'رابع': '4',
  'الخامس': '5', 'خامس': '5',
  'السادس': '6', 'سادس': '6',
  'السابع': '7', 'سابع': '7',
  'الثامن': '8', 'ثامن': '8',
  'التاسع': '9', 'تاسع': '9',
  'العاشر': '10', 'عاشر': '10',
  'حصص': 'Lessons',
  'حصة': 'Lesson',
  'حصه': 'Lesson',
  'دروس': 'Lessons',
  'درس': 'Lesson',
  'كورس': 'Course',
  'الكورس': 'Course',
  // R2-B 2026-12-21: weekday/stage words in group names fell to
  // letter transliteration (حصة السبت -> "Lesson Alsbt",
  // الصف الثالث الإعدادي -> "Grade 3 Aleadady").
  'السبت': 'Saturday', 'سبت': 'Saturday',
  'الأحد': 'Sunday', 'الاحد': 'Sunday', 'أحد': 'Sunday', 'احد': 'Sunday',
  'الإثنين': 'Monday', 'الاثنين': 'Monday', 'الاتنين': 'Monday', 'الأتنين': 'Monday',
  'الثلاثاء': 'Tuesday', 'ثلاثاء': 'Tuesday',
  'الأربعاء': 'Wednesday', 'الاربعاء': 'Wednesday', 'أربعاء': 'Wednesday',
  'الخميس': 'Thursday', 'خميس': 'Thursday',
  'الجمعة': 'Friday', 'الجمعه': 'Friday', 'جمعة': 'Friday',
  'يوم': 'Day',
  'ابتدائي': 'Primary', 'الإبتدائي': 'Primary', 'الابتدائي': 'Primary',
  'إعدادي': 'Prep', 'الإعدادي': 'Prep', 'الاعدادي': 'Prep', 'اعدادي': 'Prep',
  'ثانوي': 'Secondary', 'الثانوي': 'Secondary',
  'أولى': '1', 'اولى': '1', 'الأولى': '1',
  'ثانية': '2', 'تانية': '2', 'الثانية': '2',
  'ثالثة': '3', 'الثالثة': '3',
  'رابعة': '4', 'الرابعة': '4',
  'خامسة': '5', 'الخامسة': '5',
  'سادسة': '6', 'السادسة': '6',
  // Team2 2026-12-22: everyday group-name words the letter fallback
  // mangled (مجموعة بنات -> "Group Bnat", حصة مراجعة -> "Lesson Mragaa").
  'مراجعة': 'Revision', 'المراجعة': 'Revision',
  'بنات': 'Girls', 'البنات': 'Girls',
  'أولاد': 'Boys', 'الأولاد': 'Boys', 'اولاد': 'Boys',
  'مساء': 'Evening', 'مساءً': 'Evening', 'المساء': 'Evening',
  'صباح': 'Morning', 'صباحاً': 'Morning', 'الصباح': 'Morning',
  'مدرسة': 'School', 'المدرسة': 'School'
};

/** Built-in multi-word phrases, longest first at match time. The exact
 * 'جودي حسام الدين' -> 'Judy Hossam El-Din' holds even with no student
 * record; a known student's own Latin name wins on an equal-length match. */
const GROUP_PHRASE_MAP: Record<string, string> = {
  'جودي حسام الدين': 'Judy Hossam El-Din',
  'حسام الدين': 'Hossam El-Din',
  'أون لاين': 'Online',
  'اون لاين': 'Online',
  'أوف لاين': 'Offline',
  'اوف لاين': 'Offline',
  'الحادي عشر': '11',
  'الثاني عشر': '12'
};

interface GroupPhraseMapping {
  phrase: string;
  target: string;
  pattern: RegExp; // sticky, anchored via lastIndex
  words: number;
  fromStudent: boolean;
}

const ARABIC_BOUNDARY = '[\\u0621-\\u064A\\u066E-\\u06D3\\u06FA-\\u06FC\\u06FF]';
const ARABIC_MARKS = '[\\u064B-\\u0652\\u0670\\u0640]*'; // tashkeel / tatweel

/** Pattern for an Arabic phrase tolerant of hamza/ة/ى spelling variants
 * and optional diacritics, words separated by any whitespace run, and
 * never matching into a longer Arabic word. */
function arabicPhrasePattern(phrase: string): RegExp {
  const charClass = (ch: string): string => {
    if ('اأإآٱ'.includes(ch)) return '[اأإآٱ]';
    if ('ةه'.includes(ch)) return '[ةه]';
    if ('ىيئ'.includes(ch)) return '[ىيئ]';
    if ('ؤو'.includes(ch)) return '[ؤو]';
    return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  };
  const body = phrase.trim().split(/\s+/)
    .map(word => [...word].map(ch => charClass(ch) + ARABIC_MARKS).join(''))
    .join('\\s+');
  return new RegExp(`${body}(?!${ARABIC_BOUNDARY})`, 'y');
}

function isLatinName(value?: string): value is string {
  return typeof value === 'string' && /\p{L}/u.test(value) && !hasArabicText(value);
}

/** Known-student mappings (Arabic name/nameAr -> certificateName, else
 * nameEn, when Latin) merged with the built-in phrases, sorted so the
 * longest match wins and a student mapping beats a built-in of the
 * same length. Pure: students are only read, never mutated. */
function buildGroupPhraseMappings(students?: GroupNameStudent[]): GroupPhraseMapping[] {
  const mappings: GroupPhraseMapping[] = [];
  const seenStudentPhrases = new Set<string>();
  for (const student of students || []) {
    if (!student) continue;
    const target = isLatinName(student.certificateName)
      ? student.certificateName.trim()
      : isLatinName(student.nameEn)
        ? student.nameEn.trim()
        : '';
    if (!target) continue;
    for (const arabic of [student.name, student.nameAr]) {
      const phrase = typeof arabic === 'string' ? arabic.trim().replace(/\s+/g, ' ') : '';
      if (!phrase || !hasArabicText(phrase) || seenStudentPhrases.has(phrase)) continue;
      seenStudentPhrases.add(phrase);
      mappings.push({
        phrase, target, pattern: arabicPhrasePattern(phrase),
        words: phrase.split(' ').length, fromStudent: true
      });
    }
  }
  const phrases: Record<string, string> = { ...GROUP_PHRASE_MAP };
  // Multi-word entries of the common name map (عبد الرحمن, عبد الله, ...).
  for (const [phrase, target] of Object.entries(COMMON_ARABIC_NAME_MAP)) {
    if (phrase.includes(' ') && !(phrase in phrases)) phrases[phrase] = target;
  }
  for (const [phrase, target] of Object.entries(phrases)) {
    mappings.push({
      phrase, target, pattern: arabicPhrasePattern(phrase),
      words: phrase.split(' ').length, fromStudent: false
    });
  }
  return mappings.sort((a, b) =>
    b.words - a.words ||
    b.phrase.length - a.phrase.length ||
    Number(b.fromStudent) - Number(a.fromStudent));
}

const ARABIC_WORD_RE = /[\u0621-\u064A\u066E-\u06D3\u06FA-\u06FC\u06FF\u064B-\u0652\u0670]+/y;

function convertArabicGroupName(name: string, mappings: GroupPhraseMapping[]): string {
  let out = '';
  let i = 0;
  while (i < name.length) {
    const ch = name[i];
    // Arabic-Indic / Persian digits become ASCII digits (الصف ٥ -> Grade 5).
    const code = ch.charCodeAt(0);
    if (code >= 0x0660 && code <= 0x0669) { out += String(code - 0x0660); i++; continue; }
    if (code >= 0x06F0 && code <= 0x06F9) { out += String(code - 0x06F0); i++; continue; }
    if (!ARABIC_LETTER_RE.test(ch)) { out += ch; i++; continue; }

    // Longest known phrase first (student name, جودي حسام الدين, ...).
    let matched = false;
    for (const mapping of mappings) {
      mapping.pattern.lastIndex = i;
      const m = mapping.pattern.exec(name);
      if (m) { out += mapping.target; i += m[0].length; matched = true; break; }
    }
    if (matched) continue;

    ARABIC_WORD_RE.lastIndex = i;
    const wordMatch = ARABIC_WORD_RE.exec(name);
    if (!wordMatch) { out += ch; i++; continue; }
    const rawWord = wordMatch[0];
    const word = rawWord.replace(/[\u064B-\u0652\u0670\u0640]/g, '');

    const mapped = GROUP_WORD_MAP[word] || COMMON_ARABIC_NAME_MAP[word];
    if (mapped) { out += mapped; i += rawWord.length; continue; }

    // Attached conjunction: وجودي / وكارما -> "und Judy" / "und Karma".
    // Real و-initial names are in the common map above and never split;
    // a remainder that starts a known phrase is handled by re-scanning.
    if (word.startsWith('و') && word.length >= 3) {
      out += 'und ';
      i += 1; // consume only the و; the rest converts normally
      continue;
    }

    out += transliterateArabicWord(word);
    i += rawWord.length;
  }
  return out.trim();
}

/**
 * English (Latin) form of a group name. Names without Arabic are
 * returned trimmed and otherwise untouched ("Grade 5, Karma und Judy
 * (Kopie)" stays exactly that). Arabic names keep every token and
 * separator; known students use their certificateName/nameEn.
 */
export function toEnglishGroupName(
  name: string,
  students?: Array<{ name?: string; nameAr?: string; certificateName?: string; nameEn?: string }>
): string {
  if (!name || !name.trim()) return '';
  const trimmed = name.trim();
  if (!hasArabicText(trimmed)) return trimmed;
  return convertArabicGroupName(trimmed, buildGroupPhraseMappings(students));
}

/**
 * Converts every Arabic group name to English in place in the list
 * order — groups are never merged, dropped or reordered, and ids and
 * all other fields are preserved. Pure: inputs are not mutated;
 * unchanged groups keep their object identity.
 *
 * Collision guard: if a conversion would land on the name of a
 * distinct live group, it gets a " (2)", " (3)", ... suffix (first
 * free number). Live English names are reserved up front, so an
 * Arabic group earlier in the list still suffixes against an English
 * group later in the list. Pre-existing identical English duplicates
 * are left exactly as they are — only conversions suffix.
 *
 * Deleted/archived groups (deleted, or status 'archived'/'deleted')
 * are converted too, so a restore shows the English name, but they
 * neither reserve a name nor receive a suffix: a deleted group never
 * forces a live group to " (2)", and a deleted conversion colliding
 * with a live name stays unsuffixed (it is invisible until restored,
 * when the guard can run again).
 */
export function englishizeGroupNames<T extends { id: string; name: string; deleted?: boolean; status?: string }>(
  groups: T[],
  students?: Array<{ name?: string; nameAr?: string; certificateName?: string; nameEn?: string }>
): { groups: T[]; changes: Array<{ id: string; from: string; to: string }> } {
  const list = groups || [];
  const mappings = buildGroupPhraseMappings(students);
  // R37: deleted:'نعم'/مؤرشف reserved a live name; deleted:'false' freed it.
  const flag37 = (v: unknown): boolean => v === true || v === 1
    || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
  const stamp37 = (v: unknown): boolean => (typeof v === 'number' && Number.isFinite(v) && v > 0)
    || (typeof v === 'string' && v.trim() !== '' && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
  const gone37 = (x: any): boolean => !!x && (flag37(x.deleted) || flag37(x.isDeleted)
    || flag37(x.archived) || flag37(x.isArchived) || stamp37(x.deletedAt) || stamp37(x.archivedAt)
    || ['deleted', 'archived', 'محذوف', 'محذوفه', 'مؤرشف', 'مؤرشفه'].includes(typeof x.status === 'string' ? x.status.trim().toLowerCase() : ''));
  const isInactive = (g: T) => gone37(g); // R37
  const nameKey = (n: string) => normalizeSearchText(n).replace(/\s+/g, ' ').trim();

  const taken = new Set<string>();
  for (const g of list) {
    if (g && !isInactive(g) && !hasArabicText(g.name)) taken.add(nameKey(g.name));
  }

  const changes: Array<{ id: string; from: string; to: string }> = [];
  const outGroups = list.map(g => {
    if (!g || !hasArabicText(g.name)) return g;
    const converted = convertArabicGroupName(g.name.trim(), mappings);
    if (!converted || converted === g.name) return g;
    let finalName = converted;
    if (!isInactive(g)) {
      if (taken.has(nameKey(finalName))) {
        let n = 2;
        while (taken.has(nameKey(`${converted} (${n})`))) n++;
        finalName = `${converted} (${n})`;
      }
      taken.add(nameKey(finalName));
    }
    changes.push({ id: g.id, from: g.name, to: finalName });
    return { ...g, name: finalName };
  });

  return { groups: outGroups, changes };
}

/**
 * Normalizes text for forgiving search in Arabic, German, and English.
 * Normalizes Arabic letters (أ/إ/آ/ٱ -> ا, ة -> ه, ى -> ي, ؤ -> و, ئ -> ي,
 * removes diacritics/tashkeel), folds German/Latin diacritics (schön ->
 * schon, ß -> ss; review 14 #63), converts Eastern Arabic digits (٠-٩)
 * and Persian digits (۰-۹) to standard ASCII (0-9), and lowercases.
 */
// Perf 2026-12-22: search filters re-normalize every name/word per
// keystroke; cache by raw string (bounded, cleared whole).
const normalizeSearchTextCache = new Map<string, string>();
export function normalizeSearchText(text?: string | null): string {
  if (!text) return '';
  const hit = normalizeSearchTextCache.get(text);
  if (hit !== undefined) return hit;
  const out = text
    .toString()
    .trim()
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[٠۰]/g, '0')
    .replace(/[١۱]/g, '1')
    .replace(/[٢۲]/g, '2')
    .replace(/[٣۳]/g, '3')
    .replace(/[٤۴]/g, '4')
    .replace(/[٥۵]/g, '5')
    .replace(/[٦۶]/g, '6')
    .replace(/[٧۷]/g, '7')
    .replace(/[٨۸]/g, '8')
    .replace(/[٩۹]/g, '9')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ة]/g, 'ه')
    .replace(/[ى]/g, 'ي')
    .replace(/[ؤ]/g, 'و')
    .replace(/[ئ]/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '');
  if (normalizeSearchTextCache.size >= 4096) normalizeSearchTextCache.clear();
  normalizeSearchTextCache.set(text, out);
  return out;
}

/** Fix165-L: digit-only phone key with EG prefix equivalence
 * (+20 / 0020 / leading 0 all fold to the national number). */
export function normalizePhoneSearchDigits(text?: string | null): string {
  let d = normalizeSearchText(text).replace(/\D/g, '');
  if (d.startsWith('0020')) d = d.slice(4);
  else if (d.startsWith('20') && d.length > 10) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  return d;
}

/** Fix165-L: every query word must match some field (order-free,
 * name+grade works); phone-like words also match digit-only forms. */
export function matchesSearchTokens(fields: Array<string | null | undefined>, query?: string | null): boolean {
  const words = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const safeFields = Array.isArray(fields) ? fields : [];
  const hay = safeFields.map(f => normalizeSearchText(f));
  const phoneHay = safeFields.map(f => normalizePhoneSearchDigits(f)).filter(Boolean);
  return words.every(w => {
    if (hay.some(h => h.includes(w))) return true;
    const digits = normalizePhoneSearchDigits(w);
    return digits.length >= 3 && /^\+?[\d\s-]+$/.test(w) && phoneHay.some(h => h.includes(digits));
  });
}

export function normalizeStudentNameForUniqueness(name?: string | null): string {
  return normalizeSearchText(name).replace(/\s+/g, ' ').trim();
}

export function findDuplicateStudentByName<T extends { id: string; name?: string; deleted?: boolean; status?: string }>(
  students: T[],
  candidateName: string,
  excludeStudentId?: string
): T | undefined {
  const normalizedTarget = normalizeStudentNameForUniqueness(candidateName);
  if (!normalizedTarget) return undefined;
  return (students || []).find(
    s =>
      s &&
      // R37: live deleted:'false' hid a duplicate; مؤرشف/archived:'نعم' blocked a new student.
      !((s as any).deleted === true || (s as any).deleted === 1
        || (typeof (s as any).deleted === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes((s as any).deleted.trim().toLowerCase()))
        || (s as any).isDeleted === true || (s as any).archived === true || (s as any).isArchived === true
        || (typeof (s as any).archived === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes((s as any).archived.trim().toLowerCase()))
        || (typeof (s as any).isDeleted === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes((s as any).isDeleted.trim().toLowerCase()))
        || (typeof (s as any).deletedAt === 'string' && (s as any).deletedAt.trim() !== '' && !['0', 'false', 'null', 'no', 'لا'].includes((s as any).deletedAt.trim().toLowerCase()))
        || (typeof (s as any).archivedAt === 'string' && (s as any).archivedAt.trim() !== '' && !['0', 'false', 'null', 'no', 'لا'].includes((s as any).archivedAt.trim().toLowerCase()))
        || ['archived', 'deleted', 'مؤرشف', 'مؤرشفه', 'محذوف', 'محذوفه'].includes(typeof s.status === 'string' ? s.status.trim().toLowerCase() : '')) &&
      s.id !== excludeStudentId &&
      normalizeStudentNameForUniqueness(s.name) === normalizedTarget
  );
}
