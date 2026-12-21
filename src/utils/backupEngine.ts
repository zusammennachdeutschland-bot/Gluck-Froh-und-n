import { 
  Student, Group, Lesson, PaymentRecord, NotificationItem, 
  TeacherProfile, NotificationSettings, InspirationSettings, InspirationMessage, TodoItem,
  CertificateRecord, SchoolSettings, StageManager, StageSecretary, VisitRecord, BookletObservation,
  WeeklyPlanStatusRecord, StageReportRecord, StageFollowUpRecord, Complaint, StudentActionPlan,
  Teacher, ParentComplaint, HodGermanStudent, AICertificateBackground, SchoolNote,
  FinanceAccount, FinanceCategory, FinanceTransaction, FinanceRecurring, FinanceInstallment,
  RecentlyDeletedData, PurgedRecordTombstone, GrainGroupLearningRecord
} from '../types';
import { LernstudioSet } from '../types/lernstudio';
import { normalizeLernstudioSet } from '../shared/grammarEngine';
import { stableStringify } from './gradesNudge';
import { formatLocalDate, normalizeDateToISO, parseHumanNumber } from './timeUtils';
export { parseHumanNumber };
import { DEFAULT_LERNSTUDIO_SETS } from '../data/defaultLernstudioSets';
import { DEFAULT_NOTIFICATION_SETTINGS, INITIAL_INSPIRATION_SETTINGS } from '../data/initialData';
import {
  mergeEntities,
  mergeRecentlyDeleted,
  mergePurgedTombstones,
  mergeDismissedDashboardLessons,
  enforcePurgedTombstonesOnWorkspace,
  isExplicitlyRestoredAfterPurge,
  parseTimestampMs,
  WorkspaceMutableState
} from '../services/sync/mergeEngine';
import { sanitizeEntityForGrainPrivacy, sanitizeGrainLessonMetadata, sanitizeGrainGroupLearningRecord } from '../services/grainService';
import { storage } from '../services/storageService';
import { isDispatchedSentKey } from './whatsappQueueUtils';
import { sanitizeBackupLocalState } from '../services/backupLocalState';
import { normalizeDigits } from './phoneUtils';


/** R20-data10: an ISO-string / numeric-string updatedAt is a real
 * timestamp — parse it instead of re-stamping Date.now(), which made
 * every restored record win LWW merges over newer edits. */
export function parseUpdatedAt(val: unknown, fallback: number = Date.now()): number {
  // R20P2-15: epoch SECONDS (1735689600) is not milliseconds — as ms
  // it lands in 1970 and loses every merge. Values in the plausible
  // seconds range are scaled up.
  const scale = (n: number): number => (n >= 1e9 && n < 1e11 ? Math.round(n * 1000) : n);
  // Round2-D: a far-future updatedAt in a backup won every merge
  // forever after restore (same poison parseTimestampMs now guards
  // on the sync path). Beyond clock skew it is not evidence: fall
  // back like an invalid stamp.
  const sane = (ms: number): number =>
    ms > 0 && ms <= Date.now() + 5 * 60 * 1000 ? ms : fallback;
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return sane(scale(val));
  if (typeof val === 'string' && val.trim()) {
    const t = normalizeDigits(val.trim()); // R23R19: Arabic-digit dates
    if (/^\d+(\.\d+)?$/.test(t)) { const n = Number(t); if (n > 0) return sane(scale(n)); }
    // R23R11: Date.parse is wildly lenient — 'junk2' parses as a
    // 2001 date, so a corrupt updatedAt became a real (old) stamp
    // and beat the createdAt fallback in dedupe/merge comparisons.
    // Only date-shaped strings may parse.
    const dateShaped = /^\d{4}[-/]\d{1,2}[-/]\d{1,2}([T ].*)?$/.test(t)
      || /^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}([T ].*)?$/.test(t)
      || /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s/i.test(t)
      || /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4}/i.test(t)
      || /^\d{1,2}\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}/i.test(t);
    if (!dateShaped) return fallback;
    // R23R18: Egyptian/German DD/MM/YYYY (and DD.MM.YYYY) — Date.parse
    // read 05/06 as May 6 and rejected 21/12 outright (fallback "now"
    // let a stale copy win every merge). Day-first, validated.
    const dmy = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (dmy) {
      const [, dd, mo, yyyy, hh, mi, ss] = dmy;
      // R23R19: DD/MM/YY — 2-digit year fell back to "now".
      const year = yyyy.length === 2
        ? (Number(yyyy) >= 70 ? 1900 + Number(yyyy) : 2000 + Number(yyyy))
        : Number(yyyy);
      const dt = new Date(year, Number(mo) - 1, Number(dd),
        Number(hh || 0), Number(mi || 0), Number(ss || 0));
      if (dt.getDate() !== Number(dd) || dt.getMonth() !== Number(mo) - 1) return fallback;
      return sane(dt.getTime());
    }
    const parsed = Date.parse(t);
    if (Number.isFinite(parsed) && parsed > 0) return sane(parsed);
  }
  return fallback;
}

/** R20-data11: free-text Arabic term -> canonical term, preserving
 * unknown strings. Team35: canonical form is the app's own
 * 'Term 1'/'Term 2'/'Term 3' (ACADEMIC_TERMS, currentTerm default,
 * complaint/visit term filters) — the old 'term1' id matched no
 * filter option and no newly-created record after a restore. */
export function normalizeTermValue(val: unknown): string {
  if (typeof val !== 'string' || !val.trim()) return 'Term 1';
  const t = normalizeDigits(val.trim());
  if (/^term\s*1$/i.test(t)) return 'Term 1';
  if (/^term\s*2$/i.test(t)) return 'Term 2';
  if (/^term\s*3$/i.test(t) || t === 'summer') return 'Term 3';
  // R23R11: Arabic-digit terms ('الترم ٢'), the third term
  // (الثالث/التالت/third/3rd) never canonicalized; and unanchored
  // term\s*1 / 1st substrings turned 'Term 12' / '21st' into Term 1.
  if (/الثالث|التالت|ثالث|\bthird\b|\b3rd\b/i.test(t)) return 'Term 3';
  // R20P2-15: Egyptian colloquial forms ('الترم التاني', 'الفصل التاني').
  if (/الثاني|التاني|التانى|ثاني|\bsecond\b|term\s*2(?!\d)|\b2nd\b/i.test(t)) return 'Term 2';
  if (/الأول|الاول|الأولى|الاولى|\bfirst\b|term\s*1(?!\d)|\b1st\b/i.test(t)) return 'Term 1';
  if (/(?:الترم|الفصل|term)\s*([123])(?!\d)/i.test(t)) {
    return `Term ${t.match(/(?:الترم|الفصل|term)\s*([123])(?!\d)/i)![1]}`;
  }
  if (/صيف|صيفي|summer/i.test(t)) return 'Term 3';
  // R23R18: bare digit / Arabic digit / T1 / semester N spellings
  // never canonicalized and matched no term filter after restore.
  if (/^[123]$/.test(t)) return `Term ${t}`;
  const bare = t.match(/^(?:t|semester)\s*([123])$/i);
  if (bare) return `Term ${bare[1]}`;
  // R23R19: term-1 / term_1 / T-1 / term 01 / 01 / "Term One"
  // never canonicalized and matched no term filter after restore.
  const dashed = t.match(/^(?:term|semester)[-_\s]*0?([123])$/i)
    || t.match(/^t[-_]([123])$/i) || t.match(/^0([123])$/);
  if (dashed) return `Term ${dashed[1]}`;
  const word = t.match(/^(?:term|semester)\s+(one|two|three)$/i);
  if (word) return `Term ${({ one: 1, two: 2, three: 3 } as Record<string, number>)[word[1].toLowerCase()]}`;
  // R23R20: term-one / semester-two / Term I / bare II-III /
  // trimester N never canonicalized and matched no term filter.
  const dashedWord = t.match(/^(?:term|semester|trimester)[-_\s]+(one|two|three)$/i);
  if (dashedWord) return `Term ${({ one: 1, two: 2, three: 3 } as Record<string, number>)[dashedWord[1].toLowerCase()]}`;
  const trimester = t.match(/^trimester[-_\s]*0?([123])$/i);
  if (trimester) return `Term ${trimester[1]}`;
  const roman = t.match(/^(?:(?:term|semester)[-_\s]*)?(i{1,3})$/i);
  if (roman && (t.length > roman[1].length || roman[1].length > 1)) {
    return `Term ${roman[1].length}`;
  }
  return t;
}

/** R23R10: legacy archived:true (status left 'active') is archived —
 * normalize at restore ingress so status-only checks everywhere else
 * cannot resurrect the record. Status variants ('ARCHIVED',
 * ' archived ') and junk status objects canonicalize too; the flag
 * stays in sync both ways. deleted:'false' (string) is not deleted. */
export function normalizeArchivedState(rec: any): { status: 'active' | 'archived'; archived: boolean; deleted: boolean } {
  const statusNorm = typeof rec?.status === 'string'
    ? rec.status.trim().toLowerCase() : '';
  // R23R31: Arabic status spellings (محذوف/مؤرشف) restored
  // live/active — only the English status words were honoured.
  const statusArchived = statusNorm === 'archived'
    || statusNorm === 'مؤرشف' || statusNorm === 'مؤرشفة'
    // R23R33: German archiviert / retired restored active.
    || statusNorm === 'archiviert' || statusNorm === 'retired'
    // R23R34: shelved / in_archive / في الأرشيف restored active.
    || statusNorm === 'shelved' || statusNorm === 'in_archive'
    || statusNorm === 'في الأرشيف'
    // R23R35: archive/in-archive/archiv/abgelegt/مؤرشفه/بالأرشيف
    // restored active.
    || ['archive', 'in-archive', 'archiv', 'abgelegt', 'مؤرشفه',
      'بالأرشيف'].includes(statusNorm);
  // R23R17: archived:'true' / deleted:'True' (string spellings)
  // restored active/live — only the boolean flag was honoured.
  // R23R20: isArchived (the Lernstudio/express spelling),
  // status:'deleted' and yes/on/y flag spellings restored
  // active/live too — archived records must never resurrect.
  // R23R21: isDeleted (the sync spelling) and numeric-string '1'
  // restored live too.
  const boolish = (v: unknown): boolean =>
    v === true || v === 1
    || (typeof v === 'string'
      // R23R34: Arabic/German yes (نعم/ايوه/ja) and the self-word
      // spellings (deleted:'deleted', archived:'archived')
      // restored live/active — the shared guard knew نعم already.
      && ['true', 'yes', 'on', 'y', '1', 'نعم', 'ايوه', 'أيوه', 'ja',
        'deleted', 'archived'].includes(v.trim().toLowerCase()));
  // R23R22: archivedAt/deletedAt timestamps (the other common
  // spelling of the same fact) restored live — a non-empty stamp
  // is an archive/delete that happened, whatever status says.
  const hasStamp = (v: unknown): boolean =>
    (typeof v === 'number' && Number.isFinite(v) && v > 0)
    || (typeof v === 'string' && v.trim() !== ''
      && !['0', 'false', 'null', 'undefined'].includes(v.trim().toLowerCase()));
  // R23R31: deletedFlag/archivedFlag/tombstone/isTombstone field
  // spellings restored live/active too.
  const archived = boolish(rec?.archived) || boolish(rec?.isArchived)
    || boolish(rec?.archivedFlag)
    || boolish(rec?.isRetired) || boolish(rec?.retired)
    // R23R34: shelved flag / archiveDate stamp restored active.
    || boolish(rec?.isShelved) || boolish(rec?.shelved)
    // R23R35: snake_case is_archived/archived_at restored active.
    || boolish(rec?.is_archived)
    || statusArchived || hasStamp(rec?.archivedAt)
    || hasStamp(rec?.archived_at)
    || hasStamp(rec?.retiredAt) || hasStamp(rec?.archiveDate);
  // R23R32: trashed/removed/purged/erased/void spellings (status,
  // flag and *At stamp forms) restored live — the same delete fact
  // under its other common names. cancelled/hidden/disabled stay
  // undecided (product calls).
  // R23R33: gone/wiped/destroyed/disposed/expunged, German
  // gelöscht/entfernt and Arabic اتمسح/اتحذف/ممسوح (status, flag
  // and *At stamp forms) restored live the same way.
  const statusDeleted = ['deleted', 'محذوف', 'محذوفة', 'trashed',
    'removed', 'purged', 'erased', 'void', 'voided', 'gone', 'wiped',
    'destroyed', 'disposed', 'expunged', 'gelöscht', 'entfernt',
    'اتمسح', 'اتحذف', 'ممسوح',
    // R23R34: soft_deleted (all separators — the codebase's own
    // term), discarded, in_trash/trash, Arabic اتشال/انحذف/
    // تم حذفه and German vernichtet restored live.
    'soft_deleted', 'soft-deleted', 'soft deleted', 'discarded',
    'in_trash', 'trash', 'اتشال', 'انحذف', 'تم حذفه',
    'vernichtet',
    // R23R35: bin/recycle family, Arabic سلة المهملات/في السلة/
    // تم مسحه and German Papierkorb/geloescht restored live.
    'binned', 'in_bin', 'recycle_bin', 'recycled',
    'سلة المهملات', 'في السلة', 'تم مسحه', 'papierkorb',
    'im papierkorb', 'geloescht'].includes(statusNorm);
  return {
    status: archived ? 'archived' : 'active',
    archived,
    deleted: boolish(rec?.deleted) || boolish(rec?.isDeleted)
      || boolish(rec?.deletedFlag) || boolish(rec?.tombstone)
      || boolish(rec?.isTombstone)
      || boolish(rec?.isTrashed) || boolish(rec?.trashed)
      || boolish(rec?.isRemoved) || boolish(rec?.removed)
      || boolish(rec?.isVoid) || boolish(rec?.voided)
      || boolish(rec?.isGone) || boolish(rec?.gone)
      || boolish(rec?.isWiped) || boolish(rec?.wiped)
      || boolish(rec?.isDestroyed) || boolish(rec?.destroyed)
      || boolish(rec?.isDisposed) || boolish(rec?.disposed)
      // R23R34: discarded/inTrash flags and discardedAt/
      // deletionDate/dateDeleted stamps restored live.
      || boolish(rec?.isDiscarded) || boolish(rec?.discarded)
      || boolish(rec?.inTrash) || boolish(rec?.isInTrash)
      // R23R35: snake_case is_deleted and bin/recycle flags and
      // deleted_at/soft_deleted_at/binnedAt/recycledAt stamps
      // restored live.
      || boolish(rec?.is_deleted)
      || boolish(rec?.isBinned) || boolish(rec?.binned)
      || boolish(rec?.inBin) || boolish(rec?.isRecycled)
      || statusDeleted || hasStamp(rec?.deletedAt)
      || hasStamp(rec?.deleted_at) || hasStamp(rec?.soft_deleted_at)
      || hasStamp(rec?.binnedAt) || hasStamp(rec?.recycledAt)
      || hasStamp(rec?.trashedAt) || hasStamp(rec?.removedAt)
      || hasStamp(rec?.purgedAt) || hasStamp(rec?.erasedAt)
      || hasStamp(rec?.voidedAt) || hasStamp(rec?.goneAt)
      || hasStamp(rec?.wipedAt) || hasStamp(rec?.destroyedAt)
      || hasStamp(rec?.disposedAt) || hasStamp(rec?.discardedAt)
      || hasStamp(rec?.deletionDate) || hasStamp(rec?.dateDeleted),
  };
}

/** R20-data6: one record per id. Renaming the duplicate at boot
 * orphaned every reference; keeping both broke merge maps.
 * R20-fix3 (army16 P3-5): the winner is the NEWEST copy, not the
 * first — a duplicated backup whose later copy is the newer edit (or
 * a deleted:true tombstone) used to restore the stale first copy and
 * resurrect a soft-deleted record in replace mode. Tombstone wins
 * ties; position stays at the first occurrence (deterministic). */
export function dedupeById<T extends { id?: unknown; updatedAt?: unknown; createdAt?: unknown; deleted?: unknown }>(arr: T[]): T[] {
  const indexById = new Map<string, number>();
  const out: T[] = [];
  // R23R11: a junk updatedAt hid a valid createdAt (parse fallback 0
  // won the comparison slot), so the stale duplicate beat the newer
  // copy. Fall through to createdAt when updatedAt is unparseable.
  const stampOf = (item: T): number =>
    parseUpdatedAt(item?.updatedAt, 0) || parseUpdatedAt(item?.createdAt, 0);
  const isTombstone = (item: T): boolean =>
    item?.deleted === true || item?.deleted === 1
    // R23R17: deleted:'True' lost ties to the live copy.
    // R23R20: deleted:'yes'/'on' and status:'deleted' too (the
    // spellings normalizeArchivedState now accepts).
    // R23R21: isDeleted / deleted:'1' too.
    || (item as any)?.isDeleted === true || (item as any)?.isDeleted === 1
    // R23R22: isDeleted:'yes' and a deletedAt stamp lost ties too.
    || (typeof (item as any)?.isDeleted === 'string'
      && ['true', 'yes', 'on', 'y', '1'].includes((item as any).isDeleted.trim().toLowerCase()))
    || (typeof (item as any)?.deletedAt === 'number' && (item as any).deletedAt > 0)
    // R23R23: deletedAt:'0'/'false'/'null' is not a stamp (the
    // normalizeArchivedState rule) — it counted as a tombstone here
    // and beat the live copy on a tie.
    || (typeof (item as any)?.deletedAt === 'string' && (item as any).deletedAt.trim() !== ''
      && !['0', 'false', 'null', 'undefined'].includes((item as any).deletedAt.trim().toLowerCase()))
    || (typeof item?.deleted === 'string'
      && ['true', 'yes', 'on', 'y', '1'].includes(item.deleted.trim().toLowerCase()))
    // R23R31: deletedFlag/tombstone and Arabic محذوف lost ties too.
    || normalizeArchivedState(item).deleted
    || (typeof (item as any)?.status === 'string'
      && (item as any).status.trim().toLowerCase() === 'deleted');
  for (const item of arr) {
    const id = typeof item?.id === 'string' ? item.id.trim() : (typeof item?.id === 'number' && Number.isFinite(item.id) ? String(item.id) : '');
    if (!id) { out.push(item); continue; }
    // Team25: a numeric id (homework/todos/zoom rows pass raw) must
    // become the string every merge map / reference uses, or the same
    // record keys differently in different collections. Round2-D:
    // a whitespace id keyed differently too (' s1' vs 's1' both
    // survived dedupe, then merge maps collapsed them arbitrarily).
    const normalizedItem = item?.id === id ? item : { ...item, id };
    const existingIdx = indexById.get(id);
    if (existingIdx === undefined) {
      indexById.set(id, out.length);
      out.push(normalizedItem);
      continue;
    }
    const existing = out[existingIdx];
    const itemStamp = stampOf(item);
    const existingStamp = stampOf(existing);
    const itemWins = itemStamp > existingStamp
      // R23R11: deleted:'true'/1 tombstones (the spellings
      // normalizeArchivedState accepts) lost ties to the live copy.
      || (itemStamp === existingStamp && isTombstone(item) && !isTombstone(existing))
      // R23R23: an archived duplicate lost the tie to the live copy
      // (order-dependent resurrection; archived never resurrects).
      // A tombstone still outranks an archived copy.
      || (itemStamp === existingStamp && !isTombstone(existing)
        && normalizeArchivedState(item).archived
        && !normalizeArchivedState(existing).archived);
    if (itemWins) out[existingIdx] = normalizedItem;
  }
  return out;
}

/** R20P2-8: inline data: avatars are capped in TOTAL, not only per
 * student — ~7 large photos produced a backup over the 25MB import
 * limit (unrestorable) and bloated dl_students. Largest avatars are
 * dropped first until the total fits the budget. Pure. */
export const INLINE_AVATAR_TOTAL_BUDGET_CHARS = 8_000_000;
/** R20-fix3 (army16 P3-6): the 8 MB budget above is an EXPORT guard
 * (new backups must stay restorable). On IMPORT the file already
 * passed the 25 MB gate and dl_students lives in IndexedDB (the
 * localStorage mirror is capped/skipped at 512 KB), so capping a
 * 15 MB older backup at 8 MB silently deleted student photos that
 * already fit. Import only caps above this storage-driven ceiling,
 * and the validator reports how many photos were dropped. */
export const INLINE_AVATAR_IMPORT_BUDGET_CHARS = 20_000_000;
export function capInlineAvatars<T extends { avatarUrl?: unknown }>(
  students: T[],
  totalBudget: number = INLINE_AVATAR_TOTAL_BUDGET_CHARS
): T[] {
  const list = Array.isArray(students) ? students : [];
  // Team25: a NaN budget made `total <= budget` always false and
  // dropped EVERY inline avatar; negative is the export loop's
  // explicit strip-all (budget 0), anything else falls back.
  if (!Number.isFinite(totalBudget) || totalBudget < 0) {
    totalBudget = INLINE_AVATAR_TOTAL_BUDGET_CHARS;
  }
  // R23R9: the data: scheme is case-insensitive (and URL parsing
  // strips leading whitespace) — 'DATA:image/…' avatars escaped
  // the cap entirely and bloated the backup past the import limit.
  const sizes = list.map(st => (typeof st?.avatarUrl === 'string' && /^\s*data:/i.test(st.avatarUrl) ? st.avatarUrl.length : 0));
  let total = sizes.reduce((a, b) => a + b, 0);
  if (total <= totalBudget) return list;
  const order = sizes.map((size, i) => ({ size, i })).filter(x => x.size > 0).sort((a, b) => b.size - a.size);
  const drop = new Set<number>();
  for (const { size, i } of order) {
    if (total <= totalBudget) break;
    drop.add(i); total -= size;
  }
  return list.map((st, i) => (drop.has(i) ? { ...st, avatarUrl: undefined } : st));
}

export const MAX_BACKUP_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25MB max backup file size (#14)

export function isBackupFileSizeValid(sizeBytes: number): boolean {
  return typeof sizeBytes === 'number' && !isNaN(sizeBytes) && sizeBytes >= 0 && sizeBytes <= MAX_BACKUP_FILE_SIZE_BYTES;
}

// X-P2-7: serialize a backup payload COMPACTLY (no pretty-print whitespace,
// which inflated exports) and measure its exact on-disk size BEFORE anything
// is written, so a backup that import would refuse (> MAX_BACKUP_FILE_SIZE_BYTES)
// is never exported successfully in the first place. Size is measured in
// UTF-8 bytes — the real file size — which is >= the char length the import
// gate checks, so anything that passes this export check is guaranteed
// importable.
export function serializeBackupPayload(payload: unknown): { jsonString: string; sizeBytes: number } {
  const jsonString = JSON.stringify(payload);
  const sizeBytes = typeof TextEncoder !== 'undefined'
    ? new TextEncoder().encode(jsonString).length
    : jsonString.length;
  return { jsonString, sizeBytes };
}

export function checkBackupPayloadSize(payload: unknown): { jsonString: string; sizeBytes: number; exportable: boolean } {
  const { jsonString, sizeBytes } = serializeBackupPayload(payload);
  return { jsonString, sizeBytes, exportable: isBackupFileSizeValid(sizeBytes) };
}

export type BackupCategory = 
  | 'students'
  | 'groups'
  | 'attendance'
  | 'homework'
  | 'exams'
  | 'financial'
  | 'schedule'
  | 'school_hod'
  | 'availability'
  | 'settings'
  | 'templates'
  | 'meeting_links'
  | 'reports'
  | 'dashboard'
  | 'notifications'
  | 'certificates'
  | 'school_notes'
  | 'lernstudio';

export const ALL_BACKUP_CATEGORIES: { id: BackupCategory; labelKey: string; labelEn: string; labelAr: string; labelDe: string; icon: string; descriptionEn: string; descriptionAr: string }[] = [
  { id: 'students', labelKey: 'students', labelEn: 'Students', labelAr: 'الطلاب', labelDe: 'Schüler', icon: 'User', descriptionEn: 'All student profiles, parents, & notes', descriptionAr: 'جميع ملفات الطلاب وأولياء الأمور والملاحظات' },
  { id: 'groups', labelKey: 'groups', labelEn: 'Groups', labelAr: 'المجموعات', labelDe: 'Gruppen', icon: 'Users', descriptionEn: 'Groups, schedules, packages, & prices', descriptionAr: 'المجموعات والمواعيد والأسعار والحيّز الزمني' },
  { id: 'attendance', labelKey: 'attendance', labelEn: 'Attendance Records', labelAr: 'سجلات الحضور', labelDe: 'Anwesenheitsdaten', icon: 'CheckSquare', descriptionEn: 'Detailed attendance status per lesson', descriptionAr: 'سجلات الحضور والغياب والتأخير للحصص' },
  { id: 'homework', labelKey: 'homework', labelEn: 'Homework Records', labelAr: 'سجلات الواجبات', labelDe: 'Hausaufgabendaten', icon: 'BookOpen', descriptionEn: 'Homework completion & assignments', descriptionAr: 'سجلات متابعة وتسليم الواجبات المنزلية' },
  { id: 'exams', labelKey: 'exams', labelEn: 'Exams & Quiz Scores', labelAr: 'الدرجات والاختبارات', labelDe: 'Prüfungen & Testergebnisse', icon: 'Award', descriptionEn: 'Quiz, exam, and participation scores', descriptionAr: 'درجات الاختبارات القصيرة والامتحانات والتفاعل' },
  { id: 'financial', labelKey: 'financial', labelEn: 'Financial Records & Payments', labelAr: 'المدفوعات والسجلات المالية', labelDe: 'Finanzdaten & Zahlungen', icon: 'DollarSign', descriptionEn: 'Payment transactions, dues, & balances', descriptionAr: 'سجلات الدفع والرسوم المستحقة والمتحصلات' },
  { id: 'schedule', labelKey: 'schedule', labelEn: 'Schedule & Lessons', labelAr: 'الجدول والحصص', labelDe: 'Zeitplan & Lektionen', icon: 'Calendar', descriptionEn: 'Scheduled, completed, & past lessons', descriptionAr: 'جميع الحصص المجدولة والمكتملة والتاريخية' },
  { id: 'lernstudio', labelKey: 'lernstudio', labelEn: 'Lernstudio Sets & Vocab', labelAr: 'مجموعات Lernstudio والمفردات', labelDe: 'Lernstudio-Sets & Vokabeln', icon: 'Gamepad2', descriptionEn: 'Custom vocabulary sets, items, & exercises', descriptionAr: 'مجموعات المفردات والكلمات والتمارين المخصصة' },
  { id: 'school_hod', labelKey: 'school_hod', labelEn: 'School & HOD Hub', labelAr: 'إدارة المدرسة ورئيس القسم', labelDe: 'Schule & Fachleiter-Hub', icon: 'GraduationCap', descriptionEn: 'School, stage managers, secretaries, visits, reports, follow-ups, complaints, action plans, & weekly plans', descriptionAr: 'بيانات المدرسة، مديري المراحل، السكرتيرات، الزيارات والتوجيه، التقارير والمتابعة، الشكاوى، وخطط علاج الطلاب' },
  { id: 'school_notes', labelKey: 'school_notes', labelEn: 'School & Lesson Notes', labelAr: 'ملاحظات الحصص والفصول والطلاب', labelDe: 'Schul- & Lektionsnotizen', icon: 'FileText', descriptionEn: 'All class, student, and lesson notes', descriptionAr: 'جميع ملاحظات الفصول والطلاب والحصص المدرسية' },
  { id: 'certificates', labelKey: 'certificates', labelEn: 'Certificates & Honors', labelAr: 'الشهادات والتكريمات', labelDe: 'Zertifikate & Ehrungen', icon: 'Trophy', descriptionEn: 'All issued certificates & student honors', descriptionAr: 'سجلات وتواريخ وتفاصيل جميع الشهادات والتكريمات' },
  { id: 'availability', labelKey: 'availability', labelEn: 'Teacher Working Hours', labelAr: 'ساعات العمل والإتاحة', labelDe: 'Arbeitszeiten des Lehrers', icon: 'Clock', descriptionEn: 'Weekly working hours & availability rules', descriptionAr: 'ساعات العمل الأسبوعية وأيام العطلات' },
  { id: 'settings', labelKey: 'settings', labelEn: 'App Settings', labelAr: 'إعدادات التطبيق', labelDe: 'App-Einstellungen', icon: 'Settings', descriptionEn: 'Theme, language, currency, & profile details', descriptionAr: 'اللغة والمظهر والعملة وملف المعلم' },
  { id: 'templates', labelKey: 'templates', labelEn: 'WhatsApp Message Templates', labelAr: 'قوالب واتساب', labelDe: 'WhatsApp-Nachrichtenvorlagen', icon: 'MessageSquare', descriptionEn: 'Custom messaging templates for parents', descriptionAr: 'قوالب الرسائل المخصصة لأولياء الأمور' },
  { id: 'meeting_links', labelKey: 'meeting_links', labelEn: 'Meeting Links (Zoom / Meet)', labelAr: 'روابط الاجتماعات (زوم / ميت)', labelDe: 'Meeting-Links (Zoom / Meet)', icon: 'Video', descriptionEn: 'Default Zoom & Google Meet links', descriptionAr: 'روابط زوم وجوجل ميت الافتراضية' },
  { id: 'reports', labelKey: 'reports', labelEn: 'Reports & Statistics', labelAr: 'التقارير والإحصائيات', labelDe: 'Berichte & Statistiken', icon: 'FileText', descriptionEn: 'Generated parent summaries & reports', descriptionAr: 'تقارير الحصص والملخصات المطبوعة' },
  { id: 'dashboard', labelKey: 'dashboard', labelEn: 'Dashboard Preferences', labelAr: 'تفضيلات الشاشة الرئيسية', labelDe: 'Dashboard-Einstellungen', icon: 'Layout', descriptionEn: 'Dismissed widget cards & layout options', descriptionAr: 'إعدادات البطاقات والخيارات المعروضة' },
  { id: 'notifications', labelKey: 'notifications', labelEn: 'Notifications & Reminders', labelAr: 'الإشعارات والتذكيرات', labelDe: 'Benachrichtigungen & Erinnerungen', icon: 'Bell', descriptionEn: 'Notification logs & reminder rules', descriptionAr: 'سجل التنبيهات وإعدادات التذكير' },
];

export interface SmartBackupPayload {
  app: 'TeacherAssistant';
  version: string;
  timestamp: string;
  backupType: 'Full' | 'Partial';
  encrypted: boolean;
  categories: BackupCategory[];
  counts: {
    students: number;
    groups: number;
    lessons: number;
    attendance: number;
    homework: number;
    exams: number;
    payments: number;
    notifications: number;
    todos: number;
    lernstudioSets?: number;
    certificates?: number;
    schoolRecords?: number;
    schoolNotes?: number;
    stageManagers?: number;
    stageSecretaries?: number;
    visitRecords?: number;
    weeklyPlans?: number;
    stageReports?: number;
    stageFollowUps?: number;
    staffAttendance?: number;
    complaints?: number;
    actionPlans?: number;
    financeAccounts?: number;
    financeTransactions?: number;
    [key: string]: number | undefined;
  };
  metadata?: {
    teacherName?: string;
    totalRecords?: number;
    estimatedSizeKb?: number;
  };
  encryptedData?: string;
  data?: {
    profile?: TeacherProfile;
    schoolSettings?: SchoolSettings;
    groups?: Group[];
    students?: Student[];
    lessons?: Lesson[];
    payments?: PaymentRecord[];
    notifications?: NotificationItem[];
    notificationSettings?: NotificationSettings;
    inspirationSettings?: InspirationSettings;
    inspirationMessages?: InspirationMessage[];
    todos?: TodoItem[];
    certificates?: CertificateRecord[];
    schoolNotes?: SchoolNote[];
    lernstudioSets?: LernstudioSet[];
    financeAccounts?: FinanceAccount[];
    financeCategories?: FinanceCategory[];
    financeTransactions?: FinanceTransaction[];
    financeRecurring?: FinanceRecurring[];
    financeInstallments?: FinanceInstallment[];
    workingHours?: any;
    parentMessageTemplates?: Record<string, string>;
    meetingLinks?: { defaultZoomLink?: string; defaultMeetLink?: string };
    dashboardPrefs?: any;
  };
}

export interface RestoreAnalysisResult {
  isValid: boolean;
  isEncrypted: boolean;
  version: string;
  timestamp: string;
  backupType: 'Full' | 'Partial';
  categories: BackupCategory[];
  counts: {
    students: number;
    groups: number;
    lessons: number;
    attendance: number;
    homework: number;
    exams: number;
    payments: number;
    notifications: number;
    lernstudioSets?: number;
    settingsIncluded: boolean;
  };
  impact: {
    addStudents: number;
    updateStudents: number;
    addGroups: number;
    updateGroups: number;
    addLessons: number;
    updateLessons: number;
    addPayments: number;
    updatePayments: number;
    duplicateEntries: number;
    conflicts: number;
  };
  payload?: SmartBackupPayload;
  errorMessage?: string;
}

export interface RestoreHistoryEntry {
  id: string;
  timestamp: string;
  backupName: string;
  mode: 'smart' | 'merge' | 'replace';
  categories: BackupCategory[];
  status: 'success' | 'rolled_back' | 'failed';
  totalRecordsAdded: number;
  totalRecordsUpdated: number;
  notes?: string;
}

// R23R31: password equivalence was one-directional — decrypt
// strips tatweel/fullwidth/NBSP/Persian/diacritic/zero-width
// mangling from the TYPED password, so a password SET with those
// spellings could never be typed back plain. Encrypt now stores
// this canonical form (the same equivalence decrypt already
// applied: ة/ه, ي/ى, hamza seats, ß/ss, Arabic digits); decrypt
// tries canonical(typed) first, then the legacy variants, so
// backups encrypted before this still open.
const canonicalBackupPassword = (password: string): string =>
  normalizeDigits(password
    // R23R33: tag chars, variation selectors beyond U+FE0F, emoji
    // skin tones and keycap marks survived canonicalization, so a
    // password set with them could never be typed back plain.
    .replace(/[ـً-ٰٟ\u200B-\u200F\u2060\uFEFF\u00AD\u180E\u061C\u034F\uFFF9-\uFFFB\uFE00-\uFE0F\u202A-\u202E\u2066-\u2069\u20E3\u{E0000}-\u{E00FF}\u{1F3FB}-\u{1F3FF}]/gu, '')
    // R23R32: internal whitespace runs (double space / tab typed
    // at restore) never matched the single-space password.
    .replace(/[\u00A0\u202F]/g, ' ').replace(/\s+/g, ' ').trim().normalize('NFKC')
    // R23R33: Latin accents (café set, cafe typed on another
    // keyboard) read as wrong password — fold like settings search.
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
    .replace(/æ/g, 'ae').replace(/Æ/g, 'Ae').replace(/œ/g, 'oe')
    .replace(/Œ/g, 'Oe').replace(/ø/g, 'o').replace(/Ø/g, 'O')
    .replace(/ð/g, 'd').replace(/Ð/g, 'D').replace(/þ/g, 'th')
    .replace(/Þ/g, 'Th').replace(/ł/g, 'l').replace(/Ł/g, 'L')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/ی/g, 'ي').replace(/ک/g, 'ك')
    // R23R34: Turkish dotless ı typed i, Persian پ/چ/گ/ڤ typed
    // ب/ج/ك/ف, ♥ typed ❤ and ½ (NFKC: 1⁄2) typed 1/2 read as
    // wrong password.
    .replace(/ı/g, 'i').replace(/پ/g, 'ب').replace(/چ/g, 'ج')
    .replace(/گ/g, 'ك').replace(/ڤ/g, 'ف').replace(/♥/g, '❤')
    .replace(/⁄/g, '/')
    // R23R35: Urdu ھ/ے typed ه/ي, retroflex ٹ/ڈ/ڑ typed ت/د/ر,
    // ⭐ typed ★, ✔ typed ✓ and Greek final sigma ς typed σ
    // read as wrong password.
    .replace(/ھ/g, 'ه').replace(/ے/g, 'ي')
    .replace(/ٹ/g, 'ت').replace(/ڈ/g, 'د').replace(/ڑ/g, 'ر')
    .replace(/⭐/g, '★').replace(/✔/g, '✓')
    .replace(/ς/g, 'σ')
    .replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/[إأآٱ]/g, 'ا').replace(/[ؤئ]/g, 'ء')
    .replace(/ß/g, 'ss').replace(/ẞ/g, 'ss'));

// Helper: Encrypt standard string strictly using Web Crypto API (AES-256-GCM)
export async function encryptBackupData(dataObj: any, password?: string): Promise<string> {
  const jsonString = JSON.stringify(dataObj);
  if (!password) {
    return jsonString;
  }
  // Team25: a whitespace-only password used to silently produce a
  // PLAIN backup behind a password-protect toggle. Refuse instead.
  if (password.trim() === '') {
    throw new Error('Encryption password must not be blank.');
  }

  const cryptoObj = (typeof window !== 'undefined' && window.crypto)
    ? window.crypto
    : (typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined);

  if (!cryptoObj || !cryptoObj.subtle) {
    throw new Error('Web Crypto API (crypto.subtle) is required for backup encryption.');
  }

  const enc = new TextEncoder();
  // R23R31: store the canonical form (see above); a password that
  // canonicalizes to nothing (tatweel-only) keeps its raw form.
  const passBytes = enc.encode(canonicalBackupPassword(password) || password);
  const dataBytes = enc.encode(jsonString);

  const keyMaterial = await cryptoObj.subtle.importKey(
    'raw', passBytes, { name: 'PBKDF2' }, false, ['deriveBits', 'deriveKey']
  );
  const salt = cryptoObj.getRandomValues(new Uint8Array(16));
  const iv = cryptoObj.getRandomValues(new Uint8Array(12));

  const key = await cryptoObj.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const encryptedBuffer = await cryptoObj.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    dataBytes
  );

  const combined = new Uint8Array(salt.length + iv.length + encryptedBuffer.byteLength);
  combined.set(salt, 0);
  combined.set(iv, salt.length);
  combined.set(new Uint8Array(encryptedBuffer), salt.length + iv.length);

  // S7-41: chunked base64 — spreading the whole ciphertext into
  // String.fromCharCode throws RangeError on real-sized workspaces.
  // The output is byte-identical plain base64 of salt|iv|ciphertext,
  // so existing encrypted backups decrypt unchanged (and vice versa).
  let binary = '';
  const CHUNK_SIZE = 0x8000; // 32 KB
  for (let i = 0; i < combined.length; i += CHUNK_SIZE) {
    binary += String.fromCharCode(...combined.subarray(i, i + CHUNK_SIZE));
  }
  return btoa(binary);
}

// Helper: Decrypt string using Web Crypto API, or fallback to legacy Salted XOR + Base64 with warning
export async function decryptBackupData(encryptedStr: string, password?: string): Promise<any> {
  if (typeof encryptedStr !== 'string' || !encryptedStr) {
    throw new Error('Invalid encryption password or corrupted file.');
  }
  // R23R20: a BOM-prefixed backup file (Windows editor / email
  // round-trip) failed JSON.parse / atob — a valid backup read as
  // corrupt or wrong-password.
  encryptedStr = encryptedStr.replace(/^\uFEFF/, '').trim();
  // R23R22: a payload pasted with surrounding quotes or as a
  // data: URI (share-sheet / chat round-trip) read as wrong
  // password — unwrap both before parsing/decrypting.
  if (/^"[^"]*"$/.test(encryptedStr) || /^'[^']*'$/.test(encryptedStr)) {
    encryptedStr = encryptedStr.slice(1, -1).trim();
  }
  // R23R23: a payload pasted inside a markdown code fence (the
  // other chat round-trip wrapper) read as wrong password too.
  encryptedStr = encryptedStr
    .replace(/^```[A-Za-z0-9_-]*\s*\n?/, '')
    .replace(/\n?```\s*$/, '')
    .trim();
  encryptedStr = encryptedStr.replace(/^data:[^;,]*;base64,/i, '');
  // R23R28: a URL-encoded payload (chat/email round-trip rewrites
  // +/= as %2B/%3D) read as wrong password.
  if (/%[0-9A-Fa-f]{2}/.test(encryptedStr)
    && !encryptedStr.trimStart().startsWith('{')) {
    try { encryptedStr = decodeURIComponent(encryptedStr); } catch { /* keep raw */ }
  }
  if (!password) {
    return JSON.parse(encryptedStr);
  }
  if (password.trim() === '') {
    throw new Error('Invalid encryption password or corrupted file.');
  }

  const cryptoObj = (typeof window !== 'undefined' && window.crypto)
    ? window.crypto
    : (typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined);

  const isExplicitXor = encryptedStr.startsWith('XOR:');
  // R23R21: a base64url-mangled payload (chat/email round-trip
  // rewrites +/ to -_ and drops padding) read as wrong password.
  // Normalize to standard base64 before atob (both AES + XOR).
  const rawPayload = isExplicitXor ? encryptedStr.slice(4) : encryptedStr;
  const cleanPayload = /^[A-Za-z0-9\-_]+={0,2}$/.test(rawPayload.replace(/\s+/g, ''))
    ? rawPayload.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')
      .padEnd(Math.ceil(rawPayload.replace(/\s+/g, '').length / 4) * 4, '=')
    : rawPayload;

  // R23R22: the same password typed on another keyboard can arrive
  // in the other Unicode normalization (NFC vs NFD é) and read as
  // wrong password — try the typed form, then NFC, then NFD.
  // R23R23: the same keyboard switch turns Arabic/Persian digits
  // into Latin ones (pw١٢٣ typed pw123) — try the digit-folded form.
  const passwordVariants = [...new Set([
    // R23R31: canonical form first (new backups), legacy variants
    // below still open pre-canonical backups.
    ...(canonicalBackupPassword(password)
      ? [canonicalBackupPassword(password)] : []),
    password, password.normalize('NFC'), password.normalize('NFD'),
    normalizeDigits(password),
    password.replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]),
    // R23R24: pasted with surrounding spaces / typed fullwidth.
    password.trim(), password.normalize('NFKC'), password.trim().normalize('NFKC'),
    // R23R25: pasted with an invisible zero-width/BOM character or a
    // non-breaking space (chat round-trip) read as wrong password.
    password.replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, ''),
    password.replace(/[\u00A0\u202F]/g, ' '),
    // R23R26: combined mangling (zero-width + NBSP + padding
    // together) — each variant above applied only one transform.
    password.replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, '')
      .replace(/[\u00A0\u202F]/g, ' ').trim().normalize('NFKC'),
    // R23R27: bidi/tag format chars + Arabic-Indic digits + fullwidth
    // letters together — the R26 combined variant stripped only
    // zero-width/NBSP and never folded digits.
    normalizeDigits(password
      .replace(/[\u200B-\u200F\u2060\uFEFF\u00AD\u202A-\u202E\u2066-\u2069\u{E0000}-\u{E00FF}]/gu, '')
      .replace(/[\u00A0\u202F]/g, ' ').trim().normalize('NFKC')),
    // R23R28: tatweel/Arabic-diacritic keyboard spelling of the
    // same Arabic password (كلمــة١٢٣ for كلمة123) read as wrong.
    normalizeDigits(password.replace(/[ـً-ٰٟ]/g, '')),
    // R23R29: ة/ه, ي/ى, hamza-seat and ß/ss keyboard variants, and
    // combined tatweel+padding+fullwidth+digit mangling (the R28
    // variant applied tatweel/digits only), read as wrong password.
    password.replace(/ة/g, 'ه').replace(/ى/g, 'ي')
      .replace(/[إأآ]/g, 'ا').replace(/ß/g, 'ss'),
    password.replace(/ه/g, 'ة').replace(/ي/g, 'ى'),
    password.replace(/ss/g, 'ß'),
    normalizeDigits(password
      .replace(/[ـً-ٰٟ\u200B-\u200F\u2060\uFEFF\u00AD]/g, '')
      .replace(/[\u00A0\u202F]/g, ' ').trim().normalize('NFKC')),
    // R23R30: combined mangling across families (ة + Arabic digits,
    // tatweel + ة, fullwidth + ß) — each variant above applied one
    // family only; Persian ی/ک keyboard, hamza-seat مسؤول/مسئول,
    // invisible format chars (U+180E/U+061C/U+034F/annotation) and
    // an emoji variation selector read as wrong password too.
    (() => {
      const base = password
        .replace(/[ـً-ٰٟ\u200B-\u200F\u2060\uFEFF\u00AD\u180E\u061C\u034F\uFFF9-\uFFFB\uFE0F\u202A-\u202E\u2066-\u2069]/g, '')
        .replace(/[\u00A0\u202F]/g, ' ').trim().normalize('NFKC')
        .replace(/ی/g, 'ي').replace(/ک/g, 'ك');
      return normalizeDigits(base
        .replace(/ة/g, 'ه').replace(/ى/g, 'ي')
        .replace(/[إأآ]/g, 'ا').replace(/ß/g, 'ss'));
    })(),
    (() => {
      const base = password
        .replace(/[ـً-ٰٟ\u200B-\u200F\u2060\uFEFF\u00AD\u180E\u061C\u034F\uFFF9-\uFFFB\uFE0F]/g, '')
        .replace(/[\u00A0\u202F]/g, ' ').trim().normalize('NFKC');
      return normalizeDigits(base
        .replace(/ه/g, 'ة').replace(/ي/g, 'ى').replace(/ss/g, 'ß'));
    })(),
    password.replace(/ئ/g, 'ؤ'),
    password.replace(/ؤ/g, 'ئ'),
    password.replace(/[\u180E\u061C\u034F\uFFF9-\uFFFB\uFE0F]/g, ''),
  ])];
  for (const pw of passwordVariants) {
  if (!isExplicitXor && cryptoObj && cryptoObj.subtle) {
    try {
      const binaryString = atob(cleanPayload);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      if (bytes.length > 28) {
        const salt = bytes.slice(0, 16);
        const iv = bytes.slice(16, 28);
        const ciphertext = bytes.slice(28);

        const enc = new TextEncoder();
        const passBytes = enc.encode(pw);

        const keyMaterial = await cryptoObj.subtle.importKey(
          'raw', passBytes, { name: 'PBKDF2' }, false, ['deriveBits', 'deriveKey']
        );

        const key = await cryptoObj.subtle.deriveKey(
          {
            name: 'PBKDF2',
            salt,
            iterations: 100000,
            hash: 'SHA-256',
          },
          keyMaterial,
          { name: 'AES-GCM', length: 256 },
          false,
          ['decrypt']
        );

        const decryptedBuffer = await cryptoObj.subtle.decrypt(
          { name: 'AES-GCM', iv },
          key,
          ciphertext
        );

        const dec = new TextDecoder();
        return JSON.parse(dec.decode(decryptedBuffer));
      }
    } catch {
      // May be a legacy XOR-encoded backup; try legacy decoder below
    }
  }

  // Legacy salted XOR decoding (backward compatibility for older backups only)
  try {
    const rawStr = decodeURIComponent(atob(cleanPayload));
    const salt = pw + '_TA_SALT_2026';
    let result = '';
    for (let i = 0; i < rawStr.length; i++) {
      const charCode = rawStr.charCodeAt(i) ^ salt.charCodeAt(i % salt.length);
      result += String.fromCharCode(charCode);
    }
    const parsedLegacy = JSON.parse(result);
    console.warn('[Security Warning] Decrypted legacy XOR-encoded backup. Re-export this backup to upgrade to AES-256-GCM encryption.');
    return parsedLegacy;
  } catch {
    // Wrong password (or wrong normalization) — try the next variant.
  }
  }
  if (!cryptoObj || !cryptoObj.subtle) {
    throw new Error('Web Crypto API (crypto.subtle) is required to decrypt backups.');
  }
  throw new Error('Invalid encryption password or corrupted file.');
}

// Calculate sizes and records
export function calculateBackupStats(
  selectedCategories: BackupCategory[],
  appState: {
    students: Student[];
    groups: Group[];
    lessons: Lesson[];
    payments: PaymentRecord[];
    notifications: NotificationItem[];
    profile: TeacherProfile;
    notificationSettings?: NotificationSettings;
    inspirationSettings?: InspirationSettings;
    inspirationMessages?: InspirationMessage[];
    todos?: TodoItem[];
    certificates?: CertificateRecord[];
    hodStudents?: HodGermanStudent[];
    hodComplaints?: Complaint[];
    hodActionPlans?: StudentActionPlan[];
    hodVisits?: VisitRecord[];
    schoolNotes?: SchoolNote[];
    lernstudioSets?: LernstudioSet[];
    financeAccounts?: FinanceAccount[];
    financeCategories?: FinanceCategory[];
    financeTransactions?: FinanceTransaction[];
    financeRecurring?: FinanceRecurring[];
    financeInstallments?: FinanceInstallment[];
  }
) {
  let studentCount = 0;
  let groupCount = 0;
  let lessonCount = 0;
  let attendanceCount = 0;
  let homeworkCount = 0;
  let examCount = 0;
  let paymentCount = 0;
  let notificationCount = 0;
  let todoCount = 0;
  let schoolRecordCount = 0;
  let certificateCount = 0;
  let schoolNotesCount = 0;
  let lernstudioSetCount = 0;
  let financeCount = 0;
  // Team25: duplicate category ids (file-claimed / double toggle)
  // inflated coverage past 100% and broke the Full check.
  // R23R9: unknown ids counted too — all-but-one real categories
  // plus a bogus id labelled the backup Full at 100% coverage.
  const knownCategoryIds = new Set(ALL_BACKUP_CATEGORIES.map((c) => c.id));
  // R23R19: null / non-array state crashed the stats instead of
  // reporting zeroes.
  if (!Array.isArray(selectedCategories)) selectedCategories = [];
  if (!appState || typeof appState !== 'object') appState = {} as typeof appState;
  const len = (v: unknown): number => (Array.isArray(v) ? v.length : 0);
  selectedCategories = [...new Set(selectedCategories)]
    .filter((c) => knownCategoryIds.has(c));

  if (selectedCategories.includes('students')) studentCount = len(appState.students);
  if (selectedCategories.includes('groups')) groupCount = len(appState.groups);
  if (selectedCategories.includes('schedule')) lessonCount = len(appState.lessons);
  if (selectedCategories.includes('lernstudio') && appState.lernstudioSets) lernstudioSetCount = appState.lernstudioSets.length;
  if (selectedCategories.includes('financial')) {
    paymentCount = len(appState.payments);
    financeCount = (appState.financeAccounts?.length || 0) + 
      (appState.financeCategories?.length || 0) + 
      (appState.financeTransactions?.length || 0) + 
      (appState.financeRecurring?.length || 0) + 
      (appState.financeInstallments?.length || 0);
  }
  if (selectedCategories.includes('notifications')) notificationCount = len(appState.notifications);
  if (selectedCategories.includes('settings')) todoCount = len(appState.todos);
  if (selectedCategories.includes('certificates')) certificateCount = len(appState.certificates);
  if (selectedCategories.includes('school_notes')) schoolNotesCount = len(appState.schoolNotes);
  
  if (selectedCategories.includes('attendance')) {
    attendanceCount = (Array.isArray(appState.lessons) ? appState.lessons : []).filter(l => l.report?.attendanceStatus || l.report?.studentAttendance).length;
  }
  if (selectedCategories.includes('homework')) {
    homeworkCount = (Array.isArray(appState.lessons) ? appState.lessons : []).filter(l => l.report?.homeworkStatus || l.report?.homeworkTitle).length;
  }
  if (selectedCategories.includes('exams')) {
    examCount = (Array.isArray(appState.lessons) ? appState.lessons : []).filter(l => 
      l.report?.quizScore !== undefined || 
      l.report?.examScore !== undefined || 
      l.report?.dictationScore || 
      l.report?.arabicExamScore
    ).length;
  }

  const school = appState.profile?.schoolSettings;
  const hodSt = appState.hodStudents?.length || 0;
  const hodCmp = appState.hodComplaints?.length || 0;
  const hodAct = appState.hodActionPlans?.length || 0;
  const hodVis = appState.hodVisits?.length || 0;

  if (selectedCategories.includes('school_hod') || selectedCategories.includes('settings')) {
    const schoolBase = school ? (
      (school.stageManagers?.length || 0) +
      (school.stageSecretaries?.length || 0) +
      (school.visitRecords?.length || 0) +
      (school.weeklyPlanStatuses?.length || 0) +
      (school.stageReports?.length || 0) +
      (school.stageFollowUps?.length || 0) +
      (school.teachers?.length || 0) +
      (school.complaints?.length || 0) +
      (school.actionPlans?.length || 0) +
      (school.parentComplaints?.length || 0) +
      (school.staffAttendanceRecords?.length || 0)
    ) : 0;
    schoolRecordCount = schoolBase + hodSt + hodCmp + hodAct + hodVis;
  }

  const totalRecords = studentCount + groupCount + lessonCount + paymentCount + financeCount + notificationCount + todoCount + schoolRecordCount + certificateCount + schoolNotesCount + lernstudioSetCount;
  
  // Estimate size KB (~150 bytes per student, 200 per lesson, 180 per payment, 250 per school/HOD record)
  const estimatedSizeBytes = Math.max(
    1024,
    (studentCount * 180) + (groupCount * 250) + (lessonCount * 320) + (paymentCount * 220) + (financeCount * 200) + (notificationCount * 160) + (todoCount * 120) + (schoolRecordCount * 250) + (certificateCount * 300) + (schoolNotesCount * 220) + (lernstudioSetCount * 500) + 1500
  );
  
  const estimatedSizeKb = Math.round(estimatedSizeBytes / 1024);
  const isFull = selectedCategories.length === ALL_BACKUP_CATEGORIES.length;

  return {
    studentCount,
    groupCount,
    lessonCount,
    attendanceCount,
    homeworkCount,
    examCount,
    paymentCount,
    notificationCount,
    todoCount,
    schoolRecordCount,
    totalRecords,
    estimatedSizeKb,
    isFull,
    coveragePercentage: Math.round((selectedCategories.length / ALL_BACKUP_CATEGORIES.length) * 100)
  };
}

// Generate formatted Backup filename
export function generateBackupFilename(isFull: boolean, now: Date = new Date()): string {
  // R23R19: an invalid Date produced a NaN filename.
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) now = new Date();
  const dateStr = formatLocalDate(now);
  const hours = String(now.getHours()).padStart(2, '0');
  const mins = String(now.getMinutes()).padStart(2, '0');
  // R13-50: minute precision made two exports in the same minute
  // overwrite each other on disk — seconds + milliseconds keep every
  // export a distinct file.
  const secs = String(now.getSeconds()).padStart(2, '0');
  const millis = String(now.getMilliseconds()).padStart(3, '0');
  const typeTag = isFull ? 'Full' : 'Partial';
  return `TeacherAssistant_Backup_${typeTag}_${dateStr}_${hours}-${mins}-${secs}-${millis}.json`;
}

/**
 * F1 (fourth-pass review 2026-12-07): which payload keys each export
 * category contributes. A category with no keys here is stats-only /
 * derived (attendance + exams live inside lessons; reports + dashboard
 * are not exportable data) and is excluded from the completeness check.
 */
export const BACKUP_CATEGORY_PAYLOAD_KEYS: Partial<Record<BackupCategory, string[]>> = {
  students: ['students'],
  groups: ['groups'],
  schedule: ['lessons', 'prunedLessonIds', 'activeLessonSessionState', 'recentlyDeleted'],
  financial: ['payments', 'financeAccounts', 'financeCategories', 'financeTransactions', 'financeRecurring', 'financeInstallments', 'financeNotifications'],
  notifications: ['notifications', 'notificationSettings'],
  certificates: ['certificates'],
  school_notes: ['schoolNotes'],
  lernstudio: ['lernstudioSets'],
  settings: ['profile', 'schoolSettings', 'notificationSettings', 'inspirationSettings', 'inspirationMessages', 'todos', 'lernstudioSets', 'theme', 'accentColor', 'reportLanguage', 'mobileBottomNavOrder', 'sidebarNavOrder', 'customAiBackgrounds', 'pickerNames', 'dispatchedSentState', 'localState'],
  availability: ['workingHours'],
  templates: ['parentMessageTemplates'],
  meeting_links: ['meetingLinks', 'zoomMeetingRecords', 'zoomMeetingHistory', 'grainRecordingMatches', 'groupWeeklySessions', 'grainGroupLearningRecords'],
  school_hod: ['schoolSettings', 'hodStudents', 'hodComplaints', 'hodActionPlans', 'hodVisits'],
  homework: ['homeworkAssignments', 'homeworkSubmissions'],
  dashboard: ['dismissedDashboardLessons']
};

/**
 * F1: a file may only be labelled `Full` when every selected category
 * that has payload keys actually contributed at least one of them. This
 * is the guard that would have caught the homework omission: the
 * Homework category was selectable (and counted) while the export never
 * wrote its keys, so the file claimed a category it never carried.
 */
export function isBackupPayloadCompleteForCategories(
  payloadData: Record<string, unknown>,
  selectedCategories: BackupCategory[]
): boolean {
  for (const category of selectedCategories) {
    const keys = BACKUP_CATEGORY_PAYLOAD_KEYS[category];
    if (!keys || keys.length === 0) continue;
    // S8-39: EVERY key must be present — one key used to mask a whole
    // missing section (e.g. meetingLinks without zoom records).
    const contributed = keys.every(
      (key) => Object.prototype.hasOwnProperty.call(payloadData, key) && payloadData[key] !== undefined
    );
    if (!contributed) return false;
  }
  return true;
}

/**
 * F7 (fourth-pass review 2026-12-07): every BackupData section a file
 * can carry, and the export category that gates it in the advanced
 * (selective) restore. Sections whose category is not selected are the
 * ones the chosen restore mode will not apply — the caller surfaces
 * them as a warning instead of restoring silently without them.
 * `syncQueue` is sync metadata, never a user section, so it is excluded.
 */
export const BACKUP_SECTION_CATEGORY: { key: string; category: BackupCategory; label: string }[] = [
  { key: 'students', category: 'students', label: 'Students' },
  { key: 'groups', category: 'groups', label: 'Groups' },
  { key: 'lessons', category: 'schedule', label: 'Lessons' },
  { key: 'payments', category: 'financial', label: 'Payments' },
  { key: 'financeAccounts', category: 'financial', label: 'Finance accounts' },
  { key: 'financeCategories', category: 'financial', label: 'Finance categories' },
  { key: 'financeTransactions', category: 'financial', label: 'Finance transactions' },
  { key: 'financeRecurring', category: 'financial', label: 'Recurring finance entries' },
  { key: 'financeInstallments', category: 'financial', label: 'Finance installments' },
  { key: 'financeNotifications', category: 'financial', label: 'Finance notifications' },
  { key: 'homeworkAssignments', category: 'homework', label: 'Homework assignments' },
  { key: 'homeworkSubmissions', category: 'homework', label: 'Homework submissions' },
  { key: 'notifications', category: 'notifications', label: 'Notifications' },
  { key: 'notificationSettings', category: 'notifications', label: 'Notification settings' },
  { key: 'certificates', category: 'certificates', label: 'Certificates' },
  { key: 'schoolNotes', category: 'school_notes', label: 'School notes' },
  { key: 'lernstudioSets', category: 'lernstudio', label: 'Lernstudio sets' },
  { key: 'profile', category: 'settings', label: 'Teacher profile' },
  { key: 'schoolSettings', category: 'settings', label: 'School settings' },
  { key: 'inspirationSettings', category: 'settings', label: 'Inspiration settings' },
  { key: 'inspirationMessages', category: 'settings', label: 'Inspiration messages' },
  { key: 'todos', category: 'settings', label: 'To-dos' },
  { key: 'theme', category: 'settings', label: 'Theme' },
  { key: 'accentColor', category: 'settings', label: 'Accent color' },
  { key: 'reportLanguage', category: 'settings', label: 'Report language' },
  { key: 'mobileBottomNavOrder', category: 'settings', label: 'Bottom nav order' },
  { key: 'sidebarNavOrder', category: 'settings', label: 'Sidebar nav order' },
  { key: 'customAiBackgrounds', category: 'settings', label: 'Custom AI backgrounds' },
  { key: 'pickerNames', category: 'settings', label: 'Saved picker names' },
  { key: 'localState', category: 'settings', label: 'Worship & Boody state' },
  { key: 'dispatchedSentState', category: 'settings', label: 'Sent-message markers' },
  { key: 'workingHours', category: 'availability', label: 'Working hours' },
  { key: 'parentMessageTemplates', category: 'templates', label: 'WhatsApp message templates' },
  { key: 'meetingLinks', category: 'meeting_links', label: 'Meeting links' },
  { key: 'zoomMeetingRecords', category: 'meeting_links', label: 'Zoom meeting records' },
  { key: 'zoomMeetingHistory', category: 'meeting_links', label: 'Zoom meeting history' },
  { key: 'grainRecordingMatches', category: 'meeting_links', label: 'Grain recording matches' },
  { key: 'groupWeeklySessions', category: 'meeting_links', label: 'Weekly Zoom sessions' },
  { key: 'grainGroupLearningRecords', category: 'meeting_links', label: 'Grain group learning records' },
  { key: 'hodStudents', category: 'school_hod', label: 'HOD students' },
  { key: 'hodComplaints', category: 'school_hod', label: 'HOD complaints' },
  { key: 'hodActionPlans', category: 'school_hod', label: 'HOD action plans' },
  { key: 'hodVisits', category: 'school_hod', label: 'HOD visits' },
  { key: 'dismissedDashboardLessons', category: 'dashboard', label: 'Dismissed dashboard lessons' },
  { key: 'prunedLessonIds', category: 'schedule', label: 'Pruned lesson ids' },
  { key: 'activeLessonSessionState', category: 'schedule', label: 'Active lesson session' }
  // NB: `recentlyDeleted` is deliberately absent — the restore paths merge
  // the tombstones unconditionally (for the purge sweep) before any
  // category is applied, so it is never a "skipped" section.
];

/**
 * F7: labels of the sections present in the file that the selected
 * categories will NOT restore. Empty = the restore applies everything
 * the file carries.
 */
export function listSkippedBackupSections(
  rawPayload: any,
  selectedCategories: BackupCategory[]
): string[] {
  const selected = new Set(selectedCategories);
  const skipped: string[] = [];
  for (const section of BACKUP_SECTION_CATEGORY) {
    if (selected.has(section.category)) continue;
    if (hasBackupSection(rawPayload, section.key)) skipped.push(section.label);
  }
  return skipped;
}

// Analyze backup payload against current app state
export interface ValidationResult {
  isValid: boolean;
  errorMessage?: string;
  /** R20-fix3: non-fatal restore losses the UI must surface (never silent). */
  warnings?: string[];
  /** Student photos dropped by the import avatar ceiling, if any. */
  droppedAvatarCount?: number;
  version: string;
  data: {
    profile?: TeacherProfile;
    groups: Group[];
    students: Student[];
    lessons: Lesson[];
    payments: PaymentRecord[];
    notifications: NotificationItem[];
    notificationSettings?: NotificationSettings;
    inspirationSettings?: InspirationSettings;
    inspirationMessages?: InspirationMessage[];
    todos?: TodoItem[];
    certificates?: CertificateRecord[];
    [key: string]: any;
  };
  sanitizedData?: {
    [key: string]: any;
  };
}

/** R18-35: student documents restored from a backup used to pass
 * through untouched — oversized data URLs (upload cap is 2 MB),
 * unbounded counts, and exotic URL schemes (javascript:, file:)
 * reached the download button as-is. Mirror the upload rules here:
 * per-document size cap, count cap, scheme + type whitelists. */
export const MAX_STUDENT_DOCUMENTS_PER_STUDENT = 100;
export const MAX_STUDENT_DOCUMENT_BYTES = 2 * 1024 * 1024;
// base64 inflates by 4/3; allow the data: header on top.
const MAX_DOCUMENT_DATA_URL_CHARS = Math.ceil(MAX_STUDENT_DOCUMENT_BYTES * 4 / 3) + 256;
const SAFE_DOCUMENT_DATA_MIME = /^data:(application\/pdf|image\/(png|jpe?g|gif|webp)|application\/msword|application\/vnd\.openxmlformats-officedocument\.[a-z.]+|text\/plain);base64,/i;

export function sanitizeStudentDocuments(raw: unknown): any[] {
  if (!Array.isArray(raw)) return [];
  const out: any[] = [];
  const seenIds = new Set<string>();
  for (const doc of raw) {
    if (out.length >= MAX_STUDENT_DOCUMENTS_PER_STUDENT) break;
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) continue;
    const url = typeof doc.url === 'string' ? doc.url.trim() : '';
    const dataUrl = typeof doc.dataUrl === 'string' ? doc.dataUrl.trim() : '';
    const isSafeUrl = (u: string): boolean =>
      SAFE_DOCUMENT_DATA_MIME.test(u) && u.length <= MAX_DOCUMENT_DATA_URL_CHARS ||
      (/^https?:\/\//i.test(u) && u.length <= 4096);
    // The download href is doc.url; dataUrl is the stored copy. Either
    // one present must be safe, and at least one must exist.
    if (!url && !dataUrl) continue;
    if (url && !isSafeUrl(url)) continue;
    if (dataUrl && !isSafeUrl(dataUrl)) continue;
    // R20-data14: a missing/duplicate document id used to delete the
    // document; mint a fresh id instead.
    let id = typeof doc.id === 'string' && doc.id.trim() ? doc.id.trim().slice(0, 128)
      : (typeof doc.id === 'number' && Number.isFinite(doc.id) ? String(doc.id) : ''); // R23R30
    if (!id || seenIds.has(id)) id = `doc_imp_${Date.now()}_${out.length}_${Math.random().toString(36).slice(2, 8)}`;
    seenIds.add(id);
    out.push({
      id,
      fileName: (typeof doc.fileName === 'string' ? doc.fileName : 'document')
        .replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 200) || 'document',
      fileType: ['pdf', 'image', 'doc'].includes(doc.fileType) ? doc.fileType : 'doc',
      fileSize: typeof doc.fileSize === 'string' ? doc.fileSize.slice(0, 32) : (typeof doc.fileSize === 'number' && Number.isFinite(doc.fileSize) ? String(doc.fileSize) : ''), // R20-data14
      uploadedAt: typeof doc.uploadedAt === 'string' ? doc.uploadedAt.slice(0, 64) : '',
      url: url || dataUrl,
      ...(dataUrl ? { dataUrl } : {}),
      ...(typeof doc.storageKey === 'string' && doc.storageKey ? { storageKey: doc.storageKey.slice(0, 256) } : {}),
      ...(typeof doc.mimeType === 'string' && doc.mimeType ? { mimeType: doc.mimeType.slice(0, 128) } : {}),
      category: ['homework', 'exam', 'doc'].includes(doc.category) ? doc.category : 'doc'
    });
  }
  return out;
}

/**
 * P17 (fifth-pass 2026-12-07): sanitize the backup's dispatched-sent-state
 * section — a Record<key, raw JSON string>. Only known sent-state keys
 * survive, values must be strings holding a JSON object, and the section
 * is bounded (count + per-value size) so a crafted backup cannot flood
 * localStorage on restore. Returns undefined for a missing / empty /
 * wholly-invalid section, so the restore skips it like any absent section.
 */
export function sanitizeDispatchedSentState(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const MAX_SENT_STATE_ENTRIES = 10000;
  const MAX_SENT_STATE_VALUE_BYTES = 64 * 1024;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_SENT_STATE_ENTRIES) break;
    if (!isDispatchedSentKey(key)) continue;
    if (typeof value !== 'string' || value.length > MAX_SENT_STATE_VALUE_BYTES) continue;
    try {
      const parsed: unknown = JSON.parse(value);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
    } catch {
      continue;
    }
    out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * R23R3: settings sections were spread raw via ...data (notification /
 * inspiration settings + messages, workingHours, profile scalars).
 * Restore applies them verbatim (setNotificationSettings(data…) with
 * no default merge, unlike the sync path), so a corrupt-but-parseable
 * section crashed render/effects immediately — e.g.
 * lessonReminderMinutesBefore.toString() on a missing field, or
 * lessonReminder.enabled on a string category — until a reload let
 * the boot sanitizer repair storage. Sanitize shapes here, at the
 * same boundary R23R2 fixed for theme/homework; absent sections stay
 * undefined so partial restore still skips them.
 */
const isPlainRecord = (v: unknown): v is Record<string, any> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const strField = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
// R23R14: legacy 'true'/'false' string spellings on settings
// booleans inverted meaning (masterEnabled:'false' restored ON,
// presence active:'true' restored a day off). Strings only —
// numeric 1 stays junk per R23R6 (weeklyReportSent:1 -> false).
// R23R17: case/whitespace variants ('True', ' FALSE ') still
// inverted/lost meaning — only exact lowercase was recognised.
const boolString = (v: unknown): boolean | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.trim().toLowerCase();
  return t === 'true' ? true : (t === 'false' ? false : undefined);
};
const boolField = (v: unknown, fallback: boolean): boolean =>
  typeof v === 'boolean' ? v : (boolString(v) ?? fallback);
const optBoolField = (v: unknown): boolean | undefined =>
  typeof v === 'boolean' ? v : boolString(v);
// R23R14: case-variant enum spellings ('LATE_ARRIVAL', 'RESOLVED',
// 'SENT') failed exact gates and reset to defaults — a late arrival
// restored as a full absence, a resolved complaint as new.
const enumField = <T extends string>(
  v: unknown, allowed: readonly T[], fallback: T,
  aliases?: Record<string, T>
): T => {
  // R23R20: hyphen/space spellings ('loud-bell', 'in-app',
  // 'favorites only', 'partially-completed', 'not sent') reset to
  // defaults — every allowed value here is underscore-spelled.
  // R23R21: 'n/a' (slash) reset too, and synonym spellings
  // (done/partial/acknowledged/closed/favourites) need aliases.
  const t = typeof v === 'string'
    ? v.trim().toLowerCase().replace(/[-\s]+/g, '_').replace(/\//g, '') : '';
  if ((allowed as readonly string[]).includes(t)) return t as T;
  return (aliases && aliases[t]) || fallback;
};
// R23R26: optional enum fields spread raw via ...g/...s/...l —
// 'Package'/'باقة'/'Male'/'أنثى' kept spellings exact-match
// consumers (=== 'package', === 'female') miss. Absent/junk stays
// undefined; never invent a value the backup did not carry.
const optEnumField = <T extends string>(
  v: unknown, allowed: readonly T[], aliases?: Record<string, T>
): T | undefined => {
  const r = enumField(v, [...allowed, '__none__'] as const, '__none__', aliases);
  return r === '__none__' ? undefined : r as T;
};
const recurrenceField = (v: unknown) => optEnumField(v,
  ['weekly', 'biweekly_a', 'biweekly_b'] as const,
  { biweekly: 'biweekly_a', every_two_weeks: 'biweekly_a',
    'كل_أسبوعين': 'biweekly_a', 'أسبوعي': 'weekly' });
const paymentStatusAliases = {
  partially_paid: 'partial', overdue: 'due', 'مدفوع': 'paid',
  'مدفوعة': 'paid', 'جزئي': 'partial', 'مدفوع_جزئيا': 'partial',
  'غير_مدفوع': 'not_paid', 'معفي': 'exempted', 'معفاة': 'exempted',
  'مستحق': 'due', 'متأخر': 'due', 'قيد_الانتظار': 'pending',
} as const;
// R23R16: numeric fields spelled in Arabic/Persian digits ('٣',
// '٥٠', '٣٫٥') reset to defaults/0 on restore — period numbers
// became 0 (invisible to strict-equality lookups), counts/durations/
// ratings/minutes were lost. That is the legacy spelling visit/staff
// periods already accept (R12/R13); an ASCII string number stays
// junk per R23R6, so only strings actually carrying Arabic/Persian
// digits are parsed.
const finiteField = (v: unknown): number | undefined => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && /[\u0660-\u0669\u06F0-\u06F9]/.test(v)) {
    const t = normalizeDigits(v.trim()).replace(/\u066B/g, '.').replace(/\u066C/g, '');
    if (/^-?\d+(\.\d+)?$/.test(t)) {
      const n = Number(t);
      if (Number.isFinite(n)) return n;
    }
  }
  return undefined;
};
// R23R12: Boolean('false') === true tombstoned live supervision /
// school-note records on restore (R10 fixed students/groups only).
// Same truth set as normalizeArchivedState.
const deletedFlag = (v: unknown): boolean =>
  v === true || v === 1 || boolString(v) === true // R23R17 'True'
  // R23R21: yes/on/y/'1' — the spellings normalizeArchivedState
  // accepts — resurrected deleted supervision/school records here.
  || (typeof v === 'string'
    && ['yes', 'on', 'y', '1'].includes(v.trim().toLowerCase()));
// R23R22: supervision/school records carrying isDeleted or a
// deletedAt stamp (not deleted) resurrected — deletedFlag only
// ever saw the one field. Whole-record twin for those call sites.
const deletedRecordFlag = (rec: any): boolean =>
  // R23R32: one reading — this twin kept missing spellings
  // normalizeArchivedState already knew (trashed/removed/void…),
  // resurrecting supervision/core records the student path caught.
  normalizeArchivedState(rec).deleted;
// R23R12: overallScore is /75 in every supervision screen; restore
// kept 99 / -5 and skewed averages / printed 99/75.
const overallScoreField = (v: unknown): number | undefined => {
  const n = finiteField(v);
  return n === undefined ? undefined : Math.max(0, Math.min(75, n));
};
// R23R12: periodNumber kept Arabic digits / fractions / 99 —
// Number('٣') is NaN in every downstream period lookup.
const periodNumberField = (v: unknown): string => {
  const raw = typeof v === 'number' && Number.isFinite(v)
    ? v
    : (typeof v === 'string' ? Number(normalizeDigits(v.trim())) : NaN);
  return Number.isFinite(raw) && raw > 0
    ? String(Math.max(1, Math.min(16, Math.round(raw)))) : '1';
};
// R23R13: supervision dates kept impossible ('2026-02-31' — Invalid
// Date / March in print) and variant ('31.12.2026' — never matches an
// ISO month filter) strings verbatim. Canonicalize via the same
// normalizeDateToISO complaint dates already use; '' when unusable.
const isoDateField = (v: unknown): string =>
  typeof v === 'string' ? normalizeDateToISO(v.trim()) : '';
// R23R13: HOD import recognises girl/female/أنثى/بنت, but restore only
// exact 'Girl' — every other spelling restored as Boy.
const hodGenderField = (v: unknown): 'Girl' | 'Boy' => {
  const g = typeof v === 'string' ? v.trim().toLowerCase() : '';
  // R23R17: 'F' / انثى (no hamza) / طالبة / weiblich restored as Boy.
  return g === 'girl' || g === 'female' || g === 'f' || g === 'أنثى'
    || g === 'انثى' || g === 'بنت' || g === 'طالبة' || g === 'طالبه'
    || g === 'weiblich' || g === 'mädchen' ? 'Girl' : 'Boy';
};
// R23R13: a numeric dayKey (1) passed the /^[0-6]$/ test by coercion
// and was kept as a NUMBER — every consumer compares === '1'.
// R23R17: legacy Sunday=7 (R7 workingDays) dropped from every
// other day map — a Sunday-off presence/schedule restored as a
// working Sunday. Canonical '0' wins over legacy '7' on collision
// (callers process legacy entries first).
const DAY_NAME_TO_KEY: Record<string, string> = {
  sun: '0', sunday: '0', so: '0', sonntag: '0', 'الأحد': '0', 'الاحد': '0',
  mon: '1', monday: '1', mo: '1', montag: '1', 'الاثنين': '1', 'الإثنين': '1', 'الأثنين': '1',
  tue: '2', tues: '2', tuesday: '2', di: '2', dienstag: '2', 'الثلاثاء': '2',
  wed: '3', wednesday: '3', mi: '3', mittwoch: '3', 'الأربعاء': '3', 'الاربعاء': '3',
  thu: '4', thur: '4', thurs: '4', thursday: '4', do: '4', donnerstag: '4', 'الخميس': '4',
  fri: '5', friday: '5', fr: '5', freitag: '5', 'الجمعة': '5', 'الجمعه': '5',
  sat: '6', saturday: '6', sa: '6', samstag: '6', 'السبت': '6',
};
const canonicalDayKey = (k: string): string => {
  const s = normalizeDigits(k.trim());
  if (s === '7') return '0';
  if (/^[0-6]$/.test(s)) return s;
  // R23R19: name-keyed day maps ('Mon', 'Mon.', 'الجمعه', German
  // 'Di') were dropped whole on restore.
  return DAY_NAME_TO_KEY[s.toLowerCase().replace(/\.$/, '')] || '';
};
const dayKeyField = (v: unknown): string => {
  const s = typeof v === 'number' && Number.isInteger(v) ? String(v)
    : (typeof v === 'string' ? v : '');
  return canonicalDayKey(s) || '0';
};
// Numeric-only (R23R6: a string count is junk, not a number to parse;
// R23R16: Arabic/Persian-digit spellings parse via finiteField).
const clampIntField = (v: unknown, min: number, max: number): number | undefined => {
  const n = finiteField(v) ?? NaN;
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : undefined;
};
// Team25: restored links/avatars are rendered as href/src in the
// app and the parent portal. Only http(s) (and data:image for
// avatars/backgrounds) may survive a restore — javascript:/file:
// and friends are dropped, as are absurdly long non-data URLs.
const safeHttpLink = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return /^https?:\/\/[^\s]{1,2048}$/i.test(t) ? t : undefined;
};
const safeAvatarUrl = (v: unknown): string | undefined => {
  if (typeof v !== 'string' || !v.trim()) return undefined;
  const t = v.trim();
  if (/^data:image\//i.test(t)) return t.length <= 4_000_000 ? t : undefined;
  return safeHttpLink(t);
};
// R23R11: legacy supervision/settings times ('7:30', '2:30 PM',
// Arabic digits + م, '7:5') failed the strict HH:MM gate and were
// silently replaced by defaults on restore — the teacher's actual
// arrival/period/working times changed without a word. Normalize
// the variants the app itself has written over the years; genuinely
// invalid values (25:00, 7:60, 13 PM) still fall back to defaults.
const hhMmField = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = normalizeDigits(v.trim());
  // R23R16: German dot notation ('7.30', optionally '7.30 Uhr').
  // R23R17: German markers (nachmittags/abends/morgens/vormittags).
  // R23R18: tanwin-after-alif (صباحاً, the keyboard spelling),
  // ظهراً/عصراً/ليلاً/فجراً and German mittags/nachts too.
  // R23R28: hour-only spellings ('6pm', '٥ م', '17 Uhr', '5 مساءً')
  // failed the minutes-required gate and fell back to defaults.
  const m = t.match(/^(\d{1,2})(?:[:.](\d{1,2}))?(?:\s*(?:Uhr\s*)?(AM|PM|A\.M\.?|P\.M\.?|بعد الضهر|بعد الظهر|منتصف الليل|نص الليل|صباحًا|صباحاً|صباحا|الصبح|مساءً|مساءاً|مساء|ظهراً|ظهرا|الضهر|عصراً|عصرا|ليلاً|ليلا|فجراً|فجرا|المغرب|مغرباً|العشاء|العشا|ص|م|nachmittags|abends|morgens|vormittags|mittags|nachts)?)?\.?$/i); // R23R19: p.m w/o dot + colloquial day-parts
  if (!m) return undefined;
  let hh = Number(m[1]);
  const mm = m[2] === undefined ? 0 : Number(m[2]);
  if (mm > 59) return undefined;
  const marker = (m[3] || '').toLowerCase();
  const isMidnight = marker.includes('منتصف الليل') || marker.includes('نص الليل');
  const isPm = !isMidnight && (marker.startsWith('p') || marker === 'م' || marker.startsWith('مساء')
    || marker.includes('ظهر') || marker.includes('ضهر') || marker.startsWith('عصر') || marker.startsWith('ليل')
    || marker.includes('مغرب') || marker.includes('عشا')
    || marker === 'nachmittags' || marker === 'abends'
    || marker === 'mittags' || marker === 'nachts');
  const isAm = isMidnight || marker.startsWith('a') || marker === 'ص' || marker.startsWith('صباح')
    || marker.includes('صبح') || marker.startsWith('فجر')
    || marker === 'morgens' || marker === 'vormittags';
  if (isPm || isAm) {
    if (hh < 1 || hh > 12) return undefined;
    if (isPm && hh < 12) hh += 12;
    if (isAm && hh === 12) hh = 0;
  } else if (hh > 23) return undefined;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};

// R23R28: group/student schedule fields spread raw via ...g/...s —
// lowercase/Arabic/abbreviated/numeric scheduleDays, '5:00 PM'
// scheduleTime, Arabic-keyed scheduleDayTimes and junk schedules
// slots restored verbatim; time inputs and exact English day-name
// lookups miss them, so standing lessons silently fail to generate.
const ENGLISH_DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday',
  'Thursday', 'Friday', 'Saturday'];
const dayNameField = (v: unknown): string | undefined => {
  const s = typeof v === 'number' && Number.isInteger(v) ? String(v)
    : (typeof v === 'string' ? v : '');
  const key = canonicalDayKey(s);
  return key ? ENGLISH_DAY_NAMES[Number(key)] : undefined;
};
const scheduleDaysField = (v: unknown): string[] | undefined => {
  const raw = Array.isArray(v) ? v
    : (typeof v === 'string' && v.trim() ? v.split(/[,،]/) : undefined);
  if (!raw) return undefined;
  return [...new Set(raw.map(dayNameField).filter((d): d is string => !!d))];
};
const scheduleDayTimesField = (v: unknown): Record<string, string> | undefined => {
  if (!isPlainRecord(v)) return undefined;
  const out: Record<string, string> = {};
  for (const [day, time] of Object.entries(v)) {
    const name = dayNameField(day);
    const hm = hhMmField(time);
    if (name && hm) out[name] = hm;
  }
  return out;
};
const schedulesField = (v: unknown): Array<Record<string, any>> => {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: Array<Record<string, any>> = [];
  for (const slot of v) {
    if (!isPlainRecord(slot)) continue;
    const day = dayNameField(slot.day);
    const time = hhMmField(slot.time);
    if (!day || !time || seen.has(`${day}|${time}`)) continue;
    seen.add(`${day}|${time}`);
    out.push({ ...slot, day, time });
  }
  return out;
};

/**
 * R23R4: supervision nested shapes. The top-level hodActionPlans
 * sanitizer rewrote the real StudentActionPlan shape (actionSteps /
 * weaknessAreas are string[]) into a singular string — every restore
 * permanently deleted the treatment steps and left actionSteps=''
 * for ActionPlansView/print .map/.join to crash on. The nested copy
 * under schoolSettings.actionPlans kept raw elements instead (object
 * entries crash React render + search .toLowerCase). One shared
 * sanitizer for both copies; legacy singular/string forms migrate.
 */
// R23R15: supervision timestamps in epoch SECONDS filed records in
// 1970 and far-future stamps misfiled by years — parseUpdatedAt
// scales/guards updatedAt, complaint/stage timestamps never did.
// NaN when unusable so callers fall back to their date/now.
const epochMsField = (v: unknown): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v
    : (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : NaN);
  if (!Number.isFinite(n) || n <= 0) return NaN;
  const ms = n >= 1e9 && n < 1e11 ? Math.round(n * 1000) : n;
  return ms <= Date.now() + 5 * 60 * 1000 ? ms : NaN;
};
// R23R15: day-map keys in Arabic digits ('١') were dropped whole
// from presence/schedule/customDurations.
const dayMapKey = (k: string): string => normalizeDigits(k.trim());
const stringArrayField = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string');
  if (typeof v === 'string' && v.trim()) return [v];
  return [];
};
// R23R29: homeworkAssignments/Submissions, groupWeeklySessions,
// zoomMeetingRecords/History and grainRecordingMatches were the
// last dedupe-only raw collections — variant deleted/archived
// flags resurrected or hid live rows, padded reference ids broke
// every lookup, enum spellings ('Closed'/'Biweekly_B'/'Confirmed')
// missed exact consumers, javascript: links and boolean counts
// (invented 1) restored verbatim, id-less rows never deduped.
// Type the known fields; unknown fields ride along via spread.
const numField = (v: unknown): number | undefined => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = parseHumanNumber(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined; // boolean/object never invents a number
};
const clampNumField = (v: unknown, min: number, max: number): number | undefined => {
  const n = numField(v);
  return n === undefined ? undefined : Math.max(min, Math.min(max, n));
};
const boolishField = (v: unknown): boolean | undefined => {
  if (deletedFlag(v)) return true;
  if (v === false || v === 0) return false;
  if (typeof v === 'string'
    && ['false', 'no', 'off', 'n', '0'].includes(v.trim().toLowerCase())) return false;
  return undefined;
};
// R23R30: numeric-id rows regenerated ids in every collection
// that still used the string-only ternary (supervision included)
// and numeric references dropped to '' — legacy numeric-id
// backups restored with every link broken. refField is the one
// id/reference reading (numeric kept as its string).
const refField = (v: unknown): string | undefined => {
  if (typeof v === 'string' && v.trim()) return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return undefined;
};
const tzField = (v: unknown): string | undefined => {
  const tz = strField(v)?.trim();
  if (!tz) return undefined;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz })
      .resolvedOptions().timeZone;
  } catch { return undefined; }
};
const rawRowBase = (x: any, prefix: string, i: number,
  refKeys: string[]): any => {
  const state = normalizeArchivedState(x);
  const out: any = {
    ...x,
    id: refField(x.id) || `${prefix}_imp_${i}`,
    deleted: deletedRecordFlag(x),
  };
  if (state.archived) out.archived = true;
  else if ('archived' in x || 'isArchived' in x) out.archived = false;
  if ('isArchived' in x) out.isArchived = state.archived;
  // Junk stamps are not tombstones (deletedAt:'undefined').
  const junkStamp = (v: unknown): boolean => typeof v === 'string'
    && ['0', 'false', 'null', 'undefined', ''].includes(v.trim().toLowerCase());
  if (!out.deleted && junkStamp(x.deletedAt)) out.deletedAt = undefined;
  if (!state.archived && junkStamp(x.archivedAt)) out.archivedAt = undefined;
  for (const k of refKeys) if (k in x) out[k] = refField(x[k]);
  if ('updatedAt' in x) {
    out.updatedAt = parseUpdatedAt(x.updatedAt, 0) || undefined;
  }
  return out;
};
const rawRows = (raw: unknown): any[] | undefined => Array.isArray(raw)
  ? raw.filter((x: any) => x && typeof x === 'object' && !Array.isArray(x))
  : undefined;

const sanitizeHomeworkAssignments = (raw: unknown): any[] | undefined => {
  const rows = rawRows(raw);
  if (!rows) return undefined;
  return dedupeById(rows.map((x: any, i: number) => {
    const base = rawRowBase(x, 'hw', i,
      ['groupId', 'setId', 'courseLessonId', 'ownerUid', 'shortId',
        'originalShortId', 'shareToken']);
    const archived = base.archived === true
      || (typeof x.status === 'string'
        && x.status.trim().toLowerCase() === 'archived');
    if (archived) base.archived = true;
    let status = enumField(x.status, ['active', 'closed', 'deleted'] as const,
      'active', { 'مغلق': 'closed', 'مغلقة': 'closed', 'محذوف': 'deleted',
        'محذوفة': 'deleted', 'نشط': 'active', 'نشطة': 'active',
        archived: 'closed', revoked: 'closed', inactive: 'closed' });
    const isActive = !base.deleted && !archived
      && boolishField(x.isActive) !== false && status === 'active';
    if (base.deleted) status = 'deleted';
    else if (!isActive && status === 'active') status = 'closed';
    return {
      ...base,
      title: strField(x.title) ?? '',
      status,
      isActive,
      audienceMode: optEnumField(x.audienceMode, ['open', 'group'] as const,
        { 'مفتوح': 'open', 'مجموعة': 'group', group_mode: 'group' }),
      contentSource: optEnumField(x.contentSource,
        ['vocab', 'verb', 'mixed', 'grammar', 'course_lesson'] as const,
        { verbs: 'verb', vocabulary: 'vocab', words: 'vocab' }),
      flowMode: optEnumField(x.flowMode,
        ['teacher_then_quiz', 'quiz_only'] as const),
      blooketMode: optEnumField(x.blooketMode,
        ['gold_quest', 'tower_energy', 'classic_quiz'] as const),
      verbSubjectPoolMode: optEnumField(x.verbSubjectPoolMode,
        ['pronouns_and_names', 'pronouns_only'] as const),
      questionCount: clampNumField(x.questionCount, 0, 10000),
      targetQuestionCount: clampNumField(x.targetQuestionCount, 0, 10000),
      timeLimitMinutes: clampNumField(x.timeLimitMinutes, 0, 10000),
      maxAttempts: clampNumField(x.maxAttempts, 0, 10000),
      allowReplay: boolishField(x.allowReplay),
      includeGrammarStudy: boolishField(x.includeGrammarStudy),
      cloudSynced: boolishField(x.cloudSynced),
      cloudCreatePending: boolishField(x.cloudCreatePending),
      deadline: isoDateField(x.deadline) || undefined,
      dueDate: isoDateField(x.dueDate) || undefined,
      manualReopenedAt: numField(x.manualReopenedAt),
      groupName: strField(x.groupName),
      selectedItemIds: Array.isArray(x.selectedItemIds)
        ? [...new Set(stringArrayField(x.selectedItemIds)
            .map((s) => s.trim()).filter(Boolean))] : undefined,
      selectedGrammarExerciseIds: Array.isArray(x.selectedGrammarExerciseIds)
        ? [...new Set(stringArrayField(x.selectedGrammarExerciseIds)
            .map((s) => s.trim()).filter(Boolean))] : undefined,
      selectedVerbGroupIds: Array.isArray(x.selectedVerbGroupIds)
        ? [...new Set(stringArrayField(x.selectedVerbGroupIds)
            .map((s) => s.trim()).filter(Boolean))] : undefined,
      selectedVerbIds: Array.isArray(x.selectedVerbIds)
        ? [...new Set(stringArrayField(x.selectedVerbIds)
            .map((s) => s.trim()).filter(Boolean))] : undefined,
      allowedGameModes: Array.isArray(x.allowedGameModes)
        ? stringArrayField(x.allowedGameModes) : undefined,
      assignedStudents: Array.isArray(x.assignedStudents)
        ? x.assignedStudents
            .filter((s: any) => s && typeof s === 'object' && !Array.isArray(s))
            .map((s: any) => ({
              ...s,
              id: refField(s.id),
              studentId: refField(s.studentId),
              groupId: refField(s.groupId),
              name: strField(s.name),
              code: strField(s.code),
              deleted: deletedRecordFlag(s),
              archived: normalizeArchivedState(s).archived,
            }))
        : undefined,
    };
  }));
};

const sanitizeHomeworkSubmissions = (raw: unknown): any[] | undefined => {
  const rows = rawRows(raw);
  if (!rows) return undefined;
  return dedupeById(rows.map((x: any, i: number) => {
    const base = rawRowBase(x, 'sub', i,
      ['assignmentId', 'studentId', 'participantId', 'groupId', 'ownerUid']);
    return {
      ...base,
      assignmentTitle: strField(x.assignmentTitle),
      groupName: strField(x.groupName),
      studentName: strField(x.studentName) ?? '',
      audienceMode: optEnumField(x.audienceMode, ['open', 'group'] as const,
        { 'مفتوح': 'open', 'مجموعة': 'group', group_mode: 'group' }),
      status: optEnumField(x.status, ['in_progress', 'completed'] as const,
        { done: 'completed', finished: 'completed', 'مكتمل': 'completed',
          'تم': 'completed', 'قيد_التنفيذ': 'in_progress',
          'جارٍ': 'in_progress', started: 'in_progress' }),
      attemptNumber: clampNumField(x.attemptNumber, 1, 10000),
      timeSpentSeconds: clampNumField(x.timeSpentSeconds, 0, 10000000),
      totalQuestions: clampNumField(x.totalQuestions, 0, 10000),
      correctAnswersCount: clampNumField(x.correctAnswersCount, 0, 10000),
      scorePercentage: clampNumField(x.scorePercentage, 0, 100),
      score: clampNumField(x.score, 0, 1000000),
      accuracy: clampNumField(x.accuracy, 0, 100),
      accuracyPercent: clampNumField(x.accuracyPercent, 0, 100),
      goldEarned: clampNumField(x.goldEarned, 0, 1000000),
      xpEarned: clampNumField(x.xpEarned, 0, 1000000),
      maxStreak: clampNumField(x.maxStreak, 0, 10000),
      completedStudyPhase: boolishField(x.completedStudyPhase),
      cloudSynced: boolishField(x.cloudSynced),
      startedAt: strField(x.startedAt),
      completedAt: strField(x.completedAt),
      responses: Array.isArray(x.responses)
        ? x.responses
            .filter((r: any) => r && typeof r === 'object' && !Array.isArray(r))
            .map((r: any) => ({
              ...r,
              questionId: refField(r.questionId),
              isCorrect: boolishField(r.isCorrect) ?? false,
              timeSpentSeconds: clampNumField(r.timeSpentSeconds, 0, 10000000),
            }))
        : undefined,
    };
  }));
};

const sanitizeGroupWeeklySessions = (raw: unknown): any[] | undefined => {
  const rows = rawRows(raw);
  if (!rows) return undefined;
  return dedupeById(rows.map((x: any, i: number) => {
    const base = rawRowBase(x, 'gws', i,
      ['groupId', 'zoomMeetingRecordId', 'zoomMeetingId',
        'googleCalendarEventId', 'googleCalendarIcalUid']);
    const weekdayName = dayNameField(x.weekday)
      || dayNameField(x.weekdayName);
    return {
      ...base,
      groupNameSnapshot: strField(x.groupNameSnapshot),
      weekday: weekdayName ? ENGLISH_DAY_NAMES.indexOf(weekdayName)
        : undefined,
      weekdayName,
      startTime: hhMmField(x.startTime),
      durationMinutes: clampNumField(x.durationMinutes, 1, 1440),
      timezone: tzField(x.timezone),
      recurrence: recurrenceField(x.recurrence),
      sessionCode: strField(x.sessionCode)?.trim(),
      standardizedTitle: strField(x.standardizedTitle),
      zoomJoinUrl: safeHttpLink(x.zoomJoinUrl),
      zoomPasscode: strField(x.zoomPasscode),
      zoomHostEmail: strField(x.zoomHostEmail)?.trim(),
      meetingSource: optEnumField(x.meetingSource,
        ['zoom_api', 'manual', 'legacy_migrated'] as const,
        { zoom: 'zoom_api', api: 'zoom_api', legacy: 'legacy_migrated',
          migrated: 'legacy_migrated' }),
      syncState: optEnumField(x.syncState,
        ['pending', 'synced', 'needs_update', 'error', 'manual_only',
          'manual'] as const,
        { 'تمت_المزامنة': 'synced', 'قيد_الانتظار': 'pending' }),
      sessionMode: optEnumField(x.sessionMode, ['online', 'offline'] as const,
        { zoom: 'online', meet: 'online', 'أونلاين': 'online',
          'اونلاين': 'online', 'حضوري': 'offline', in_person: 'offline',
          onsite: 'offline' }),
      locationAddress: strField(x.locationAddress),
      calendarEventUid: strField(x.calendarEventUid)?.trim(),
      calendarSyncStatus: optEnumField(x.calendarSyncStatus,
        ['not_synced', 'synced', 'needs_update', 'error'] as const),
      planWarning40Min: boolishField(x.planWarning40Min),
      lastError: strField(x.lastError),
      lastSyncError: strField(x.lastSyncError),
      calendarSyncError: strField(x.calendarSyncError),
    };
  }));
};

const sanitizeZoomMeetingRecords = (raw: unknown): any[] | undefined => {
  const rows = rawRows(raw);
  if (!rows) return undefined;
  return dedupeById(rows.map((x: any, i: number) => {
    const base = rawRowBase(x, 'zmr', i,
      ['sessionId', 'groupId', 'zoomMeetingId', 'supersededByMeetingId']);
    let status = optEnumField(x.status,
      ['active', 'outdated', 'replaced', 'superseded', 'deleted'] as const,
      { 'محذوف': 'deleted', 'نشط': 'active', 'مستبدل': 'replaced',
        'قديم': 'outdated' });
    if (status === 'deleted') base.deleted = true;
    else if (base.deleted) status = 'deleted';
    return {
      ...base,
      status,
      joinUrl: safeHttpLink(x.joinUrl),
      meetingPasscode: strField(x.meetingPasscode),
      topic: strField(x.topic),
      startTime: hhMmField(x.startTime),
      durationMinutes: clampNumField(x.durationMinutes, 1, 1440),
      timezone: tzField(x.timezone),
      meetingType: numField(x.meetingType) === 8 ? 8 : undefined,
      recurrenceWeeklyDay: clampNumField(x.recurrenceWeeklyDay, 1, 7),
      recurrenceRepeatInterval: numField(x.recurrenceRepeatInterval) === 2
        ? 2 : (numField(x.recurrenceRepeatInterval) === 1 ? 1 : undefined),
      hostEmail: strField(x.hostEmail)?.trim(),
      planWarning40Min: boolishField(x.planWarning40Min),
      syncedAt: strField(x.syncedAt),
    };
  }));
};

const sanitizeZoomMeetingHistory = (raw: unknown): any[] | undefined => {
  const rows = rawRows(raw);
  if (!rows) return undefined;
  return dedupeById(rows.map((x: any, i: number) => ({
    ...rawRowBase(x, 'zmh', i,
      ['sessionId', 'groupId', 'previousZoomMeetingId',
        'newZoomMeetingId']),
    action: optEnumField(x.action,
      ['created', 'created_by_zoom', 'verified_existing',
        'migrated_replace', 'replaced_by_migration', 'manual_override',
        'schedule_changed', 'group_renamed', 'regenerated', 'unlinked',
        'cleanup_archived', 'cleanup_rebuilt'] as const),
    previousJoinUrl: safeHttpLink(x.previousJoinUrl),
    newJoinUrl: safeHttpLink(x.newJoinUrl),
    previousTopic: strField(x.previousTopic),
    newTopic: strField(x.newTopic),
    reason: strField(x.reason),
    recordedAt: strField(x.recordedAt),
  })));
};

const sanitizeGrainRecordingMatches = (raw: unknown): any[] | undefined => {
  const rows = rawRows(raw);
  if (!rows) return undefined;
  return dedupeById(rows.map((x: any, i: number) => ({
    ...rawRowBase(x, 'grm', i,
      ['recordingId', 'grainRecordingId', 'zoomMeetingId', 'sessionId',
        'lessonId', 'matchedLessonId', 'groupId', 'matchedGroupId',
        'matchedZoomMeetingId']),
    grainRecordingTitle: strField(x.grainRecordingTitle),
    grainRecordingUrl: safeHttpLink(x.grainRecordingUrl),
    sessionCode: strField(x.sessionCode)?.trim(),
    matchTier: optEnumField(x.matchTier,
      ['zoom_meeting_id', 'meet_code', 'standardized_topic',
        'date_and_session', 'calendar_uid', 'metadata_heuristic'] as const),
    confidenceLevel: optEnumField(x.confidenceLevel,
      ['high', 'medium', 'low'] as const,
      { 'عالية': 'high', 'متوسطة': 'medium', 'منخفضة': 'low' }),
    confidenceScore: clampNumField(x.confidenceScore, 0, 100),
    matchedTopic: strField(x.matchedTopic),
    status: optEnumField(x.status,
      ['auto_assigned', 'auto_matched', 'suggested', 'confirmed',
        'rejected'] as const,
      { 'مؤكد': 'confirmed', 'مرفوض': 'rejected', 'مقترح': 'suggested' }),
    reasons: Array.isArray(x.reasons)
      ? stringArrayField(x.reasons).map((s) => s.trim()).filter(Boolean)
      : [],
    matchedAt: strField(x.matchedAt),
    evaluatedAt: strField(x.evaluatedAt),
  })));
};

export function sanitizeActionPlanRecord(a: any, idx: number): StudentActionPlan {
  const weakness = stringArrayField(a.weaknessAreas);
  return {
    ...a,
    id: refField(a.id) || `ap_imp_${idx}`,
    studentId: refField(a.studentId) || '',
    studentNameAr: strField(a.studentNameAr) || strField(a.studentName) || '',
    studentNameEn: strField(a.studentNameEn) || '',
    gradeClass: strField(a.gradeClass) || strField(a.className) || '',
    className: strField(a.className),
    teacherId: refField(a.teacherId) || '',
    teacherName: strField(a.teacherName) || '',
    weaknessAreas: weakness.length > 0 ? weakness : stringArrayField(a.weaknessArea),
    actionSteps: stringArrayField(a.actionSteps),
    startDate: isoDateField(a.startDate) || formatLocalDate(), // R23R13
    term: normalizeTermValue(a.term), // R23R19: only supervision term never normalized
    // R23R17: padded ' resolved ' restored ACTIVE.
    // R23R20: closed/done/مغلق/تم الحل restored ACTIVE too.
    // R23R21: completed/finished, German erledigt/abgeschlossen
    // and منجز/مكتمل too.
    status: ['RESOLVED', 'CLOSED', 'DONE', 'COMPLETED', 'FINISHED',
      'ERLEDIGT', 'ABGESCHLOSSEN', 'مغلق', 'تم الحل', 'تم الإغلاق', 'منجز', 'مكتمل',
      'تم', 'منتهية', 'مغلقة', 'انتهت', 'تم الانتهاء', 'انتهى', 'أغلقت', 'تمت', 'أنجزت', 'تم إنجازها',
      // R23R30: تم حلها/منجزة/مكتملة/اكتملت/تم إغلاقها/تم إنهاؤها/حلت
      // restored ACTIVE.
      'تم حلها', 'منجزة', 'مكتملة', 'اكتملت', 'تم إغلاقها', 'تم إنهاؤها', 'حلت',
      // R23R31: اكتمل/أنجز/أغلق/حُلت forms restored ACTIVE.
      'اكتمل', 'أنجز', 'تم إنجازه', 'أغلق', 'حُلت', 'تم حل المشكلة',
      'انتهت المتابعة', 'أتمت', 'اكتملت الخطة',
      // R23R34: تم التنفيذ/نفذت/umgesetzt restored ACTIVE.
      'تم التنفيذ', 'نفذت', 'UMGESETZT', 'خلصت', 'FERTIGGESTELLT'] // R23R35
      .includes(String(a.status || '').trim().toUpperCase()) ? 'RESOLVED' : 'ACTIVE',
    weeklyLogs: (Array.isArray(a.weeklyLogs) ? a.weeklyLogs : [])
      .filter((l: any) => isPlainRecord(l))
      .map((l: any) => ({
        ...l,
        weekNumber: clampIntField(l.weekNumber, 1, 60) ?? 1, // R23R13
        logDate: isoDateField(l.logDate),
        // R23R19: non-enum progress spellings kept verbatim.
        progress: typeof l.progress === 'string' && l.progress.includes('ملحوظ')
          ? 'تحسن ملحوظ (تم الإغلاق)'
          : (typeof l.progress === 'string' && l.progress.includes('تدريجي')
            ? 'تحسن تدريجي بسيط' : 'لم يتحسن'),
        notes: strField(l.notes)
      })),
    reportedAsResolved: optBoolField(a.reportedAsResolved), // R23R14
    updatedAt: parseUpdatedAt(a.updatedAt),
    deleted: deletedRecordFlag(a)
  } as StudentActionPlan;
}
/** R23R4: stage-follow-up teacher rows were raw — a null row crashed
 *  the stage print, and string "counts" interpolated unescaped into
 *  its HTML (stored XSS via a crafted backup). Type every field. */
function sanitizeTeacherStageEvaluation(td: any): any {
  // R23R15: negative counts / a 999 average printed verbatim.
  const num = (v: unknown) => Math.max(0, finiteField(v) ?? 0);
  const avgScore = (() => {
    const rawAvg = finiteField(td.visitsAvgScore)
      ?? (typeof td.visitsAvgScore === 'string' && /^\d+(\.\d+)?$/.test(td.visitsAvgScore.trim())
        ? Number(td.visitsAvgScore.trim()) : undefined);
    return rawAvg === undefined ? 0 : Math.max(0, Math.min(75, rawAvg));
  })();
  return {
    ...td,
    teacherId: refField(td.teacherId) || '',
    teacherName: strField(td.teacherName) || '',
    assignedClasses: stringArrayField(td.assignedClasses),
    totalSessions: num(td.totalSessions),
    visitsCount: num(td.visitsCount),
    visitsAvgScore: avgScore,
    complaintsCount: num(td.complaintsCount),
    curriculumAdherence: strField(td.curriculumAdherence),
    bookletChecking: strField(td.bookletChecking),
    classroomManagement: strField(td.classroomManagement),
    punctuality: strField(td.punctuality),
    complaintsStatus: strField(td.complaintsStatus),
    customNotes: strField(td.customNotes),
    absencesCount: finiteField(td.absencesCount) === undefined ? undefined : Math.max(0, finiteField(td.absencesCount)!),
    lateArrivalsCount: finiteField(td.lateArrivalsCount) === undefined ? undefined : Math.max(0, finiteField(td.lateArrivalsCount)!),
    earlyLeavesCount: finiteField(td.earlyLeavesCount) === undefined ? undefined : Math.max(0, finiteField(td.earlyLeavesCount)!),
    delayMinutes: finiteField(td.delayMinutes) === undefined ? undefined : Math.max(0, finiteField(td.delayMinutes)!),
    disciplineScore: finiteField(td.disciplineScore) === undefined ? undefined : Math.max(0, finiteField(td.disciplineScore)!)
  };
}
function sanitizeGradesContent(v: unknown): any[] {
  return (Array.isArray(v) ? v : [])
    .filter((g: any) => isPlainRecord(g))
    .map((g: any) => ({
      ...g,
      gradeName: strField(g.gradeName) || '',
      ka: strField(g.ka), s1: strField(g.s1), s2: strField(g.s2),
      ha: strField(g.ha), quiz: strField(g.quiz), hinweis: strField(g.hinweis)
    }));
}

/**
 * R23R6: top-level hodComplaints typed only legacy fields
 * (studentName/description/date/status) while the real Complaint
 * fields (studentNameAr/reason/actionTaken/…) spread raw — an object
 * value crashed the complaints search (.toLowerCase) and render.
 * The nested schoolSettings.complaints copy typed them but missed
 * studentId/className/weeklyReport*. One shared sanitizer for both.
 */
const COMPLAINT_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
// R23R20: an Arabic month name (أكتوبر) or numeric-string month
// ('3' / '٣') was ignored and the complaint misfiled to the
// resolved date's month.
const COMPLAINT_MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const complaintMonthField = (v: unknown): string | undefined => {
  if (typeof v === 'number' && v >= 1 && v <= 12) return COMPLAINT_MONTHS[v - 1];
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  const en = COMPLAINT_MONTHS.find((m) => m.toLowerCase() === t.toLowerCase());
  if (en) return en;
  const arIdx = COMPLAINT_MONTHS_AR.indexOf(t);
  if (arIdx >= 0) return COMPLAINT_MONTHS[arIdx];
  // R23R21: abbreviated (Oct/Sept), German (Oktober/März),
  // hamza-less Arabic (اكتوبر) and yyyy-mm / mm-yyyy months were
  // ignored and the complaint misfiled to the date's month.
  const lower = t.toLowerCase().replace(/\.$/, '');
  const abbrev: Record<string, number> = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7,
    sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
    januar: 0, februar: 1, märz: 2, maerz: 2, mai: 4, juni: 5,
    juli: 6, oktober: 9, dezember: 11,
  };
  if (abbrev[lower] !== undefined) return COMPLAINT_MONTHS[abbrev[lower]];
  const arFolded = COMPLAINT_MONTHS_AR
    .findIndex((m) => m.replace(/[إأآ]/g, 'ا') === t.replace(/[إأآ]/g, 'ا'));
  if (arFolded >= 0) return COMPLAINT_MONTHS[arFolded];
  const ym = normalizeDigits(t).match(/^(?:\d{4}[-/](\d{1,2})|(\d{1,2})[-/]\d{4})$/);
  if (ym) {
    const mNum = Number(ym[1] ?? ym[2]);
    if (mNum >= 1 && mNum <= 12) return COMPLAINT_MONTHS[mNum - 1];
  }
  const num = Number(normalizeDigits(t));
  return /^\d{1,2}$/.test(normalizeDigits(t)) && num >= 1 && num <= 12
    ? COMPLAINT_MONTHS[num - 1] : undefined;
};
export function sanitizeComplaintRecord(c: any, idx: number): Complaint {
  // R23R12: a junk/impossible timestamp was kept verbatim and month
  // fell back to the CURRENT month, misfiling the complaint in
  // month filters/reports. Resolve one valid instant (timestamp,
  // then legacy date, then now) and derive date/month from it;
  // a valid explicit month still wins.
  const epochMs = epochMsField(c.timestamp);
  const tsMs = Number.isFinite(epochMs)
    ? epochMs
    : (typeof c.timestamp === 'string' && normalizeDateToISO(c.timestamp.slice(0, 10))
      && Number.isFinite(Date.parse(c.timestamp))
      && Date.parse(c.timestamp) <= Date.now() + 5 * 60 * 1000
      ? Date.parse(c.timestamp) : NaN);
  const dateIso = typeof c.date === 'string' ? normalizeDateToISO(c.date) : '';
  const resolved = Number.isFinite(tsMs)
    ? new Date(tsMs)
    : (dateIso ? new Date(`${dateIso}T12:00:00`) : new Date());
  const resolvedDate = dateIso || formatLocalDate(resolved);
  return {
    ...c,
    id: refField(c.id) || `comp_imp_${idx}`,
    // R23R20: a padded / hyphenated direction flipped the complaint.
    // R23R21: arrow (student->teacher) and Arabic (طالب إلى معلم)
    // directions flipped it too — student named before teacher wins.
    direction: (() => {
      const raw = String(c.direction || '');
      const norm = raw.trim().toUpperCase().replace(/[-\s]+/g, '_');
      if (norm === 'STUDENT_TO_TEACHER') return 'STUDENT_TO_TEACHER';
      const sIdx = norm.indexOf('STUDENT');
      const tIdx = norm.indexOf('TEACHER');
      if (sIdx >= 0 && tIdx >= 0) {
        return sIdx < tIdx ? 'STUDENT_TO_TEACHER' : 'TEACHER_TO_STUDENT';
      }
      const arS = raw.indexOf('طالب');
      const arT = Math.max(raw.indexOf('معلم'), raw.indexOf('مدرس'));
      return arS >= 0 && arT >= 0 && arS < arT
        ? 'STUDENT_TO_TEACHER' : 'TEACHER_TO_STUDENT';
    })(),
    teacherId: refField(c.teacherId) || '',
    teacherName: strField(c.teacherName) || '',
    studentId: refField(c.studentId) || '',
    studentNameAr: strField(c.studentNameAr) || strField(c.studentName) || '',
    studentNameEn: strField(c.studentNameEn) || '',
    gradeClass: strField(c.gradeClass) || strField(c.className) || '',
    className: strField(c.className),
    reason: strField(c.reason) || strField(c.description) || '',
    actionTaken: strField(c.actionTaken) || '',
    notes: strField(c.notes),
    timestamp: resolved.toISOString(),
    term: normalizeTermValue(c.term),
    month: complaintMonthField(c.month) ?? COMPLAINT_MONTHS[resolved.getMonth()],
    weeklyReportSent: boolField(c.weeklyReportSent, false), // R23R14 'true' lost -> report re-sent
    weeklyReportDate: typeof c.weeklyReportDate === 'string' && c.weeklyReportDate.trim()
      ? c.weeklyReportDate : null,
    // Legacy mirrors other screens still read.
    studentName: strField(c.studentName) || strField(c.studentNameAr) || '',
    description: strField(c.description) || strField(c.reason) || '',
    date: resolvedDate,
    status: typeof c.status === 'string' && c.status.trim() ? c.status : 'pending',
    updatedAt: parseUpdatedAt(c.updatedAt),
    deleted: deletedRecordFlag(c)
  } as Complaint;
}

/**
 * R23R6: visit rating fields (cm_/ts_/se_/bc_ prefixed, ObservationRating
 * 0–5) spread raw in BOTH hodVisits and schoolSettings.visitRecords —
 * an object rating crashed the visit preview render ({object}/5) and
 * a string rating concatenated in the score sum. Type every field.
 */
const VISIT_RATING_FIELDS = [
  'cm_organization', 'cm_control', 'cm_time', 'cm_respect',
  'ts_objectives', 'ts_aids', 'ts_participation', 'ts_questions', 'ts_clarity',
  'se_participation', 'se_interaction', 'se_rules',
  'bc_regularity', 'bc_quality', 'bc_compliance'
] as const;
export function sanitizeVisitRecord(v: any, idx: number): VisitRecord {
  const ratings: Record<string, number | undefined> = {};
  for (const field of VISIT_RATING_FIELDS) {
    const n = finiteField(v[field]);
    ratings[field] = n !== undefined && n >= 0 && n <= 5 ? Math.round(n) : undefined;
  }
  return {
    ...v,
    ...ratings,
    id: refField(v.id) || `vis_imp_${idx}`,
    teacherId: refField(v.teacherId) || '',
    teacherName: strField(v.teacherName) || 'Teacher',
    className: strField(v.className) || strField(v.class) || '',
    class: strField(v.class),
    term: normalizeTermValue(v.term),
    // R23R13: impossible/variant visitedDate canonicalized; a valid
    // legacy date wins over an impossible visitedDate.
    visitedDate: isoDateField(v.visitedDate) || isoDateField(v.date) || formatLocalDate(),
    date: isoDateField(v.date) || undefined,
    periodNumber: periodNumberField(v.periodNumber),
    lessonTopic: strField(v.lessonTopic) || strField(v.focusAreas) || '',
    focusAreas: strField(v.focusAreas),
    notes: strField(v.notes),
    overallScore: overallScoreField(v.overallScore),
    overallCategory: strField(v.overallCategory),
    consolidatedNotes: strField(v.consolidatedNotes),
    weeklyReportSent: optBoolField(v.weeklyReportSent), // R23R14
    weeklyReportDate: strField(v.weeklyReportDate),
    isDownloaded: optBoolField(v.isDownloaded),
    downloadedAt: strField(v.downloadedAt),
    updatedAt: parseUpdatedAt(v.updatedAt),
    deleted: deletedRecordFlag(v)
  } as VisitRecord;
}

export function sanitizeNotificationSettings(raw: unknown): NotificationSettings | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const d = DEFAULT_NOTIFICATION_SETTINGS;
  const category = (v: unknown, fallback: typeof d.lessonReminder) => {
    const c = isPlainRecord(v) ? v : {};
    return {
      enabled: boolField(c.enabled, fallback.enabled),
      // R23R15: case variants ('BELL'/'HIGH') reset to defaults.
      sound: enumField(c.sound, ['default', 'beep', 'chime', 'bell', 'gentle'] as const, fallback.sound),
      priority: enumField(c.priority, ['low', 'normal', 'high', 'max'] as const, fallback.priority)
    };
  };
  const minutes = finiteField(raw.lessonReminderMinutesBefore);
  const alarmSecs = finiteField(raw.alarmDurationSeconds);
  const snooze = finiteField(raw.alarmAutoSnoozeMinutes);
  return {
    masterEnabled: boolField(raw.masterEnabled, d.masterEnabled),
    lessonReminder: category(raw.lessonReminder, d.lessonReminder),
    lessonStart: category(raw.lessonStart, d.lessonStart),
    paymentDue: category(raw.paymentDue, d.paymentDue),
    dailySummary: category(raw.dailySummary, d.dailySummary),
    attendanceReminder: category(raw.attendanceReminder, d.attendanceReminder),
    schoolLessonReminder: category(raw.schoolLessonReminder, d.schoolLessonReminder!),
    lessonReminderMinutesBefore: minutes !== undefined
      ? Math.max(1, Math.min(720, Math.round(minutes)))
      : d.lessonReminderMinutesBefore,
    alarmModeEnabled: boolField(raw.alarmModeEnabled, d.alarmModeEnabled!),
    alarmDurationSeconds: alarmSecs !== undefined
      ? Math.max(5, Math.min(3600, Math.round(alarmSecs)))
      : d.alarmDurationSeconds,
    alarmTone: enumField(raw.alarmTone,
      ['digital', 'loud_bell', 'radar', 'gentle_chime'] as const, d.alarmTone),
    alarmAutoSnoozeMinutes: snooze !== undefined
      ? Math.max(1, Math.min(120, Math.round(snooze)))
      : d.alarmAutoSnoozeMinutes,
    dailySummaryTime: hhMmField(raw.dailySummaryTime) || d.dailySummaryTime,
    dailySummaryIncludeLessons: boolField(raw.dailySummaryIncludeLessons, d.dailySummaryIncludeLessons),
    dailySummaryIncludeIncome: boolField(raw.dailySummaryIncludeIncome, d.dailySummaryIncludeIncome),
    dailySummaryIncludePendingPayments: boolField(
      raw.dailySummaryIncludePendingPayments, d.dailySummaryIncludePendingPayments)
  };
}

export function sanitizeInspirationSettings(raw: unknown): InspirationSettings | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const d = INITIAL_INSPIRATION_SETTINGS;
  return {
    // R23R15: case variants reset inspiration settings to defaults.
    frequency: enumField(raw.frequency,
      ['disabled', 'daily', 'before_first_lesson', 'random_daily'] as const, d.frequency),
    displayMethod: enumField(raw.displayMethod,
      ['notification', 'in_app', 'both'] as const, d.displayMethod),
    source: enumField(raw.source, ['all', 'favorites_only'] as const, d.source,
      { favourites_only: 'favorites_only', favorites: 'favorites_only', favourites: 'favorites_only' }),
    lastShownDate: strField(raw.lastShownDate),
    lastShownMessageId: refField(raw.lastShownMessageId)
  };
}

export function sanitizeInspirationMessages(raw: unknown): InspirationMessage[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter((m) => isPlainRecord(m) && typeof m.text === 'string' && m.text.trim())
    .map((m, i) => ({
      id: refField(m.id) || `insp_imp_${i}`,
      text: m.text,
      isFavorite: boolField(m.isFavorite, false),
      isCustom: boolField(m.isCustom, false),
      createdAt: strField(m.createdAt)
    }));
}

export function sanitizeWorkingHours(raw: unknown):
  { workingDays: number[]; startTime: string; endTime: string } | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const days = Array.isArray(raw.workingDays)
    // R23R7: legacy 1=Mon..7=Sun spelling — the only consumer
    // (SetupWizard) keys Sunday as 0, so a stored 7 selected no day
    // and finish() marked every day off. Normalize 7 -> 0.
    // R23R15: string/Arabic-digit days ('1', '٢') restored as no
    // working days at all (planner workingDays learned this in R13).
    ? [...new Set(raw.workingDays
        .map((d: unknown) => (typeof d === 'number' && Number.isInteger(d) ? d
          : (typeof d === 'string' && /^\d$/.test(normalizeDigits(d.trim()))
            ? Number(normalizeDigits(d.trim()))
            // R23R18: day names ('Mon', 'tuesday', 'الأربعاء')
            // restored as no working days at all.
            : (typeof d === 'string'
              // R23R19: 'Mon.' / الجمعه / German Di/Mi/Do/Fr/Sa/So.
              ? (DAY_NAME_TO_KEY[d.trim().toLowerCase().replace(/\.$/, '')] !== undefined
                  ? Number(DAY_NAME_TO_KEY[d.trim().toLowerCase().replace(/\.$/, '')])
                  : -1)
              : -1))))
        .filter((d: number) => d >= 0 && d <= 7)
        .map((d: number) => (d === 7 ? 0 : d)))]
    : [];
  return {
    workingDays: days,
    startTime: hhMmField(raw.startTime) || '09:00',
    endTime: hhMmField(raw.endTime) || '21:00'
  };
}

function sanitizeWeeklyWorkingHours(raw: unknown): TeacherProfile['weeklyWorkingHours'] {
  if (!isPlainRecord(raw)) return undefined;
  const out: Record<string, { isOff: boolean; startTime: string; endTime: string }> = {};
  // R23R17: Arabic-digit / legacy-7 day keys dropped whole.
  const entries = Object.entries(raw)
    .map(([k, entry]) => ({ rawKey: normalizeDigits(k.trim()), day: canonicalDayKey(k), entry }))
    .filter((e) => e.day && isPlainRecord(e.entry))
    .sort((a, b) => Number(b.rawKey === '7') - Number(a.rawKey === '7'));
  for (const { day, entry } of entries) {
    out[day] = {
      isOff: boolField((entry as any).isOff, false),
      startTime: hhMmField((entry as any).startTime) || '09:00',
      endTime: hhMmField((entry as any).endTime) || '21:00'
    };
  }
  return Object.keys(out).length > 0
    ? (out as TeacherProfile['weeklyWorkingHours'])
    : undefined;
}

export function validateAndSanitizeBackupPayload(rawParsed: any): ValidationResult {
  if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
    return {
      isValid: false,
      errorMessage: 'Invalid backup file structure: expected a JSON object.',
      version: '1.0.0',
      data: { groups: [], students: [], lessons: [], payments: [], notifications: [] }
    };
  }

  // Version check. Team25: 'v3.0.0' / an object version parsed to
  // NaN and sailed through the >2 gate — a future-format backup was
  // restored by an app that does not understand it. Only a plain
  // numeric (optionally v-prefixed) major is acceptable when a
  // version is present at all.
  const rawVersion = rawParsed.version ?? rawParsed.data?.version;
  const version = rawVersion === undefined || rawVersion === null || rawVersion === ''
    ? '1.0.0'
    // R23R22: an Arabic-digit version ('٢') parsed NaN and was
    // refused as unsupported.
    : normalizeDigits(String(rawVersion));
  const majorMatch = /^\s*v?(\d+)(?:\.|$)/i.exec(version);
  const majorVersion = majorMatch ? parseInt(majorMatch[1], 10) : NaN;
  if (Number.isNaN(majorVersion) || majorVersion > 2) {
    return {
      isValid: false,
      errorMessage: `Unsupported backup version (v${version}). Please update the app to restore this backup.`,
      version,
      data: { groups: [], students: [], lessons: [], payments: [], notifications: [] }
    };
  }

  // R19-6: a present-but-corrupt wrapper (`data: "…"`, `data: []`,
  // `data: 42`, `data: null`) with valid collections BESIDE it used
  // to pass as a valid backup of empty lists: `data` became the
  // corrupt value, every collection read as absent, and a replace
  // restore applied the emptiness — wiping students/groups/lessons
  // instead of refusing the file. A wrapper that is present must be
  // a plain object; only a genuinely absent wrapper means the
  // legacy flat shape.
  if (
    Object.prototype.hasOwnProperty.call(rawParsed, 'data') &&
    rawParsed.data !== undefined &&
    (!rawParsed.data || typeof rawParsed.data !== 'object' || Array.isArray(rawParsed.data))
  ) {
    return {
      isValid: false,
      errorMessage: 'Invalid backup file structure: the data section is corrupted.',
      version,
      data: { groups: [], students: [], lessons: [], payments: [], notifications: [] }
    };
  }

  const data = rawParsed.data || rawParsed;

  // Team25: a payload carrying NO recognizable backup section ({},
  // {foo:1}, an encrypted wrapper whose data never decrypted) used
  // to validate as a good backup of empty lists — simple restore
  // reported success over nothing, and the erase-device gate
  // counted an empty cloud copy as protection. Refuse it.
  const recognizedSectionKeys = new Set<string>([
    ...BACKUP_SECTION_CATEGORY.map((sec) => sec.key),
    'recentlyDeleted', 'financeNotifications', 'schoolSettings'
  ]);
  const hasRecognizedSection = Object.keys(data).some(
    (key) => recognizedSectionKeys.has(key) && data[key] !== undefined
  );
  if (!hasRecognizedSection) {
    return {
      isValid: false,
      errorMessage: 'Invalid backup file structure: no backup sections found.',
      version,
      data: { groups: [], students: [], lessons: [], payments: [], notifications: [] }
    };
  }

  // Collection array type checks
  const collectionsToCheck = [
    { key: 'students', label: 'students' },
    { key: 'groups', label: 'groups' },
    { key: 'lessons', label: 'lessons' },
    { key: 'payments', label: 'payments' },
    { key: 'notifications', label: 'notifications' },
    { key: 'todos', label: 'todos' },
    { key: 'inspirationMessages', label: 'inspirationMessages' },
    { key: 'certificates', label: 'certificates' },
    { key: 'hodStudents', label: 'hodStudents' },
    { key: 'hodComplaints', label: 'hodComplaints' },
    { key: 'hodActionPlans', label: 'hodActionPlans' },
    { key: 'hodVisits', label: 'hodVisits' },
    { key: 'customAiBackgrounds', label: 'customAiBackgrounds' },
    { key: 'schoolNotes', label: 'schoolNotes' },
    { key: 'lernstudioSets', label: 'lernstudioSets' },
    { key: 'financeAccounts', label: 'financeAccounts' },
    { key: 'financeCategories', label: 'financeCategories' },
    { key: 'financeTransactions', label: 'financeTransactions' },
    { key: 'financeRecurring', label: 'financeRecurring' },
    { key: 'financeInstallments', label: 'financeInstallments' },
    { key: 'grainGroupLearningRecords', label: 'grainGroupLearningRecords' },
    { key: 'groupWeeklySessions', label: 'groupWeeklySessions' },
    { key: 'zoomMeetingRecords', label: 'zoomMeetingRecords' },
    { key: 'zoomMeetingHistory', label: 'zoomMeetingHistory' },
    { key: 'grainRecordingMatches', label: 'grainRecordingMatches' },
    // R23R2: homework/picker/pruned sections were spread raw via
    // ...data below — a corrupt non-array section passed validation
    // and crashed (or wrote garbage) mid-restore instead of being
    // refused up front like every other collection.
    { key: 'homeworkAssignments', label: 'homeworkAssignments' },
    { key: 'homeworkSubmissions', label: 'homeworkSubmissions' },
    { key: 'pickerNames', label: 'pickerNames' },
    { key: 'prunedLessonIds', label: 'prunedLessonIds' }
  ];

  for (const col of collectionsToCheck) {
    const val = data[col.key];
    // Team25: present-but-null is corruption, not absence — it
    // sanitized to [] while hasBackupSection() still claimed the
    // section, so a replace restore wiped the live collection.
    if (val !== undefined && !Array.isArray(val)) {
      return {
        isValid: false,
        errorMessage: `Invalid backup format: '${col.label}' must be an array, but received ${val === null ? 'null' : typeof val}.`,
        version,
        data: { groups: [], students: [], lessons: [], payments: [], notifications: [] }
      };
    }
  }

  const sanitizeNumber = (val: any, fallback: number = 0): number => {
    if (typeof val === 'number') {
      return Number.isFinite(val) && !isNaN(val) ? val : fallback;
    }
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = parseHumanNumber(val);
      return Number.isFinite(parsed) && !isNaN(parsed) ? parsed : fallback;
    }
    return fallback;
  };

  const sanitizeOptionalNumber = (val: any): number | undefined => {
    if (val === undefined || val === null) return undefined;
    if (typeof val === 'number') {
      return Number.isFinite(val) && !isNaN(val) ? val : undefined;
    }
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = parseHumanNumber(val);
      return Number.isFinite(parsed) && !isNaN(parsed) ? parsed : undefined;
    }
    return undefined;
  };

  // Sanitize Groups first so we have the full identity map for legacy backup compatibility
  const rawGroups: any[] = Array.isArray(data.groups) ? data.groups : [];
  const sanitizedGroups: Group[] = [];
  const groupNameToIdMap = new Map<string, string>();
  const validGroupIds = new Set<string>();

  for (let i = 0; i < rawGroups.length; i++) {
    const g = rawGroups[i];
    if (!g || typeof g !== 'object' || Array.isArray(g)) continue;

    const id = refField(g.id) || `grp_imp_${Date.now()}_${i}`;
    const name = typeof g.name === 'string' ? g.name : 'Unnamed Group';

    validGroupIds.add(id);
    if (name && name.trim()) {
      groupNameToIdMap.set(name.trim().toLowerCase(), id);
    }

    sanitizedGroups.push({
      ...g,
      id,
      name,
      grade: typeof g.grade === 'string' ? g.grade : '',
      subject: typeof g.subject === 'string' ? g.subject : '',
      // R23R23: 'Online'/'zoom'/أونلاين group types restored offline
      // (exact lowercase gate) — Zoom link/calendar behaviour flipped.
      type: (typeof g.type === 'string'
        && ['online', 'zoom', 'meet', 'remote', 'virtual', 'أونلاين', 'اونلاين', 'عن_بعد', 'عن بعد', // R23R24 virtual
          'distance', 'e-learning', 'elearning', 'teams', 'webex', 'تعليم عن بعد'] // R23R25
          .includes(g.type.trim().toLowerCase())) ? 'online' : 'offline',
      sessionCount: sanitizeNumber(g.sessionCount, 0),
      pricePerSession: sanitizeNumber(g.pricePerSession, 0),
      monthlyPackagePrice: sanitizeNumber(g.monthlyPackagePrice, 0),
      startingSessionNumber: sanitizeNumber(g.startingSessionNumber, 1),
      cycleAnchorLessonId: refField(g.cycleAnchorLessonId),
      // R23R28: anchor date/time + schedule fields spread raw.
      cycleAnchorDate: isoDateField(g.cycleAnchorDate) || undefined,
      cycleAnchorTime: hhMmField(g.cycleAnchorTime),
      scheduleDays: scheduleDaysField(g.scheduleDays),
      scheduleTime: hhMmField(g.scheduleTime),
      scheduleDayTimes: scheduleDayTimesField(g.scheduleDayTimes),
      biweeklyAnchorDate: isoDateField(g.biweeklyAnchorDate) || undefined,
      students: Array.isArray(g.students)
        ? g.students.filter((x: any) => typeof x === 'string') : undefined,
      address: strField(g.address),
      level: strField(g.level),
      cycleAnchorSessionNumber: sanitizeOptionalNumber(g.cycleAnchorSessionNumber),
      price: sanitizeNumber(g.price, 0),
      ...normalizeArchivedState(g), // R23R10 legacy archived:true
      // R23R26: enum fields spread raw (see optEnumField).
      paymentModel: optEnumField(g.paymentModel,
        ['per_session', 'package'] as const,
        { per_lesson: 'per_session', bundle: 'package', 'باقة': 'package',
          'بالحصة': 'per_session' }),
      scheduleRecurrence: recurrenceField(g.scheduleRecurrence),
      onlinePlatform: optEnumField(g.onlinePlatform,
        ['zoom', 'meet'] as const,
        { google_meet: 'meet', 'جوجل_ميت': 'meet', 'ميت': 'meet',
          'زوم': 'zoom', 'زووم': 'zoom' }),
      paymentCycle: optEnumField(g.paymentCycle,
        ['per_lesson', '4_lessons', '8_lessons', '12_lessons', 'monthly'] as const,
        { per_session: 'per_lesson', 'شهري': 'monthly',
          'بالحصة': 'per_lesson' }),
      // R23R27: mode/links/durations/color spread raw — 'Online' mode
      // missed exact checks, javascript:/file: group links persisted
      // as hrefs, string durations concatenated, object color crashed
      // style interpolation.
      mode: (typeof g.mode === 'string'
        && ['online', 'zoom', 'meet', 'remote', 'virtual', 'أونلاين', 'اونلاين',
          'عن_بعد', 'عن بعد', 'distance', 'e-learning', 'elearning', 'teams',
          'webex', 'تعليم عن بعد'].includes(g.mode.trim().toLowerCase()))
        ? 'online' as const
        : (typeof g.mode === 'string' && g.mode.trim() ? 'offline' as const : undefined),
      zoomLink: safeHttpLink(g.zoomLink),
      meetLink: safeHttpLink(g.meetLink),
      whatsAppGroupLink: safeHttpLink(g.whatsAppGroupLink),
      lessonDurationMinutes: sanitizeOptionalNumber(g.lessonDurationMinutes),
      duration: sanitizeOptionalNumber(g.duration),
      color: typeof g.color === 'string' && g.color.trim() ? g.color : '#2563eb',
      schedules: schedulesField(g.schedules) // R23R28 canonical slots
    });
  }

  // Sanitize Students
  const rawStudents: any[] = Array.isArray(data.students) ? data.students : [];
  const sanitizedStudents: Student[] = [];
  // R20-fix3 (army16 P3-6): per-student avatar drops count toward
  // the same surfaced warning as the total-ceiling drops.
  let droppedAvatarCount = 0;
  for (let i = 0; i < rawStudents.length; i++) {
    const s = rawStudents[i];
    if (!s || typeof s !== 'object' || Array.isArray(s)) continue;

    const id = refField(s.id) || `st_imp_${Date.now()}_${i}`;
    const name = typeof s.name === 'string' ? s.name : (s.name ? String(s.name) : 'Unnamed Student');
    
    // Legacy fallback: if groupId is missing but groupName matches an existing group
    let groupId = refField(s.groupId) || '';
    if ((!groupId || !validGroupIds.has(groupId)) && typeof s.groupName === 'string' && s.groupName.trim()) {
      const mappedId = groupNameToIdMap.get(s.groupName.trim().toLowerCase());
      if (mappedId) {
        groupId = mappedId;
      }
    }

    // R20-data9: keep data:image avatars up to a generous cap.
    // Team25: non-data avatars were unchecked — javascript:/file:
    // URLs and multi-MB strings persisted verbatim.
    const rawAvatar = typeof s.avatarUrl === 'string' && s.avatarUrl.trim() ? s.avatarUrl : undefined;
    let avatarUrl = safeAvatarUrl(s.avatarUrl);
    if (rawAvatar && !avatarUrl) {
      droppedAvatarCount++;
    }

    sanitizedStudents.push({
      ...s,
      id,
      name,
      groupId,
      certificateName: typeof s.certificateName === 'string' && s.certificateName.trim() ? s.certificateName.trim() : (!/[\u0600-\u06FF]/.test(name) ? name : ''),
      parentPhone: typeof s.parentPhone === 'string' ? s.parentPhone : '',
      studentPhone: typeof s.studentPhone === 'string' ? s.studentPhone : '',
      notes: typeof s.notes === 'string' ? s.notes : '',
      avatarUrl,
      attendanceRate: sanitizeOptionalNumber(s.attendanceRate),
      homeworkRate: sanitizeOptionalNumber(s.homeworkRate),
      examAverage: sanitizeOptionalNumber(s.examAverage),
      customBalance: sanitizeOptionalNumber(s.customBalance),
      ...normalizeArchivedState(s), // R23R10 legacy archived:true
      // R23R26: enum fields spread raw (see optEnumField).
      gender: optEnumField(s.gender, ['male', 'female'] as const,
        { m: 'male', f: 'female', boy: 'male', girl: 'female',
          'ذكر': 'male', 'أنثى': 'female', 'انثى': 'female',
          'ولد': 'male', 'بنت': 'female', 'طالب': 'male',
          'طالبة': 'female', weiblich: 'female', 'männlich': 'male' }),
      parentContactType: optEnumField(s.parentContactType,
        ['phone', 'username'] as const),
      studentContactType: optEnumField(s.studentContactType,
        ['phone', 'username'] as const),
      paymentStatus: optEnumField(s.paymentStatus,
        ['paid', 'pending', 'partial', 'exempted', 'not_paid', 'due'] as const,
        paymentStatusAliases),
      paymentDueTiming: optEnumField(s.paymentDueTiming,
        ['upfront', 'on_completion'] as const,
        { in_advance: 'upfront', advance: 'upfront', 'مقدما': 'upfront',
          'مقدماً': 'upfront', 'عند_الانتهاء': 'on_completion',
          'بعد_الانتهاء': 'on_completion' }),
      scheduleRecurrence: recurrenceField(s.scheduleRecurrence),
      // R23R27: paymentPlan + money/count fields spread raw —
      // 'Custom-Bundle' missed === 'custom_bundle' and string amounts
      // concatenated in balance sums.
      paymentPlan: optEnumField(s.paymentPlan,
        ['per_lesson', '4_lessons', '8_lessons', '12_lessons',
          'custom_bundle'] as const,
        { per_session: 'per_lesson', bundle: 'custom_bundle',
          'بالحصة': 'per_lesson', 'باقة': 'custom_bundle' }),
      pricePerLesson: sanitizeOptionalNumber(s.pricePerLesson),
      bundleSize: sanitizeOptionalNumber(s.bundleSize),
      customBundlePrice: sanitizeOptionalNumber(s.customBundlePrice),
      advanceBalance: sanitizeOptionalNumber(s.advanceBalance),
      monthlyFee: sanitizeOptionalNumber(s.monthlyFee),
      packageProgress: sanitizeOptionalNumber(s.packageProgress),
      totalLessonsCount: sanitizeOptionalNumber(s.totalLessonsCount),
      completedLessonsCount: sanitizeOptionalNumber(s.completedLessonsCount),
      // R23R28: object grade/parentName crashed render; schedule
      // fields and a variant joinedDate spread raw.
      grade: strField(s.grade) || '',
      parentName: strField(s.parentName) || '',
      joinedDate: isoDateField(s.joinedDate) || undefined,
      scheduleDays: scheduleDaysField(s.scheduleDays),
      scheduleTime: hhMmField(s.scheduleTime),
      documents: sanitizeStudentDocuments(s.documents)
    });
  }

  // Sanitize Lessons
  const rawLessons: any[] = Array.isArray(data.lessons) ? data.lessons : [];
  const sanitizedLessons: Lesson[] = [];
  for (let i = 0; i < rawLessons.length; i++) {
    const l = rawLessons[i];
    if (!l || typeof l !== 'object' || Array.isArray(l)) continue;

    const id = refField(l.id) || `les_imp_${Date.now()}_${i}`;
    // R23R28: variant/junk lesson dates spread raw — a '22/12/2026'
    // lesson never matched the ISO calendar day and vanished.
    const date = isoDateField(l.date) || formatLocalDate();
    // R23R25: exact-lowercase gate reset 'Cancelled'/'COMPLETED'/
    // 'in-progress'/Arabic states to scheduled — a cancelled lesson
    // resurrected on restore.
    const status = enumField(l.status,
      ['scheduled', 'in_progress', 'completed', 'cancelled', 'pending_action', 'moved'] as const,
      'scheduled',
      { canceled: 'cancelled', done: 'completed', pending: 'pending_action',
        'ملغية': 'cancelled', 'ملغي': 'cancelled', 'مكتملة': 'completed',
        'منجزة': 'completed', 'تمت': 'completed', 'مجدولة': 'scheduled',
        'جارية': 'in_progress', 'قيد_التنفيذ': 'in_progress',
        'منقولة': 'moved', 'مؤجلة': 'moved' });

    // Legacy fallback: if groupId is missing but groupName matches an existing group
    let groupId = refField(l.groupId) || '';
    if ((!groupId || !validGroupIds.has(groupId)) && typeof l.groupName === 'string' && l.groupName.trim()) {
      const mappedId = groupNameToIdMap.get(l.groupName.trim().toLowerCase());
      if (mappedId) {
        groupId = mappedId;
      }
    }

    let groupName = typeof l.groupName === 'string' ? l.groupName : '';
    if (groupId && validGroupIds.has(groupId)) {
      const targetGroup = sanitizedGroups.find(g => g.id === groupId);
      if (targetGroup) {
        groupName = targetGroup.name;
      }
    }

    let report = l.report;
    if (report && typeof report === 'object') {
      report = sanitizeEntityForGrainPrivacy({
        ...report,
        // R23R27: report statuses + per-student maps spread raw —
        // 'Present'/'Completed'/'حاضر'/'Yes' missed exact-match
        // consumers and string amountPaid concatenated.
        attendanceStatus: optEnumField(report.attendanceStatus,
          ['present', 'absent', 'late'] as const,
          { 'حاضر': 'present', 'حضور': 'present', 'غائب': 'absent',
            'غياب': 'absent', 'متأخر': 'late', 'تأخير': 'late' }),
        homeworkStatus: optEnumField(report.homeworkStatus,
          ['assigned', 'completed', 'not_completed'] as const,
          { done: 'completed', 'مكتمل': 'completed', 'تم': 'completed',
            'غير_مكتمل': 'not_completed', 'لم_يكتمل': 'not_completed' }),
        studentAttendance: isPlainRecord(report.studentAttendance)
          ? Object.fromEntries(Object.entries(report.studentAttendance)
              .map(([k, val]) => [k, optEnumField(val,
                ['present', 'absent', 'late'] as const,
                { 'حاضر': 'present', 'حضور': 'present', 'غائب': 'absent',
                  'غياب': 'absent', 'متأخر': 'late', 'تأخير': 'late' })])
              .filter(([, val]) => val !== undefined))
          : undefined,
        studentHomeworkDone: isPlainRecord(report.studentHomeworkDone)
          ? Object.fromEntries(Object.entries(report.studentHomeworkDone)
              .map(([k, val]) => [k, optEnumField(val,
                ['yes', 'no', 'none'] as const,
                { 'نعم': 'yes', 'لا': 'no', 'بدون': 'none',
                  'لا_يوجد': 'none' })])
              .filter(([, val]) => val !== undefined))
          : undefined,
        paymentStatus: optEnumField(report.paymentStatus,
          ['paid', 'pending', 'partial', 'exempted', 'not_paid', 'due'] as const,
          paymentStatusAliases),
        // R23R32: per-student payment map spread raw — 'Paid'/
        // 'مدفوع' missed exact-match consumers, '1,600'/'٤٠٠'
        // counted 0 and boolean true survived as invented money.
        studentPayments: isPlainRecord(report.studentPayments)
          ? Object.fromEntries(Object.entries(report.studentPayments)
              .filter(([, val]) => isPlainRecord(val))
              .map(([k, val]: [string, any]) => [k, {
                ...val,
                status: enumField(val.status,
                  ['paid', 'pending', 'partial', 'exempted', 'not_paid', 'due'] as const,
                  'pending', paymentStatusAliases),
                amount: Math.max(0, sanitizeNumber(val.amount, 0)),
              }]))
          : undefined,
        amountPaid: sanitizeOptionalNumber(report.amountPaid),
        quizScore: sanitizeOptionalNumber(report.quizScore),
        examScore: sanitizeOptionalNumber(report.examScore),
        dictationScore: sanitizeOptionalNumber(report.dictationScore),
        arabicExamScore: sanitizeOptionalNumber(report.arabicExamScore),
        recordingLink: safeHttpLink(report.recordingLink),
        recordingLink2: safeHttpLink(report.recordingLink2),
        zoomMeetingLink: safeHttpLink(report.zoomMeetingLink),
        grainMeta: sanitizeGrainLessonMetadata(report.grainMeta)
      });
    }

    const rec1 = safeHttpLink(l.recordingLink) || report?.recordingLink || undefined;
    const rec2 = safeHttpLink(l.recordingLink2) || report?.recordingLink2 || undefined;
    const zoomLink = safeHttpLink(l.zoomMeetingLink) || report?.zoomMeetingLink || undefined;
    const cleanGrainMeta = sanitizeGrainLessonMetadata(l.grainMeta || report?.grainMeta);

    sanitizedLessons.push(sanitizeEntityForGrainPrivacy({
      ...l,
      id,
      date,
      time: hhMmField(l.time), // R23R28 '5:00 PM' spread raw
      status,
      groupId,
      groupName: groupName || l.groupName,
      studentId: refField(l.studentId),
      // R23R26: enum fields spread raw (see optEnumField).
      type: (typeof l.type === 'string'
        && ['online', 'zoom', 'meet', 'remote', 'virtual', 'أونلاين', 'اونلاين',
          'عن_بعد', 'عن بعد', 'distance', 'e-learning', 'elearning', 'teams',
          'webex', 'تعليم عن بعد'].includes(l.type.trim().toLowerCase()))
        ? 'online' : 'offline',
      paymentStatus: enumField(l.paymentStatus,
        ['paid', 'pending', 'partial', 'exempted', 'not_paid', 'due'] as const,
        'pending', paymentStatusAliases),
      offlinePaymentAction: optEnumField(l.offlinePaymentAction,
        ['paid_now', 'will_pay_next', 'partially_paid', 'not_paid'] as const,
        { 'دفع_الآن': 'paid_now', 'سيدفع_لاحقا': 'will_pay_next',
          'دفع_جزئي': 'partially_paid', 'لم_يدفع': 'not_paid' }),
      biweeklyWeek: (typeof l.biweeklyWeek === 'string'
        && ['a', 'b'].includes(l.biweeklyWeek.trim().toLowerCase()))
        ? l.biweeklyWeek.trim().toUpperCase() as 'A' | 'B' : undefined,
      scheduleRecurrence: recurrenceField(l.scheduleRecurrence),
      sessionNumber: sanitizeOptionalNumber(l.sessionNumber),
      price: sanitizeOptionalNumber(l.price),
      // R23R27: string amounts/duration/totalSessions concatenated
      // or NaN'd downstream; javascript: meetingLink persisted.
      durationMinutes: sanitizeOptionalNumber(l.durationMinutes),
      duration: sanitizeOptionalNumber(l.duration),
      amountDue: sanitizeOptionalNumber(l.amountDue),
      amountPaid: sanitizeOptionalNumber(l.amountPaid),
      totalSessionsInPackage: sanitizeOptionalNumber(l.totalSessionsInPackage),
      meetingLink: safeHttpLink(l.meetingLink),
      recordingLink: rec1,
      recordingLink2: rec2,
      // Team25: unconditional — the conditional spread left the raw
      // ...l zoomMeetingLink/grainMeta in place when sanitization
      // rejected them.
      zoomMeetingLink: zoomLink,
      grainMeta: cleanGrainMeta,
      report,
      deleted: deletedRecordFlag(l) // R23R25 tombstone spellings
    }));
  }

  // Sanitize Payments
  const rawPayments: any[] = Array.isArray(data.payments) ? data.payments : [];
  const sanitizedPayments: PaymentRecord[] = [];
  for (let i = 0; i < rawPayments.length; i++) {
    const p = rawPayments[i];
    if (!p || typeof p !== 'object' || Array.isArray(p)) continue;

    const id = refField(p.id) || `pay_imp_${Date.now()}_${i}`;
    // R20-data3: real PaymentStatus set — exempted/partial/not_paid/due
    // used to collapse to 'pending' (phantom debts after restore).
    // R23R25: 'Paid'/'partially-paid'/'مدفوع' reset to pending —
    // a settled payment restored as phantom debt.
    const status = enumField(p.status,
      ['paid', 'pending', 'partial', 'exempted', 'not_paid', 'due'] as const,
      'pending',
      { partially_paid: 'partial', overdue: 'due', 'مدفوع': 'paid',
        'مدفوعة': 'paid', 'جزئي': 'partial', 'مدفوع_جزئيا': 'partial',
        'غير_مدفوع': 'not_paid', 'معفي': 'exempted', 'معفاة': 'exempted',
        'مستحق': 'due', 'متأخر': 'due', 'قيد_الانتظار': 'pending' });

    let groupId = refField(p.groupId) || '';
    if ((!groupId || !validGroupIds.has(groupId)) && typeof p.groupName === 'string' && p.groupName.trim()) {
      const mappedId = groupNameToIdMap.get(p.groupName.trim().toLowerCase());
      if (mappedId) {
        groupId = mappedId;
      }
    }
    if (!groupId && refField(p.studentId)) {
      const student = sanitizedStudents.find(s => s.id === refField(p.studentId));
      if (student && student.groupId) {
        groupId = student.groupId;
      }
    }

    sanitizedPayments.push({
      ...p,
      id,
      status,
      studentId: refField(p.studentId) || '',
      groupId,
      amountDue: Math.max(0, sanitizeNumber(p.amountDue, 0)),
      amountPaid: Math.max(0, sanitizeNumber(p.amountPaid, 0)),
      discountAmount: Math.max(0, sanitizeNumber(p.discountAmount, 0)),
      bundleSize: Math.max(0, sanitizeNumber(p.bundleSize, 0)),
      // R23R32: amount/advanceAmount/refundAmount/remainingBalance/
      // cycleNumber spread raw — grouped/Arabic money ('1,600'/'٤٠٠')
      // stayed a string (0 in Number() consumers, recorded cash
      // lost) and boolean true survived as invented money. Optional
      // fields: boolean/junk drops to undefined, never 1 EGP.
      amount: sanitizeOptionalNumber(p.amount) === undefined
        ? undefined : Math.max(0, sanitizeOptionalNumber(p.amount)!),
      advanceAmount: sanitizeOptionalNumber(p.advanceAmount) === undefined
        ? undefined : Math.max(0, sanitizeOptionalNumber(p.advanceAmount)!),
      refundAmount: sanitizeOptionalNumber(p.refundAmount) === undefined
        ? undefined : Math.max(0, sanitizeOptionalNumber(p.refundAmount)!),
      remainingBalance: sanitizeOptionalNumber(p.remainingBalance) === undefined
        ? undefined : Math.max(0, sanitizeOptionalNumber(p.remainingBalance)!),
      cycleNumber: sanitizeOptionalNumber(p.cycleNumber),
      lessonIds: Array.isArray(p.lessonIds) ? p.lessonIds.filter((lid: any) => typeof lid === 'string') : [],
      deleted: deletedRecordFlag(p) // R23R25 tombstone spellings
    });
  }

  // Sanitize Notifications
  const rawNotifications: any[] = Array.isArray(data.notifications) ? data.notifications : [];
  const sanitizedNotifications: NotificationItem[] = [];
  for (let i = 0; i < rawNotifications.length; i++) {
    const n = rawNotifications[i];
    if (!n || typeof n !== 'object' || Array.isArray(n)) continue;

    const id = refField(n.id) || `notif_imp_${Date.now()}_${i}`;
    sanitizedNotifications.push({
      ...n,
      id,
      title: typeof n.title === 'string' ? n.title : 'Notification',
      message: typeof n.message === 'string' ? n.message : '',
      // R23R26: 'Payment'/'دفع' spread raw for exact-match consumers.
      type: enumField(n.type, ['reminder', 'payment', 'system'] as const,
        'system',
        { 'دفع': 'payment', 'تذكير': 'reminder', 'نظام': 'system' }),
      // R23R13: junk date survived (Invalid Date in the list) and
      // read:'false' rendered read via Boolean('false').
      date: typeof n.date === 'string' && Number.isFinite(Date.parse(n.date))
        ? n.date : new Date().toISOString(),
      read: n.read === true || n.read === 1 || boolString(n.read) === true,
      deleted: deletedRecordFlag(n) // R23R25 tombstone spellings
    });
  }

  // Sanitize Certificates
  const rawCertificates: any[] = Array.isArray(data.certificates) ? data.certificates : [];
  const sanitizedCertificates: CertificateRecord[] = [];
  for (let i = 0; i < rawCertificates.length; i++) {
    const c = rawCertificates[i];
    if (!c || typeof c !== 'object' || Array.isArray(c)) continue;

    const id = refField(c.id) || `cert_imp_${Date.now()}_${i}`;
    sanitizedCertificates.push({
      ...c,
      id,
      studentId: refField(c.studentId) || '',
      studentName: typeof c.studentName === 'string' ? c.studentName : 'Student',
      // R23R5: recipientName fell back to the RAW studentName — an
      // object studentName survived as an object recipientName and
      // crashed every certificate template render. Same for the
      // type/language/template keys (object values reached lookups).
      recipientName: typeof c.recipientName === 'string' && c.recipientName.trim()
        ? c.recipientName
        : (typeof c.studentName === 'string' && c.studentName.trim() ? c.studentName : 'Student'),
      // R23R27: 'Outstanding Achievement'/'Royal-Emerald' kept case/
      // separator spellings template lookups (underscore keys) miss.
      certificateType: typeof c.certificateType === 'string' && c.certificateType.trim()
        ? c.certificateType.trim().toLowerCase().replace(/[-\s]+/g, '_')
        : 'achievement',
      // R23R26: 'Arabic'/'DE' spread raw — templates compare === 'ar'.
      language: enumField(c.language, ['en', 'de', 'ar'] as const, 'en',
        { arabic: 'ar', german: 'de', english: 'en', 'عربي': 'ar',
          'العربية': 'ar', 'ألماني': 'de', 'الألمانية': 'de',
          'إنجليزي': 'en' }),
      template: typeof c.template === 'string' && c.template.trim()
        ? (/^ai_bg_/i.test(c.template.trim()) ? c.template.trim()
          : c.template.trim().toLowerCase().replace(/[-\s]+/g, '_'))
        : 'classic',
      title: typeof c.title === 'string' ? c.title : 'Certificate of Achievement',
      description: typeof c.description === 'string' ? c.description : '',
      issueDate: typeof c.issueDate === 'string' ? c.issueDate : formatLocalDate(),
      createdAt: parseUpdatedAt(c.createdAt),
      deleted: deletedRecordFlag(c) // R23R25 tombstone spellings
    });
  }

  // Sanitize HOD German Students
  const rawHodStudents: any[] = Array.isArray(data.hodStudents) ? data.hodStudents : (Array.isArray(data.schoolSettings?.germanStudents) ? data.schoolSettings.germanStudents : []);
  const sanitizedHodStudents: HodGermanStudent[] = [];
  for (let i = 0; i < rawHodStudents.length; i++) {
    const s = rawHodStudents[i];
    if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
    const id = refField(s.id) || `hod_st_${Date.now()}_${i}`;
    const nameAr = typeof s.nameAr === 'string' && s.nameAr.trim() ? s.nameAr.trim() : (typeof s.name === 'string' ? s.name.trim() : 'طالب جديد');
    const nameEn = typeof s.nameEn === 'string' && s.nameEn.trim() ? s.nameEn.trim() : (typeof s.name === 'string' ? s.name.trim() : 'New Student');
    const gradeClass = typeof s.gradeClass === 'string' && s.gradeClass.trim() ? s.gradeClass.trim().toUpperCase() : (typeof s.className === 'string' ? s.className.trim().toUpperCase() : '10A');
    const gender = hodGenderField(s.gender); // R23R13
    const busLine = typeof s.busLine === 'string' ? s.busLine : 'N/A';

    sanitizedHodStudents.push({
      ...s,
      id,
      name: typeof s.name === 'string' ? s.name : nameAr,
      nameAr,
      nameEn,
      gradeClass,
      gender,
      secondLanguage: 'German',
      busLine,
      stage: typeof s.stage === 'string' ? s.stage : 'primary',
      grade: typeof s.grade === 'string' ? s.grade : 'Grade 1',
      className: gradeClass,
      // R23R10: legacy archived:true wins over status 'active';
      // other free-string statuses preserved, junk -> 'active'.
      status: normalizeArchivedState(s).archived ? 'archived'
        : (typeof s.status === 'string' && s.status.trim() ? s.status.trim() : 'active'),
      archived: normalizeArchivedState(s).archived,
      gpa: finiteField(s.gpa), // R23R6: object gpa spread raw
      createdAt: strField(s.createdAt),
      updatedAt: parseUpdatedAt(s.updatedAt),
      deleted: normalizeArchivedState(s).deleted
    });
  }

  // Sanitize HOD Complaints
  const rawHodComplaints: any[] = Array.isArray(data.hodComplaints) ? data.hodComplaints : [];
  const sanitizedHodComplaints: Complaint[] = [];
  for (let i = 0; i < rawHodComplaints.length; i++) {
    const c = rawHodComplaints[i];
    if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
    sanitizedHodComplaints.push(sanitizeComplaintRecord(c, i)); // R23R6
  }

  // Sanitize HOD Student Action Plans
  const rawHodActionPlans: any[] = Array.isArray(data.hodActionPlans) ? data.hodActionPlans : [];
  const sanitizedHodActionPlans: StudentActionPlan[] = [];
  for (let i = 0; i < rawHodActionPlans.length; i++) {
    const a = rawHodActionPlans[i];
    if (!a || typeof a !== 'object' || Array.isArray(a)) continue;
    // R23R4: shared sanitizer — the old shape rewrote actionSteps[]
    // to '' (steps lost + .map/.join crash after restore).
    sanitizedHodActionPlans.push(sanitizeActionPlanRecord(a, i));
  }

  // Sanitize HOD Visit Records
  const rawHodVisits: any[] = Array.isArray(data.hodVisits) ? data.hodVisits : [];
  const sanitizedHodVisits: VisitRecord[] = [];
  for (let i = 0; i < rawHodVisits.length; i++) {
    const v = rawHodVisits[i];
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    sanitizedHodVisits.push(sanitizeVisitRecord(v, i)); // R23R6
  }

  // Sanitize Custom AI Backgrounds
  const rawCustomBg: any[] = Array.isArray(data.customAiBackgrounds) ? data.customAiBackgrounds : [];
  const sanitizedCustomBg: AICertificateBackground[] = [];
  for (let i = 0; i < rawCustomBg.length; i++) {
    const bg = rawCustomBg[i];
    if (!bg || typeof bg !== 'object' || Array.isArray(bg)) continue;
    const id = refField(bg.id) || `ai_bg_${Date.now()}_${i}`;
    // R23R13: NaN/negative createdAt kept verbatim.
    const createdAtNum = typeof bg.createdAt === 'number' && Number.isFinite(bg.createdAt) && bg.createdAt > 0
      ? bg.createdAt : Date.now();
    sanitizedCustomBg.push({
      ...bg,
      id,
      name: typeof bg.name === 'string' ? bg.name : 'Custom Background',
      // Team25: same scheme/size rule as avatars (stored cap for
      // generated backgrounds is ~1.5MB; 8M chars is generous).
      // R23R13: the https branch had NO length cap — a multi-MB
      // "URL" persisted verbatim like the avatar bug Team25 fixed.
      dataUrl: typeof bg.dataUrl === 'string' &&
        ((/^data:image\//i.test(bg.dataUrl) && bg.dataUrl.length <= 8_000_000) ||
          (/^https?:\/\//i.test(bg.dataUrl) && bg.dataUrl.length <= 4096))
        ? bg.dataUrl : '',
      createdAt: createdAtNum,
      updatedAt: parseUpdatedAt(bg.updatedAt, createdAtNum),
      deleted: deletedRecordFlag(bg)
    });
  }

  // Sanitize School Notes
  const rawSchoolNotes: any[] = Array.isArray(data.schoolNotes) ? data.schoolNotes : [];
  const sanitizedSchoolNotes: SchoolNote[] = [];
  for (let i = 0; i < rawSchoolNotes.length; i++) {
    const n = rawSchoolNotes[i];
    if (!n || typeof n !== 'object' || Array.isArray(n)) continue;
    const id = refField(n.id) || `note_${Date.now()}_${i}`;
    sanitizedSchoolNotes.push({
      ...n,
      id,
      // R23R25: 'Student'/طالب/فصل restored as a lesson note.
      type: enumField(n.type, ['class', 'student', 'lesson'] as const, 'lesson',
        { 'طالب': 'student', 'فصل': 'class', 'صف': 'class',
          'حصة': 'lesson', 'درس': 'lesson' }),
      text: typeof n.text === 'string' ? n.text : '',
      // R23R13: junk createdAt / NaN version survived.
      createdAt: typeof n.createdAt === 'string' && Number.isFinite(Date.parse(n.createdAt))
        ? n.createdAt : new Date().toISOString(),
      updatedAt: parseUpdatedAt(n.updatedAt),
      deleted: deletedRecordFlag(n),
      version: typeof n.version === 'number' && Number.isFinite(n.version) && n.version > 0
        ? Math.round(n.version) : 1,
      // R23R30: pinned:'false' counted pinned, a string tags value
      // crashed HodHub search, numeric teacherId never matched.
      pinned: deletedFlag(n.pinned),
      tags: [...new Set(stringArrayField(n.tags).map((t) => t.trim()).filter(Boolean))],
      teacherId: refField(n.teacherId),
      teacherName: strField(n.teacherName),
      classId: refField(n.classId),
      className: typeof n.className === 'string' ? n.className : undefined,
      studentId: refField(n.studentId),
      studentName: typeof n.studentName === 'string' ? n.studentName : undefined,
      lessonId: refField(n.lessonId),
      subjectName: typeof n.subjectName === 'string' ? n.subjectName : undefined,
      date: isoDateField(n.date) || undefined, // R23R13
      periodNumber: clampIntField(n.periodNumber, 1, 16)
    });
  }

  // Sanitize Finance Accounts
  const rawFinanceAccounts: any[] = Array.isArray(data.financeAccounts) ? data.financeAccounts : [];
  const sanitizedFinanceAccounts: FinanceAccount[] = [];
  for (let i = 0; i < rawFinanceAccounts.length; i++) {
    const acc = rawFinanceAccounts[i];
    if (!acc || typeof acc !== 'object' || Array.isArray(acc)) continue;
    const id = refField(acc.id) || `facc_imp_${Date.now()}_${i}`;
    sanitizedFinanceAccounts.push({
      ...acc,
      id,
      name: typeof acc.name === 'string' ? acc.name : 'Account',
      // R23R25: 'Bank'/محفظة/credit-card reset to cash.
      type: enumField(acc.type,
        ['cash', 'bank', 'wallet', 'credit', 'investment', 'other'] as const, 'cash',
        { credit_card: 'credit', 'محفظة': 'wallet', 'بنك': 'bank',
          'بنكي': 'bank', 'نقدي': 'cash', 'استثمار': 'investment',
          'ائتمان': 'credit' }),
      openingBalance: sanitizeNumber(acc.openingBalance, 0),
      currentBalance: sanitizeNumber(acc.currentBalance, 0),
      // Army12 #7: every other numeric account field too — a string
      // initialBalance concatenated with each transaction amount
      // ("1000" + 500 = 1000500), and string investment totals did
      // the same in the generation loops.
      initialBalance: sanitizeOptionalNumber(acc.initialBalance),
      initialCapital: sanitizeOptionalNumber(acc.initialCapital),
      totalContributions: sanitizeOptionalNumber(acc.totalContributions),
      accumulatedReturns: sanitizeOptionalNumber(acc.accumulatedReturns),
      creditLimit: sanitizeOptionalNumber(acc.creditLimit),
      annualInterestRate: sanitizeOptionalNumber(acc.annualInterestRate),
      annualRate: sanitizeOptionalNumber(acc.annualRate),
      recurringContributionAmount: sanitizeOptionalNumber(acc.recurringContributionAmount),
      // Marker dates: keep only a real calendar date, else absent
      // (a garbage/empty nextContributionDate silently stopped
      // generation forever — army12 #6).
      nextContributionDate: normalizeDateToISO(String(acc.nextContributionDate || '').substring(0, 10)) || undefined,
      lastCompoundedDate: normalizeDateToISO(String(acc.lastCompoundedDate || '').substring(0, 10)) || undefined,
      investmentAccrualStartDate: normalizeDateToISO(String(acc.investmentAccrualStartDate || '').substring(0, 10)) || undefined,
      // R23R27: lowercase 'egp' stayed lowercase in every amount
      // (profile currency learned this in R15, account never did).
      currency: (() => { const cur = typeof acc.currency === 'string'
          ? acc.currency.trim() : '';
        return cur ? (/^[A-Za-z]{3}$/.test(cur) ? cur.toUpperCase() : cur)
          : 'EGP'; })(),
      createdAt: typeof acc.createdAt === 'string' ? acc.createdAt : new Date().toISOString(),
      updatedAt: parseUpdatedAt(acc.updatedAt),
      deleted: deletedRecordFlag(acc), // R23R23 finance tombstone spellings
      version: typeof acc.version === 'number' ? acc.version : 1
    });
  }

  // Sanitize Finance Categories
  const rawFinanceCategories: any[] = Array.isArray(data.financeCategories) ? data.financeCategories : [];
  const sanitizedFinanceCategories: FinanceCategory[] = [];
  for (let i = 0; i < rawFinanceCategories.length; i++) {
    const cat = rawFinanceCategories[i];
    if (!cat || typeof cat !== 'object' || Array.isArray(cat)) continue;
    const id = refField(cat.id) || `fcat_imp_${Date.now()}_${i}`;
    sanitizedFinanceCategories.push({
      ...cat,
      id,
      name: typeof cat.name === 'string' ? cat.name : 'Category',
      // R23R25: 'Expense'/مصروف reset to income.
      type: enumField(cat.type, ['income', 'expense', 'transfer'] as const, 'income',
        { 'مصروف': 'expense', 'مصروفات': 'expense', 'إيراد': 'income',
          'دخل': 'income', 'تحويل': 'transfer' }),
      createdAt: typeof cat.createdAt === 'string' ? cat.createdAt : new Date().toISOString(),
      updatedAt: parseUpdatedAt(cat.updatedAt),
      deleted: deletedRecordFlag(cat), // R23R23
      version: typeof cat.version === 'number' ? cat.version : 1
    });
  }

  // Sanitize Finance Transactions
  const rawFinanceTransactions: any[] = Array.isArray(data.financeTransactions) ? data.financeTransactions : [];
  const sanitizedFinanceTransactions: FinanceTransaction[] = [];
  for (let i = 0; i < rawFinanceTransactions.length; i++) {
    const tx = rawFinanceTransactions[i];
    if (!tx || typeof tx !== 'object' || Array.isArray(tx)) continue;
    const id = refField(tx.id) || `ftx_imp_${Date.now()}_${i}`;
    sanitizedFinanceTransactions.push({
      ...tx,
      id,
      // R20-data4: investment_return/adjustment are real types; a
      // negative adjustment keeps its sign; a missing accountId is
      // NOT invented as acc_main_cash.
      // R23R25: 'EXPENSE'/مصروف reset to income.
      type: enumField(tx.type,
        ['income', 'expense', 'transfer', 'adjustment', 'investment_return'] as const,
        'income',
        { 'مصروف': 'expense', 'إيراد': 'income', 'دخل': 'income',
          'تحويل': 'transfer', 'تسوية': 'adjustment',
          'عائد_استثمار': 'investment_return' }),
      // R20P2-9: a negative investment_return is a real loss — keep
      // its sign like adjustment instead of clipping it to 0.
      amount: (['adjustment', 'investment_return', 'تسوية', 'عائد_استثمار'].includes(
        String(tx.type || '').trim().toLowerCase().replace(/[-\s]+/g, '_')))
        ? sanitizeNumber(tx.amount, 0) : Math.max(0, sanitizeNumber(tx.amount, 0)),
      accountId: refField(tx.accountId) || '',
      // R20P2-9: quarantine-mark orphans (no/unknown account) instead
      // of inventing one — income readers exclude them, UI can surface.
      ...((typeof tx.accountId !== 'string' || !tx.accountId || !sanitizedFinanceAccounts.some(a => a.id === tx.accountId))
        ? { orphanedAccount: true } : {}),
      toAccountId: refField(tx.toAccountId),
      categoryId: refField(tx.categoryId),
      date: typeof tx.date === 'string' ? tx.date : formatLocalDate(),
      note: typeof tx.note === 'string' ? tx.note : '',
      relatedStudentId: refField(tx.relatedStudentId),
      relatedPaymentId: refField(tx.relatedPaymentId),
      createdAt: typeof tx.createdAt === 'string' ? tx.createdAt : new Date().toISOString(),
      updatedAt: parseUpdatedAt(tx.updatedAt),
      deleted: deletedRecordFlag(tx), // R23R23
      version: typeof tx.version === 'number' ? tx.version : 1
    });
  }

  // Sanitize Finance Recurring
  const rawFinanceRecurring: any[] = Array.isArray(data.financeRecurring) ? data.financeRecurring : [];
  const sanitizedFinanceRecurring: FinanceRecurring[] = [];
  for (let i = 0; i < rawFinanceRecurring.length; i++) {
    const rec = rawFinanceRecurring[i];
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) continue;
    const id = refField(rec.id) || `frec_imp_${Date.now()}_${i}`;
    sanitizedFinanceRecurring.push({
      ...rec,
      id,
      name: typeof rec.name === 'string' ? rec.name : 'Recurring',
      amount: Math.max(0, sanitizeNumber(rec.amount, 0)),
      categoryId: refField(rec.categoryId) || '',
      accountId: refField(rec.accountId) || '', // R20-data4: never invent an account
      ...((typeof rec.accountId !== 'string' || !rec.accountId || !sanitizedFinanceAccounts.some(a => a.id === rec.accountId)) ? { orphanedAccount: true } : {}), // R20P2-9
      // R23R25: 'Weekly'/شهري/سنوي reset to monthly.
      frequency: enumField(rec.frequency,
        ['daily', 'weekly', 'monthly', 'yearly'] as const, 'monthly',
        { 'يومي': 'daily', 'أسبوعي': 'weekly', 'شهري': 'monthly',
          'سنوي': 'yearly', annual: 'yearly' }),
      dueDayOfMonth: sanitizeOptionalNumber(rec.dueDayOfMonth),
      lastPaidDate: typeof rec.lastPaidDate === 'string' ? rec.lastPaidDate : undefined,
      createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
      updatedAt: parseUpdatedAt(rec.updatedAt),
      deleted: deletedRecordFlag(rec), // R23R23
      version: typeof rec.version === 'number' ? rec.version : 1
    });
  }

  // Sanitize Finance Installments
  const rawFinanceInstallments: any[] = Array.isArray(data.financeInstallments) ? data.financeInstallments : [];
  const sanitizedFinanceInstallments: FinanceInstallment[] = [];
  for (let i = 0; i < rawFinanceInstallments.length; i++) {
    const inst = rawFinanceInstallments[i];
    if (!inst || typeof inst !== 'object' || Array.isArray(inst)) continue;
    const id = refField(inst.id) || `finst_imp_${Date.now()}_${i}`;
    
    const orig = Math.max(0, sanitizeNumber(inst.originalAmount ?? inst.amount, 0));
    const down = Math.max(0, sanitizeNumber(inst.downPayment, 0));
    const instAmt = Math.max(0, sanitizeNumber(inst.installmentAmount ?? inst.amountPerInstallment, 0));
    const totalCount = sanitizeNumber(inst.totalInstallments, 1);
    const paidCount = sanitizeNumber(inst.paidInstallments ?? inst.currentInstallment, 0);
    const remaining = Math.max(0, sanitizeNumber(inst.remainingAmount ?? inst.remainingBalance, orig ? Math.max(0, orig - down - paidCount * instAmt) : 0));
    const dueDate = typeof inst.nextDueDate === 'string' ? inst.nextDueDate : (typeof inst.firstDueDate === 'string' ? inst.firstDueDate : (typeof inst.dueDate === 'string' ? inst.dueDate : formatLocalDate()));

    sanitizedFinanceInstallments.push({
      ...inst,
      id,
      name: typeof inst.name === 'string' ? inst.name : 'Installment',
      categoryId: refField(inst.categoryId) || '',
      accountId: refField(inst.accountId) || '', // R20-data4
      ...((typeof inst.accountId !== 'string' || !inst.accountId || !sanitizedFinanceAccounts.some(a => a.id === inst.accountId)) ? { orphanedAccount: true } : {}), // R20P2-9
      originalAmount: orig,
      downPayment: down,
      installmentAmount: instAmt,
      totalInstallments: totalCount,
      paidInstallments: paidCount,
      remainingAmount: remaining,
      // R23R25: 'MONTHLY'/أسبوعي kept raw for exact-match consumers.
      frequency: enumField(inst.frequency,
        ['daily', 'weekly', 'monthly', 'yearly'] as const, 'monthly',
        { 'يومي': 'daily', 'أسبوعي': 'weekly', 'شهري': 'monthly',
          'سنوي': 'yearly', annual: 'yearly' }),
      firstDueDate: typeof inst.firstDueDate === 'string' ? inst.firstDueDate : dueDate,
      nextDueDate: dueDate,
      // R23R25: 'Completed'/متأخر restored active.
      status: enumField(inst.status, ['active', 'completed', 'overdue'] as const,
        'active',
        { done: 'completed', 'مكتمل': 'completed', 'منتهي': 'completed',
          'متأخر': 'overdue', 'نشط': 'active' }),
      // R23R17: notificationsEnabled:'false' restored ON via Boolean().
      notificationsEnabled: boolField(inst.notificationsEnabled, true),
      notes: typeof inst.notes === 'string' ? inst.notes : undefined,
      createdAt: typeof inst.createdAt === 'string' ? inst.createdAt : new Date().toISOString(),
      updatedAt: parseUpdatedAt(inst.updatedAt),
      deleted: deletedRecordFlag(inst), // R23R23 status:'deleted' too
      version: typeof inst.version === 'number' ? inst.version : 1
    });
  }

  // Sanitize Lernstudio Sets
  const rawLernstudioSets: any[] = Array.isArray(data.lernstudioSets) ? data.lernstudioSets : [];
  const sanitizedLernstudioSets: LernstudioSet[] = [];
  for (let i = 0; i < rawLernstudioSets.length; i++) {
    const set = rawLernstudioSets[i];
    if (!set || typeof set !== 'object' || Array.isArray(set)) continue;
    const id = refField(set.id) || `set_${Date.now()}_${i}`;
    // N9-S2: a restore must reproduce the backup, not mutate it — do NOT
    // apply stripHeavyGrammarMediaForSync here. That strip is a P2P/sync
    // payload concern; on the restore path it permanently deleted data-URL
    // item images/audio from the teacher's own sets (including sets the
    // backup never contained, via the merge below). Media is preserved
    // verbatim; normalizeLernstudioSet only fixes shape.
    const normalized = normalizeLernstudioSet({
      ...set,
      id,
      title: typeof set.title === 'string' ? set.title : 'Untitled Set',
      level: set.level || 'A1',
      topic: typeof set.topic === 'string' ? set.topic : 'General',
      difficulty: set.difficulty || 'easy',
      items: Array.isArray(set.items) ? set.items : [],
      customExercises: Array.isArray(set.customExercises) ? set.customExercises : [],
      createdAt: typeof set.createdAt === 'string' ? set.createdAt : new Date().toISOString(),
      updatedAt: parseUpdatedAt(set.updatedAt)
    });
    sanitizedLernstudioSets.push(normalized);
  }

  // Sanitize School & HOD Settings
  const rawSchool = data.schoolSettings || data.profile?.schoolSettings;
  const sanitizedSchool = sanitizeSchoolSettings(rawSchool);

  const sanitizedProfile = isPlainRecord(data.profile) ? {
    ...data.profile,
    // R23R3: typed profile fields were spread raw — an object
    // email/currency/avatarUrl or a string workingDays reached
    // render/storage verbatim, and a corrupt schoolSettings that
    // sanitizeSchoolSettings rejected fell back to the RAW value.
    id: refField(data.profile.id) || 't1', // R23R30 numeric profile id
    displayName: typeof data.profile.displayName === 'string' ? data.profile.displayName : 'Teacher',
    // R23R7: name/defaultLocation spread raw — an object name reached
    // certificate teacherName and an object location the lesson form.
    name: strField(data.profile.name),
    defaultLocation: strField(data.profile.defaultLocation),
    displayNameEn: typeof data.profile.displayNameEn === 'string' ? data.profile.displayNameEn : (typeof data.profile.nameEn === 'string' ? data.profile.nameEn : undefined),
    displayNameAr: typeof data.profile.displayNameAr === 'string' ? data.profile.displayNameAr : (typeof data.profile.nameAr === 'string' ? data.profile.nameAr : undefined),
    nameEn: typeof data.profile.nameEn === 'string' ? data.profile.nameEn : (typeof data.profile.displayNameEn === 'string' ? data.profile.displayNameEn : undefined),
    nameAr: typeof data.profile.nameAr === 'string' ? data.profile.nameAr : (typeof data.profile.displayNameAr === 'string' ? data.profile.displayNameAr : undefined),
    email: strField(data.profile.email) || '',
    avatarUrl: safeAvatarUrl(data.profile.avatarUrl) || '',
    // R23R15: a lowercase code stayed lowercase in every amount.
    currency: (() => { const c = strField(data.profile.currency)?.trim();
      return c ? (/^[A-Za-z]{3}$/.test(c) ? c.toUpperCase() : c) : 'EGP'; })(),
    // R23R14 'DE' dropped; R23R17 BCP47 'de-DE'/'ar_EG' too.
    language: (() => { const l = typeof data.profile.language === 'string'
        ? data.profile.language.trim().toLowerCase().split(/[-_]/)[0] : '';
      return ['ar', 'en', 'de'].includes(l) ? l as 'ar' | 'en' | 'de' : undefined; })(),
    phone: strField(data.profile.phone),
    instaPayId: strField(data.profile.instaPayId),
    vodafoneCashNumber: strField(data.profile.vodafoneCashNumber),
    bankAccount: strField(data.profile.bankAccount),
    paymentLink: safeHttpLink(data.profile.paymentLink),
    instagramAccount: strField(data.profile.instagramAccount),
    whatsappNumber: strField(data.profile.whatsappNumber),
    isGoogleConnected: boolField(data.profile.isGoogleConnected, false),
    lastSyncedAt: strField(data.profile.lastSyncedAt) ?? null,
    workingHours: sanitizeWorkingHours(data.profile.workingHours)
      || { workingDays: [1, 2, 3, 4, 5, 6], startTime: '09:00', endTime: '21:00' },
    weeklyWorkingHours: sanitizeWeeklyWorkingHours(data.profile.weeklyWorkingHours),
    defaultZoomLink: safeHttpLink(data.profile.defaultZoomLink) || '',
    defaultMeetLink: safeHttpLink(data.profile.defaultMeetLink) || '',
    // R23R15: an invalid timezone survived restore and was sent to
    // Zoom verbatim — every meeting create then failed.
    defaultZoomTimezone: (() => { const tz = strField(data.profile.defaultZoomTimezone)?.trim();
      if (!tz) return undefined;
      // R23R17: canonicalize case ('africa/cairo' -> 'Africa/Cairo').
      try { return new Intl.DateTimeFormat('en-US', { timeZone: tz })
        .resolvedOptions().timeZone; }
      catch { return undefined; } })(),
    includeOfflineInGoogleCalendar: optBoolField(data.profile.includeOfflineInGoogleCalendar), // R23R14
    enableLessonAlerts: optBoolField(data.profile.enableLessonAlerts), // R23R14
    enableBrowserPush: optBoolField(data.profile.enableBrowserPush), // R23R14
    parentMessageTemplates: isPlainRecord(data.profile.parentMessageTemplates)
      ? Object.fromEntries(Object.entries(data.profile.parentMessageTemplates)
          .filter(([, v]) => typeof v === 'string'))
      : undefined,
    // R23R13: negative goals / fraction streak reached the dashboard
    // progress math verbatim.
    weeklyIncomeGoal: (() => { const g = finiteField(data.profile.weeklyIncomeGoal); return g !== undefined && g >= 0 ? g : undefined; })(),
    monthlyIncomeGoal: (() => { const g = finiteField(data.profile.monthlyIncomeGoal); return g !== undefined && g >= 0 ? g : undefined; })(),
    financeStreak: clampIntField(data.profile.financeStreak, 0, 100000),
    financeLastActivityDate: strField(data.profile.financeLastActivityDate),
    schoolSettings: sanitizedSchool
  } : undefined;

  // Sanitize RecentlyDeleted & PurgedRecordTombstone entries
  let sanitizedRecentlyDeleted: RecentlyDeletedData | undefined = undefined;
  const rawRec = data.recentlyDeleted || data.profile?.recentlyDeleted;
  if (rawRec && typeof rawRec === 'object' && !Array.isArray(rawRec)) {
    const rawPurged: any[] = Array.isArray(rawRec.purgedRecords) ? rawRec.purgedRecords : [];
    const sanitizedPurged: PurgedRecordTombstone[] = [];
    const validTombstoneTypes = new Set<PurgedRecordTombstone['type']>([
      'student',
      'group',
      'lesson',
      'schoolNotes',
      'notifications',
      'homeworkAssignments',
      'homeworkAssignment',
      'homeworkSubmissions',
      'certificates',
      'certificate',
      'hodStudents',
      'hodComplaints',
      'hodActionPlans',
      'hodVisits',
      'customAiBackgrounds',
      // S8-40: same type set as mergeEngine/types — these used to fall
      // back to 'student' and cascade against the wrong entity.
      'lernstudioSet',
      'lernstudioSets',
      'payment'
    ]);
    for (const p of rawPurged) {
      // R23R29: a numeric-id tombstone was dropped whole — the
      // purged record resurrects on the next merge.
      const purgedId = typeof p?.id === 'string' && p.id.trim() ? p.id.trim()
        : (typeof p?.id === 'number' && Number.isFinite(p.id)
          ? String(p.id) : '');
      if (!p || typeof p !== 'object' || !purgedId) continue;
      // S8-40: unknown types keep their raw type (purge by id, no
      // cascade) — never silently re-typed as 'student'.
      const validType: PurgedRecordTombstone['type'] = p.type;
      const updatedAt = sanitizeNumber(p.updatedAt, Date.now());
      sanitizedPurged.push({
        id: purgedId,
        type: validType,
        purgedAt: typeof p.purgedAt === 'string' && p.purgedAt.trim() ? p.purgedAt : new Date(updatedAt).toISOString(),
        updatedAt,
        originRevision: sanitizeNumber(p.originRevision, 1)
      });
    }

    const sanitizeDeletedEntries = <T extends { id: string }>(arr: any[]): { item: T; deletedAt: string }[] => {
      if (!Array.isArray(arr)) return [];
      const entries = arr
        .filter(e => e && typeof e === 'object' && e.item
          && ((typeof e.item.id === 'string' && e.item.id.trim())
            || (typeof e.item.id === 'number' && Number.isFinite(e.item.id))))
        .map(e => ({
          // R20-data14: preserve unlinkedStudentIds (group restore
          // re-linking) and other entry metadata.
          ...e,
          item: { ...e.item, id: String(e.item.id).trim() } as T,
          deletedAt: typeof e.deletedAt === 'string' && e.deletedAt.trim() ? e.deletedAt : new Date().toISOString(),
          ...(Array.isArray(e.unlinkedStudentIds)
            ? { unlinkedStudentIds: [...new Set(e.unlinkedStudentIds
                .filter((x: any) => typeof x === 'string' && x.trim())
                .map((x: string) => x.trim()))] }
            : {})
        }));
      // R23R29: duplicate trash entries for one id double-restored;
      // the newest deletion wins.
      const byId = new Map<string, typeof entries[number]>();
      for (const e of entries) {
        const prev = byId.get(e.item.id);
        if (!prev || Date.parse(e.deletedAt) >= Date.parse(prev.deletedAt)) {
          byId.set(e.item.id, e);
        }
      }
      return [...byId.values()];
    };

    sanitizedRecentlyDeleted = mergeRecentlyDeleted(
      { students: [], groups: [], lessons: [], purgedRecords: [] },
      {
        students: sanitizeDeletedEntries<Student>(rawRec.students),
        groups: sanitizeDeletedEntries<Group>(rawRec.groups),
        lessons: sanitizeDeletedEntries<Lesson>(rawRec.lessons),
        // S8-40: trashed sets/payments were dropped by sanitization.
        sets: sanitizeDeletedEntries<any>(rawRec.sets),
        payments: sanitizeDeletedEntries<any>(rawRec.payments),
        purgedRecords: mergePurgedTombstones([], sanitizedPurged)
      }
    );
  }

  const rawGrainLearning: any[] = Array.isArray(data.grainGroupLearningRecords) ? data.grainGroupLearningRecords : [];
  const sanitizedGrainLearning: GrainGroupLearningRecord[] = [];
  for (const item of rawGrainLearning) {
    const clean = sanitizeGrainGroupLearningRecord(item);
    if (clean) {
      if (!validGroupIds.has(clean.groupId) && rawGroups.length > 0) {
        clean.obsoleteGroup = true;
      }
      sanitizedGrainLearning.push(clean);
    }
  }

  // R20-data6: duplicate ids inside a collection are dropped here
  // (newest wins, R20-fix3) instead of entering replace-restore
  // doubled and being renamed at boot with references left pointing
  // at the first copy.
  // R20-fix3 (army16 P3-6): import avatar ceiling is storage-driven
  // (see INLINE_AVATAR_IMPORT_BUDGET_CHARS), not the 8 MB export
  // budget; any photo actually dropped is counted for the UI.
  const dedupedStudents = dedupeById(sanitizedStudents);
  const cappedStudents = capInlineAvatars(dedupedStudents, INLINE_AVATAR_IMPORT_BUDGET_CHARS);
  droppedAvatarCount += dedupedStudents.filter(
    (st, i) => typeof st?.avatarUrl === 'string' && st.avatarUrl && !cappedStudents[i]?.avatarUrl
  ).length;
  const sanitizedPayloadData = {
    ...data,
    students: cappedStudents,
    groups: dedupeById(sanitizedGroups),
    lessons: dedupeById(sanitizedLessons),
    payments: dedupeById(sanitizedPayments),
    notifications: dedupeById(sanitizedNotifications),
    certificates: dedupeById(sanitizedCertificates),
    hodStudents: dedupeById(sanitizedHodStudents),
    hodComplaints: dedupeById(sanitizedHodComplaints),
    hodActionPlans: dedupeById(sanitizedHodActionPlans),
    hodVisits: dedupeById(sanitizedHodVisits),
    customAiBackgrounds: dedupeById(sanitizedCustomBg),
    schoolNotes: dedupeById(sanitizedSchoolNotes),
    lernstudioSets: dedupeById(sanitizedLernstudioSets),
    financeAccounts: dedupeById(sanitizedFinanceAccounts),
    financeCategories: dedupeById(sanitizedFinanceCategories),
    financeTransactions: dedupeById(sanitizedFinanceTransactions),
    financeRecurring: dedupeById(sanitizedFinanceRecurring),
    financeInstallments: dedupeById(sanitizedFinanceInstallments),
    // R20P2-15: dedupe EVERY sanitized collection, incl. todos /
    // financeNotifications / zoom / grain (previously passed raw).
    grainGroupLearningRecords: dedupeById(sanitizedGrainLearning as any[]),
    // R23R28: financeNotifications was dedupe-only raw — object
    // title, string amount, 'Critical'/'Installment' spellings,
    // read:'false', junk dates and deleted:'yes' restored verbatim.
    financeNotifications: Array.isArray(data.financeNotifications)
      ? dedupeById(data.financeNotifications
          .filter((x: any) => x && typeof x === 'object' && !Array.isArray(x))
          .map((x: any, i: number) => ({
            ...x,
            // R23R29: a numeric id was regenerated, breaking refs.
            id: typeof x.id === 'string' && x.id.trim() ? x.id.trim()
              : (typeof x.id === 'number' && Number.isFinite(x.id)
                ? String(x.id) : `fnotif_imp_${i}`),
            title: strField(x.title) || 'Notification',
            message: strField(x.message) || '',
            amount: sanitizeOptionalNumber(x.amount),
            priority: enumField(x.priority,
              ['critical', 'warning', 'informational'] as const, 'informational',
              { high: 'critical', urgent: 'critical', 'حرجة': 'critical',
                'عالية': 'critical', 'تحذير': 'warning', 'متوسطة': 'warning',
                info: 'informational', 'معلومات': 'informational' }),
            read: boolField(x.read, false),
            relatedId: refField(x.relatedId),
            type: enumField(x.type,
              ['recurring', 'installment', 'investment', 'system'] as const,
              'system',
              { 'قسط': 'installment', 'أقساط': 'installment',
                'متكرر': 'recurring', 'استثمار': 'investment',
                'نظام': 'system' }),
            dueDate: isoDateField(x.dueDate) || undefined,
            createdAt: typeof x.createdAt === 'string'
              && Number.isFinite(Date.parse(x.createdAt))
              ? x.createdAt : new Date().toISOString(),
            updatedAt: parseUpdatedAt(x.updatedAt),
            deleted: deletedRecordFlag(x),
          })))
      : undefined,
    // R23R29: typed sanitizers (see helpers above) — these four
    // plus homework below were dedupe-only raw.
    groupWeeklySessions: sanitizeGroupWeeklySessions(data.groupWeeklySessions),
    zoomMeetingRecords: sanitizeZoomMeetingRecords(data.zoomMeetingRecords),
    zoomMeetingHistory: sanitizeZoomMeetingHistory(data.zoomMeetingHistory),
    grainRecordingMatches: sanitizeGrainRecordingMatches(data.grainRecordingMatches),
    schoolSettings: sanitizedSchool,
    profile: sanitizedProfile,
    // FIX165-E (07-2): top-level partial-backup sections were spread
    // raw via ...data above; sanitize their shapes before any
    // restore path folds them into the profile.
    workingHours: sanitizeWorkingHours(data.workingHours),
    parentMessageTemplates: data.parentMessageTemplates && typeof data.parentMessageTemplates === 'object' && !Array.isArray(data.parentMessageTemplates)
      ? Object.fromEntries(Object.entries(data.parentMessageTemplates).filter(([, v]) => typeof v === 'string'))
      : undefined,
    meetingLinks: data.meetingLinks && typeof data.meetingLinks === 'object' && !Array.isArray(data.meetingLinks)
      ? {
          ...(safeHttpLink(data.meetingLinks.defaultZoomLink) ? { defaultZoomLink: safeHttpLink(data.meetingLinks.defaultZoomLink) } : {}),
          ...(safeHttpLink(data.meetingLinks.defaultMeetLink) ? { defaultMeetLink: safeHttpLink(data.meetingLinks.defaultMeetLink) } : {}),
        }
      : undefined,
    recentlyDeleted: sanitizedRecentlyDeleted,
    // R23R29: padded/duplicate ids in the string-list sections
    // never matched the trimmed ids consumers look up.
    dismissedDashboardLessons: Array.isArray(data.dismissedDashboardLessons)
      ? [...new Set(data.dismissedDashboardLessons
          .map((id: any) => refField(id))
          .filter((id: any): id is string => !!id))] // R23R30 numeric ids
      : undefined,
    // R23R3: shape-sanitized (see helpers above) — raw sections
    // crashed render on restore; absent stays undefined.
    notificationSettings: sanitizeNotificationSettings(data.notificationSettings),
    inspirationSettings: sanitizeInspirationSettings(data.inspirationSettings),
    inspirationMessages: sanitizeInspirationMessages(data.inspirationMessages),
    reportLanguage: (() => { const l = typeof data.reportLanguage === 'string'
        ? data.reportLanguage.trim().toLowerCase().split(/[-_]/)[0] : '';
      return ['ar', 'en', 'de'].includes(l) ? l : undefined; })(), // R23R14/R17
    // R23R15: duplicate ids restored duplicate dock/sidebar tabs.
    mobileBottomNavOrder: Array.isArray(data.mobileBottomNavOrder)
      ? [...new Set(data.mobileBottomNavOrder
          .filter((id: any) => typeof id === 'string' && id.trim())
          .map((id: string) => id.trim()))]
      : undefined,
    sidebarNavOrder: Array.isArray(data.sidebarNavOrder)
      ? [...new Set(data.sidebarNavOrder
          .filter((id: any) => typeof id === 'string' && id.trim())
          .map((id: string) => id.trim()))]
      : undefined,
    // R23R12: todos passed raw — object text crashed the widget,
    // completed:'false' rendered done, impossible dueDate / junk
    // createdAt survived. Type every field; textless rows drop.
    todos: Array.isArray(data.todos) ? dedupeById(data.todos
      .filter((x: any) => x && typeof x === 'object' && !Array.isArray(x)
        && typeof x.text === 'string' && x.text.trim())
      .map((x: any, i: number) => ({
        ...x,
        id: typeof x.id === 'string' && x.id.trim() ? x.id.trim()
          : (typeof x.id === 'number' && Number.isFinite(x.id) ? String(x.id) : `todo_imp_${i}`),
        text: x.text,
        // R23R24: completed yes/on/'1' and done/isCompleted restored open.
        completed: deletedFlag(x.completed) || deletedFlag(x.done)
          || deletedFlag(x.isCompleted),
        dueDate: typeof x.dueDate === 'string' && normalizeDateToISO(x.dueDate)
          ? normalizeDateToISO(x.dueDate) : undefined,
        category: typeof x.category === 'string' ? x.category : undefined,
        createdAt: typeof x.createdAt === 'number' && Number.isFinite(x.createdAt) && x.createdAt > 0
          ? x.createdAt : parseUpdatedAt(x.createdAt),
        // R23R24: field-only deletedFlag resurrected todos tombstoned
        // as isDeleted/deletedAt/status:'deleted' (every other
        // collection already uses the whole-record flag).
        deleted: deletedRecordFlag(x),
      }))) : undefined,
    // P17 (fifth-pass 2026-12-07): the dispatch-queue / morning /
    // payment-reminder "sent" markers, carried as raw key/value pairs
    // (see whatsappQueueUtils.collectDispatchedSentState). Sanitized
    // below: only known sent-state keys, string JSON values, bounded
    // count + size, so a hostile backup cannot smuggle arbitrary keys
    // into localStorage on restore.
    dispatchedSentState: sanitizeDispatchedSentState(data.dispatchedSentState),
    // R23R2: theme/accentColor/pickerNames/prunedLessonIds/homework
    // used to pass through the ...data spread unsanitized. A corrupt
    // accentColor object was persisted and then crashed
    // applyAccentToDocument (.replace on a non-string) on every boot;
    // non-string picker/pruned entries and non-object homework rows
    // reached storage verbatim. Whitelist/filter like reportLanguage.
    theme: typeof data.theme === 'string' && ['light', 'dark', 'amoled', 'tinted'].includes(data.theme.trim().toLowerCase()) ? data.theme.trim().toLowerCase() : undefined, // R23R14 'Dark' dropped
    accentColor: typeof data.accentColor === 'string' && /^[A-Za-z0-9#_-]{1,32}$/.test(data.accentColor.trim())
      ? data.accentColor.trim() : undefined,
    pickerNames: Array.isArray(data.pickerNames)
      ? [...new Set(data.pickerNames
          .filter((n: any) => typeof n === 'string' && n.trim())
          .map((n: string) => n.trim()))].slice(0, 5000)
      : undefined,
    prunedLessonIds: Array.isArray(data.prunedLessonIds)
      ? [...new Set(data.prunedLessonIds
          .map((id: any) => refField(id))
          .filter((id: any): id is string => !!id))] // R23R30 numeric ids
      : undefined,
    homeworkAssignments: sanitizeHomeworkAssignments(data.homeworkAssignments),
    homeworkSubmissions: sanitizeHomeworkSubmissions(data.homeworkSubmissions),
    // R23R29: dashboardPrefs rode the ...data spread raw — a
    // non-record section restored verbatim.
    dashboardPrefs: isPlainRecord(data.dashboardPrefs)
      ? data.dashboardPrefs : undefined,
    localState: sanitizeBackupLocalState((data as any).localState),
    activeLessonSessionState:
      data.activeLessonSessionState && typeof data.activeLessonSessionState === 'object' &&
      !Array.isArray(data.activeLessonSessionState)
        ? {
            session:
              data.activeLessonSessionState.session &&
              typeof data.activeLessonSessionState.session === 'object' &&
              !Array.isArray(data.activeLessonSessionState.session) &&
              refField(data.activeLessonSessionState.session.lessonId)
                ? { ...data.activeLessonSessionState.session,
                    lessonId: refField(data.activeLessonSessionState.session.lessonId) }
                : null,
            updatedAt: sanitizeNumber(data.activeLessonSessionState.updatedAt, 0),
          }
        : undefined
  };

  // Team25: a collection whose every entry was junk sanitizes to
  // [] — indistinguishable from an intentionally empty section, so
  // a replace restore wiped the live collection behind a success
  // message. A non-empty raw section with zero usable records is
  // corruption; refuse the file instead.
  const junkOnlyChecks: { key: string; raw: unknown; clean: unknown }[] = [
    { key: 'students', raw: data.students, clean: sanitizedPayloadData.students },
    { key: 'groups', raw: data.groups, clean: sanitizedPayloadData.groups },
    { key: 'lessons', raw: data.lessons, clean: sanitizedPayloadData.lessons },
    { key: 'payments', raw: data.payments, clean: sanitizedPayloadData.payments },
    { key: 'notifications', raw: data.notifications, clean: sanitizedPayloadData.notifications },
    { key: 'certificates', raw: data.certificates, clean: sanitizedPayloadData.certificates },
    { key: 'schoolNotes', raw: data.schoolNotes, clean: sanitizedPayloadData.schoolNotes },
    { key: 'lernstudioSets', raw: data.lernstudioSets, clean: sanitizedPayloadData.lernstudioSets },
    { key: 'financeAccounts', raw: data.financeAccounts, clean: sanitizedPayloadData.financeAccounts },
    { key: 'financeTransactions', raw: data.financeTransactions, clean: sanitizedPayloadData.financeTransactions },
    { key: 'homeworkAssignments', raw: data.homeworkAssignments, clean: sanitizedPayloadData.homeworkAssignments },
    { key: 'homeworkSubmissions', raw: data.homeworkSubmissions, clean: sanitizedPayloadData.homeworkSubmissions },
    { key: 'todos', raw: data.todos, clean: sanitizedPayloadData.todos },
    // R23R5: the guard stopped at the collections above — a
    // junk-only hodVisits/financeTransactions/customAiBackgrounds
    // section sanitized to [] and a replace restore wiped the live
    // supervision/finance/background data behind a success message,
    // exactly what this check exists to refuse.
    { key: 'hodStudents', raw: data.hodStudents, clean: sanitizedPayloadData.hodStudents },
    { key: 'hodComplaints', raw: data.hodComplaints, clean: sanitizedPayloadData.hodComplaints },
    { key: 'hodActionPlans', raw: data.hodActionPlans, clean: sanitizedPayloadData.hodActionPlans },
    { key: 'hodVisits', raw: data.hodVisits, clean: sanitizedPayloadData.hodVisits },
    { key: 'customAiBackgrounds', raw: data.customAiBackgrounds, clean: sanitizedPayloadData.customAiBackgrounds },
    { key: 'financeCategories', raw: data.financeCategories, clean: sanitizedPayloadData.financeCategories },
    { key: 'financeRecurring', raw: data.financeRecurring, clean: sanitizedPayloadData.financeRecurring },
    { key: 'financeInstallments', raw: data.financeInstallments, clean: sanitizedPayloadData.financeInstallments },
    { key: 'financeNotifications', raw: data.financeNotifications, clean: sanitizedPayloadData.financeNotifications },
    { key: 'inspirationMessages', raw: data.inspirationMessages, clean: sanitizedPayloadData.inspirationMessages },
    { key: 'zoomMeetingRecords', raw: data.zoomMeetingRecords, clean: sanitizedPayloadData.zoomMeetingRecords },
    { key: 'zoomMeetingHistory', raw: data.zoomMeetingHistory, clean: sanitizedPayloadData.zoomMeetingHistory },
    { key: 'grainRecordingMatches', raw: data.grainRecordingMatches, clean: sanitizedPayloadData.grainRecordingMatches },
    { key: 'groupWeeklySessions', raw: data.groupWeeklySessions, clean: sanitizedPayloadData.groupWeeklySessions },
    { key: 'grainGroupLearningRecords', raw: data.grainGroupLearningRecords, clean: sanitizedPayloadData.grainGroupLearningRecords }
  ];
  for (const check of junkOnlyChecks) {
    if (Array.isArray(check.raw) && check.raw.length > 0 &&
        Array.isArray(check.clean) && check.clean.length === 0) {
      return {
        isValid: false,
        errorMessage: `Invalid backup format: '${check.key}' contains no usable records.`,
        version,
        data: { groups: [], students: [], lessons: [], payments: [], notifications: [] }
      };
    }
  }

  const cleanPayloadData = sanitizeEntityForGrainPrivacy(sanitizedPayloadData);

  return {
    isValid: true,
    version,
    data: cleanPayloadData,
    sanitizedData: cleanPayloadData,
    ...(droppedAvatarCount > 0
      ? {
          droppedAvatarCount,
          warnings: [
            `${droppedAvatarCount} student photo(s) were too large to restore and were dropped.`
          ]
        }
      : {})
  };
}

/**
 * Checks whether a specific data section key was explicitly present in the original raw backup payload.
 * Prevents partial backups (e.g. financial-only) from overwriting absent sections (e.g. students, groups, lessons) with empty arrays.
 */
export function hasBackupSection(rawPayload: any, key: string): boolean {
  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) return false;
  // R19-6: a corrupt wrapper must not fall back to sibling keys —
  // validation reads collections from the wrapper (empty), so
  // claiming the sibling section present applied that emptiness.
  if (
    Object.prototype.hasOwnProperty.call(rawPayload, 'data') &&
    rawPayload.data !== undefined &&
    (!rawPayload.data || typeof rawPayload.data !== 'object' || Array.isArray(rawPayload.data))
  ) return false;
  const rawData = (rawPayload.data && typeof rawPayload.data === 'object' && !Array.isArray(rawPayload.data))
    ? rawPayload.data
    : rawPayload;
  return Object.prototype.hasOwnProperty.call(rawData, key) && rawData[key] !== undefined;
}

/**
 * Applies sanitized backup sections onto an existing state object ONLY for keys explicitly present in the raw backup payload.
 */
export function applyPartialBackupSections<T extends Record<string, any>>(
  currentState: T,
  rawPayload: any,
  sanitizedData: Record<string, any>
): T {
  const nextState: Record<string, any> = { ...currentState };
  for (const key of Object.keys(sanitizedData)) {
    // R23R11: a crafted '__proto__' section swapped the restored
    // state's prototype instead of landing as data.
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (hasBackupSection(rawPayload, key)) {
      nextState[key] = sanitizedData[key];
    }
  }
  return nextState as T;
}

export function sanitizeSchoolSettings(raw: any): SchoolSettings | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;

  const stageManagers: StageManager[] = [];
  if (Array.isArray(raw.stageManagers)) {
    raw.stageManagers.forEach((m: any, idx: number) => {
      // R23R31: a deleted stage manager came back whole — the
      // rebuild dropped the tombstone (no deleted field in type).
      if (m && typeof m === 'object' && !Array.isArray(m)
        && !normalizeArchivedState(m).deleted) {
        stageManagers.push({
          id: refField(m.id) || `sm_${Date.now()}_${idx}`,
          name: typeof m.name === 'string' ? m.name : 'Stage Manager',
          phone: typeof m.phone === 'string' ? m.phone : '',
          gradeBand: typeof m.gradeBand === 'string' ? m.gradeBand : undefined,
          assignedGradeGroups: Array.isArray(m.assignedGradeGroups) ? m.assignedGradeGroups.filter((g: any) => typeof g === 'string') : undefined
        });
      }
    });
  }

  const stageSecretaries: StageSecretary[] = [];
  if (Array.isArray(raw.stageSecretaries)) {
    raw.stageSecretaries.forEach((s: any, idx: number) => {
      if (s && typeof s === 'object' && !Array.isArray(s)
        && !normalizeArchivedState(s).deleted) { // R23R31 as managers
        stageSecretaries.push({
          id: refField(s.id) || `sec_${Date.now()}_${idx}`,
          name: typeof s.name === 'string' ? s.name : 'Secretary',
          phone: typeof s.phone === 'string' ? s.phone : '',
          stageManagerId: refField(s.stageManagerId),
          stageManagerName: typeof s.stageManagerName === 'string' ? s.stageManagerName : undefined
        });
      }
    });
  }

  const visitRecords: VisitRecord[] = [];
  if (Array.isArray(raw.visitRecords)) {
    raw.visitRecords.forEach((v: any, idx: number) => {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        visitRecords.push(sanitizeVisitRecord(v, idx)); // R23R6
      }
    });
  }

  const bookletObservations: BookletObservation[] = [];
  if (Array.isArray(raw.bookletObservations)) {
    raw.bookletObservations.forEach((b: any, idx: number) => {
      if (b && typeof b === 'object' && !Array.isArray(b)) {
        bookletObservations.push({
          ...b,
          id: refField(b.id) || `bk_${Date.now()}_${idx}`,
          className: typeof b.className === 'string' ? b.className : '',
          status: enumField(b.status, ['completed', 'partially_completed', 'not_completed', 'na'] as const, 'not_completed',
            { done: 'completed', complete: 'completed', finished: 'completed', 'تم': 'completed', 'مكتمل': 'completed', partial: 'partially_completed', in_progress: 'partially_completed', incomplete: 'not_completed', not_applicable: 'na', 'مكتمل_جزئيا': 'partially_completed', 'مكتمل_جزئياً': 'partially_completed', 'غير_مكتمل': 'not_completed', 'لا_ينطبق': 'na', 'مكتمل_جزئي': 'partially_completed', 'جزئي': 'partially_completed', 'كامل': 'completed', 'غير_منطبق': 'na', 'مكتملة': 'completed', 'جزئية': 'partially_completed', 'غير_مكتملة': 'not_completed', 'تم_جزئياً': 'partially_completed', 'منجز_جزئياً': 'partially_completed', 'تم_جزئيا': 'partially_completed', 'تم_إنجازه': 'completed', 'أنجز_بالكامل': 'completed', 'منجز': 'completed', 'أنجز': 'completed', 'جارٍ_العمل': 'partially_completed', 'جاري_العمل': 'partially_completed', 'قيد_المراجعة': 'partially_completed', 'قيد_التنفيذ': 'partially_completed', 'abgeschlossen': 'completed', 'erledigt': 'completed', 'teilweise': 'partially_completed', 'nicht_erledigt': 'not_completed', 'اكتملت': 'completed', 'غير_منجزة': 'not_completed' }), // R23R31 German booklet states reset to not_completed; // R23R29 in-progress booklet restored not_completed; R23R25/R24/R23
          deleted: deletedRecordFlag(b), // R23R14 tombstone R12 missed
          updatedAt: parseUpdatedAt(b.updatedAt)
        });
      }
    });
  }

  const weeklyPlanStatuses: WeeklyPlanStatusRecord[] = [];
  if (Array.isArray(raw.weeklyPlanStatuses)) {
    raw.weeklyPlanStatuses.forEach((w: any, idx: number) => {
      if (w && typeof w === 'object' && !Array.isArray(w)) {
        weeklyPlanStatuses.push({
          ...w,
          id: refField(w.id) || `wp_${Date.now()}_${idx}`,
          gradeBand: typeof w.gradeBand === 'string' ? w.gradeBand : 'Stage',
          status: enumField(w.status, ['sent', 'confirmed', 'issue', 'not_sent'] as const, 'not_sent',
            { acknowledged: 'confirmed', received: 'confirmed', approved: 'confirmed', pending: 'not_sent', delivered: 'sent', submitted: 'sent', 'تم_الإرسال': 'sent', 'تم_الاستلام': 'confirmed', 'مرسل': 'sent', 'مستلم': 'confirmed', 'مرفوض': 'issue', rejected: 'issue', 'لم_يتم_الإرسال': 'not_sent', 'مؤكد': 'confirmed', 'مشكلة': 'issue', 'فيه_مشكلة': 'issue', 'تم_التأكيد': 'confirmed', 'يوجد_مشكلة': 'issue', 'لم_ترسل': 'not_sent', 'بانتظار_التأكيد': 'sent', 'قيد_المراجعة': 'sent', 'تمت_المراجعة': 'confirmed', 'يحتاج_تعديل': 'issue', 'به_ملاحظات': 'issue', 'أرسل': 'sent', 'أرسلت': 'sent', 'متأخر': 'issue', 'متأخرة': 'issue', 'gesendet': 'sent', 'versendet': 'sent', 'bestätigt': 'confirmed', 'nicht_gesendet': 'not_sent', 'تم_إرسالها': 'sent', 'مؤكدة': 'confirmed', 'فيها_مشكلة': 'issue', 'معتمد': 'confirmed', 'معتمدة': 'confirmed', 'تم_الاعتماد': 'confirmed', 'genehmigt': 'confirmed', 'abgelehnt': 'issue', 'تمت_الموافقة': 'confirmed', 'موافق_عليه': 'confirmed', 'akzeptiert': 'confirmed', 'zugestimmt': 'confirmed', 'تم_الرفض': 'issue', 'يحتاج_مراجعة': 'issue', 'abgesendet': 'sent', 'eingereicht': 'sent', 'übermittelt': 'sent', 'uebermittelt': 'sent', 'تم_الاطلاع': 'confirmed', 'اطلع_عليه': 'confirmed', 'erhalten': 'confirmed', 'angekommen': 'confirmed', 'قيد_التنفيذ': 'sent', 'in_bearbeitung': 'sent', 'تمت_قراءته': 'confirmed', 'قرأته': 'confirmed', 'gelesen': 'confirmed', 'angesehen': 'confirmed', 'تم_رفعه': 'sent', 'مرفوع': 'sent', 'hochgeladen': 'sent', 'غير_مقبول': 'issue', 'فيه_ملاحظات': 'issue', 'nicht_akzeptiert': 'issue' }), // R23R35 read/uploaded/rejected reset to not_sent; R23R34 seen/in-progress reset to not_sent; R23R33 approval/rejection/sent spellings reset to not_sent (resend risk); // R23R31 gesendet plan restored not_sent (resend risk); // R23R29 late plan restored not_sent; R23R25/R24/R23
          deleted: deletedRecordFlag(w), // R23R14
          sentAt: isoDateField(w.sentAt) || undefined, // R23R13 junk sentAt
          secretaryName: typeof w.secretaryName === 'string' ? w.secretaryName : undefined,
          secretaryPhone: typeof w.secretaryPhone === 'string' ? w.secretaryPhone : undefined,
          weekNumber: clampIntField(w.weekNumber, 1, 60), // R23R13 -3/2.5/NaN
          customNotes: typeof w.customNotes === 'string' ? w.customNotes : undefined,
          gradesContent: sanitizeGradesContent(w.gradesContent)
        });
      }
    });
  }

  const stageReports: StageReportRecord[] = [];
  if (Array.isArray(raw.stageReports)) {
    raw.stageReports.forEach((r: any, idx: number) => {
      if (r && typeof r === 'object' && !Array.isArray(r)) {
        stageReports.push({
          ...r,
          id: refField(r.id) || `rep_${Date.now()}_${idx}`,
          weekTitle: typeof r.weekTitle === 'string' ? r.weekTitle : 'Report',
          stageManagerId: refField(r.stageManagerId) || '',
          stageManagerName: typeof r.stageManagerName === 'string' ? r.stageManagerName : '',
          contentAr: typeof r.contentAr === 'string' ? r.contentAr : '',
          status: enumField(r.status, ['sent', 'draft'] as const, 'draft',
            { submitted: 'sent', delivered: 'sent', published: 'sent', shared: 'sent', 'تم_الإرسال': 'sent', 'تم_النشر': 'sent', 'مسودة': 'draft', 'مرسل': 'sent', 'تم_إرساله': 'sent', 'منشور': 'sent', 'تمت_مشاركته': 'sent', 'تمت_مشاركتها': 'sent', 'تم_التسليم': 'sent', 'سلم': 'sent', 'تم_الاعتماد': 'sent', 'معتمد': 'sent', 'اعتمد': 'sent', 'gesendet': 'sent', 'versendet': 'sent', 'geschickt': 'sent', 'entwurf': 'draft', 'genehmigt': 'sent', 'تم_إرسالها': 'sent', 'أرسلت': 'sent', 'abgesendet': 'sent', 'eingereicht': 'sent', 'übermittelt': 'sent', 'uebermittelt': 'sent', 'تمت_الموافقة': 'sent', 'موافق_عليه': 'sent', 'akzeptiert': 'sent', 'تم_الاطلاع': 'sent', 'erhalten': 'sent', 'in_bearbeitung': 'sent', 'تمت_قراءته': 'sent', 'gelesen': 'sent', 'تم_رفعه': 'sent', 'hochgeladen': 'sent' }), // R23R35 read/uploaded restored draft; R23R34 seen/in-progress restored draft; R23R33 sent/approved spellings restored draft; // R23R31 gesendet report restored draft; // R23R29 approved report restored draft; R23R25/R24/R22/R23
          deleted: deletedRecordFlag(r), // R23R14
          // R23R13: negative/NaN timestamp rendered Invalid Date.
          // R23R15: epoch-seconds/far-future stamps too.
          timestamp: Number.isFinite(epochMsField(r.timestamp))
            ? epochMsField(r.timestamp) : Date.now()
        });
      }
    });
  }

  const stageFollowUps: StageFollowUpRecord[] = [];
  if (Array.isArray(raw.stageFollowUps)) {
    raw.stageFollowUps.forEach((f: any, idx: number) => {
      if (f && typeof f === 'object' && !Array.isArray(f)) {
        stageFollowUps.push({
          ...f,
          id: refField(f.id) || `sfu_${Date.now()}_${idx}`,
          stageManagerId: refField(f.stageManagerId) || '',
          stageManagerName: typeof f.stageManagerName === 'string' ? f.stageManagerName : '',
          gradeBand: typeof f.gradeBand === 'string' ? f.gradeBand : '',
          periodType: enumField(f.periodType, ['weekly', 'monthly', 'termly'] as const, 'weekly',
          { semester: 'termly', term: 'termly', week: 'weekly', month: 'monthly', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'فصلي': 'termly' }), // R23R22; R23R23 week/month
          deleted: deletedRecordFlag(f), // R23R14
          // Team35: weekNumber may be a label ('الأسبوع 4').
          weekNumber: (typeof f.weekNumber === 'number' || (typeof f.weekNumber === 'string' && f.weekNumber.trim()))
            ? f.weekNumber : 1,
          date: isoDateField(f.date) || formatLocalDate(), // R23R13
          timestamp: Number.isFinite(epochMsField(f.timestamp))
            ? epochMsField(f.timestamp) : Date.now(), // R23R15 seconds/future
          teachersData: (Array.isArray(f.teachersData) ? f.teachersData : [])
            .filter((td: any) => isPlainRecord(td)).map(sanitizeTeacherStageEvaluation),
          overallStageNotes: typeof f.overallStageNotes === 'string' ? f.overallStageNotes : '',
          includeComplaints: optBoolField(f.includeComplaints),
          includeVisits: optBoolField(f.includeVisits),
          includeActionPlans: optBoolField(f.includeActionPlans),
          includeAttendance: optBoolField(f.includeAttendance),
          selectedComplaintIds: Array.isArray(f.selectedComplaintIds) ? stringArrayField(f.selectedComplaintIds) : undefined,
          selectedVisitIds: Array.isArray(f.selectedVisitIds) ? stringArrayField(f.selectedVisitIds) : undefined,
          selectedActionPlanIds: Array.isArray(f.selectedActionPlanIds) ? stringArrayField(f.selectedActionPlanIds) : undefined,
          includedVisits: Array.isArray(f.includedVisits)
            ? f.includedVisits.filter((v: any) => isPlainRecord(v)).map((v: any) => ({
                ...v,
                teacherName: strField(v.teacherName) || '',
                className: strField(v.className) || strField(v.class) || '',
                visitedDate: strField(v.visitedDate) || strField(v.date) || '',
                lessonTopic: strField(v.lessonTopic) || strField(v.topic) || '',
                overallScore: overallScoreField(v.overallScore),
                overallCategory: strField(v.overallCategory)
              }))
            : undefined,
          includedComplaints: Array.isArray(f.includedComplaints)
            ? f.includedComplaints.filter((c: any) => isPlainRecord(c)).map((c: any) => ({
                ...c,
                studentNameAr: strField(c.studentNameAr) || '',
                studentNameEn: strField(c.studentNameEn) || '',
                gradeClass: strField(c.gradeClass) || '',
                reason: strField(c.reason) || '',
                actionTaken: strField(c.actionTaken) || ''
              }))
            : undefined,
          includedActionPlans: Array.isArray(f.includedActionPlans)
            ? f.includedActionPlans.filter((a: any) => isPlainRecord(a))
                .map((a: any, i: number) => sanitizeActionPlanRecord(a, i))
            : undefined,
          attendanceSummary: isPlainRecord(f.attendanceSummary) ? {
            totalAbsences: Math.max(0, finiteField(f.attendanceSummary.totalAbsences) ?? 0), // R23R15
            totalLateArrivals: Math.max(0, finiteField(f.attendanceSummary.totalLateArrivals) ?? 0), // R23R15
            totalEarlyLeaves: Math.max(0, finiteField(f.attendanceSummary.totalEarlyLeaves) ?? 0), // R23R15
            totalDelayMinutes: Math.max(0, finiteField(f.attendanceSummary.totalDelayMinutes) ?? 0), // R23R15
            totalLostHours: Math.max(0, finiteField(f.attendanceSummary.totalLostHours) ?? 0), // R23R15
            mostAbsentTeachers: (Array.isArray(f.attendanceSummary.mostAbsentTeachers) ? f.attendanceSummary.mostAbsentTeachers : [])
              .filter((t: any) => isPlainRecord(t))
              .map((t: any) => ({ name: strField(t.name) || '', count: Math.max(0, finiteField(t.count) ?? 0) })),
            mostLateTeachers: (Array.isArray(f.attendanceSummary.mostLateTeachers) ? f.attendanceSummary.mostLateTeachers : [])
              .filter((t: any) => isPlainRecord(t))
              .map((t: any) => ({ name: strField(t.name) || '', minutes: Math.max(0, finiteField(t.minutes) ?? 0) })),
            mostEarlyLeaveTeachers: (Array.isArray(f.attendanceSummary.mostEarlyLeaveTeachers) ? f.attendanceSummary.mostEarlyLeaveTeachers : [])
              .filter((t: any) => isPlainRecord(t))
              .map((t: any) => ({ name: strField(t.name) || '', minutes: Math.max(0, finiteField(t.minutes) ?? 0) }))
          } : undefined
        });
      }
    });
  }

  const teachers: Teacher[] = [];
  if (Array.isArray(raw.teachers)) {
    raw.teachers.forEach((t: any, idx: number) => {
      if (t && typeof t === 'object' && !Array.isArray(t)) {
        teachers.push({
          id: refField(t.id) || `t_${Date.now()}_${idx}`,
          name: typeof t.name === 'string' ? t.name : 'Teacher',
          phone: typeof t.phone === 'string' ? t.phone : undefined,
          // R23R10: legacy archived:true/status:'archived' teacher
          // must not restore active (isActive is the archive flag).
          // R23R14: isActive:'false' restored the teacher active.
          // R23R31: a deleted teacher (deleted/deletedAt/isDeleted)
          // restored active — only archived was honoured.
          isActive: (normalizeArchivedState(t).archived
            || normalizeArchivedState(t).deleted) ? false
            : boolField(t.isActive, true),
          isHod: optBoolField(t.isHod),
          // R20-data11: rebuilding teachers dropped these fields.
          stage: typeof t.stage === 'string' ? t.stage : undefined,
          classes: Array.isArray(t.classes) ? t.classes.filter((c: any) => typeof c === 'string') : undefined,
          assignedClasses: Array.isArray(t.assignedClasses) ? t.assignedClasses.filter((c: any) => typeof c === 'string') : undefined
        });
      }
    });
  }

  const complaints: Complaint[] = [];
  if (Array.isArray(raw.complaints)) {
    raw.complaints.forEach((c: any, idx: number) => {
      if (c && typeof c === 'object' && !Array.isArray(c)) {
        complaints.push(sanitizeComplaintRecord(c, idx)); // R23R6
      }
    });
  }

  const actionPlans: StudentActionPlan[] = [];
  if (Array.isArray(raw.actionPlans)) {
    raw.actionPlans.forEach((a: any, idx: number) => {
      if (a && typeof a === 'object' && !Array.isArray(a)) {
        actionPlans.push(sanitizeActionPlanRecord(a, idx));
      }
    });
  }

  const parentComplaints: ParentComplaint[] = [];
  if (Array.isArray(raw.parentComplaints)) {
    raw.parentComplaints.forEach((p: any, idx: number) => {
      if (p && typeof p === 'object' && !Array.isArray(p)) {
        parentComplaints.push({
          ...p,
          id: refField(p.id) || `pc_${Date.now()}_${idx}`,
          teacherId: refField(p.teacherId) || '',
          studentName: typeof p.studentName === 'string' ? p.studentName : '',
          className: typeof p.className === 'string' ? p.className : '',
          description: typeof p.description === 'string' ? p.description : '',
          date: isoDateField(p.date) || formatLocalDate(), // R23R13
          // Team35: ParentComplaint status is new|in_progress|resolved.
          status: enumField(p.status, ['new', 'in_progress', 'resolved'] as const, 'new',
            { closed: 'resolved', done: 'resolved', open: 'new', pending: 'new', 'تم_الحل': 'resolved', 'مغلق': 'resolved', 'مغلقة': 'resolved', 'مفتوحة': 'new', 'جديدة': 'new', under_review: 'in_progress', processing: 'in_progress', 'قيد_المعالجة': 'in_progress', 'قيد_المتابعة': 'in_progress', 'محلولة': 'resolved', 'تمت_المعالجة': 'resolved', 'تم_حلها': 'resolved', 'تم_التواصل': 'in_progress', 'تم_الرد': 'in_progress', 'بانتظار_الرد': 'in_progress', 'أغلقت': 'resolved', 'تم_الإغلاق': 'resolved',
              // R23R30: محلول/منتهية/قيد المراجعة/جديد/مفتوح/جارية and
              // terminal مرفوضة/rejected reset to new (counted pending).
              'محلول': 'resolved', 'منتهية': 'resolved', 'انتهت': 'resolved',
              'مرفوضة': 'resolved', 'مرفوض': 'resolved', rejected: 'resolved',
              dismissed: 'resolved', 'قيد_المراجعة': 'in_progress',
              'جارية': 'in_progress', 'جديد': 'new', 'مفتوح': 'new', 'neu': 'new', 'in_bearbeitung': 'in_progress', 'erledigt': 'resolved', 'geschlossen': 'resolved', 'abgelehnt': 'resolved', 'قيد_الحل': 'in_progress', 'تمت_تسويتها': 'resolved', 'gelöst': 'resolved', 'geloest': 'resolved', 'eskaliert': 'in_progress', 'مصعدة': 'in_progress', 'تم_التصعيد': 'in_progress', 'تمت_الاستجابة': 'in_progress', 'bearbeitet': 'in_progress', 'beantwortet': 'in_progress', 'offen': 'new', 'behoben': 'resolved', 'تم_إغلاق_الشكوى': 'resolved', 'أغلقت_الشكوى': 'resolved' }), // R23R35 behoben/closed-complaint restored new; R23R33 responded/in-hand spellings restored new; // R23R31 erledigt complaint restored new; // R23R25, // R23R24, // R23R23 feminine Arabic complaint states
          deleted: deletedRecordFlag(p) // R23R14
        });
      }
    });
  }

  const staffAttendanceRecords: any[] = [];
  if (Array.isArray(raw.staffAttendanceRecords)) {
    raw.staffAttendanceRecords.forEach((a: any, idx: number) => {
      if (a && typeof a === 'object' && !Array.isArray(a)) {
        staffAttendanceRecords.push({
          ...a,
          id: refField(a.id) || `att_${Date.now()}_${idx}`,
          teacherId: refField(a.teacherId) || '',
          teacherName: typeof a.teacherName === 'string' ? a.teacherName : '',
          date: isoDateField(a.date) || formatLocalDate(), // R23R13
          type: enumField(a.type, ['absence', 'late_arrival', 'early_leave'] as const, 'absence',
            { late: 'late_arrival', early: 'early_leave', absent: 'absence', sick: 'absence', sick_leave: 'absence', 'تأخير': 'late_arrival', 'حضور_متأخر': 'late_arrival', 'غياب': 'absence', 'إجازة_مرضية': 'absence', 'انصراف_مبكر': 'early_leave', 'خروج_مبكر': 'early_leave', 'متأخر': 'late_arrival', 'مريض': 'absence', 'تأخر': 'late_arrival', 'تأخير_صباحي': 'late_arrival', 'تأخير_عن_الحصة': 'late_arrival', 'انصراف_قبل_الموعد': 'early_leave', 'تأخر_عن_الطابور': 'late_arrival', 'تأخير_عن_الطابور': 'late_arrival',
              // R23R30: feminine/leave spellings (غائبة/متأخرة/مريضة/
              // إجازة/خروج مبكر/مغادرة مبكرة) reset to absence.
              'غائبة': 'absence', 'متأخرة': 'late_arrival', 'مريضة': 'absence',
              'إجازة': 'absence', 'اجازة': 'absence',
              'مغادرة_مبكرة': 'early_leave', 'abwesend': 'absence', 'verspätet': 'late_arrival', 'früher_gegangen': 'early_leave', 'krank': 'absence', 'urlaub': 'absence', 'حضور_متأخرة': 'late_arrival', 'انصراف_مبكرة': 'early_leave', 'تأخر_عن_الحضور': 'late_arrival', 'zu_spät': 'late_arrival', 'zu_spaet': 'late_arrival', 'انصرف_بدري': 'early_leave', 'مشي_بدري': 'early_leave', 'früh_gegangen': 'early_leave', 'frueh_gegangen': 'early_leave', 'fehlend': 'absence', 'حاضر_متأخر': 'late_arrival', 'verspätung': 'late_arrival', 'verspaetung': 'late_arrival', 'خروج_قبل_الموعد': 'early_leave', 'vorzeitig_gegangen': 'early_leave', 'وصل_متأخر': 'late_arrival', 'حضر_متأخراً': 'late_arrival', 'zu_spät_gekommen': 'late_arrival', 'غادر_مبكراً': 'early_leave', 'مشي_قبل_الموعد': 'early_leave', 'vorzeitig_verlassen': 'early_leave' }), // R23R35 arrived-late/left-early showed absence; R23R34 حاضر متأخر/verspätung/خروج قبل الموعد showed absence; R23R33 late/early spellings showed absence; // R23R31 German attendance types reset to absence; // R23R25, // R23R24, // R23R14 case; R23R22 late/تأخير/غياب; R23R23 حضور متأخر/إجازة مرضية
          deleted: deletedRecordFlag(a), // R23R14 tombstone R12 missed
          updatedAt: parseUpdatedAt(a.updatedAt),
          // R23R13: uppercase absenceScope/absenceStatus spread raw —
          // consumers compare === 'lesson_based' / === 'unexcused', so
          // a lesson absence showed full-day and UNEXCUSED showed
          // excused. Object/junk values dropped, not spread.
          // R23R22: 'full-day'/'lesson based' scope and Arabic
          // مبرر/غير مبرر status spread as undefined (full-day and
          // excused defaults) — normalize like enumField does.
          // R23R24: يوم كامل/حصة/full/lesson scope spellings reset to
          // the full-day default (a lesson absence showed full-day).
          absenceScope: (() => {
            if (typeof a.absenceScope !== 'string') return undefined;
            const scope = a.absenceScope.trim().toLowerCase().replace(/[-\s]+/g, '_');
            if (['full_day', 'full', 'whole_day', 'يوم_كامل', 'كامل', 'ganzer_tag', 'اليوم_كله', 'طوال_اليوم', 'ganztägig', 'ganztags', 'اليوم_الدراسي_كامل', 'den_ganzen_tag', 'ganztägige'].includes(scope)) return 'full_day' as const; // R23R35; R23R34 اليوم كله/ganztägig undefined; R23R33 ganzer Tag
            if (['lesson_based', 'lesson', 'period', 'حصة', 'حصة_واحدة', 'حصص', 'حصتين', 'stunde', 'stunden', 'فترة_واحدة', 'einzelstunde', 'بعض_الحصص', 'فترتين', 'einzelne_stunde'].includes(scope)) return 'lesson_based' as const; // R23R35; R23R34 فترة واحدة/einzelstunde undefined; R23R25, R23R33 حصتين/stunde undefined
            return undefined;
          })(),
          absenceStatus: typeof a.absenceStatus === 'string'
            && ['excused', 'unexcused', 'justified', 'unjustified'].includes(a.absenceStatus.trim().toLowerCase())
            ? (a.absenceStatus.trim().toLowerCase() === 'justified' ? 'excused'
              : a.absenceStatus.trim().toLowerCase() === 'unjustified' ? 'unexcused'
              : a.absenceStatus.trim().toLowerCase()) // R23R24 justified
            // R23R25: بعذر/بدون عذر (the display spellings) spread
            // as undefined — an unexcused absence showed excused.
            // R23R31: unentschuldigt / ohne Entschuldigung showed
            // excused; مصرح/بإذن lost their explicit excused mark.
            : (typeof a.absenceStatus === 'string'
                && (a.absenceStatus.includes('بدون') || a.absenceStatus.includes('غير')
                  || /unentschuldigt|ohne\s+(?:entschuldigung|grund|erlaubnis)|keine\s+entschuldigung/i.test(a.absenceStatus)) // R23R34 ohne Grund/keine Entschuldigung showed excused
              ? 'unexcused'
              : (typeof a.absenceStatus === 'string'
                  && (a.absenceStatus.includes('مبرر') || a.absenceStatus.includes('بعذر') || a.absenceStatus.includes('معذور') || a.absenceStatus.includes('عذر مقبول') || a.absenceStatus.includes('عذر طبي') || a.absenceStatus.includes('إجازة مرضية') // R23R35 عذر طبي/إجازة مرضية; R23R34 معذور/عذر مقبول lost excused mark
                    || a.absenceStatus.includes('مصرح') || a.absenceStatus.includes('بإذن')
                    || /entschuldigt|mit\s+entschuldigung|krankgemeldet/i.test(a.absenceStatus)) // R23R35 krankgemeldet; R23R34
                ? 'excused' : undefined)),
          stageManagerId: refField(a.stageManagerId),
          notifiedAt: strField(a.notifiedAt),
          reason: typeof a.reason === 'string' ? a.reason : '',
          notes: strField(a.notes),
          stageName: strField(a.stageName),
          lessonClass: strField(a.lessonClass),
          // Arabic-digit period ('٣') is a legacy spelling, like visits.
          periodNumber: clampIntField(
            typeof a.periodNumber === 'string'
              ? Number(normalizeDigits(a.periodNumber.trim())) : a.periodNumber, 1, 16),
          delayMinutes: clampIntField(a.delayMinutes, 0, 1440),
          lostMinutes: clampIntField(a.lostMinutes, 0, 1440),
          scheduledArrivalTime: hhMmField(a.scheduledArrivalTime),
          actualArrivalTime: hhMmField(a.actualArrivalTime),
          scheduledLeaveTime: hhMmField(a.scheduledLeaveTime),
          actualLeaveTime: hhMmField(a.actualLeaveTime),
          // R23R16: top-level replacementTeacherId spread raw — an
          // object id poisoned the substitute-conflict maps.
          replacementTeacherId: refField(a.replacementTeacherId),
          replacementTeacherName: strField(a.replacementTeacherName),
          stageSecretaryName: strField(a.stageSecretaryName),
          notifiedSecretary: optBoolField(a.notifiedSecretary), // R23R14
          replacementAssignments: Array.isArray(a.replacementAssignments)
            ? a.replacementAssignments.filter((r: any) => isPlainRecord(r)).map((r: any) => ({
                ...r,
                periodNumber: clampIntField(r.periodNumber, 0, 16) ?? 0,
                className: strField(r.className) || '',
                replacementTeacherId: refField(r.replacementTeacherId),
                replacementTeacherName: strField(r.replacementTeacherName)
              }))
            : undefined
        });
      }
    });
  }

  // R23R3: nested supervision shapes were passed raw — a schedule day
  // holding a string/object (not an array) crashed getSchoolSettings'
  // .map on every supervision screen, presence/period values of the
  // wrong type broke timing math, and germanStudents rows without a
  // string gradeClass crashed HodStudents' toUpperCase filters.
  const sanitizePeriodRecords = (v: unknown): any[] =>
    (Array.isArray(v) ? v : [])
      .filter((r) => isPlainRecord(r))
      .map((r) => ({
        ...r,
        id: refField(r.id), // R23R30 numeric id
        source: strField(r.source),
        periodNumber: clampIntField(r.periodNumber, 0, 16) ?? 0, // R23R13
        subjectName: strField(r.subjectName),
        className: strField(r.className),
        notes: strField(r.notes),
        isCustomTime: optBoolField(r.isCustomTime), // R23R15 'true' dropped
        startTime: hhMmField(r.startTime), // R23R13 legacy '7:5'/'2:30 PM'
        endTime: hhMmField(r.endTime),
        teacherId: refField(r.teacherId),
        teacherName: strField(r.teacherName),
        dayKey: strField(r.dayKey),
        room: strField(r.room),
        sessionType: strField(r.sessionType)
      }));
  const sanitizeDaySchedule = (v: unknown): Record<string, any[]> | undefined => {
    if (!isPlainRecord(v)) return undefined;
    const out: Record<string, any[]> = {};
    // R23R15 Arabic-digit day keys; R23R17 legacy Sunday=7.
    const entries = Object.entries(v)
      .sort(([a], [b]) => Number(dayMapKey(b) === '7') - Number(dayMapKey(a) === '7'));
    for (const [day, records] of entries) {
      const key = canonicalDayKey(day);
      if (key) out[key] = sanitizePeriodRecords(records);
    }
    return out;
  };
  const presence = isPlainRecord(raw.presence)
    ? Object.fromEntries(Object.entries(raw.presence)
        .filter(([day]) => canonicalDayKey(day))
        .sort(([a], [b]) => Number(dayMapKey(b) === '7') - Number(dayMapKey(a) === '7'))
        .map(([day, p]: [string, any]) => [canonicalDayKey(day), {
          active: boolField(isPlainRecord(p) ? p.active : undefined, false),
          arrivalTime: hhMmField(isPlainRecord(p) ? p.arrivalTime : undefined) || '07:30',
          departureTime: hhMmField(isPlainRecord(p) ? p.departureTime : undefined) || '14:30'
        }]))
    : undefined;
  const periodSettings = isPlainRecord(raw.periodSettings) ? {
    periodsCount: Math.max(1, Math.min(16,
      Math.round(finiteField(raw.periodSettings.periodsCount) ?? 7))),
    firstPeriodStart: hhMmField(raw.periodSettings.firstPeriodStart) || '08:00',
    defaultDuration: Math.max(5, Math.min(240,
      Math.round(finiteField(raw.periodSettings.defaultDuration) ?? 45))),
    customDurations: isPlainRecord(raw.periodSettings.customDurations)
      ? Object.fromEntries(Object.entries(raw.periodSettings.customDurations)
          .filter(([k, v]) => /^\d+$/.test(dayMapKey(k)) && finiteField(v) !== undefined)
          .map(([k, v]) => [dayMapKey(k), Math.max(5, Math.min(240, Math.round(finiteField(v)!)))]))
      : {}
  } : undefined;
  const teacherSchedules = isPlainRecord(raw.teacherSchedules)
    ? Object.fromEntries(Object.entries(raw.teacherSchedules)
        .map(([teacherId, days]) => [teacherId, sanitizeDaySchedule(days)])
        .filter(([, days]) => days !== undefined))
    : undefined;
  const customTimedSessions = Array.isArray(raw.customTimedSessions)
    ? raw.customTimedSessions
        .filter((s: any) => isPlainRecord(s))
        .map((s: any, idx: number) => ({
          ...s,
          id: refField(s.id) || `cts_imp_${idx}`,
          teacherId: refField(s.teacherId) || '',
          teacherName: strField(s.teacherName),
          dayKey: dayKeyField(s.dayKey), // R23R13 numeric dayKey kept as number
          subjectName: strField(s.subjectName) || '',
          className: strField(s.className) || '',
          startTime: hhMmField(s.startTime) || '08:00',
          endTime: hhMmField(s.endTime) || '08:45',
          room: strField(s.room),
          notes: strField(s.notes),
          sessionType: strField(s.sessionType)
        }))
    : undefined;
  const germanStudents = Array.isArray(raw.germanStudents)
    ? raw.germanStudents
        .filter((s: any) => isPlainRecord(s))
        .map((s: any, idx: number) => ({
          ...s,
          id: refField(s.id) || `hod_imp_${idx}`,
          nameAr: strField(s.nameAr) || strField(s.name) || '',
          nameEn: strField(s.nameEn) || '',
          gradeClass: strField(s.gradeClass) || strField(s.className) || '',
          // R23R6: name/className/grade/status/gpa/createdAt spread raw.
          name: strField(s.name) || strField(s.nameAr) || '',
          className: strField(s.className) || strField(s.gradeClass) || '',
          grade: strField(s.grade),
          status: normalizeArchivedState(s).archived ? 'archived'
            : (typeof s.status === 'string' && s.status.trim() ? s.status.trim() : 'active'),
          archived: normalizeArchivedState(s).archived,
          gpa: finiteField(s.gpa),
          createdAt: strField(s.createdAt),
          updatedAt: parseUpdatedAt(s.updatedAt),
          deleted: normalizeArchivedState(s).deleted,
          gender: hodGenderField(s.gender), // R23R13 girl/female/أنثى -> Boy
          secondLanguage: 'German',
          busLine: strField(s.busLine) || ''
        }))
    : undefined;
  const termVisitPlannerSettings = isPlainRecord(raw.termVisitPlannerSettings) ? {
    ...raw.termVisitPlannerSettings,
    // R23R13: planner term/start/end spread raw (Arabic term never
    // matched filters, impossible dates broke the planner range) and
    // numeric workingDays were dropped entirely.
    term: normalizeTermValue(raw.termVisitPlannerSettings.term),
    startDate: isoDateField(raw.termVisitPlannerSettings.startDate),
    endDate: isoDateField(raw.termVisitPlannerSettings.endDate),
    workingDays: Array.isArray(raw.termVisitPlannerSettings.workingDays)
      ? [...new Set(raw.termVisitPlannerSettings.workingDays
          .map((d: unknown) => canonicalDayKey(
            typeof d === 'number' && Number.isInteger(d) ? String(d)
              : (typeof d === 'string' ? d : '')))
          .filter((d: string) => d))]
      : [],
    visitsPerTeacherPerClass: Math.max(1, Math.min(20,
      Math.round(finiteField(raw.termVisitPlannerSettings.visitsPerTeacherPerClass) ?? 1))),
    hodTeacherId: strField(raw.termVisitPlannerSettings.hodTeacherId),
    // R23R6: planner rows were plain-record-filtered only — object
    // teacherName/gradeClass/status crashed the planner render/print
    // and string counts poisoned coverage math. Type every field.
    plannedVisits: Array.isArray(raw.termVisitPlannerSettings.plannedVisits)
      ? raw.termVisitPlannerSettings.plannedVisits
          .filter((v: any) => isPlainRecord(v))
          .map((v: any, idx: number) => ({
            ...v,
            id: refField(v.id) || `pv_imp_${idx}`,
            term: normalizeTermValue(v.term),
            teacherId: refField(v.teacherId) || '',
            teacherName: strField(v.teacherName) || '',
            gradeClass: strField(v.gradeClass) || '',
            grade: strField(v.grade),
            sectionClass: strField(v.sectionClass),
            date: isoDateField(v.date) || formatLocalDate(), // R23R13
            dayKey: dayKeyField(v.dayKey),
            weekdayNameAr: strField(v.weekdayNameAr),
            weekdayNameEn: strField(v.weekdayNameEn),
            periodNumber: clampIntField(v.periodNumber, 0, 16) ?? 0,
            startTime: hhMmField(v.startTime),
            endTime: hhMmField(v.endTime),
            // R23R15: 'COMPLETED' reset to planned, 'true' lost.
            // R23R22: US 'canceled' resurrected a cancelled visit
            // as planned; done/postponed reset the same way.
            status: enumField(v.status,
              ['completed', 'planned', 'rescheduled', 'cancelled', 'unscheduled'] as const, 'planned',
              { canceled: 'cancelled', done: 'completed', finished: 'completed', visited: 'completed', missed: 'cancelled', skipped: 'cancelled', postponed: 'rescheduled', 'ملغي': 'cancelled', 'تم': 'completed', 'تمت_الزيارة': 'completed', 'لم_تتم': 'cancelled', 'مؤجلة': 'rescheduled', 'ملغية': 'cancelled', 'منجزة': 'completed', 'مجدولة': 'planned', 'غير_مجدولة': 'unscheduled', scheduled: 'planned', 'تمت': 'completed', 'ألغيت': 'cancelled', 'أجلت': 'rescheduled', 'زيارة_ملغية': 'cancelled', 'أعيد_جدولتها': 'rescheduled', 'تم_التنفيذ': 'completed', 'نفذت': 'completed', 'تأجلت': 'rescheduled', 'geplant': 'planned', 'abgeschlossen': 'completed', 'ausgefallen': 'cancelled', 'verschoben': 'rescheduled', 'abgesagt': 'cancelled', 'تمت_زيارتها': 'completed', 'أجلت_الزيارة': 'rescheduled' }), // R23R31 abgesagt visit resurrected as planned; // R23R25, // R23R24, // R23R23 visited/missed visit resurrected as planned
            isManualOverride: optBoolField(v.isManualOverride),
            actualVisitRecordId: refField(v.actualVisitRecordId),
            rescheduledFromDate: strField(v.rescheduledFromDate),
            rescheduledFromPeriod: finiteField(v.rescheduledFromPeriod),
            notes: strField(v.notes),
            conflictReason: strField(v.conflictReason),
            subjectName: strField(v.subjectName),
            updatedAt: parseUpdatedAt(v.updatedAt),
            deleted: deletedRecordFlag(v)
          }))
      : undefined,
    requirements: Array.isArray(raw.termVisitPlannerSettings.requirements)
      ? raw.termVisitPlannerSettings.requirements
          .filter((r: any) => isPlainRecord(r))
          .map((r: any, idx: number) => ({
            ...r,
            id: refField(r.id) || `req_imp_${idx}`,
            teacherId: refField(r.teacherId) || '',
            teacherName: strField(r.teacherName) || '',
            gradeClass: strField(r.gradeClass) || '',
            requiredVisitsCount: Math.max(0, Math.round(finiteField(r.requiredVisitsCount) ?? 0)),
            completedVisitsCount: Math.max(0, Math.round(finiteField(r.completedVisitsCount) ?? 0)),
            plannedVisitsCount: Math.max(0, Math.round(finiteField(r.plannedVisitsCount) ?? 0)),
            isSatisfied: boolField(r.isSatisfied, false), // R23R15 'true' lost
            availableSlotCount: Math.max(0, Math.round(finiteField(r.availableSlotCount) ?? 0)),
            conflictReason: strField(r.conflictReason)
          }))
      : undefined,
    lastGeneratedAt: strField(raw.termVisitPlannerSettings.lastGeneratedAt)
  } : undefined;

  return {
    ...raw,
    schoolName: typeof raw.schoolName === 'string' ? raw.schoolName : undefined,
    departmentName: typeof raw.departmentName === 'string' ? raw.departmentName : undefined,
    academicYear: typeof raw.academicYear === 'string' ? raw.academicYear : undefined,
    currentTerm: normalizeTermValue(raw.currentTerm), // R20-data11
    hodName: typeof raw.hodName === 'string' ? raw.hodName : undefined,
    // R23R6: any-scheme/unbounded logo URL survived restore (img src
    // + print HTML); same scheme/size rule as avatars.
    schoolLogoUrl: safeAvatarUrl(raw.schoolLogoUrl),
    presence,
    periodSettings,
    schedule: sanitizeDaySchedule(raw.schedule),
    stageManagers,
    stageSecretaries,
    visitRecords,
    bookletObservations,
    weeklyPlanStatuses,
    stageReports,
    stageFollowUps,
    teachers,
    teacherSchedules,
    complaints,
    actionPlans,
    parentComplaints,
    staffAttendanceRecords,
    customTimedSessions,
    germanStudents,
    termVisitPlannerSettings
  };
}

export function analyzeBackupPayload(
  rawParsed: any,
  currentAppState: {
    students: Student[];
    groups: Group[];
    lessons: Lesson[];
    payments: PaymentRecord[];
    notifications: NotificationItem[];
    profile: TeacherProfile;
  }
): RestoreAnalysisResult {
  try {
    if (!rawParsed || typeof rawParsed !== 'object') {
      return {
        isValid: false,
        isEncrypted: false,
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        backupType: 'Partial',
        categories: [],
        counts: { students: 0, groups: 0, lessons: 0, attendance: 0, homework: 0, exams: 0, payments: 0, notifications: 0, settingsIncluded: false },
        impact: { addStudents: 0, updateStudents: 0, addGroups: 0, updateGroups: 0, addLessons: 0, updateLessons: 0, addPayments: 0, updatePayments: 0, duplicateEntries: 0, conflicts: 0 },
        errorMessage: 'Invalid or unreadable backup structure.'
      };
    }

    // Team25: everything the analysis hands the UI (version,
    // timestamp, backupType, categories, counts) is file-claimed
    // and was rendered verbatim — an object version/category or a
    // string categories field crashed the restore screen, and
    // 1e999 counts poisoned the impact numbers. Sanitize here.
    const knownCategoryIds = new Set(ALL_BACKUP_CATEGORIES.map(c => c.id));
    const sanitizeClaimedCategories = (raw: unknown): BackupCategory[] =>
      Array.isArray(raw)
        ? [...new Set(raw.filter((c): c is BackupCategory =>
            typeof c === 'string' && knownCategoryIds.has(c as BackupCategory)))]
        : [];
    const safeVersion = typeof rawParsed.version === 'string' && rawParsed.version.trim()
      ? rawParsed.version.trim().slice(0, 32)
      : (typeof rawParsed.version === 'number' && Number.isFinite(rawParsed.version)
          ? String(rawParsed.version) : '2.0.0');
    const safeTimestamp = typeof rawParsed.timestamp === 'string' &&
        Number.isFinite(Date.parse(rawParsed.timestamp))
      ? rawParsed.timestamp
      : new Date().toISOString();
    const safeCount = (v: unknown): number =>
      typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;

    if (rawParsed.encrypted && !rawParsed.data) {
      // An encrypted wrapper without a usable ciphertext string is
      // corrupt — it used to fall through to validation as an
      // empty-but-valid backup.
      if (typeof rawParsed.encryptedData !== 'string' || !rawParsed.encryptedData) {
        return {
          isValid: false,
          isEncrypted: true,
          version: safeVersion,
          timestamp: safeTimestamp,
          backupType: 'Partial',
          categories: [],
          counts: { students: 0, groups: 0, lessons: 0, attendance: 0, homework: 0, exams: 0, payments: 0, notifications: 0, settingsIncluded: false },
          impact: { addStudents: 0, updateStudents: 0, addGroups: 0, updateGroups: 0, addLessons: 0, updateLessons: 0, addPayments: 0, updatePayments: 0, duplicateEntries: 0, conflicts: 0 },
          errorMessage: 'Invalid backup file structure: encrypted data is missing or corrupted.'
        };
      }
      // Future-format encrypted backups are refused before the
      // password prompt, not after a successful decrypt.
      const encMajor = /^\s*v?(\d+)(?:\.|$)/i.exec(safeVersion);
      if (!encMajor || parseInt(encMajor[1], 10) > 2) {
        return {
          isValid: false,
          isEncrypted: true,
          version: safeVersion,
          timestamp: safeTimestamp,
          backupType: 'Partial',
          categories: [],
          counts: { students: 0, groups: 0, lessons: 0, attendance: 0, homework: 0, exams: 0, payments: 0, notifications: 0, settingsIncluded: false },
          impact: { addStudents: 0, updateStudents: 0, addGroups: 0, updateGroups: 0, addLessons: 0, updateLessons: 0, addPayments: 0, updatePayments: 0, duplicateEntries: 0, conflicts: 0 },
          errorMessage: `Unsupported backup version (v${safeVersion}). Please update the app to restore this backup.`
        };
      }
      const claimedCategories = sanitizeClaimedCategories(rawParsed.categories);
      return {
        isValid: true,
        isEncrypted: true,
        version: safeVersion,
        timestamp: safeTimestamp,
        backupType: rawParsed.backupType === 'Partial' ? 'Partial' : 'Full',
        categories: claimedCategories.length > 0
          ? claimedCategories
          : ALL_BACKUP_CATEGORIES.map(c => c.id),
        counts: {
          students: safeCount(rawParsed.counts?.students),
          groups: safeCount(rawParsed.counts?.groups),
          lessons: safeCount(rawParsed.counts?.lessons),
          attendance: safeCount(rawParsed.counts?.attendance),
          homework: safeCount(rawParsed.counts?.homework),
          exams: safeCount(rawParsed.counts?.exams),
          payments: safeCount(rawParsed.counts?.payments),
          notifications: safeCount(rawParsed.counts?.notifications),
          settingsIncluded: true
        },
        impact: { addStudents: 0, updateStudents: 0, addGroups: 0, updateGroups: 0, addLessons: 0, updateLessons: 0, addPayments: 0, updatePayments: 0, duplicateEntries: 0, conflicts: 0 },
        payload: rawParsed
      };
    }

    // Run schema validation and sanitization
    const validation = validateAndSanitizeBackupPayload(rawParsed);
    if (!validation.isValid) {
      return {
        isValid: false,
        isEncrypted: false,
        version: validation.version || '1.0.0',
        timestamp: new Date().toISOString(),
        backupType: 'Partial',
        categories: [],
        counts: { students: 0, groups: 0, lessons: 0, attendance: 0, homework: 0, exams: 0, payments: 0, notifications: 0, settingsIncluded: false },
        impact: { addStudents: 0, updateStudents: 0, addGroups: 0, updateGroups: 0, addLessons: 0, updateLessons: 0, addPayments: 0, updatePayments: 0, duplicateEntries: 0, conflicts: 0 },
        errorMessage: validation.errorMessage || 'Invalid backup structure.'
      };
    }

    // Standard or legacy backup
    const data = validation.data;
    const students: Student[] = data.students || [];
    const groups: Group[] = data.groups || [];
    const lessons: Lesson[] = data.lessons || [];
    const payments: PaymentRecord[] = data.payments || [];
    const notifications: NotificationItem[] = data.notifications || [];
    const schoolSettings = data.schoolSettings || data.profile?.schoolSettings;

    // Analyze impact
    const existingStudentIds = new Set(currentAppState.students.map(s => s.id));
    const existingStudentKeys = new Set(currentAppState.students.map(s => `${(s.name || '').trim().toLowerCase()}_${s.parentPhone || ''}`));
    let addStudents = 0;
    let updateStudents = 0;

    students.forEach(s => {
      const key = `${(s.name || '').trim().toLowerCase()}_${s.parentPhone || ''}`;
      if (existingStudentIds.has(s.id) || existingStudentKeys.has(key)) {
        updateStudents++;
      } else {
        addStudents++;
      }
    });

    const existingGroupIds = new Set(currentAppState.groups.map(g => g.id));
    const existingGroupNames = new Set(currentAppState.groups.map(g => (g.name || '').trim().toLowerCase()));
    let addGroups = 0;
    let updateGroups = 0;

    groups.forEach(g => {
      if (existingGroupIds.has(g.id) || existingGroupNames.has((g.name || '').trim().toLowerCase())) {
        updateGroups++;
      } else {
        addGroups++;
      }
    });

    const existingLessonIds = new Set(currentAppState.lessons.map(l => l.id));
    let addLessons = 0;
    let updateLessons = 0;

    lessons.forEach(l => {
      if (existingLessonIds.has(l.id)) {
        updateLessons++;
      } else {
        addLessons++;
      }
    });

    const existingPaymentIds = new Set(currentAppState.payments.map(p => p.id));
    let addPayments = 0;
    let updatePayments = 0;

    payments.forEach(p => {
      if (existingPaymentIds.has(p.id)) {
        updatePayments++;
      } else {
        addPayments++;
      }
    });

    const attendanceCount = lessons.filter(l => l.report?.attendanceStatus || l.report?.studentAttendance).length;
    const homeworkCount = lessons.filter(l => l.report?.homeworkStatus || l.report?.homeworkTitle).length;
    const examCount = lessons.filter(l => l.report?.quizScore !== undefined || l.report?.examScore !== undefined || l.report?.arabicExamScore).length;

    // Detect available categories (Team25: claimed list sanitized
    // to known ids, deduped — see above).
    const categories: BackupCategory[] = sanitizeClaimedCategories(rawParsed.categories);
    if (categories.length === 0) {
      if (students.length > 0) categories.push('students');
      if (groups.length > 0) categories.push('groups');
      if (lessons.length > 0) categories.push('schedule');
      if (payments.length > 0) categories.push('financial');
      if (notifications.length > 0) categories.push('notifications');
      if (attendanceCount > 0) categories.push('attendance');
      if (homeworkCount > 0) categories.push('homework');
      if (examCount > 0) categories.push('exams');
      if (schoolSettings && (
        (schoolSettings.stageManagers && schoolSettings.stageManagers.length > 0) ||
        (schoolSettings.visitRecords && schoolSettings.visitRecords.length > 0) ||
        (schoolSettings.weeklyPlanStatuses && schoolSettings.weeklyPlanStatuses.length > 0) ||
        (schoolSettings.stageReports && schoolSettings.stageReports.length > 0) ||
        (schoolSettings.stageFollowUps && schoolSettings.stageFollowUps.length > 0) ||
        (schoolSettings.complaints && schoolSettings.complaints.length > 0) ||
        (schoolSettings.actionPlans && schoolSettings.actionPlans.length > 0) ||
        (schoolSettings.teachers && schoolSettings.teachers.length > 0) ||
        schoolSettings.schoolName || schoolSettings.hodName
      )) {
        categories.push('school_hod');
      }
      if (data.certificates && data.certificates.length > 0) {
        categories.push('certificates');
      }
      if (data.schoolNotes && data.schoolNotes.length > 0) {
        categories.push('school_notes');
      }
      if (data.lernstudioSets && data.lernstudioSets.length > 0) {
        categories.push('lernstudio');
      }
      if (data.profile) {
        categories.push('settings', 'availability', 'templates', 'meeting_links');
      }
      // Team25: presence, not non-emptiness — a theme-only or
      // empty-section partial backup derived ZERO categories and
      // the restore button silently did nothing.
      // R23R5: derive presence categories from the section table
      // itself — the hand-kept list missed financeTransactions-only,
      // hodVisits-only, notificationSettings-only, pickerNames-only
      // (and ~15 more) partial backups, which derived ZERO
      // categories: nothing was pre-selected and the restore button
      // silently did nothing.
      for (const section of BACKUP_SECTION_CATEGORY) {
        if (hasBackupSection(rawParsed, section.key) && !categories.includes(section.category)) {
          categories.push(section.category);
        }
      }
    }

    return {
      isValid: true,
      isEncrypted: false,
      version: safeVersion,
      timestamp: safeTimestamp,
      backupType: rawParsed.backupType === 'Full' || rawParsed.backupType === 'Partial'
        ? rawParsed.backupType
        : (categories.length >= 10 ? 'Full' : 'Partial'),
      categories,
      counts: {
        students: students.length,
        groups: groups.length,
        lessons: lessons.length,
        attendance: attendanceCount,
        homework: homeworkCount,
        exams: examCount,
        payments: payments.length,
        notifications: notifications.length,
        lernstudioSets: data.lernstudioSets ? data.lernstudioSets.length : 0,
        settingsIncluded: !!data.profile
      },
      impact: {
        addStudents,
        updateStudents,
        addGroups,
        updateGroups,
        addLessons,
        updateLessons,
        addPayments,
        updatePayments,
        duplicateEntries: updateStudents + updateGroups + updateLessons + updatePayments,
        conflicts: 0
      },
      payload: rawParsed
    };
  } catch (err: any) {
    return {
      isValid: false,
      isEncrypted: false,
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      backupType: 'Partial',
      categories: [],
      counts: { students: 0, groups: 0, lessons: 0, attendance: 0, homework: 0, exams: 0, payments: 0, notifications: 0, settingsIncluded: false },
      impact: { addStudents: 0, updateStudents: 0, addGroups: 0, updateGroups: 0, addLessons: 0, updateLessons: 0, addPayments: 0, updatePayments: 0, duplicateEntries: 0, conflicts: 0 },
      errorMessage: err.message || 'Failed to parse backup JSON.'
    };
  }
}

/**
 * OLD-P1-12p: replace-mode tombstone sweep for collections with no
 * tombstone type — payments and the five finance collections.
 *
 * There is no 'payment' / finance entry in the PurgedRecordTombstone
 * type union, and both validateAndSanitizeBackupPayload and
 * mergePurgedTombstones coerce an unknown tombstone type to 'student' —
 * so a type-filtered sweep (SmartBackupCenter's sweepPurgedFromReplace)
 * can never match a payment or finance record. But merge mode honours
 * them anyway: mergeEntities keys its purge map by tombstone *id*
 * (mergeEngine.ts), so any tombstone carrying a payment/finance
 * record's id sweeps it, whatever its type field says — and the cascade
 * check has no payment/finance branch, so the id match is the whole
 * mechanism. This helper mirrors exactly that: sweep by id against
 * every merged tombstone, type-agnostic. Used by SmartBackupCenter's
 * 'replace' restore for payments + finance collections, so a stale
 * backup can no longer resurrect a permanently deleted payment or
 * finance record. Returns a copy; never mutates `incoming`.
 */
export function sweepPurgedIdsFromReplace<T extends { id: string }>(
  incoming: T[] | undefined,
  purgedRecords: PurgedRecordTombstone[] | undefined | null
): T[] {
  if (!incoming) return [];
  if (!Array.isArray(purgedRecords) || purgedRecords.length === 0) return [...incoming];
  // R21-sync: restoredAt beats the tombstone here too — replace-mode
  // restore used to sweep a record the teacher had explicitly
  // restored after its purge (the Judy loop through the backup path).
  const purgedTimeById = new Map<string, number>();
  for (const p of purgedRecords) {
    // R23R11: numeric-id tombstones (legacy finance/payment rows)
    // were skipped, so replace restore resurrected the purged record.
    const rawId = typeof p?.id === 'string' ? p.id.trim()
      : (typeof p?.id === 'number' && Number.isFinite(p.id) ? String(p.id) : '');
    if (!p || !rawId) continue;
    const id = rawId;
    const t = Math.max(parseTimestampMs(p.purgedAt), parseTimestampMs(p.updatedAt), 1);
    purgedTimeById.set(id, Math.max(purgedTimeById.get(id) || 0, t));
  }
  if (purgedTimeById.size === 0) return [...incoming];
  return incoming.filter((it) => {
    if (!it || !it.id) return false;
    const t = purgedTimeById.get(String(it.id).trim());
    return t === undefined || isExplicitlyRestoredAfterPurge(it, t);
  });
}

// N9-S3: volatile metadata that must NOT make a built-in set look edited
// on its own (a plain re-save bumps updatedAt/version without changing
// content, and sync stamps travel with the record).
const LERNSTUDIO_SET_VOLATILE_KEYS = new Set([
  'updatedAt',
  'createdAt',
  'originRevision',
  'originDeviceId',
  'updatedByDeviceId',
  'createdByTeacherName',
  'createdByUid',
  'lastModifiedBy',
  'version',
  '_fieldUpdatedAt',
  '_baseSnapshot',
  'hlc'
]);

function omitVolatileSetKeys(value: any): any {
  if (Array.isArray(value)) return value.map(omitVolatileSetKeys);
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (LERNSTUDIO_SET_VOLATILE_KEYS.has(k)) continue;
    out[k] = omitVolatileSetKeys(v);
  }
  return out;
}

/**
 * N9-S3: true when a set with a built-in id still matches its pristine
 * default content-for-content (ignoring volatile metadata). A teacher edit
 * to a built-in set — fixed typo, reworded item — returns false, so the
 * restore merge keeps it as an override instead of reverting to default.
 * Exported for tests.
 */
export function isLernstudioSetPristine(set: any): boolean {
  if (!set || typeof set.id !== 'string') return false;
  const pristine = DEFAULT_LERNSTUDIO_SETS.find((d) => d.id === set.id);
  if (!pristine) return false;
  return (
    stableStringify(omitVolatileSetKeys(normalizeLernstudioSet(set))) ===
    stableStringify(omitVolatileSetKeys(normalizeLernstudioSet(pristine)))
  );
}

/**
 * Production backup import merge boundary.
 * Validates and sanitizes a raw backup payload (JSON string or parsed object),
 * merges it with an existing local workspace without wiping unrelated local active records,
 * enforces all local and imported PurgedRecordTombstones (including cascade rules),
 * and preserves built-in DEFAULT_LERNSTUDIO_SETS.
 */
export function mergeBackupPayloadIntoWorkspace(
  localWorkspace: WorkspaceMutableState,
  rawBackupInput: string | any
): {
  isValid: boolean;
  errorMessage?: string;
  mergedWorkspace: WorkspaceMutableState;
  workspace: WorkspaceMutableState;
} {
  try {
    // R23R20: BOM-prefixed backup text failed JSON.parse here too.
    const parsed = typeof rawBackupInput === 'string'
      ? JSON.parse(rawBackupInput.replace(/^\uFEFF/, '')) : rawBackupInput;
    const validation = validateAndSanitizeBackupPayload(parsed);
    if (!validation.isValid) {
      return {
        isValid: false,
        errorMessage: validation.errorMessage || 'Invalid backup file.',
        mergedWorkspace: localWorkspace,
        workspace: localWorkspace
      };
    }

    const data = validation.data;
    const nextWorkspace: WorkspaceMutableState = { ...localWorkspace };

    // 1. Merge recentlyDeleted first so both local and backup tombstones are active
    const mergedRec = mergeRecentlyDeleted(
      localWorkspace.recentlyDeleted,
      hasBackupSection(parsed, 'recentlyDeleted') ? data.recentlyDeleted : undefined
    );
    nextWorkspace.recentlyDeleted = mergedRec;
    const activePurged = mergedRec.purgedRecords || [];

    // 2. Merge core and extended collections while preserving existing local active records
    if (hasBackupSection(parsed, 'groups') && Array.isArray(data.groups)) {
      nextWorkspace.groups = mergeEntities(localWorkspace.groups || [], data.groups, {
        entityTypeName: 'group',
        purgedRecords: activePurged
      }).merged;
    }

    if (hasBackupSection(parsed, 'students') && Array.isArray(data.students)) {
      nextWorkspace.students = mergeEntities(localWorkspace.students || [], data.students, {
        entityTypeName: 'student',
        purgedRecords: activePurged
      }).merged;
    }

    if (hasBackupSection(parsed, 'lessons') && Array.isArray(data.lessons)) {
      nextWorkspace.lessons = mergeEntities(localWorkspace.lessons || [], data.lessons, {
        entityTypeName: 'lesson',
        purgedRecords: activePurged
      }).merged;
    }

    if (hasBackupSection(parsed, 'payments') && Array.isArray(data.payments)) {
      nextWorkspace.payments = mergeEntities(localWorkspace.payments || [], data.payments, {
        entityTypeName: 'payment',
        purgedRecords: activePurged
      }).merged;
    }

    const otherCollections = [
      'notifications',
      'certificates',
      'todos',
      'hodStudents',
      'hodComplaints',
      'hodActionPlans',
      'hodVisits',
      'schoolNotes',
      'financeAccounts',
      'financeCategories',
      'financeTransactions',
      'financeRecurring',
      'financeInstallments',
      'financeNotifications',
      'homeworkAssignments',
      'homeworkSubmissions',
      'grainGroupLearningRecords',
      'groupWeeklySessions',
      'zoomMeetingRecords',
      'zoomMeetingHistory',
      'grainRecordingMatches'
    ];

    for (const colKey of otherCollections) {
      if (hasBackupSection(parsed, colKey) && Array.isArray((data as any)[colKey])) {
        nextWorkspace[colKey] = mergeEntities((localWorkspace as any)[colKey] || [], (data as any)[colKey], {
          entityTypeName: colKey,
          purgedRecords: activePurged
        }).merged;
      }
    }

    if (hasBackupSection(parsed, 'lernstudioSets') && Array.isArray(data.lernstudioSets)) {
      const defaultIds = new Set(DEFAULT_LERNSTUDIO_SETS.map((d) => d.id));
      const isDefaultId = (s: any) => Boolean(s && s.id && defaultIds.has(s.id));
      // N9-S2: restore reproduces the backup — normalize shape only, never
      // strip media here (no stripHeavyGrammarMediaForSync). The old code
      // mapped BOTH local and incoming sets through the sync strip, so a
      // restore permanently deleted data-URL images/audio from the teacher's
      // own live sets, including sets the backup never contained.
      const incomingCustomOnly = (data.lernstudioSets as any[])
        .filter((s: any) => s && s.id && !isDefaultId(s))
        .map((s: any) => normalizeLernstudioSet(s));
      const localCustomOnly = ((localWorkspace.lernstudioSets as any[]) || [])
        .filter((s: any) => s && s.id && !isDefaultId(s))
        .map((s: any) => normalizeLernstudioSet(s));
      const mergedCustom = mergeEntities(localCustomOnly, incomingCustomOnly, { entityTypeName: 'lernstudioSets', purgedRecords: activePurged }).merged;
      // R20-sync5: keep soft-delete tombstones (deleted:true) — dropping
      // them let deleted custom sets resurrect on a later sync/restore.
      const customActive = mergedCustom
        .filter((s: any) => s)
        .map((s: any) => normalizeLernstudioSet(s));
      // N9-S3: a teacher CAN edit a built-in set in place (LernstudioView
      // shows the edit button for built-ins and saves under the original
      // id). The old code dropped every default-id record and re-appended
      // the pristine defaults, silently reverting those edits on restore.
      // Keep a local/incoming built-in record as an override when its
      // content differs from the pristine default; only untouched built-ins
      // fall back to DEFAULT_LERNSTUDIO_SETS.
      const incomingBuiltins = (data.lernstudioSets as any[])
        .filter(isDefaultId)
        .map((s: any) => normalizeLernstudioSet(s));
      const localBuiltins = ((localWorkspace.lernstudioSets as any[]) || [])
        .filter(isDefaultId)
        .map((s: any) => normalizeLernstudioSet(s));
      const mergedBuiltins = mergeEntities(localBuiltins, incomingBuiltins, { entityTypeName: 'lernstudioSets', purgedRecords: activePurged }).merged;
      const builtinOverrides = mergedBuiltins.filter(
        (s: any) => s && !normalizeArchivedState(s).deleted && !isLernstudioSetPristine(s) // R23R35 raw flag
      );
      const overrideIds = new Set(builtinOverrides.map((s: any) => s.id));
      // R20-data5/sync6: a permanently deleted (purged) or soft-deleted
      // built-in must NOT be re-seeded pristine.
      const purgedSetIds = new Set((activePurged || [])
        .filter((p: any) => p && (p.type === 'lernstudioSet' || p.type === 'lernstudioSets'))
        .map((p: any) => p.id));
      const deletedBuiltinIds = new Set(mergedBuiltins.filter((s: any) => s && normalizeArchivedState(s).deleted).map((s: any) => s.id));
      const pristineDefaults = DEFAULT_LERNSTUDIO_SETS.filter(
        (d) => !overrideIds.has(d.id) && !purgedSetIds.has(d.id) && !deletedBuiltinIds.has(d.id)
      );
      nextWorkspace.lernstudioSets = [...customActive, ...builtinOverrides, ...pristineDefaults];
    }

    if (hasBackupSection(parsed, 'dismissedDashboardLessons') && Array.isArray(data.dismissedDashboardLessons)) {
      nextWorkspace.dismissedDashboardLessons = mergeDismissedDashboardLessons(
        localWorkspace.dismissedDashboardLessons,
        data.dismissedDashboardLessons,
        true
      );
    }

    // 3. Enforce reverse tombstone sweep and cascade cleanup across the merged workspace
    enforcePurgedTombstonesOnWorkspace(nextWorkspace, activePurged);

    return {
      isValid: true,
      mergedWorkspace: nextWorkspace,
      workspace: nextWorkspace
    };
  } catch (err: any) {
    return {
      isValid: false,
      errorMessage: err?.message || 'Failed to merge backup payload.',
      mergedWorkspace: localWorkspace,
      workspace: localWorkspace
    };
  }
}

export interface AtomicBackupCommitEntry<T = any> {
  key: string;
  nextValue: T;
  prevStateValue: T;
  applyState?: (val: T) => void;
  persist?: (val: T) => Promise<void>;
  verify?: (val: T) => Promise<boolean>;
  rollbackPersist?: (prevVal: T, existedInStorage: boolean) => Promise<void>;
  readPreviousPersisted?: () => Promise<{ existed: boolean; value: T }>;
}

export interface AtomicBackupCommitResult {
  committedKeys: string[];
  rolledBackKeys: string[];
}

/**
 * Executes a multi-category backup restore as an atomic stage -> commit -> rollback transaction.
 * Reads pre-restore snapshots first, writes and durably verifies every category in sequence,
 * commits React state setters only after all categories verify cleanly, and rolls back every
 * previously mutated category (both storage and React state) in reverse order if any step fails.
 */
export async function executeAtomicBackupCommit(
  entries: AtomicBackupCommitEntry<any>[],
  options?: {
    storageAdapter?: {
      getItem: <T>(key: string) => Promise<T | null>;
      setItem: <T>(key: string, value: T) => Promise<void>;
      removeItem: (key: string) => Promise<void>;
      verifyDurableReadBack?: (keys: string[]) => Promise<boolean>;
      verifyDurableReadBackValue?: (key: string, expectedValue: any) => Promise<boolean>;
    };
  }
): Promise<AtomicBackupCommitResult> {
  if (!Array.isArray(entries) || entries.length === 0) {
    return { committedKeys: [], rolledBackKeys: [] };
  }
  // Team25: duplicate keys collided in the snapshot map — rollback
  // restored the wrong prior value for one of them.
  const seenCommitKeys = new Set<string>();
  for (const entry of entries) {
    if (!entry || typeof entry.key !== 'string' || !entry.key || seenCommitKeys.has(entry.key)) {
      throw new Error(`Atomic backup commit: duplicate or invalid entry key: ${String(entry?.key)}`);
    }
    seenCommitKeys.add(entry.key);
  }

  const store = options?.storageAdapter || storage;

  // Phase 1 (Stage & Snapshot): Read pre-restore persisted values before ANY write occurs
  const snapshots = new Map<string, { existed: boolean; value: any }>();
  for (const entry of entries) {
    if (entry.readPreviousPersisted) {
      const snap = await entry.readPreviousPersisted();
      snapshots.set(entry.key, snap);
    } else {
      const existingVal = await store.getItem<any>(entry.key);
      snapshots.set(entry.key, {
        existed: existingVal !== null && existingVal !== undefined,
        value: existingVal !== null && existingVal !== undefined ? existingVal : entry.prevStateValue
      });
    }
  }

  // Phase 2 (Ordered Durable Storage Commit + Readback Verification)
  const mutatedEntries: AtomicBackupCommitEntry<any>[] = [];
  try {
    for (const entry of entries) {
      mutatedEntries.push(entry);
      if (entry.persist) {
        await entry.persist(entry.nextValue);
      } else {
        await store.setItem(entry.key, entry.nextValue);
      }

      if (entry.verify) {
        const ok = await entry.verify(entry.nextValue);
        if (!ok) {
          throw new Error(`Durable readback verification failed for key: ${entry.key}`);
        }
      } else if (store.verifyDurableReadBackValue) {
        // R20-fix3 (broad-sync #5): presence-only verification let a
        // stale/diverged durable copy "verify" a restore commit.
        // Compare the actual durable value (marker-aware in the
        // storage service). Entries whose persist() stores a
        // transformed representation must supply their own verify().
        const ok = await store.verifyDurableReadBackValue(entry.key, entry.nextValue);
        if (!ok) {
          throw new Error(`Durable readback verification failed for key: ${entry.key}`);
        }
      } else if (store.verifyDurableReadBack) {
        const ok = await store.verifyDurableReadBack([entry.key]);
        if (!ok) {
          throw new Error(`Durable readback verification failed for key: ${entry.key}`);
        }
      }
    }

    // Phase 3 (State Commit): Apply React/memory setters ONLY after every storage write & readback passes
    for (const entry of entries) {
      if (entry.applyState) {
        entry.applyState(entry.nextValue);
      }
    }

    return {
      committedKeys: entries.map(e => e.key),
      rolledBackKeys: []
    };
  } catch (commitError: any) {
    // Phase 4 (Rollback): Revert every touched entry in reverse order across storage & state
    const rolledBackKeys: string[] = [];
    const rollbackErrors: string[] = [];

    for (let i = mutatedEntries.length - 1; i >= 0; i--) {
      const entry = mutatedEntries[i];
      const snap = snapshots.get(entry.key) || { existed: false, value: entry.prevStateValue };
      try {
        if (entry.rollbackPersist) {
          await entry.rollbackPersist(snap.value, snap.existed);
        } else if (snap.existed) {
          await store.setItem(entry.key, snap.value);
        } else {
          await store.removeItem(entry.key);
        }
        rolledBackKeys.push(entry.key);
      } catch (rbErr: any) {
        rollbackErrors.push(`${entry.key}: ${rbErr?.message || 'rollback failed'}`);
      }
      try {
        if (entry.applyState) {
          entry.applyState(entry.prevStateValue);
        }
      } catch {
        // Best-effort state restoration
      }
    }

    const baseMsg = commitError?.message || 'Atomic backup commit failed';
    const err = new Error(
      rollbackErrors.length > 0
        ? `${baseMsg} (rollback errors: ${rollbackErrors.join('; ')})`
        : baseMsg
    );
    (err as any).rolledBackKeys = rolledBackKeys;
    (err as any).cause = commitError;
    throw err;
  }
}



