import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_PAYMENT_DUE_TIMING,
  resolvePaymentDueTiming
} from '../shared/paymentDueTiming';

// W1 — per-student payment timing (push-22 follow-up).
// The Student.paymentDueTiming field ('upfront' | 'on_completion') decides
// when a cycle/package fee is due. Old students have no value stored and
// must resolve to the default ('on_completion') — never a crash, never a
// migration. The teacher UI sets it in AddStudentModal (create) and in the
// StudentProfileModal edit tab; the save path preserves it via spread-merge.
// Run with:
//   ./node_modules/.bin/tsx src/tests/paymentDueTiming.test.ts

console.log('--- Running Payment Due Timing Unit Tests (W1) ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

let checks = 0;
function check(ok: unknown, msg: string): void {
  assert.ok(ok, msg);
  checks++;
}

// --- Default constant ---
assert.equal(DEFAULT_PAYMENT_DUE_TIMING, 'on_completion', 'default payment timing must be on_completion');
checks++;

// --- resolvePaymentDueTiming() helper ---
assert.equal(resolvePaymentDueTiming({} as any), 'on_completion', 'absent field resolves to the default');
checks++;
assert.equal(resolvePaymentDueTiming(undefined), 'on_completion', 'undefined student resolves to the default');
checks++;
assert.equal(resolvePaymentDueTiming(null), 'on_completion', 'null student resolves to the default');
checks++;
assert.equal(resolvePaymentDueTiming({ paymentDueTiming: 'upfront' }), 'upfront', 'explicit upfront is kept');
checks++;
assert.equal(resolvePaymentDueTiming({ paymentDueTiming: 'on_completion' }), 'on_completion', 'explicit on_completion is kept');
checks++;

// --- Type + field exist in src/types/index.ts ---
const typesSrc = read('src/types/index.ts');
check(
  typesSrc.includes("export type PaymentDueTiming = 'upfront' | 'on_completion';"),
  'PaymentDueTiming union must be exported from src/types/index.ts'
);
check(
  typesSrc.includes('paymentDueTiming?: PaymentDueTiming;'),
  'Student must carry an optional paymentDueTiming field'
);

// --- Shared module is the single source of truth (no cycle risk) ---
const sharedSrc = read('src/shared/paymentDueTiming.ts');
check(
  sharedSrc.includes("export const DEFAULT_PAYMENT_DUE_TIMING: PaymentDueTiming = 'on_completion';"),
  'DEFAULT_PAYMENT_DUE_TIMING must be defined once in src/shared/paymentDueTiming.ts'
);
check(
  sharedSrc.includes('export function resolvePaymentDueTiming'),
  'resolvePaymentDueTiming helper must live in src/shared/paymentDueTiming.ts'
);
check(
  !sharedSrc.includes("from '../context/") && !sharedSrc.includes("from '../services/") && !sharedSrc.includes("from '../components/"),
  'paymentDueTiming module must not import app code (no cycle risk)'
);

// --- Teacher UI: StudentProfileModal edit tab ---
const profileSrc = read('src/components/StudentProfileModal.tsx');
check(profileSrc.includes('مقدماً مع بداية السايكل'), 'StudentProfileModal must offer the upfront choice');
check(profileSrc.includes('مع اكتمال السايكل'), 'StudentProfileModal must offer the on-completion choice');
check(
  profileSrc.includes("setEditPaymentDueTiming('upfront')") && profileSrc.includes("setEditPaymentDueTiming('on_completion')"),
  'StudentProfileModal selector must set both timing values'
);
check(
  profileSrc.includes('paymentDueTiming: editPaymentDueTiming,'),
  'StudentProfileModal save must pass paymentDueTiming to updateStudent'
);
check(
  profileSrc.includes('resolvePaymentDueTiming(currentStudent)'),
  'StudentProfileModal must resolve the default for old students (no stored value)'
);

// --- Teacher UI: AddStudentModal (create) ---
const addSrc = read('src/components/AddStudentModal.tsx');
check(addSrc.includes('مقدماً مع بداية السايكل'), 'AddStudentModal must offer the upfront choice');
check(addSrc.includes('مع اكتمال السايكل'), 'AddStudentModal must offer the on-completion choice');
check(
  addSrc.includes('paymentDueTiming,') && addSrc.includes('addStudent({'),
  'AddStudentModal must pass paymentDueTiming into addStudent'
);

// --- Save path preserves the field (spread-merge, no field-by-field rebuild) ---
// updateStudent/addStudent live in the lessons domain since the AppContext split.
const ctxSrc = read('src/context/domains/lessons.ts');
check(
  // F12 (fourth pass) wraps the merged student in stampFieldTimestamps —
  // the spread-merge itself is unchanged, so the pin matches the merge
  // expression without the `return ` prefix.
  ctxSrc.includes('wrapMutation({ ...s, ...nextUpdates } as Student)'),
  'updateStudent must spread-merge updates so paymentDueTiming survives'
);
check(
  ctxSrc.includes('...studentData,'),
  'addStudent must spread studentData so paymentDueTiming survives creation'
);

console.log(`ALL PASSED (${checks} checks)`);
