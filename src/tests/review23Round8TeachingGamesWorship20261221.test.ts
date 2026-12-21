// Review23 ROUND8 teaching/games+worship — 2026-12-21. Unwired on
// purpose: run directly with
// `tsx src/tests/review23Round8TeachingGamesWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import { generateFeedback } from '../utils/feedbackGenerator';
import {
  collectWrongWordsFromSubmissions,
  filterDismissedReviewWords,
  filterRecordingsForHomework,
  mergeReviewLists,
  normalizeReviewWordKey,
  pruneLearnedReviewWords,
  reviewWordToLernstudioItem,
  toLinkedRecording
} from '../utils/homeworkIdeas';
import { decideWebSpeechVoice, findGermanVoice } from '../shared/audioSpeechUtils';
import { getCairoHour, getTimeBasedGreeting } from '../utils/greetingUtils';
import { buildPrayerWidgetData, worshipRetryDelayMs } from '../services/worship/worshipSync';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('feedback: null/junk performance and proto band keys never crash', () => {
  for (const perf of [null, undefined, 42, 'junk', []]) {
    const out = generateFeedback(perf as any);
    assert.ok(out.feedback.parent.length > 0);
    assert.ok(!out.feedback.parent.includes('undefined'));
  }
  // '__proto__'/'constructor' resolved to non-arrays and crashed pick.
  assert.ok(generateFeedback({ level: '__proto__' } as any).feedback.parent.length > 0);
  assert.ok(
    generateFeedback({ level: 'good', participation: 'constructor' } as any)
      .feedback.parent.length > 0
  );
  assert.ok(generateFeedback({ level: 'good' } as any, 'ar', 42 as any).variantId);
});

check('feedback: unknown level falls back to good band, not empty parent', () => {
  const out = generateFeedback({ level: 'bogus' } as any, 'ar');
  assert.ok(!out.feedback.parent.endsWith(': .'), out.feedback.parent);
  assert.ok(out.feedback.parent.length > 20);
  assert.ok(out.feedback.short.includes('ماشي تمام') || out.feedback.short.includes('ماشية تمام'));
  // Junk language/gender normalize instead of silent Arabic-male drift.
  const en = generateFeedback({ level: 'excellent', gender: 'female' } as any, 'xx' as any);
  assert.ok(en.feedback.parent.length > 0);
  const female = generateFeedback({ level: 'excellent', gender: 'female' } as any, 'ar');
  assert.ok(female.feedback.short.includes('ممتازة'));
  const maleOverride = generateFeedback(
    { level: 'excellent', gender: 'female' } as any, 'ar', undefined, 'male'
  );
  assert.ok(maleOverride.feedback.short.includes('ممتاز وشاطر'));
});

check('review list: junk submissions/rows never crash or leak across students', () => {
  assert.equal(normalizeReviewWordKey(42 as any), '');
  assert.deepEqual(collectWrongWordsFromSubmissions({} as any), []);
  assert.deepEqual(
    collectWrongWordsFromSubmissions([{ responses: {} }] as any), []
  );
  const words = collectWrongWordsFromSubmissions([
    null,
    { studentId: 's1', responses: [
      { germanWord: 42, isCorrect: false },
      { germanWord: 'der Hund', correctAnswer: 7, isCorrect: false }
    ] },
    { studentId: 's2', responses: [{ germanWord: 'die Katze', isCorrect: false }] }
  ] as any, { studentIds: 's1' as any });
  // Bare-string studentIds must not become a character set matching 's'.
  // Pin updated (R28): a single string id now canonicalises to [that id]
  // instead of being ignored — stronger, s2's word no longer leaks in.
  assert.deepEqual(words.map((w) => w.key).sort(), ['der hund']);
  const filtered = collectWrongWordsFromSubmissions([
    { studentId: 's1', responses: [{ germanWord: 'der Hund', isCorrect: false }] },
    { studentId: 's2', responses: [{ germanWord: 'die Katze', isCorrect: false }] }
  ] as any, { studentIds: ['s1'] });
  assert.deepEqual(filtered.map((w) => w.key), ['der hund']);
  assert.equal(filtered[0].correctAnswer, undefined);
});

check('review list merge/prune/filter sanitize junk rows', () => {
  const merged = mergeReviewLists(
    [{ key: 'hund', germanWord: 'Hund', incorrectCount: -3, studentIds: 'abc' }] as any,
    [{ key: 'hund', germanWord: 'Hund', incorrectCount: 2, studentIds: ['s1', 's1', 9] },
     null, { key: 5, germanWord: 'X' }] as any
  );
  assert.equal(merged.length, 1);
  assert.equal(merged[0].incorrectCount, 2);
  // Pin updated (R28): numeric student id 9 canonicalises to '9'
  // (same id other devices merge by) instead of being dropped.
  assert.deepEqual(merged[0].studentIds, ['s1', '9']);
  assert.deepEqual(pruneLearnedReviewWords([null, { key: 'x' }] as any, []).length, 1);
  assert.deepEqual(filterDismissedReviewWords(null as any, null as any), []);
  assert.equal(
    filterDismissedReviewWords([{ key: 'a' }, { key: 'b' }] as any, ['a']).length, 1
  );
  assert.deepEqual(reviewWordToLernstudioItem(null as any), {
    id: 'review:', german: '', arabic: ''
  });
});

check('homework recordings: dedupe ids, junk filters, null link safe', () => {
  const recs = [
    { id: '1', recordingUrl: 'u-old', startDatetime: '2026-01-01T00:00:00Z' },
    { id: '1', recordingUrl: 'u-new', startDatetime: '2026-01-02T00:00:00Z' },
    { id: '2', recordingUrl: 'u2', startDatetime: 'junk', matchedStudentIds: ['s'] }
  ] as any;
  const all = filterRecordingsForHomework(recs);
  assert.equal(all.length, 2);
  assert.equal(all[0].recordingUrl, 'u-new');
  // Bare-string studentIds must not match single-letter ids.
  const none = filterRecordingsForHomework(recs, { studentIds: 'student' as any });
  assert.ok(!none.some((r: any) => r.id === '2' && r.matchedStudentIds));
  assert.deepEqual(filterRecordingsForHomework(recs, { groupId: 42 as any }).map((r:any)=>r.id), ['1']);
  assert.deepEqual(toLinkedRecording(null as any), { id: '', url: '' });
});

check('german voice: null entries and non-German cache never speak', () => {
  const de = { lang: 'de-DE', name: 'German' } as any;
  const en = { lang: 'en-US', name: 'English' } as any;
  assert.equal(findGermanVoice([null, en, de] as any), de);
  assert.equal(findGermanVoice('de' as any), null);
  assert.equal(decideWebSpeechVoice([en], en).useWebSpeech, false);
  assert.equal(decideWebSpeechVoice([en], de).voice, de);
  assert.deepEqual(decideWebSpeechVoice('de' as any), {
    useWebSpeech: false, voice: null, warnNoGermanVoice: false
  });
  assert.equal(decideWebSpeechVoice([en]).warnNoGermanVoice, true);
});

check('greeting junk-safe, cairo hour in range', () => {
  assert.ok(getTimeBasedGreeting('ar', null as any).length > 0);
  assert.ok(!getTimeBasedGreeting('en', { recipientName: 42 as any }).includes('42'));
  assert.ok(getTimeBasedGreeting('en', { recipientName: '  Sara  ' }).includes('Sara!'));
  const hour = getCairoHour();
  assert.ok(Number.isInteger(hour) && hour >= 0 && hour <= 23);
});

check('worship widget/retry junk-safe', () => {
  const widget = buildPrayerWidgetData(null as any, new Date(NaN));
  assert.ok(widget.nextName.length > 0);
  assert.ok(widget.upcoming.length > 0, 'invalid now emptied upcoming list');
  assert.ok(Number.isFinite(widget.nextAt));
  assert.equal(worshipRetryDelayMs('boom', -1), null);
  assert.equal(worshipRetryDelayMs('boom', 1.5), 300000);
  assert.equal(worshipRetryDelayMs('boom', NaN), null);
  assert.equal(worshipRetryDelayMs('boom', 0), 60000);
  assert.equal(worshipRetryDelayMs('permission denied', 0), null);
  assert.equal(worshipRetryDelayMs(42 as any, 0), null);
});

console.log(`\n${passed} checks passed`);
