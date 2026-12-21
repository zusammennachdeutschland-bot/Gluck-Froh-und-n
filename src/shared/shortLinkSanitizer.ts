/**
 * Single source of truth for sanitizing a homework assignment before it is
 * written into the PUBLIC short-link document (homework_short_links/{shortId}),
 * which is readable without auth (firestore.rules: allow get on a valid
 * shortId).
 *
 * Used by BOTH writers of that document:
 *  - the client writer in src/shared/firebaseCloudSync.ts
 *    (saveShortLinkToFirestore), and
 *  - the server writer in src/server/firebaseAdmin.ts
 *    (encodeShortLinkDocument, via saveAuthoritativeAssignment).
 * Both writers must stay identical here. Never sanitize a public
 * short-link payload anywhere else — change this function and both
 * writers change together.
 *
 * Review14 #8: this is an ALLOWLIST, not a denylist. The old
 * `{ ...hw }` copy leaked every field nobody remembered to delete —
 * originalShortId (defeating link rotation: anyone holding the new
 * link learned the original code), linkedRecording, and any future
 * field added to HomeworkAssignment. Only the student-facing fields
 * below survive; a new assignment field is private until added here.
 * Answer keys never survive (exercise allowlist has no correctAnswer /
 * acceptedAnswers / explanation* / teacherNotes / answerKey), heavy
 * grammar media is dropped, assignedStudents reduce to
 * { id, name, groupId }, and external image URLs are dropped
 * (Review14 #38: an attacker-chosen image host would learn every
 * student's IP; data:/relative images still work).
 */
import type { HomeworkAssignment } from './homeworkTypes.js';
import { scrambleOrderingTokensDeterministic } from './grammarEngine.js';

const ASSIGNMENT_KEYS = [
  'id', 'shortId', 'title', 'setTitle', 'description', 'instructions',
  'setId', 'selectedItemIds', 'selectedGrammarExerciseIds',
  'includeGrammarStudy', 'contentSource', 'courseLessonId',
  'selectedVerbGroupIds', 'selectedVerbIds', 'verbSnapshot',
  'verbSubjectPoolMode', 'flowMode', 'questionTypes', 'questionTypeCounts',
  'blooketMode', 'allowedGameModes', 'questionCount', 'targetQuestionCount',
  'timeLimitMinutes', 'maxAttempts', 'allowReplay', 'deadline', 'dueDate',
  'manualReopenedAt', 'isActive', 'status', 'audienceMode', 'groupId',
  'groupName', 'createdAt', 'updatedAt', 'createdBy'
] as const;

const SET_KEYS = [
  'id', 'title', 'level', 'topic', 'category', 'difficulty', 'setKind',
  'contentOrigin', 'verbIds', 'hasArticles', 'sentenceBuilderSupported',
  'createdByTeacherName', 'description'
] as const;

const ITEM_KEYS = [
  'id', 'german', 'arabic', 'article', 'english', 'plural',
  'exampleSentenceGerman', 'exampleSentenceArabic', 'example', 'emoji',
  'missingLetterWord', 'sentence4Elements', 'wordType', 'conjugation',
  'category', 'syllables', 'verbId', 'classifications', 'separablePrefix',
  'preposition', 'prepositionCase'
] as const;

const EXERCISE_KEYS = [
  'id', 'type', 'prompt', 'question', 'options', 'sentenceWithBlank',
  'faultySentence', 'tokens', 'ruleRef', 'itemRefId', 'source',
  'isUncertain', 'uncertaintyReason', 'german', 'arabic', 'english',
  'verbId', 'infinitive', 'subject'
] as const;

const GRAMMAR_KEYS = [
  'lessonTitle', 'lessonTitleAr', 'lessonTitleDe', 'lessonTitleEn',
  'grammarTopic', 'grammarTopicAr', 'grammarTopicDe', 'grammarTopicEn',
  'explanationAr', 'explanationDe', 'explanationEn', 'rules', 'examples',
  'origin', 'sourceBookInfo'
] as const;

const PAGE_IMAGE_REF_KEYS = [
  'id', 'fileName', 'mimeType', 'sizeBytes', 'width', 'height', 'pageOrder',
  'localStorageKey', 'checksum'
] as const;

function pick(source: any, keys: readonly string[]): any {
  const out: any = {};
  if (!source || typeof source !== 'object') return out;
  for (const key of keys) {
    if (source[key] !== undefined) out[key] = source[key];
  }
  return out;
}

/** Only inline/relative images may auto-load for students (#38). */
export function isSafePublicImageUrl(value: unknown): boolean {
  const url = typeof value === 'string' ? value.trim() : '';
  // R23 R11: '/\\evil.example/x.png' passed the '/'-prefix test yet
  // browsers resolve it against a special-scheme base as
  // https://evil.example/x.png — the #38 IP-leak gate, bypassed.
  // Any backslash or whitespace/control anywhere disqualifies.
  if (!url || /[\\\s\u0000-\u001f\u007f]/.test(url)) return false;
  return /^data:image\//i.test(url) || (url.startsWith('/') && !url.startsWith('//'));
}

function sanitizeExerciseItem(ex: any, idx: number): any {
  if (!ex || typeof ex !== 'object') return ex;
  const cleanEx: any = pick(ex, EXERCISE_KEYS);
  if (cleanEx.type === 'sentence_ordering') {
    const expectedOrder = String(ex.correctAnswer || '').trim().split(/\s+/).filter(Boolean);
    const rawTokens =
      Array.isArray(ex.tokens) && ex.tokens.length >= 2
        ? ex.tokens.map((t: any) => String(t || '').trim()).filter(Boolean)
        : expectedOrder;
    if (rawTokens.length > 0) {
      cleanEx.tokens = scrambleOrderingTokensDeterministic(
        rawTokens,
        String(ex.id || `ex_${idx}`),
        expectedOrder.length >= 2 ? expectedOrder : undefined
      );
    }
  }
  return cleanEx;
}

export function sanitizeShortLinkAssignmentSnapshot(hw: HomeworkAssignment, ownerUid: string): HomeworkAssignment {
  const copy: any = { ...pick(hw, ASSIGNMENT_KEYS), ownerUid };
  if (hw?.setSnapshot && typeof hw.setSnapshot === 'object') {
    const rawSnap: any = hw.setSnapshot;
    const cleanSnap: any = pick(rawSnap, SET_KEYS);
    if (Array.isArray(rawSnap.items)) {
      cleanSnap.items = rawSnap.items.map((item: any) => {
        const cleanItem = pick(item, ITEM_KEYS);
        if (isSafePublicImageUrl(item?.imageUrl)) cleanItem.imageUrl = String(item.imageUrl).trim();
        return cleanItem;
      });
    }
    if (Array.isArray(rawSnap.customExercises)) {
      cleanSnap.customExercises = rawSnap.customExercises.map(sanitizeExerciseItem);
    }
    if (rawSnap.grammarContent && typeof rawSnap.grammarContent === 'object') {
      const rawGc: any = rawSnap.grammarContent;
      cleanSnap.grammarContent = {
        ...pick(rawGc, GRAMMAR_KEYS),
        exercises: Array.isArray(rawGc.exercises)
          ? rawGc.exercises.map(sanitizeExerciseItem)
          : [],
        ...(Array.isArray(rawGc.pageImageRefs)
          ? { pageImageRefs: rawGc.pageImageRefs.map((ref: any) => pick(ref, PAGE_IMAGE_REF_KEYS)) }
          : {})
      };
    }
    copy.setSnapshot = cleanSnap;
  }
  if (Array.isArray(hw?.assignedStudents)) {
    copy.assignedStudents = hw.assignedStudents.map((st: any) => ({
      id: String(st?.id || ''),
      name: String(st?.name || ''),
      ...(st?.groupId || copy.groupId ? { groupId: String(st?.groupId || copy.groupId || '') } : {})
    }));
  }
  return copy as HomeworkAssignment;
}
