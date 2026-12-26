/**
 * Smart Contacts Standardization & Phone Normalization Engine for Glück
 * Implements strict rules for standardizing student parent contacts:
 * - Format: "{Student English Name}'s Mom - Klasse {Class Number} - Sat 10:00"
 * - Sibling consolidation: "Ahmed & Mariam's Mom - Klasse 2 & 4 - Sat 10:00 & Wed 20:00"
 * - English possessives: 's or ' for names ending in s, x, z (e.g., "Lukas' Mom - Klasse 5")
 * - Strictly uses "Klasse", never "Grade"
 * - Egyptian phone normalization (+20, 0020, 01x local mobile numbers)
 */

import { Student, GradeLevel, Group } from '../types';
import { normalizeDigits, isWhatsAppUsername } from './phoneUtils';

export interface StandardizedContactProposal {
  standardizedName: string;
  shortDisplayName?: string;
  suggestedNote?: string;
  students: Student[];
  phoneKey: string;
  formattedPhone: string;
  isSiblingConsolidation: boolean;
  hasAmbiguity: boolean;
  ambiguityReasons: string[];
  isNameTooLong: boolean;
}

export interface ContactAuditItem {
  id: string; // Contact ID or Raw Contact ID (unique per matched number)
  /** Real device contact id when `id` carries a per-number suffix
   *  (one contact holding numbers for several families). */
  contactId?: string;
  rawContactId?: string;
  currentName: string;
  proposedName: string;
  suggestedNote?: string;
  phone: string;
  normalizedPhone: string;
  accountType?: string;
  accountName?: string;
  isGoogleAccount: boolean;
  isReadOnly: boolean;
  status: 
    | 'NEEDS_UPDATE' 
    | 'ALREADY_STANDARDIZED' 
    | 'DUPLICATE_ON_PHONE' 
    | 'NOT_IN_CONTACTS' 
    | 'AMBIGUOUS' 
    | 'MISSING_ENGLISH_NAME'
    | 'INVALID_PHONE';
  statusLabelAr: string;
  statusLabelDe: string;
  statusDescriptionAr: string;
  students: Student[];
  selectedForUpdate: boolean;
}

/**
 * Normalizes an Egyptian phone number into a canonical format (+201xxxxxxxxx).
 * Handles:
 * - Eastern Arabic numerals (٠-٩) -> ASCII (0-9)
 * - Leading +20, 0020, 20
 * - Local mobile prefix (010, 011, 012, 015)
 * - Strips whitespace, dashes, dots, brackets
 */
export function normalizeEgyptianPhone(phone?: string | null): string {
  if (!phone) return '';
  const digitsOnly = normalizeDigits(phone).trim().replace(/[^\d+]/g, '');
  if (!digitsOnly) return '';

  let cleaned = digitsOnly;
  if (cleaned.startsWith('+')) {
    cleaned = cleaned.substring(1);
  }
  if (cleaned.startsWith('00')) {
    cleaned = cleaned.substring(2);
  }

  // If starts with 2001 (e.g. +20 011...) -> strip redundant 0
  if (/^2001[0125]/.test(cleaned)) {
    cleaned = '20' + cleaned.substring(3);
  }

  // If local Egyptian mobile starting with 01x (11 digits)
  if (/^01[0125]\d{8}$/.test(cleaned)) {
    return '+20' + cleaned.substring(1);
  }

  // If starts with 201x (12 digits, country code without +)
  if (/^201[0125]\d{8}$/.test(cleaned)) {
    return '+' + cleaned;
  }

  // Fallback for numbers already starting with +20 or international format
  if (digitsOnly.startsWith('+')) {
    return '+' + cleaned;
  }

  // If 10 digits starting with 10, 11, 12, 15 (Egyptian mobile without leading zero)
  if (/^1[0125]\d{8}$/.test(cleaned)) {
    return '+20' + cleaned;
  }

  return '+' + cleaned;
}

/**
 * Review21: is this a real dialable mobile number, or garbage that
 * normalizeEgyptianPhone would dress up with a '+' ("123" -> "+123",
 * "01312345678" -> "+01312345678")? Egyptian numbers must be a real
 * mobile prefix (010/011/012/015); other countries must carry an
 * explicit +/00 country code. A bare digit string is never assumed
 * to already include a country code — phones are never invented.
 */
export function isPlausiblePhoneNumber(phone?: string | null): boolean {
  if (!phone || isWhatsAppUsername(phone)) return false;
  const raw = normalizeDigits(phone).trim();
  if (!/^[+\d][\d\s().-]*$/.test(raw)) return false;
  const normalized = normalizeEgyptianPhone(raw);
  if (/^\+201[0125]\d{8}$/.test(normalized)) return true;
  if (normalized.startsWith('+20')) return false; // Egyptian but not a mobile
  // Explicit international (raw + or 00 prefix), 10-15 digits, no leading 0.
  if ((raw.startsWith('+') || raw.startsWith('00')) && /^\+[1-9]\d{9,14}$/.test(normalized)) return true;
  return false;
}

/**
 * Generates an indexable match key for a phone number.
 * Extracts the core Egyptian 10-digit number (e.g., 1012345678)
 * allowing 01012345678, +201012345678, and 00201012345678 to match seamlessly.
 */
export function getPhoneMatchKey(phone?: string | null): string {
  if (!phone) return '';
  if (isWhatsAppUsername(phone)) {
    return phone.toLowerCase().replace(/[@\s]/g, '');
  }

  const normalized = normalizeEgyptianPhone(phone);
  const digits = normalized.replace(/\D/g, '');

  // If Egyptian mobile (201x followed by 8 digits = 12 digits total)
  if (digits.length === 12 && digits.startsWith('201')) {
    return digits.substring(2); // returns "10xxxxxxxx" (10 digits)
  }

  // If 11 digits starting with 01
  if (digits.length === 11 && digits.startsWith('01')) {
    return digits.substring(1); // returns "10xxxxxxxx" (10 digits)
  }

  // S8-152: outside the Egyptian-mobile shapes above, the FULL
  // international number is the key. The old last-9 fallback merged
  // different parents (different country codes, same last 9 digits)
  // into one sibling/contact match.
  return digits;
}

/**
 * Extracts student's actual English name stored in Glück.
 * Priority:
 * 1. student.certificateName (if containing Latin letters)
 * 2. student.name (if written in Latin/English letters)
 * Returns null if no English name is stored (e.g. only Arabic name).
 */
export function getStudentEnglishName(student: Student): string | null {
  // Check certificateName first (explicitly used for English/transliterated names in Glück)
  if (student.certificateName && student.certificateName.trim().length > 0) {
    const cert = student.certificateName.trim();
    // If it has Latin letters, clean and return
    if (/[a-zA-Z]/.test(cert)) {
      return cleanEnglishName(cert);
    }
  }

  // If student.name is purely Latin (no Arabic characters at all)
  if (student.name && student.name.trim().length > 0) {
    const raw = student.name.trim();
    const hasArabic = /[\u0600-\u06FF]/.test(raw);
    const hasLatin = /[a-zA-Z]/.test(raw);
    if (hasLatin && !hasArabic) {
      return cleanEnglishName(raw);
    }
  }

  return null;
}

/**
 * Cleans, title-cases, and formats the student's English name preserving up to 3 parts (الاسم الثلاثي).
 * Examples:
 * - "ahmed ibrahim" -> "Ahmed Ibrahim"
 * - "farida osama mohamed" -> "Farida Osama Mohamed"
 * - "yomna mourad hamed" -> "Yomna Mourad Hamed"
 * - "abdel rahman mourad hamed" -> "Abdelrahman Mourad Hamed"
 * - "lukas" -> "Lukas"
 */
export function cleanEnglishName(rawName: string): string {
  if (!rawName) return '';

  const parts = rawName
    .replace(/[^\w\s'-]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) return rawName;

  // Capitalize each part properly
  const capitalized = parts.map(part => {
    if (part.length <= 1) return part.toUpperCase();
    return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
  });

  if (capitalized.length <= 2) {
    return capitalized.join(' ');
  }

  // Handle compound prefixes (Abdel, Abdul, Abd, El, Al)
  const firstLower = capitalized[0].toLowerCase();
  const compoundPrefixes = ['abdel', 'abdul', 'abd', 'el', 'al'];

  if (compoundPrefixes.includes(firstLower) && capitalized.length >= 3) {
    const compoundFirstName = `${capitalized[0]}${capitalized[1].toLowerCase()}`;
    const formattedCompoundFirst = compoundFirstName.charAt(0).toUpperCase() + compoundFirstName.slice(1);
    const rest = capitalized.slice(2, 4); // Take next 2 parts to complete a clean triple name
    return `${formattedCompoundFirst} ${rest.join(' ')}`;
  }

  // Preserve up to 3 parts (triple name)
  return capitalized.slice(0, 3).join(' ');
}

/**
 * Applies English possessive apostrophe rule:
 * - Regular names: name + "'s" (e.g. "Ahmed's", "Mariam's", "Youssef's")
 * - Names ending in 's', 'x', or 'z': name + "'" (e.g. "Lukas'", "Max'", "Aziz'", "Anas'")
 */
export function formatPossessive(name: string): string {
  if (!name || !name.trim()) return '';
  const trimmed = name.trim();
  const lastChar = trimmed.slice(-1).toLowerCase();

  if (lastChar === 's' || lastChar === 'x' || lastChar === 'z') {
    return `${trimmed}'`;
  }
  return `${trimmed}'s`;
}

/**
 * Extracts and formats class designation into "Klasse {Number/Code}".
 * Strictly uses "Klasse", never "Grade".
 * Handles:
 * - "Grade 4" -> "Klasse 4"
 * - "Grade 2" -> "Klasse 2"
 * - "Grade 10" -> "Klasse 10"
 * - "4" -> "Klasse 4"
 * - "4/1" -> "Klasse 4/1"
 * - "A1" -> "Klasse A1"
 * - "Klasse 4" -> "Klasse 4"
 */
export function formatKlasseName(grade?: GradeLevel | string | null): string {
  if (!grade) return '';
  const str = grade.toString().trim();

  // If already starts with Klasse
  if (/^klasse\s+/i.test(str)) {
    return 'Klasse ' + str.replace(/^klasse\s+/i, '').trim();
  }

  // If starts with "Grade " (e.g. "Grade 4", "Grade 10")
  if (/^grade\s+/i.test(str)) {
    const num = str.replace(/^grade\s+/i, '').trim();
    return `Klasse ${num}`;
  }

  // If just a number (e.g. "4", "2", "6")
  if (/^\d+(\/\d+)?$/.test(str)) {
    return `Klasse ${str}`;
  }

  // If Course level like A1, A2, B1, etc.
  if (/^[A-C][1-2]$/i.test(str)) {
    return `Klasse ${str.toUpperCase()}`;
  }

  // Default fallback
  return `Klasse ${str}`;
}

/**
 * Extracts the clean numeric/identifier portion of a class for consolidated lists.
 * e.g., "Klasse 4" -> "4", "Grade 2" -> "2", "A1" -> "A1".
 */
export function extractClassId(grade?: GradeLevel | string | null): string {
  if (!grade) return '';
  const str = grade.toString().trim();
  return str.replace(/^(klasse|grade)\s+/i, '').trim();
}

/**
 * Formats a list of English names with commas and ampersand.
 * - 1 name: "Ahmed"
 * - 2 names: "Ahmed & Mariam"
 * - 3 names: "Ahmed, Mariam & Youssef"
 */
export function joinEnglishNames(names: string[]): string {
  const uniqueNames = Array.from(new Set(names.filter(Boolean)));
  if (uniqueNames.length === 0) return '';
  if (uniqueNames.length === 1) return uniqueNames[0];
  if (uniqueNames.length === 2) return `${uniqueNames[0]} & ${uniqueNames[1]}`;

  const last = uniqueNames[uniqueNames.length - 1];
  const leading = uniqueNames.slice(0, uniqueNames.length - 1).join(', ');
  return `${leading} & ${last}`;
}

/**
 * Formats a list of class designations into consolidated "Klasse {list}".
 * e.g. ["Grade 2", "Grade 4"] -> "Klasse 2 & 4"
 * e.g. ["Grade 2", "Grade 4", "Grade 6"] -> "Klasse 2, 4 & 6"
 * e.g. ["Grade 4", "Grade 4"] -> "Klasse 4" (deduplicates identical classes!)
 */
export function joinKlasseDesignations(grades: (GradeLevel | string | undefined)[]): string {
  const cleanClasses = grades
    .map(g => extractClassId(g))
    .filter(Boolean);

  // Deduplicate while preserving order
  const uniqueClasses: string[] = [];
  cleanClasses.forEach(c => {
    if (!uniqueClasses.includes(c)) uniqueClasses.push(c);
  });

  // Sort numerically if all are numbers
  const allNumeric = uniqueClasses.every(c => /^\d+$/.test(c));
  if (allNumeric) {
    uniqueClasses.sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  }

  if (uniqueClasses.length === 0) return 'Klasse';
  if (uniqueClasses.length === 1) return `Klasse ${uniqueClasses[0]}`;
  if (uniqueClasses.length === 2) return `Klasse ${uniqueClasses[0]} & ${uniqueClasses[1]}`;

  const last = uniqueClasses[uniqueClasses.length - 1];
  const leading = uniqueClasses.slice(0, uniqueClasses.length - 1).join(', ');
  return `Klasse ${leading} & ${last}`;
}


const DAY_ABBREVIATIONS: Record<string, string> = {
  sunday:'Sun', sun:'Sun', so:'Sun', sonntag:'Sun', 'الأحد':'Sun', 'الاحد':'Sun', '0':'Sun',
  monday:'Mon', mon:'Mon', mo:'Mon', montag:'Mon', 'الاثنين':'Mon', 'الإثنين':'Mon', '1':'Mon',
  tuesday:'Tue', tue:'Tue', di:'Tue', dienstag:'Tue', 'الثلاثاء':'Tue', '2':'Tue',
  wednesday:'Wed', wed:'Wed', mi:'Wed', mittwoch:'Wed', 'الأربعاء':'Wed', 'الاربعاء':'Wed', '3':'Wed',
  thursday:'Thu', thu:'Thu', do:'Thu', donnerstag:'Thu', 'الخميس':'Thu', '4':'Thu',
  friday:'Fri', fri:'Fri', fr:'Fri', freitag:'Fri', 'الجمعة':'Fri', '5':'Fri',
  saturday:'Sat', sat:'Sat', sa:'Sat', samstag:'Sat', 'السبت':'Sat', '6':'Sat',
};
const DAY_ORDER = ['Sat','Sun','Mon','Tue','Wed','Thu','Fri'];
export function formatScheduleAbbreviation(slots: Array<{day?: unknown; time?: unknown}>): string {
  const unique = new Map<string,{day:string;time:string}>();
  for (const slot of slots || []) {
    const day = DAY_ABBREVIATIONS[String(slot?.day ?? '').trim().toLowerCase()];
    const rawTime = normalizeDigits(String(slot?.time ?? '')).trim();
    const m = rawTime.match(/^(\d{1,2})(?::(\d{2}))?$/);
    if (!day || !m) continue;
    const hour=Number(m[1]), minute=Number(m[2]||0);
    if (hour>23 || minute>59) continue;
    const time=`${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`;
    unique.set(`${day} ${time}`,{day,time});
  }
  return [...unique.values()]
    .sort((a,b)=>DAY_ORDER.indexOf(a.day)-DAY_ORDER.indexOf(b.day)||a.time.localeCompare(b.time))
    .map(x=>`${x.day} ${x.time}`).join(' & ');
}
function slotsForStudent(student: Student, groupsById: Map<string,Group>) {
  const group = groupsById.get(student.groupId);
  if (group?.schedules?.length) return group.schedules;
  if (group?.scheduleDays?.length) return group.scheduleDays.map(day=>({day,time:group.scheduleDayTimes?.[day]||group.scheduleTime}));
  if (student.scheduleDays?.length) return student.scheduleDays.map(day=>({day,time:student.scheduleTime}));
  return [];
}

/**
 * Builds the standardized contact proposal for a single student or a group of siblings.
 * Strict rules:
 * - Single: "{Student English Name}'s Mom - Klasse {Class Number} - Sat 10:00"
 * - Sibling: "{Name1} & {Name2}'s Mom - Klasse {Class1} & {Class2} - Sat 10:00 & Wed 20:00"
 * - Handles English possessives ('s vs ')
 * - Name length guard: if display name > 45 chars, generates a concise display name and stores full sibling details in Note.
 */
export function buildStandardizedContactProposal(
  students: Student[],
  phone: string,
  groups: Group[] = []
): StandardizedContactProposal {
  const phoneKey = getPhoneMatchKey(phone);
  const formattedPhone = normalizeEgyptianPhone(phone);
  const ambiguityReasons: string[] = [];
  // Review21: the same student twice is not siblings; two DISTINCT
  // students sharing one English name (the three Judys) on one phone
  // make "Judy & Judy's Mom" ambiguous — flag, never auto-rename.
  const seenIds = new Set<string>();
  students = students.filter(s => !s.id || (seenIds.has(s.id) ? false : (seenIds.add(s.id), true)));

  // Check English names
  const validStudentsWithEnglishNames: { student: Student; englishName: string }[] = [];
  students.forEach(s => {
    const enName = getStudentEnglishName(s);
    if (enName) {
      validStudentsWithEnglishNames.push({ student: s, englishName: enName });
    } else {
      ambiguityReasons.push(`الطالب/ة "${s.name}" لا يملك اسماً باللغة الإنجليزية في التطبيق (English Name Missing).`);
    }
  });

  const isSibling = students.length > 1;

  if (validStudentsWithEnglishNames.length === 0) {
    return {
      standardizedName: '',
      students,
      phoneKey,
      formattedPhone,
      isSiblingConsolidation: isSibling,
      hasAmbiguity: true,
      ambiguityReasons,
      isNameTooLong: false
    };
  }

  const englishNames = validStudentsWithEnglishNames.map(x => x.englishName);
  const grades = validStudentsWithEnglishNames.map(x => x.student.grade);
  if (new Set(englishNames.map(n => n.toLowerCase())).size !== englishNames.length) {
    ambiguityReasons.push('يوجد أكثر من طالب بنفس الاسم الإنجليزي على نفس الرقم — راجع الاسم يدوياً قبل التوحيد.');
  }
  if (grades.some(g => !g || !String(g).trim())) {
    ambiguityReasons.push('يوجد طالب بدون صف دراسي — اسم جهة الاتصال ناقص (Klasse) ويحتاج مراجعة.');
  }

  // Build collective name phrase
  let namePhrase = '';
  if (englishNames.length === 1) {
    namePhrase = `${formatPossessive(englishNames[0])} Mom`;
  } else {
    // Coordinated possessive: "Ahmed & Mariam's Mom"
    const lastIdx = englishNames.length - 1;
    const leadingNames = englishNames.slice(0, lastIdx).join(', ');
    const lastPossessive = formatPossessive(englishNames[lastIdx]);
    
    if (englishNames.length === 2) {
      namePhrase = `${englishNames[0]} & ${lastPossessive} Mom`;
    } else {
      namePhrase = `${leadingNames} & ${lastPossessive} Mom`;
    }
  }

  // Build class phrase — CrossB: no grade at all = no dangling
  // "- Klasse" suffix (same fix buildStudentContactProposal got).
  const hasAnyGrade = grades.some(g => g && String(g).trim());
  const classPhrase = hasAnyGrade ? joinKlasseDesignations(grades) : '';

  // Full Standardized Name
  const groupsById = new Map((groups || []).filter(Boolean).map(g => [g.id, g]));
  const schedulePhrase = formatScheduleAbbreviation(
    validStudentsWithEnglishNames.flatMap(x => slotsForStudent(x.student, groupsById))
  );
  const baseName = classPhrase ? `${namePhrase} - ${classPhrase}` : namePhrase;
  const fullStandardizedName = schedulePhrase ? `${baseName} - ${schedulePhrase}` : baseName;

  // Check length (> 80 chars for Android contacts display)
  const isNameTooLong = fullStandardizedName.length > 80;
  let shortDisplayName: string | undefined = undefined;
  let suggestedNote: string | undefined = undefined;

  // Build detailed note including session day, time, and student info
  const studentDetailsList = validStudentsWithEnglishNames.map(x => {
    const st = x.student;
    const parts = [x.englishName];
    if (st.grade) parts.push(formatKlasseName(st.grade));
    if (st.scheduleDays && st.scheduleDays.length > 0) {
      parts.push(`أيام: ${st.scheduleDays.join(', ')}`);
    } else if (st.scheduleRecurrence) {
      parts.push(`ميعاد: ${st.scheduleRecurrence}`);
    }
    if (st.scheduleTime) {
      parts.push(`الساعة: ${st.scheduleTime}`);
    }
    if (st.notes) {
      parts.push(`ملاحظات: ${st.notes}`);
    }
    return parts.join(' - ');
  });

  suggestedNote = `Glück Teacher App:\n` + studentDetailsList.join('\n') + `\nالهاتف: ${formattedPhone}`;

  if (isNameTooLong && isSibling) {
    // Generate concise display name: e.g. "Ahmed, Mariam +1's Mom - Klasse 2, 4..."
    const firstTwo = englishNames.slice(0, 2).join(' & ');
    const extraCount = englishNames.length - 2;
    const shortNamePart = extraCount > 0 ? `${firstTwo} +${extraCount}'s Mom` : `${firstTwo}'s Mom`;
    const shortClassPart = hasAnyGrade ? joinKlasseDesignations(grades.slice(0, 2)) + (grades.length > 2 ? '...' : '') : '';
    const shortBase = shortClassPart ? `${shortNamePart} - ${shortClassPart}` : shortNamePart;
    shortDisplayName = schedulePhrase ? `${shortBase} - ${schedulePhrase}` : shortBase;
  }

  return {
    standardizedName: fullStandardizedName,
    shortDisplayName,
    suggestedNote,
    students,
    phoneKey,
    formattedPhone,
    isSiblingConsolidation: isSibling,
    hasAmbiguity: ambiguityReasons.length > 0,
    ambiguityReasons,
    isNameTooLong
  };
}

/**
 * Checks whether an existing phone contact name already matches the standardized format.
 * Accounts for minor whitespace differences.
 */
export function isContactAlreadyStandardized(currentName: string, proposedName: string): boolean {
  if (!currentName || !proposedName) return false;
  const cleanCurrent = currentName.trim().replace(/\s+/g, ' ');
  const cleanProposed = proposedName.trim().replace(/\s+/g, ' ');
  return cleanCurrent.toLowerCase() === cleanProposed.toLowerCase();
}

export interface StudentContactProposal {
  standardizedName: string;
  studentName: string;
  klasseLabel: string;
  formattedPhone: string;
}

/**
 * Builds standardized contact proposal specifically for a student:
 * Format: "{Student English Two-Word Name} - Klasse {Class Number}"
 * Example: "Ahmed Ali - Klasse 4"
 */
export function buildStudentContactProposal(student: Student): StudentContactProposal {
  // Review21: no English name stored = keep the student's own name
  // as-is (cleanEnglishName strips Arabic to ''/raw); no grade = no
  // dangling "- Klasse" suffix.
  const enName = getStudentEnglishName(student) || (student.name || '').trim();
  const klasseLabel = student.grade ? formatKlasseName(student.grade) : '';
  const standardizedName = klasseLabel ? `${enName} - ${klasseLabel}` : enName;
  const formattedPhone = normalizeEgyptianPhone(student.studentPhone || student.phone);
  return {
    standardizedName,
    studentName: enName,
    klasseLabel,
    formattedPhone,
  };
}

/**
 * Checks if a student's phone number is identical or matches their parent's phone number.
 * If true, it means studentPhone was entered as parent's phone (erroneous duplicate).
 */
export function isStudentPhoneIdenticalToParent(studentPhone?: string | null, parentPhone?: string | null): boolean {
  if (!studentPhone || !parentPhone) return false;
  const sTrim = studentPhone.trim();
  const pTrim = parentPhone.trim();
  if (!sTrim || !pTrim) return false;
  if (sTrim === pTrim) return true;

  const sKey = getPhoneMatchKey(sTrim);
  const pKey = getPhoneMatchKey(pTrim);
  return Boolean(sKey && pKey && sKey === pKey);
}


