/**
 * Team 26/40 (2026-12-21) — Grain matching/extraction strong IDs.
 * A programmatic identifier must never be minted from look-alike data,
 * a strong identifier must not be vetoed by weak learned rules, and
 * extraction must never read an unconfirmed/ambiguous recording.
 * Transcripts are never persisted (asserted by existing suites).
 */
import assert from 'node:assert/strict';
import {
  evaluateRecordingMatchAgainstLessons,
  evaluateGroupLearningBoostForCandidate,
  extractStructuredGermanLessonContentDeterministically,
  extractStructuredLessonContentForLesson,
  normalizeZoomMeetingUrl,
  sanitizeGrainGroupLearningRecord,
  sameZoomMeetingId
} from '../services/grainService';
import {
  extractNumericZoomMeetingId,
  normalizeCanonicalZoomJoinUrl,
  parseStandardizedZoomTopic
} from '../services/zoomSessionStandardizer';
import {
  parseLectureHomeworkOptions,
  parseLectureTitleOptions
} from '../services/grainSummaryComposer';

let passed = 0;
const ok = (name: string) => { passed++; console.log(`ok - ${name}`); };

// --- Zoom ID extraction: no fake strong IDs ---
assert.equal(extractNumericZoomMeetingId('https://evil.example/j/12345678901'), null);
assert.equal(extractNumericZoomMeetingId('https://grain.com/s/12345678901'), null);
assert.equal(extractNumericZoomMeetingId('https://evil.example/x?confno=12345678901'), null);
assert.equal(extractNumericZoomMeetingId('https://zoom.us/j/123456789012345'), null, 'no truncation');
assert.equal(extractNumericZoomMeetingId('1234567890123456'), null);
assert.equal(extractNumericZoomMeetingId('call 01001234567 now'), null, 'embedded digits are not an ID');
assert.equal(extractNumericZoomMeetingId('https://zoom.us/j/12345678901?pwd=x'), '12345678901');
assert.equal(extractNumericZoomMeetingId('123 4567 8901'), '12345678901', 'spaced display form');
assert.equal(normalizeZoomMeetingUrl('https://zoom.us/j/123456789012345'), null);
assert.equal(normalizeZoomMeetingUrl('https://zoom.us/j/12345678901abc'), null);
assert.equal(normalizeCanonicalZoomJoinUrl('https://zoom.us/j/123456789012345').valid, false);
assert.equal(sameZoomMeetingId('123 4567 8901', '12345678901'), true);
assert.equal(sameZoomMeetingId('https://zoom.us/j/12345678901', '12345678901'), true);
ok('zoom id extraction rejects look-alikes, keeps real forms');

// --- Standardized topic with seconds ---
assert.equal(parseStandardizedZoomTopic('Monday - 17:00:00 - Group A')?.startTime, '17:00');
assert.equal(parseStandardizedZoomTopic('Monday - 25:00 - Group A'), null);
ok('standardized topic seconds accepted, invalid time rejected');

// --- Matcher fixtures (local wall times; TZ-independent) ---
const group: any = { id: 'g1', name: 'Group A', zoomLink: 'https://zoom.us/j/12345678901' };
const lesson: any = {
  id: 'l1', groupId: 'g1', groupName: 'Group A', title: 'Group A',
  date: '2026-12-07', time: '17:00', durationMinutes: 60, type: 'online',
  zoomMeetingLink: 'https://zoom.us/j/12345678901'
};
const base: any = {
  id: 'r1', title: 'Random title', startDatetime: '2026-12-07T17:00:00',
  durationSeconds: 3600, recordingUrl: 'https://grain.com/share/recording/r1',
  sourcePlatform: 'zoom'
};
const evalRec = (rec: any, lessons: any[] = [lesson], groups: any[] = [group], rules: any[] = [], sessions: any[] = []) =>
  evaluateRecordingMatchAgainstLessons(rec, lessons, groups, [], rules, undefined, sessions, []);

// Fake ID from a non-Zoom URL / embedded field never matches.
assert.equal(evalRec({ ...base, zoomMeetingUrl: 'https://evil.example/j/12345678901' }).matchStatus, 'unmatched');
assert.equal(evalRec({ ...base, zoomMeetingId: 'phone 12345678901 x' }).matchStatus, 'unmatched');
ok('fake zoom ids never match');

// Personal-room canonical link is a programmatic identifier.
const prLesson = { ...lesson, zoomMeetingLink: 'https://zoom.us/my/groupa' };
const prGroup = { ...group, zoomLink: 'https://zoom.us/my/groupa' };
const pr = evalRec({ ...base, zoomMeetingUrl: 'https://zoom.us/my/groupa' }, [prLesson], [prGroup]);
assert.equal(pr.matchStatus, 'automatically_matched', `personal room auto-matches, got ${pr.matchStatus} ${pr.confidenceScore}`);
assert.equal(pr.matchTier, 'zoom_meeting_id');
ok('personal-room app link auto-matches');

// Spaced stored session ID is the same meeting, not a mismatch.
const session: any = {
  id: 's1', groupId: 'g1', weekday: 1, startTime: '17:00', durationMinutes: 60,
  zoomMeetingId: '123 4567 8901', standardizedTitle: 'Monday - 17:00 - Group A'
};
const spaced = evalRec(
  { ...base, title: 'Monday - 17:00 - Group A', zoomMeetingId: '12345678901' },
  [lesson], [group], [], [session]
);
assert.equal(spaced.matchStatus, 'automatically_matched');
assert.equal(spaced.evidence?.zoomLinkStatus, 'verified_match');
ok('spaced stored zoom id verified, not mismatch');

// Learned-rule schedule change does not veto an exact strong ID.
const tueLesson = { ...lesson, date: '2026-12-08' };
const tueSession = { ...session, weekday: 2, zoomMeetingId: '12345678901', standardizedTitle: 'Tuesday - 17:00 - Group A' };
const mondayRule: any = {
  id: 'rule1', grainRecordingId: 'old', lessonId: 'oldL', groupId: 'g1', studentIds: [],
  recordingDate: '2026-12-07', recordingDayOfWeek: 1, lessonWeekday: 1,
  recordingStartTime: '17:00', lessonScheduledStartTime: '17:00', recordingDuration: 60,
  normalizedTitle: 'monday 17 00 group a', participantSignatures: [], matchingEvidence: [],
  teacherConfirmed: true, confirmedAt: '2026-12-07T00:00:00Z', ruleEnabled: true
};
const makeup = evalRec(
  { ...base, title: 'Tuesday - 17:00 - Group A', startDatetime: '2026-12-08T17:00:00', zoomMeetingId: '12345678901' },
  [tueLesson], [group], [mondayRule], [tueSession]
);
assert.equal(makeup.matchStatus, 'automatically_matched', `strong id beats schedule-change ask, got ${makeup.matchStatus}`);
ok('schedule-change ask does not veto strong identifier');

// --- Learning: token boundaries + generic title + sanitize ---
const boost = evaluateGroupLearningBoostForCandidate({
  groupId: 'g1', recordingDayOfWeek: 1, recordingMinutesOfDay: 1020,
  recordingDurationMinutes: 60, lessonWeekday: 1, lessonMinutesOfDay: 1020,
  normalizedTitle: 'zoom meeting', normalizedParticipants: ['ali'],
  learningRecords: [{ ...mondayRule, normalizedTitle: 'zoom meeting', participantSignatures: ['salim ahmed'] }],
  activeGroups: [group]
});
assert.ok(!boost.reasons.some((r) => r.includes('participant')), 'ali must not match inside salim');
assert.ok(!boost.reasons.some((r) => r.includes('title pattern')), 'generic title earns nothing');
ok('learning participant/title token boundaries');

const sanitized = sanitizeGrainGroupLearningRecord({
  id: 'x', grainRecordingId: 'r', lessonId: 'l', groupId: 'g1',
  recordingDayOfWeek: 99, lessonWeekday: -3, teacherConfirmed: true,
  correctionHistory: [{ chosenGroupId: 'g2' }]
});
assert.equal(sanitized?.recordingDayOfWeek, 0);
assert.equal(sanitized?.lessonWeekday, 0);
assert.equal(sanitized?.confirmedAt, '', 'no invented confirmation date');
assert.equal(sanitized?.correctionHistory?.[0]?.correctedAt, '', 'no invented correction date');
ok('learning sanitize clamps weekday, invents no dates');

// --- Extraction: grammar only on strong evidence ---
const weak = extractStructuredGermanLessonContentDeterministically({
  part1Text: 'Hallo! Ich kann heute nicht kommen, weil ich krank war. Wir gehen zum Bahnhof und sehen den Zug. Bitte lies den Text. Wo ist der Bahnhof?'
});
assert.equal(weak.grammatik.length, 0, `ordinary usage invents no grammar: ${weak.grammatik.map((g) => g.topic)}`);
assert.equal(weak.themaDerStunde, '', 'greeting is not the lesson topic');
assert.equal(weak.offenePunkte.length, 0, 'bare question is not an open point');
const negated = extractStructuredGermanLessonContentDeterministically({
  part1Text: 'Heute kein Akkusativ, wir wiederholen nur Wörter. Das war perfekt!'
});
assert.equal(negated.grammatik.length, 0, 'negated/adjective mentions are not grammar evidence');
const strong = extractStructuredGermanLessonContentDeterministically({
  part1Text: 'Thema der Stunde: Akkusativ. Heute üben wir den Akkusativ und die Modalverben.'
});
assert.ok(strong.grammatik.some((g) => g.topic.includes('Akkusativ')));
assert.ok(strong.grammatik.some((g) => g.topic.includes('Modalverben')));
ok('grammar extraction strong-evidence only');

// Arabic meaning only after an explicit cue.
const vocab = extractStructuredGermanLessonContentDeterministically({
  part1Text: 'Wir sehen der Bahnhof. Ahmed sagt der Bahnhof ist groß. Die Fahrkarte يعني التذكرة.'
});
const bahnhof = vocab.neueWoerterUndRedemittel.find((v) => v.german === 'Bahnhof');
assert.equal(bahnhof?.arabic, undefined, 'student name is not a translation');
ok('vocab arabic meaning needs explicit cue');

// --- Extraction source gate: ambiguous/suggested never extracts ---
async function extractionGateTests(): Promise<void> {
  const les: any = { id: 'l1', groupId: 'g1', title: 'Group A', date: '2026-12-07', time: '17:00' };
  for (const status of ['multiple_possible_lessons', 'needs_confirmation', 'strong_match', 'suggested_match']) {
    const out = await extractStructuredLessonContentForLesson({
      lesson: les,
      recordings: [{
        id: 'recX', suggestedLessonId: 'l1', matchStatus: status, detectedPartSlot: 'part1',
        recordingUrl: 'https://grain.com/share/recording/recX'
      } as any],
      providedPart1Transcript: 'Thema der Stunde: Akkusativ.',
      providedPart1AiNotes: ''
    });
    assert.deepEqual(out.sourceRecordingIds, [], `${status} recording must not be an extraction source`);
  }
  const confirmed = await extractStructuredLessonContentForLesson({
    lesson: les,
    recordings: [{
      id: 'recY', confirmedLessonId: 'l1', matchStatus: 'already_linked', detectedPartSlot: 'part1',
      recordingUrl: 'https://grain.com/share/recording/recY'
    } as any],
    providedPart1Transcript: 'Thema der Stunde: Akkusativ.',
    providedPart1AiNotes: ''
  });
  assert.deepEqual(confirmed.sourceRecordingIds, ['recY']);
  ok('extraction reads confirmed/auto recordings only');
}

// --- Composer validation ---
{
  const longHomework = parseLectureHomeworkOptions([
    'حل تمارين صفحة 12 ' + 'وكتابة الكلمات الجديدة ثلاث مرات '.repeat(6)
  ]);
  assert.equal(longHomework.length, 1);
  assert.ok(longHomework[0].length <= 150 && !longHomework[0].endsWith('مرا'), 'over-long homework trims at a word boundary');
}
assert.deepEqual(
  parseLectureTitleOptions(['Die Schule', 'Die Schule.', 'Der Bahnhof', 'Die Fahrkarte']),
  ['Die Schule', 'Der Bahnhof', 'Die Fahrkarte'],
  'punctuation variants dedupe'
);
ok('composer homework/title validation');

extractionGateTests().then(() => {
  console.log(`team26 grain matching: ${passed} groups passed`);
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
