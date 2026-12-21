import { Group, Lesson, Student } from '../types';
import { isStudentMatchingLessonWeek } from './scheduleUtils';
import { isGoneEntityRow } from './lessonUtils'; // R34
const trimId34 = (v: unknown): string => typeof v === 'string' ? v.trim() : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
import {
  buildWhatsAppUrl,
  cleanPhoneNumberForTel,
  cleanWhatsAppUsername,
  formatWhatsAppPhone,
  isWhatsAppUsername,
  resolveGroupInviteLink,
} from './phoneUtils';

export interface ResolvedOfflineLocation {
  displayLocation: string;
  hasSpecificLocation: boolean;
  source: 'lesson' | 'group' | 'none';
  mapsUrl: string;
}

export interface StudentWhatsAppTargetResolution {
  canMessageStudent: boolean;
  contact: string;
  cleanForUrl: string;
  isUsername: boolean;
  url: string | null;
}

export interface ParentCallResolution {
  mode: 'modal' | 'tel' | 'none';
  telUrl: string | null;
  modalTitle: string;
  students: Student[];
}

export interface ParentWhatsAppResolution {
  mode: 'group_link' | 'modal' | 'direct' | 'none';
  url: string | null;
  modalTitle: string;
  students: Student[];
  canOpen: boolean;
}

export interface LessonCommunicationTargets {
  targetGroup: Group | null;
  targetStudent: Student | null;
  groupStudents: Student[];
  scheduledStudents: Student[];
  effectiveStudents: Student[];
  isMultiStudentGroup: boolean;
  parentCall: ParentCallResolution;
  parentWhatsApp: ParentWhatsAppResolution;
  studentWhatsApp: StudentWhatsAppTargetResolution;
}

// Review23 round21: variant stored tokens / archived flag spellings.
const TOK35: Record<string, string> = { 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', canceled: 'cancelled' };
const normTok21 = (v: unknown): string => { const t = typeof v === 'string' ? v.trim().toLowerCase() : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
const isArchived21 = (x: any): boolean => isGoneEntityRow(x); // R34 stamps/Arabic too

const isMeaningfulValue = (val?: string | null): boolean => {
  if (!val) return false;
  const t = String(val).trim();
  const lower = t.toLowerCase();
  return t !== '' && t !== '-' && t !== '—' && lower !== 'null' && lower !== 'undefined';
};

export const isGenericLocationPlaceholder = (value?: string | null): boolean => {
  if (!value) return true;
  const cleaned = String(value).trim().toLowerCase();
  // R23 R13: 'offline' is a mode placeholder (TodaysProgressTimeline
  // already treats it so) — it was displayed/searched as an address.
  return !cleaned || cleaned === 'home' || cleaned === 'center' || cleaned === 'offline';
};

// R23 R13: the specific address a lesson actually carries. Quick
// lessons store it in locationAddress while location stays a generic
// 'home'/'center' — ignoring it sent maps to the group address (or a
// name search) instead of the lesson's own address.
const resolveSpecificAddress = (
  lesson: Partial<Lesson>,
  group?: Group | null
): { address: string; source: 'lesson' | 'group' | 'none' } => {
  for (const candidate of [lesson.location, lesson.locationAddress]) {
    const raw = String(candidate || '').trim();
    if (!isGenericLocationPlaceholder(raw)) return { address: raw, source: 'lesson' };
  }
  const rawGroup = String(group?.address || '').trim();
  if (!isGenericLocationPlaceholder(rawGroup)) return { address: rawGroup, source: 'group' };
  return { address: '', source: 'none' };
};

export const hasUsableTelPhone = (phone?: string | null): boolean => {
  if (!isMeaningfulValue(phone)) return false;
  const clean = cleanPhoneNumberForTel(phone);
  const digits = clean.replace(/\D/g, '');
  return digits.length >= 6;
};

export const hasUsableWhatsAppContact = (contact?: string | null): boolean => {
  if (!isMeaningfulValue(contact)) return false;
  const raw = String(contact).trim();
  if (isWhatsAppUsername(raw)) {
    const clean = cleanWhatsAppUsername(raw);
    return /^[a-zA-Z0-9._]{2,}$/.test(clean) && /[a-zA-Z]/.test(clean);
  }
  const cleanPhone = formatWhatsAppPhone(raw);
  return /^\d{7,15}$/.test(cleanPhone);
};

export const resolveTargetGroupForLesson = (
  lesson: Partial<Lesson>,
  groups: Group[] = []
): Group | null => {
  if (lesson.groupId && lesson.groupId !== 'quick_group') {
    const byId = groups.find(g => g.id === lesson.groupId);
    if (byId) return byId;
    const normalizedId = lesson.groupId.trim().toLowerCase();
    const byIdName = groups.find(g => g.name && g.name.trim().toLowerCase() === normalizedId);
    if (byIdName) return byIdName;
  }
  if (lesson.groupName) {
    const normalizedName = lesson.groupName.trim().toLowerCase();
    const byName = groups.find(g => g.name && g.name.trim().toLowerCase() === normalizedName);
    if (byName) return byName;
  }
  return null;
};

export const resolveLessonType = (
  lesson: Partial<Lesson>,
  group?: Group | null
): 'online' | 'offline' => {
  if (normTok21(lesson.type) === 'online') return 'online';
  if (normTok21(lesson.type) === 'offline') return 'offline';
  if (normTok21(group?.type) === 'online') return 'online';
  return 'offline';
};

export const buildOfflineMapsUrl = (
  lesson: Partial<Lesson>,
  group?: Group | null
): string => {
  const resolvedAddress = resolveSpecificAddress(lesson, group).address;

  // S8-75: a real address beats coordinates — AddGroupModal used to stamp
  // every offline group with hardcoded central-Cairo coordinates, so the
  // maps link always opened there instead of the group's address. That
  // exact placeholder pair (never user-entered; no UI sets coordinates)
  // is ignored even when no address exists.
  if (resolvedAddress) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(resolvedAddress)}`;
  }

  const lat = group?.coordinates?.lat;
  const lng = group?.coordinates?.lng;
  if (
    lat !== undefined &&
    lng !== undefined &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    // R23 R13: 0,0 (null island) and out-of-range pairs are
    // placeholders/corrupt imports, never a lesson location.
    !(lat === 0 && lng === 0) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 30.0444 && lng === 31.2357)
  ) {
    return `https://www.google.com/maps?q=${lat},${lng}`;
  }

  const fallbackName = String(group?.name || lesson.studentName || lesson.title || '').trim();
  if (fallbackName) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackName)}`;
  }
  return 'https://www.google.com/maps';
};

export const resolveOfflineLessonLocation = (
  lesson: Partial<Lesson>,
  group?: Group | null
): ResolvedOfflineLocation => {
  const { address: resolvedAddress, source } = resolveSpecificAddress(lesson, group);

  return {
    displayLocation: resolvedAddress,
    hasSpecificLocation: Boolean(resolvedAddress),
    source,
    mapsUrl: buildOfflineMapsUrl(lesson, group),
  };
};

export const resolveRegisteredStudentWhatsAppTarget = (
  student?: Partial<Student> | null,
  lesson?: Partial<Lesson> | null
): StudentWhatsAppTargetResolution => {
  const candidates: Array<{ raw: string; forceUsername?: boolean }> = [];

  if (isMeaningfulValue(student?.studentPhone)) {
    candidates.push({
      raw: String(student!.studentPhone).trim(),
      forceUsername: normTok21(student?.studentContactType) === 'username',
    });
  }
  if (isMeaningfulValue(student?.studentUsername)) {
    candidates.push({
      raw: String(student!.studentUsername).trim(),
      forceUsername: true,
    });
  }
  if (isMeaningfulValue(lesson?.quickStudentPhone)) {
    candidates.push({
      raw: String(lesson!.quickStudentPhone).trim(),
    });
  }

  for (const candidate of candidates) {
    const isUser = Boolean(candidate.forceUsername || isWhatsAppUsername(candidate.raw));
    const clean = isUser
      ? cleanWhatsAppUsername(candidate.raw)
      : formatWhatsAppPhone(candidate.raw);

    if (
      (isUser && /^[a-zA-Z0-9._]{2,}$/.test(clean) && /[a-zA-Z]/.test(clean)) ||
      (!isUser && /^\d{7,15}$/.test(clean))
    ) {
      return {
        canMessageStudent: true,
        contact: isUser ? `@${clean}` : candidate.raw,
        cleanForUrl: clean,
        isUsername: isUser,
        url: buildWhatsAppUrl(clean),
      };
    }
  }

  return {
    canMessageStudent: false,
    contact: '',
    cleanForUrl: '',
    isUsername: false,
    url: null,
  };
};

const resolveParentWhatsAppDirectTarget = (
  student?: Partial<Student> | null,
  lesson?: Partial<Lesson> | null
): { cleanForUrl: string; url: string } | null => {
  const candidates: Array<{ raw: string; forceUsername?: boolean }> = [];

  if (isMeaningfulValue(student?.parentPhone)) {
    candidates.push({
      raw: String(student!.parentPhone).trim(),
      forceUsername: normTok21(student?.parentContactType) === 'username',
    });
  }
  if (isMeaningfulValue(student?.parentUsername)) {
    candidates.push({
      raw: String(student!.parentUsername).trim(),
      forceUsername: true,
    });
  }
  if (isMeaningfulValue(student?.phone)) {
    candidates.push({
      raw: String(student!.phone).trim(),
    });
  }
  if (isMeaningfulValue(lesson?.quickParentPhone)) {
    candidates.push({
      raw: String(lesson!.quickParentPhone).trim(),
    });
  }

  for (const candidate of candidates) {
    const isUser = Boolean(candidate.forceUsername || isWhatsAppUsername(candidate.raw));
    const clean = isUser
      ? cleanWhatsAppUsername(candidate.raw)
      : formatWhatsAppPhone(candidate.raw);

    if (
      (isUser && /^[a-zA-Z0-9._]{2,}$/.test(clean) && /[a-zA-Z]/.test(clean)) ||
      (!isUser && /^\d{7,15}$/.test(clean))
    ) {
      return {
        cleanForUrl: clean,
        url: buildWhatsAppUrl(clean),
      };
    }
  }

  return null;
};

export const hasStudentValidParentWhatsApp = (student: Partial<Student>): boolean => {
  return resolveParentWhatsAppDirectTarget(student, null) !== null;
};

export const resolveLessonCommunicationTargets = (params: {
  lesson: Partial<Lesson>;
  groups: Group[];
  students: Student[];
}): LessonCommunicationTargets => {
  const { lesson, groups, students } = params;
  const targetGroup = resolveTargetGroupForLesson(lesson, groups);

  const activeStudents = (students || []).filter(s => s && !isArchived21(s)); // R34
  const groupStudents = targetGroup
    ? activeStudents.filter(s => trimId34(s.groupId) === trimId34(targetGroup.id)) // R34 padded
    : [];
  const scheduledStudents = groupStudents.filter(
    s => !lesson.date || isStudentMatchingLessonWeek(s.scheduleRecurrence, lesson.date)
  );
  // S8-153: an empty scheduledStudents is only "no data" when the group
  // itself has no students (or no date to judge the week by). When the
  // group HAS students but none match this lesson's week, nobody is
  // scheduled — falling back to all groupStudents messaged every parent
  // in their off week.
  const nobodyScheduledThisWeek =
    Boolean(targetGroup) && Boolean(lesson.date) && !lesson.studentId && groupStudents.length > 0 && scheduledStudents.length === 0;

  const targetStudent =
    activeStudents.find(
      s =>
        (lesson.studentId && trimId34(s.id) === trimId34(lesson.studentId)) || // R34 padded
        (lesson.studentName &&
          s.name.trim().toLowerCase() === lesson.studentName.trim().toLowerCase())
    ) || null;

  const effectiveGroupStudents = nobodyScheduledThisWeek
    ? []
    : scheduledStudents.length > 0
    ? scheduledStudents
    : groupStudents;

  const effectiveStudents: Student[] =
    effectiveGroupStudents.length > 0
      ? effectiveGroupStudents
      : nobodyScheduledThisWeek
      ? []
      : targetStudent
      ? [targetStudent]
      : [];

  const isMultiStudentGroup = effectiveStudents.length > 1;
  const modalTitle =
    targetGroup?.name || lesson.studentName || lesson.title || '';

  // 1. Parent Call resolution
  let parentCall: ParentCallResolution;
  if (isMultiStudentGroup) {
    parentCall = {
      mode: 'modal',
      telUrl: null,
      modalTitle,
      students: effectiveStudents,
    };
  } else {
    const singleStudent = effectiveStudents[0] || (nobodyScheduledThisWeek ? null : targetStudent);
    const rawCallPhone =
      (isMeaningfulValue(singleStudent?.parentPhone) ? singleStudent!.parentPhone.trim() : '') ||
      (isMeaningfulValue(singleStudent?.phone) ? singleStudent!.phone!.trim() : '') ||
      (isMeaningfulValue(lesson.quickParentPhone) ? String(lesson.quickParentPhone).trim() : '');

    if (hasUsableTelPhone(rawCallPhone)) {
      const cleanTel = cleanPhoneNumberForTel(rawCallPhone);
      parentCall = {
        mode: 'tel',
        telUrl: `tel:${cleanTel}`,
        modalTitle: singleStudent?.name || modalTitle,
        students: effectiveStudents,
      };
    } else if (effectiveStudents.length === 1) {
      parentCall = {
        mode: 'modal',
        telUrl: null,
        modalTitle: singleStudent?.name || modalTitle,
        students: effectiveStudents,
      };
    } else {
      parentCall = {
        mode: 'none',
        telUrl: null,
        modalTitle,
        students: [],
      };
    }
  }

  // 2. Parent / Group WhatsApp resolution (NEVER returns blank https://wa.me/)
  let parentWhatsApp: ParentWhatsAppResolution;
  const groupLink = resolveGroupInviteLink(targetGroup?.whatsAppGroupLink);
  if (isMultiStudentGroup) {
    if (groupLink) {
      parentWhatsApp = {
        mode: 'group_link',
        url: groupLink,
        modalTitle,
        students: effectiveStudents,
        canOpen: true,
      };
    } else {
      parentWhatsApp = {
        mode: 'modal',
        url: null,
        modalTitle,
        students: effectiveStudents,
        canOpen: true,
      };
    }
  } else {
    const singleStudent = effectiveStudents[0] || (nobodyScheduledThisWeek ? null : targetStudent);
    const directParent = resolveParentWhatsAppDirectTarget(singleStudent, lesson);
    if (directParent) {
      parentWhatsApp = {
        mode: 'direct',
        url: directParent.url,
        modalTitle,
        students: effectiveStudents,
        canOpen: true,
      };
    } else {
      parentWhatsApp = {
        mode: 'none',
        url: null,
        modalTitle,
        students: effectiveStudents,
        canOpen: false,
      };
    }
  }

  // 3. Dedicated Student WhatsApp (only for single-student with valid registered student contact)
  const studentWhatsApp = !isMultiStudentGroup
    ? resolveRegisteredStudentWhatsAppTarget(effectiveStudents[0] || (nobodyScheduledThisWeek ? null : targetStudent), lesson)
    : {
        canMessageStudent: false,
        contact: '',
        cleanForUrl: '',
        isUsername: false,
        url: null,
      };

  return {
    targetGroup,
    targetStudent,
    groupStudents,
    scheduledStudents,
    effectiveStudents,
    isMultiStudentGroup,
    parentCall,
    parentWhatsApp,
    studentWhatsApp,
  };
};
