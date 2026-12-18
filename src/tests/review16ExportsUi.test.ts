import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { foldIcsLine, escapeIcsText, escapeCsvCell, buildCsv, ICS_TIMEZONE } from '../utils/exportUtils';
import { generateRecurringSchoolScheduleIcs, formatIcsEventBlock } from '../utils/schoolScheduleIcsUtils';
import { buildTutoringLessonIcsEvent } from '../components/ScheduleView';
import {
  autoSuggestReplacements,
  absentTeachersOnDate,
  calculateStaffAttendanceMetrics,
} from '../utils/staffAttendanceUtils';

const enc = new TextEncoder();
function assertIcsLinesOk(content: string, label: string) {
  for (const phys of content.split('\r\n')) {
    assert.ok(enc.encode(phys).length <= 75, `${label}: physical line >75 octets: ${phys}`);
  }
  // Review20 #27: VTIMEZONE observance DTSTARTs are floating by RFC
  // design; strip that block, event DTSTART/DTEND must carry TZID.
  const eventsOnly = content.replace(/BEGIN:VTIMEZONE[\s\S]*?END:VTIMEZONE/g, '');
  assert.ok(!/(^|\r\n)DT(START|END):/.test(eventsOnly), `${label}: floating DTSTART/DTEND remains`);
  // Unfolding must restore valid text (no split surrogate / mojibake marker)
  assert.ok(!content.includes('�'), `${label}: replacement char present`);
}

async function runTests() {
  let passed = 0;
  const longArabic = 'حصة اللغة الألمانية للصف الخامس الابتدائي مع مراجعة شاملة على قواعد الجرامر والمفردات الجديدة كلها';

  // 9a: folding is by UTF-8 octets, Arabic + emoji survive unfold
  {
    const line = `SUMMARY:${escapeIcsText(longArabic + ' 🇩🇪, فصل; أ')}`;
    const folded = foldIcsLine(line);
    assertIcsLinesOk(folded, 'fold');
    assert.equal(folded.replace(/\r\n /g, ''), line, 'unfold restores original');
    assert.ok(folded.includes('\\,'), 'comma escaped');
    assert.ok(folded.includes('\\;'), 'semicolon escaped');
    assert.equal(ICS_TIMEZONE, 'Africa/Cairo');
    passed++; console.log('✓ 9a ICS octet folding');
  }

  // 9b: school ICS (recurring + event block) carries TZID and folds
  {
    const settings: any = {
      presence: { '1': { active: true, arrivalTime: '07:30', departureTime: '14:30' } },
      periodSettings: { periodsCount: 7, firstPeriodStart: '08:00', defaultDuration: 45, breakDuration: 10, customDurations: {} },
      schedule: { '1': [{ periodNumber: 1, subjectName: longArabic, className: '5A, B', notes: 'غرفة; ٣' }] },
      customTimedSessions: [],
    };
    const { icsContent } = generateRecurringSchoolScheduleIcs(settings, null, { language: 'ar', includePresence: true });
    assertIcsLinesOk(icsContent, 'school recurring');
    assert.ok(icsContent.includes('DTSTART;TZID=Africa/Cairo:'), 'school DTSTART TZID');
    assert.ok(icsContent.includes('DTEND;TZID=Africa/Cairo:'), 'school DTEND TZID');
    const block = formatIcsEventBlock({
      uid: 'x@teacherassistant', summary: longArabic, description: longArabic,
      location: 'School', startDT: '20261207T080000', endDT: '20261207T084500',
      type: 'period', dayKey: '1',
    }).join('\r\n');
    assertIcsLinesOk(block, 'school block');
    passed++; console.log('✓ 9b school ICS TZID+fold');
  }

  // 9c: tutoring builder folds/escapes Arabic group name, keeps TZID
  {
    const lines = buildTutoringLessonIcsEvent({
      lesson: { id: 'l1', date: '2026-12-05', time: '17:00', durationMinutes: 60, status: 'scheduled', sessionNumber: 1, totalSessionsInPackage: 4, type: 'online' } as any,
      groupName: longArabic + ', مجموعة; أ', grade: 'A1', location: 'https://zoom.us/j/1,2',
    })!;
    const content = lines.join('\r\n');
    assertIcsLinesOk(content, 'tutoring');
    assert.ok(content.includes('DTSTART;TZID=Africa/Cairo:20261205T170000'));
    passed++; console.log('✓ 9c tutoring ICS fold/escape');
  }

  // 9d/10/11 source guards: monthly exporter + reprint + csv sites use helpers
  {
    const monthly = readFileSync('src/components/ExportMonthlyCalendarModal.tsx', 'utf8');
    assert.ok(monthly.includes('DTSTART;TZID=${ICS_TIMEZONE}'), 'monthly TZID');
    assert.ok(!monthly.includes('`DTSTART:${'), 'monthly no floating');
    assert.ok(monthly.includes('foldIcsLine(`DESCRIPTION:${escapeIcsText(desc)}`)'), 'monthly folds desc');
    const cal = readFileSync('src/services/calendarSyncService.ts', 'utf8');
    assert.ok(cal.includes("from '../utils/exportUtils'"), 'calendarSync uses shared fold');
    assert.ok(!cal.includes('line.length <= 74'), 'char folding gone');
    const dl = readFileSync('src/services/downloadedFilesService.ts', 'utf8');
    assert.ok(!dl.includes('<title>${record.title}</title>'), 'reprint title not raw');
    assert.ok(!dl.includes('<h2>${record.title}</h2>'), 'reprint h2 not raw');
    assert.ok(dl.includes('escapeHtml(record.title)'), 'reprint escapes title');
    for (const f of ['src/components/HodFamiliesView.tsx', 'src/components/HodStudentsView.tsx', 'src/components/sync/SyncHistoryTimeline.tsx']) {
      assert.ok(readFileSync(f, 'utf8').includes('buildCsv'), `${f} uses buildCsv`);
    }
    passed++; console.log('✓ 9d/10/11 source guards');
  }

  // 11: CSV quoting + formula injection
  {
    assert.equal(escapeCsvCell('=2+5'), "'=2+5");
    assert.equal(escapeCsvCell('+cmd'), "'+cmd");
    assert.equal(escapeCsvCell('-2+3'), "'-2+3");
    assert.equal(escapeCsvCell('@SUM(A1)'), "'@SUM(A1)");
    assert.equal(escapeCsvCell('  =x'), "'  =x");
    assert.equal(escapeCsvCell('\t=x'), "'\t=x");
    assert.equal(escapeCsvCell(-5), '-5', 'real numbers stay numeric');
    assert.equal(escapeCsvCell('a"b'), '"a""b"');
    assert.equal(escapeCsvCell('a,b'), '"a,b"');
    assert.equal(escapeCsvCell('a\nb'), '"a\nb"');
    assert.equal(escapeCsvCell('أحمد'), 'أحمد');
    assert.equal(buildCsv([['a', '=x'], ['b,c', 3]]), "a,'=x\n\"b,c\",3");
    passed++; console.log('✓ 11 CSV escape/formula guard');
  }

  // 4: substitute suggestion excludes absent-that-day; manual preserved
  {
    const teachers: any[] = [
      { id: 'absent', name: 'Absent', isActive: true },
      { id: 'alsoAbsent', name: 'Also Absent', isActive: true },
      { id: 'lessonAbsent', name: 'Lesson Absent', isActive: true },
      { id: 'free', name: 'Free', isActive: true },
      { id: 'manualPick', name: 'Manual', isActive: true },
    ];
    const settings: any = {
      teacherSchedules: {},
      staffAttendanceRecords: [
        { id: 'r1', teacherId: 'alsoAbsent', teacherName: 'Also Absent', date: '2026-12-07', type: 'absence', absenceScope: 'full_day' },
        { id: 'r2', teacherId: 'lessonAbsent', teacherName: 'Lesson Absent', date: '2026-12-07', type: 'absence', absenceScope: 'lesson_based', periodNumber: 1 },
        { id: 'r3', teacherId: 'free', teacherName: 'Free', date: '2026-12-08', type: 'absence', absenceScope: 'full_day' },
        { id: 'r4', teacherId: 'manualPick', teacherName: 'Manual', date: '2026-12-07', type: 'late_arrival' },
      ],
    };
    const blocked = absentTeachersOnDate(settings, '2026-12-07');
    assert.equal(blocked.get('alsoAbsent'), null, 'full-day blocks all');
    assert.ok(blocked.get('lessonAbsent')?.has(1), 'lesson-based blocks its period');
    assert.ok(!blocked.has('free'), 'other-date absence ignored');
    assert.ok(!blocked.has('manualPick'), 'late arrival is not absence');

    const periods = [{ periodNumber: 1, className: '5A' }, { periodNumber: 2, className: '5B' }];
    const suggested = autoSuggestReplacements('absent', '1', periods, teachers, settings, { date: '2026-12-07' });
    assert.notEqual(suggested[0].replacementTeacherId, 'alsoAbsent');
    assert.notEqual(suggested[0].replacementTeacherId, 'lessonAbsent', 'period-1 lesson absence excluded');
    assert.notEqual(suggested[1].replacementTeacherId, 'alsoAbsent');

    // Regeneration preserves manual choice (and manual clear)
    const regen = autoSuggestReplacements('absent', '1', periods, teachers, settings, {
      date: '2026-12-07',
      preserveManual: [
        { periodNumber: 1, className: '5A', replacementTeacherId: 'manualPick', replacementTeacherName: 'Manual', manual: true },
        { periodNumber: 2, className: '5B', replacementTeacherId: '', replacementTeacherName: '', manual: true },
      ],
    });
    assert.equal(regen[0].replacementTeacherId, 'manualPick', 'manual pick survives regenerate');
    assert.equal(regen[1].replacementTeacherId, '', 'manual clear survives regenerate');
    passed++; console.log('✓ 4 substitutes absent-exclusion + manual preserve');
  }

  // 13: stage filter reaches week card; exact rate from same data
  {
    const today = new Date();
    const sunday = new Date(today); sunday.setDate(today.getDate() - today.getDay());
    const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const elapsed = today.getDay() + 1; // presence: every day active
    const teachers: any[] = [
      { id: 'p1', name: 'P1', isActive: true, stage: 'Primary' },
      { id: 'p2', name: 'P2', isActive: true, stage: 'Primary' },
      { id: 's1', name: 'S1', isActive: true, stage: 'Secondary' },
    ];
    const presence: any = {};
    for (let i = 0; i < 7; i++) presence[String(i)] = { active: true, arrivalTime: '07:30', departureTime: '14:30' };
    const settings: any = { presence };
    const records: any[] = [
      // Primary: one full-day absence today, duplicated record + lesson-based (must not double-count)
      { id: 'a', teacherId: 'p1', teacherName: 'P1', date: ymd(today), type: 'absence', absenceScope: 'full_day', stageName: 'Primary' },
      { id: 'b', teacherId: 'p1', teacherName: 'P1', date: ymd(today), type: 'absence', absenceScope: 'full_day', stageName: 'Primary' },
      { id: 'c', teacherId: 'p2', teacherName: 'P2', date: ymd(today), type: 'absence', absenceScope: 'lesson_based', periodNumber: 1, stageName: 'Primary' },
      // Secondary absence same week — must not leak into Primary week card
      { id: 'd', teacherId: 's1', teacherName: 'S1', date: ymd(sunday), type: 'absence', absenceScope: 'full_day', stageName: 'Secondary' },
      { id: 'e', teacherId: 's1', teacherName: 'S1', date: ymd(today), type: 'late_arrival', delayMinutes: 10, stageName: 'Secondary' },
      // No stageName: resolved from roster (Secondary), must not pass Primary filter
      { id: 'f', teacherId: 's1', teacherName: 'S1', date: ymd(today), type: 'early_leave', lostMinutes: 5 },
    ];
    const m = calculateStaffAttendanceMetrics(records, teachers, settings, 'this_week', 'Primary');
    assert.equal(m.absencesThisWeek, 3, 'week absences Primary only');
    assert.equal(m.lateArrivalsThisWeek, 0, 'week late Primary only');
    assert.equal(m.earlyLeavesThisWeek, 0, 'stageless Secondary record excluded');
    assert.equal(m.teachersWithViolationsCount, 2, 'week violators Primary only');
    const expected = Math.round(((2 * elapsed - 1) / (2 * elapsed)) * 1000) / 10;
    assert.equal(m.averageAttendanceRate, expected, `exact rate ${expected} (2 teachers x ${elapsed} elapsed days, 1 absent teacher-day)`);
    const all = calculateStaffAttendanceMetrics(records, teachers, settings, 'this_week', 'all');
    assert.equal(all.absencesThisWeek, 4, 'all-stages week absences');
    passed++; console.log('✓ 13 metrics stage filter + exact rate');
  }

  console.log(`\nALL ${passed} REVIEW16 EXPORTS/UI TESTS PASSED!`);
}

runTests().catch((err) => { console.error('REVIEW16 TEST FAILED:', err); process.exit(1); });
