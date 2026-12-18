#!/usr/bin/env node
'use strict';

/**
 * CI guard: every src/tests/*.test.ts file must be EXECUTED by the `test`
 * script in package.json — as an exact `tsx src/tests/<file>` command in
 * the && chain, exactly once. (Review20: the old substring check passed
 * for `echo src/tests/x.test.ts` and never detected duplicates.) The
 * games-QA and Telegram-mirror suites must also ride the chain so local
 * `npm test` and the sharded CI run cannot silently skip them.
 *
 * Usage: node scripts/check_test_coverage.cjs
 * (also run from CI: lint-and-typecheck job in .github/workflows/build-apk.yml)
 */

const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
const testScript = String(pkg.scripts && pkg.scripts.test ? pkg.scripts.test : '');

const testsDir = path.join(repoRoot, 'src', 'tests');
const onDisk = fs.readdirSync(testsDir).filter((f) => f.endsWith('.test.ts')).sort();

const commands = testScript.split('&&').map((c) => c.trim()).filter(Boolean);
const problems = [];

const executed = [];
for (const cmd of commands) {
  const m = /^tsx src\/tests\/([A-Za-z0-9_.-]+\.test\.ts)$/.exec(cmd);
  if (m) {
    executed.push(m[1]);
  } else if (cmd !== 'npm run test:games-qa' && cmd !== 'npm run test:telegram') {
    problems.push(`unexpected command in "test" chain (not an exact tsx test run): ${cmd}`);
  }
}

for (const extra of ['npm run test:games-qa', 'npm run test:telegram']) {
  const n = commands.filter((c) => c === extra).length;
  if (n !== 1) problems.push(`"${extra}" must appear exactly once in the "test" chain (found ${n})`);
}

const counts = new Map();
for (const f of executed) counts.set(f, (counts.get(f) || 0) + 1);
for (const [f, n] of counts) {
  if (n > 1) problems.push(`src/tests/${f} is executed ${n} times in the "test" chain`);
  if (!onDisk.includes(f)) problems.push(`src/tests/${f} is in the "test" chain but does not exist on disk`);
}
for (const f of onDisk) {
  if (!counts.has(f)) problems.push(`src/tests/${f} is NOT executed by the "test" script`);
}

if (problems.length > 0) {
  console.error(`\u274c Test coverage guard failed (${problems.length} problem(s)):`);
  for (const p of problems) console.error(`   - ${p}`);
  process.exit(1);
}

console.log(
  `\u2705 All ${onDisk.length} test files in src/tests/ are executed exactly once by the "test" script (+ games-qa + telegram).`
);
