import assert from 'node:assert/strict';
import {
  sanitizeNotificationSettings, sanitizeInspirationSettings,
  sanitizeWorkingHours, sanitizeSchoolSettings, sanitizeComplaintRecord,
  validateAndSanitizeBackupPayload,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __redactPhonesFromTextForTesting as redactPhones,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';
import { probeImageDimensions, isImageDimensionWithinDecodeCap } from '../utils/fileImportGuards';
import { matchesSettingsSearch } from '../utils/settingsSearch';
import { escapeCsvCell } from '../utils/exportUtils';

/** Review23 ROUND15 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round15SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) MCP free text: empty-user userinfo (redis://:pass@host — the
// userinfo pattern demanded a username), Slack app tokens (xapp-),
// Twilio SK+hex, Mailgun key-+hex and FCM server keys
// (AAAA…:APA91b…) leaked whole from notes. Keys: sentryDsn and
// pushEndpoint (the endpoint URL IS the push credential) survived;
// a VAPID *public* key is public and stays.
{
  const secrets = [
    'redis://:s3cretpass@cache.example.com:6379/0',
    'xapp-1-A0123-1234567890-' + 'Ab1'.repeat(20),
    'SK' + 'a1b2c3d4'.repeat(4),
    'key-' + 'a1b2c3d4'.repeat(4),
    'AAAA' + 'Ab1'.repeat(10) + ':APA91b' + 'Cd2'.repeat(20),
  ];
  for (const secret of secrets) {
    const out = redactLinks(`note ${secret} end`);
    assert.ok(!out.includes(secret), `bare secret redacted: ${secret.slice(0, 18)}…`);
    assert.ok(!out.includes('s3cretpass'), 'redis password gone');
  }
  const out: any = stripCreds({
    sentryDsn: 'https://abc@o1.ingest.sentry.io/123',
    pushEndpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
    subscriptionEndpoint: 'https://push.example.com/x',
    vapidPublicKey: 'BPublicKeyMaterial', apiEndpoint: 'https://api.example.com',
    name: 'Abdo',
  });
  assert.deepEqual(out, {
    vapidPublicKey: 'BPublicKeyMaterial', apiEndpoint: 'https://api.example.com', name: 'Abdo',
  }, 'dsn/push-endpoint keys stripped, public/innocent keys kept');
}

// 2) MCP phone redaction was Egypt-only: a German parent number was
// half-redacted (the Egyptian pattern ate the tail, leaving +49)
// and a US number survived whole. International +CC / 00CC numbers
// redact whole; ordinary amounts/dates stay.
{
  assert.equal(redactPhones('call +49 171 2345678 please'), 'call [phone-redacted] please');
  assert.equal(redactPhones('call +1 (415) 555-0132 please'), 'call [phone-redacted] please');
  assert.equal(redactPhones('call 0049 171 2345678 please'), 'call [phone-redacted] please');
  assert.equal(redactPhones('call +20 100 123 4567 please'), 'call [phone-redacted] please');
  assert.equal(redactPhones('paid +1500 EGP on 2026-12-21, lesson 10:30'),
    'paid +1500 EGP on 2026-12-21, lesson 10:30', 'amount/date/time survive');
}

// 3) Settings enum case variants R14 missed: notification
// sound/priority/alarmTone and inspiration frequency/displayMethod/
// source in upper/mixed case reset to defaults on restore.
{
  const ns: any = sanitizeNotificationSettings({
    lessonReminder: { enabled: true, sound: 'BELL', priority: 'HIGH' },
    alarmTone: 'DIGITAL',
  });
  assert.equal(ns.lessonReminder.sound, 'bell', "sound:'BELL' kept");
  assert.equal(ns.lessonReminder.priority, 'high');
  assert.equal(ns.alarmTone, 'digital');
  const ins: any = sanitizeInspirationSettings({
    frequency: 'DAILY', displayMethod: 'BOTH', source: 'Favorites_Only',
  });
  assert.equal(ins.frequency, 'daily');
  assert.equal(ins.displayMethod, 'both');
  assert.equal(ins.source, 'favorites_only');
}

// 4) Legacy day spellings: workingDays as strings/Arabic digits
// restored as NO working days, and presence/schedule/customDuration
// map keys in Arabic digits were dropped whole (the planner's
// workingDays learned strings in R13; these maps never did).
{
  const wh: any = sanitizeWorkingHours({
    workingDays: ['1', '٢', 3, '7'], startTime: '09:00', endTime: '21:00',
  });
  assert.deepEqual(wh.workingDays, [1, 2, 3, 0], 'string/Arabic working days kept, 7->0');
  const ss: any = sanitizeSchoolSettings({
    presence: { '١': { active: true, arrivalTime: '07:30', departureTime: '14:30' } },
    schedule: { '٢': [{ periodNumber: 1, subjectName: 'Deutsch' }] },
    periodSettings: {
      periodsCount: 9, firstPeriodStart: '08:00', defaultDuration: 50,
      customDurations: { '١': 60 },
    },
  });
  assert.equal(ss.presence['1'].active, true, 'Arabic-digit presence day kept');
  assert.equal(ss.schedule['2'][0].subjectName, 'Deutsch', 'Arabic-digit schedule day kept');
  assert.equal(ss.periodSettings.customDurations['1'], 60, 'Arabic-digit duration key kept');
}

// 5) Supervision epoch-seconds / far-future timestamps: a complaint
// stamped in seconds filed itself in January 1970, stage
// report/follow-up timestamps kept the seconds value (rendered
// 1970), and a far-future complaint stamp misfiled by a decade.
// parseUpdatedAt already scales/guards updatedAt; these never did.
{
  const sec = Math.floor(Date.UTC(2026, 11, 20, 10, 0, 0) / 1000);
  const c: any = sanitizeComplaintRecord({ id: 'c', timestamp: sec }, 0);
  assert.equal(c.date, '2026-12-20', 'seconds complaint timestamp scales to ms');
  assert.equal(c.month, 'December');
  const future: any = sanitizeComplaintRecord(
    { id: 'c2', timestamp: Date.now() + 10 * 365 * 864e5, date: '2026-12-19' }, 0);
  assert.equal(future.date, '2026-12-19', 'far-future stamp falls back to the real date');
  const ss: any = sanitizeSchoolSettings({
    stageReports: [{ id: 'r', status: 'sent', timestamp: sec }],
    stageFollowUps: [{ id: 'f', date: '2026-12-21', timestamp: sec }],
  });
  assert.equal(ss.stageReports[0].timestamp, sec * 1000, 'stage report seconds scale');
  assert.equal(ss.stageFollowUps[0].timestamp, sec * 1000, 'stage follow-up seconds scale');
}

// 6) Planner/period leftovers of the R14 patterns: planned-visit
// status 'COMPLETED' reset to planned, isManualOverride:'true' and
// requirement isSatisfied:'true' were lost, period isCustomTime:
// 'true' dropped; stage-evaluation negative counts and a 999
// average score printed verbatim.
{
  const ss: any = sanitizeSchoolSettings({
    schedule: { '1': [{ periodNumber: 1, subjectName: 'Deutsch', isCustomTime: 'true', startTime: '09:00', endTime: '09:45' }] },
    termVisitPlannerSettings: {
      term: 'Term 1', workingDays: [1],
      plannedVisits: [{ id: 'p1', status: 'COMPLETED', isManualOverride: 'true' }],
      requirements: [{ id: 'r1', isSatisfied: 'true' }],
    },
    stageFollowUps: [{
      id: 'f', date: '2026-12-21',
      teachersData: [{ teacherName: 'T', totalSessions: -3, complaintsCount: -1, visitsAvgScore: 999 }],
      attendanceSummary: { totalAbsences: -2, totalDelayMinutes: -30 },
    }],
  });
  assert.equal(ss.schedule['1'][0].isCustomTime, true, "isCustomTime:'true' kept");
  const pv = ss.termVisitPlannerSettings.plannedVisits[0];
  assert.equal(pv.status, 'completed', "planned status 'COMPLETED' kept");
  assert.equal(pv.isManualOverride, true);
  assert.equal(ss.termVisitPlannerSettings.requirements[0].isSatisfied, true);
  const td = ss.stageFollowUps[0].teachersData[0];
  assert.equal(td.totalSessions, 0, 'negative session count clamped');
  assert.equal(td.complaintsCount, 0);
  assert.equal(td.visitsAvgScore, 75, 'average score clamped to /75');
  assert.equal(ss.stageFollowUps[0].attendanceSummary.totalAbsences, 0);
  assert.equal(ss.stageFollowUps[0].attendanceSummary.totalDelayMinutes, 0);
}

// 7) Profile/nav restore: an invalid Zoom timezone survived (sent
// to Zoom verbatim, every meeting create fails), a lowercase
// currency code stayed lowercase, and duplicate nav-order ids
// restored duplicate dock/sidebar tabs.
{
  const v: any = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    profile: { displayName: 'A', defaultZoomTimezone: 'Mars/Olympus', currency: 'egp' },
    mobileBottomNavOrder: ['home', 'home', 'students'],
    sidebarNavOrder: ['a', 'a', 'b'],
    todos: [{ id: 'x', text: 'hi' }],
  });
  assert.equal(v.isValid, true);
  assert.equal(v.data.profile.defaultZoomTimezone, undefined, 'invalid timezone dropped');
  assert.equal(v.data.profile.currency, 'EGP', 'currency code uppercased');
  assert.deepEqual(v.data.mobileBottomNavOrder, ['home', 'students'], 'nav order deduped');
  assert.deepEqual(v.data.sidebarNavOrder, ['a', 'b']);
  const ok: any = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    profile: { displayName: 'A', defaultZoomTimezone: 'Africa/Cairo', currency: 'جنيه' },
    todos: [{ id: 'x', text: 'hi' }],
  });
  assert.equal(ok.data.profile.defaultZoomTimezone, 'Africa/Cairo', 'valid timezone kept');
  assert.equal(ok.data.profile.currency, 'جنيه', 'non-code currency label kept');
}

// 8) Image dimension probe: SVG / TIFF / AVIF headers were
// unprobeable (null = within cap), so a 20000x20000 school logo
// (accept="image/*") full-decoded past the decode cap the probe
// exists to enforce.
{
  const svg = new TextEncoder().encode(
    '<svg xmlns="http://www.w3.org/2000/svg" width="20000" height="20000"></svg>');
  assert.deepEqual(probeImageDimensions(svg), { width: 20000, height: 20000 }, 'SVG size probed');
  assert.equal(isImageDimensionWithinDecodeCap(probeImageDimensions(svg)), false);
  const svgViewBox = new TextEncoder().encode(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"></svg>');
  assert.deepEqual(probeImageDimensions(svgViewBox), { width: 640, height: 480 }, 'SVG viewBox probed');
  // TIFF little-endian, IFD tags 256/257 as LONG.
  const tiff = new Uint8Array([
    0x49, 0x49, 42, 0, 8, 0, 0, 0, 2, 0,
    0, 1, 4, 0, 1, 0, 0, 0, 0x20, 0x4e, 0, 0,
    1, 1, 4, 0, 1, 0, 0, 0, 0x20, 0x4e, 0, 0,
    0, 0, 0, 0,
  ]);
  assert.deepEqual(probeImageDimensions(tiff), { width: 20000, height: 20000 }, 'TIFF size probed');
  // AVIF: ftyp box then an ispe box (version/flags + w/h BE).
  const avif = new Uint8Array([
    0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66,
    0, 0, 0, 0, 0x61, 0x76, 0x69, 0x66, 0x6d, 0x69, 0x66, 0x31,
    0, 0, 0, 20, 0x69, 0x73, 0x70, 0x65, 0, 0, 0, 0,
    0, 0, 0x4e, 0x20, 0, 0, 0x4e, 0x20,
  ]);
  assert.deepEqual(probeImageDimensions(avif), { width: 20000, height: 20000 }, 'AVIF ispe probed');
}

// 9) Settings search: hamza-seat spellings (مسؤول vs مسئول) and
// German umlauts (Über vs uber, Straße vs strasse) never matched.
{
  const item = (title: string) => ({ title, description: '', keywords: '' });
  assert.equal(matchesSettingsSearch(item('مسؤول المرحلة'), 'مسئول'), true, 'hamza seat folds');
  assert.equal(matchesSettingsSearch(item('Über die Schule'), 'uber'), true, 'umlaut folds');
  assert.equal(matchesSettingsSearch(item('Straße'), 'strasse'), true, 'ß folds to ss');
  assert.equal(matchesSettingsSearch(item('الإعدادات'), 'الاعدادات'), true, 'existing fold intact');
}

// 10) CSV formula guard: a word-joiner / soft-hyphen prefix hid the
// formula starter from the guard (R8 covered BOM/zero-width only).
{
  assert.ok(escapeCsvCell('\u2060=cmd').startsWith("'"), 'word-joiner formula guarded');
  assert.ok(escapeCsvCell('\u00ad=cmd').startsWith("'"), 'soft-hyphen formula guarded');
  assert.equal(escapeCsvCell('Ahmed'), 'Ahmed', 'plain cell untouched');
}

console.log('review23 round15 settings/mcp: all ok');
