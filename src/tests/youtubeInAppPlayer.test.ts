import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildYoutubeEmbedUrl } from '../shared/recordingMirrorCore.js';
import { evaluateRecordingMatchAgainstLessons } from '../services/grainService.js';

// In-app YouTube player (2026-12-09) + standardized-session auto-confirm:
// Abdo wants a player inside the teacher app when the YouTube mirror is
// complete, and asked why 'Saturday - 21:00 - Adam Ramy und Mohamed
// Osama' (Dec 5, 21:03) stays Prüfung nötig when the app created the
// Zoom link and name+time are clear.

console.log('--- Running YouTube In-App Player + Session Auto-Confirm Tests ---');

// --- embed URL builder ---
assert.equal(
  buildYoutubeEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
  'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&autoplay=1'
);
assert.equal(
  buildYoutubeEmbedUrl('https://youtu.be/dQw4w9WgXcQ?t=30'),
  'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&autoplay=1'
);
assert.equal(
  buildYoutubeEmbedUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ'),
  'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&autoplay=1'
);
assert.equal(buildYoutubeEmbedUrl('https://example.com/watch?v=dQw4w9WgXcQ'), '');
assert.equal(buildYoutubeEmbedUrl('https://www.youtube.com/watch?v=bad id!'), '');
assert.equal(buildYoutubeEmbedUrl(''), '');
assert.equal(buildYoutubeEmbedUrl(null), '');

// --- player wiring pins ---
const viewSrc = fs.readFileSync(
  path.resolve(process.cwd(), 'src/components/GrainRecordingsLibraryView.tsx'),
  'utf8'
);
assert.ok(viewSrc.includes('buildYoutubeEmbedUrl'), 'library must build embed URLs');
assert.ok(viewSrc.includes('youtube-nocookie') || viewSrc.includes('embedUrl'), 'player iframe');
assert.ok(/<iframe[\s\S]{0,600}allowFullScreen/.test(viewSrc), 'embedded iframe player');
assert.ok(viewSrc.includes('onPlayYoutube'), 'chip/card play opens in-app player');

// --- standardized session auto-confirm (no lesson row) ---
const group: any = {
  id: 'grp_adam',
  name: 'Adam Ramy und Mohamed Osama',
  type: 'online',
  zoomLink: 'https://zoom.us/j/12345678901',
  schedules: [{ day: 'Saturday', time: '21:00' }]
};
const session: any = {
  id: 'sess_adam_sat',
  groupId: 'grp_adam',
  groupNameSnapshot: 'Adam Ramy und Mohamed Osama',
  weekday: 6,
  weekdayName: 'Saturday',
  startTime: '21:00',
  durationMinutes: 60,
  timezone: 'Africa/Cairo',
  recurrence: 'weekly',
  sessionCode: 'ADAM-SAT-2100',
  standardizedTitle: 'Saturday - 21:00 - Adam Ramy und Mohamed Osama',
  zoomMeetingId: '12345678901',
  zoomJoinUrl: 'https://zoom.us/j/12345678901',
  calendarEventUid: 'gluck-session-sess_adam_sat@glueck.app'
};
const rec = (extra: Record<string, unknown> = {}) => ({
  id: 'rec_adam',
  title: 'Saturday - 21:00 - Adam Ramy und Mohamed Osama',
  startDatetime: new Date(2026, 11, 5, 21, 3).toISOString(),
  durationSeconds: 40 * 60,
  recordingUrl: 'https://grain.com/share/recording/adam',
  sourcePlatform: 'zoom',
  ...extra
});
assert.equal(new Date(2026, 11, 5).getDay(), 6, 'Dec 5 2026 is Saturday');

const evalWith = (r: any, lessons: any[] = [], groups: any[] = [group], sessions: any[] = [session]) =>
  evaluateRecordingMatchAgainstLessons(r, lessons, groups, [], [], undefined, sessions, []);

// App-created Zoom link/id + exact standardized title, no lesson row yet.
const byZoom = evalWith(rec({ zoomMeetingUrl: 'https://zoom.us/j/12345678901' }));
assert.equal(byZoom.matchStatus, 'automatically_matched', 'zoom id + title auto-confirms');
assert.equal(byZoom.matchedGroupId, 'grp_adam');
assert.equal(byZoom.matchedSessionId, 'sess_adam_sat');

// Grain does not expose the Zoom id: exact title + slot within tolerance.
const byTitle = evalWith(rec());
assert.equal(byTitle.matchStatus, 'automatically_matched', 'exact title + slot auto-confirms');
assert.equal(byTitle.matchedSessionId, 'sess_adam_sat');

// Conflicting Zoom id (another meeting) must NOT auto-confirm.
const conflict = evalWith(rec({ zoomMeetingUrl: 'https://zoom.us/j/99999999999' }));
assert.notEqual(conflict.matchStatus, 'automatically_matched', 'conflicting zoom id held');

// Ambiguous: two groups/sessions with identical standardized title.
const group2 = { ...group, id: 'grp_other', zoomLink: 'https://zoom.us/j/22222222222' };
const session2 = { ...session, id: 'sess_other', groupId: 'grp_other', zoomMeetingId: '22222222222' };
const ambiguous = evalWith(rec(), [], [group, group2], [session, session2]);
assert.notEqual(ambiguous.matchStatus, 'automatically_matched', 'ambiguous title held');

// Far from slot start: no auto-confirm on title alone.
const far = evalWith({ ...rec(), startDatetime: new Date(2026, 11, 5, 23, 30).toISOString() });
assert.notEqual(far.matchStatus, 'automatically_matched', 'outside tolerance held');

// Cancelled lesson that day/slot: never auto-confirm (hidden instead).
const cancelled: any = {
  id: 'les_cancelled', groupId: 'grp_adam', groupName: group.name,
  date: '2026-12-05', time: '21:00', status: 'cancelled', type: 'online',
  durationMinutes: 60, title: group.name
};
const cancelledEval = evalWith(rec(), [cancelled]);
assert.notEqual(cancelledEval.matchStatus, 'automatically_matched', 'cancelled lesson not auto');
assert.equal(cancelledEval.cancelledLessonId, 'les_cancelled');

console.log('✅ youtubeInAppPlayer tests passed');
