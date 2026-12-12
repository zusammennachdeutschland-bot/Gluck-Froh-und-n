import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { saveDiscoveredGrainRecordings, loadDiscoveredGrainRecordings } from '../services/grainService.js';
import { filterGrainLibraryEntries } from '../services/grainRecordingStatus.js';
import { detectMeetingLinkPlatform } from '../utils/groupPlatformUtils.js';

// Karma Amir / Asser_Samy 2026-12-10 night: Grain "not ready", recordings
// page stale (Zuletzt 20:13, top item 05 Dec), manual first title pick,
// Meet link labelled Zoom-Link.

const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), 'utf8');
const picker = read('src/components/GrainTitlePicker.tsx');
const library = read('src/components/GrainRecordingsLibraryView.tsx');
const matcher = read('src/components/GrainLessonMatcherPanel.tsx');
const modal = read('src/components/LessonControlModal.tsx');
// Since the Grain split (2026-12-11), the implementation lives in
// src/services/grain/*.ts with grainService.ts as a facade; check the split
// code as one combined source.
const svc = ['src/services/grainService.ts', 'src/services/grain/types.ts', 'src/services/grain/storage.ts', 'src/services/grain/api.ts', 'src/services/grain/library.ts', 'src/services/grain/matching.ts', 'src/services/grain/aiNotes.ts'].map((f) => read(f)).join('\n');

// 2026-12-11 rebuild: NO title auto-apply at all — nothing from Grain is
// ever written into the report without Abdo's tap on the lecture-option
// lists. The picker only fetches the recording + shows the options.
assert.ok(!picker.includes('handlePick(top, { auto: true })'), 'no title auto-apply');
assert.ok(!picker.includes('manualPickRef'), 'no manual-pick tracking for titles');
assert.ok(!picker.includes('previousSummaryTextAr'), 'no title-line replacement logic');
assert.ok(picker.includes('onApplyLectureTitle'), 'German title-picker tap applies the chosen title');
assert.ok(!picker.includes('composedEvalKeyRef'), 'no personalize tracking — the summary paragraph is gone');
assert.ok(!modal.includes('prev.replace(previousSummaryTextAr, summaryTextAr)'), 'no title-line replacement in the modal');

// Recent-sync cache without this lesson must not delay recognition.
assert.ok(picker.includes('findTrustedGrainRecordingForLesson(cachedRecordings, selectedLesson)'), 'cache miss forces fresh sync');
// Part 2 arriving late keeps re-checking; draft failure retries.
assert.ok(picker.includes("'part2-pending'"), 'part2-pending retry outcome');
assert.ok(picker.includes('Transient draft failure: keep retrying'), 'draft failure retries');

// Recordings page auto-syncs on open when stale + refreshes on focus.
assert.ok(library.includes('autoSyncOnOpenRef'), 'library auto-sync on open');
assert.ok(library.includes("window.addEventListener('focus', onFocus)"), 'library refreshes on focus');

// Sorting: save sorts newest-first before cap; filter returns newest first.
assert.ok(svc.includes('sortedNewestFirst'), 'saveDiscovered sorts before cap');
const mk = (id: string, d: string): any => ({
  id, title: id, startDatetime: d, durationSeconds: 2400, durationMinutes: 40,
  recordingUrl: `https://grain.com/share/recording/${id}`, sourcePlatform: 'zoom',
  matchStatus: 'automatically_matched', confidenceScore: 90, matchReasons: [], candidates: [],
  lastSyncedAt: '2026-12-10T20:00:00Z'
});
saveDiscoveredGrainRecordings([mk('old', '2026-12-05T09:00:00'), mk('new', '2026-12-10T21:00:00'), mk('mid', '2026-12-08T10:00:00')]);
assert.deepEqual(loadDiscoveredGrainRecordings().map((r) => r.id), ['new', 'mid', 'old'], 'stored recordings newest first');

const entries: any[] = [
  { id: 'a', title: 'A', startDatetime: '2026-12-05T09:00:00', dateYmd: '2026-12-05', lifecycleStatus: 'received', recognition: {}, participantNames: [] },
  { id: 'b', title: 'B', startDatetime: '2026-12-10T21:00:00', dateYmd: '2026-12-10', lifecycleStatus: 'received', recognition: {}, participantNames: [] }
];
assert.deepEqual(
  filterGrainLibraryEntries(entries, {}).map((e) => e.id),
  ['b', 'a'],
  'library entries newest first regardless of input order'
);

// Meet label follows detected platform, never stored field.
assert.equal(detectMeetingLinkPlatform('https://meet.google.com/abc-defg-hij'), 'meet');
assert.ok(matcher.includes('meetingPlatformName'), 'matcher label from detected platform');
assert.ok(!matcher.includes("'Zoom-Link — vom Programm, nicht von dir'"), 'no hardcoded Zoom-Link label');
assert.ok(modal.includes("detectMeetingLinkPlatform(canonicalZoomStatus.url) === 'meet'"), 'open-link button label follows platform');

console.log('grainNotRecognized20261210 PASS');

// Direct WhatsApp share to parent chat, share sheet only as fallback.
import { whatsappDirectPhone } from '../utils/whatsappSend.js';
assert.equal(whatsappDirectPhone('01012345678'), '201012345678');
assert.equal(whatsappDirectPhone('@username'), '');
assert.equal(whatsappDirectPhone(''), '');
const share = read('src/utils/reportCardShare.ts');
assert.ok(share.includes('shareImageToWhatsAppChat'), 'direct WhatsApp intent tried first');
assert.ok(share.includes('falling back to share sheet'), 'share sheet only as fallback');
const plugin = read('android/app/src/main/java/com/glueck/app/WhatsAppDirectSharePlugin.java');
assert.ok(plugin.includes('com.whatsapp.w4b') && plugin.includes('@s.whatsapp.net'), 'w4b first + jid extra');
assert.ok(read('android/app/src/main/AndroidManifest.xml').includes('com.whatsapp.w4b'), 'manifest queries whatsapp packages');
console.log('whatsapp direct share PASS');
