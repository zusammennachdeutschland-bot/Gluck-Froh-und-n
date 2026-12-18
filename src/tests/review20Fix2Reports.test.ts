/**
 * Review20 FIX2 — reports: crossD 3×P3 + army10 items the lessons/reports
 * fix team missed (it worked from the brief; army10 file landed later):
 * P3-6 vanished session filter, P3-8 mark-all synced dispatched map,
 * P3-10 custom-template $-sequences + group-invite trailing slash.
 * Plus mobile05 handed-off shared items (ReportLanguageToggle,
 * Pagination select; DrillInPageShell close was already 44px).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildQueueMessageForStudent } from '../utils/whatsappQueueUtils';
import { resolveGroupInviteLink, buildWhatsAppGroupUrl } from '../utils/phoneUtils';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f: string) => fs.readFileSync(path.join(rootDir, f), 'utf8');
const queue = read('src/components/WhatsAppDispatchQueueModal.tsx');
const teilen = read('src/components/ArabicParentReportModal.tsx');
const lessonModal = read('src/components/LessonControlModal.tsx');
const toggle = read('src/components/ReportLanguageToggle.tsx');
const pagination = read('src/components/common/Pagination.tsx');
const shell = read('src/shared/components/DrillInPageShell.tsx');
const count = (s: string, re: RegExp) => (s.match(re) || []).length;

// --- Army10 P3-10a: custom template $-sequences survive verbatim ---
const student: any = { id: 's1', name: 'طالب $& $$', parentName: "ولي $' الأمر" };
const lesson: any = {
  id: 'l1', date: '2026-12-18', time: '17:00', title: 'Gruppe $`',
  report: { topicCovered: 'Wohnen $&', homeworkRequired: 'pay $& and $$' },
};
const profile: any = { name: 'Abdo' };
const custom = buildQueueMessageForStudent(student, lesson, profile, {
  templateType: 'custom',
  customTemplate: '{اسم_الطالب}|{اسم_ولي_الأمر}|{الشرح}|{الواجب}',
} as any);
assert.ok(custom.includes('pay $& and $$'), `homework $-sequences verbatim: ${custom}`);
assert.ok(!custom.includes('pay {الواجب}'), 'no $& placeholder rewrite');
assert.ok(custom.includes('$&'), 'student/topic $& verbatim');

// --- Army10 P3-10b: group invite trailing slash ---
assert.equal(
  resolveGroupInviteLink('https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv/'),
  'https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv/',
  'trailing-slash invite accepted');
assert.equal(
  resolveGroupInviteLink('https://chat.whatsapp.com/invite/AbCdEfGhIjKlMnOpQrStUv/'),
  'https://chat.whatsapp.com/invite/AbCdEfGhIjKlMnOpQrStUv/',
  'invite/ + trailing slash accepted');
assert.equal(resolveGroupInviteLink('https://chat.whatsapp.com/short/'), '', 'short code still rejected');
assert.equal(resolveGroupInviteLink('https://evil.example.com/AbCdEfGhIjKlMnOpQrStUv/'), '', 'wrong host still rejected');
const ext = buildWhatsAppGroupUrl('https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv/', { externalApp: true } as any);
assert.ok(!ext.includes('%2F') && !ext.endsWith('/'), `external code has no slash: ${ext}`);

// --- Army10 P3-6: vanished session => empty queue, never whole day ---
assert.ok(queue.includes('return base.filter(l => l.id === selectedSessionId);'),
  'session filter returns the (possibly empty) match');
assert.ok(!queue.includes('if (found.length > 0) return found;'), 'no whole-day fallback');
assert.ok(queue.includes('Selected session no longer available'), 'vanished session shown honestly in picker');

// --- Army10 P3-8: mark-all writes synced whatsAppDispatchedStudents ---
const markAll = queue.slice(queue.indexOf('const handleMarkAllSent'), queue.indexOf('// Keyboard shortcut listener'));
assert.ok(markAll.includes('dispatchedByLesson'), 'mark-all batches dispatched students per lesson');
assert.ok(markAll.includes("recipientTarget === 'parent' && templateType !== 'reminder'"),
  'same scope as handleConfirmSent');
assert.ok(markAll.includes('updateLesson(dispatchedLesson.id, { whatsAppDispatchedStudents: next }, dispatchedLesson)'),
  'mark-all writes the synced lesson map');
assert.ok(markAll.includes('next[id] = next[id] || timeStr'), 'existing dispatch times preserved');

// --- CrossD P3-3: copy claims success only after clipboard resolves ---
assert.ok(teilen.includes('await navigator.clipboard.writeText(finalGeneratedText);'),
  'handleCopyText awaits clipboard');
assert.ok(!teilen.includes('navigator.clipboard.writeText(finalGeneratedText);\n    setCopied(true);'),
  'no unawaited copy + immediate success');
assert.ok(teilen.includes('Copy failed — copy the text manually'), 'copy failure toasts');

// --- CrossD P3-2: 11 icon-only teilen buttons have aria-label = title ---
for (const label of ['Insert recording link', 'Add Part 2 Recording', 'Remove Part 2',
  'Cycle Report Phrasing', 'Report image', 'Open group']) {
  assert.ok(count(teilen, new RegExp(`aria-label=\\{_t\\('[^']*', '${label}'`, 'g')) >= 1,
    `aria-label for ${label}`);
}
assert.equal(count(teilen, /aria-label=\{_t\('مسح', 'Clear', 'Löschen'\)\}/g), 3, 'three clear buttons labelled');
assert.ok(teilen.includes("aria-label={copied ? t('auto_copied') : t('auto_copy_text')}"), 'copy button labelled');
assert.ok(teilen.includes("aria-label={linkCopied ? t('auto_copied') : t('auto_copy_text')}"), 'portal copy labelled');

// --- CrossD P3-1: lesson footer cancel targets >= 44px ---
assert.ok(lessonModal.includes('hover:text-red-300 min-h-[44px] py-1.5'), 'cancel line 44px');
assert.ok(lessonModal.includes("aria-label={_t('إغلاق', 'Close', 'Schließen')}"), 'cancel-prompt X labelled');
assert.ok(count(lessonModal, /px-4 min-h-\[44px\]/g) >= 2, 'cancel prompt Back/Yes 44px');
assert.ok(!lessonModal.includes('px-3 py-1.5 bg-red-600'), 'destructive confirm no longer ~30px');

// --- Mobile05 handed-off shared items ---
assert.ok(toggle.includes('min-h-[44px] min-w-[44px]'), 'language segments 44px');
assert.ok(toggle.includes('aria-pressed={isActive}'), 'language segments aria-pressed');
assert.ok(pagination.includes('px-2 min-h-[44px] text-xs'), 'page-size select 44px');
assert.ok(pagination.includes("aria-label={_t('عدد العناصر لكل صفحة'"), 'page-size select labelled');
assert.ok(shell.includes('min-w-[44px] min-h-[44px]'), 'DrillInPageShell back already 44px (no 36px close)');

console.log('review20Fix2Reports: PASS');
