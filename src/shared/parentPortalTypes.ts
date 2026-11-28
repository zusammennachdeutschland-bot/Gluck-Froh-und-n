/**
 * Parent portal — shared DTO types (pure types, no runtime dependencies).
 * Used by the teacher-side snapshot publisher, the parent page, and the
 * server resolver. The server DTO is an allowlist: NOTHING outside these
 * shapes ever leaves the server.
 */

/** One homework row as published by the teacher-side snapshot publisher. */
export interface ParentPortalHomeworkRow {
  /** Online-homework assignment id when linked, else null (open homework). */
  assignmentId: string | null;
  title: string;
  /** The actual written homework text (never answers / answer keys). */
  writtenText: string;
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

/** Teacher-published snapshot doc: Firestore parent_portal_snapshots/{studentId}. */
export interface ParentPortalSnapshotDoc {
  studentId: string;
  ownerUid: string;
  /** The student's current group id (lets the server query group homework). */
  groupId: string;
  student: { name: string; groupName: string };
  openHomework: ParentPortalHomeworkRow[];
  attendance: {
    present: number;
    absent: number;
    late: number;
    last: ParentPortalAttendanceEntry[];
  };
  nextLesson: { date: string; time: string; type: string; title: string } | null;
  payment: { status: string; amountDue: number };
  feedback: { text: string } | null;
  lastUpdatedAt: string;
}

/** One homework row in the server-built parent DTO. */
export interface ParentPortalHomeworkDtoRow {
  assignmentId: string | null;
  title: string;
  writtenText: string;
  deadline: string | null;
  done: boolean;
  scorePercent: number | null;
  attempts: number;
  completedAt: string | null;
  shortId: string | null;
}

/** The ONLY data a parent ever receives (POST /api/parent/resolve). */
export interface ParentPortalDto {
  student: { name: string; groupName: string };
  homework: ParentPortalHomeworkDtoRow[];
  attendance: {
    present: number;
    absent: number;
    late: number;
    last: ParentPortalAttendanceEntry[];
  };
  nextLesson: { date: string; time: string; type: string; title: string } | null;
  payment: { status: string; amountDue: number };
  feedback: { text: string } | null;
  lastUpdatedAt: string;
}

export function emptyParentPortalDto(): ParentPortalDto {
  return {
    student: { name: '', groupName: '' },
    homework: [],
    attendance: { present: 0, absent: 0, late: 0, last: [] },
    nextLesson: null,
    payment: { status: 'pending', amountDue: 0 },
    feedback: null,
    lastUpdatedAt: new Date().toISOString()
  };
}
