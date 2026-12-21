/**
 * Cross-review round 2 — Team R2-E Grain/Zoom/Calendar/portal/
 * homework/sets. New defects found re-auditing teams 26-32 + safe
 * partials attempted. No real tokens/links — synthetic fixtures only.
 * Run: tsx src/tests/round2Integrations20261221.test.ts
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractNumericZoomMeetingId, parseStandardizedZoomTopic } from '../services/zoomSessionStandardizer';
import { normalizeZoomMeetingUrl } from '../services/grainService';
import {
  __gradeServerHomeworkResponsesForTesting as grade,
  derivePortalCourseGuestKey
} from '../api/expressApp';
import { validateAndParseLernstudioJson } from '../shared/lernstudioAiUtils';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

async function main(): Promise<void> {
  // --- Grain strong-ID minting (round2) ---
  await check('extract: confno / nested /j/ on non-join paths mint no ID', () => {
    assert.equal(extractNumericZoomMeetingId('https://zoom.us/signin?confno=12345678901'), null);
    assert.equal(extractNumericZoomMeetingId('https://zoom.us/rec/share/abc?confno=12345678901'), null);
    assert.equal(extractNumericZoomMeetingId('https://zoom.us/rec/j/12345678901'), null);
    assert.equal(extractNumericZoomMeetingId('https://zoom.us/foo/j/12345678901'), null);
    // Real join shapes still extract.
    assert.equal(extractNumericZoomMeetingId('https://zoom.us/j/12345678901?pwd=x'), '12345678901');
    assert.equal(extractNumericZoomMeetingId('https://us02web.zoom.us/wc/12345678901/join'), '12345678901');
    assert.equal(extractNumericZoomMeetingId('https://zoom.us/wc/join?confno=12345678901'), '12345678901');
    assert.equal(extractNumericZoomMeetingId('123 4567 8901'), '12345678901');
  });

  await check('normalize: non-join Zoom path is not a join identity', () => {
    const signin = normalizeZoomMeetingUrl('https://zoom.us/signin');
    assert.ok(signin, 'still a Zoom link for parent-recording guards');
    assert.equal(signin!.isJoinUrl, false);
    assert.equal(signin!.meetingId, null);
    assert.equal(normalizeZoomMeetingUrl('https://zoom.us/rec/share/xyz')!.isJoinUrl, false);
    assert.equal(normalizeZoomMeetingUrl('https://zoom.us/profile')!.isJoinUrl, false);
    assert.equal(normalizeZoomMeetingUrl('https://zoom.us/my/teacher.room')!.isJoinUrl, true);
    assert.equal(normalizeZoomMeetingUrl('https://zoom.us/j/12345678901')!.isJoinUrl, true);
    // Matcher gates canonical equality on isJoinUrl (source pin).
    const src = readFileSync(join(root, 'src/services/grainService.ts'), 'utf8');
    assert.match(src, /grainNorm\?\.isJoinUrl && lessonNorm\?\.isJoinUrl/);
    assert.match(src, /normalizedLessonZoom\?\.isJoinUrl &&\s*\n?\s*normalizedGrainZoom\?\.isJoinUrl/);
  });

  await check('standardized topic: invalid seconds rejected, valid kept', () => {
    assert.equal(parseStandardizedZoomTopic('Monday - 17:00:99 - Group A'), null);
    assert.equal(parseStandardizedZoomTopic('Monday - 17:00:30 - Group A')?.startTime, '17:00');
    assert.equal(parseStandardizedZoomTopic('Monday - 25:00 - Group A'), null);
  });

  // --- Homework grading partial (Team31): partial counts cap ---
  const vocabHw = (counts: any): any => ({
    id: 'hw_r2', ownerUid: 'teacher_r2', targetQuestionCount: 20,
    questionTypes: ['choice_2', 'full_word', 'missing_two_letters', 'syllables', 'article_quiz', 'mc_de_ar'],
    ...(counts !== undefined ? { questionTypeCounts: counts } : {}),
    setSnapshot: {
      id: 'set_r2',
      items: [{ id: 'it1', german: 'der Hund', arabic: 'كلب', article: 'der', syllables: ['Hund'] }],
      grammarContent: { exercises: [] }
    }
  });
  const forms = [
    { questionId: 'q1', itemId: 'it1', questionType: 'missing_two_letters', missingIndices: [0], selectedAnswer: 'H' },
    { questionId: 'q2', itemId: 'it1', questionType: 'missing_two_letters', missingIndices: [0], selectedAnswer: 'der Hund' },
    { questionId: 'q3', itemId: 'it1', questionType: 'missing_two_letters', missingIndices: [0], selectedAnswer: 'Hund' },
    { questionId: 'q4', itemId: 'it1', questionType: 'syllables', selectedAnswer: 'der Hund' },
    { questionId: 'q5', itemId: 'it1', questionType: 'syllables', selectedAnswer: 'Hund' },
    { questionId: 'q6', itemId: 'it1', questionType: 'article_quiz', selectedAnswer: 'der' },
    { questionId: 'q7', itemId: 'it1', questionType: 'full_word', selectedAnswer: 'der Hund' },
    { questionId: 'q8', itemId: 'it1', questionType: 'mc_de_ar', selectedAnswer: 'كلب' }
  ];
  await check('homework: partial questionTypeCounts no longer disables per-question cap', async () => {
    for (const counts of [{ choice_2: 0 }, { unrelated_type: 5 }, { full_word: 20 }, undefined]) {
      const g: any = await grade(vocabHw(counts), forms, { requireKnownQuestion: true });
      assert.equal(g.valid, true);
      assert.equal(
        g.verifiedResponses.filter((r: any) => r.isCorrect).length,
        5,
        `counts=${JSON.stringify(counts)}: one per canonical question`
      );
    }
  });

  await check('homework: missing_letter + missing_two both legitimately count', async () => {
    const hw: any = {
      id: 'hw_r2b', ownerUid: 'teacher_r2', targetQuestionCount: 4,
      questionTypes: ['missing_letter', 'missing_two_letters'],
      questionTypeCounts: { missing_letter: 3, missing_two_letters: 1 },
      setSnapshot: {
        id: 'set_r2b',
        items: [{ id: 'w1', german: 'die Schule', arabic: 'مدرسة', missingLetterWord: 'Sch_le' }],
        grammarContent: { exercises: [] }
      }
    };
    const g: any = await grade(hw, [
      { questionId: 'q1', itemId: 'w1', questionType: 'missing_letter', missingIndex: 3, studentAnswer: 'U', isCorrect: true },
      { questionId: 'q3', itemId: 'w1', questionType: 'missing_two_letters', missingIndices: [2, 3], studentAnswer: 'die Schule', isCorrect: true }
    ], { requireKnownQuestion: true });
    assert.deepEqual(g.verifiedResponses.map((r: any) => r.isCorrect), [true, true]);
  });

  // --- Portal guest key colon collision (Team31 partial) ---
  await check('guest key: colon ids cannot collide, legacy keys unchanged', () => {
    assert.notEqual(
      derivePortalCourseGuestKey('a:b', 'c', ''),
      derivePortalCourseGuestKey('a', 'b:c', '')
    );
    // Colon-free ids keep the exact legacy derivation (no rotation).
    const legacy = `s${crypto.createHash('sha256').update('gluck-course-guest-v1:owner1:stu1', 'utf8').digest('hex').slice(0, 32)}`;
    assert.equal(derivePortalCourseGuestKey('owner1', 'stu1', ''), legacy);
    assert.equal(derivePortalCourseGuestKey('', 'stu1', ''), '');
  });

  // --- Portal rules transition (manual publish owed; pin only) ---
  await check('rules: solo-token reassignment shape is closed', () => {
    const rules = readFileSync(join(root, 'firestore.rules'), 'utf8');
    assert.match(rules, /incomingData\.studentId in existingData\.get\('studentIds', \[\]\)/);
    assert.match(rules, /existingData\.studentId in incomingData\.get\('studentIds', \[\]\)/);
    assert.doesNotMatch(
      rules,
      /incomingData\.get\('studentIds', null\) != existingData\.get\('studentIds', null\)/
    );
  });

  // --- Sets import (round2) ---
  await check('sets: object fields never import as "[object Object]"', () => {
    const res = validateAndParseLernstudioJson(JSON.stringify({
      title: { evil: true },
      items: [
        { german: { word: 'Hund' }, arabic: 'كلب' },
        { german: 'die Katze', arabic: 'قطة' }
      ]
    }));
    assert.equal(res.success, true);
    assert.equal(res.data?.items?.length, 1);
    assert.equal(res.data?.items?.[0].german, 'die Katze');
    assert.notEqual(res.data?.title, '[object Object]');
  });

  await check('sets: multi-set array warns, object-map items warn', () => {
    const multi = validateAndParseLernstudioJson(JSON.stringify([
      { title: 'A', items: [{ german: 'der Hund', arabic: 'كلب' }] },
      { title: 'B', items: [{ german: 'die Katze', arabic: 'قطة' }] }
    ]));
    assert.equal(multi.success, true);
    assert.ok(multi.warnings?.some((w) => w.includes('أول مجموعة فقط')), JSON.stringify(multi.warnings));
    const mapItems = validateAndParseLernstudioJson(JSON.stringify({
      title: 'G',
      items: { w1: { german: 'der Hund', arabic: 'كلب' } },
      grammarContent: { explanationAr: 'شرح', rules: [], examples: [], exercises: [] }
    }));
    assert.ok(mapItems.warnings?.some((w) => w.includes('مش في قائمة')), JSON.stringify(mapItems.warnings));
  });

  await check('sets: same question different options kept; id collisions reminted', () => {
    const res = validateAndParseLernstudioJson(JSON.stringify({
      title: 'Ex',
      items: [{ german: 'der Hund', arabic: 'كلب' }],
      customExercises: [
        { id: 'ex1', type: 'multiple_choice', question: 'Ich ___ hier.', correctAnswer: 'bin', options: ['bin', 'bist'] },
        { id: 'ex2', type: 'multiple_choice', question: 'Ich ___ hier.', correctAnswer: 'bin', options: ['bin', 'ist'] },
        { id: 'ex3', type: 'multiple_choice', question: 'Ich ___ hier.', correctAnswer: 'bin', options: ['bist', 'bin'] }
      ],
      grammarContent: {
        explanationAr: 'شرح',
        exercises: [
          { id: 'ex1', type: 'multiple_choice', question: 'Er ___ da.', correctAnswer: 'ist', options: ['ist', 'bin'] }
        ]
      }
    }));
    assert.equal(res.success, true, res.error);
    // ex1 + ex2 kept (different distractors), ex3 exact dupe of ex1 dropped.
    assert.equal(res.data?.customExercises?.length, 2);
    const grammarIds = (res.data?.grammarContent?.exercises || []).map((e: any) => e.id);
    assert.equal(grammarIds.length, 1);
    assert.notEqual(grammarIds[0], 'ex1', 'grammar id colliding with custom id reminted');
  });

  console.log(`round2Integrations20261221: ${passed} checks passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
