/** Discovery team C 2026-12-21: Boody execution/intelligence/security.
 * Weak confirm never executes a dangerous card; sensitive ops need a
 * card; persistence/backup/finance failures are never claimed done. */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { isDangerousBoodyAction } from '../utils/boodyParity';

const view = readFileSync(new URL('../components/AiAssistantView.tsx', import.meta.url), 'utf8');

// Sensitive ops are dangerous (confirmation card), not safe auto-run.
assert.equal(isDangerousBoodyAction({ type: 'export_backup' }), true, 'export_backup needs card');
for (const op of ['set_mirror_provider', 'set_grain_settings', 'set_zoom_settings', 'publish_portal_snapshot'])
  assert.equal(isDangerousBoodyAction({ type: 'app_command', op }), true, `${op} needs card`);
// Safe reversible ops stay safe.
assert.equal(isDangerousBoodyAction({ type: 'navigate' }), false);
assert.equal(isDangerousBoodyAction({ type: 'app_command', op: 'worship_mark' }), false);
// Money/bulk danger classification (weak تمام must not execute these).
assert.equal(isDangerousBoodyAction({ type: 'record_payment' }), true);
assert.equal(isDangerousBoodyAction({ type: 'advance_payment' }), true);
assert.equal(isDangerousBoodyAction({ type: 'app_command', op: 'promote_students' }), true);

// Weak-confirm guard covers ALL dangerous pending actions.
assert.ok(view.includes('const destructive=pending.some((a:any)=>isDangerousBoodyAction(a));'),
  'weak confirm guard uses isDangerousBoodyAction');
// Persistence honesty: memory/task quota failure is said, not claimed.
assert.ok(view.includes('مش هقول افتكرت وهي هتضيع'), 'memory quota honest');
assert.ok(view.includes('مش هقول خدتها وهي هتضيع'), 'task quota honest');
assert.ok(view.includes("throw new Error('مساحة التخزين مليانة، الذاكرة ما اتحفظتش على الجهاز')"));
assert.ok(view.includes("throw new Error('مساحة التخزين مليانة، المهمة ما اتحفظتش على الجهاز')"));
// Backup failure throws instead of نفذت + note.
assert.ok(view.includes("if(r===false||r==null)throw new Error('النسخة الاحتياطية ما اتعملتش')"));
// Finance: no account = honest failure, created tx verified.
assert.ok(view.includes('مفيش حساب مالي مصري متاح أسجل عليه'));
assert.ok(view.includes("if(!tx?.id)throw new Error('الحركة المالية ما اتسجلتش')"));
assert.ok(view.includes('مفيش حساب مالي مصري متاح أسجل عليه الدفع المقدم'));
// Group lesson generation failure is a visible note, not swallowed.
assert.ok(view.includes('الجروب اتعمل بس حصصه ما اتولدتش'));
// Reschedule false return is a failure.
assert.ok(view.includes('mustOk(await app.updateLesson(a.lessonId'));
console.log('boodyDiscoveryC20261221 ok');
