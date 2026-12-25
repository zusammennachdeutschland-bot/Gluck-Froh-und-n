/**
 * Schools distribution card (2026-12-25) — Schüler Übersicht card
 * mirroring the grades card, school filter, and Boody's local
 * «كام طالب في كل مدرسة؟» answer with the same numbers.
 * Run: ./node_modules/.bin/tsx src/tests/schoolsCard20261225.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localInstantAnswer } from '../utils/aiAssistant';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
let passed = 0;
const check = (name: string, fn: () => void): void => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('Übersicht: schools card mirrors grades card (title, count badge, tiles)', () => {
  const src = read('src/components/StudentsView.tsx');
  assert.ok(src.includes("'Verteilung nach Schulen'"), 'German card title');
  assert.ok(src.includes('sortedSchools'), 'school aggregation in summary');
  assert.ok(/schoolMap\[sch\]\.total\+\+/.test(src), 'counts recorded school only');
  assert.ok(src.includes("if (schoolMap['']) sortedSchools.push(['', schoolMap['']]);"),
    'not-recorded bucket kept, always last');
  assert.ok(src.includes('👦 {sStat.boys}') && src.includes('🌐 {sStat.online}'),
    'tile gender + online/offline breakdown like grades');
});

check('tile click + filter: school select, __none__ bucket, search, reset', () => {
  const src = read('src/components/StudentsView.tsx');
  assert.ok(src.includes("setSelectedSchool(schoolName || '__none__')"), 'tile filters students');
  assert.ok(src.includes("selectedSchool === '__none__' ? !(s.school && s.school.trim())"),
    'unrecorded filter matches blank school only');
  assert.ok(src.includes('normalizeSearchText(s.school).includes(term)'), 'search covers school');
  assert.ok(src.includes("setSelectedSchool('all');"), 'reset clears school filter');
});

check('student card: school badge visible outside, only when recorded', () => {
  const src = read('src/components/StudentsView.tsx');
  assert.ok(src.includes("{(student.school || '').trim() && ("),
    'badge gated on a recorded school');
  assert.ok(src.includes("<School className=\"w-3 h-3 text-primary shrink-0\" />"),
    'school icon on the student card badge');
});

check('Boody registry + navigate alias for the card', () => {
  assert.ok(read('src/utils/boodyFeatureRegistry.ts').includes('ملخص الطلاب وتوزيع المدارس'));
  assert.ok(read('src/utils/aiAssistant.ts').includes('/توزيع المدارس|كارت المدارس|ملخص الطلاب/'),
    '«افتح توزيع المدارس» opens Schüler Übersicht');
});

const snap = (students: any[]): any => ({
  students, groups: [], upcomingLessons: [], recentLessons: [],
  duePayments: [], insights: {}, today: '2026-12-25', now: '2026-12-25 09:40',
});
const st = (id: string, name: string, school?: string, archived = false): any =>
  ({ id, name, group: '', grade: 'Grade 5', school, archived });

check('Boody: «كام طالب في كل مدرسة؟» counts recorded schools, names unrecorded', () => {
  const s = snap([
    st('1', 'ريتال طارق', 'ALS'), st('2', 'تيم فؤاد', 'ALS'),
    st('3', 'مالك فوزان', 'ALS'), st('4', 'ملك ياسر', 'Futures'),
    st('5', 'يوسف أحمد'), st('6', 'طالب مؤرشف', 'ALS', true),
  ]);
  const ans = localInstantAnswer('كام طالب في كل مدرسة؟', s);
  assert.ok(ans && ans.includes('ALS: 3 طالب'), `ALS count, got: ${ans}`);
  assert.ok(ans!.includes('Futures: 1 طالب'), 'second school counted');
  assert.ok(ans!.includes('1 طالب لسه من غير مدرسة'), 'unrecorded named, archived excluded');
});

check('Boody: no schools recorded yet — says so, never invents', () => {
  const ans = localInstantAnswer('توزيع المدارس إيه؟', snap([st('1', 'ريتال طارق')]));
  assert.ok(ans && ans.includes('لسه مفيش مدارس مسجلة'), `got: ${ans}`);
});

check('Boody: a write («خلي مدرسة ريتال ALS») is not swallowed by distribution', () => {
  const ans = localInstantAnswer('خلي مدرسة ريتال طارق ALS', snap([st('1', 'ريتال طارق')]));
  assert.ok(!ans || !ans.includes('توزيع المدارس:'), `got: ${ans}`);
});

console.log(`✅ schoolsCard20261225 passed (${passed} checks)`);
