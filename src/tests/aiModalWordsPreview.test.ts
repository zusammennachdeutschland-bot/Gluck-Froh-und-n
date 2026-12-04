/**
 * Smart AI modal — words preview list (Step 2, paste JSON).
 *
 * Pins the preview list added below the green validation card in
 * LernstudioAiModal.tsx:
 * - WPL-1: the list renders the parsed set's items (german main + arabic
 *   subtext) inside a `max-h-40 overflow-y-auto` container, with the
 *   "Scroll to see all" label.
 * - WPL-2: an item without an arabic value shows its german text only
 *   (empty / whitespace / missing arabic all render german-only).
 * - WPL-3: a grammar set lists `items` only — rule titles never leak into
 *   the list, and the rules/exercises stay a count line in the green card.
 * - WPL-4: the "Save & Import Set Now" button stays rendered below the
 *   list (source order: green card -> list -> Save button; the button is
 *   outside the scroll container).
 *
 * Render checks use react-dom/server (no jsdom in this repo); ordering
 * checks read the modal source, the pattern used by other modal tests.
 *
 * Run: tsx src/tests/aiModalWordsPreview.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AiSetWordsPreviewList,
  LernstudioAiModal
} from '../shared/components/LernstudioAiModal';
import {
  validateAndParseLernstudioJson,
  validateLernstudioSetForWorksheet
} from '../shared/lernstudioAiUtils';
import type { LernstudioItem } from '../types/lernstudio';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const modalSrc = fs.readFileSync(
  path.join(__dirname, '../shared/components/LernstudioAiModal.tsx'),
  'utf8'
);

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  ✗ ${name}`);
    console.error(err);
  }
}

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

function renderList(items: LernstudioItem[], isRtl = false): string {
  return renderToStaticMarkup(
    React.createElement(AiSetWordsPreviewList, { items, isRtl })
  );
}

const ARABIC_SUBTEXT_CLASS = 'text-[11px] text-text-muted text-right';

// --- WPL-1: vocab set renders german + arabic in a scrolling container ---
check('WPL-1: list renders each item german + arabic inside max-h-40 overflow-y-auto with the scroll label', () => {
  const items: LernstudioItem[] = [
    { id: 'w1', german: 'die Katze', arabic: 'القطة' },
    { id: 'w2', german: 'der Hund', arabic: 'الكلب' }
  ];
  const html = renderList(items);
  assert.ok(html.includes('max-h-40 overflow-y-auto'), 'list container must scroll internally at max-h-40');
  assert.ok(html.includes('die Katze'), 'first german word must render');
  assert.ok(html.includes('der Hund'), 'second german word must render');
  assert.ok(html.includes('القطة'), 'first arabic translation must render');
  assert.ok(html.includes('الكلب'), 'second arabic translation must render');
  assert.equal(
    countOccurrences(html, ARABIC_SUBTEXT_CLASS),
    2,
    'each item with arabic gets exactly one arabic subtext row'
  );
  assert.ok(html.includes('Scroll to see all'), 'scroll hint label must render');
});

// --- WPL-2: items without an arabic value show german only ---------------
check('WPL-2: item with empty / whitespace / missing arabic shows german only', () => {
  const items: LernstudioItem[] = [
    { id: 'w1', german: 'die Katze', arabic: 'القطة' },
    { id: 'w2', german: 'der Hund', arabic: '' },
    { id: 'w3', german: 'das Haus', arabic: '   ' },
    { id: 'w4', german: 'die Schule' } as LernstudioItem
  ];
  const html = renderList(items);
  for (const german of ['die Katze', 'der Hund', 'das Haus', 'die Schule']) {
    assert.ok(html.includes(german), `${german} must render even without arabic`);
  }
  assert.equal(
    countOccurrences(html, ARABIC_SUBTEXT_CLASS),
    1,
    'only the item with a real arabic value gets an arabic subtext row'
  );
  assert.ok(!html.includes('undefined'), 'no "undefined" text may leak into the list');
});

check('WPL-2b: empty items render nothing (no empty preview box)', () => {
  assert.equal(renderList([]), '', 'empty items must render no list at all');
});

// --- WPL-3: grammar set lists items only ----------------------------------
const GRAMMAR_JSON = JSON.stringify({
  title: 'Akkusativ',
  setKind: 'grammar',
  grade: 'جريد 5',
  items: [
    { german: 'der Mann', arabic: 'الرجل' },
    { german: 'die Frau', arabic: 'المرأة' }
  ],
  grammarContent: {
    lessonTitle: 'Akkusativ',
    grammarTopic: 'Akkusativ',
    explanationAr: 'شرح حالة النصب',
    rules: [
      { id: 'r1', title: 'Akkusativ Regel Eins', summaryAr: 'قاعدة النصب الأولى' },
      { id: 'r2', title: 'Akkusativ Regel Zwei', summaryAr: 'قاعدة النصب الثانية' }
    ],
    examples: [],
    exercises: []
  }
});

check('WPL-3: grammar set from pasted JSON lists items only — rule titles never enter the list', () => {
  // Same pipeline the modal runs on paste: parse, then worksheet repair.
  const parsed = validateAndParseLernstudioJson(GRAMMAR_JSON);
  assert.equal(parsed.success, true, `grammar JSON must parse: ${parsed.error || ''}`);
  const repaired = validateLernstudioSetForWorksheet(parsed.data!).repairedSet;
  assert.equal(repaired.items?.length, 2, 'grammar set keeps its 2 items');
  assert.equal(repaired.grammarContent?.rules.length, 2, 'grammar set keeps its 2 rules');
  assert.equal(repaired.grammarContent?.exercises.length, 0, 'grammar set has 0 exercises');

  const html = renderList(repaired.items ?? []);
  assert.ok(html.includes('der Mann'), 'first grammar-set item must render');
  assert.ok(html.includes('die Frau'), 'second grammar-set item must render');
  assert.ok(html.includes('الرجل'), 'arabic of grammar-set items must render');
  assert.ok(!html.includes('Akkusativ Regel Eins'), 'rule titles must NOT leak into the items list');
  assert.ok(!html.includes('Akkusativ Regel Zwei'), 'rule titles must NOT leak into the items list');
});

check('WPL-3b: modal source passes only parsedPreview.items to the list; rules stay a count line in the green card', () => {
  const listUse = modalSrc.indexOf('<AiSetWordsPreviewList');
  assert.ok(listUse > -1, 'modal must render AiSetWordsPreviewList');
  assert.ok(
    modalSrc.includes('items={parsedPreview.items}'),
    'list must be fed parsedPreview.items (not the whole set, not grammarContent)'
  );
  const listBlock = modalSrc.slice(modalSrc.indexOf('export function AiSetWordsPreviewList'), modalSrc.indexOf('interface Props'));
  assert.ok(!listBlock.includes('grammarContent'), 'the preview list component must never touch grammarContent');
  assert.ok(
    modalSrc.includes('parsedPreview.grammarContent.rules.length'),
    'green card must still show the rules count line'
  );
  assert.ok(
    modalSrc.includes('parsedPreview.grammarContent.exercises.length'),
    'green card must still show the exercises count line'
  );
});

// --- WPL-4: Save button stays rendered below the list ----------------------
check('WPL-4: source order is green card -> preview list -> Save button, button outside the scroll container', () => {
  const greenCard = modalSrc.indexOf('bg-emerald-500/10');
  const listUse = modalSrc.indexOf('<AiSetWordsPreviewList');
  const saveButton = modalSrc.indexOf('Save & Import Set Now');
  assert.ok(greenCard > -1 && listUse > -1 && saveButton > -1, 'green card, list and Save button must all exist');
  assert.ok(greenCard < listUse, 'preview list must come directly below the green validation card');
  assert.ok(listUse < saveButton, 'Save button must come after the preview list');
  // The list is a self-closing component use; the button follows it as a
  // sibling, never nested inside the max-h-40 scroll container.
  const between = modalSrc.slice(listUse, saveButton);
  assert.ok(between.includes('/>'), 'list use must close before the Save button');
  assert.ok(!between.includes('max-h-40'), 'no second scroll container may sit between list and button');
});

check('WPL-4b: full modal still renders the Save button (below where the list appears after paste)', () => {
  const html = renderToStaticMarkup(
    React.createElement(LernstudioAiModal, {
      isOpen: true,
      language: 'en',
      onClose: () => {},
      onImportSet: () => {}
    })
  );
  assert.ok(html.includes('Save &amp; Import Set Now'), 'Save button must render in the modal');
  assert.ok(!html.includes('max-h-40 overflow-y-auto'), 'no preview list before a paste (no parsed set yet)');
});

console.log(`\nAI modal words preview: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
