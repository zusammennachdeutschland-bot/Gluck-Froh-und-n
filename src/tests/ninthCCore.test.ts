/**
 * Ninth-review core batch (N9-C3..N9-C10) regression tests.
 *
 * C1/C2 live in src/tests/mcpServer.test.ts (MCP-24c / MCP-31, live
 * HTTP + in-memory Firestore). C7's behaviour lives in
 * src/tests/homeworkAccountIsolation.test.ts (rules evaluator updated
 * for the removed client update rule). This file covers the rest:
 * C6 has a real unit test (pure validator); C3/C4/C5/C7/C8/C9/C10 are
 * static assertions — no unit test is natural for a CSS rule, a
 * Tailwind variant, a class-name bump, a Firestore-rules line, a DOM
 * focus trap, or an aria-label — so the source itself is asserted.
 *
 * Run: ./node_modules/.bin/tsx src/tests/ninthCCore.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  validateSchoolLogoFile,
  downscaleSchoolLogoDataUrl,
  SCHOOL_LOGO_MAX_BYTES
} from '../utils/schoolLogoUpload';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
let passed = 0;
const ok = (cond: boolean, msg: string) => {
  assert.ok(cond, msg);
  passed++;
};

// N9-C3: global :focus-visible rule exists in index.css, unlayered so
// it beats Tailwind's layered `focus:outline-none` utilities.
{
  const css = read('src/index.css');
  ok(css.includes(':focus-visible'), 'N9-C3: index.css has a :focus-visible rule');
  ok(
    /:focus-visible\s*\{\s*outline:\s*2px solid/.test(css),
    'N9-C3: :focus-visible sets a visible 2px outline'
  );
  ok(css.includes('outline-offset: 2px'), 'N9-C3: :focus-visible sets an outline offset');
  // The rule must sit outside any @layer block: unlayered author CSS
  // wins over Tailwind's layered utilities.
  const focusIdx = css.indexOf(':focus-visible {');
  const layerBefore = css.lastIndexOf('@layer', focusIdx);
  const layerCloseBefore =
    layerBefore === -1 ? true : css.slice(layerBefore, focusIdx).includes('}');
  ok(layerCloseBefore, 'N9-C3: :focus-visible rule is unlayered (beats focus:outline-none)');
}

// N9-C4: the `xs:` variant is defined, so the 7 production `xs:`
// uses (Pagination, finance pickers, RandomStudentPickerModal,
// ReportLanguageToggle, Lernstudio homework modal) actually apply.
{
  const css = read('src/index.css');
  ok(
    css.includes('@custom-variant xs (@media (min-width: 30rem))'),
    'N9-C4: index.css defines the xs custom variant at 30rem'
  );
  const xsUses = [
    'src/components/common/Pagination.tsx',
    'src/components/finance/FinanceStudentPayments.tsx',
    'src/components/RandomStudentPickerModal.tsx',
    'src/components/ReportLanguageToggle.tsx',
    'src/shared/components/LernstudioHomeworkModal.tsx'
  ];
  for (const file of xsUses) {
    ok(read(file).includes('xs:'), `N9-C4: ${file} still uses xs: (now live)`);
  }
}

// N9-C5: no sub-44px touch targets remain in the recurring button
// classes; pagination chips are 44px.
{
  const srcDir = path.join(root, 'src');
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      return e.isDirectory() ? walk(p) : [p];
    });
  const bad: string[] = [];
  for (const file of walk(srcDir)) {
    if (!/\.(tsx?|css)$/.test(file)) continue;
    if (file.includes(`${path.sep}tests${path.sep}`)) continue;
    const text = fs.readFileSync(file, 'utf8');
    if (/min-[hw]-\[(40|42)px\]/.test(text)) bad.push(path.relative(root, file));
  }
  ok(bad.length === 0, `N9-C5: no min-h/w-[40px]/[42px] left in src (found: ${bad.join(', ') || 'none'})`);
  const pagination = read('src/components/common/Pagination.tsx');
  ok(!pagination.includes('w-8 h-8'), 'N9-C5: pagination buttons are no longer 32px');
  ok(pagination.includes('w-11 h-11'), 'N9-C5: pagination buttons are 44px (w-11 h-11)');
  ok(pagination.includes('min-w-11 h-11'), 'N9-C5: pagination page chips are 44px');
}

// N9-C6: logo validation — pure unit test.
{
  assert.deepEqual(validateSchoolLogoFile({ type: 'image/png', size: 100_000 }), { ok: true });
  passed++;
  assert.deepEqual(validateSchoolLogoFile({ type: 'image/jpeg', size: SCHOOL_LOGO_MAX_BYTES }), { ok: true });
  passed++;
  assert.deepEqual(validateSchoolLogoFile({ type: 'image/png', size: SCHOOL_LOGO_MAX_BYTES + 1 }), {
    ok: false,
    reason: 'size'
  });
  passed++;
  assert.deepEqual(validateSchoolLogoFile({ type: 'application/pdf', size: 10_000 }), {
    ok: false,
    reason: 'type'
  });
  passed++;
  assert.deepEqual(validateSchoolLogoFile({ type: 'video/mp4', size: 10_000 }), {
    ok: false,
    reason: 'type'
  });
  passed++;
  assert.deepEqual(validateSchoolLogoFile({ type: '', size: 0 }), { ok: false, reason: 'type' });
  passed++;
  // Downscale is a no-op without a DOM / for a small image.
  const small = 'data:image/png;base64,AAAA';
  assert.equal(await downscaleSchoolLogoDataUrl(small, 'image/png'), small);
  passed++;
  // The handler actually uses the validator and surfaces the error.
  const section = read('src/components/SchoolSettingsSection.tsx');
  ok(section.includes('validateSchoolLogoFile(file)'), 'N9-C6: logo handler validates the file');
  ok(section.includes('downscaleSchoolLogoDataUrl'), 'N9-C6: logo handler downscales before storing');
  ok(section.includes('logoError'), 'N9-C6: logo rejection is shown to the teacher');
}

// N9-C7: the client `allow update` rule on homework_submissions is
// gone — submissions are server-only (POST /api/homework/submit).
{
  const rules = read('firestore.rules');
  const start = rules.indexOf('match /homework_submissions/{submissionId}');
  assert.ok(start >= 0, 'N9-C7: homework_submissions block exists');
  const end = rules.indexOf('match /workspace_chunks/', start);
  const block = rules.slice(start, end);
  ok(!block.includes('allow update'), 'N9-C7: no client allow update on homework_submissions');
  ok(block.includes('allow get, list'), 'N9-C7: teacher get/list stays');
  ok(block.includes('allow delete'), 'N9-C7: teacher delete stays');
  ok(rules.includes('N9-C7'), 'N9-C7: the removal is documented in the rules comment');
}

// N9-C8: inAppConfirm traps Tab and restores focus on close.
{
  const dialog = read('src/shared/inAppDialog.ts');
  ok(dialog.includes("e.key === 'Tab'"), 'N9-C8: inAppConfirm handles Tab');
  ok(dialog.includes('previouslyFocused'), 'N9-C8: inAppConfirm remembers the previously focused element');
  ok(
    dialog.includes('previouslyFocused.focus()'),
    'N9-C8: inAppConfirm restores focus on close'
  );
}

// N9-C9: no phantom manager id 'm1' fallback when adding a secretary.
{
  const section = read('src/components/SchoolSettingsSection.tsx');
  ok(!section.includes("|| 'm1'"), "N9-C9: no 'm1' fallback in handleAddSecretary");
  ok(
    section.includes('if (!targetManagerId) return;'),
    'N9-C9: adding a secretary is blocked when no manager exists'
  );
  ok(
    section.includes('disabled={stageManagers.length === 0}'),
    'N9-C9: the secretary Add button is disabled with no managers'
  );
}

// N9-C10: the Settings search input has an accessible name.
{
  const settings = read('src/components/SettingsView.tsx');
  const searchIdx = settings.indexOf('type="search"');
  assert.ok(searchIdx >= 0, 'N9-C10: settings search input exists');
  const inputBlock = settings.slice(searchIdx, searchIdx + 600);
  ok(inputBlock.includes('aria-label='), 'N9-C10: search input has an aria-label');
}

console.log(`✅ ninth-pass core batch (N9-C3..N9-C10): ${passed} assertions passed`);
