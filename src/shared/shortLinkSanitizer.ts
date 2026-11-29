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
 * Both writers must stay identical here: a second, hand-rolled copy in the
 * server writer once leaked the full answer key (correctAnswer /
 * acceptedAnswers / explanations / teacherNotes) because it only deleted
 * shareToken + ownerEmail. Never sanitize a public short-link payload
 * anywhere else — change this function and both writers change together.
 *
 * What is stripped:
 *  - shareToken / ownerEmail / cloudCreatePending (never public);
 *  - every answer-key field from every exercise (customExercises and
 *    grammarContent.exercises): correctAnswer, acceptedAnswers, all
 *    explanation* fields, teacherNotes, answerKey. For sentence_ordering
 *    exercises the tokens are deterministically re-scrambled from the answer
 *    (so the player still gets playable tokens, never the answer order);
 *  - heavy grammar media (uploadedImagesBase64 / rawImages);
 *  - the assigned-student list is reduced to { id, name, groupId } only —
 *    no phone numbers, codes or other per-student data.
 *
 * Deliberately NOT stripped: the question content itself (words, prompts,
 * verbSnapshot) — the student player needs it to solve the homework, and
 * the client-written documents already contain it.
 */
import type { HomeworkAssignment } from './homeworkTypes.js';
import { scrambleOrderingTokensDeterministic } from './grammarEngine.js';

export function sanitizeShortLinkAssignmentSnapshot(hw: HomeworkAssignment, ownerUid: string): HomeworkAssignment {
  const copy: any = {
    ...hw,
    ownerUid
  };
  delete copy.ownerEmail;
  // Never embed the shareToken in the public short-link payload: the document
  // is readable without auth, so the token would be public.
  delete copy.shareToken;
  delete copy.cloudCreatePending;
  if (copy.setSnapshot && typeof copy.setSnapshot === 'object') {
    const cleanSnap = { ...copy.setSnapshot };
    delete cleanSnap.ownerEmail;
    delete cleanSnap.ownerUid;
    const sanitizeExerciseItem = (ex: any, idx: number) => {
      if (!ex || typeof ex !== 'object') return ex;
      const cleanEx: any = { ...ex };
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
      delete cleanEx.correctAnswer;
      delete cleanEx.acceptedAnswers;
      delete cleanEx.explanation;
      delete cleanEx.explanationAr;
      delete cleanEx.explanationDe;
      delete cleanEx.explanationEn;
      delete cleanEx.teacherNotes;
      delete cleanEx.answerKey;
      return cleanEx;
    };
    if (Array.isArray(cleanSnap.customExercises)) {
      cleanSnap.customExercises = cleanSnap.customExercises.map(sanitizeExerciseItem);
    }
    if (cleanSnap.grammarContent && typeof cleanSnap.grammarContent === 'object') {
      const cleanGc: any = {
        ...cleanSnap.grammarContent,
        exercises: Array.isArray(cleanSnap.grammarContent.exercises)
          ? cleanSnap.grammarContent.exercises.map(sanitizeExerciseItem)
          : []
      };
      delete cleanGc.uploadedImagesBase64;
      delete cleanGc.rawImages;
      cleanSnap.grammarContent = cleanGc;
    }
    copy.setSnapshot = cleanSnap;
  }
  if (Array.isArray(copy.assignedStudents)) {
    copy.assignedStudents = copy.assignedStudents.map((st: any) => ({
      id: String(st?.id || ''),
      name: String(st?.name || ''),
      ...(st?.groupId || copy.groupId ? { groupId: String(st?.groupId || copy.groupId || '') } : {})
    }));
  }
  return copy as HomeworkAssignment;
}
