/**
 * One-tap certificate prefill (A7), extracted from
 * CreateCertificateModal (hang hunt team 5, 2026-12-24).
 *
 * StudentProfileModal / ArabicParentReportModal / LessonControlModal
 * only need this tiny builder until Abdo actually opens the create
 * flow; importing it from the modal module statically dragged the
 * whole certificate stack (CreateCertificateModal +
 * CertificatePreviewModal + certificateExportUtils + jspdf/
 * html2canvas chain) into the first-entry parse of Schedule/
 * Students/Finance/Settings and the first LessonControl open.
 * The modals are React.lazy now; this builder stays light.
 * CreateCertificateModal re-exports these names for compatibility.
 */
import type { CertificateLanguage, CertificateTypeKey } from '../types';
import { decideCertificateAttendance } from './certificateUtils';

export interface OneTapCertificatePrefill {
  type: CertificateTypeKey;
  language: CertificateLanguage;
  courseOrLevelTitle?: string;
  gradeOrScore?: string;
}

export interface OneTapCertificateInput {
  /** Academic level, e.g. the student's group level ('A1.2'). */
  level?: string;
  /** School grade / CEFR level, e.g. 'Grade 10' or 'A1'. */
  grade?: string;
  presentCount: number;
  lateCount: number;
  absentCount: number;
}

const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/**
 * Map a student's EXISTING data to prefilled certificate fields.
 * No new generator — the result feeds the existing
 * CreateCertificateModal flow (template pick + live preview +
 * PDF/WhatsApp share), so the teacher only confirms the template
 * and issues.
 * - Type follows attendance: 100% -> perfect_attendance, >=90% ->
 *   excellent_attendance, otherwise the general achievement type.
 * - Late counts as attended (the student was there).
 * - Title uses the academic level (group level first, else a CEFR
 *   grade); a plain school grade ('Grade 10') is NOT forced into
 *   the title — leaving it unset lets the modal fall back to its
 *   default title.
 */
export function buildOneTapCertificatePrefill(input: OneTapCertificateInput): OneTapCertificatePrefill {
  // F2: exact fraction — rounding minted perfect_attendance at
  // 199/200 and excellent_attendance at 89.6%.
  const { type: attendanceType, attendanceRate, attended, completed } =
    decideCertificateAttendance(input);
  const level = (input.level || '').trim();
  const grade = (input.grade || '').trim();
  const courseLevel = level || (CEFR_LEVELS.includes(grade) ? grade : '');
  return {
    type: attendanceType,
    language: 'de',
    courseOrLevelTitle: courseLevel ? `Deutschkurs ${courseLevel}` : undefined,
    gradeOrScore: attendanceRate !== null ? `${attendanceRate}% (${attended}/${completed})` : undefined
  };
}
