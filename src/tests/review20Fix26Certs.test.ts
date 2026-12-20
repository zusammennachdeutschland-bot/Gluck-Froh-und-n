import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAllMeetingsExportForAi } from '../services/aiMeetingExportService';

// Review20 fix26 (certs/exports partition): 7 findings.
// Run: npx tsx src/tests/review20Fix26Certs.test.ts
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

// #4 behavioral: archived students must not appear in the AI export,
// neither via group membership nor via a standalone lesson's studentName.
check('#4 AI meeting export excludes archived students', () => {
  const payload = buildAllMeetingsExportForAi({
    referenceDate: new Date(2026, 5, 1, 8, 0, 0, 0),
    horizonDays: 14,
    groups: [{
      id: 'g1', name: 'Group One', type: 'online', status: 'active',
      schedules: [{ day: 'Mo', time: '18:00' }], lessonDurationMinutes: 60,
      scheduleRecurrence: 'weekly'
    } as any],
    lessons: [{
      id: 'l-solo', groupId: 'g1', studentId: 's-archived', studentName: 'Archived Solo',
      date: '2026-06-01', time: '18:00', durationMinutes: 60, type: 'online', status: 'scheduled'
    } as any],
    students: [
      { id: 's-active', name: 'Active Kid', groupId: 'g1', status: 'active' } as any,
      { id: 's-archived', name: 'Archived Kid', groupId: 'g1', status: 'archived' } as any,
      { id: 's-deleted', name: 'Deleted Kid', groupId: 'g1', deleted: true } as any
    ]
  });
  assert.ok(payload.meetings.length > 0, 'meetings exported');
  const names = payload.meetings.map(m => m.studentName || '').join(' | ');
  assert.ok(names.includes('Active Kid'), names);
  assert.ok(!names.includes('Archived'), names);
  assert.ok(!names.includes('Deleted'), names);
});

// #2 parallel render race on the live-document guard
check('#2 renderWithHtml2Canvas serializes renders', () => {
  const src = read('src/utils/html2canvasColorSanitize.ts');
  assert.ok(src.includes('let renderQueue'), 'module render queue exists');
  assert.ok(src.includes('renderQueue.then('), 'renders chain on the queue');
  assert.ok(src.includes('renderQueue = run.catch('), 'queue survives a failed render');
  assert.ok(src.includes('async function renderWithHtml2CanvasOnce'), 'guard body is the queued unit');
});

// #1 share/WhatsApp silent failure
check('#1 cert share/WhatsApp failures surface, no text-only fallback', () => {
  const src = read('src/utils/certificateExportUtils.ts');
  assert.ok(src.includes('notifyCertShareFailure'), 'failure notifier exists');
  assert.ok((src.match(/await notifyCertShareFailure/g) || []).length >= 4, 'all failure paths notify');
  const wa = src.slice(src.indexOf('export async function sendCertificateWhatsApp'));
  assert.ok(!wa.includes('Fallback to text link'), 'no silent text-only WhatsApp fallback');
  assert.ok(src.includes('if (!reg.nativeUri)'), 'native-without-uri is a failure, not a web download');
});

// #3 master schedule save/share semantics
check('#3 master schedule save does not share, share does', () => {
  const svc = read('src/services/masterScheduleExportService.ts');
  assert.ok(svc.includes("mode: MasterScheduleExportMode = 'save'"), 'mode param defaults to save');
  assert.ok(svc.includes("if (mode === 'share')"), 'share sheet only in share mode');
  const modal = read('src/components/SchoolScheduleExportModal.tsx');
  assert.ok(modal.includes("'pdf', 'save')") && modal.includes("'image', 'save')"), 'save button passes save');
  assert.ok(modal.includes("'share')"), 'share button passes share');
});

// #5 cleanup leaks
check('#5 export temp DOM cleaned in finally', () => {
  const master = read('src/services/masterScheduleExportService.ts');
  assert.ok(master.includes('} finally {\n    // Review20 fix26 #5'), 'master container finally-cleanup');
  assert.ok(master.includes('document.body.removeChild(link)'), 'master download link removed');
  const weekly = read('src/utils/weeklyPlanPrintUtils.ts');
  assert.equal((weekly.match(/Review20 fix26 #5/g) || []).length, 2, 'both weekly-plan renders finally-cleanup');
  const cert = read('src/utils/certificateExportUtils.ts');
  assert.ok(cert.includes('clearTimeout(timeoutId)'), 'cert render timeout cleared');
  // No <img> element in the render path anymore (2026-12-20): cleanup
  // is offscreen-root unmount + temp container removal in finally.
  assert.ok(cert.includes('rootToUnmount.unmount()'), 'cert offscreen root unmounted');
  assert.ok(cert.includes('document.body.removeChild(tempContainer)'), 'cert temp container removed');
  assert.ok(!cert.includes('setTimeout(() => {\n          try {\n            rootToUnmount'), 'no deferred cert cleanup');
});

// #6 empty title
check('#6 empty certificate title falls back everywhere', () => {
  const create = read('src/components/certificates/CreateCertificateModal.tsx');
  assert.ok(!create.includes('title: courseOrLevelTitle.trim(),'), 'save never stores empty title');
  assert.ok((create.match(/courseOrLevelTitle\.trim\(\) \|\| 'Certificate of Excellence'/g) || []).length >= 3,
    'preview + create + edit all fall back');
  const cert = read('src/utils/certificateExportUtils.ts');
  assert.ok(cert.includes('export function nonEmptyCertText'), 'trim-aware fallback helper');
  assert.ok(cert.includes("title = nonEmptyCertText(title, 'Student Certificate')"), 'share normalizes title');
  assert.ok(cert.includes("title = nonEmptyCertText(title, 'Zertifikat')"), 'WhatsApp normalizes title');
});

// #7 monthly ICS download
check('#7 monthly ICS saves via registry, delayed web revoke', () => {
  const modal = read('src/components/ExportMonthlyCalendarModal.tsx');
  assert.ok(modal.includes('saveToPhoneSubfolderAndRegister({'), 'ICS saved+registered like other exports');
  assert.ok(modal.includes('showNativeToast: true'), 'native save is not silent');
  assert.ok(!modal.includes('directory: Directory.Documents'), 'no silent Documents-root write');
  const dl = modal.slice(modal.indexOf('const downloadIcsOnWeb'));
  assert.ok(dl.indexOf('setTimeout') < dl.indexOf('URL.revokeObjectURL(url)'), 'revoke delayed past click');
  assert.ok(!modal.includes('Filesystem.writeFile'), 'no direct filesystem bypass');
});

console.log(`review20Fix26Certs: ${passed} checks passed`);
