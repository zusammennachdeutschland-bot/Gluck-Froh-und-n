import assert from 'node:assert/strict';
import {
  sanitizeSchoolSettings, sanitizeWorkingHours, sanitizeNotificationSettings,
  normalizeTermValue, dedupeById, parseUpdatedAt, applyPartialBackupSections, sweepPurgedIdsFromReplace,
} from '../utils/backupEngine';
import { parseTimeToMinutes, calculatePeriodsTimings } from '../utils/schoolUtils';
import { buildPaymentMethodLines, hasConfiguredPaymentMethod } from '../utils/paymentMethodsUtils';
import { icsTimeHhMmSs, formatIcsEventBlock } from '../utils/schoolScheduleIcsUtils';
import { mergeHodVisitMigration } from '../utils/hodVisitMigration';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
  redactPendingCommandDetails,
} from '../api/mcpServer';

/** Review23 ROUND11 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round11SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Legacy supervision/settings times: '7:30', '2:30 PM', Arabic digits
// + م, '7:5' were rejected by the strict HH:MM gate and silently
// replaced by defaults (07:30/08:00/09:00) on restore.
{
  const ss: any = sanitizeSchoolSettings({
    presence: { '1': { active: true, arrivalTime: '7:15', departureTime: '٢:٣٠ م' } },
    periodSettings: { periodsCount: 7, firstPeriodStart: '7:45', defaultDuration: 45, customDurations: {} },
    customTimedSessions: [{ id: 'c1', dayKey: '1', startTime: '1:05 PM', endTime: '13:50' }],
  });
  assert.equal(ss.presence['1'].arrivalTime, '07:15', 'single-digit hour kept');
  assert.equal(ss.presence['1'].departureTime, '14:30', 'Arabic digits + م kept');
  assert.equal(ss.periodSettings.firstPeriodStart, '07:45');
  assert.equal(ss.customTimedSessions[0].startTime, '13:05', 'PM custom session kept');
  assert.equal(sanitizeWorkingHours({ workingDays: [1], startTime: '9:5', endTime: '9:00 PM' })?.startTime, '09:05');
  assert.equal(sanitizeWorkingHours({ workingDays: [1], startTime: '9:5', endTime: '9:00 PM' })?.endTime, '21:00');
  assert.equal(sanitizeNotificationSettings({ dailySummaryTime: '8:30 ص' })?.dailySummaryTime, '08:30');
  // Invalid stays invalid -> default, never a wrapped/clamped invention.
  assert.equal(sanitizeWorkingHours({ workingDays: [1], startTime: '25:00', endTime: '7:60' })?.startTime, '09:00');
  assert.equal(sanitizeWorkingHours({ workingDays: [1], startTime: '25:00', endTime: '7:60' })?.endTime, '21:00');
  assert.equal(sanitizeWorkingHours({ workingDays: [1], startTime: '13:30 PM', endTime: '21:00' })?.startTime, '09:00', '13 PM is junk');
}

// 2) Term normalization: Arabic-digit terms, third term (الثالث/التالت/
// third/3rd) never canonicalized; 'Term 12'/'21st' falsely matched
// term\s*1 / 1st substrings and became Term 1.
{
  assert.equal(normalizeTermValue('الترم ١'), 'Term 1');
  assert.equal(normalizeTermValue('الترم 2'), 'Term 2');
  assert.equal(normalizeTermValue('الترم الثالث'), 'Term 3');
  assert.equal(normalizeTermValue('الترم التالت'), 'Term 3');
  assert.equal(normalizeTermValue('الفصل الدراسي الثالث'), 'Term 3');
  assert.equal(normalizeTermValue('third term'), 'Term 3');
  assert.equal(normalizeTermValue('3rd term'), 'Term 3');
  assert.equal(normalizeTermValue('الترم الثاني'), 'Term 2', 'existing forms still work');
  assert.equal(normalizeTermValue('Term 12'), 'Term 12', 'unknown term preserved, not Term 1');
  assert.equal(normalizeTermValue('21st'), '21st', '21st is not 1st');
  assert.equal(normalizeTermValue('22nd'), '22nd', '22nd is not 2nd');
}

// 3) dedupeById: junk updatedAt hid a valid newer createdAt (stale copy
// won); deleted:'true'/1 tombstones lost ties to the live copy.
{
  const out = dedupeById([
    { id: 'a', name: 'stale', updatedAt: 'junk', createdAt: '2026-01-01T00:00:00Z' },
    { id: 'a', name: 'newer', updatedAt: 'junk2', createdAt: '2026-06-01T00:00:00Z' },
    { id: 'b', name: 'live', updatedAt: '2026-03-01T00:00:00Z' },
    { id: 'b', name: 'tomb', updatedAt: '2026-03-01T00:00:00Z', deleted: 'true' as any },
    { id: 'c', name: 'live', updatedAt: '2026-03-01T00:00:00Z' },
    { id: 'c', name: 'tomb', updatedAt: '2026-03-01T00:00:00Z', deleted: 1 as any },
  ] as any[]);
  const byId = Object.fromEntries(out.map((x: any) => [x.id, x.name]));
  assert.equal(byId.a, 'newer', 'createdAt breaks junk-updatedAt tie');
  assert.equal(byId.b, 'tomb', "deleted:'true' tombstone wins tie");
  assert.equal(byId.c, 'tomb', 'deleted:1 tombstone wins tie');
  assert.equal(parseUpdatedAt('junk2', 0), 0, 'garbage-with-digit is not a 2001 stamp');
  assert.ok(parseUpdatedAt('2026-06-01T00:00:00Z', 0) > 0, 'ISO stamp still parses');
  assert.ok(parseUpdatedAt('01.06.2026', 0) > 0, 'legacy dotted date still parses');
}

// 4) School period math: Arabic-digit / PM start times parsed as
// midnight/morning; Infinity defaultDuration made every period 240m;
// fractional durations drifted the timetable.
{
  assert.equal(parseTimeToMinutes('٠٨:٣٠'), 510);
  assert.equal(parseTimeToMinutes('2:30 PM'), 870);
  assert.equal(parseTimeToMinutes('٢:٣٠ م'), 870);
  assert.equal(parseTimeToMinutes('12:15 ص'), 15);
  assert.equal(parseTimeToMinutes('08:00'), 480, 'plain HH:MM unchanged');
  const inf = calculatePeriodsTimings({ periodsCount: 3, firstPeriodStart: '08:00', defaultDuration: Infinity, customDurations: {} } as any);
  assert.deepEqual(inf.map((p) => p.duration), [45, 45, 45], 'Infinity duration falls back to 45');
  const frac = calculatePeriodsTimings({ periodsCount: 2, firstPeriodStart: '08:00', defaultDuration: 45.6, customDurations: { 2: 30.4 } } as any);
  assert.deepEqual(frac.map((p) => [p.startTime, p.endTime, p.duration]),
    [['08:00', '08:46', 46], ['08:46', '09:16', 30]], 'durations are whole minutes, no drift');
}

// 5) Payment-method lines: junk-typed profile values printed
// '[object Object]'/'true' to parents; more placeholders (غير متوفر,
// keine Angabe, bracketed) leaked; non-http payment links listed.
{
  assert.deepEqual(buildPaymentMethodLines({ instaPayId: { x: 1 } as any, phone: '01001234567' }),
    ['📱 رقم الهاتف: 01001234567'], 'object instaPay dropped, phone fallback returns');
  assert.equal(hasConfiguredPaymentMethod({ vodafoneCashNumber: true as any }), false);
  assert.deepEqual(buildPaymentMethodLines({ instaPayId: '(غير محدد)', vodafoneCashNumber: 'غير متوفر', bankAccount: 'keine Angabe', phone: '01001234567' }),
    ['📱 رقم الهاتف: 01001234567'], 'placeholder variants never reach parents');
  assert.deepEqual(buildPaymentMethodLines({ paymentLink: 'javascript:alert(1)' }), [], 'non-http payment link dropped');
  assert.deepEqual(buildPaymentMethodLines({ paymentLink: 'https://pay.example.com/x' }),
    ['🔗 رابط الدفع: https://pay.example.com/x'], 'real https link kept');
  assert.deepEqual(buildPaymentMethodLines({ instaPayId: 'abdo@instapay' }),
    ['💳 InstaPay: abdo@instapay'], 'real destination unchanged');
}

// 6) ICS: '7:30 p.m.' exported as morning, '7:5' as midnight;
// fractional reminder produced invalid TRIGGER:-PT15.5M.
{
  assert.equal(icsTimeHhMmSs('7:30 p.m.'), '193000');
  assert.equal(icsTimeHhMmSs('12:15 a.m.'), '001500');
  assert.equal(icsTimeHhMmSs('7:5'), '070500');
  assert.equal(icsTimeHhMmSs('07:30'), '073000', 'plain time unchanged');
  const block = formatIcsEventBlock(
    { uid: 'u1', summary: 'S', description: '', location: '', startDT: '20261221T080000', endDT: '20261221T084500', type: 'period', dayKey: '1' },
    15.6,
  ).join('\n');
  assert.match(block, /TRIGGER:-PT16M/, 'reminder rounded to whole minutes');
  assert.ok(!block.includes('15.6'), 'no fractional TRIGGER/DESCRIPTION');
}

// 7) MCP redaction: numeric PIN / short password values were stripped
// with their key but never collected, so a bare copy in a note leaked;
// more bare provider shapes (Stripe webhook/restricted, Linear,
// Notion, Supabase) leaked whole.
{
  const out: any = stripCreds({ pinCode: 987654, password: 'a1b2', note: 'pin is 987654 and pw a1b2 ok' });
  assert.ok(!String(out.note).includes('987654'), 'numeric PIN redacted from note');
  assert.ok(!String(out.note).includes('a1b2'), 'short password redacted from note');
  for (const secret of [
    'whsec_abcdefghijklmnopqrstuvwxyz0123456789',
    'rk_live_'+'abcdefghijklmnopqrstuvwxyz0123',
    'lin_api_abcdefghijklmnopqrstuvwxyz0123456789',
    'ntn_1234567890abcdefghijklmnopqrstuvwxyz',
    'sbp_abcdefghijklmnopqrstuvwxyz0123456789abcd',
  ]) {
    assert.ok(!redactLinks(`key ${secret} end`).includes(secret), `bare secret redacted: ${secret.slice(0, 8)}…`);
  }
  assert.equal(redactLinks('lesson at 10:30, group B2'), 'lesson at 10:30, group B2', 'ordinary text survives');
  // __proto__ keys survive as data instead of vanishing into the prototype.
  const protoIn = JSON.parse('{"__proto__":{"x":1},"keep":2}');
  const protoOut: any = stripCreds(protoIn);
  assert.equal(JSON.stringify(protoOut), '{"__proto__":{"x":1},"keep":2}', 'export keeps __proto__ as own key');
  const pending: any = redactPendingCommandDetails(protoIn);
  assert.equal(JSON.stringify(pending), '{"__proto__":{"x":1},"keep":2}', 'pending details keep __proto__ as own key');
}

// 8) Partial restore: a '__proto__' section swapped the state object's
// prototype; numeric-id purge tombstones never swept replace restores.
{
  const raw = JSON.parse('{"data":{"__proto__":{"polluted":true},"students":[]}}');
  const sanitized = JSON.parse('{"__proto__":{"polluted":true},"students":[1]}');
  const next: any = applyPartialBackupSections({ students: [] } as any, raw, sanitized);
  assert.equal(Object.getPrototypeOf(next), Object.prototype, 'prototype untouched');
  assert.equal(({} as any).polluted, undefined, 'no global pollution');
  assert.deepEqual(next.students, [1], 'real sections still apply');
  const swept = sweepPurgedIdsFromReplace(
    [{ id: '42' }, { id: 'keep' }] as any[],
    [{ id: 42 as any, purgedAt: '2026-01-01T00:00:00Z' }] as any[],
  );
  assert.deepEqual(swept.map((x: any) => x.id), ['keep'], 'numeric tombstone id sweeps');
}

// 9) Visit migration: a legacy tombstone under a DIFFERENT id but the
// same teacher+class+date+period left the live mirror visit alive;
// Arabic-digit period / teacher-name case duplicated the visit.
{
  const existing = [{ id: 'v1', teacherName: 'Mona Ali', className: '5A', visitedDate: '2026-12-21', periodNumber: 1 }];
  const tomb = mergeHodVisitMigration(existing as any[],
    [{ id: 'v9', teacherName: 'mona ali', className: '5a', visitedDate: '2026-12-21', periodNumber: '١', deleted: true }] as any[]);
  assert.equal(tomb.length, 1, 'no duplicate row');
  assert.equal((tomb[0] as any).deleted, true, 'composite tombstone deletes live mirror');
  const dup = mergeHodVisitMigration(existing as any[],
    [{ id: 'v8', teacherName: 'MONA ALI', className: '5A', visitedDate: '2026-12-21', periodNumber: '٠١' }] as any[]);
  assert.equal(dup.length, 1, 'Arabic-digit period + name case is the same visit');
}

console.log('[PASS] review23 round11 settings/backup/supervision/MCP/security');
