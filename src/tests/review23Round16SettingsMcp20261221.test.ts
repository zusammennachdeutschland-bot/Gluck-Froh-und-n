import assert from 'node:assert/strict';
import {
  sanitizeSchoolSettings, sanitizeVisitRecord, sanitizeNotificationSettings,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __redactPhonesFromTextForTesting as redactPhones,
  __stripCredentialKeysForTesting as stripCreds,
  redactPendingCommandDetails,
} from '../api/mcpServer';
import {
  getSchoolSettings, getActiveSchoolDayKeys,
  sanitizeImportedTeacherSchedules, calculatePeriodsTimings, parseTimeToMinutes,
} from '../utils/schoolUtils';
import {
  probeImageDimensions, dataUrlApproxBytes,
  isCertificateBackgroundStoredSizeValid,
} from '../utils/fileImportGuards';
import { parseMirrorSettings, buildMirrorProviderSavePayload } from '../shared/mirrorSettingsCore';
import { sanitizeIntegrationSyncState } from '../services/integrationSyncState';
import { icsTimeHhMmSs, getUpcomingDateForDayKey } from '../utils/schoolScheduleIcsUtils';
import { matchesSettingsSearch } from '../utils/settingsSearch';

/** Review23 ROUND16 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round16SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) MCP keys: auth/cookie *Header values, service-role/consumer and
// provider *Key spellings (groq/zoom/grain…), a keystore blob and the
// payment destinations (bank/InstaPay/Vodafone) survived the export
// strip and the pending-command redactor. Innocent keys stay.
{
  const out: any = stripCreds({
    authHeader: 'x1', authorizationHeader: 'x2', cookieHeader: 'x3',
    serviceRoleKey: 'x4', consumerKey: 'x5', groqKey: 'x6', zoomKey: 'x7',
    grainKey: 'x8', keystore: 'x9', bankAccount: 'EG123456',
    instaPayId: 'abdo@instapay', vodafoneCashNumber: '01001234567',
    categoryKey: 'keep', dayKey: '1', vapidPublicKey: 'keep2',
    publishableKey: 'keep3', name: 'Abdo',
  });
  assert.deepEqual(out, {
    categoryKey: 'keep', dayKey: '1', vapidPublicKey: 'keep2',
    publishableKey: 'keep3', name: 'Abdo',
  }, 'header/provider-key/payment keys stripped, innocents kept');
  const pending: any = redactPendingCommandDetails({
    bankAccount: 'EG123456', instaPayId: 'abdo@instapay', note: 'hi',
  });
  assert.equal(pending.bankAccount, '[redacted]', 'pending bank account redacted');
  assert.equal(pending.instaPayId, '[redacted]', 'pending InstaPay id redacted');
  assert.equal(pending.note, 'hi');
}

// 2) MCP free text: Perplexity/Cerebras/Fireworks keys, a PayPal
// access token and Discord bot/mfa tokens leaked whole from notes.
{
  const secrets = [
    'pplx-' + 'Ab1'.repeat(15),
    'csk-' + 'Ab1'.repeat(15),
    'fw_' + 'Ab1'.repeat(15),
    'A21AA' + 'Ab1-_'.repeat(15),
    'mfa.' + 'Ab1-_'.repeat(20),
    'MTIzNDU2Nzg5MDEyMzQ1Njc4OTA.Gabcde.' + 'Ab1-_'.repeat(10),
  ];
  for (const secret of secrets) {
    assert.ok(!redactLinks(`note ${secret} end`).includes(secret),
      `bare secret redacted: ${secret.slice(0, 12)}…`);
  }
  // Arabic-Indic international number was half-redacted (R15 fixed the
  // ASCII spelling; the Egyptian pattern ate the tail, leaving +٤٩).
  assert.equal(redactPhones('call +٤٩ ١٧١ ٢٣٤٥٦٧٨ please'),
    'call [phone-redacted] please', 'Arabic-digit intl phone redacts whole');
  assert.equal(redactPhones('paid +1500 EGP on 2026-12-21'),
    'paid +1500 EGP on 2026-12-21', 'amount/date survive');
}

// 3) Backup numeric fields in Arabic/Persian digits: period numbers
// became 0 (invisible to strict-equality period lookups), counts/
// durations/ratings/minutes reset to defaults. ASCII string numbers
// stay junk (R6 decision); only the Arabic-digit legacy spelling —
// the one visit/staff periods already accept — is parsed.
{
  const ss: any = sanitizeSchoolSettings({
    schedule: { '1': [{ periodNumber: '٣', subjectName: 'Deutsch' }] },
    teacherSchedules: { t1: { '1': [{ periodNumber: '۲', subjectName: 'X' }] } },
    periodSettings: {
      periodsCount: '٩', firstPeriodStart: '08:00',
      defaultDuration: '٥٠', customDurations: { '1': '٦٠' },
    },
    termVisitPlannerSettings: {
      visitsPerTeacherPerClass: '٣',
      plannedVisits: [{ periodNumber: '٤' }],
      requirements: [{ requiredVisitsCount: '٥', completedVisitsCount: '٢' }],
    },
    staffAttendanceRecords: [{ replacementTeacherId: { x: 1 }, delayMinutes: '١٥' }],
    weeklyPlanStatuses: [{ weekNumber: '٤' }],
  });
  assert.equal(ss.schedule['1'][0].periodNumber, 3, 'Arabic schedule period kept');
  assert.equal(ss.teacherSchedules.t1['1'][0].periodNumber, 2, 'Persian period kept');
  assert.equal(ss.periodSettings.periodsCount, 9);
  assert.equal(ss.periodSettings.defaultDuration, 50);
  assert.equal(ss.periodSettings.customDurations['1'], 60);
  assert.equal(ss.termVisitPlannerSettings.visitsPerTeacherPerClass, 3);
  assert.equal(ss.termVisitPlannerSettings.plannedVisits[0].periodNumber, 4);
  assert.equal(ss.termVisitPlannerSettings.requirements[0].requiredVisitsCount, 5);
  assert.equal(ss.termVisitPlannerSettings.requirements[0].completedVisitsCount, 2);
  assert.equal(ss.staffAttendanceRecords[0].delayMinutes, 15);
  assert.equal(ss.staffAttendanceRecords[0].replacementTeacherId, undefined,
    'object replacementTeacherId does not spread raw');
  assert.equal(ss.weeklyPlanStatuses[0].weekNumber, 4);
  const visit: any = sanitizeVisitRecord({ cm_control: '٤', overallScore: '٦٠' }, 0);
  assert.equal(visit.cm_control, 4, 'Arabic visit rating kept');
  assert.equal(visit.overallScore, 60, 'Arabic overall score kept');
  assert.equal(sanitizeNotificationSettings(
    { lessonReminderMinutesBefore: '٣٠' } as any)?.lessonReminderMinutesBefore, 30);
  // R6: ASCII string numbers are still junk, not parsed.
  const junk: any = sanitizeSchoolSettings({
    schedule: { '1': [{ periodNumber: '3', subjectName: 'Deutsch' }] },
  });
  assert.equal(junk.schedule['1'][0].periodNumber, 0, 'ASCII string period stays junk');
}

// 4) Supervision sync ingress (getSchoolSettings): R15 fixed Arabic
// day keys at backup restore, but a synced profile still landed them
// under '١' where no consumer looks, presence active:'false' read as
// a working day, and custom sessions kept an Arabic dayKey.
{
  const gs: any = getSchoolSettings({
    schoolSettings: {
      presence: {
        '١': { active: 'false', arrivalTime: '07:30', departureTime: '14:30' },
        '5': { active: 'true', arrivalTime: '07:30', departureTime: '14:30' },
      },
      schedule: { '١': [{ periodNumber: '٣', subjectName: 'Deutsch' }] },
      periodSettings: {
        periodsCount: 7, firstPeriodStart: '08:00', defaultDuration: 45,
        customDurations: { '١': 60 },
      },
      customTimedSessions: [
        { id: 'c1', dayKey: '١', startTime: '09:00', endTime: '09:45', subjectName: 'X' },
        { id: 'c2', dayKey: 2, startTime: '09:00', endTime: '09:45', subjectName: 'Y' },
      ],
    },
  } as any);
  assert.equal(gs.presence['1'].active, false, "Arabic day + active:'false' is a day off");
  assert.equal(gs.presence['5'].active, true, "active:'true' is a working day");
  assert.deepEqual(getActiveSchoolDayKeys(gs), ['0', '2', '3', '4', '5']);
  assert.equal(gs.schedule['1'][0].subjectName, 'Deutsch', 'Arabic schedule day lands on 1');
  assert.equal(gs.schedule['1'][0].periodNumber, 3, 'Arabic period number normalized');
  assert.equal(gs.customTimedSessions[0].dayKey, '1');
  assert.equal(gs.customTimedSessions[1].dayKey, '2', 'numeric dayKey normalized');
  const timings = calculatePeriodsTimings(gs.periodSettings);
  assert.equal(timings[0].duration, 60, 'Arabic custom-duration key applies');
  assert.equal(timings[0].isCustom, true);
}

// 5) AI timetable import: Arabic day/period, isCustomTime:'true' and
// legacy times ('7:5', Arabic digits, German dot '7.30') dropped the
// row / the custom-session mirror whole.
{
  const { schedules, dropped } = sanitizeImportedTeacherSchedules({
    t1: {
      '١': [{ periodNumber: '٣', subjectName: 'Deutsch' }],
      '2': [{
        periodNumber: 0, isCustomTime: 'true',
        startTime: '7:5', endTime: '٨:٠٠', subjectName: 'Mirror',
      }],
      '3': [{
        periodNumber: 0, isCustomTime: true,
        startTime: '7.30', endTime: '8.15', subjectName: 'Dot',
      }],
    },
  }, 9);
  assert.equal(dropped, 0, 'no legacy-spelled row dropped');
  assert.equal(schedules.t1['1'][0].periodNumber, 3);
  assert.equal(schedules.t1['2'][0].startTime, '07:05');
  assert.equal(schedules.t1['2'][0].endTime, '08:00');
  assert.equal(schedules.t1['3'][0].startTime, '07:30', 'German dot time kept');
  assert.equal(parseTimeToMinutes('7.30'), 450, 'dot time parses as 07:30');
}

// 6) Image guard: an SVG behind a DOCTYPE, sized via style=, in CSS
// units (mm/in), or width-only with a % height bypassed the decode
// cap (null / viewBox size); a data: URL with leading whitespace
// skipped the stored-size cap entirely.
{
  const svg = (s: string) => probeImageDimensions(new TextEncoder().encode(s));
  assert.deepEqual(
    svg('<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">'
      + '<svg width="20000" height="20000"></svg>'),
    { width: 20000, height: 20000 }, 'DOCTYPE svg probed');
  assert.deepEqual(
    svg('<svg style="width:20000px;height:20000px" viewBox="0 0 100 100"></svg>'),
    { width: 20000, height: 20000 }, 'style-sized svg probed');
  assert.deepEqual(svg('<svg width="200in" height="200in"></svg>'),
    { width: 19200, height: 19200 }, 'inch units converted at 96dpi');
  const mm = svg('<svg width="1000mm" height="1000mm"></svg>');
  assert.ok(mm && mm.width > 3000, `mm units converted: ${JSON.stringify(mm)}`);
  assert.deepEqual(
    svg('<svg width="20000" height="100%" viewBox="0 0 100 50"></svg>'),
    { width: 20000, height: 10000 }, 'width-only svg derives height from viewBox');
  assert.ok(dataUrlApproxBytes(' data:image/png;base64,' + 'A'.repeat(4000)) > 0,
    'leading-whitespace data URL measured');
  assert.equal(
    isCertificateBackgroundStoredSizeValid(' data:image/png;base64,' + 'A'.repeat(3_000_000)),
    false, 'leading-whitespace data URL capped');
}

// 7) Settings enums/timezones: mirror provider 'Both'/'DAILYMOTION'
// reset to youtube, Zoom planType 'Licensed' dropped, an invalid
// synced timezone rode into Zoom/Calendar verbatim, and string
// connected flags sanitized to unknown.
{
  assert.equal(parseMirrorSettings({ provider: 'Both' }).provider, 'both');
  assert.equal(parseMirrorSettings({ provider: ' DAILYMOTION ' }).provider, 'dailymotion');
  assert.equal(buildMirrorProviderSavePayload('Both' as any, null, 1).provider, 'both');
  assert.equal(parseMirrorSettings({ provider: 'vimeo' }).provider, 'youtube',
    'unknown provider still defaults');
  const now = Date.now();
  const clean: any = sanitizeIntegrationSyncState({
    zoom: {
      planType: 'Licensed', defaultTimezone: 'Not/AZone',
      connected: 'true', hasCredentials: 'true', updatedAt: now,
    },
    googleCalendar: { calendarTimeZone: 'Africa/Cairo', connected: true, updatedAt: now },
    grain: { enabled: 'false', connected: 'false', disconnectedAt: now, updatedAt: now },
  });
  assert.equal(clean.zoom.planType, 'licensed');
  assert.equal(clean.zoom.defaultTimezone, undefined, 'invalid Zoom timezone dropped');
  assert.equal(clean.zoom.connected, true, "connected:'true' kept");
  assert.equal(clean.googleCalendar.calendarTimeZone, 'Africa/Cairo', 'valid tz kept');
  assert.equal(clean.grain.enabled, false, "enabled:'false' kept");
  assert.equal(clean.grain.connected, false, 'tombstoned false kept');
}

// 8) ICS: invalid clock times wrapped (25:99 -> 01:39, 7:60 -> 07:00)
// instead of the midnight fallback, German dot times exported as
// midnight, and an Arabic dayKey resolved to today.
{
  assert.equal(icsTimeHhMmSs('25:99'), '000000');
  assert.equal(icsTimeHhMmSs('7:60'), '000000');
  assert.equal(icsTimeHhMmSs('7.30'), '073000');
  assert.equal(icsTimeHhMmSs('2:30 PM'), '143000', 'existing variant intact');
  // 2026-12-21 is a Monday (dayKey 1); Arabic '٣' = Wednesday 12-23.
  assert.equal(getUpcomingDateForDayKey('٣', new Date(2026, 11, 21)), '2026-12-23');
}

// 9) Settings search: hyphenated names never matched the joined
// spelling (wifi/email) and German digraph spellings (maedchen)
// never matched umlauts — while the R15 folds must keep working.
{
  const item = (title: string) => ({ title, description: '', keywords: '' });
  assert.equal(matchesSettingsSearch(item('Wi-Fi only updates'), 'wifi'), true);
  assert.equal(matchesSettingsSearch(item('Wifi only updates'), 'wi-fi'), true);
  assert.equal(matchesSettingsSearch(item('E-Mail'), 'email'), true);
  assert.equal(matchesSettingsSearch(item('Mädchen'), 'maedchen'), true);
  assert.equal(matchesSettingsSearch(item('Über die Schule'), 'uber'), true, 'R15 fold intact');
  assert.equal(matchesSettingsSearch(item('Über die Schule'), 'ueber'), true);
  assert.equal(matchesSettingsSearch(item('المظهر'), 'zoom'), false, 'non-match excluded');
}

console.log('review23Round16SettingsMcp20261221: all assertions passed');
