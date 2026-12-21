import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { findTrustedGrainRecordingForLesson } from '../components/GrainTitlePicker.js';
import {
  resolveRecordingUrlWithMirror,
  resolveYoutubePlaylistUrl,
  formatReportChannelLinks,
  parseRecordingMirrorDoc
} from '../shared/recordingMirrorCore.js';
import {
  extractTelegramInviteLink,
  unanimousTelegramInviteLink
} from '../shared/telegramChannelLink.js';
import { resolveReportRecordingLinkAdoption } from '../components/LessonControlModal.js';
import { buildReportCardData, buildReportCardSvg } from '../utils/reportCardImage.js';

// Grain link not auto-entering the report (Abdo 2026-12-10, Zoom lesson).
// Pins: (1) sync pages until cursor exhausted (20 cap, not 3/5) because
// Grain lists oldest-first in the 7-day window; (2) standardized-session
// auto-confirm without suggestedLessonId is trusted for the matching
// group/date/slot only; (3) transient sync errors retry.

const lesson = { id: 'les1', groupId: 'g1', date: '2026-12-10', time: '17:30' };
const base: any = {
  id: 'rec1',
  title: 'Thursday - 17:30 - Bana',
  startDatetime: '2026-12-10T17:31:00',
  durationSeconds: 2400,
  durationMinutes: 40,
  recordingUrl: 'https://grain.com/share/recording/rec1',
  sourcePlatform: 'zoom',
  matchStatus: 'automatically_matched',
  matchedGroupId: 'g1',
  matchedSessionId: 'sess1',
  confidenceScore: 96,
  matchReasons: [],
  candidates: [],
  lastSyncedAt: '2026-12-10T18:00:00Z'
};

assert.equal(
  findTrustedGrainRecordingForLesson([base], lesson)?.id,
  'rec1',
  'standardized-session auto-confirm fills this lesson'
);
assert.equal(
  findTrustedGrainRecordingForLesson(
    [{ ...base, startDatetime: '2026-12-10T18:12:00' }],
    lesson
  )?.id,
  'rec1',
  'part-2 offset auto-confirm fills this lesson'
);
assert.equal(
  findTrustedGrainRecordingForLesson([{ ...base, matchedGroupId: 'g2' }], lesson),
  undefined,
  'other group never inherits'
);
assert.equal(
  findTrustedGrainRecordingForLesson(
    [{ ...base, startDatetime: '2026-12-10T19:30:00' }],
    lesson
  ),
  undefined,
  'same group another slot never inherits'
);
assert.equal(
  findTrustedGrainRecordingForLesson(
    [{ ...base, startDatetime: '2026-12-09T17:31:00' }],
    lesson
  ),
  undefined,
  'another date never inherits'
);
assert.equal(
  findTrustedGrainRecordingForLesson(
    [{ ...base, matchStatus: 'needs_confirmation', matchedSessionId: undefined }],
    lesson
  ),
  undefined,
  'unconfirmed suggestion never fills'
);
assert.equal(
  findTrustedGrainRecordingForLesson(
    [{ ...base, suggestedLessonId: 'les1', matchedGroupId: undefined, matchedSessionId: undefined }],
    lesson
  )?.id,
  'rec1',
  'direct automatically_matched suggestion still fills'
);

const svc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/grainService.ts'), 'utf8');
// Review16 #16: incremental sync still bounded at 20 pages; only the
// explicit "Import all pages" (forceFull) path may page to 500.
assert.ok(
  svc.includes('export const GRAIN_INCREMENTAL_MAX_PAGES = 20;') &&
    svc.includes('export const GRAIN_FULL_IMPORT_MAX_PAGES = 500;') &&
    // Integrator: the clamp moved into resolveGrainSyncMaxPages and
    // reads the requested count; bounds are unchanged (20 / 500).
    svc.includes('Math.min(GRAIN_INCREMENTAL_MAX_PAGES, Math.max(1, requested || GRAIN_INCREMENTAL_MAX_PAGES))') &&
    svc.includes('const maxPages = resolveGrainSyncMaxPages(options.forceFull, options.maxPages);'),
  'sync pages to cursor exhaustion bounded at 20 (500 only for full import)'
);
const picker = fs.readFileSync(
  path.resolve(process.cwd(), 'src/components/GrainTitlePicker.tsx'),
  'utf8'
);
assert.ok(picker.includes("'sync-error'"), 'transient sync error outcome exists');
assert.ok(
  picker.includes("outcome === 'sync-error'"),
  'transient sync error schedules the 2-minute retry'
);


// --- Sent report text: recognized Grain Teil 1+2 must appear even when
// the form field is empty or holds the Zoom join URL (screenshot case).
const grain1 = 'https://grain.com/share/recording/aaa';
const grain2 = 'https://grain.com/share/recording/bbb';
assert.equal(
  resolveRecordingUrlWithMirror({ currentUrl: '', grainRecordingUrl: grain1, grainRecordingId: 'r1', mirrors: new Map() }),
  grain1, 'empty field falls back to recognized Grain Teil 1');
assert.equal(
  resolveRecordingUrlWithMirror({ currentUrl: 'https://us02web.zoom.us/j/123456789?pwd=x', grainRecordingUrl: grain2, grainRecordingId: 'r2', mirrors: new Map() }),
  grain2, 'Zoom join URL in field falls back to recognized Grain Teil 2');
assert.equal(
  resolveRecordingUrlWithMirror({ currentUrl: 'https://www.youtube.com/watch?v=abc', grainRecordingUrl: grain1, grainRecordingId: 'r1', mirrors: new Map() }),
  'https://www.youtube.com/watch?v=abc', 'teacher-typed link never overwritten');
assert.equal(
  resolveRecordingUrlWithMirror({ currentUrl: '', grainRecordingUrl: '', grainRecordingId: 'r1', mirrors: new Map() }),
  '', 'nothing recognized -> empty, never invented');

// LessonControl open-form adoption pins.
assert.equal(resolveReportRecordingLinkAdoption('', grain1), grain1);
assert.equal(resolveReportRecordingLinkAdoption('https://zoom.us/j/123', grain1), grain1);
assert.equal(resolveReportRecordingLinkAdoption('https://grain.com/share/recording/teacher', grain1), null);

// --- Telegram + YouTube channel lines with emojis (Abdo 2026-12-10).
const tgDoc = { families: { s1: { inviteLink: 'https://t.me/+abc' }, s2: { inviteLink: 'https://t.me/+abc' } } };
assert.equal(extractTelegramInviteLink(tgDoc, 's1'), 'https://t.me/+abc');
assert.equal(extractTelegramInviteLink(tgDoc, 'missing'), '');
assert.equal(unanimousTelegramInviteLink(tgDoc, ['s1', 's2']), 'https://t.me/+abc');
assert.equal(
  unanimousTelegramInviteLink({ families: { s1: { inviteLink: 'https://t.me/+a' }, s2: { inviteLink: 'https://t.me/+b' } } }, ['s1', 's2']),
  '', 'differing family invites never leak into bulk report');
const mirrorDoc = parseRecordingMirrorDoc('r1', {
  status: 'complete', youtubeUrl: 'https://www.youtube.com/watch?v=abc',
  providers: { youtube: { videoId: 'abc', url: 'https://www.youtube.com/watch?v=abc', playlistId: 'PLtest123456', status: 'complete' } }
});
assert.ok(mirrorDoc);
const mirrors = new Map([['r1', mirrorDoc!]]);
assert.equal(resolveYoutubePlaylistUrl(mirrors, ['r1']), 'https://www.youtube.com/playlist?list=PLtest123456');
assert.equal(resolveYoutubePlaylistUrl(new Map(), ['r1']), '', 'no stored playlist -> omitted');
const channelAr = formatReportChannelLinks({ telegramUrl: 'https://t.me/+abc', youtubeUrl: 'https://www.youtube.com/playlist?list=PLtest123456', lang: 'ar' });
assert.ok(channelAr.includes('✈️ قناة التيليجرام: https://t.me/+abc'));
assert.ok(channelAr.includes('▶️ قناة اليوتيوب: https://www.youtube.com/playlist?list=PLtest123456'));
assert.equal(formatReportChannelLinks({ telegramUrl: '', youtubeUrl: '', lang: 'ar' }), '');
assert.equal(formatReportChannelLinks({ telegramUrl: 'https://evil.example/x', youtubeUrl: 'https://evil.example/y', lang: 'ar' }), '');

// Modal wiring: channel section appended in bulk + individual + clean.
const modal = fs.readFileSync(path.resolve(process.cwd(), 'src/components/ArabicParentReportModal.tsx'), 'utf8');
assert.ok(modal.includes("channelLinksSection('ar', true)"), 'bulk Arabic report carries channel links');
assert.ok(modal.includes("channelLinksSection('ar', false)"), 'individual Arabic report carries channel links');
assert.ok(modal.includes('lesson.grainMeta?.recordingUrl'), 'report init falls back to grainMeta');


// --- Report card image data mapping (v2 navy+gold).
const card = buildReportCardData({
  title: 'Bana, Arwa und Layan', dateLabel: 'الخميس 10/12/2026', grade: 5,
  isOnline: true, topic: 'Akkusativ + Wortschatz',
  homework: 'حل تدريبات الدرس', presentCount: 5, totalCount: 5,
  homeworkDoneCount: 4, homeworkTotalCount: 5, averageScore10: 8
});
assert.equal(card.gradeLabel, 'Grade 5');
assert.equal(card.modeLabel, 'أونلاين');
// Abdo 2026-12-11: no word pills on the card — no `words` field at all.
assert.ok(!('words' in card), 'card data carries no words');
assert.equal(card.attendanceLabel, '5 / 5');
assert.equal(card.homeworkPctLabel, '80%');
assert.equal(card.stars, 4);
assert.equal(card.ratingLabel, 'جيد جداً');
const svg = buildReportCardSvg(card);
assert.ok(svg.includes('تقرير الحصة') && svg.includes('Akkusativ'));
assert.ok(!svg.includes('die Nummer') && svg.includes('✈ Telegram'));
const emptyCard = buildReportCardData({ title: '', isOnline: false });
assert.equal(emptyCard.modeLabel, 'حضوري');
assert.equal(emptyCard.stars, 0);
assert.ok(!buildReportCardSvg(emptyCard).includes('NaN'));
// Offline lessons have no recordings: no Telegram/YouTube/Grain footer
// on the card and no channel links in the report text (2026-12-15).
const offlineSvg = buildReportCardSvg(emptyCard);
assert.ok(!offlineSvg.includes('Telegram') && !offlineSvg.includes('YouTube') && !offlineSvg.includes('Grain'), 'offline card hides recordings footer');
assert.ok(!offlineSvg.includes('التسجيل واللينكات'), 'offline card hides recordings line');
assert.ok(svg.includes('التسجيل واللينكات'), 'online card keeps recordings footer');
assert.ok(modal.includes("isOfflineLesson ? '' : formatReportChannelLinks"), 'offline report text hides channel links');
assert.ok(modal.includes('handleShareReportCard'), 'report modal wires card share button');

console.log('grainReportLink20261210: all checks passed');
