import assert from 'node:assert/strict';
import { generateSessionsIcsContent } from '../services/calendarSyncService';
import { normalize24HourTime } from '../services/zoomSessionStandardizer';
import { resolvePortalPaymentPresentation } from '../shared/parentPortalPaymentPresentation';

// Team E discovery 2026-12-21 (Zoom/Calendar/portal substance).

// 1) ICS: a stored 12h startTime must not emit NaN DTSTART/DTEND.
{
  const ics = generateSessionsIcsContent(
    [
      {
        id: 's1',
        groupId: 'g1',
        groupNameSnapshot: 'Grade 8',
        weekday: 1,
        startTime: '9:30 PM',
        durationMinutes: 60,
        timezone: 'Africa/Cairo',
        recurrence: 'weekly',
        sessionCode: 'GR8-MON-2130',
        standardizedTitle: 'Monday - 21:30 - Grade 8',
        sessionMode: 'online',
        zoomJoinUrl: 'https://zoom.us/j/123456789'
      } as any
    ],
    { referenceDate: new Date('2026-12-21T08:00:00Z') }
  );
  assert.ok(!ics.includes('NaN'), 'ics has no NaN');
  assert.ok(/DTSTART;TZID=Africa\/Cairo:\d{8}T213000/.test(ics), 'dtstart 21:30');
  assert.ok(/DTEND;TZID=Africa\/Cairo:\d{8}T223000/.test(ics), 'dtend 22:30');
  console.log('ok ics normalizes 12h startTime');
}

// 2) Redundant meridiem beside a 24h hour keeps the stated time.
assert.equal(normalize24HourTime('13:00 PM'), '13:00');
assert.equal(normalize24HourTime('21:30 م'), '21:30');
assert.equal(normalize24HourTime('12:30 PM'), '12:30');
assert.equal(normalize24HourTime('12:30 AM'), '00:30');
console.log('ok meridiem normalization');

// 3) Portal payment: corrupt NaN/Infinity snapshot values degrade
// honestly instead of NaN% / NaN amount for parents.
{
  const p = resolvePortalPaymentPresentation({
    status: 'pending',
    amountDue: Number.NaN,
    cycle: { current: Number.NaN, total: 8 }
  });
  assert.equal(p.cyclePct, null);
  assert.equal(p.showAmountDue, false);
  assert.equal(p.showIPaidButton, false);
  const q = resolvePortalPaymentPresentation({
    status: 'pending',
    amountDue: Number.POSITIVE_INFINITY,
    dueTiming: 'on_completion',
    cycleDue: false,
    cycle: { current: 99, total: 8 }
  });
  assert.equal(q.cyclePct, 100);
  assert.equal(q.lessonsRemaining, 0);
  assert.equal(q.showAmountDue, false);
  console.log('ok portal payment NaN guards');
}

console.log('teamEZoomCalendarPortal20261221 passed');
