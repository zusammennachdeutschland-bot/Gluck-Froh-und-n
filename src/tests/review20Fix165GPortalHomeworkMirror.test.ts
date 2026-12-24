// FIX165 team G: review teams 09 (portal), 10 (homework), 30 (mirror UI).
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cairoTodayYmd, pickUpcomingPortalNextLessons, portalLessonYmd } from '../api/expressApp';
import { normalizeParentPortalDto } from '../shared/parentPortalTypes';
import {
  buildSeparatedHomeworkTrackingLists,
  isHomeworkFollowUpDismissed,
  markHomeworkFollowUpDismissed
} from '../utils/homeworkFollowUpUtils';
import { preloadHomeworkLinkModule } from '../utils/lessonHomeworkLinkUtils';
await preloadHomeworkLinkModule(); // Bundle E: homework chunk on demand
import {
  getRecordingProviderStatus,
  parseRecordingMirrorDoc
} from '../shared/recordingMirrorCore';

let checks = 0;
const ok = (cond: unknown, msg: string) => { assert.ok(cond, msg); checks++; };
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

// --- 09 P2: stale next lesson self-heals to the following future one ---
ok(cairoTodayYmd(new Date('2026-12-18T22:30:00.000Z')) === '2026-12-19', 'Cairo date ahead of UTC late evening');
ok(portalLessonYmd('2026-12-20') === '2026-12-20', 'ISO date');
ok(portalLessonYmd('20.12.2026') === '2026-12-20', 'DMY date');
ok(portalLessonYmd('') === '', 'empty date');
const picked = pickUpcomingPortalNextLessons(
  [{ date: '2026-12-14' }, { date: '2026-12-21' }, { date: '2026-12-28' }],
  { date: '2026-12-14' },
  '2026-12-18'
);
ok(picked.length === 1 && picked[0].date === '2026-12-21', 'past entry dropped, next future shown');
ok(pickUpcomingPortalNextLessons([{ date: '2026-12-18' }], null, '2026-12-18').length === 1, 'today stays');
ok(pickUpcomingPortalNextLessons([{ date: '2026-12-14' }], { date: '2026-12-14' }, '2026-12-18').length === 0, 'all past -> none');
ok(pickUpcomingPortalNextLessons([], { date: '2026-12-25' }, '2026-12-18')[0].date === '2026-12-25', 'future fallback used');
ok(pickUpcomingPortalNextLessons([{ date: '' }], { date: '2026-12-25' }, '2026-12-18')[0].date === '2026-12-25', 'dateless row does not block fallback');

// --- 09 minor: DTO normalization drops dateless next-lesson rows ---
const dto = normalizeParentPortalDto({
  student: { name: 'Kid' },
  nextLesson: { date: '', time: '15:00', type: 'online', title: 'X' },
  nextLessons: [
    { date: '', time: '', type: '', title: '' },
    { date: '2026-12-21', time: '15:00', type: 'online', title: 'Y' }
  ]
});
ok(dto !== null && dto.nextLesson === null, 'dateless nextLesson -> null');
ok(dto?.nextLessons?.length === 1 && dto.nextLessons[0].date === '2026-12-21', 'dateless nextLessons row dropped');

// --- 09 P3: homework dedupe keeps newest (builder + DTO source) ---
const publisher = read('src/services/parentPortalSnapshotPublisher.ts');
ok(publisher.includes('seenHomeworkAssignmentIds'), 'builder dedupes by assignmentId');
const express = read('src/api/expressApp.ts');
ok(express.includes('if (!rowsByAssignmentId.has(dtoRow.assignmentId))'), 'DTO keeps first (newest) row');

// --- 10 P2: deadline extension reopens auto-closed (source) ---
const storage = read('src/shared/homeworkStorageSync.ts');
ok(storage.includes('isHomeworkAutoClosedAfterDueDate(existing)'), 'reopen only when closure was date-derived');
ok(storage.includes("updated.status = 'active'"), 'metadata edit reopens');

// --- 10 P2/P3: standalone dismissal + not_found expiry ---
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() { return store.size; }
};
const now = new Date('2026-12-18T10:00:00');
const mkHw = (over: any): any => ({
  id: 'hw1', title: 'HW', ownerUid: 'u1', status: 'active',
  createdAt: '2026-12-17T10:00:00.000Z', groupId: 'all', ...over
});
const standaloneParams = (assignments: any[], lessons: any[] = []): any => ({
  lessons, groups: [], students: [], assignments, submissions: [],
  currentOwnerUid: 'u1', now
});
let lists = buildSeparatedHomeworkTrackingLists(standaloneParams([mkHw({ id: 'hwStandalone' })]));
ok(lists.onlineFollowUps.some((i) => i.assignmentId === 'hwStandalone'), 'standalone listed before Mark Done');
markHomeworkFollowUpDismissed('hwStandalone');
ok(isHomeworkFollowUpDismissed('hwStandalone'), 'dismissed marker persisted');
lists = buildSeparatedHomeworkTrackingLists(standaloneParams([mkHw({ id: 'hwStandalone' })]));
ok(!lists.onlineFollowUps.some((i) => i.assignmentId === 'hwStandalone'), 'standalone gone after Mark Done');

// Linked not_found: old lesson hidden, recent lesson still shown.
const mkLesson = (id: string, date: string): any => ({
  id, groupId: 'g1', groupName: 'G1', title: 'L', date, time: '15:00',
  durationMinutes: 60, status: 'completed', type: 'online',
  report: { studentAttendance: {}, onlineHomeworkAssignmentId: 'hwMissing', onlineHomeworkTitle: 'HW' }
});
const group: any = { id: 'g1', name: 'G1', status: 'active' };
lists = buildSeparatedHomeworkTrackingLists({
  ...standaloneParams([], [mkLesson('lOld', '2026-11-01')]), groups: [group]
});
ok(lists.onlineFollowUps.length === 0, 'old not_found link expires from follow-up');
lists = buildSeparatedHomeworkTrackingLists({
  ...standaloneParams([], [mkLesson('lNew', '2026-12-17')]), groups: [group]
});
ok(lists.onlineFollowUps.length === 1, 'recent not_found link still shown');

// --- 10 P2: private recipients id-only (source) ---
const modal = read('src/components/HomeworkFollowUpModal.tsx');
ok(modal.includes('privateStudentId'), 'private scope resolves one studentId');
ok(modal.includes('privateNameMatches.length === 1'), 'name fallback only when unique');
ok(modal.includes("startsWith('online_hw_lesson_')"), 'Mark Done handles synthetic lesson');
ok(modal.includes('markHomeworkFollowUpDismissed(assignmentId)'), 'Mark Done persists dismissal');

// --- 30 P3: processingAttempts / willRetry ---
const mirror = parseRecordingMirrorDoc('rec1', {
  status: 'failed',
  providers: {
    youtube: { status: 'failed', processingAttempts: 1 },
    dailymotion: { status: 'failed', processingAttempts: 3 }
  }
});
ok(mirror?.youtubeStatus?.processingAttempts === 1, 'attempts parsed (youtube)');
const yt = getRecordingProviderStatus(mirror, 'youtube');
ok(yt.status === 'failed' && yt.willRetry === true, 'attempts < 3 will retry');
const dm = getRecordingProviderStatus(mirror, 'dailymotion');
ok(dm.status === 'failed' && dm.willRetry === false, 'attempts >= 3 terminal');
const legacy = parseRecordingMirrorDoc('rec2', {
  providers: { youtube: { status: 'failed' } }
});
ok(getRecordingProviderStatus(legacy, 'youtube').willRetry === true, 'no attempts -> not terminal (runner rule)');

// --- 30 P3: chips apply ignored locally on DM/TG; willRetry labels ---
const library = read('src/components/GrainRecordingsLibraryView.tsx');
ok(library.includes('const dmIgnored ='), 'DM chip local ignored');
ok(library.includes('const tgIgnored ='), 'TG chip local ignored');
ok(library.includes('ytStatus.willRetry'), 'YT will-retry label/button');
ok(library.includes('dmStatus.willRetry'), 'DM will-retry label');

// --- 30 P3: Telegram parser (Part N) parity (source; python test runs separately) ---
const telegram = read('scripts/telegram-mirror.py');
// TEST-FIX2 stale pin: pattern gained [\s-] ((Part-2) also terminal);
// verified parse_standardized_title('Monday - 16:00 - Julia Ali (Part 2)') === null.
ok(telegram.includes('\\(Part[\\s-]\\d+\\)\\s*$'), 'telegram parser rejects (Part N) group');

console.log(`review20Fix165GPortalHomeworkMirror: ${checks} checks passed`);
