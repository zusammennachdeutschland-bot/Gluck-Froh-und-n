import type { VerbEntry } from './verbLibrary/verbTypes.js';

export type HomeworkContentSource = 'vocab' | 'verb' | 'mixed' | 'grammar' | 'course_lesson';

export type HomeworkQuestionType =
  | 'true_false'          // صح أم خطأ (Richtig / Falsch)
  | 'choice_2'            // الاختيار من 2 (Zwei Optionen)
  | 'choice_all'          // الاختيار من الكل (Alle Wörter)
  | 'syllables'           // النصين / تركيب المقاطع (Silben zusammensetzen)
  | 'missing_letter'      // الحرف الناقص (Fehlender Buchstabe)
  | 'missing_two_letters' // الحرفين المتتاليين (Buchstabenfolge)
  | 'full_word'           // الكلمة كلها (Wort vervollständigen)
  | 'verb_conjugation'    // تصريف الأفعال في المضارع (Verb Konjugieren)
  | 'verb_sentence'       // إكمال الجملة بالفعل المناسب (Verb im Satz)
  | 'grammar_exercise'    // تمارين القواعد المتنوعة (Grammatikübungen)
  // Legacy question types kept for backward compatibility with older assignments
  | 'mc_de_ar'            // اختيار من متعدد (ألماني ← عربي)
  | 'listen_choose'       // استمع للنطق واختر الكلمة (صوتي)
  | 'mc_ar_de'            // اختيار من متعدد (عربي ← ألماني)
  | 'article_quiz';       // اختيار الأداة (der / die / das)

export const DEFAULT_HOMEWORK_QUESTION_TYPES: HomeworkQuestionType[] = [
  'true_false',
  'choice_2',
  'choice_all',
  'syllables',
  'missing_letter',
  'missing_two_letters',
  'full_word'
];

export const VERB_HOMEWORK_QUESTION_TYPES: HomeworkQuestionType[] = [
  ...DEFAULT_HOMEWORK_QUESTION_TYPES,
  'verb_conjugation',
  'verb_sentence'
];

export const GRAMMAR_HOMEWORK_QUESTION_TYPES: HomeworkQuestionType[] = [
  'grammar_exercise'
];

export type HomeworkFlowMode =
  | 'teacher_then_quiz' // يبدأ بالمعلّم (نطق الكلمات والشرح) ثم الأسئلة المتدرجة ثم التقييم
  | 'quiz_only';        // يبدأ بالأسئلة مباشرة ثم التقييم

export type HomeworkBlooketMode =
  | 'gold_quest'    // (Legacy) صناديق الذهب
  | 'tower_energy'  // طاقة الأبطال (Tower Defense / Energy)
  | 'classic_quiz'; // اختبار مباشر كلاسيكي

export type HomeworkAudienceMode =
  | 'open'  // مفتوح لأي اسم
  | 'group'; // جروب معين

export interface AssignedStudentSnapshot {
  id: string;
  name: string;
  code?: string;
  groupId?: string;
  /**
   * Per-student homework secret (impersonation guard): minted at assignment
   * creation, carried only in that student's personal link (?sid=&sk=) and
   * stored only on the owner-only assignment record. NEVER served in the
   * public DTO / short-link snapshot — those expose `requiresSecret` only.
   * Absent on legacy assignments (old group links keep working).
   */
  secret?: string;
  /** Public-DTO-only flag: this student must present their secret to submit. */
  requiresSecret?: boolean;
  /** Archived/deleted student: secret cleared, submissions always rejected. */
  secretRevoked?: boolean;
}

/** Optional past lesson recording linked to a homework (B7, teacher's choice only). */
export interface HomeworkLinkedRecording {
  id: string; // Grain recording id
  url: string; // Shareable recording URL (Grain/Zoom)
  title?: string;
  recordedAt?: string; // ISO start datetime of the recording
  sourcePlatform?: string; // e.g. 'zoom' | 'google_meet'
}

export interface HomeworkQuestionResponse {
  questionId: string;
  questionType?: HomeworkQuestionType;
  germanWord: string;
  promptText?: string;
  studentAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  timeSpentSeconds: number;
  verbId?: string;
  infinitive?: string;
  subject?: string;
  sentence?: string;
  isVerbQuestion?: boolean;
  exerciseId?: string;
  itemId?: string;
  expectedField?: string;
  // S7-28: which letter(s) were missing, so the server can re-grade
  // missing_letter/missing_two_letters from the set item instead of
  // comparing the single letter against the masked/full word.
  missingIndex?: number;
  missingIndices?: number[];
  grammarType?: string;
  explanation?: string;
  pendingServerGrading?: boolean;
}

export type HomeworkBonusCardType =
  | 'gold_bonus'
  | 'lucky_card'
  | 'double_points'
  | 'time_bonus'
  | 'time_freeze'
  | 'slow_motion'
  | 'oops'
  | 'bad_luck';

export interface HomeworkAppliedBonusCard {
  roundId: string;
  cardType: HomeworkBonusCardType;
  titleEn: string;
  titleAr: string;
  effectSummaryAr: string;
  pointsDelta: number;
  timeDeltaSeconds: number;
  appliedAt: string;
  triggerQuestionId: string;
}

export interface HomeworkGamificationSnapshot {
  points: number;
  streak: number;
  maxStreak: number;
  doublePointsActive: boolean;
  timeRemainingSeconds: number;
  initialTimerSeconds: number;
  freezeRemainingSeconds: number;
  slowMotionRemainingSeconds: number;
  slowMotionTickParity?: number;
  processedQuestionIds: string[];
  appliedBonusRoundIds: string[];
  bonusHistory: HomeworkAppliedBonusCard[];
}

export interface HomeworkSubmission {
  id: string; // e.g. "sub_abc123"
  assignmentId: string;
  assignmentTitle?: string; // Parent assignment title snapshot for historical reports after deletion/reinstall
  ownerUid?: string; // Teacher Firebase Auth UID who owns the parent assignment
  ownerEmail?: string; // Optional audit/display email (never used as security authority)
  audienceMode?: HomeworkAudienceMode; // 'open' | 'group'
  studentId?: string; // Real student ID from Glück roster (required in 'group' mode)
  participantId?: string; // Stable per-device participant ID for 'open' mode
  groupId?: string; // Group ID when submitted under 'group' mode
  groupName?: string; // Group display name snapshot for historical reports
  studentName: string;
  attemptNumber: number;
  attemptSecret?: string; // Per-attempt unguessable token preventing cross-student overwrite
  /** Transient: the student's per-student link secret, sent with the
   * submission for server validation. Server strips it before storing. */
  studentSecret?: string;
  status?: 'in_progress' | 'completed' | string;
  startedAt: string;
  completedAt: string;
  updatedAt?: string | number;
  timeSpentSeconds: number;
  totalQuestions: number;
  correctAnswersCount: number;
  scorePercentage: number;
  score?: number;
  accuracy?: number;
  accuracyPercent?: number;
  goldEarned?: number;
  maxStreak?: number;
  xpEarned?: number;
  completedStudyPhase?: boolean;
  cloudSynced?: boolean;
  gamification?: HomeworkGamificationSnapshot;
  responses: HomeworkQuestionResponse[];
}

export interface HomeworkAssignment {
  id: string; // e.g. "hw_abc123"
  shortId?: string; // 7-char URL-safe short code for /Herr-Abdul-rahman/{shortId}
  originalShortId?: string; // Original 7-char short code preserved across link regenerations for safe restoration
  ownerUid?: string; // Teacher Firebase Auth UID (mandatory security authority for cloud sync)
  ownerEmail?: string; // Optional teacher email (display/audit only)
  shareToken?: string; // Public student share token
  title: string;
  setId?: string; // Optional reference to published LernstudioSet id
  setSnapshot: any; // LernstudioSet snapshot
  selectedItemIds?: string[]; // Specific word IDs selected by teacher
  selectedGrammarExerciseIds?: string[]; // Specific grammar exercise IDs selected by teacher
  includeGrammarStudy?: boolean; // Whether to show grammar explanation/rules cards before quiz
  contentSource?: HomeworkContentSource; // 'vocab' | 'verb' | 'mixed' | 'grammar' | 'course_lesson'
  courseLessonId?: string; // Course lesson id (e.g. 'l351') when contentSource is 'course_lesson' (MCP assign_course_lesson)
  selectedVerbGroupIds?: string[]; // Ready-made or custom verb group IDs selected
  selectedVerbIds?: string[]; // Specific verb IDs selected by teacher
  verbSnapshot?: VerbEntry[]; // Immutable verb library records captured when assignment was created
  verbSubjectPoolMode?: 'pronouns_and_names' | 'pronouns_only';
  flowMode?: HomeworkFlowMode; // 'teacher_then_quiz' | 'quiz_only'
  questionTypes?: HomeworkQuestionType[]; // Ordered question types selected by teacher
  questionTypeCounts?: Partial<Record<HomeworkQuestionType, number>>; // Custom question count per selected question type/stage
  blooketMode?: HomeworkBlooketMode; // 'gold_quest' | 'tower_energy' | 'classic_quiz'
  allowedGameModes: string[];
  questionCount: number;
  targetQuestionCount?: number;
  timeLimitMinutes?: number;
  maxAttempts: number;
  allowReplay: boolean;
  deadline?: string;
  dueDate?: string; // Optional due date (YYYY-MM-DD or ISO); auto-closes 14 days after dueDate unless manually reopened
  manualReopenedAt?: number; // Timestamp (ms) when teacher manually reopened an auto-closed or past-due assignment
  isActive: boolean;
  status?: 'active' | 'closed' | 'deleted';
  deleted?: boolean; // Server-authoritative deletion tombstone; never restore a deleted assignment.
  deletedAt?: string;
  audienceMode?: HomeworkAudienceMode; // 'open' | 'group'
  groupId?: string;
  groupName?: string;
  assignedStudents?: AssignedStudentSnapshot[]; // Selected group students snapshot (only in 'group' mode)
  linkedRecording?: HomeworkLinkedRecording; // Optional past lesson recording (B7) — portal shows 'watch first, then solve' only when set
  createdAt: string;
  updatedAt?: string | number;
  createdBy: string;
  cloudSynced?: boolean;
  cloudCreatePending?: boolean; // Only true for a new assignment created offline and safe to retry under its owner account.
}

export type HomeworkLinkActionStatus =
  | 'restored'
  | 'regenerated'
  | 'linked_manually'
  | 'collision'
  | 'unauthorized'
  | 'not_found'
  | 'deleted'
  | 'invalid_id'
  | 'failed';

export interface HomeworkLinkManagementResult {
  success: boolean;
  status: HomeworkLinkActionStatus;
  assignment?: HomeworkAssignment;
  shortId?: string;
  previousShortId?: string;
  originalShortId?: string;
  shareUrl?: string;
  submissionsSyncedCount?: number;
  relinkedToDifferentAssignment?: boolean;
  error?: string;
}

export interface HomeworkShortLinkRecord {
  shortId: string;
  assignmentId: string;
  ownerUid: string;
  shareToken?: string;
  isActive: boolean;
  deleted?: boolean;
  createdAt: string;
  updatedAt?: string;
  assignmentSnapshot?: HomeworkAssignment;
}

export type HomeworkShortLinkResolutionStatus =
  | 'resolved'
  | 'revoked'
  | 'not_found'
  | 'invalid_id'
  | 'network_error'
  | 'quota_exceeded';

export interface HomeworkShortLinkResolutionResult {
  status: HomeworkShortLinkResolutionStatus;
  shortId: string;
  assignmentId?: string;
  assignment?: HomeworkAssignment;
  error?: string;
  errorMessageAr?: string;
}

export interface HomeworkSummaryStats {
  assignmentId: string;
  totalSubmissions: number;
  uniqueStudentsCount: number;
  averageScorePercentage: number;
  completedCount: number;
  hardestQuestions: {
    germanWord: string;
    totalAttempts: number;
    incorrectCount: number;
    accuracyPercentage: number;
  }[];
}

