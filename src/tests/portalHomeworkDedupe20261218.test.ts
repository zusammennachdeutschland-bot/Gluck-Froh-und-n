/**
 * Portal homework duplicated (Abdo screenshot 2026-12-18): the report save
 * writes the same homework text into homeworkTitle + arabicHomeworkRequired,
 * so the portal showed it as bold title AND body. Dedupe at snapshot build
 * AND page render (published snapshots heal without republish).
 * Run: tsx src/tests/portalHomeworkDedupe20261218.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildParentPortalSnapshotForStudent,
  dedupePortalHomeworkText
} from '../services/parentPortalSnapshotPublisher';
import type { Group, Lesson, Student } from '../types';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
const SID = 'stu_dupe';
const student = { id: SID, name: 'Test', groupId: 'grp_dupe', status: 'active' } as Student;
const group = { id: 'grp_dupe', name: 'G', type: 'online', sessionCount: 4, startingSessionNumber: 1 } as Group;
const lesson = (report: any): Lesson =>
  ({ id: 'l1', date: '2026-12-17', groupId: 'grp_dupe', title: 'G Lektion', time: '09:00', type: 'online', status: 'completed', report }) as Lesson;

let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed += 1; console.log(`  ✓ ${name}`); };

const AR = 'اعمل بحث عن المدينة الألمانية اللي هتبعتها لك على الواتساب';

check('title == text collapses to one body copy', () => {
  assert.deepEqual(dedupePortalHomeworkText(AR, AR), { title: '', writtenText: AR });
});

check('normalized-equal (extra spaces / trailing punctuation / diacritics) collapses', () => {
  assert.equal(dedupePortalHomeworkText(`  ${AR.replace(/ /g, '  ')} `, AR).title, '');
  assert.equal(dedupePortalHomeworkText(`${AR}.`, AR).title, '');
  assert.equal(dedupePortalHomeworkText('اِعْمَل بحث', 'اعمل بحث').title, '');
});

check('genuinely distinct title + body both survive', () => {
  assert.deepEqual(dedupePortalHomeworkText('Wohnen', AR), { title: 'Wohnen', writtenText: AR });
  assert.deepEqual(
    dedupePortalHomeworkText('Seite 12', 'Seite 13'),
    { title: 'Seite 12', writtenText: 'Seite 13' }
  );
});

check('empty title / empty body / both empty', () => {
  assert.deepEqual(dedupePortalHomeworkText('', AR), { title: '', writtenText: AR });
  assert.deepEqual(dedupePortalHomeworkText('Wohnen', ''), { title: 'Wohnen', writtenText: '' });
  assert.deepEqual(dedupePortalHomeworkText('', ''), { title: '', writtenText: '' });
});

check('snapshot builder publishes the deduped row (report-save shape)', () => {
  const snap = buildParentPortalSnapshotForStudent(
    student, group,
    [lesson({ homeworkTitle: AR, homeworkDescription: AR, arabicHomeworkRequired: AR })],
    [group], []
  );
  assert.equal(snap.openHomework.length, 1);
  assert.equal(snap.openHomework[0].title, '');
  assert.equal(snap.openHomework[0].writtenText, AR);
  assert.equal(snap.openHomework[0].date, '2026-12-17');
});

check('snapshot builder keeps a distinct online-homework title', () => {
  const snap = buildParentPortalSnapshotForStudent(
    student, group,
    [lesson({ onlineHomeworkTitle: 'Wohnen Quiz', homeworkTitle: AR, arabicHomeworkRequired: AR })],
    [group], []
  );
  assert.equal(snap.openHomework[0].title, 'Wohnen Quiz');
  assert.equal(snap.openHomework[0].writtenText, AR);
});

check('portal page dedupes at render (heals published snapshots, both surfaces share renderHwRow)', () => {
  const page = read('src/pages/ParentPortalPage.tsx');
  assert.ok(page.includes('dedupePortalHomeworkText(\n      hw.title,'), 'renderHwRow dedupes');
  assert.ok(page.includes('renderHwRow(homework[0], 0)'), 'home preview uses renderHwRow');
  assert.ok(page.includes('renderHwRow(hw, idx)'), 'homework tab uses renderHwRow');
});

check('server DTO does not resurrect a generic title for deduped rows', () => {
  const api = read('src/api/expressApp.ts');
  assert.ok(!api.includes("title: String(row.title || 'Hausaufgabe')"), 'snapshot row default cleared');
  assert.ok(!api.includes("existing?.title || 'Hausaufgabe'"), 'live row default cleared');
});

console.log(`portalHomeworkDedupe20261218: ${passed} checks passed`);
