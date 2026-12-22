/**
 * Review 12 — portal/Grain/WhatsApp/UI batch: problems 14, 15, 16, 21,
 * 22, 23, 24, 25, 26, 27.
 *
 * Behavioral where a pure seam exists (publisher snapshot, recording
 * link picker, invite-link resolver, Grain pairing); source pins for
 * the React wiring (deadline validation, dock badge, greeting tick,
 * retract retry, set-editor language).
 *
 * Run: npx tsx src/tests/review12Ui.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import { detectGrainTwoPartRecordingPairs } from '../services/grainService';
import {
  pickRecordingLinkFromMessageText,
  isZoomJoinLinkUrl,
  isPlaylistLinkUrl
} from '../utils/recordingLinkUtils';
import { resolveGroupInviteLink } from '../utils/reportCardShare';
import type { Group, Lesson, Student } from '../types';

(globalThis as any).__TEST_ENV__ = true;

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const student = { id: 'stu_r12', name: 'Test', groupId: 'grp_r12', status: 'active' } as Student;
const group = {
  id: 'grp_r12', name: 'Gruppe R12', grade: 'Grade 5', type: 'online',
  sessionCount: 4, startingSessionNumber: 1, paymentCycle: 'monthly', paymentModel: 'package'
} as unknown as Group;
const lesson = (over: Record<string, unknown>): Lesson =>
  ({
    id: 'les_r12', groupId: 'grp_r12', groupName: 'Gruppe R12', title: 'Lektion R12',
    date: '2026-12-04', time: '09:00', durationMinutes: 60, type: 'online',
    status: 'completed', ...over
  }) as unknown as Lesson;

const G1 = 'https://grain.com/share/rec_p1_r12';
const G2 = 'https://grain.com/share/rec_p2_r12';

// --- 14: part 1 only in grainMeta must reach parents -----------------------
check('14: portal publishes part 1 from grainMeta when report slot is empty', () => {
  const snap = buildParentPortalSnapshotForStudent(
    student, group,
    [lesson({
      report: { recordingLink2: G2 },
      grainMeta: {
        recordingId: 'rec_p1_r12', recordingUrl: G1,
        recordingIdPart2: 'rec_p2_r12', recordingUrlPart2: G2,
        shareAccessClassification: 'public_access_verified',
        shareAccessClassificationPart2: 'public_access_verified'
      }
    })],
    [group], []
  );
  const urls = (snap.recordings || []).map((r) => r.url);
  assert.deepEqual(urls, [G1, G2], 'both parts, part 1 first — not "part 2" alone');
});

// --- 21: Zoom join link never publishes as a recording ---------------------
check('21: Zoom join link with no Grain metadata is not published', () => {
  const snap = buildParentPortalSnapshotForStudent(
    student, group,
    [lesson({ report: { recordingLink: 'https://us02web.zoom.us/j/123456789?pwd=abc' } })],
    [group], []
  );
  assert.equal(snap.recordings?.length, 0);
});
check('21: a real Zoom cloud-recording link still publishes', () => {
  const rec = 'https://us02web.zoom.us/rec/share/abcdef';
  const snap = buildParentPortalSnapshotForStudent(
    student, group, [lesson({ report: { recordingLink: rec } })], [group], []
  );
  assert.deepEqual((snap.recordings || []).map((r) => r.url), [rec]);
});
check('21: join link in report slot falls back to grainMeta recording', () => {
  const snap = buildParentPortalSnapshotForStudent(
    student, group,
    [lesson({
      report: { recordingLink: 'https://zoom.us/j/123456789' },
      grainMeta: {
        recordingId: 'rec_p1_r12', recordingUrl: G1,
        shareAccessClassification: 'public_access_verified'
      }
    })],
    [group], []
  );
  assert.deepEqual((snap.recordings || []).map((r) => r.url), [G1]);
});

// --- 15: harvest never writes part-2 / playlist / join into part 1 ---------
check('15: picker skips part-2 (excluded), playlist and Zoom join links', () => {
  const text = [
    `🎥 الجزء الثاني: ${G2}`,
    'القناة: https://www.youtube.com/playlist?list=PLr12',
    'لينك الحصة: https://zoom.us/j/123456789',
    `التسجيل: ${G1}`
  ].join('\n');
  assert.equal(pickRecordingLinkFromMessageText(text, [G2]), G1);
  assert.equal(
    pickRecordingLinkFromMessageText(`فقط الجزء الثاني ${G2}`, [G2]),
    undefined,
    'only part 2 in text => nothing harvested into part 1'
  );
  assert.equal(
    pickRecordingLinkFromMessageText('https://www.youtube.com/watch?v=abc&list=PLr12'),
    undefined,
    'watch+list playlist link not harvested'
  );
  assert.equal(isZoomJoinLinkUrl('https://zoom.us/j/1'), true);
  assert.equal(isZoomJoinLinkUrl('https://zoom.us/rec/play/1'), false);
  assert.equal(isPlaylistLinkUrl('https://youtu.be/abc'), false);
  const modal = read('src/components/ArabicParentReportModal.tsx');
  assert.ok(modal.includes('lesson.grainMeta?.recordingUrlPart2'), 'modal excludes grainMeta part 2');
});

// --- 16: group invite link normalized/validated, honest failure ------------
check('16: schemeless invite normalizes; invalid stored link rejected', () => {
  assert.equal(
    resolveGroupInviteLink('chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv'),
    'https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv'
  );
  assert.equal(resolveGroupInviteLink('https://example.com/group'), '');
  const dispatch = read('src/components/WhatsAppDispatchQueueModal.tsx');
  assert.ok(dispatch.includes('resolveGroupInviteLink(storedGroupLink)'), 'dispatch validates');
  assert.ok(dispatch.includes('if (storedGroupLink && !groupLink)'), 'invalid stored link fails before open/confirm');
  const reminder = read('src/components/LessonReminderModal.tsx');
  assert.ok(reminder.includes('resolveGroupInviteLink(storedLink)'), 'reminder validates');
  assert.ok(reminder.includes('if (storedLink && !activeLink)'), 'invalid link fails honestly, no blank open');
});

// --- 27: >=3 candidates must not clobber pairings ---------------------------
check('27: three candidates pair symmetrically, third stays unpaired', () => {
  const mk = (id: string, hour: number, min: number) => ({
    id,
    title: 'Gruppe R12 Zoom Session',
    startDatetime: new Date(2026, 11, 1, hour, min).toISOString(),
    durationSeconds: 2400,
    durationMinutes: 40,
    recordingUrl: `https://grain.com/share/${id}`,
    sourcePlatform: 'zoom',
    matchStatus: 'automatically_matched' as const,
    confirmedLessonId: 'les_r12',
    suggestedLessonId: 'les_r12',
    candidates: [{ lessonId: 'les_r12' } as any],
    matchReasons: [],
    importedAt: new Date().toISOString()
  });
  const out = detectGrainTwoPartRecordingPairs({
    recordings: [mk('rec_a', 17, 0), mk('rec_b', 17, 40), mk('rec_c', 18, 20)] as any,
    lessons: [lesson({ id: 'les_r12', date: '2026-12-01', time: '17:00' })],
    groups: [group],
    students: [student]
  });
  const byId = new Map(out.map((r) => [r.id, r]));
  assert.equal(byId.get('rec_a')?.detectedPartSlot, 'part1');
  assert.equal(byId.get('rec_a')?.pairedRecordingId, 'rec_b');
  assert.equal(byId.get('rec_b')?.detectedPartSlot, 'part2', 'B not clobbered into part 1 of C');
  assert.equal(byId.get('rec_b')?.pairedRecordingId, 'rec_a', 'pairing symmetric');
  assert.notEqual(byId.get('rec_c')?.pairedRecordingId, 'rec_b');
  for (const r of out) {
    if (r.pairedRecordingId) {
      assert.equal(byId.get(r.pairedRecordingId)?.pairedRecordingId, r.id, `symmetric: ${r.id}`);
    }
  }
});

// --- Source pins: 22, 23, 24, 25, 26 ---------------------------------------
check('22: homework deadline empty/past blocks creation', () => {
  const src = read('src/shared/components/LernstudioHomeworkModal.tsx');
  assert.ok(src.includes('if (hasDeadline) {'), 'validation runs when deadline enabled');
  assert.ok(src.includes('لم تختر تاريخ التسليم'), 'empty date honest message');
  assert.ok(src.includes('deadlineDate < todayLocal'), 'past date blocked');
  assert.ok(src.includes('type="date"') && src.includes('min={'), 'date input floored at today');
});
check('23: dock badge tracks seen cycle ids, not a count', () => {
  const src = read('src/components/BottomNav.tsx');
  assert.ok(src.includes('seenDueIds'), 'seen ids state');
  assert.ok(!src.includes('seenDueCount'), 'count baseline gone');
  // Integrator: zero-amount cycles also excluded from the badge.
  // Pin updated (R37): amountDue is read via parseHumanNumber
  // (string/Arabic-numeral amounts count, 0/boolean never), ids are
  // trimmed + deduped, then unseen ids are counted — stronger.
  assert.ok(src.includes('dueCycles.filter((c) => parseHumanNumber(c.amountDue) > 0)'), 'unread excludes 0-amount');
  assert.ok(src.includes('.filter((id) => !seenDueIds.has(id)).length'), 'unread = unseen ids');
});
check('24: header greeting recomputes on tick + visibility', () => {
  const src = read('src/components/Header.tsx');
  assert.ok(src.includes('const [cairoHour, setCairoHour] = useState(getCairoHour)'));
  assert.ok(src.includes('setInterval(check, 60000)'));
  assert.ok(src.includes("addEventListener('visibilitychange'"));
  assert.ok(src.includes('[_t, cairoHour]') && src.includes('[_t, teacherFirstName, cairoHour]'));
});
check('25: mirror-retract failure has a real retry path', () => {
  const src = read('src/components/GrainRecordingsLibraryView.tsx');
  assert.ok(src.includes('retryRetract'), 'failed segments kept on the notice');
  assert.ok(src.includes('handleRetryRetract'), 'retry handler');
  assert.ok(!src.includes('try deleting it again'), 'impossible advice removed');
  assert.ok(!src.includes('حاول حذفه مرة أخرى'), 'impossible advice removed (ar)');
});
check('26: set editor receives the UI language', () => {
  const src = read('src/shared/components/LernstudioView.tsx');
  const idx = src.indexOf('<LernstudioSetEditorModal');
  assert.ok(idx >= 0 && src.slice(idx, idx + 900).includes('language={language}'));
});

console.log(`\nreview12Ui: ${passed} checks passed`);
