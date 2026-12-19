import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveGrainSyncMaxPages, GRAIN_FULL_IMPORT_MAX_PAGES } from '../services/grainService';
import { icsDateTimeRange, parseTime, getFreePeriodsForDate, getBookableSlots } from '../utils/timeUtils';
import { buildTutoringLessonIcsEvent, mergeExportLessons } from '../components/ScheduleView';
import { getProjectedLessonsForRange, biweeklyStartsThisWeek, getAlternatingWeek } from '../utils/scheduleUtils';
import { getLessonsForDate } from '../utils/dailyLessonUtils';
import { applySetItemGermanEdit } from '../shared/components/LernstudioSetEditorModal';
import { buildTrueFalsePattern } from '../pages/HomeworkPlayerPage';
import { resolveGameSetupTeamNames, getCustomColorTeamNames } from '../shared/components/LernstudioGameSetupScreen';
import {
  createTemplateAttemptRecorder,
  decideTemplateGameEnd,
  resolveTemplateTeamCount
} from '../shared/components/games/useTemplateGameQuestions';
import { dedupeLibrarySets } from '../shared/components/LernstudioView';

const read = (p: string) => readFileSync(p, 'utf8');
let passed = 0;
const ok = (label: string) => { passed++; console.log(`✓ ${label}`); };

// 16: Grain "Import all pages" actually imports all pages.
{
  assert.equal(resolveGrainSyncMaxPages(false), 20);
  assert.equal(resolveGrainSyncMaxPages(false, 999), 20, 'incremental stays capped');
  assert.equal(resolveGrainSyncMaxPages(true), GRAIN_FULL_IMPORT_MAX_PAGES);
  assert.ok(resolveGrainSyncMaxPages(true) > 20, 'full import pages past 20');
  const view = read('src/components/GrainRecordingsLibraryView.tsx');
  assert.ok(view.includes('forceFull ? { forceFull: true }'), 'view forwards forceFull');
  const svc = read('src/services/grainService.ts');
  assert.ok(svc.includes('!options.forceFull && !options.afterDatetime'), 'full import ignores incremental window');
  assert.ok(svc.includes('seenCursors'), 'repeating cursor guard');
  ok('16 Grain import-all-pages');
}

// 17: ICS export of 12-hour lessons.
{
  assert.deepEqual(icsDateTimeRange('2026-12-20', '5:00 PM', 60), {
    startDT: '20261220T170000',
    endDT: '20261220T180000'
  });
  assert.equal(icsDateTimeRange('2026-12-20', '12:00 AM', 30).startDT, '20261220T000000');
  assert.equal(icsDateTimeRange('2026-12-20', '11:30 PM', 60).endDT, '20261221T003000', 'rolls past midnight');
  assert.equal(icsDateTimeRange('2026-12-20', '17:00', 60).startDT, '20261220T170000', '24h unchanged');
  const lines = buildTutoringLessonIcsEvent({
    lesson: { id: 'l1', date: '2026-12-20', time: '5:00 PM', durationMinutes: 60, status: 'scheduled' } as any,
    groupName: 'G', grade: '5', location: ''
  })!;
  const text = lines.join('\r\n');
  assert.ok(text.includes('DTSTART;TZID=Africa/Cairo:20261220T170000'), text);
  assert.ok(text.includes('DTEND;TZID=Africa/Cairo:20261220T180000'), text);
  assert.ok(!text.includes('NaN') && !text.includes('PM00'), 'no mangled time');
  // Monthly modal: today-filter + event times go through parseTime/icsDateTimeRange.
  const monthly = read('src/components/ExportMonthlyCalendarModal.tsx');
  assert.ok(monthly.includes('parseTime(l.time'), 'monthly today filter honours PM');
  assert.ok(monthly.includes('icsDateTimeRange(l.date, l.time, duration)'));
  assert.equal(parseTime('5:00 PM'), 17 * 60);
  ok('17 ICS 12-hour times');
}

// 18: export-all includes projected recurring lessons.
{
  const explicit: any[] = [{ id: 'l1', date: '2026-12-20', time: '17:00' }];
  const projected: any[] = [
    { id: 'l1', date: '2026-12-20', time: '17:00', title: 'projected twin' },
    { id: 'l_auto_g1_2026-12-27_1700', date: '2026-12-27', time: '17:00' }
  ];
  const merged = mergeExportLessons(explicit, projected);
  assert.equal(merged.length, 2);
  assert.equal((merged[0] as any).title, undefined, 'explicit row wins over projected twin');
  const view = read('src/components/ScheduleView.tsx');
  assert.ok(view.includes('mergeExportLessons(lessons, projectedForExport)'), 'export-all merges projection');
  assert.ok(view.includes('addMonthsClamped(exportTodayStr, 12)'), 'bounded 12-month projection');
  ok('18 export-all projected lessons');
}

// 19 + 20 + 46: AddLessonModal student/draft/free-times.
{
  const modal = read('src/components/AddLessonModal.tsx');
  assert.ok(modal.includes('prevStudent.groupId === e.target.value ? prev :'), '19 group change clears foreign student');
  assert.ok(modal.includes('const targetStudent = students.find(s => s.id === studentId && s.groupId === groupId'), '19 submit guard');
  // Review18 #14 superseded the #19 pin: the draft student is validated
  // against the EFFECTIVE group — the draft group only when it is still
  // selectable (not archived/deleted), else the default selection.
  assert.ok(modal.includes('const effectiveDraftGroupId = draftGroupSelectable ? draft.groupId : groupId;'), '19/18-14 effective draft group');
  assert.ok(modal.includes('draftStudent.groupId === effectiveDraftGroupId'), '19 draft student validated');
  assert.ok(modal.includes('if (!draftLoadedRef.current) return;'), '20 save gated until draft read');
  assert.ok(modal.includes('draftLoadedRef.current = true;'), '20 gate opens after load');
  assert.ok(modal.includes('setIsWeeklyRecurring(draft.isWeeklyRecurring)'), '20 recurring restored');
  assert.ok(modal.includes('getLessonsForDate(date, getFullLessonsSnapshot()'), '46 free times see projected lessons');
  ok('19/20/46 AddLessonModal');
}

// 46 behavioural: a projected-only lesson blocks its slot in free periods.
{
  const group: any = {
    id: 'g1', name: 'G1', type: 'online', grade: '5', status: 'active',
    scheduleDays: ['Sunday'], scheduleTime: '17:00', lessonDurationMinutes: 60,
    scheduleRecurrence: 'weekly', sessionCount: 4, monthlyPackagePrice: 400
  };
  // 2026-12-20 is a Sunday.
  const lessonsOnDate = getLessonsForDate('2026-12-20', [], [group], []);
  assert.equal(lessonsOnDate.length, 1, 'projected lesson exists');
  const hours: any = { 0: { isOff: false, startTime: '09:00', endTime: '21:00' } };
  const free = getFreePeriodsForDate('2026-12-20', lessonsOnDate, [group], hours, null);
  const bookable = getBookableSlots(free, 60).map((b) => b.start);
  assert.ok(!bookable.includes('17:00'), `17:00 must not be suggested free: ${bookable.join(',')}`);
  assert.ok(bookable.includes('16:00') && bookable.includes('18:00'));
  ok('46 projected lesson blocks suggested slot');
}

// 21: editing the German word drops stale plural/example.
{
  const item: any = {
    id: 'i1', german: 'die Katze', arabic: 'القطة', plural: 'die Katzen',
    exampleSentenceGerman: 'Die Katze schläft auf dem Sofa.',
    exampleSentenceArabic: 'القطة تنام على الأريكة.', wordType: 'noun'
  };
  const edited = applySetItemGermanEdit(item, { german: 'der Hund' });
  assert.equal(edited.plural, undefined, 'old plural cleared');
  assert.equal(edited.exampleSentenceGerman, undefined, 'old example cleared');
  assert.equal(edited.exampleSentenceArabic, undefined, 'old example translation cleared');
  // Typo fix keeping the word keeps plural/example.
  const typo = applySetItemGermanEdit(item, { german: 'die Katze ' });
  assert.equal(typo.plural, 'die Katzen');
  // Explicit auto-fill in the same update wins.
  const filled = applySetItemGermanEdit(item, { german: 'der Hund', plural: 'die Hunde' });
  assert.equal(filled.plural, 'die Hunde');
  ok('21 stale plural/example cleared');
}

// 22: true/false pattern balanced, not alternating, stable per seed.
{
  for (const seed of ['a1:0:i1,i2,i3,i4,i5,i6,i7,i8', 'b2:1:x,y,z,w', 'c3:0:p,q,r,s,t,u']) {
    const n = seed.split(':')[2].split(',').length;
    const pattern = buildTrueFalsePattern(n, seed);
    assert.equal(pattern.length, n);
    const trues = pattern.filter(Boolean).length;
    assert.ok(Math.abs(trues - (n - trues)) <= 1, `balanced: ${pattern}`);
    assert.ok(
      !pattern.every((v, i) => i === 0 || v !== pattern[i - 1]),
      `not perfectly alternating: ${pattern}`
    );
    assert.deepEqual(buildTrueFalsePattern(n, seed), pattern, 'stable across reload');
  }
  assert.deepEqual(buildTrueFalsePattern(0, 'x'), []);
  const page = read('src/pages/HomeworkPlayerPage.tsx');
  assert.ok(!page.includes('(itemIdx + stageIdx) % 2 === 0'), 'alternating rule gone');
  ok('22 true/false not predictable');
}

// 23: roster modes take effect.
{
  assert.deepEqual(
    resolveGameSetupTeamNames({
      rosterMode: 'individual',
      groupStudentNames: ['Ali', 'Mona', 'Omar', 'Sara', 'Lina'],
      teamNames: ['Team 1', 'Team 2'],
      activeTeamsCount: 2
    }),
    ['Ali', 'Mona', 'Omar', 'Sara', 'Lina'],
    'individual = one team per student'
  );
  assert.deepEqual(
    resolveGameSetupTeamNames({
      rosterMode: 'custom_colors',
      groupStudentNames: ['Ali', 'Mona'],
      teamNames: getCustomColorTeamNames(false),
      activeTeamsCount: 3
    }),
    ['Red Team (🔴)', 'Blue Team (🔵)', 'Green Team (🟢)']
  );
  assert.equal(
    resolveTemplateTeamCount({ rosterMode: 'individual', teamNames: ['a', 'b', 'c', 'd', 'e'], gameMode: 'pvp_2teams' } as any),
    5,
    'team games do not truncate individual roster to gameMode count'
  );
  assert.equal(resolveTemplateTeamCount({ rosterMode: 'split_teams', teamNames: ['a', 'b'], gameMode: 'pvp_3teams' } as any), 3);
  const setup = read('src/shared/components/LernstudioGameSetupScreen.tsx');
  assert.ok(setup.includes('setTeamNames(getCustomColorTeamNames(isRtl))'), 'custom colours reset names');
  assert.ok(setup.includes("rosterMode !== 'individual'"), 'dead name inputs hidden in individual');
  ok('23 roster modes take effect');
}

// 24: victory/pass on correct/TOTAL, screen follows passed in solo games.
{
  const rec = createTemplateAttemptRecorder();
  // 3 correct, 2 wrong, lives out at question 5 of 10.
  [true, true, true, false, false].forEach((c, i) => rec.record(c, i));
  assert.equal(rec.accuracy(), 60, 'answered-only would be 60 (old bug)');
  assert.equal(rec.accuracy(10), 30, 'total-based accuracy is 30');
  assert.equal(decideTemplateGameEnd(rec.accuracy(10)).passed, false);
  assert.equal(decideTemplateGameEnd(rec.accuracy(10)).showVictory, false);
  const rec2 = createTemplateAttemptRecorder();
  [true, true, true, true, true, true, false, false, false].forEach((c, i) => rec2.record(c, i));
  assert.equal(rec2.accuracy(10), 60, '6/10 total passes');
  assert.equal(decideTemplateGameEnd(rec2.accuracy(10)).showVictory, true);
  const hook = read('src/shared/components/games/useTemplateGameQuestions.ts');
  assert.ok(hook.includes('attemptRecorderRef.current.accuracy(questions.length)'), 'hook denominator = deck');
  for (const g of ['BridgeBuilder', 'ColorMaster', 'FactoryMachine', 'FollowClues', 'RobotRepair',
    'RocketCountdown', 'Submarine', 'VendingMachine', 'WordRhythm', 'WordWash']) {
    const src = read(`src/shared/components/games/Lernstudio${g}Game.tsx`);
    assert.equal((src.match(/endOutcome\.showVictory/g) || []).length, 4, `${g}: all 4 end branches follow passed`);
    assert.ok(!src.includes('passed: decideTemplateGameEnd(getAccuracy()).passed'), `${g}: no detached passed`);
  }
  ok('24 victory >=60% of total, screen=passed');
}

// 43: retry round rotates the turn in the 7 team template games.
{
  for (const g of ['IslandCrossing', 'PitStop', 'PuzzleMasters', 'SpaceFleet', 'TargetAttack', 'TeamAuction', 'TowerArchitects']) {
    const src = read(`src/shared/components/games/Lernstudio${g}Game.tsx`);
    assert.equal(
      (src.match(/Review16 #43/g) || []).length, 2,
      `${g}: rotation on entering retry + each retry question`
    );
    assert.ok((src.match(/setActiveTeam\(\(prev\) => \(prev \+ 1\) % teamNames\.length\)/g) || []).length >= 3, g);
  }
  ok('43 retry round rotates turn');
}

// 44: alternating-week start text matches actual parity.
{
  // Reference Monday 2026-01-05 is week A; 2026-01-12 is week B.
  assert.equal(getAlternatingWeek('2026-01-05'), 'A');
  assert.equal(getAlternatingWeek('2026-01-12'), 'B');
  assert.equal(biweeklyStartsThisWeek('biweekly_a', '2026-01-05'), true);
  assert.equal(biweeklyStartsThisWeek('biweekly_a', '2026-01-12'), false, 'A does not start in a B week');
  assert.equal(biweeklyStartsThisWeek('biweekly_b', '2026-01-12'), true);
  assert.equal(biweeklyStartsThisWeek('biweekly_b', '2026-01-05'), false);
  const form = read('src/components/GroupForm.tsx');
  assert.ok(form.includes("biweeklyStartsThisWeek('biweekly_a')") && form.includes("biweeklyStartsThisWeek('biweekly_b')"));
  ok('44 alternating start text');
}

// 45: counters count the deduped list.
{
  const dup: any = {
    id: 's1', title: 'Wohnen', topic: 'Haus', level: 'A1', grade: '5',
    items: [{ id: 'w1', german: 'das Haus', arabic: 'البيت' }]
  };
  const copy: any = { ...dup, id: 's2' };
  const other: any = { ...dup, id: 's3', title: 'Schule', items: [{ id: 'w2', german: 'die Schule', arabic: 'المدرسة' }] };
  assert.equal(dedupeLibrarySets([dup, copy, other], () => 'Teacher').length, 2);
  const view = read('src/shared/components/LernstudioView.tsx');
  assert.ok(view.includes('const dedupedVocabSets = useMemo'), 'single deduped list');
  for (const counter of ['dedupedVocabSets.forEach', 'dedupedVocabSets.filter', 'dedupedVocabSets.length', 'dedupedVocabSets.reduce']) {
    assert.ok(view.includes(counter), counter);
  }
  assert.ok(!/vocabSets\.(length|forEach|reduce)/.test(view), 'no raw counters left');
  ok('45 deduped counters');
}

// 18 behavioural: projection really produces the recurring rows merged in.
{
  const group: any = {
    id: 'g1', name: 'G1', type: 'online', grade: '5', status: 'active',
    scheduleDays: ['Sunday'], scheduleTime: '17:00', lessonDurationMinutes: 60,
    scheduleRecurrence: 'weekly', sessionCount: 4, monthlyPackagePrice: 400
  };
  const projected = getProjectedLessonsForRange('2026-12-20', '2027-01-31', [group], [], undefined, [], []);
  const auto = projected.filter((l) => l.id.startsWith('l_auto_'));
  assert.ok(auto.length >= 6, `weekly projections: ${auto.length}`);
  assert.equal(mergeExportLessons([], projected).length, projected.length);
  ok('18 projection rows exist to merge');
}

console.log(`\nreview16Ui: ${passed} groups passed`);
