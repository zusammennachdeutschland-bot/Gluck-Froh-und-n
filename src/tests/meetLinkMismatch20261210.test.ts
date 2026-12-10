import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  detectMeetingLinkPlatform,
  getGroupMeetingLink,
  getGroupOnlinePlatform,
  isMeetGroup,
} from '../utils/groupPlatformUtils';
import { resolveCanonicalZoomLinkStatus } from '../services/zoomSessionStandardizer';

let checks = 0;
const ok = (cond: unknown, msg: string) => { assert.ok(cond, msg); checks++; };
const eq = (a: unknown, b: unknown, msg: string) => { assert.equal(a, b, msg); checks++; };

const MEET = 'https://meet.google.com/abc-defg-hij';
const ZOOM = 'https://zoom.us/j/123456789';

eq(detectMeetingLinkPlatform(MEET), 'meet', 'meet domain detected');
eq(detectMeetingLinkPlatform(ZOOM), 'zoom', 'zoom domain detected');
eq(detectMeetingLinkPlatform('https://example.com/x'), null, 'unknown domain null');

// The reported case: toggle Zoom, permanent Zoom-Link field holds a Meet link.
const mismatch = { id: 'g1', type: 'online', onlinePlatform: 'zoom', zoomLink: MEET, meetLink: '' } as any;
eq(getGroupOnlinePlatform(mismatch), 'meet', 'meet link in zoom field => meet platform');
ok(isMeetGroup(mismatch), 'mismatch group is meet (no Zoom auto-create)');
eq(getGroupMeetingLink(mismatch), MEET, 'reminder link is the permanent meet link as-is');

// Vice versa.
const mismatch2 = { id: 'g2', type: 'online', onlinePlatform: 'meet', zoomLink: '', meetLink: ZOOM } as any;
eq(getGroupOnlinePlatform(mismatch2), 'zoom', 'zoom link in meet field => zoom platform');
eq(getGroupMeetingLink(mismatch2), ZOOM, 'zoom link used as-is');

// Normal groups unchanged.
eq(getGroupOnlinePlatform({ onlinePlatform: 'zoom', zoomLink: ZOOM, meetLink: '' } as any), 'zoom', 'zoom group stays zoom');
eq(getGroupMeetingLink({ onlinePlatform: 'zoom', zoomLink: ZOOM, meetLink: '' } as any), ZOOM, 'zoom link kept');
eq(getGroupOnlinePlatform({ onlinePlatform: 'meet', zoomLink: ZOOM, meetLink: MEET } as any), 'meet', 'meet group stays meet');
eq(getGroupMeetingLink({ onlinePlatform: 'meet', zoomLink: ZOOM, meetLink: MEET } as any), MEET, 'meet link kept');
// R1-24 preserved: meet group, no meet link, stale zoom link => no link.
eq(getGroupMeetingLink({ onlinePlatform: 'meet', zoomLink: ZOOM, meetLink: '' } as any), '', 'R1-24 no stale zoom fallback');
// Legacy unset platform, meet link only => meet.
eq(getGroupOnlinePlatform({ meetLink: MEET, zoomLink: '' } as any), 'meet', 'legacy meet-only group is meet');

// Canonical resolver (reminder/dispatch/morning path): mismatch group
// resolves to the Meet link even with an auto-created Zoom session present.
const status = resolveCanonicalZoomLinkStatus({
  group: mismatch,
  groupId: 'g1',
  lesson: { groupId: 'g1', type: 'online', date: '2026-12-10', time: '18:30' } as any,
  groupWeeklySessions: [{ id: 's1', groupId: 'g1', zoomJoinUrl: ZOOM, deleted: false }] as any,
});
eq(status.url, MEET, 'canonical resolver sends meet link, never auto-created zoom');
eq(status.shouldWarn, false, 'no zoom warning for meet group');

// Wiring pins.
const modal = readFileSync(join(process.cwd(), 'src/components/LessonReminderModal.tsx'), 'utf8');
ok(modal.includes('groups.find(g => g.id === effectiveGroupId)'), 'reminder passes actual group to resolver');
const form = readFileSync(join(process.cwd(), 'src/components/GroupForm.tsx'), 'utf8');
ok(form.includes('detectMeetingLinkPlatform(value)'), 'group form auto-detects pasted link platform');
ok(form.includes('setOnlinePlatform(detected)'), 'group form auto-switches platform on paste');

console.log(`meetLinkMismatch20261210: ${checks} checks passed`);
