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
export function resolveCertificateRecipientName(
  language: CertificateLanguage,
  student?: Student,
  customInput?: string
): RecipientNameResolution {
  const isLatinRequired = language === 'en' || language === 'de';

  // If a manual custom input is given (e.g. while editing in modal)
  if (customInput !== undefined && customInput !== null) {
    const trimmed = customInput.trim();
    if (isLatinRequired) {
      if (!trimmed) {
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
      const finalName = trimmed || student?.name || '';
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
    const latinName = (student?.certificateName || '').trim();
    if (!latinName) {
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
    const arabicName = (student?.name || '').trim();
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
  student?: { status?: string } | null;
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
  if (input.isEditingExisting && input.originalStudentId && input.studentId && input.studentId !== input.originalStudentId) {
    return 'student_changed';
  }
  if (input.student.status === 'archived' && !input.isEditingExisting) {
    return 'student_archived';
  }
  const name = (input.recipientName || '').trim();
  if (input.language === 'en' || input.language === 'de') {
    if (!name) return 'latin_name_required';
    if (/[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/.test(name)) {
      return 'arabic_name_in_latin_certificate';
    }
  }
  const date = (input.issueDate || '').trim();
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
  const today =
    input.today ||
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
  const bump = (a: string | undefined | null) => {
    if (a === 'late') counts.lateCount += 1;
    else if (a === 'absent') counts.absentCount += 1;
    // S8-155: only an explicit 'present' counts — an unknown/missing
    // status is not attendance.
    else if (a === 'present') counts.presentCount += 1;
  };
  (lessons || []).forEach(l => {
    if (!l || l.deleted || l.status === 'cancelled') return;
    if (l.id === currentLessonId) return; // counted below with the fresh attendance
    if (l.status !== 'completed' || !l.report) return;
    // A report WITH an attendance map names exactly who was in that
    // lesson — a student missing from it was not there (e.g. joined the
    // group later) and must not be counted. The group fallback applies
    // only to old-format reports with no map at all.
    const hasMap = Boolean(l.report.studentAttendance) && Object.keys(l.report.studentAttendance || {}).length > 0;
    // S8-155: with an attendance map, ONLY map membership counts — the
    // old studentId clause counted the student present (via the report's
    // overall status) in a lesson whose map never listed them.
    const inScope = hasMap
      ? l.report.studentAttendance?.[studentId] !== undefined
      : l.studentId === studentId ||
        (Boolean(groupId) && l.groupId === groupId);
    if (!inScope) return;
    bump(l.report.studentAttendance?.[studentId] || l.report.attendanceStatus);
  });
  // The lesson just saved: completed now, with the attendance recorded in
  // this report.
  if (currentLessonId && currentAttendance) bump(currentAttendance);
  return counts;
}
