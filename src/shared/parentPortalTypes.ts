/**
 * Parent portal — shared DTO types (pure types, no runtime dependencies).
 * Used by the teacher-side snapshot publisher, the parent page, and the
 * server resolver. The server DTO is an allowlist: NOTHING outside these
 * shapes ever leaves the server.
 */
import type { HomeworkLinkedRecording } from './homeworkTypes.js';
import type { PaymentStatus } from '../types/index.js';
import { DEFAULT_PAYMENT_DUE_TIMING } from './paymentDueTiming.js';
import type { PaymentDueTiming } from './paymentDueTiming.js';
// Payment timing vocabulary lives in ./paymentDueTiming (single source of
// truth, shared with the teacher UI and the publisher). Re-exported here
// so snapshot/DTO shapes keep using the same names.
export type { PaymentDueTiming } from './paymentDueTiming.js';

/** One homework row as published by the teacher-side snapshot publisher. */
export interface ParentPortalHomeworkRow {
  /** Online-homework assignment id when linked, else null (open homework). */
  assignmentId: string | null;
  title: string;
  /** The actual written homework text (never answers / answer keys). */
  writtenText: string;
  /** Lesson date (YYYY-MM-DD) the homework was given — shown to the parent. */
  date: string | null;
  deadline: string | null;
  shortId: string | null;
  /** Done flag from the lesson report (studentHomeworkDone), when known. */
  done: boolean;
}

export interface ParentPortalAttendanceEntry {
  date: string;
  title?: string;
  status: 'present' | 'absent' | 'late';
}

/** One graded lesson row (dictation / exam, out of 10). */
export interface ParentPortalGradeEntry {
  date: string;
  title?: string;
  grade: number;
}

/** A skill bar (0-10) from the latest per-student performance record. */
export interface ParentPortalSkillEntry {
  key: string;
  value: number;
}

/** One past lesson recording (video link only — never a live join link). */
export interface ParentPortalRecordingEntry {
  date: string;
  title: string;
  /** Primary link: the primary provider's mirror URL (per
   * mirror_settings, default Dailymotion) when complete, else the other
   * provider's mirror URL when complete, else the Grain URL. */
  url: string;
  /**
   * Per-provider links (Dailymotion mirror, 2026-12-05). Optional:
   * snapshots published before this field exists carry {date, title,
   * url} only, and every reader must treat them as possibly undefined
   * — an old snapshot renders exactly as before, from `url` alone.
   * grainUrl is the raw Grain URL ('') when no Grain URL is known;
   * youtubeUrl / dailymotionUrl are set only when that provider has a
   * complete mirror; dailymotionEmbedUrl is the geo-player embed URL
   * (needs the teacher's Dailymotion player id) when a DM mirror exists.
   */
  grainUrl?: string;
  youtubeUrl?: string;
  dailymotionUrl?: string;
  dailymotionEmbedUrl?: string;
  /** Telegram mirror (Server 3) — t.me/c message link, set only when a
   *  complete Telegram mirror exists. Old snapshots lack it. */
  telegramUrl?: string;
  /**
   * Grain recording id behind this entry (R1-13, 2026-12-06). Lets the
   * server DTO resolve the CURRENT mirror state live at portal-request
   * time, so a mirror completed by the runner reaches parents without
   * waiting for the next teacher save/cancel publish. Never rendered;
   * old snapshots lack it (the DTO then keeps the snapshot URLs as-is).
   */
  grainRecordingId?: string;
}

/**
 * One payment-history entry in a published snapshot. Record-derived
 * entries (from Finance payment records) carry the record id, the lesson
 * ids the record covers, and the record creation time, so the MCP
 * get_payments_overview tool can return record-level detail (Push 17).
 * Report-derived entries carry only the lesson id. All three fields are
 * optional: snapshots published before Push 17 have {date, amount} only,
 * and every reader must treat them as possibly undefined. The parent DTO
 * (expressApp.ts) deliberately strips these back to {date, amount} —
 * parents never see record ids.
 */
export interface ParentPortalPaymentHistoryEntry {
  date: string;
  amount: number;
  id?: string;
  lessonIds?: string[];
  createdAt?: string;
  /**
   * Real Finance status of a RECORD-derived entry ('paid' by
   * construction — the publisher only emits paid records). Report-derived
   * entries omit it; readers must default to 'paid' (see
   * get_payments_overview). Push 19.
   */
  status?: PaymentStatus;
}

/**
 * When a student's payment is due: 'upfront' = at the start of the cycle,
 * 'on_completion' = when the cycle completes. The vocabulary (type,
 * DEFAULT_PAYMENT_DUE_TIMING, resolvePaymentDueTiming) lives in
 * ./paymentDueTiming — the single source of truth shared by the teacher
 * UI (W1) and the snapshot publisher (W2). The snapshot publisher
 * resolves it and the server DTO defaults old snapshots to
 * 'on_completion'. Defined here only as a re-export (see the top of
 * this file) so the publisher, the DTO builder and W1 share one
 * definition.
 */

/** Teacher-published snapshot doc: Firestore parent_portal_snapshots/{studentId}. */
export interface ParentPortalSnapshotDoc {
  studentId: string;
  ownerUid: string;
  /** The student's current group id (lets the server query group homework). */
  groupId: string;
  student: {
    name: string;
    groupName: string;
    /**
     * Student.grade (GradeLevel) as published by the teacher-side snapshot
     * publisher. Optional: old snapshots lack
     * it — all readers must treat it as possibly undefined. A CEFR value
     * (A1..C2) means the student has no school grade.
     */
    grade?: string | null;
  };
  openHomework: ParentPortalHomeworkRow[];
  attendance: {
    present: number;
    absent: number;
    late: number;
    /** Past lessons that were cancelled — excluded from the counts. */
    cancelled?: number;
    last: ParentPortalAttendanceEntry[];
  };
  nextLesson: { date: string; time: string; type: string; title: string } | null;
  payment: {
    status: string;
    amountDue: number;
    /**
     * Which payment timing applies to this student (W2). Optional: old
     * snapshots lack it — readers must default to 'on_completion'.
     */
    dueTiming?: PaymentDueTiming;
    /**
     * Whether money is due NOW (W2): true when a cycle is due, when the
     * student is per-lesson, or when timing is 'upfront' and the current
     * cycle has started. Optional: old snapshots lack it — the DTO
     * derives it from status/amountDue for those. NOTE: this is NOT the
     * same as status/amountDue — an 'on_completion' student mid-cycle
     * has status 'pending' and a one-slice amountDue with cycleDue false.
     */
    cycleDue?: boolean;
  };
  feedback: { text: string } | null;
  lastUpdatedAt: string;
  /** Payment-cycle position, null for per-lesson groups (no cycle). */
  cycle?: { current: number; total: number } | null;
  /** Newest-first dictation grades (/10, latest 3). */
  dictationGrades?: ParentPortalGradeEntry[];
  /** Newest-first exam grades (/10, latest 2). */
  examGrades?: ParentPortalGradeEntry[];
  /** Newest-first homework grades (/10, latest 3) — set when the previous
   * homework was done. */
  homeworkGrades?: ParentPortalGradeEntry[];
  /** Latest academic level + date + trend of the last 4 lessons (1-5). */
  level?: { current: string; date: string; trend: number[] } | null;
  /** Skill bars (0-10) from the latest performance record. */
  skills?: ParentPortalSkillEntry[] | null;
  /** What was taught in the newest reported lesson. */
  taught?: string | null;
  /** Next lessons (first = nextLesson), up to 3. */
  nextLessons?: { date: string; time: string; type: string; title: string }[];
  /** Newest lesson where this student paid. */
  lastPayment?: { date: string; amount: number } | null;
  /** Last 5 payments (date + amount), newest first, max 5.
   * lastPayment is always paymentHistory[0] when present. Record-derived
   * entries also carry id / lessonIds / createdAt (see
   * ParentPortalPaymentHistoryEntry); old snapshots have date+amount only. */
  paymentHistory?: ParentPortalPaymentHistoryEntry[];
  /** Homework completion over the last 10 countable lessons. */
  homeworkCompletion?: { done: number; total: number } | null;
  /** Past lesson recordings (video links only), newest first, max 20. */
  recordings?: ParentPortalRecordingEntry[];
  /**
   * Per-student B1/B2 course unlocks (MCP `open_level_for_student`, W5).
   * Published by the teacher-side snapshot publisher from the teacher's
   * local courseLevelUnlocks store, so the unlock reaches the parent's
   * browser through the snapshot (the parent never shares the teacher's
   * localStorage). Optional: snapshots published before this field exist
   * lack it — all readers must default to [] (locked).
   */
  openCourseLevels?: ('B1' | 'B2')[];
}

/** One homework row in the server-built parent DTO. */
export interface ParentPortalHomeworkDtoRow {
  assignmentId: string | null;
  title: string;
  writtenText: string;
  /** Lesson/assignment date (YYYY-MM-DD) — shown to the parent. */
  date: string | null;
  deadline: string | null;
  done: boolean;
  scorePercent: number | null;
  attempts: number;
  completedAt: string | null;
  shortId: string | null;
  /** Linked past-lesson recording (B7) — the portal shows "watch first,
   * then solve" only when this is set. Same shape as HomeworkLinkedRecording
   * in homeworkTypes.ts; the server copies it field-by-field (allowlist). */
  linkedRecording?: HomeworkLinkedRecording;
}

/** The ONLY data a parent ever receives (POST /api/parent/resolve). */
export interface ParentPortalDto {
  student: { name: string; groupName: string };
  homework: ParentPortalHomeworkDtoRow[];
  attendance: {
    present: number;
    absent: number;
    late: number;
    /** Past lessons that were cancelled — excluded from the counts. */
    cancelled?: number;
    last: ParentPortalAttendanceEntry[];
  };
  nextLesson: { date: string; time: string; type: string; title: string } | null;
  payment: {
    status: string;
    amountDue: number;
    /**
     * Which payment timing applies (W2) — passed through from the
     * snapshot; old snapshots lack it, so the DTO defaults to
     * 'on_completion'.
     */
    dueTiming?: PaymentDueTiming;
    /**
     * Whether money is due NOW (W2) — passed through from the snapshot;
     * old snapshots lack it, so the DTO derives it from
     * status/amountDue (due when an amount is owed and the status is
     * neither 'paid' nor 'exempted'). NOT the same as status/amountDue:
     * an 'on_completion' student mid-cycle is 'pending' with a one-slice
     * amountDue and cycleDue false.
     */
    cycleDue?: boolean;
  };
  feedback: { text: string } | null;
  lastUpdatedAt: string;
  cycle?: { current: number; total: number } | null;
  dictationGrades?: ParentPortalGradeEntry[];
  examGrades?: ParentPortalGradeEntry[];
  homeworkGrades?: ParentPortalGradeEntry[];
  level?: { current: string; date: string; trend: number[] } | null;
  skills?: ParentPortalSkillEntry[] | null;
  taught?: string | null;
  nextLessons?: { date: string; time: string; type: string; title: string }[];
  lastPayment?: { date: string; amount: number } | null;
  /** Last 5 payments (date + amount), newest first, max 5.
   * Absent on old snapshots — the page falls back to lastPayment.
   * The server DTO strips this to {date, amount} only (no record ids). */
  paymentHistory?: ParentPortalPaymentHistoryEntry[];
  homeworkCompletion?: { done: number; total: number } | null;
  recordings?: ParentPortalRecordingEntry[];
  /** Telegram (Server 3) — the family's invite link for the group's
   *  private channel, served server-side only. Null until the runner
   *  creates it. */
  telegramInviteLink?: string | null;
}

export function emptyParentPortalDto(): ParentPortalDto {
  return {
    student: { name: '', groupName: '' },
    homework: [],
    attendance: { present: 0, absent: 0, late: 0, last: [] },
    nextLesson: null,
    payment: { status: 'pending', amountDue: 0, dueTiming: DEFAULT_PAYMENT_DUE_TIMING, cycleDue: false },
    feedback: null,
    lastUpdatedAt: new Date().toISOString()
  };
}
