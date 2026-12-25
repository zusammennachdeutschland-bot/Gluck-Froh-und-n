import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Abdo screenshots 2026-12-25:
 * 1. Settings status strip (pair / last backup / App-Update) wrapped onto
 *    two rows and left a tall mostly-empty card.
 * 2. Lernstudio stage 3/4 choices truncated long words ("der Morg…").
 * Both must show their full text: fixed 3-column strip, wrapping choices.
 */
const settings = readFileSync('src/components/SettingsView.tsx', 'utf8');
assert.ok(settings.includes('grid grid-cols-3'), 'settings strip is fixed 3 columns');
assert.ok(!settings.includes('flex flex-wrap items-center justify-between gap-x-2 gap-y-1 bg-primary-soft'),
  'old wrapping settings strip gone');

const teach = readFileSync('src/shared/components/LernstudioTeachPage.tsx', 'utf8');
assert.ok(!teach.includes('className="truncate">{choice.german}'),
  'learning choices never truncate the word');
assert.equal(
  (teach.match(/\[overflow-wrap:anywhere\][^>]*>\{choice\.german\}/g) || []).length,
  2,
  'stage 3 and stage 4 choices wrap full text',
);

console.log('settings strip + learning wrap ok');
