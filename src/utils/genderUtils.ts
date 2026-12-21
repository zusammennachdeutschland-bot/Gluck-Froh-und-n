/**
 * Utility functions for Arabic student gender detection and role phrasing.
 */

// Common Arabic female names (including common Egyptian / Arab student names)
const FEMALE_FIRST_NAMES = new Set([
  'مريم', 'نور', 'سارة', 'ساره', 'ريم', 'شهد', 'روان', 'رغد', 'رهف', 'لجين', 'جود', 'حنين', 
  'يارا', 'تسنيم', 'تولين', 'كارما', 'ريتال', 'جودي', 'سدرة', 'سيلين', 'فريدة', 'ملك', 
  'سما', 'حبيبة', 'كنزي', 'ندى', 'منى', 'نهى', 'رنا', 'داليا', 'دينا', 'مي', 'مها', 
  'هند', 'وعد', 'عهد', 'زينب', 'هاجر', 'إسراء', 'شيماء', 'دعاء', 'وفاء', 'ولاء', 
  'أروى', 'أسماء', 'خلود', 'سلمى', 'ليلى', 'جنى', 'حلا', 'تالا', 'كارمن', 'نادين',
  'نورهان', 'نوران', 'بسملة', 'جنات', 'أمنية', 'فاطمة', 'فاطمه', 'عائشة', 'خديجة',
  'ضحى', 'شروق', 'إلهام', 'إيمان', 'منار', 'ميس', 'بيان', 'لمى', 'ريما', 'رنين',
  'ريماس', 'تاليا', 'ناديا', 'نادية', 'رانيا', 'ريهام', 'غادة', 'سحر', 'أماني', 'صفاء',
  'نجلاء', 'حنان', 'لبنى', 'مروة', 'هبة', 'شيرين', 'آية', 'آلاء', 'أمل', 'أميرة', 'نغم'
]);

// Known Arabic male names ending with ة / ه / ى / اء that could look feminine
const MALE_EXCEPTIONS = new Set([
  'حمزة', 'أسامة', 'طلحة', 'عبيدة', 'معاوية', 'يحيى', 'عيسى', 'مصطفى', 'موسى', 
  'عروة', 'حذيفة', 'قتادة', 'سلامة', 'جمعة', 'عطية', 'رضا', 'علا', 'طه', 'عكرمة', 'شيبة'
]);

/**
 * R23R24: the explicit gender a stored record actually carries.
 * Sync/import spellings (' Female ', 'Girl', 'أنثى') are the same
 * gender as canonical 'female' — raw === counted such a girl as a
 * boy in the students summary and blocked name inference (truthy).
 * Blank/unknown/boolean is unassigned (null), never male.
 */
export const resolveExplicitStudentGender = (raw: unknown): 'male' | 'female' | null => {
  if (typeof raw !== 'string') return null;
  const t = raw.trim().toLowerCase();
  if (['female', 'girl', 'f', 'أنثى', 'انثى', 'بنت'].includes(t)) return 'female';
  if (['male', 'boy', 'm', 'ذكر', 'ولد'].includes(t)) return 'male';
  return null;
};

/**
 * Checks if a given student name is likely female based on Arabic rules and common names.
 */
export const isLikelyFemaleStudent = (name?: string, explicitGender?: 'male' | 'female' | string): boolean => {
  const explicit = resolveExplicitStudentGender(explicitGender); // R23R24 variants
  if (explicit === 'female') return true;
  if (explicit === 'male') return false;
  if (typeof name !== 'string' || !name) return false; // R23 R7: junk synced name threw on .trim

  const trimmed = name.trim();
  const firstName = trimmed.split(/\s+/)[0];

  if (FEMALE_FIRST_NAMES.has(firstName)) return true;

  // Words that end in ة or ه or ى or اء (feminine morphological markers in Arabic)
  if (firstName.endsWith('ة') || firstName.endsWith('ه') || firstName.endsWith('ى') || firstName.endsWith('اء')) {
    if (MALE_EXCEPTIONS.has(firstName)) return false;
    return true;
  }

  return false;
};

/**
 * Returns 'male' or 'female' for a student, taking into account explicit gender and smart name detection.
 */
export const getStudentGender = (student?: { gender?: 'male' | 'female' | string; name?: string }): 'male' | 'female' => {
  if (!student) return 'male';
  const explicit = resolveExplicitStudentGender(student.gender); // R23R24 variants
  if (explicit) return explicit;
  return isLikelyFemaleStudent(student.name) ? 'female' : 'male';
};

/**
 * Returns Arabic title label: 'الطالبة' or 'الطالب'
 */
export const getStudentRoleLabel = (student?: { gender?: 'male' | 'female' | string; name?: string }): string => {
  return getStudentGender(student) === 'female' ? 'الطالبة' : 'الطالب';
};

/**
 * Returns gender-aware attendance string
 */
export const getArabicAttendanceString = (
  status: 'present' | 'late' | 'absent' | string,
  gender: 'male' | 'female' | string
): string => {
  // R23R24: variant status/gender tokens read as canonical — a
  // ' Present ' student was worded absent to her parent.
  const st = typeof status === 'string' ? status.trim().toLowerCase() : '';
  if (resolveExplicitStudentGender(gender) === 'female') {
    return st === 'present' ? 'حاضرة ✅' : st === 'late' ? 'متأخرة ⚠️' : 'غائبة ❌';
  }
  return st === 'present' ? 'حاضر ✅' : st === 'late' ? 'متأخر ⚠️' : 'غائب ❌';
};

/**
 * Returns the effective student display name for messages & reports.
 * Uses student.certificateName (Latin transliterated name) when lang is 'en' or 'de',
 * falling back to student.name if certificateName is not set.
 */
export const getStudentDisplayName = (
  student?: { name?: string; certificateName?: string } | null,
  lang: string = 'ar'
): string => {
  if (!student) return '';
  if ((lang === 'en' || lang === 'de') && typeof student.certificateName === 'string' && student.certificateName.trim().length > 0) {
    return student.certificateName.trim();
  }
  return typeof student.name === 'string' ? student.name : '';
};
