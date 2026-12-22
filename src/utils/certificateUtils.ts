import { Student, CertificateRecord, CertificateLanguage, Lesson, AttendanceStatus } from '../types';

export interface RecipientNameResolution {
  name: string;
  isMissing: boolean;
  warningMessage?: string;
  isLatinRequired: boolean;
}

/**
 * Single source of truth for resolving student name on certificates.
 * 
 * Logic Rules:
 * - Arabic Certificate ('ar'): uses student original name (Arabic name).
 * - English / German Certificate ('en' | 'de'): strictly uses student.certificateName (Latin / transliterated name).
 * - If certificateName is missing for English/German certificates, flags as missing and prevents silent Arabic fallback.
 */
const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
// R23 R39: a tatweel/diacritic-only recipient ('ــً') passed the form
// and printed an invisible name (export fallback learned this in R38).
const certVisibleName = (v: unknown): string =>
  typeof v === 'string'
    ? v.replace(/[\u200b-\u200f\u2060\ufeff\u0640\u064b-\u065f\u0670]/g, '').trim() : '';

// Review23 R22: synced variants (' DE ', ' Archived ', deleted:'true',
// padded ids) bypassed every certificate gate below — an Arabic name
// printed on a German certificate for an archived student, and a
// deleted certificate was picked as latest for the parent report.
const canonCertLanguage = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  // R23 R25/R37: full names, 'ger'/'eng', fullwidth and ZW spellings
  // fell into the Arabic branch — Arabic name on a German certificate.
  const raw = v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
    .trim().toLowerCase();
  if (['arabic', 'ara', 'العربية', 'عربي'].includes(raw)) return 'ar';
  if (['german', 'deutsch', 'ger'].includes(raw)) return 'de';
  if (['english', 'eng'].includes(raw)) return 'en';
  return raw.split(/[-_]/)[0];
};
// R23 R34: Arabic/fullwidth tombstone flags ('نعم', 'ｔｒｕｅ',
// archived:'مؤرشف') bypassed this gate while the certificate
// components' raw .deleted checks hid live 'لا'/'false' records.
const certKey = (v: unknown): string =>
  typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()
    : '';
const certFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  ['true', 'yes', 'on', '1', 'نعم', 'أيوه', 'ايوه', 'محذوف', 'مؤرشف'].includes(certKey(v));
const canonCertStatus = (v: unknown): string =>
  certKey(v).replace(/[\s-]+/g, '_');
// R23 R25: tombstones also arrive as isDeleted/isArchived flags and
// deletedAt/archivedAt stamps — those spellings counted attendance,
// passed the archived-student gate and were picked as the latest
// certificate for the parent report. A 'false'/'0' stamp is no stamp.
const certStamp = (v: unknown): boolean =>
  v === true ||
  (typeof v === 'number' && Number.isFinite(v) && v > 0) ||
  (typeof v === 'string' &&
    !['', 'false', 'no', 'off', '0', 'null', 'undefined', 'لا'].includes(certKey(v)));
const certTombstoned = (r: any): boolean =>
  Boolean(r) && typeof r === 'object' && (
    certFlag(r.deleted) || certFlag(r.isDeleted) ||
    certFlag(r.archived) || certFlag(r.isArchived) ||
    certStamp(r.deletedAt) || certStamp(r.archivedAt) ||
    ['deleted', 'is_deleted', 'archived', 'is_archived',
      'محذوف', 'مؤرشف', 'gelöscht', 'archiviert'].includes(canonCertStatus(r.status))
  );
/** R23 R34: one gone-predicate for every certificate surface
 * (student/group/certificate lists) — raw .deleted/.archived===true
 * checks missed variant tombstones and hid live negated records. */
export const isCertificateRecordGone = certTombstoned;
const certCleanId = (v: unknown): string =>
  typeof v === 'string'
    // R23 R39: Arabic-digit id ('٤٢') read as a different student.
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
        .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10)).trim()
  : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
// Arabic-Indic / Eastern Arabic digits typed on an Arabic keyboard.
const foldCertDigits = (s: string): string =>
  // R23 R39: fullwidth issue date ('２０２６-…') read invalid.
  s.normalize('NFKC').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

export function resolveCertificateRecipientName(
  language: CertificateLanguage,
  student?: Student,
  customInput?: string
): RecipientNameResolution {
  const lang = canonCertLanguage(language);
  const isLatinRequired = lang === 'en' || lang === 'de';

  // If a manual custom input is given (e.g. while editing in modal)
  // R23 R24: junk-typed customInput/student fields crashed the resolver.
  if (typeof customInput === 'string') {
    const trimmed = certVisibleName(customInput) ? customInput.replace(/[\u200b-\u200f\ufeff]/g, '').trim() : '';
    if (isLatinRequired) {
      // R23 R14: an Arabic-script custom name passed as a valid Latin
      // recipient (validateCertificateForm caught it later, but the
      // resolver's own isMissing contract lied to its callers).
      if (!trimmed || ARABIC_SCRIPT_RE.test(trimmed)) {
        return {
          name: '',
          isMissing: true,
          warningMessage: '⚠️ Certificate name (Latin/English) is required for German and English certificates.',
          isLatinRequired: true
        };
      }
      return {
        name: trimmed,
        isMissing: false,
        isLatinRequired: true
      };
    } else {
      // Arabic
      const finalName = trimmed || (certVisibleName(student?.name) ? String(student?.name).replace(/[\u200b-\u200f\ufeff]/g, '').trim() : '');
      return {
        name: finalName,
        isMissing: !finalName,
        warningMessage: !finalName ? '⚠️ اسم الطالب مطلوب' : undefined,
        isLatinRequired: false
      };
    }
  }

  // Resolving from Student Entity
  if (isLatinRequired) {
    const latinName = certVisibleName(student?.certificateName) ? String(student?.certificateName).replace(/[\u200b-\u200f\ufeff]/g, '').trim() : '';
    // R23 R14: Arabic script stored in certificateName is not a Latin
    // name — flag missing instead of printing it on a German cert.
    if (!latinName || ARABIC_SCRIPT_RE.test(latinName)) {
      return {
        name: '',
        isMissing: true,
        warningMessage: '⚠️ Certificate name required',
        isLatinRequired: true
      };
    }
    return {
      name: latinName,
      isMissing: false,
      isLatinRequired: true
    };
  } else {
    // Arabic certificate
    const arabicName = certVisibleName(student?.name) ? String(student?.name).replace(/[\u200b-\u200f\ufeff]/g, '').trim() : '';
    return {
      name: arabicName,
      isMissing: !arabicName,
      warningMessage: !arabicName ? '⚠️ اسم الطالب مطلوب' : undefined,
      isLatinRequired: false
    };
  }
}


export type CertificateFormIssue =
  | 'student_missing'
  | 'student_archived'
  | 'student_changed'
  | 'latin_name_required'
  | 'recipient_name_required'
  | 'arabic_name_in_latin_certificate'
  | 'issue_date_required'
  | 'issue_date_invalid'
  | 'issue_date_future';

/**
 * Review 14 #59: individual-certificate form validation. The old form
 * only checked a non-empty name for en/de, so an Arabic-script name was
 * saved onto a German certificate (and overwrote the student's Latin
 * certificateName), an empty/future issue date saved as-is, and an
 * archived student arriving via prefill/initial id bypassed the
 * active-only dropdown. Editing an existing certificate of a student
 * archived since is still allowed (isEditingExisting).
 */
export function validateCertificateForm(input: {
  language: CertificateLanguage;
  student?: { status?: string; archived?: boolean; deleted?: boolean } | null;
  recipientName: string;
  issueDate: string;
  isEditingExisting?: boolean;
  /** Review16 #7: editing must never move a certificate to another
   * student (the archived owner vanished from the active-only list and
   * the form silently swapped in the first active student). */
  originalStudentId?: string;
  studentId?: string;
  /** Local today as YYYY-MM-DD; injectable for tests. */
  today?: string;
}): CertificateFormIssue | null {
  if (!input.student) return 'student_missing';
  // R23 R24: isEditingExisting:'false' (truthy string from sync)
  // bypassed the archived-student gate for a NEW certificate.
  const editing = certFlag(input.isEditingExisting);
  // R23 R25: junk-typed ids crashed .trim() in the form gate.
  const originalId = certCleanId(input.originalStudentId);
  const studentId = certCleanId(input.studentId);
  if (editing && originalId && studentId && studentId !== originalId) {
    return 'student_changed';
  }
  if (certTombstoned(input.student) && !editing) {
    return 'student_archived';
  }
  const name = certVisibleName(input.recipientName);
  // Team7: an Arabic certificate with an empty recipient passed
  // validation (only en/de checked the name) and saved nameless.
  if (!name) return 'recipient_name_required';
  const formLang = canonCertLanguage(input.language);
  if (formLang === 'en' || formLang === 'de') {
    if (!name) return 'latin_name_required';
    if (/[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/.test(name)) {
      return 'arabic_name_in_latin_certificate';
    }
  }
  const date = foldCertDigits((typeof input.issueDate === 'string' ? input.issueDate : '').trim());
  if (!date) return 'issue_date_required';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return 'issue_date_invalid';
  const parsed = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (
    parsed.getFullYear() !== Number(m[1]) ||
    parsed.getMonth() !== Number(m[2]) - 1 ||
    parsed.getDate() !== Number(m[3])
  ) {
    return 'issue_date_invalid';
  }
  const now = new Date();
  const todayInput = typeof input.today === 'string' ? foldCertDigits(input.today.trim()) : '';
  const today =
    (/^\d{4}-\d{2}-\d{2}$/.test(todayInput) ? todayInput : '') ||
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (date > today) return 'issue_date_future';
  return null;
}

export interface StudentAttendanceCounts {
  presentCount: number;
  lateCount: number;
  absentCount: number;
}

// Idea 6 — attendance counts for the one-tap certificate prefill, for one
// student across their completed lessons. The lesson being saved right now
// is counted with its just-saved attendance (the lessons list may not carry
// the fresh report yet) and is never double-counted. A lesson belongs to
// the student when it names them (studentId), lists them in its report, or
// — only for old-format reports with no attendance map — belongs to their
// group. A student missing from a report's map was not in that lesson
// (e.g. joined the group later) and is never counted present for it.
export function countStudentAttendanceForCertificate(
  lessons: Lesson[] | undefined | null,
  studentId: string,
  groupId: string | undefined | null,
  currentLessonId: string | undefined | null,
  currentAttendance: AttendanceStatus | undefined | null
): StudentAttendanceCounts {
  const counts: StudentAttendanceCounts = { presentCount: 0, lateCount: 0, absentCount: 0 };
  // R23 R20: synced variants (' Present ', ' Completed ', padded
  // ids/map keys, archived lessons) miscounted certificate attendance.
  // R23 R38: fullwidth status/id + Arabic status spellings miscounted;
  // a numeric studentId matched nothing (pickLatest already handled it).
  const canon = (v: unknown) => (typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase() : '');
  const cleanId = (v: unknown) => certCleanId(v);
  const sid = cleanId(studentId);
  const gid = cleanId(groupId);
  const bump = (a: string | undefined | null) => {
    const s = canon(a);
    // R23 R25: Arabic attendance spellings from synced reports.
    if (s === 'late' || s === 'متأخر' || s === 'متاخر' || s === 'تأخير' || s === 'تاخير') counts.lateCount += 1;
    else if (s === 'absent' || s === 'غائب' || s === 'غايب' || s === 'غياب') counts.absentCount += 1;
    // S8-155: only an explicit 'present' counts — an unknown/missing
    // status is not attendance.
    else if (s === 'present' || s === 'حاضر' || s === 'حضور') counts.presentCount += 1;
  };
  const lessonGone = (l: any): boolean =>
    certTombstoned(l) || ['cancelled', 'canceled', 'ملغاة', 'ملغى', 'ملغي', 'abgesagt'].includes(canon(l?.status));
  const seenLessonIds = new Set<string>();
  (lessons || []).forEach(l => {
    // Review23 R23: string flags from sync — archived:'true' counted
    // toward the certificate and deleted:'false' (truthy) erased a
    // real lesson. Same certFlag canonicalisation as the gates above.
    if (!l || lessonGone(l)) return;
    if (cleanId(l.id) && cleanId(l.id) === cleanId(currentLessonId)) return; // counted below
    // Team12: duplicate rows double-counted attendance on certificates.
    if (cleanId(l.id)) {
      if (seenLessonIds.has(cleanId(l.id))) return;
      seenLessonIds.add(cleanId(l.id));
    }
    if (!['completed', 'complete', 'done', 'مكتملة', 'مكتمل', 'abgeschlossen'].includes(canon(l.status)) || !l.report) return;
    // A report WITH an attendance map names exactly who was in that
    // lesson — a student missing from it was not there (e.g. joined the
    // group later) and must not be counted. The group fallback applies
    // only to old-format reports with no map at all.
    const rawMap = l.report.studentAttendance || {};
    const attendanceMap: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawMap)) attendanceMap[cleanId(k)] = v as string;
    const hasMap = Object.keys(attendanceMap).length > 0;
    // S8-155: with an attendance map, ONLY map membership counts — the
    // old studentId clause counted the student present (via the report's
    // overall status) in a lesson whose map never listed them.
    const inScope = hasMap
      ? attendanceMap[sid] !== undefined
      : cleanId(l.studentId) === sid ||
        // Team12: a classmate's PRIVATE lesson in the same group
        // (old report, no map) counted this student present.
        (Boolean(gid) && cleanId(l.groupId) === gid && !cleanId(l.studentId));
    if (!inScope) return;
    bump(attendanceMap[sid] || l.report.attendanceStatus);
  });
  // The lesson just saved: completed now, with the attendance recorded in
  // this report. Team12: unless that lesson is deleted/cancelled in
  // the list — a cancelled lesson is not attendance.
  const currentLesson = currentLessonId
    ? (lessons || []).find(l => l && cleanId(l.id) === cleanId(currentLessonId))
    : undefined;
  if (currentLessonId && currentAttendance && !lessonGone(currentLesson)) {
    bump(currentAttendance);
  }
  return counts;
}

/**
 * F2: the name field when REOPENING a certificate for editing.
 * `studentCertificateName` is always the LATIN name (Review21), so an
 * Arabic certificate must reopen with its Arabic `recipientName` —
 * the old `studentCertificateName || recipientName` order put the
 * Latin name on the Arabic certificate and saved it back as the
 * recipient. Latin certificates prefer the Latin field, then a
 * Latin recipient, never the Arabic student name.
 */
export function resolveInitialCertificateRecipientName(
  certificate: { language?: string; recipientName?: string; studentCertificateName?: string } | undefined | null,
  student?: { name?: string; certificateName?: string } | null
): string {
  if (canonCertLanguage(certificate?.language) === 'ar') {
    // R23 R25: junk-typed recipient/student names crashed .trim().
    const arName = [certificate?.recipientName, student?.name]
      .find((v) => typeof v === 'string' && v.trim());
    return (arName || '').trim();
  }
  // R23 R14: any of these fields can carry Arabic script (junk sync /
  // Arabic cert copied over) — a Latin certificate reopens blank
  // (form then requires the Latin name) rather than with Arabic.
  const latin = [
    certificate?.studentCertificateName,
    student?.certificateName,
    certificate?.recipientName
  ].find((v) => typeof v === 'string' && v.trim() && !ARABIC_SCRIPT_RE.test(v));
  return (latin || '').trim();
}

/**
 * F2: attendance certificate type from the EXACT fraction, not the
 * rounded percent — 199/200 rounded to 100% and minted a
 * perfect_attendance certificate for a student who was absent once,
 * and 89.6% rounded to 90% for excellent_attendance. (The displayed
 * rate keeps normal rounding; only the TYPE decision is exact.)
 */
export function decideCertificateAttendance(input: {
  presentCount: number;
  lateCount: number;
  absentCount: number;
}): { type: 'perfect_attendance' | 'excellent_attendance' | 'achievement'; attendanceRate: number | null; attended: number; completed: number } {
  // R23 R14: Infinity counts (corrupt sync) made attended/completed
  // Infinity and the displayed rate NaN on the certificate.
  // R23 R25: string counts ('9') from sync zeroed the certificate.
  const finiteCount = (v: unknown) => {
    const n = typeof v === 'number' ? v
      : typeof v === 'string' && v.trim() ? Number(foldCertDigits(v.trim())) : NaN;
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  };
  const present = finiteCount(input.presentCount);
  const late = finiteCount(input.lateCount);
  const absent = finiteCount(input.absentCount);
  const completed = present + late + absent;
  const attended = present + late;
  if (completed === 0) return { type: 'achievement', attendanceRate: null, attended, completed };
  return {
    type:
      absent === 0
        ? 'perfect_attendance'
        : attended * 100 >= 90 * completed
          ? 'excellent_attendance'
          : 'achievement',
    attendanceRate: Math.round((attended / completed) * 100),
    attended,
    completed
  };
}

/**
 * F2: latest certificate for the parent report — deleted
 * (tombstoned) records must never be shared with a parent; the
 * report modal sorted every record including deleted ones.
 */
export function pickLatestStudentCertificate<T extends { studentId: string; createdAt?: number; deleted?: boolean; archived?: boolean; status?: string }>(
  certificates: T[] | undefined | null,
  studentId: string | undefined | null
): T | undefined {
  const sid = certCleanId(studentId);
  if (!sid) return undefined;
  const mine = (certificates || []).filter(
    c => c && !certTombstoned(c) && certCleanId(c.studentId) === sid
  ); // R23 R10 legacy shapes, R22 variants, R25 tombstones, R37 numeric id
  if (mine.length === 0) return undefined;
  // Review23 R6: a junk far-future createdAt (1e16, synced) pinned
  // that record as 'latest' forever and it was shared with the
  // parent over every real certificate; NaN made the comparator
  // unspecified. Invalid/beyond-skew timestamps sort as oldest.
  const stamp = (c: T): number => {
    // R23 R25: ISO / numeric-string createdAt sorted as oldest, so a
    // stale certificate was shared over the real latest one.
    const raw: unknown = c.createdAt;
    // R23 R40: Arabic/fullwidth-digit createdAt sorted as oldest, so
    // a stale certificate was shared over the real latest one.
    const folded = typeof raw === 'string'
      ? raw.normalize('NFKC').trim()
          .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
      : '';
    const v = typeof raw === 'number' ? raw
      : folded
        ? (/^\d+$/.test(folded) ? Number(folded) : Date.parse(folded))
        : NaN;
    return Number.isFinite(v) && v > 0
      && v <= Date.now() + 24 * 60 * 60 * 1000 ? v : 0;
  };
  return [...mine].sort((a, b) => stamp(b) - stamp(a))[0];
}
