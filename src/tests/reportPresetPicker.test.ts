/**
 * X-P2-25: two preset templates with "(عنوانه)" are never filled.
 *
 * `insertPreset` replaced "(عنوان الدرس)" only, so the two presets using
 * "(عنوانه)" inserted the literal text "(عنوانه)" into the report field:
 * `hw-prepare-next-lesson` ("تحضير الدرس القادم (عنوانه)") and
 * `exp-read-understand-text` ("قراءة وفهم نص (عنوانه)").
 *
 * Covers `resolvePresetLine` (the replacement used by `insertPreset`).
 *
 * Run: tsx src/tests/reportPresetPicker.test.ts
 */
import assert from 'node:assert/strict';
import {
  EXPLANATION_REPORT_PRESETS,
  HOMEWORK_REPORT_PRESETS,
  resolvePresetLine
} from '../components/ReportPresetPicker';

console.log('--- Running Report Preset Picker (عنوانه Placeholder) Unit Tests ---');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const TITLE = 'Lektion 15: Mein Tagesablauf';

// --- 1. The required test: presets with (عنوانه) insert the lesson title --
check('preset with (عنوانه) inserts the lesson title', () => {
  const hw = HOMEWORK_REPORT_PRESETS.find((p) => p.id === 'hw-prepare-next-lesson');
  assert.ok(hw, 'hw-prepare-next-lesson must exist');
  assert.equal(resolvePresetLine(hw.text, TITLE), `تحضير الدرس القادم ${TITLE}`);

  const exp = EXPLANATION_REPORT_PRESETS.find((p) => p.id === 'exp-read-understand-text');
  assert.ok(exp, 'exp-read-understand-text must exist');
  assert.equal(resolvePresetLine(exp.text, TITLE), `قراءة وفهم نص ${TITLE}`);
});

// --- 2. No literal "(عنوانه)" survives in any preset -----------------------
check('X-P2-25.1: no preset inserts a literal "(عنوانه)" once a title is known', () => {
  for (const preset of [...HOMEWORK_REPORT_PRESETS, ...EXPLANATION_REPORT_PRESETS]) {
    const line = resolvePresetLine(preset.text, TITLE);
    assert.ok(!line.includes('(عنوانه)'), `${preset.id} still contains "(عنوانه)": ${line}`);
    assert.ok(!line.includes('(عنوان الدرس)'), `${preset.id} still contains "(عنوان الدرس)": ${line}`);
  }
});

// --- 3. The old placeholder still works ------------------------------------
check('X-P2-25.2: presets with (عنوان الدرس) still insert the lesson title', () => {
  const hw = HOMEWORK_REPORT_PRESETS.find((p) => p.id === 'hw-memorize-lesson');
  assert.ok(hw, 'hw-memorize-lesson must exist');
  assert.equal(resolvePresetLine(hw.text, TITLE), `حفظ ${TITLE}`);
  const review = HOMEWORK_REPORT_PRESETS.find((p) => p.id === 'hw-review-lesson');
  assert.ok(review, 'hw-review-lesson must exist');
  assert.equal(resolvePresetLine(review.text, TITLE), `مراجعة ${TITLE}`);
});

// --- 4. No title → text passes through untouched ----------------------------
check('X-P2-25.3: with no lesson title the preset text is inserted as-is', () => {
  assert.equal(resolvePresetLine('تحضير الدرس القادم (عنوانه)', ''), 'تحضير الدرس القادم (عنوانه)');
  assert.equal(resolvePresetLine('حفظ (عنوان الدرس)', '   '), 'حفظ (عنوان الدرس)');
});

// --- 5. Other placeholders are left for the teacher -------------------------
check('X-P2-25.4: other placeholders (اسم القاعدة, …) are not touched', () => {
  assert.equal(resolvePresetLine('مراجعة قاعدة (اسم القاعدة)', TITLE), 'مراجعة قاعدة (اسم القاعدة)');
  assert.equal(resolvePresetLine('حل تدريبات صفحة …', TITLE), 'حل تدريبات صفحة …');
  assert.equal(resolvePresetLine('تصريف الأفعال (اسم الفعل)', TITLE), 'تصريف الأفعال (اسم الفعل)');
});

console.log(`✅ All Report Preset Picker (عنوانه Placeholder) Unit Tests Passed (${passed} checks)!`);
