import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  getEffectiveStudentsForLesson,
  getValidStudentContactsForLesson,
} from '../components/TodaysProgressTimeline';

let checks = 0;
const ok = (cond: unknown, msg: string) => { assert.ok(cond, msg); checks++; };

const group = { id: 'g1', name: 'Bana, Arwa, Lojain, Fairoz und Layan' } as any;
const mk = (id: string, name: string, studentPhone?: string) =>
  ({ id, name, groupId: 'g1', studentPhone } as any);
// Only the first student has a student phone — the reported bug:
// tapping student chat opened her directly instead of asking who.
const students = [
  mk('s1', 'Bana', '01001234567'),
  mk('s2', 'Arwa'),
  mk('s3', 'Lojain'),
  mk('s4', 'Fairoz'),
  mk('s5', 'Layan'),
];
const lesson = { groupId: 'g1' } as any;

const effective = getEffectiveStudentsForLesson(lesson, [group], students);
ok(effective.length === 5, 'picker basis is all 5 group students');
ok(getValidStudentContactsForLesson(lesson, [group], students).length === 1, 'only 1 valid phone (bug setup)');

const solo = getEffectiveStudentsForLesson(
  { studentId: 's1' } as any,
  [],
  students
);
ok(solo.length === 1 && solo[0].id === 's1', 'single student stays direct');

const src = readFileSync(
  join(process.cwd(), 'src/components/TodaysProgressTimeline.tsx'),
  'utf8'
);
ok(src.includes('students: effectiveStudents,\n      contactMode: \'student\''), 'student picker lists all group students');
ok(src.includes('if (effectiveStudents.length > 1) {\n      setSelectParentModalData'), 'call button picker for group');
const modal = readFileSync(
  join(process.cwd(), 'src/components/SelectParentCallModal.tsx'),
  'utf8'
);
ok(modal.includes('disabled={!primaryPhone}'), 'missing phone disabled in picker');
ok(modal.includes('min-h-[44px]'), 'picker targets 44px');

console.log(`studentChatPicker20261210: ${checks} checks passed`);
