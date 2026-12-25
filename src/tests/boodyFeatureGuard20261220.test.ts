import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ALL_ACTION_TYPES, MODALS, TAB_SUBS } from '../utils/aiAssistant';
import { PARITY_OPS } from '../utils/boodyParity';
import {
  BOODY_FEATURE_FILE_COVERAGE,
  BOODY_MODAL_COVERAGE,
  BOODY_SERVICE_FILE_BASELINE_20261220,
  BOODY_SUB_COVERAGE,
  BOODY_TAB_COVERAGE,
  BOODY_UI_FILE_BASELINE_20261220,
  findUncoveredBoodyFeatureFiles,
  type BoodyFeatureCoverage,
  type BoodyFileCoverage,
} from '../utils/boodyFeatureRegistry';

/**
 * Standing rule guard (Abdo, 2026-12-20): «أي حاجة جديدة أحطها خليه
 * ليه أوبشن ليها». A new tab, sub-section, modal, component/page
 * file, or service file must ship with a Boody action registered in
 * src/utils/boodyFeatureRegistry.ts in the same change — otherwise
 * this test fails and names exactly what is missing.
 */
const read = (p: string) => readFileSync(p, 'utf8');
const quoted = (src: string) => [...src.matchAll(/'([^']+)'/g)].map((m) => m[1]);
const sorted = (xs: readonly string[]) => [...xs].sort();
const NAV_ONLY = new Set(['navigate', 'open_modal', 'open_student', 'open_group', 'open_lesson']);

function unionAfter(file: string, marker: string): string[] {
  const src = read(file);
  const at = src.indexOf(marker);
  assert.ok(at >= 0, `${file}: marker not found: ${marker}`);
  const tail = src.slice(at + marker.length);
  const end = tail.search(/[;>=]/);
  assert.ok(end > 0, `${file}: union after ${marker} not terminated`);
  return quoted(tail.slice(0, end));
}

function validateCoverage(entry: BoodyFeatureCoverage | BoodyFileCoverage, where: string) {
  assert.ok(entry.labelAr.trim().length > 0, `${where}: Arabic label required`);
  assert.ok(entry.actions.length > 0, `${where}: at least one Boody action required`);
  for (const action of entry.actions) {
    assert.ok(
      (ALL_ACTION_TYPES as readonly string[]).includes(action),
      `${where}: Boody action "${action}" does not exist in ALL_ACTION_TYPES — implement it in aiAssistant.ts first`,
    );
  }
  if (entry.access === 'execute') {
    assert.ok(
      entry.actions.some((a) => !NAV_ONLY.has(a)),
      `${where}: execute coverage needs a real Boody action, not only navigation/opening`,
    );
  } else {
    assert.ok(
      entry.exemption && entry.exemption.trim().length >= 10,
      `${where}: ${entry.access}-only coverage needs an exemption explaining why nothing executes`,
    );
  }
}

// --- Tabs: app tabs == Boody navigate tabs == registry tabs. ---
const appTabs = unionAfter('src/context/AppContext.tsx', 'activeTab:');
const aiSrc = read('src/utils/aiAssistant.ts');
const boodyTabs = quoted(aiSrc.match(/const TABS = \[([^\]]+)\]/)?.[1] ?? '');
assert.ok(boodyTabs.length > 0, 'Boody TABS list parsed from aiAssistant.ts');
// 'assistant' is Boody himself; 'finance' is the legacy alias of payments.
const featureTabs = appTabs.filter((t) => t !== 'assistant' && t !== 'finance');
assert.deepEqual(
  sorted(featureTabs),
  sorted(boodyTabs),
  'Every app tab must be reachable by Boody navigate (add it to TABS/TAB_LABELS_AR in aiAssistant.ts)',
);
assert.deepEqual(
  sorted(BOODY_TAB_COVERAGE.map((e) => e.id)),
  sorted(boodyTabs),
  'Every tab needs a BOODY_TAB_COVERAGE entry naming its Boody action(s)',
);

// --- Subs: real view sections == TAB_SUBS == registry subs. ---
const actualSubs: Record<string, string[]> = {
  payments: unionAfter('src/components/finance/FinanceView.tsx', 'useState<'),
  students: unionAfter('src/components/StudentsView.tsx', 'useState<'),
  hod: unionAfter('src/components/HodHubView.tsx', 'useState<'),
  settings: unionAfter('src/components/SettingsView.tsx', 'type SettingsCategory ='),
  worship: unionAfter('src/services/worship/worshipNav.ts', 'export type WorshipSection ='),
};
for (const [tab, subs] of Object.entries(actualSubs)) {
  assert.deepEqual(
    sorted(subs),
    sorted(TAB_SUBS[tab] ?? []),
    `New ${tab} sub-section must be added to TAB_SUBS so Boody can open it`,
  );
}
assert.deepEqual(
  sorted(BOODY_SUB_COVERAGE.map((e) => e.id)),
  sorted(Object.entries(TAB_SUBS).flatMap(([tab, subs]) => subs.map((s) => `${tab}:${s}`))),
  'Every sub-section needs a BOODY_SUB_COVERAGE entry naming its Boody action(s)',
);

// --- Modals Boody can open == registry modals. ---
assert.deepEqual(
  sorted(BOODY_MODAL_COVERAGE.map((e) => e.id)),
  sorted(MODALS),
  'Every Boody-openable modal needs a BOODY_MODAL_COVERAGE entry',
);

// --- Registry sanity: unique ids, real actions, honest access. ---
const allEntries = [...BOODY_TAB_COVERAGE, ...BOODY_SUB_COVERAGE, ...BOODY_MODAL_COVERAGE];
assert.equal(
  new Set(allEntries.map((e) => `${e.kind}:${e.id}`)).size,
  allEntries.length,
  'registry ids are unique per kind',
);
for (const entry of allEntries) validateCoverage(entry, `${entry.kind} "${entry.id}"`);

// --- Daily inspiration was removed entirely: no Boody action, parity
// op, settings sub-section or registry entry may bring it back. ---
assert.ok(!(ALL_ACTION_TYPES as readonly string[]).includes('add_inspiration'),
  'add_inspiration action removed');
assert.ok(!PARITY_OPS.some((op) => op.includes('inspiration')),
  'inspiration parity ops removed');
assert.ok(!(TAB_SUBS.settings ?? []).includes('inspiration'),
  'settings:inspiration sub-section removed');
assert.ok(!BOODY_SUB_COVERAGE.some((e) => e.id === 'settings:inspiration'),
  'settings:inspiration registry entry removed');

// --- Feature files: baseline is frozen; anything new needs coverage. ---
const baseline = [...BOODY_UI_FILE_BASELINE_20261220, ...BOODY_SERVICE_FILE_BASELINE_20261220];
assert.equal(new Set(baseline).size, baseline.length, 'baseline has no duplicates');
assert.equal(
  createHash('sha256').update(baseline.join('\n')).digest('hex'),
  '197e51eb1ecc670243e70c6e0236c89fb920abc758ce554f98c8070ca5ad0de8',
  'Frozen 2026-12-20 baseline changed (hash updated 2026-12-25 only to drop the deleted InspirationCardWidget) — register new features in BOODY_FEATURE_FILE_COVERAGE with a Boody action instead of appending them to the baseline',
);

function walk(dir: string, exts: string[]): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name);
    if (d.isDirectory()) return walk(p, exts);
    return exts.some((e) => d.name.endsWith(e)) ? [p] : [];
  });
}
const featureFiles = [
  ...walk('src/components', ['.tsx']),
  ...walk('src/pages', ['.tsx']),
  ...walk('src/services', ['.ts', '.tsx']),
].sort();
const uncovered = findUncoveredBoodyFeatureFiles(featureFiles, baseline, BOODY_FEATURE_FILE_COVERAGE);
assert.deepEqual(
  uncovered,
  [],
  `New feature file(s) without a Boody option: ${uncovered.join(', ')} — add a Boody action in aiAssistant.ts and register it in BOODY_FEATURE_FILE_COVERAGE`,
);
for (const [file, entry] of Object.entries(BOODY_FEATURE_FILE_COVERAGE)) {
  assert.ok(existsSync(file), `coverage entry for missing file ${file}`);
  assert.ok(!baseline.includes(file), `coverage entry ${file} is already in the frozen baseline`);
  validateCoverage(entry, `file "${file}"`);
}

// Negative self-check: the guard really catches a new feature file.
assert.deepEqual(
  findUncoveredBoodyFeatureFiles(['src/components/BrandNewFeatureView.tsx'], baseline, {}),
  ['src/components/BrandNewFeatureView.tsx'],
);
assert.deepEqual(
  findUncoveredBoodyFeatureFiles(
    ['src/components/BrandNewFeatureView.tsx'],
    baseline,
    {
      'src/components/BrandNewFeatureView.tsx': {
        labelAr: 'ميزة جديدة',
        actions: ['navigate', 'add_todo'],
        access: 'execute',
      },
    },
  ),
  [],
);

// The guard itself must stay wired into the test chain.
const pkg = JSON.parse(read('package.json'));
assert.equal(
  String(pkg.scripts.test).split('tsx src/tests/boodyFeatureGuard20261220.test.ts').length - 1,
  1,
  'boodyFeatureGuard test runs exactly once in npm test',
);

console.log(
  `boodyFeatureGuard20261220: ok (${BOODY_TAB_COVERAGE.length} tabs, ${BOODY_SUB_COVERAGE.length} subs, ${BOODY_MODAL_COVERAGE.length} modals, ${featureFiles.length} feature files)`,
);
