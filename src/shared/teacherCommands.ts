/**
 * Teacher command inbox (MCP write path) — SHARED CONTRACT.
 *
 * Architecture (see ~/workspace/review/mcp-plan-ar.md):
 *   MCP server (Vercel, /api/mcp) --writes a doc--> Firestore `teacher_commands`
 *   Teacher app --onSnapshot--> validates --> confirmation card --> executes
 *   via existing services --> writes the result back. P2P sync then carries
 *   the change to the teacher's other device; there is NO second sync path.
 *
 * Rules that must never be broken:
 * - Only the 30 types in TEACHER_COMMAND_TYPES exist. Anything else is
 *   rejected twice: by the MCP server (tool does not exist) and by the app
 *   listener (type not in the whitelist).
 * - A command is single-use (status leaves 'pending' exactly once) and
 *   expires after TEACHER_COMMAND_TTL_MS.
 * - record_payment: a 0-amount lesson can NEVER be marked paid.
 * - prepare_parent_reports / send_payment_reminder only QUEUE messages;
 *   sending is always the teacher's own tap. generate_certificate only
 *   builds the PDF; sending is the teacher's own tap.
 * - who_paid_for_lesson is a READ tool, not a command — it has no inbox doc.
 */

import type { AttendanceStatus, CertificateRecord, GradeLevel, Group, Lesson, PaymentRecord, PerformanceLevel, ScheduleRecurrence, Student } from '../types/index.js';
import type { VerbConjugationForms } from '../types/lernstudio.js';

export const TEACHER_COMMANDS_COLLECTION = 'teacher_commands';

/** A command expires 24h after creation; the app marks expired ones failed. */
export const TEACHER_COMMAND_TTL_MS = 24 * 60 * 60 * 1000;

export const TEACHER_COMMAND_TYPES = [
  'promote_students',
  'change_group_time',
  'record_payment',
  'create_homework',
  'reschedule_lesson',
  'cancel_lesson',
  'add_student',
  'prepare_parent_reports',
  'generate_certificate',
  'move_student_to_group',
  'extend_homework_deadline',
  'regenerate_portal_link',
  'send_payment_reminder',
  'block_date',
  'create_learning_set',
  'update_payment_record',
  'delete_payment_record',
  'update_student',
  'cancel_pending_command',
  'create_set',
  'update_set',
  'add_set_words',
  'update_set_word',
  'delete_set_word',
  /** Coverage expansion (audit gaps 1/2/3/5/7, 2026-12-04): */
  'complete_lesson',
  'publish_portal_snapshot',
  'add_lesson',
  'delete_lesson',
  'edit_group',
  'set_lesson_session_number',
] as const;

export type TeacherCommandType = (typeof TEACHER_COMMAND_TYPES)[number];

export function isTeacherCommandType(value: unknown): value is TeacherCommandType {
  return typeof value === 'string' && (TEACHER_COMMAND_TYPES as readonly string[]).includes(value);
}

/** Arabic label shown on the confirmation card, one per whitelisted type. */
export const TYPE_LABELS_AR: Record<TeacherCommandType, string> = {
  promote_students: 'ترقية كل الطلبة للصف التالي',
  change_group_time: 'تغيير ميعاد مجموعة',
  record_payment: 'تسجيل دفعة',
  create_homework: 'إنشاء واجب',
  reschedule_lesson: 'تأجيل حصة',
  cancel_lesson: 'إلغاء حصة',
  add_student: 'إضافة طالب جديد',
  prepare_parent_reports: 'تجهيز تقارير أولياء الأمور',
  generate_certificate: 'إصدار شهادة',
  move_student_to_group: 'نقل طالب لمجموعة',
  extend_homework_deadline: 'مدّ ميعاد تسليم واجب',
  regenerate_portal_link: 'تجديد لينك بورتال طالب',
  send_payment_reminder: 'تجهيز تذكير بالدفع',
  block_date: 'تسجيل يوم إجازة',
  create_learning_set: 'إضافة سيت تعليمي',
  update_payment_record: 'تعديل سجل دفع',
  delete_payment_record: 'حذف سجل دفع',
  update_student: 'تعديل بيانات طالب',
  cancel_pending_command: 'إلغاء أمر معلق',
  create_set: 'إنشاء سيت جديد',
  update_set: 'تعديل سيت',
  add_set_words: 'إضافة كلمات لسيت',
  update_set_word: 'تعديل كلمة',
  delete_set_word: 'حذف كلمة',
  complete_lesson: 'إكمال حصة وحفظ تقريرها',
  publish_portal_snapshot: 'نشر سنابشوت البورتال',
  add_lesson: 'إضافة حصة لمرة واحدة',
  delete_lesson: 'حذف حصة واحدة',
  edit_group: 'تعديل مجموعة',
  set_lesson_session_number: 'ضبط رقم الحصة في الدورة',
};

/**
 * Pure validation of one inbox doc, run by the app listener on receipt
 * (and unit-tested in src/tests/teacherCommands.test.ts). Reasons are
 * stable machine strings; the listener maps 'expired' to a failed write
 * with message 'expired' and every other failure to 'invalid command: <reason>'.
 *
 * Checks, in order: doc is an object; id / ownerUid / createdBy present;
 * type in the whitelist; status still 'pending'; payload a non-null object;
 * createdAt/expiresAt parse and expiresAt is in the future; then the cheap
 * per-type required-field checks below. Anything failing here is NEVER
 * executed and NEVER shown on a confirmation card.
 */
export type TeacherCommandValidation = { ok: boolean; reason?: string };

const CREATE_LEARNING_SET_TYPES = ['vocab', 'verbs', 'grammar', 'mixed'] as const;

/** School grades a learning set may carry (same list as the executor's SCHOOL_GRADES). */
const LEARNING_SET_SCHOOL_GRADES: readonly string[] = [
  'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6',
  'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12',
  'Klasse 5',
];

/**
 * Series ids + stages (source of truth: src/shared/seriesMeta.ts SERIES_META).
 * Kept as plain data here so the validator/summary stay pure and free of
 * the seriesMeta import chain.
 */
export const LEARNING_SET_SERIES_STAGES: Record<string, readonly string[]> = {
  sonnenschein: ['grade1', 'grade2', 'grade3', 'grade4', 'grade5', 'grade6'],
  dabei: ['A1.1', 'A1.2', 'A2.1', 'A2.2'],
  beste_freunde: ['A1.1', 'A1.2', 'A2.1', 'A2.2'],
  deutsch_profis: ['A1.1', 'A1.2', 'A2.1', 'A2.2'],
  schritte: ['grade10'],
  ping_pong: ['vol1', 'vol2', 'vol3'],
  general: [],
};

/** Display-name spellings the AI may send, keyed by their squashed form. */
const LEARNING_SET_SERIES_ALIASES: Record<string, string> = {
  sonnenschein: 'sonnenschein',
  dabei: 'dabei',
  bestefreunde: 'beste_freunde',
  deutschprofis: 'deutsch_profis',
  schritte: 'schritte',
  pingpong: 'ping_pong',
  general: 'general',
};

function squashSeriesName(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_\-]+/g, '').replace(/!+$/g, '');
}

/**
 * Gap 2: normalize a series value to the app's series id. The app's own
 * set form picks from SERIES_LIST (ids); the AI sends display names
 * ("Sonnenschein", "Dabei!"). Never trust the raw display name.
 */
export function normalizeLearningSetSeries(
  raw: unknown,
): { ok: true; series: string } | { ok: false; reason: string } {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false, reason: 'سلسلة السيت غير معروفة.' };
  const id = LEARNING_SET_SERIES_ALIASES[squashSeriesName(raw)];
  if (!id) {
    return {
      ok: false,
      reason: `سلسلة السيت غير معروفة — السلاسل المتاحة: ${Object.keys(LEARNING_SET_SERIES_STAGES).join('، ')}.`,
    };
  }
  return { ok: true, series: id };
}

/**
 * Gap 3: validate an edition against the resolved series' stages, or
 * derive it from the set's grade when it is unambiguous (Sonnenschein
 * Grade n -> gradeN, Schritte Grade 10 -> grade10). An edition without
 * a series is refused — it has no folder to live in.
 */
export function resolveLearningSetEdition(
  series: string | undefined,
  edition: unknown,
  grade: string | undefined,
): { ok: true; edition?: string } | { ok: false; reason: string } {
  const raw = typeof edition === 'string' ? edition.trim() : '';
  if (!raw) {
    // Derive from the grade when the series+grade pin exactly one stage.
    const m = /^Grade\s+(\d{1,2})$/i.exec((grade || '').trim());
    if (m && series === 'sonnenschein') {
      const n = Number(m[1]);
      if (n >= 1 && n <= 6) return { ok: true, edition: `grade${n}` };
    }
    if (m && Number(m[1]) === 10 && series === 'schritte') return { ok: true, edition: 'grade10' };
    return { ok: true };
  }
  if (!series) return { ok: false, reason: 'مرحلة السيت (edition) تحتاج سلسلة — حدد السلسلة أولاً.' };
  const stages = LEARNING_SET_SERIES_STAGES[series] ?? [];
  const squashed = raw.toLowerCase().replace(/[\s_]+/g, '');
  // A bare digit means gradeN for Sonnenschein ("3" -> grade3).
  const candidate = /^\d{1,2}$/.test(squashed) && series === 'sonnenschein' ? `grade${squashed}` : squashed;
  const found = stages.find((s) => s.toLowerCase() === candidate);
  if (!found) {
    return {
      ok: false,
      reason: `مرحلة «${raw}» غير صحيحة لسلسلة ${series} — المراحل المتاحة: ${stages.length > 0 ? stages.join('، ') : 'لا توجد مراحل'}.`,
    };
  }
  return { ok: true, edition: found };
}

/** Does a create_learning_set grammar block carry real content? */
export function hasLearningSetGrammarContent(grammar: unknown): boolean {
  if (!grammar || typeof grammar !== 'object' || Array.isArray(grammar)) return false;
  const g = grammar as Record<string, unknown>;
  if (typeof g.explanation === 'string' && g.explanation.trim()) return true;
  if (Array.isArray(g.exercises)) {
    return g.exercises.some(
      (ex) =>
        !!ex &&
        typeof ex === 'object' &&
        typeof (ex as Record<string, unknown>).question === 'string' &&
        ((ex as Record<string, unknown>).question as string).trim() &&
        typeof (ex as Record<string, unknown>).correctAnswer === 'string' &&
        ((ex as Record<string, unknown>).correctAnswer as string).trim(),
    );
  }
  return false;
}

export type LearningSetWordShape = {
  de?: unknown;
  ar?: unknown;
  article?: unknown;
  wordType?: unknown;
  verbId?: unknown;
  conjugation?: unknown;
};

function wordHeadword(de: string): string {
  const bare = de.trim().replace(/^(der|die|das)\s+/i, '').trim();
  return bare;
}

/**
 * Gap 7 helper: is this word a verb? Explicit markers first (the app's
 * own derivation in LernstudioSetEditorModal: wordType / verbId /
 * conjugation), then the German infinitive shape (a bare lower-case token
 * ending in -en/-eln/-ern with no article). A word WITH an article is a
 * noun, never a verb — "der Garten" ends in -en but is not a verb.
 */
export function isVerbLikeLearningSetWord(w: LearningSetWordShape): boolean {
  if (w.wordType === 'verb') return true;
  if (typeof w.verbId === 'string' && w.verbId.trim()) return true;
  const conj = w.conjugation as Record<string, unknown> | undefined;
  if (conj && typeof conj === 'object' && typeof conj.ich === 'string' && conj.ich.trim()) return true;
  if (typeof w.article === 'string' && w.article.trim()) return false;
  if (typeof w.de !== 'string') return false;
  const head = wordHeadword(w.de);
  if (!head || /\s/.test(head)) return false;
  if (head !== head.toLowerCase() && /^[A-ZÄÖÜ]/.test(head)) return false;
  return /(en|eln|ern)$/.test(head.toLowerCase());
}

export function isNounLikeLearningSetWord(w: LearningSetWordShape): boolean {
  if (w.wordType === 'noun') return true;
  if (typeof w.article === 'string' && w.article.trim()) return true;
  if (typeof w.de === 'string' && /^(der|die|das)\s+/i.test(w.de.trim())) return true;
  return false;
}

export type DerivedLearningSetKind = 'vocab' | 'verb_group' | 'grammar' | 'mixed';

/**
 * Gap 7: derive the set kind from its content instead of trusting the
 * payload's `type` — mirroring the app's editor derivation
 * (LernstudioSetEditorModal handleSave + inferSetKind in grammarEngine):
 * grammar content present -> grammar (<6 anchor words) / mixed (>=6);
 * all verb-like -> verb_group; some verb-like -> mixed; a verbs request
 * with no verb at all but nouns -> vocab (article questions would
 * otherwise be lost). The declared type stands whenever the content
 * supports it — so a verbs set with an anchor noun keeps verb_group
 * (the app's own pinned behaviour for such sets).
 */
export function deriveLearningSetKind(
  requested: 'vocab' | 'verbs' | 'grammar' | 'mixed',
  words: LearningSetWordShape[],
  hasGrammarContent: boolean,
): DerivedLearningSetKind {
  if (hasGrammarContent) {
    if (requested === 'grammar' && words.length < 6) return 'grammar';
    return 'mixed';
  }
  const verbCount = words.filter(isVerbLikeLearningSetWord).length;
  const nounCount = words.filter(isNounLikeLearningSetWord).length;
  if (requested === 'verbs') {
    if (verbCount > 0) return 'verb_group';
    if (nounCount > 0) return 'vocab';
    return 'verb_group';
  }
  if (requested === 'vocab') {
    if (verbCount > 0 && verbCount === words.length) return 'verb_group';
    if (verbCount > 0) return 'mixed';
    return 'vocab';
  }
  if (requested === 'mixed') return 'mixed';
  // requested grammar without grammar content is refused upstream; if it
  // ever reaches here, fall back to the content shape.
  if (verbCount > 0 && verbCount === words.length) return 'verb_group';
  if (verbCount > 0) return 'mixed';
  return 'vocab';
}

/**
 * Gap 5 helper: how many of these words are KNOWN to be at/below A2?
 * The app keeps no per-word CEFR table — its level data IS the sets
 * themselves (each set is labelled A1/A2). A headword that appears in any
 * live A1/A2 set is known-good; anything else is unverified (not proven
 * above A2, so it warns, never rejects).
 */
export function countKnownCurriculumWords(
  words: LearningSetWordShape[],
  sets: Array<{ level?: string; items?: Array<{ german?: string }> }>,
): { known: number; total: number; unknownWords: string[] } {
  const known = new Set<string>();
  for (const s of sets || []) {
    if (s.level !== 'A1' && s.level !== 'A2') continue;
    for (const it of s.items || []) {
      if (typeof it?.german !== 'string') continue;
      const head = wordHeadword(it.german).toLowerCase();
      if (head) known.add(head);
    }
  }
  const unknownWords: string[] = [];
  let knownCount = 0;
  for (const w of words) {
    const head = typeof w.de === 'string' ? wordHeadword(w.de).toLowerCase() : '';
    if (head && known.has(head)) knownCount++;
    else if (head) unknownWords.push(head);
  }
  return { known: knownCount, total: words.length, unknownWords };
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** MCP8: "HH:MM" 24-hour clock (00:00–23:59), as the app's time inputs emit. */
export function isValidTimeStr(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/**
 * Review13 #9: a meeting link the teacher is asked to approve must be a
 * real https URL on the platform's own host — never arbitrary text
 * (phishing link planted in a group, sent to parents as "the lesson
 * link"). Empty string = clear the link, always allowed.
 */
export function isValidMeetingLink(value: unknown, kind: 'zoom' | 'meet' | 'https'): boolean {
  if (typeof value !== 'string') return false;
  const raw = value.trim();
  if (!raw) return true;
  if (raw.length > 500) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  // Team38: a meeting/recording link must be a public named host on the
  // standard https port — never an IP literal, localhost/*.local, or a
  // non-standard port (SSRF/phishing-shaped links planted for parents).
  if (url.port && url.port !== '443') return false;
  const host = url.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) ||
    host.includes(':') // IPv6 literal
  ) {
    return false;
  }
  if (kind === 'zoom') {
    return host === 'zoom.us' || host.endsWith('.zoom.us') || host === 'zoom.com' || host.endsWith('.zoom.com');
  }
  if (kind === 'meet') return host === 'meet.google.com';
  return host.includes('.');
}

/** Review13 #15: no single payload string / whole payload may be huge. */
export const TEACHER_COMMAND_MAX_STRING_CHARS = 10000;
export const TEACHER_COMMAND_MAX_PAYLOAD_CHARS = 100000;

function payloadWithinSizeCaps(payload: unknown): boolean {
  let total = 0;
  // Team38: object KEYS count toward the caps too (a 100KB key used to
  // pass), and nesting depth is bounded so a pathological doc cannot
  // make the card/executor walk an arbitrarily deep tree.
  const stack: Array<{ v: unknown; depth: number }> = [{ v: payload, depth: 0 }];
  let nodes = 0;
  while (stack.length > 0) {
    const { v, depth } = stack.pop() as { v: unknown; depth: number };
    if (++nodes > 5000 || depth > 20) return false;
    if (typeof v === 'string') {
      if (v.length > TEACHER_COMMAND_MAX_STRING_CHARS) return false;
      total += v.length;
      if (total > TEACHER_COMMAND_MAX_PAYLOAD_CHARS) return false;
    } else if (Array.isArray(v)) {
      if (v.length > 500) return false;
      for (const item of v) stack.push({ v: item, depth: depth + 1 });
    } else if (v && typeof v === 'object') {
      for (const [key, val] of Object.entries(v as Record<string, unknown>)) {
        if (key.length > TEACHER_COMMAND_MAX_STRING_CHARS) return false;
        total += key.length;
        if (total > TEACHER_COMMAND_MAX_PAYLOAD_CHARS) return false;
        stack.push({ v: val, depth: depth + 1 });
      }
    }
  }
  return true;
}

/** Team38: real YYYY-MM-DD calendar date (2026-02-30 is not a date). */
export function isValidTeacherCommandDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** The only createdBy values the MCP server ever stamps (client ids). */
export const TEACHER_COMMAND_CREATED_BY = ['muse', 'gemini', 'instinct'] as const;

export function validateTeacherCommand(doc: unknown): TeacherCommandValidation {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return { ok: false, reason: 'invalid_document' };
  }
  const d = doc as Record<string, unknown>;
  if (!isNonEmptyString(d.id)) return { ok: false, reason: 'missing_id' };
  if (!isTeacherCommandType(d.type)) return { ok: false, reason: 'unknown_type' };
  if (!isNonEmptyString(d.ownerUid)) return { ok: false, reason: 'missing_owner' };
  if (!isNonEmptyString(d.createdBy)) return { ok: false, reason: 'missing_created_by' };
  // Team38: createdBy is stamped by the MCP server from the matched
  // client token — anything else is a planted/spoofed source and must
  // never reach the confirmation card as if a known assistant sent it.
  if (!(TEACHER_COMMAND_CREATED_BY as readonly string[]).includes(d.createdBy)) {
    return { ok: false, reason: 'unknown_created_by' };
  }
  if (d.status !== 'pending') return { ok: false, reason: 'not_pending' };
  if (!d.payload || typeof d.payload !== 'object' || Array.isArray(d.payload)) {
    return { ok: false, reason: 'invalid_payload' };
  }
  const createdMs = Date.parse(String(d.createdAt ?? ''));
  const expiresMs = Date.parse(String(d.expiresAt ?? ''));
  if (!Number.isFinite(createdMs) || !Number.isFinite(expiresMs)) {
    return { ok: false, reason: 'invalid_dates' };
  }
  if (expiresMs <= Date.now()) return { ok: false, reason: 'expired' };
  // Team38: enforce the 24h TTL window itself, not only "not yet
  // expired" — a doc expiring years out (or created in the future)
  // would otherwise stay confirmable indefinitely. 5-minute skew
  // covers device/server clock drift; the server stamps exactly
  // createdAt + TEACHER_COMMAND_TTL_MS.
  const SKEW_MS = 5 * 60 * 1000;
  if (createdMs > Date.now() + SKEW_MS) return { ok: false, reason: 'created_in_future' };
  if (expiresMs - createdMs > TEACHER_COMMAND_TTL_MS + SKEW_MS) {
    return { ok: false, reason: 'ttl_too_long' };
  }
  if (expiresMs <= createdMs) return { ok: false, reason: 'invalid_dates' };
  // Review13 #15: a 100KB note must never reach the confirm card.
  if (!payloadWithinSizeCaps(d.payload)) return { ok: false, reason: 'payload_too_large' };

  const p = d.payload as Record<string, unknown>;
  const missing = (field: string): TeacherCommandValidation => ({ ok: false, reason: `missing_field:${field}` });
  const needStr = (field: string): TeacherCommandValidation | null =>
    isNonEmptyString(p[field]) ? null : missing(field);
  // Team38: an optional field present with the wrong type used to pass
  // validation, stay hidden on the card (typeof-string display guards),
  // and still act in the executor (e.g. update_set_word sentence:123
  // silently DELETED the sentence). Present-but-not-a-string now fails.
  const optStr = (field: string): TeacherCommandValidation | null =>
    p[field] === undefined || typeof p[field] === 'string' ? null : missing(field);
  const needDate = (field: string): TeacherCommandValidation | null =>
    isValidTeacherCommandDate(p[field]) ? null : missing(field);

  switch (d.type as TeacherCommandType) {
    case 'promote_students': {
      if (
        p.exceptStudentIds !== undefined &&
        (!Array.isArray(p.exceptStudentIds) ||
          p.exceptStudentIds.length > 500 ||
          !p.exceptStudentIds.every((id) => isNonEmptyString(id)))
      ) {
        return { ok: false, reason: 'missing_field:exceptStudentIds' };
      }
      return { ok: true };
    }
    case 'change_group_time': {
      return (
        needStr('groupId') ??
        (typeof p.weekday !== 'number' || !Number.isInteger(p.weekday) || p.weekday < 0 || p.weekday > 6
          ? missing('weekday')
          : null) ??
        (isValidTimeStr(p.time) ? null : missing('time')) ??
        { ok: true }
      );
    }
    case 'record_payment': {
      const badStudent = needStr('studentId');
      if (badStudent) return badStudent;
      if (typeof p.amount !== 'number' || !Number.isFinite(p.amount)) return missing('amount');
      // Standing rule: a 0-amount lesson can NEVER be marked paid.
      if (p.amount <= 0) return { ok: false, reason: 'zero_amount_never_paid' };
      return optStr('method') ?? optStr('notes') ?? { ok: true };
    }
    case 'create_homework': {
      const bad = needStr('setId') ?? optStr('groupId') ?? optStr('title') ?? optStr('dueDate');
      if (bad) return bad;
      if (
        p.studentIds !== undefined &&
        (!Array.isArray(p.studentIds) ||
          p.studentIds.length > 200 ||
          !p.studentIds.every((id) => isNonEmptyString(id)))
      ) {
        return missing('studentIds');
      }
      return { ok: true };
    }
    case 'reschedule_lesson': {
      const bad = needStr('lessonId') ?? needDate('newDate');
      if (bad) return bad;
      // MCP8 (G5 date-only note): newTime is optional — when present it
      // must be a valid HH:MM time; the executor keeps the lesson's
      // current time when it is absent.
      if (p.newTime !== undefined && !isValidTimeStr(p.newTime)) {
        return { ok: false, reason: 'missing_field:newTime' };
      }
      return { ok: true };
    }
    case 'cancel_lesson':
      return needStr('lessonId') ?? optStr('notes') ?? { ok: true };
    case 'add_student': {
      // MCP8 A1/A2: groupId + certificateName are required — the app
      // refuses groupless students and blocks saving without a
      // certificate name, so the validator must too.
      const bad =
        needStr('name') ??
        needStr('grade') ??
        needStr('groupId') ??
        needStr('certificateName') ??
        needStr('parentPhone');
      if (bad) return bad;
      if (p.gender !== undefined && p.gender !== 'male' && p.gender !== 'female') {
        return missing('gender');
      }
      const badOpt = optStr('phone') ?? optStr('parentName') ?? optStr('notes');
      if (badOpt) return badOpt;
      // Round-28: dirty-but-real recurrence (' Biweekly_B ')
      // validates — the executor normalizes it; garbage refuses.
      if (
        p.scheduleRecurrence !== undefined &&
        !['weekly', 'biweekly_a', 'biweekly_b'].includes(
          typeof p.scheduleRecurrence === 'string'
            ? p.scheduleRecurrence.trim().toLowerCase() : '')
      ) {
        return missing('scheduleRecurrence');
      }
      return { ok: true };
    }
    case 'prepare_parent_reports':
      return (
        optStr('groupId') ??
        (p.date !== undefined && !isValidTeacherCommandDate(p.date) ? missing('date') : null) ??
        { ok: true }
      );
    case 'generate_certificate': {
      const bad = needStr('studentId');
      if (bad) return bad;
      // MCP8 (G2-D): language is optional (default 'de'); when present it
      // must be one of de/en/ar. certificateName is optional; when
      // present it must be a non-empty Latin name — the executor refuses
      // de/en certificates without one.
      if (p.language !== undefined && p.language !== 'de' && p.language !== 'en' && p.language !== 'ar') {
        return { ok: false, reason: 'missing_field:language' };
      }
      if (p.certificateName !== undefined && !isNonEmptyString(p.certificateName)) {
        return { ok: false, reason: 'missing_field:certificateName' };
      }
      return { ok: true };
    }
    case 'move_student_to_group':
      return needStr('studentId') ?? needStr('toGroupId') ?? { ok: true };
    case 'extend_homework_deadline':
      return needStr('assignmentId') ?? needDate('newDueDate') ?? { ok: true };
    case 'regenerate_portal_link':
      return needStr('studentId') ?? { ok: true };
    case 'send_payment_reminder':
      return needStr('studentId') ?? { ok: true };
    case 'block_date':
      return needDate('date') ?? optStr('reason') ?? { ok: true };
    case 'create_learning_set': {
      // Gap 1 (audit §17): school grades are valid levels — the executor
      // maps them to level A1 + grade (same rule as create_set, push 22).
      // Only A1/A2 + school grades pass; B1+ is refused with its own
      // reason (not a silent "pending" that later fails on-device).
      const titleBad = needStr('title');
      if (titleBad) return titleBad;
      if ((p.title as string).trim().length > 300) return { ok: false, reason: 'title_too_long' };
      if (!(CREATE_LEARNING_SET_TYPES as readonly string[]).includes(String(p.type))) {
        return missing('type');
      }
      // R39: fullwidth/Arabic-digit level ('ａ２'/'A٢') refused a valid
      // set; 'ｂ１' missed the above-A2 reason. Canonicalise first.
      const levelStr = typeof p.level === 'string'
        ? p.level.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
            .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
            .trim() : '';
      const cefr = levelStr.toUpperCase();
      if (cefr === 'A1' || cefr === 'A2'
        || LEARNING_SET_SCHOOL_GRADES.some((g) => g.toLowerCase() === levelStr.toLowerCase())) {
        // allowed
      } else if (cefr === 'B1' || cefr === 'B2' || cefr === 'C1' || cefr === 'C2') {
        return { ok: false, reason: 'level_above_a2' };
      } else {
        return missing('level');
      }
      if (!Array.isArray(p.words) || p.words.length < 1 || p.words.length > 200) {
        return { ok: false, reason: 'missing_field:words' };
      }
      for (const w of p.words as unknown[]) {
        if (!w || typeof w !== 'object' || Array.isArray(w) || !isNonEmptyString((w as Record<string, unknown>).de)) {
          return { ok: false, reason: 'missing_field:words.de' };
        }
        const wr = w as Record<string, unknown>;
        for (const f of ['ar', 'article', 'verbId'] as const) {
          if (wr[f] !== undefined && typeof wr[f] !== 'string') {
            return { ok: false, reason: `missing_field:words.${f}` };
          }
        }
        const wt = typeof wr.wordType === 'string'
          ? wr.wordType.normalize('NFKC').trim().toLowerCase() : wr.wordType;
        if (wr.wordType !== undefined && wt !== 'noun' && wt !== 'verb'
          && wt !== 'اسم' && wt !== 'فعل') { // R39 variant wordType refused
          return { ok: false, reason: 'missing_field:words.wordType' };
        }
        if (wr.conjugation !== undefined) {
          if (!wr.conjugation || typeof wr.conjugation !== 'object' || Array.isArray(wr.conjugation)) {
            return { ok: false, reason: 'missing_field:words.conjugation' };
          }
          if (!Object.values(wr.conjugation as Record<string, unknown>).every((v) => typeof v === 'string')) {
            return { ok: false, reason: 'missing_field:words.conjugation' };
          }
        }
      }
      if (optStr('series') || optStr('edition') || optStr('grade')) {
        return missing('series');
      }
      if (p.grammar !== undefined) {
        if (!p.grammar || typeof p.grammar !== 'object' || Array.isArray(p.grammar)) {
          return missing('grammar');
        }
        const g = p.grammar as Record<string, unknown>;
        if (g.explanation !== undefined && typeof g.explanation !== 'string') {
          return missing('grammar.explanation');
        }
        if (g.exercises !== undefined) {
          if (!Array.isArray(g.exercises) || g.exercises.length > 100) return missing('grammar.exercises');
          for (const ex of g.exercises as unknown[]) {
            if (!ex || typeof ex !== 'object' || Array.isArray(ex)) return missing('grammar.exercises');
            const er = ex as Record<string, unknown>;
            if (!isNonEmptyString(er.question) || !isNonEmptyString(er.correctAnswer)) {
              return missing('grammar.exercises');
            }
            if (
              er.options !== undefined &&
              (!Array.isArray(er.options) || !er.options.every((o) => typeof o === 'string'))
            ) {
              return missing('grammar.exercises.options');
            }
          }
        }
      }
      return { ok: true };
    }
    case 'create_set':
      // grade is a non-empty string here; the executor validates grade values.
      return needStr('name') ?? needStr('grade') ?? needStr('lesson') ?? { ok: true };
    case 'update_set': {
      const badId = needStr('setId');
      if (badId) return badId;
      const fields = ['name', 'grade', 'lesson'] as const;
      if (!fields.some((f) => p[f] !== undefined)) return { ok: false, reason: 'missing_field:updates' };
      for (const f of fields) {
        if (p[f] !== undefined && !isNonEmptyString(p[f])) return missing(f);
      }
      return { ok: true };
    }
    case 'add_set_words': {
      const badId = needStr('setId');
      if (badId) return badId;
      if (!Array.isArray(p.words) || p.words.length < 1 || p.words.length > 200) {
        return { ok: false, reason: 'missing_field:words' };
      }
      for (const w of p.words as unknown[]) {
        if (!w || typeof w !== 'object' || Array.isArray(w) || !isNonEmptyString((w as Record<string, unknown>).german)) {
          return { ok: false, reason: 'missing_field:words.german' };
        }
        const wr = w as Record<string, unknown>;
        for (const f of ['arabic', 'article', 'sentence', 'emoji'] as const) {
          if (wr[f] !== undefined && typeof wr[f] !== 'string') {
            return { ok: false, reason: `missing_field:words.${f}` };
          }
        }
      }
      return { ok: true };
    }
    case 'update_set_word': {
      const bad = needStr('setId') ?? needStr('wordId');
      if (bad) return bad;
      const fields = ['german', 'arabic', 'article', 'sentence', 'emoji'] as const;
      if (!fields.some((f) => p[f] !== undefined)) return { ok: false, reason: 'missing_field:updates' };
      if (p.german !== undefined && !isNonEmptyString(p.german)) return missing('german');
      const badOpt =
        optStr('arabic') ?? optStr('article') ?? optStr('sentence') ?? optStr('emoji');
      if (badOpt) return badOpt;
      if (typeof p.article === 'string' && p.article.trim()) {
        const a = p.article.trim().toLowerCase();
        if (a !== 'der' && a !== 'die' && a !== 'das') return missing('article');
      }
      return { ok: true };
    }
    case 'delete_set_word':
      return needStr('setId') ?? needStr('wordId') ?? { ok: true };
    case 'update_payment_record': {
      const badId = needStr('recordId');
      if (badId) return badId;
      const hasAmount = p.amount !== undefined;
      const hasDate = p.paidDate !== undefined;
      if (!hasAmount && !hasDate) return { ok: false, reason: 'missing_field:amount_or_paidDate' };
      if (hasAmount && (typeof p.amount !== 'number' || !Number.isFinite(p.amount) || p.amount < 0)) {
        return { ok: false, reason: 'missing_field:amount' };
      }
      if (hasDate && (!isValidTeacherCommandDate(p.paidDate))) {
        return { ok: false, reason: 'missing_field:paidDate' };
      }
      return { ok: true };
    }
    case 'delete_payment_record':
      return needStr('recordId') ?? { ok: true };
    case 'update_student': {
      const badId = needStr('studentId');
      if (badId) return badId;
      const fields = ['name', 'parentPhone', 'packagePrice', 'paymentPlan', 'bundleSize', 'notes'];
      if (!fields.some((f) => p[f] !== undefined)) {
        return { ok: false, reason: 'missing_field:updates' };
      }
      if (p.name !== undefined && !isNonEmptyString(p.name)) return missing('name');
      if (p.parentPhone !== undefined && !isNonEmptyString(p.parentPhone)) return missing('parentPhone');
      if (p.packagePrice !== undefined && (typeof p.packagePrice !== 'number' || !Number.isFinite(p.packagePrice) || p.packagePrice < 0)) {
        return missing('packagePrice');
      }
      if (
        p.paymentPlan !== undefined &&
        !['per_lesson', '4_lessons', '8_lessons', '12_lessons', 'custom_bundle'].includes(String(p.paymentPlan))
      ) {
        return missing('paymentPlan');
      }
      if (p.bundleSize !== undefined && (typeof p.bundleSize !== 'number' || !Number.isInteger(p.bundleSize) || p.bundleSize < 1)) {
        return missing('bundleSize');
      }
      if (p.notes !== undefined && typeof p.notes !== 'string') return missing('notes');
      return { ok: true };
    }
    case 'cancel_pending_command': {
      const badTarget = needStr('targetCommandId');
      if (badTarget) return badTarget;
      if (p.targetCommandId === d.id) return { ok: false, reason: 'self_cancel' };
      return { ok: true };
    }
    case 'complete_lesson': {
      const badId = needStr('lessonId');
      if (badId) return badId;
      // Attendance is the point of the command: a non-empty map,
      // every value present/absent/late. Unlisted lesson students
      // default to present (the app's own behaviour).
      if (!p.attendance || typeof p.attendance !== 'object' || Array.isArray(p.attendance)) {
        return missing('attendance');
      }
      const entries = Object.entries(p.attendance as Record<string, unknown>);
      if (entries.length < 1) return missing('attendance');
      for (const [, v] of entries) {
        if (v !== 'present' && v !== 'absent' && v !== 'late') return missing('attendance');
      }
      if (p.performance !== undefined) {
        if (typeof p.performance !== 'object' || p.performance === null || Array.isArray(p.performance)) {
          return missing('performance');
        }
        const levels = ['needs_support', 'developing', 'good', 'very_good', 'excellent'];
        for (const [, v] of Object.entries(p.performance as Record<string, unknown>)) {
          if (!v || typeof v !== 'object' || Array.isArray(v)) return missing('performance');
          const level = (v as Record<string, unknown>).level;
          if (level !== undefined && !levels.includes(String(level))) return missing('performance.level');
        }
      }
      for (const f of ['taught', 'homework', 'recordingLink'] as const) {
        if (p[f] !== undefined && typeof p[f] !== 'string') return missing(f);
      }
      if (p.recordingLink !== undefined && !isValidMeetingLink(p.recordingLink, 'https')) {
        return { ok: false, reason: 'invalid_link:recordingLink' };
      }
      return { ok: true };
    }
    case 'publish_portal_snapshot': {
      // Exactly one scope: one student, or all students with a link.
      const hasStudent = isNonEmptyString(p.studentId);
      const all = p.all === true;
      if (hasStudent === all) return { ok: false, reason: 'missing_field:studentId_or_all' };
      return { ok: true };
    }
    case 'add_lesson': {
      const bad = needStr('groupId') ?? needStr('date') ?? needStr('time');
      if (bad) return bad;
      if (!isValidTeacherCommandDate(p.date)) return missing('date');
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(p.time))) return missing('time');
      if (p.durationMinutes !== undefined) {
        if (typeof p.durationMinutes !== 'number' || !Number.isInteger(p.durationMinutes) || p.durationMinutes < 15 || p.durationMinutes > 240) {
          return missing('durationMinutes');
        }
      }
      // Round-26: ' Offline '/'ONLINE' from an MCP client was rejected
      // by exact match — case/space-insensitive, executor normalises.
      if (p.type !== undefined && !['online', 'offline'].includes(String(p.type).trim().toLowerCase())) return missing('type');
      if (p.studentId !== undefined && !isNonEmptyString(p.studentId)) return missing('studentId');
      if (p.title !== undefined && typeof p.title !== 'string') return missing('title');
      return { ok: true };
    }
    case 'delete_lesson':
      return needStr('lessonId') ?? { ok: true };
    case 'set_lesson_session_number': {
      const badId = needStr('lessonId');
      if (badId) return badId;
      if (
        typeof p.sessionNumber !== 'number' ||
        !Number.isInteger(p.sessionNumber) ||
        p.sessionNumber < 1 ||
        p.sessionNumber > 52
      ) {
        return missing('sessionNumber');
      }
      return { ok: true };
    }
    case 'edit_group': {
      const badId = needStr('groupId');
      if (badId) return badId;
      const fields = ['name', 'sessionCount', 'monthlyPackagePrice', 'pricePerSession', 'lessonDurationMinutes', 'zoomLink', 'meetLink'] as const;
      if (!fields.some((f) => p[f] !== undefined)) return { ok: false, reason: 'missing_field:updates' };
      if (p.name !== undefined && !isNonEmptyString(p.name)) return missing('name');
      if (p.sessionCount !== undefined) {
        if (typeof p.sessionCount !== 'number' || !Number.isInteger(p.sessionCount) || p.sessionCount < 1 || p.sessionCount > 52) {
          return missing('sessionCount');
        }
      }
      for (const f of ['monthlyPackagePrice', 'pricePerSession'] as const) {
        if (p[f] !== undefined && (typeof p[f] !== 'number' || !Number.isFinite(p[f]) || p[f] < 0)) {
          return missing(f);
        }
      }
      if (p.lessonDurationMinutes !== undefined) {
        if (typeof p.lessonDurationMinutes !== 'number' || !Number.isInteger(p.lessonDurationMinutes) || p.lessonDurationMinutes < 15 || p.lessonDurationMinutes > 240) {
          return missing('lessonDurationMinutes');
        }
      }
      if (p.zoomLink !== undefined && !isValidMeetingLink(p.zoomLink, 'zoom')) {
        return { ok: false, reason: 'invalid_link:zoomLink' };
      }
      if (p.meetLink !== undefined && !isValidMeetingLink(p.meetLink, 'meet')) {
        return { ok: false, reason: 'invalid_link:meetLink' };
      }
      return { ok: true };
    }
  }
}

export interface CreateLearningSetSummary {
  title: string;
  type: string;
  level: string;
  wordCount: number;
  /** German headwords of the first 5 words (article-prefixed when present). Kept for compat; the card no longer shows it as the content preview. */
  firstWords: string[];
  /** Gap 5 — coverage counts so the card shows the whole set, not a sample. */
  articleCount: number;
  verbLikeCount: number;
  withArabicCount: number;
  /** Kind derived from the content (may differ from the requested type). */
  derivedType: DerivedLearningSetKind;
  series?: string;
  edition?: string;
}

/**
 * Confirmation-card summary for a create_learning_set payload: name, type,
 * level, word count and coverage counts (nouns with articles, verb-like
 * words, words with an Arabic gloss) plus the content-derived kind.
 * Returns null for a payload that is not a create_learning_set shape at all.
 */
export function getCreateLearningSetSummary(payload: unknown): CreateLearningSetSummary | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const p = payload as Record<string, unknown>;
  if (!isNonEmptyString(p.title) || !Array.isArray(p.words)) return null;
  const words = p.words as CreateLearningSetWord[];
  const firstWords = words.slice(0, 5).map((w) => {
    const de = typeof w?.de === 'string' ? w.de.trim() : '';
    const article = typeof w?.article === 'string' ? w.article.trim() : '';
    return article ? `${article} ${de}` : de;
  });
  const requested =
    p.type === 'vocab' || p.type === 'verbs' || p.type === 'grammar' || p.type === 'mixed'
      ? p.type
      : 'vocab';
  const articleCount = words.filter((w) => isNounLikeLearningSetWord(w)).length;
  const verbLikeCount = words.filter((w) => isVerbLikeLearningSetWord(w)).length;
  const withArabicCount = words.filter((w) => typeof w?.ar === 'string' && w.ar.trim()).length;
  const series = typeof p.series === 'string' && p.series.trim() ? p.series.trim() : undefined;
  const edition = typeof p.edition === 'string' && p.edition.trim() ? p.edition.trim() : undefined;
  return {
    title: p.title as string,
    type: typeof p.type === 'string' ? p.type : '',
    level: typeof p.level === 'string' ? p.level : '',
    wordCount: words.length,
    firstWords,
    articleCount,
    verbLikeCount,
    withArabicCount,
    derivedType: deriveLearningSetKind(requested, words, hasLearningSetGrammarContent(p.grammar)),
    ...(series ? { series } : {}),
    ...(edition ? { edition } : {}),
  };
}

export type TeacherCommandStatus = 'pending' | 'claimed' | 'applied' | 'rejected' | 'failed';

export interface TeacherCommandResult {
  ok: boolean;
  message: string;
}

/**
 * One command document in `teacher_commands`.
 * Written ONLY by the MCP server via the Firebase Admin SDK (Firestore rules
 * deny all client writes). Read ONLY by the owning teacher (ownerUid).
 */
export interface TeacherCommandDoc {
  id: string;
  type: TeacherCommandType;
  /** Validated per-type payload (see TeacherCommandPayloads). */
  payload: Record<string, unknown>;
  status: TeacherCommandStatus;
  createdAt: string;
  expiresAt: string;
  createdBy: string;
  ownerUid: string;
  /**
   * N9-C2: idempotency key for the queued command. A retried tool call
   * (same type + payload within the same 10-minute bucket, or the same
   * client-supplied key) reuses the first command doc instead of
   * queueing a second pending card. Derived by the MCP server; the
   * doc id is `cmd_<sha256(key)>`, created atomically.
   */
  idempotencyKey?: string;
  result?: TeacherCommandResult;
}

export interface CreateLearningSetWord {
  de: string;
  ar?: string;
  article?: string;
  /** Explicit verb marker — the app's own derivation reads wordType / verbId / conjugation. */
  wordType?: 'noun' | 'verb';
  verbId?: string;
  conjugation?: Partial<VerbConjugationForms>;
}

/** Grammar content for a create_learning_set payload (Gap 4). The app's own
 * grammar-set rule (LernstudioSetEditorModal handleSave) requires at least
 * one explanation, rule, example or exercise — here: an explanation and/or
 * at least one exercise with a question + correct answer. */
export interface CreateLearningSetGrammarInput {
  explanation?: string;
  exercises?: Array<{ question: string; correctAnswer: string; options?: string[] }>;
}

/**
 * One word carried by an add_set_words payload. Field names mirror the
 * server worker's zod schema exactly (german, not de).
 */
export interface SetWordInput {
  german: string;
  arabic?: string;
  article?: string;
  sentence?: string;
  emoji?: string;
}

/** One word of a set resolved from the device, for the set summary. */
export interface ResolvedSetWord {
  id: string;
  german: string;
  article?: string;
}

/** A set resolved from the device's own sets, for the set summary. */
export interface ResolvedSet {
  title: string;
  wordCount: number;
  /** Words of the set, in order — the summary takes the first word and the word a word-level command touches from here. */
  words?: ResolvedSetWord[];
}

/** Look a set up on this device by id. Returns undefined when the set is not on the device. */
export type SetResolver = (setId: string) => ResolvedSet | undefined;

export interface SetCommandSummary {
  /** Set title (resolved), the new name (create_set), or the raw setId when the set is not on this device. */
  setName: string;
  /** Word count to show: 0 for create_set; the resulting size for add_set_words; the current size otherwise; null when the set could not be resolved. */
  wordCount: number | null;
  /** First word to show (article-prefixed when known): first word of the set — or, for add_set_words, the first added word. */
  firstWord?: string;
  /** True when the set was found on this device (always true for create_set, whose name comes from the payload). */
  resolved: boolean;
  /** add_set_words only: how many words the command adds. */
  addedCount?: number;
  /** update_set only: the new values present in the payload. */
  updates?: { name?: string; grade?: string; lesson?: string };
  /** update_set_word / delete_set_word: the word the command touches (article-prefixed when known). */
  word?: string;
}

/** 'der Hund' from german 'Hund' + article 'der'. The german text itself sometimes already carries the article ('die Katze') — never double it. */
function articlePrefixedWord(german: string, article?: string): string {
  const de = german.trim();
  const art = typeof article === 'string' ? article.trim() : '';
  if (!art || de.toLowerCase().startsWith(`${art.toLowerCase()} `)) return de;
  return `${art} ${de}`;
}

function firstWordOfSet(set: ResolvedSet | undefined): string | undefined {
  const first = set?.words?.[0];
  if (!first || !isNonEmptyString(first.german)) return undefined;
  return articlePrefixedWord(first.german, first.article);
}

function storedWord(set: ResolvedSet | undefined, wordId: string): string | undefined {
  const found = set?.words?.find((w) => w.id === wordId);
  if (!found || !isNonEmptyString(found.german)) return undefined;
  return articlePrefixedWord(found.german, found.article);
}

/**
 * Confirmation-card summary for the 5 set commands — ONE function (not one
 * per type), because the modal builds a single set resolver from the ctx it
 * already receives and calls this once per card. Every write shows the set
 * name, the word count and the first word:
 * - create_set → the new name, 0 words, no first word yet (no setId to resolve).
 * - update_set → resolved set name, current word count, first word of the set.
 * - add_set_words → resolved set name, words being added (addedCount), the
 *   resulting count when the set resolves, first added word.
 * - update_set_word → resolved set name, current word count, first word of
 *   the set, plus the word being changed (the new german when the payload
 *   carries one, else the stored word it touches).
 * - delete_set_word → resolved set name, current word count, first word of
 *   the set, plus the word being deleted (from the device's set).
 * A set that is not on this device degrades honestly: the name falls back
 * to the raw setId, wordCount is null and resolved is false — the count is
 * never guessed. Returns null for a payload that is not the right shape
 * (like getCreateLearningSetSummary does) or a type outside the 5.
 */
export function getSetCommandSummary(
  type: TeacherCommandType,
  payload: unknown,
  resolveSet?: SetResolver,
): SetCommandSummary | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const p = payload as Record<string, unknown>;
  switch (type) {
    case 'create_set': {
      if (!isNonEmptyString(p.name)) return null;
      return { setName: p.name, wordCount: 0, resolved: true };
    }
    case 'update_set': {
      if (!isNonEmptyString(p.setId)) return null;
      const set = resolveSet?.(p.setId);
      const updates: { name?: string; grade?: string; lesson?: string } = {};
      if (typeof p.name === 'string') updates.name = p.name;
      if (typeof p.grade === 'string') updates.grade = p.grade;
      if (typeof p.lesson === 'string') updates.lesson = p.lesson;
      return {
        setName: set?.title ?? p.setId,
        wordCount: set ? set.wordCount : null,
        firstWord: firstWordOfSet(set),
        resolved: Boolean(set),
        ...(Object.keys(updates).length > 0 ? { updates } : {}),
      };
    }
    case 'add_set_words': {
      if (!isNonEmptyString(p.setId)) return null;
      if (!Array.isArray(p.words) || p.words.length < 1) return null;
      const first = p.words[0] as Record<string, unknown> | null;
      if (!first || typeof first !== 'object' || !isNonEmptyString(first.german)) return null;
      const set = resolveSet?.(p.setId);
      return {
        setName: set?.title ?? p.setId,
        // Resulting size when the set is on the device; unknown otherwise (never guess).
        wordCount: set ? set.wordCount + p.words.length : null,
        firstWord: articlePrefixedWord(first.german, typeof first.article === 'string' ? first.article : undefined),
        resolved: Boolean(set),
        addedCount: p.words.length,
      };
    }
    case 'update_set_word': {
      if (!isNonEmptyString(p.setId) || !isNonEmptyString(p.wordId)) return null;
      const set = resolveSet?.(p.setId);
      // The new german (payload) when the command carries one, else the stored word it touches.
      const word = isNonEmptyString(p.german)
        ? articlePrefixedWord(p.german, typeof p.article === 'string' ? p.article : undefined)
        : storedWord(set, p.wordId);
      return {
        setName: set?.title ?? p.setId,
        wordCount: set ? set.wordCount : null,
        firstWord: firstWordOfSet(set),
        resolved: Boolean(set),
        ...(word ? { word } : {}),
      };
    }
    case 'delete_set_word': {
      if (!isNonEmptyString(p.setId) || !isNonEmptyString(p.wordId)) return null;
      const set = resolveSet?.(p.setId);
      const word = storedWord(set, p.wordId);
      return {
        setName: set?.title ?? p.setId,
        wordCount: set ? set.wordCount : null,
        firstWord: firstWordOfSet(set),
        resolved: Boolean(set),
        ...(word ? { word } : {}),
      };
    }
    default:
      return null;
  }
}

export interface TeacherCommandPayloads {
  promote_students: { exceptStudentIds?: string[] };
  change_group_time: { groupId: string; weekday: number; time: string };
  record_payment: { studentId: string; amount: number; method?: string; notes?: string };
  create_homework: { groupId?: string; studentIds?: string[]; setId: string; dueDate?: string; title?: string; inApp?: boolean };
  reschedule_lesson: { lessonId: string; newDate: string; newTime?: string };
  cancel_lesson: { lessonId: string; notes?: string };
  add_student: {
    name: string;
    grade: GradeLevel;
    /** Required (MCP8 A1): the app refuses groupless students. */
    groupId: string;
    /** Required (MCP8 A2): the app blocks saving without the certificate (English) name. */
    certificateName: string;
    parentPhone: string;
    phone?: string;
    parentName?: string;
    gender?: 'male' | 'female';
    scheduleRecurrence?: ScheduleRecurrence;
    notes?: string;
  };
  prepare_parent_reports: { groupId?: string; date?: string };
  /**
   * MCP8 (G2-D): certificateName is the Latin name printed on a de/en
   * certificate (falls back to the student's stored certificateName; a
   * de/en certificate without any Latin name is refused). language
   * defaults to 'de' (the app's default); 'ar' proceeds in Arabic.
   */
  generate_certificate: { studentId: string; certificateName?: string; language?: 'de' | 'en' | 'ar' };
  move_student_to_group: { studentId: string; toGroupId: string };
  extend_homework_deadline: { assignmentId: string; newDueDate: string };
  regenerate_portal_link: { studentId: string };
  send_payment_reminder: { studentId: string };
  block_date: { date: string; reason?: string };
  create_learning_set: {
    title: string;
    type: 'vocab' | 'verbs' | 'grammar' | 'mixed';
    level: GradeLevel;
    series?: string;
    edition?: string;
    grade?: GradeLevel;
    grammar?: CreateLearningSetGrammarInput;
    words: CreateLearningSetWord[];
  };
  /** Push 19: edit amount and/or date of one existing payment record. */
  update_payment_record: { recordId: string; amount?: number; paidDate?: string };
  /** Sets: create a new empty set (words are added with add_set_words). */
  create_set: { name: string; grade: GradeLevel; lesson: string };
  /** Sets: rename / re-grade / re-lesson one existing set. */
  update_set: { setId: string; name?: string; grade?: GradeLevel; lesson?: string };
  /** Sets: append words to one existing set. */
  add_set_words: { setId: string; words: SetWordInput[] };
  /** Sets: change one word of one existing set. */
  update_set_word: {
    setId: string;
    wordId: string;
    german?: string;
    arabic?: string;
    article?: string;
    sentence?: string;
    emoji?: string;
  };
  /** Sets: remove one word from one existing set. */
  delete_set_word: { setId: string; wordId: string };
  /** Push 19: soft-delete one payment record (its lessons become unpaid). */
  delete_payment_record: { recordId: string };
  /**
   * Push 19: edit student data. packagePrice maps to the student's
   * customBundlePrice (package price); paymentPlan is one of the app's
   * PaymentPlanType values; bundleSize is lessons per package.
   */
  update_student: {
    studentId: string;
    name?: string;
    parentPhone?: string;
    packagePrice?: number;
    paymentPlan?: 'per_lesson' | '4_lessons' | '8_lessons' | '12_lessons' | 'custom_bundle';
    bundleSize?: number;
    notes?: string;
  };
  /** Push 19: cancel a still-pending command before it is confirmed. */
  cancel_pending_command: { targetCommandId: string };
  /**
   * Coverage expansion 1 (audit gap 1): complete a lesson and save its
   * report through the app's own saveLessonReport. `attendance` is the
   * point of the command; lesson students not listed default to present
   * (the app's own behaviour). `performance` is per-student level only —
   * the richer per-student fields stay in the app.
   */
  complete_lesson: {
    lessonId: string;
    attendance: Record<string, AttendanceStatus>;
    taught?: string;
    homework?: string;
    recordingLink?: string;
    performance?: Record<string, { level?: PerformanceLevel }>;
  };
  /** Coverage expansion 2 (audit gap 2): republish one student's portal snapshot, or all students with a link. */
  publish_portal_snapshot: { studentId?: string; all?: boolean };
  /** Coverage expansion 3 (audit gap 3): add ONE extra lesson (repeatWeeks is always 1). */
  add_lesson: {
    groupId: string;
    date: string;
    time: string;
    durationMinutes?: number;
    type?: 'online' | 'offline';
    studentId?: string;
    title?: string;
  };
  /** Coverage expansion 4 (audit gap 5): soft-delete ONE lesson (undo in recently-deleted). */
  delete_lesson: { lessonId: string };
  /**
   * Coverage expansion 5 (audit gap 7): edit a group. sessionCount 1
   * flips the group to per-lesson (the app's own updateGroup rule);
   * schedule days/recurrence are NOT covered — they stay in the app
   * (change_group_time covers the time of one weekday).
   */
  /**
   * Anchor one lesson at a session number inside its cycle (the pencil
   * correction) — the tail resequences from it. Money never changes.
   */
  set_lesson_session_number: { lessonId: string; sessionNumber: number };
  edit_group: {
    groupId: string;
    name?: string;
    sessionCount?: number;
    monthlyPackagePrice?: number;
    pricePerSession?: number;
    lessonDurationMinutes?: number;
    zoomLink?: string;
    meetLink?: string;
  };
}

/**
 * What the app hands to the executors. Named actions use the exact
 * AppContext signatures (verified 2026-12-03). `app` is the whole AppContext
 * value as an escape hatch for operations whose entry point lives elsewhere
 * (homework, sets, certificates, dispatch queue) — executors prefer the
 * named fields and fall back to service imports, not to `app`, where a
 * service-level entry point exists.
 */
export interface TeacherCommandContext {
  students: Student[];
  groups: Group[];
  lessons: Lesson[];
  payments: PaymentRecord[];
  addStudent: (student: Omit<Student, 'id' | 'documents' | 'joinedDate'>, opts?: { silent?: boolean }) => Student;
  updateStudent: (id: string, updates: Partial<Student>) => void;
  moveStudent: (studentId: string, newGroupId: string) => boolean;
  addGroup: (group: Omit<Group, 'id'>, opts?: { silent?: boolean }) => Group;
  updateGroup: (id: string, updates: Partial<Group>) => void | Promise<void>;
  addLesson: (
    lesson: Omit<Lesson, 'id' | 'sessionNumber' | 'totalSessionsInPackage'> & { id?: string },
    repeatWeeks?: number,
    opts?: { silent?: boolean },
  ) => Lesson[];
  updateLesson: (id: string, updates: Partial<Lesson>, lessonSnapshot?: Lesson) => void | Promise<void | Lesson[]>;
  deleteLesson?: (id: string, lessonSnapshot?: Lesson) => void | Promise<void | Lesson[]>;
  cancelLesson: (lessonId: string, notes?: string) => void;
  deleteFutureGroupLessons: (groupId: string, fromDate: string, currentLessonId?: string, lessonSnapshot?: Lesson) => void | Promise<void | Lesson[]>;
  generateGroupScheduleLessons: (
    groupId: string,
    days: string[],
    time: string,
    numWeeks?: number,
    customDayTimes?: Record<string, string>,
    groupOverride?: Group,
  ) => void | Promise<void>;
  /** Authoritative lesson list (full storage, incl. deleted) for verification. Falls back to `lessons` when absent. */
  getFullLessonsSnapshot?: () => Lesson[];
  /** S8-23: earned certificates for portal snapshot publishing. */
  certificates?: CertificateRecord[];
  recordPayment: (
    paymentId: string,
    paidAmount: number,
    method: 'cash' | 'vodafone_cash' | 'bank_transfer' | 'instapay' | 'paypal',
    notes?: string,
    discountAmount?: number,
    advanceAmount?: number,
    refundAmount?: number,
    accountId?: string,
  ) => void;
  addPaymentRecord: (record: Omit<PaymentRecord, 'id'>) => void;
  markCyclePaymentPaid: (data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    amountDue: number;
    amountPaid: number;
    lessonDates: string[];
    lessonIds: string[];
    existingPaymentRecordId?: string;
    notes?: string;
    accountId?: string;
  }) => Promise<{ ok: boolean; error?: unknown }>;
  /**
   * Push 19: the app's own full-payments storage writer (AppContext
   * updateFullPaymentsStorage — dedupe + persist + P2P notify). The
   * payment-record executors (update/delete) reuse it instead of raw
   * array edits. Optional: executors fail honestly when it is absent.
   */
  updateFullPaymentsStorage?: (
    updater: (allPayments: PaymentRecord[]) => PaymentRecord[],
  ) => Promise<PaymentRecord[]>;
  /**
   * generate_certificate (G2-A): the app's own certificate saver
   * (AppContext addCertificate — the same record the modal saves before
   * exporting the PDF). The executor saves FIRST, then exports the PDF
   * from the saved record, exactly like CreateCertificateModal. Optional:
   * executors fail honestly when it is absent.
   */
  /**
   * set_lesson_session_number: AppContext's own cycle anchor (the pencil
   * correction path). Optional: executor fails honestly when absent.
   */
  setLessonSessionNumberAnchor?: (
    lesson: Partial<Lesson>,
    desiredSessionNumber: number,
    targetGroupOverride?: Partial<Group> | null,
  ) => void;
  addCertificate?: (
    cert: Omit<CertificateRecord, 'id' | 'createdAt'> & { id?: string },
  ) => CertificateRecord;
  /** Escape hatch: the whole AppContext value (typed as unknown here so this
   *  shared module never imports the context). */
  app: unknown;
}
