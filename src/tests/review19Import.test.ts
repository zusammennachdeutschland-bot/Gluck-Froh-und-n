/**
 * Review19 items 25–34: AI import / groups / students / sets /
 * calendar export / schedule-conflict domain.
 *
 * 25 week A imported as week B   30 stale word derivatives
 * 26 12-lesson cycle priced 0    31 deleted lessons in ICS export
 * 27 unknown schedule day        32 far-future reschedule conflict
 * 28 editing 8/12-lesson group   33 class-time/games filter
 * 29 archived/deleted groups     34 A/B overlap exemption same date
 *
 * Run: TZ=Africa/Cairo tsx src/tests/review19Import.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseAiImportText,
  parseImportRecurrence,
  matchImportGroupsToExisting,
} from '../utils/aiImportParser';
import { checkOverlap, filterSelectableGroups } from '../utils/lessonUtils';
import { filterGroupsByDayAndTime } from '../utils/groupScheduleUtils';
import { getProjectedLessonsForRange } from '../utils/scheduleUtils';
import { applySetItemGermanEdit } from '../shared/components/LernstudioSetEditorModal';
import { buildTutoringLessonIcsEvent, mergeExportLessons } from '../components/ScheduleView';

const read = (p: string) => readFileSync(p, 'utf8');
let passed = 0;
const ok = (label: string) => { passed++; console.log(`✓ ${label}`); };

function importText(overrides: {
  recurrence?: string;
  paymentType?: string;
  lessonPrice?: string;
  paymentAmount?: string;
  schedule?: string;
  studentExtra?: string;
} = {}): string {
  const lines = [
    '[GROUP]',
    'name=مجموعة الاختبار',
    'grade=Grade 5',
    'type=online',
  ];
  if (overrides.recurrence !== undefined) lines.push(`recurrence=${overrides.recurrence}`);
  if (overrides.lessonPrice !== undefined) lines.push(`lesson_price=${overrides.lessonPrice}`);
  lines.push(`payment_type=${overrides.paymentType ?? 'every_4_lessons'}`);
  if (overrides.paymentAmount !== undefined) lines.push(`payment_amount=${overrides.paymentAmount}`);
  lines.push('', '[SCHEDULE]', overrides.schedule ?? 'Sunday|17:00', '', '[STUDENTS]');
  lines.push(`عمر فاروق|Omar Farouk|01098765432|${overrides.studentExtra ?? ''}`);
  return lines.join('\n');
}

// 25: «أسبوع أ» / biweekly_a must stay week A (group and student).
{
  assert.equal(parseImportRecurrence('أسبوع أ'), 'biweekly_a');
  assert.equal(parseImportRecurrence('أسبوع ب'), 'biweekly_b');
  assert.equal(parseImportRecurrence('biweekly_a'), 'biweekly_a');
  assert.equal(parseImportRecurrence('biweekly_b'), 'biweekly_b');
  assert.equal(parseImportRecurrence('biweekly_a (أسبوع أ)'), 'biweekly_a');
  assert.equal(parseImportRecurrence('أسبوع وأسبوع (أ)'), 'biweekly_a');
  assert.equal(parseImportRecurrence('أسبوع وأسبوع (ب)'), 'biweekly_b');
  assert.equal(parseImportRecurrence('weekly'), 'weekly');
  assert.equal(parseImportRecurrence('a'), 'biweekly_a');
  assert.equal(parseImportRecurrence('ب'), 'biweekly_b');

  const groupA = parseAiImportText(importText({ recurrence: 'أسبوع أ', lessonPrice: '100' }));
  assert.equal(groupA.isValid, true, groupA.errors.join(' | '));
  assert.equal(groupA.group?.recurrence, 'biweekly_a');
  assert.equal(groupA.students[0]?.scheduleRecurrence, 'biweekly_a');

  const groupB = parseAiImportText(importText({ recurrence: 'biweekly_b', lessonPrice: '100' }));
  assert.equal(groupB.group?.recurrence, 'biweekly_b');

  // Student-level 5th field: "biweekly_a" contains a b.
  const studentA = parseAiImportText(
    importText({ lessonPrice: '100', studentExtra: '01011112222|biweekly_a' })
  );
  assert.equal(studentA.isValid, true, studentA.errors.join(' | '));
  assert.equal(studentA.students[0]?.scheduleRecurrence, 'biweekly_a');
  ok('25 week A imports as week A (group + student)');
}

// 26: 12-lesson cycle with per-lesson price derives 12 × price.
{
  const twelve = parseAiImportText(
    importText({ paymentType: 'every_12_lessons', lessonPrice: '100' })
  );
  assert.equal(twelve.isValid, true, twelve.errors.join(' | '));
  assert.equal(twelve.group?.payment_type, '12_lessons');
  assert.equal(twelve.group?.payment_amount, 1200);

  // Explicit payment_amount=0 placeholder next to a real price.
  const zeroPlaceholder = parseAiImportText(
    importText({ paymentType: 'every_12_lessons', lessonPrice: '100', paymentAmount: '0' })
  );
  assert.equal(zeroPlaceholder.group?.payment_amount, 1200);
  assert.ok(zeroPlaceholder.warnings.some((w) => w.includes('1200')), 'zero-amount derivation is announced');

  // An explicit real amount is never overwritten.
  const explicit = parseAiImportText(
    importText({ paymentType: 'every_12_lessons', lessonPrice: '100', paymentAmount: '1000' })
  );
  assert.equal(explicit.group?.payment_amount, 1000);
  ok('26 12-lesson cycle amount derived from per-lesson price');
}

// 27: unknown schedule days are rejected, known Arabic/English pass.
{
  const funday = parseAiImportText(importText({ lessonPrice: '100', schedule: 'Funday|17:00' }));
  assert.equal(funday.isValid, false);
  assert.ok(funday.errors.some((e) => e.includes('Funday')), funday.errors.join(' | '));

  const mixed = parseAiImportText(
    importText({ lessonPrice: '100', schedule: 'Sunday|17:00\nFunday|18:00' })
  );
  assert.equal(mixed.isValid, false, 'one bad day blocks the import');

  const arabic = parseAiImportText(importText({ lessonPrice: '100', schedule: 'الأحد|17:00' }));
  assert.equal(arabic.isValid, true, arabic.errors.join(' | '));
  assert.deepEqual(arabic.group?.days, ['So']);

  // days= fallback form rejects unknown days too.
  const fallback = parseAiImportText(
    [
      '[GROUP]', 'name=مجموعة', 'grade=Grade 5', 'type=online',
      'lesson_price=100', 'payment_type=every_4_lessons',
      'days=Funday@17:00', '', '[STUDENTS]',
      'عمر فاروق|Omar Farouk|01098765432|',
    ].join('\n')
  );
  assert.equal(fallback.isValid, false);
  assert.ok(fallback.errors.some((e) => e.includes('Funday')));
  ok('27 unknown schedule day rejected with a named error');
}

// Integrator finisher: pin updated to sanitised/normalised form; rule unchanged.
// 28: editing an 8/12-lesson group shows the package price.
{
  const form = read('src/components/GroupForm.tsx');
  assert.ok(
    form.includes("useState<PaymentCycle>(isInitialPerLesson ? 'per_lesson' : 'monthly')"),
    'non-per-lesson cycles open in package mode'
  );
  assert.ok(form.includes("normTok22(initialData?.paymentCycle) === '12_lessons' ? 12"), 'cycle length from paymentCycle');
  assert.ok(form.includes("normTok22(initialData?.paymentCycle) === '8_lessons' ? 8"));
  // Package branch (price + cycle select) is what 'monthly' renders.
  assert.ok(form.includes("paymentCycle === 'monthly' ? ("), 'package pricing branch');
  ok('28 8/12-lesson group edits as a package, price visible');
}

// 29: add-student / AI-import never land in archived/deleted groups.
{
  const groups = [
    { id: 'arch', name: 'Old', status: 'archived' },
    { id: 'del', name: 'Gone', deleted: true },
    { id: 'live', name: 'Live' },
  ] as any[];
  assert.deepEqual(filterSelectableGroups(groups).map((g: any) => g.id), ['live']);

  const modal = read('src/components/AddStudentModal.tsx');
  assert.ok(modal.includes('selectableGroups.map'), 'options are selectable groups only');
  assert.ok(!modal.includes('groups[0]?.id'), 'default is not groups[0]');
  assert.ok(modal.includes('isSelectableGroup(selectedGroup)'), 'submit guard');

  // AI import matching skips an archived same-name group; live wins.
  const parsed = parseAiImportText(importText({ lessonPrice: '100' })).groups;
  const renamed = parsed.map((p) => ({ ...p, group: { ...p.group, name: 'Live' } }));
  const matches = matchImportGroupsToExisting(renamed, [
    { id: 'arch-live', name: 'Live', status: 'archived' },
    { id: 'live', name: 'Live' },
  ]);
  assert.equal(matches[0].existingGroupId, 'live');
  const onlyArchived = matchImportGroupsToExisting(renamed, [
    { id: 'arch-live', name: 'Live', status: 'archived' },
  ]);
  assert.equal(onlyArchived[0].existingGroupId, null, 'archived match creates a new group instead');
  ok('29 archived/deleted groups not offered, defaulted, or matched');
}

// 30: editing a word clears/regenerates every derivative, in the set
// editor and in the AI/photo draft.
{
  const katze = {
    id: 'w1',
    german: 'die Katze',
    arabic: 'القطة',
    article: 'die' as const,
    plural: 'die Katzen',
    missingLetterWord: 'K_tze',
    syllables: ['Kat', 'ze'],
    exampleSentenceGerman: 'Die Katze schläft auf dem Sofa.',
    exampleSentenceArabic: 'القطة تنام على الأريكة.',
    example: 'Die Katze ist klein.',
    sentence4Elements: ['Die', 'Katze', 'schläft', 'hier'] as [string, string, string, string],
    wordType: 'noun' as const,
  };
  const hund = applySetItemGermanEdit(katze as any, { german: 'der Hund' });
  assert.equal(hund.article, 'der');
  assert.equal(hund.plural, undefined, 'old plural gone');
  assert.equal(hund.exampleSentenceGerman, undefined, 'old example gone');
  assert.equal(hund.exampleSentenceArabic, undefined);
  assert.equal(hund.example, undefined);
  assert.equal(hund.sentence4Elements, undefined, 'old builder sentence gone');
  assert.ok(hund.missingLetterWord?.includes('_') && !hund.missingLetterWord.includes('Katze'));
  assert.equal(hund.syllables, undefined);

  // Typo fix keeping the same word keeps its derivatives.
  const typo = applySetItemGermanEdit(katze as any, { german: 'die Katze ' });
  assert.equal(typo.sentence4Elements?.[1], 'Katze');

  const aiModal = read('src/shared/components/LernstudioAiModal.tsx');
  assert.ok(
    aiModal.includes('applySetItemGermanEdit(it, patch)'),
    'AI draft edit uses the same derivative-clearing rule'
  );
  ok('30 word edit clears stale derivatives (editor + AI draft)');
}

// 31: deleted lessons never export to calendar.
{
  const base = {
    id: 'l1', groupId: 'g1', date: '2027-06-06', time: '17:00',
    durationMinutes: 60, type: 'online', status: 'scheduled',
    sessionNumber: 1, totalSessionsInPackage: 4,
  } as any;
  assert.ok(buildTutoringLessonIcsEvent({ lesson: base, groupName: 'G', grade: 'Grade 5', location: '' }));
  assert.equal(
    buildTutoringLessonIcsEvent({ lesson: { ...base, deleted: true }, groupName: 'G', grade: 'Grade 5', location: '' }),
    null,
    'deleted lesson builds no ICS event'
  );
  const merged = mergeExportLessons(
    [{ ...base, deleted: true }],
    [{ ...base }, { ...base, id: 'l2' }]
  );
  assert.deepEqual(merged.map((l) => l.id), ['l2'], 'deleted tombstone suppresses projected twin, exports nothing');
  ok('31 export-all excludes soft-deleted lessons');
}

// 32: reschedule conflict check sees projected lessons far ahead.
{
  const sundayGroup = {
    id: 'g-sun', name: 'Sunday Group', grade: 'Grade 5', type: 'online',
    monthlyPackagePrice: 400, sessionCount: 4, color: '#000',
    scheduleDays: ['So'], scheduleTime: '17:00',
    schedules: [{ day: 'So', time: '17:00' }],
    scheduleDayTimes: { So: '17:00' }, lessonDurationMinutes: 60,
  } as any;
  // 2027-06-06 is a Sunday, ~6 months past the review date.
  const projected = getProjectedLessonsForRange('2027-06-06', '2027-06-06', [sundayGroup], []);
  assert.equal(projected.length, 1, 'weekly slot projects on the far date');
  const dummy = { id: 'dummy', date: '2027-06-06', time: '17:00', durationMinutes: 60 };
  assert.equal(checkOverlap(dummy, projected[0]), true, 'far slot conflicts');

  const schedule = read('src/components/ScheduleView.tsx');
  assert.ok(
    schedule.includes('getProjectedLessonsForRange(\n      date,\n      date,'),
    'findConflictingLesson projects the target date itself'
  );
  // Pin updated: save also disabled while a reschedule save is in
  // flight (double-submit guard) — conflict still disables it.
  assert.ok(schedule.includes('disabled={!!rescheduleConflict || isSavingReschedule}'), 'save disabled on far conflict');
  ok('32 far-future reschedule conflict is detected');
}

// 33: time filter requires a matching slot; second slot counts.
{
  const morningOtherDay = {
    id: 'm', name: 'Morning Mon', schedules: [{ day: 'Mo', time: '09:00' }],
  } as any;
  const secondSlotEvening = {
    id: 's', name: 'Two Slots Sun',
    schedules: [{ day: 'So', time: '09:00' }, { day: 'So', time: '18:00' }],
  } as any;
  const noTime = { id: 'n', name: 'No Time', scheduleDays: ['So'] } as any;
  const all = [morningOtherDay, secondSlotEvening, noTime];

  assert.deepEqual(
    filterGroupsByDayAndTime(all, 'all', 'evening').map((g) => g.id),
    ['s'],
    'evening shows only groups with an evening slot (any day)'
  );
  assert.deepEqual(
    filterGroupsByDayAndTime(all, 'sunday', 'evening').map((g) => g.id),
    ['s'],
    'second same-day evening slot counts'
  );
  assert.deepEqual(
    filterGroupsByDayAndTime(all, 'sunday', 'morning').map((g) => g.id),
    ['s'],
    'morning group from another day does not pass Sunday+morning'
  );
  assert.deepEqual(
    filterGroupsByDayAndTime(all, 'monday', 'morning').map((g) => g.id),
    ['m']
  );
  assert.equal(filterGroupsByDayAndTime(all, 'all', 'all').length, 3, 'no filter keeps all');
  ok('33 class-time filter matches real slots only');
}

// 34: A-tagged vs B-tagged on the SAME date/time do conflict.
{
  const a = {
    id: 'a', groupId: 'g1', date: '2027-06-06', time: '17:00',
    durationMinutes: 60, status: 'scheduled', scheduleRecurrence: 'biweekly_a',
  };
  const b = {
    id: 'b', groupId: 'g2', date: '2027-06-06', time: '17:00',
    durationMinutes: 60, status: 'scheduled', scheduleRecurrence: 'biweekly_b',
  };
  assert.equal(checkOverlap(a, b), true, 'same actual date: A/B tags do not exempt');
  assert.equal(
    checkOverlap(a, { ...b, date: '2027-06-13' }),
    false,
    'different dates still never conflict'
  );
  ok('34 same-date A/B lessons warn as a conflict');
}

console.log(`\nreview19Import: ${passed} checks passed`);
