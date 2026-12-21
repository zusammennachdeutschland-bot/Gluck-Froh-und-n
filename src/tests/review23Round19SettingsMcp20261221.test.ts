import assert from 'node:assert/strict';
import {
  sanitizeWorkingHours, parseUpdatedAt, normalizeTermValue,
  validateAndSanitizeBackupPayload, sanitizeActionPlanRecord,
  generateBackupFilename, calculateBackupStats,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';
import {
  getSchoolSettings, parseTimeToMinutes, calculatePeriodsTimings,
  getActiveSchoolDayKeys, getCustomSessionsForPeriod,
  sanitizeImportedTeacherSchedules,
} from '../utils/schoolUtils';
import { icsTimeHhMmSs } from '../utils/schoolScheduleIcsUtils';
import { escapeCsvCell, foldIcsLine } from '../utils/exportUtils';

/** Review23 ROUND19 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round19SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) MCP keys: server/service/admin/host/vapid/push *Key spellings,
// a service-account blob and plural answer-key fields survived the
// strip (R16/R17 anchored provider names only; correctAnswer was
// stripped but correctAnswers leaked). Innocent counts/names stay.
{
  const out: any = stripCreds({
    fcmServerKey: 's', serverKey: 's', serviceKey: 's', adminKey: 's',
    hostKey: 's', vapidKey: 's', pushKey: 's', zoomSdkKey: 's',
    serviceAccount: 's', serviceAccountJson: 's',
    correctAnswers: ['a'], markScheme: 'a', solution: 'a', solutions: ['a'],
    correctAnswersCount: 3, hostName: 'keep', serviceName: 'keep',
    solutionCount: 2, name: 'Abdo',
  });
  assert.deepEqual(out, {
    correctAnswersCount: 3, hostName: 'keep', serviceName: 'keep',
    solutionCount: 2, name: 'Abdo',
  }, 'server/service/host keys + answer keys stripped, innocents kept');
}

// 2) MCP free text: signed-URL signatures (X-Amz-/X-Goog-Signature —
// the generic param pattern demanded ?& immediately before the name)
// and anyone-with-link sharing URLs (Drive/Docs/Dropbox/OneDrive/
// MEGA, Google Calendar private iCal) leaked whole.
{
  for (const url of [
    'https://api.example.com/x?X-Amz-Signature=SECRET123&X-Amz-Credential=AKIA1',
    'https://storage.googleapis.com/b/o?X-Goog-Signature=SECRET123',
    'https://drive.google.com/file/d/SECRETID123456/view?usp=sharing',
    'https://docs.google.com/document/d/SECRETID123456/edit',
    'https://www.dropbox.com/s/SECRET123/file.pdf?dl=0',
    'https://1drv.ms/u/s!SECRET123',
    'https://mega.nz/file/SECRETID#KEY123',
    'https://calendar.google.com/calendar/ical/abc%40x/private-SECRET123/basic.ics',
  ]) {
    assert.ok(!redactLinks(`link ${url} end`).includes('SECRET'),
      `sharing/signed link redacted: ${url.slice(0, 48)}`);
  }
  assert.equal(redactLinks('see https://drive.google.com end'),
    'see https://drive.google.com end', 'bare host kept');
}

// 3) MCP free text: an IBAN / payment card typed into a note leaked
// whole (R17 stripped the KEYS only). Luhn-invalid digit runs and
// ordinary ids stay.
{
  assert.ok(!redactLinks('iban EG380019000500000000263180002 end')
    .includes('263180002'), 'IBAN redacted');
  assert.ok(!redactLinks('iban EG38 0019 0005 0000 0000 2631 8000 2 end')
    .includes('2631'), 'spaced IBAN redacted');
  assert.ok(!redactLinks('card 4242 4242 4242 4242 end').includes('4242'),
    'Luhn card redacted');
  assert.ok(!redactLinks('card 4242-4242-4242-4242 end').includes('4242'),
    'dashed card redacted');
  assert.equal(redactLinks('ref 4242 4242 4242 4241 end'),
    'ref 4242 4242 4242 4241 end', 'non-Luhn run kept');
  assert.equal(redactLinks('lesson 12345678901 at 10:30'),
    'lesson 12345678901 at 10:30', 'ordinary id kept');
}

// 4) MCP free text: "password is X" (no colon/equals) leaked in
// English, Arabic (هي/هو) and German (ist) — the label redactor
// only knew [:=]. Descriptive values stay.
{
  for (const s of [
    'password is hunter2secret end', 'otp is 123456 end',
    'pin is 9876 end', 'token is abc123secret end',
    'api key is abc123secret end',
    'كلمة السر هي hunter2secret', 'الرقم السري هو 1234',
    'Passwort ist geheim123',
  ]) {
    const out = redactLinks(s);
    assert.ok(!/hunter2|123456|9876|abc123|geheim|1234/.test(out),
      `label-is value redacted: ${s.slice(0, 24)} -> ${out}`);
  }
  assert.equal(redactLinks('the password is required for login'),
    'the password is required for login', 'descriptive value kept');
  assert.equal(redactLinks('token is expired, re-login'),
    'token is expired, re-login', 'status value kept');
}

// 5) Time markers: '7:30 p.m' (no trailing dot — how it is typed)
// restored/exported as morning in EVERY parser, and Egyptian
// colloquial day-parts (المغرب/العشا/الضهر/الصبح, منتصف الليل)
// were unknown.
{
  assert.equal(parseTimeToMinutes('7:30 p.m'), 19 * 60 + 30);
  assert.equal(parseTimeToMinutes('12:30 a.m'), 30);
  assert.equal(icsTimeHhMmSs('7:30 p.m'), '193000');
  assert.equal(icsTimeHhMmSs('12:30 a.m'), '003000');
  assert.equal(sanitizeWorkingHours({
    workingDays: [1], startTime: '7:30 a.m', endTime: '2:30 p.m',
  })!.endTime, '14:30', 'working-hours p.m restored');
  const imported = sanitizeImportedTeacherSchedules(
    { t1: { 1: [{ periodNumber: 1, startTime: '7:30 p.m', endTime: '8:15 p.m', subjectName: 'Deutsch' }] } }, 7);
  assert.equal(imported.schedules.t1['1'][0].startTime, '19:30',
    'imported p.m kept, not dropped');
  assert.equal(parseTimeToMinutes('7:30 المغرب'), 19 * 60 + 30);
  assert.equal(parseTimeToMinutes('8:30 العشا'), 20 * 60 + 30);
  assert.equal(parseTimeToMinutes('8:30 العشاء'), 20 * 60 + 30);
  assert.equal(parseTimeToMinutes('1:30 الضهر'), 13 * 60 + 30);
  assert.equal(parseTimeToMinutes('4:30 بعد الضهر'), 16 * 60 + 30);
  assert.equal(parseTimeToMinutes('12:30 الصبح'), 30);
  assert.equal(parseTimeToMinutes('12:30 منتصف الليل'), 30, 'midnight is AM');
  assert.equal(icsTimeHhMmSs('7:30 المغرب'), '193000');
  assert.equal(sanitizeWorkingHours({
    workingDays: [1], startTime: '9:00 الصبح', endTime: '7:30 المغرب',
  })!.endTime, '19:30', 'working-hours المغرب restored');
}

// 6) parseUpdatedAt: an Arabic-digit DD/MM/YYYY and the 2-digit-year
// spelling fell back to "now" — a stale copy won every merge.
{
  const fallback = 999;
  const ar = parseUpdatedAt('٢١/١٢/٢٠٢٥', fallback);
  assert.equal(new Date(ar).getFullYear(), 2025, 'Arabic-digit date parses');
  assert.equal(new Date(ar).getMonth(), 11);
  assert.equal(new Date(ar).getDate(), 21);
  const yy = parseUpdatedAt('21/12/25', fallback);
  assert.equal(new Date(yy).getFullYear(), 2025, 'DD/MM/YY parses');
  assert.equal(new Date(yy).getMonth(), 11);
  assert.equal(parseUpdatedAt('31/02/25', fallback), fallback,
    'impossible DD/MM/YY falls back');
}

// 7) Terms: term-1 / term_1 / T-1 / term 01 / 01 / "Term One" never
// canonicalized; the sync ingress kept a raw 'term-2' currentTerm;
// an action plan's term was the one supervision term never
// normalized, and its weekly-log progress kept non-enum spellings.
{
  assert.equal(normalizeTermValue('term-1'), 'Term 1');
  assert.equal(normalizeTermValue('term_2'), 'Term 2');
  assert.equal(normalizeTermValue('T-3'), 'Term 3');
  assert.equal(normalizeTermValue('term 01'), 'Term 1');
  assert.equal(normalizeTermValue('01'), 'Term 1');
  assert.equal(normalizeTermValue('Term One'), 'Term 1');
  assert.equal(normalizeTermValue('semester two'), 'Term 2');
  assert.equal(normalizeTermValue('Term 12'), 'Term 12', 'unknown kept');
  const gs: any = getSchoolSettings({ schoolSettings: { currentTerm: 'term-2' } } as any);
  assert.equal(gs.currentTerm, 'Term 2', 'synced term-2 canonicalized');
  const plan: any = sanitizeActionPlanRecord({
    id: 'a1', studentName: 'S', term: 'term-2',
    weeklyLogs: [{ weekNumber: 1, progress: 'تحسن ملحوظ' },
      { weekNumber: 2, progress: 'junk-progress' }],
  }, 0);
  assert.equal(plan.term, 'Term 2', 'action-plan term canonicalized');
  assert.equal(plan.weeklyLogs[0].progress, 'تحسن ملحوظ (تم الإغلاق)');
  assert.equal(plan.weeklyLogs[1].progress, 'لم يتحسن', 'junk progress enum');
}

// 8) Day names: 'Mon.' (trailing dot), الجمعه (ة written ه) and the
// German two-letter abbreviations restored as no working day; the
// sync ingress dropped name-keyed presence/schedule/custom-session
// days entirely (digits only since R16-R18).
{
  const wh = sanitizeWorkingHours({
    workingDays: ['Mon.', 'الجمعه', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as any,
    startTime: '09:00', endTime: '21:00',
  })!;
  assert.deepEqual([...wh.workingDays].sort(), [0, 1, 2, 3, 4, 5, 6],
    'dotted/ة/German-abbrev day names restored');
  const gs: any = getSchoolSettings({ schoolSettings: {
    presence: { Mon: { active: true, arrivalTime: '07:30', departureTime: '14:30' },
      'الجمعه': { active: false, arrivalTime: '07:30', departureTime: '14:30' } },
    schedule: { Tue: [{ periodNumber: 1, subjectName: 'Deutsch' }] },
    customTimedSessions: [{ id: 'c1', dayKey: 'الأثنين', startTime: '08:00', endTime: '08:45' }],
  } } as any);
  assert.equal(gs.presence['1'].active, true, 'name-keyed presence kept');
  assert.equal(gs.presence['5'].active, false, 'الجمعه presence kept');
  assert.equal(gs.schedule['2'].length, 1, 'name-keyed schedule kept');
  assert.equal(gs.customTimedSessions[0].dayKey, '1', 'custom day name -> key');
  assert.deepEqual(
    getActiveSchoolDayKeys({ presence: { Mon: { active: true }, Tue: { active: false } } as any }),
    ['0', '1', '2', '3', '4'], 'active-day name keys honoured');
  const periods = calculatePeriodsTimings(
    { periodsCount: 7, firstPeriodStart: '08:00', defaultDuration: 45, customDurations: {} } as any);
  assert.equal(getCustomSessionsForPeriod(
    [{ id: 'c1', dayKey: 'Mon', startTime: '08:00', endTime: '08:45' } as any],
    '1', 1, periods).length, 1, 'name dayKey session found');
  const payload = validateAndSanitizeBackupPayload({
    version: '2.5.0',
    data: { profile: { displayName: 'Abdo', weeklyWorkingHours: {
      Mon: { isOff: false, startTime: '09:00', endTime: '21:00' },
      'الجمعه': { isOff: true, startTime: '09:00', endTime: '21:00' },
    } } },
  });
  assert.ok((payload.data.profile as any).weeklyWorkingHours?.['1'],
    'weekly hours name key restored');
  assert.ok((payload.data.profile as any).weeklyWorkingHours?.['5'],
    'weekly hours الجمعه restored');
}

// 9) Period timings: a sub-minute duration rounded to a 0-minute
// period (start == end, next period stacked on it), and a junk /
// out-of-range first-period start became midnight / 23:00 instead
// of the 08:00 default.
{
  const custom = calculatePeriodsTimings({ periodsCount: 3, firstPeriodStart: '08:00',
    defaultDuration: 45, customDurations: { 1: 0.4 } } as any);
  assert.ok(custom[0].duration >= 1, 'custom duration at least 1m');
  assert.notEqual(custom[0].startTime, custom[0].endTime);
  const tiny = calculatePeriodsTimings({ periodsCount: 2, firstPeriodStart: '08:00',
    defaultDuration: 0.4, customDurations: {} } as any);
  assert.ok(tiny.every((p) => p.duration >= 1), 'default duration at least 1m');
  assert.equal(calculatePeriodsTimings({ periodsCount: 1, firstPeriodStart: 'junk',
    defaultDuration: 45, customDurations: {} } as any)[0].startTime, '08:00',
    'junk start falls back to 08:00');
  assert.equal(calculatePeriodsTimings({ periodsCount: 1, firstPeriodStart: '25:00',
    defaultDuration: 45, customDurations: {} } as any)[0].startTime, '08:00',
    'out-of-range start falls back to 08:00');
}

// 10) Export guards: ICS folding split a combining mark onto the
// continuation line (broken grapheme), and CSV formula prefixes in
// the variation-selector supplement / NEL hid the starter.
{
  const folded = foldIcsLine('SUMMARY:' + 'e\u0301'.repeat(40));
  for (const line of folded.split('\r\n').slice(1)) {
    assert.ok(!/^ [\u0300-\u036f]/.test(line),
      'continuation never starts with a combining mark');
  }
  for (const p of ['\u{1BCA0}', '\u{E0100}', '\u{E01EF}', '\u0085']) {
    assert.ok(escapeCsvCell(`${p}=cmd`).startsWith("'"),
      `prefix U+${p.codePointAt(0)!.toString(16)} guarded`);
  }
  assert.equal(escapeCsvCell('plain'), 'plain', 'plain cell untouched');
}

// 11) Backup helpers: an invalid Date produced a NaN filename, and
// calculateBackupStats crashed on a null / non-array app state
// instead of reporting zeroes.
{
  assert.ok(!generateBackupFilename(true, new Date('junk')).includes('NaN'),
    'invalid date filename has no NaN');
  const stats: any = calculateBackupStats(['students'] as any, null as any);
  assert.equal(stats.studentCount, 0, 'null state stats are zero');
  const stats2: any = calculateBackupStats(['students', 'schedule'] as any,
    { students: 'junk', lessons: null } as any);
  assert.equal(stats2.studentCount, 0, 'non-array students count zero');
  assert.equal(stats2.lessonCount, 0, 'non-array lessons count zero');
}

console.log('review23Round19SettingsMcp20261221: all assertions passed');
