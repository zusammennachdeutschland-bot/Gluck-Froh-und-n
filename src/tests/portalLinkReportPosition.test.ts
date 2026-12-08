import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  insertParentPortalLinkLineAtStudentData,
  PARENT_PORTAL_TOKEN_MAP_KEY
} from '../shared/parentPortalService.js';
import { buildQueueMessageForStudent } from '../utils/whatsappQueueUtils.js';
import { Lesson, Student, TeacherProfile, Group } from '../types/index.js';

// PORTAL LINK AT REPORT BEGINNING (2026-12-08, Abdo: "اقصد في التقرير
// بتاع ولي الأمر" / "بدل ما التقرير في الاخر" / "نخليه في الأول مع
// البيانات"): the follow-up link goes with the student-data header at
// the start of the individual parent report, not appended at the end.
// Group/bulk sends still get no link; token logic unchanged.

if (typeof localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, val: string) => { store[key] = val; },
    removeItem: (key: string) => { delete store[key]; }
  };
}
if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = globalThis;
}
localStorage.setItem(PARENT_PORTAL_TOKEN_MAP_KEY, JSON.stringify({ st_1: 'AbCdEfGhJkMn' }));

console.log('--- Running Portal Link Report Position Tests ---');

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const egyptian = [
  'السلام عليكم ورحمة الله وبركاته يا فندم 👋',
  'تقرير حصة الألماني اليوم للطالب *طالب تجريبي* 🇩🇪:',
  '📅 اليوم: الثلاثاء (8 ديسمبر 2026)',
  '⏰ الساعة: 5:00 م',
  '🔢 رقم الحصة: الحصة (3 من 8)',
  '',
  '📖 اللي اتشرح النهاردة في الحصة:',
  'درس تجريبي',
  '',
  'مع تحيات: *أ. معلم* 🇩🇪'
].join('\n');

check('PLRP-1: link inserted after student-data header, before lesson body', () => {
  const out = insertParentPortalLinkLineAtStudentData(egyptian, 'st_1');
  const lines = out.split('\n');
  const linkIdx = lines.findIndex((l) => l.startsWith('رابط المتابعة:'));
  assert.ok(linkIdx > 0, 'link line must exist');
  assert.ok(lines[linkIdx - 1].startsWith('🔢'), 'link must follow the student-data header lines');
  assert.ok(linkIdx < lines.findIndex((l) => l.startsWith('📖')), 'link must come before the lesson body');
  assert.ok(!out.trimEnd().endsWith(lines[linkIdx]), 'link must not be at the end');
});

check('PLRP-2: concise/standard 👤 header keeps link with student data', () => {
  const concise = [
    'السلام عليكم ورحمة الله وبركاته، مساء الخير 👋',
    '🇩🇪 كبسولة تقرير حصة الألماني:',
    '👤 الطالب: *طالب تجريبي*',
    '📅 اليوم: الثلاثاء • ⏰ الساعة: 5:00 م',
    '',
    '📖 ما تم شرحه: درس',
    '',
    'تحياتي، *أ. معلم*'
  ].join('\n');
  const out = insertParentPortalLinkLineAtStudentData(concise, 'st_1');
  const lines = out.split('\n');
  const linkIdx = lines.findIndex((l) => l.startsWith('رابط المتابعة:'));
  assert.ok(linkIdx > 0 && linkIdx < lines.findIndex((l) => l.startsWith('📖')),
    'link must sit in the header block');
});

check('PLRP-3: no token / already-present link leaves text unchanged', () => {
  assert.equal(insertParentPortalLinkLineAtStudentData(egyptian, 'st_none'), egyptian);
  const once = insertParentPortalLinkLineAtStudentData(egyptian, 'st_1');
  assert.equal(insertParentPortalLinkLineAtStudentData(once, 'st_1'), once);
});

const profile = { displayName: 'معلم', currency: 'EGP', email: 't@example.com' } as unknown as TeacherProfile;
const group = { id: 'grp_1', name: 'مجموعة', grade: 'Grade 10', type: 'offline', pricePerLesson: 150 } as unknown as Group;
const student = {
  id: 'st_1', name: 'طالب تجريبي', groupId: 'grp_1', grade: 'Grade 10',
  parentName: 'ولي أمر', parentPhone: '01012345678', studentPhone: '01198765432',
  joinedDate: '2026-09-01', documents: []
} as unknown as Student;
const lesson = {
  id: 'les_1', groupId: 'grp_1', date: '2026-12-08', time: '17:00',
  report: { taughtToday: 'درس تجريبي', nextHomework: 'واجب' }
} as unknown as Lesson;

check('PLRP-4: dispatch-queue individual report carries link at beginning', () => {
  const out = buildQueueMessageForStudent(student, lesson, profile, {
    templateType: 'egyptian' as any, group, targetRecipient: 'parent'
  });
  const lines = out.split('\n');
  const linkIdx = lines.findIndex((l) => l.startsWith('رابط المتابعة:'));
  assert.ok(linkIdx > 0, 'queue report must include the link');
  const bodyIdx = lines.findIndex((l) => l.startsWith('📖'));
  assert.ok(bodyIdx === -1 || linkIdx < bodyIdx, 'link must precede the lesson body');
  assert.ok(linkIdx < lines.length - 2, 'link must not be appended at the end');
});

check('PLRP-5: report modal individual sends use beginning insertion; group path untouched', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const modal = readFileSync(join(root, 'src/components/ArabicParentReportModal.tsx'), 'utf8');
  const uses = modal.split('insertParentPortalLinkLineAtStudentData(').length - 1;
  assert.ok(uses >= 2, 'parent + student individual sends must insert at student data');
  assert.ok(!modal.includes('appendParentPortalLinkLine('),
    'report modal must no longer append the link at the end');
});

console.log('All portal-link report-position tests passed.');
